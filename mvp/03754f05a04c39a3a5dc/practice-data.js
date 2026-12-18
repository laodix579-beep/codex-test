import { activeStudents, newId, read, roster, studentClasses, update } from './store.js';
import { modes, norm, practiceModes, shuffle } from './questions.js';
import { libraryOf, studentPlans } from './library-data.js';
import { clozeContext, withClozeContext } from './practice-cloze.js';
import { addPracticeMistake, appliedPackIds, resolvePracticeMistake, selfTestResumptions } from './study-room-data.js';

export { clozeRange } from './practice-cloze.js';

const owner = 'demo-teacher';
const unique = values => [...new Set(values || [])];
const today = () => globalThis.LaokSession.dateKey();
const hasAudio = item => Boolean(item?.audioId || item?.sourceAudio);

export function practiceEligible(item, mode, { phraseDictation = false, relatedItems = [] } = {}) {
  if (!item || item.status !== 'published') return false;
  if (mode === 'cloze') return Boolean(clozeContext(item, relatedItems));
  if (!hasAudio(item)) return false;
  if (!['word', 'phrase'].includes(item.kind) || !item.english || !item.meaning) return false;
  if (mode === 'dictation' && item.kind === 'phrase' && !phraseDictation) return false;
  return !['zh-en', 'dictation'].includes(mode) || !/\w-\w/.test(item.english);
}

export function practiceCounts(modeItemIds, items, relatedItems = items) {
  const byId = new Map(items.map(item => [item.id, item]));
  return Object.fromEntries(practiceModes.map(mode => {
    const selected = unique(modeItemIds?.[mode]).map(id => byId.get(id))
      .filter(item => practiceEligible(item, mode, { phraseDictation: true, relatedItems }));
    const distinct = new Set(selected.map(item => norm(mode === 'listen' ? item.english : item.meaning)));
    return [mode, ['listen', 'en-zh'].includes(mode) && distinct.size < 2 ? 0 : selected.length];
  }));
}

export function teacherPracticePlans(data = read()) {
  return (libraryOf(data).practicePlans || []).filter(row => row.owner === owner && !row.archivedAt);
}

export function teacherPracticeAllocations(data = read()) {
  return (libraryOf(data).practiceAllocations || []).filter(row => row.owner === owner);
}

export async function savePracticePlan(input) {
  if (globalThis.LaokSession.role() !== 'teacher') throw new Error('请先进入教师版。');
  const title = String(input.title || '').trim().slice(0, 80);
  if (!title) throw new Error('请填写练习配置名称。');
  const modeItemIds = Object.fromEntries(practiceModes.map(mode => [mode, unique(input.modeItemIds?.[mode])]));
  if (!Object.values(modeItemIds).some(ids => ids.length)) throw new Error('请至少选择一种模式和教学内容。');
  return update(data => {
    const library = data.teachingLibrary;
    if (!library) throw new Error('请先收录并发布教学内容。');
    const previous = (library.practicePlans || []).find(row => row.id === input.id && row.owner === owner);
    if (input.id && !previous) throw new Error('练习配置已不存在。');
    const items = library.items.filter(row => row.owner === owner && !row.archivedAt);
    const byId = new Map(items.map(item => [item.id, item]));
    for (const mode of practiceModes) {
      for (const id of modeItemIds[mode]) {
        const item = byId.get(id);
        if (!practiceEligible(item, mode, { phraseDictation: true, relatedItems: items })) {
          throw new Error(`「${item?.english || id}」尚不满足「${modes[mode]}」的内容或音频要求。`);
        }
      }
    }
    const counts = practiceCounts(modeItemIds, items, items);
    if (['listen', 'en-zh'].some(mode => modeItemIds[mode].length && !counts[mode])) {
      throw new Error('选择题至少需要两条不同的可用内容，作为答案和干扰项。');
    }
    const now = Date.now();
    const plan = { ...previous, id: previous?.id || newId(), owner, title,
      modeItemIds, version: (previous?.version || 0) + 1,
      createdAt: previous?.createdAt || now, updatedAt: now };
    library.practicePlans ||= [];
    if (previous) Object.assign(previous, plan);
    else library.practicePlans.unshift(plan);
    return plan;
  });
}

export async function allocatePractice(input) {
  if (globalThis.LaokSession.role() !== 'teacher') throw new Error('请先进入教师版。');
  return update(data => {
    const library = data.teachingLibrary;
    const plan = (library?.practicePlans || []).find(row => row.id === input.planId && !row.archivedAt);
    if (!plan) throw new Error('请先保存练习配置。');
    const classIds = unique(input.classIds).filter(id => data.classes.some(row => row.id === id));
    const validStudents = new Set(roster(data).map(row => row.id));
    const studentIds = unique(input.studentIds).filter(id => validStudents.has(id));
    if (!classIds.length && !studentIds.length) throw new Error('请至少选择一个班级或学生。');
    const affected = new Set(studentIds);
    for (const student of activeStudents(data)) {
      if (studentClasses(data, student).some(group => classIds.includes(group.id))) affected.add(student.id);
    }
    const adjustmentIds = unique(input.adjustmentIds).filter(id => validStudents.has(id));
    if (adjustmentIds.some(id => !affected.has(id))) throw new Error('个别调整的学生必须在本次分配对象中。');
    const extraModeItemIds = Object.fromEntries(practiceModes.map(mode => [mode, unique(input.extraModeItemIds?.[mode])]));
    if (adjustmentIds.length && !Object.values(extraModeItemIds).some(ids => ids.length)) {
      throw new Error('请为个别学生选择补充或替换的练习内容。');
    }
    const ids = unique([...Object.values(plan.modeItemIds).flat(), ...Object.values(extraModeItemIds).flat()]);
    const items = ids.map(id => library.items.find(row => row.id === id && !row.archivedAt && row.owner === owner));
    if (items.some(item => !item)) throw new Error('练习中有内容已删除，请重新配置。');
    for (const mode of practiceModes) for (const id of extraModeItemIds[mode]) {
      if (!practiceEligible(items.find(item => item.id === id), mode,
        { phraseDictation: true, relatedItems: library.items })) {
        throw new Error('个别调整中有内容尚不能用于该练习模式。');
      }
    }
    if (adjustmentIds.length) {
      const effective = Object.fromEntries(practiceModes.map(mode => [mode,
        input.adjustmentMode === 'replace' ? extraModeItemIds[mode]
          : unique([...plan.modeItemIds[mode], ...extraModeItemIds[mode]])]));
      const counts = practiceCounts(effective, items, library.items);
      if (['en-zh', 'listen'].some(mode => effective[mode].length && !counts[mode])) {
        throw new Error('个别学生的选择题至少需要两条不同内容。');
      }
    }
    const start = String(input.start || today()).slice(0, 10);
    const end = String(input.end || '').slice(0, 10);
    if (end && end < start) throw new Error('结束日期不能早于开始日期。');
    const createdAt = Date.now();
    const sameAudience = (left, right) => left.length === right.length && left.every(id => right.includes(id));
    for (const previous of library.practiceAllocations || []) {
      if (!previous.revokedAt && !previous.supersededAt && previous.planId === plan.id
        && sameAudience(previous.classIds, classIds) && sameAudience(previous.studentIds, studentIds)) {
        previous.supersededAt = createdAt;
      }
    }
    const row = { id: newId(), owner, planId: plan.id, title: plan.title,
      planVersion: plan.version, classIds, studentIds, adjustmentIds,
      adjustmentMode: input.adjustmentMode === 'replace' ? 'replace' : 'supplement',
      modeItemIds: structuredClone(plan.modeItemIds), extraModeItemIds,
      items: items.map(item => withClozeContext(item, library.items)), start, end, createdAt };
    library.practiceAllocations ||= [];
    library.practiceAllocations.unshift(row);
    return row;
  });
}

export async function revokePractice(ids) {
  if (globalThis.LaokSession.role() !== 'teacher') throw new Error('请先进入教师版。');
  const selected = new Set(ids);
  return update(data => {
    for (const row of data.teachingLibrary?.practiceAllocations || []) {
      if (row.owner === owner && selected.has(row.id)) row.revokedAt = Date.now();
    }
  });
}

export function studentPracticeAllocations(data, studentId) {
  const student = activeStudents(data).find(row => row.id === studentId);
  if (!student) return [];
  const groups = new Set(studentClasses(data, student).map(row => row.id));
  const date = today();
  return (libraryOf(data).practiceAllocations || []).filter(row => !row.revokedAt && !row.supersededAt
    && row.start <= date && (!row.end || row.end >= date)
    && (row.studentIds.includes(studentId) || row.classIds.some(id => groups.has(id))));
}

export function studentPracticeItems(data, studentId, mode, planId = '', packId = '') {
  const seen = new Set();
  const result = [];
  if (!packId) {
    for (const row of studentPracticeAllocations(data, studentId)) {
      if (planId && row.id !== planId) continue;
      const adjusted = row.adjustmentIds.includes(studentId);
      const base = adjusted && row.adjustmentMode === 'replace' ? [] : row.modeItemIds[mode] || [];
      const extra = adjusted ? row.extraModeItemIds?.[mode] || [] : [];
      for (const id of [...base, ...extra]) {
        if (seen.has(id)) continue;
        const item = row.items.find(entry => entry.id === id);
        if (!item || !practiceEligible(item, mode, { phraseDictation: true, relatedItems: row.items })) continue;
        seen.add(id); result.push(item);
      }
    }
  }
  const applied = appliedPackIds(data, studentId);
  const teachingPackages = studentPlans(data, studentId)
    .filter(row => packId ? row.id === packId : !planId && applied.has(row.id));
  for (const row of teachingPackages) {
    const base = row.modeItemIds?.[mode] || [];
    const extra = row.extraModeItemIds?.[mode] || [];
    const ids = row.adjusted && row.mode === 'replace' ? extra : [...base, ...(row.adjusted ? extra : [])];
    for (const id of ids) {
      if (seen.has(id)) continue;
      const item = row.items.find(entry => entry.id === id);
      if (!item || !practiceEligible(item, mode, { phraseDictation: true, relatedItems: row.items })) continue;
      seen.add(id); result.push(item);
    }
  }
  if (['en-zh', 'listen'].includes(mode)
    && new Set(result.map(item => norm(mode === 'listen' ? item.english : item.meaning))).size < 2) return [];
  return result;
}

export function selfTestResume(data, studentId, packId = '', mode = '') {
  return selfTestResumptions(studentId).find(attempt => (!packId || attempt.packId === packId)
    && (!mode || attempt.mode === mode)
    && studentPracticeItems(data, studentId, attempt.mode, '', attempt.packId).length === attempt.total);
}

export function assignedQuestion(item, mode, index, pool) {
  const sentenceRecording = item.sourceSentenceAudio || (item.audioId ? `media:${item.audioId}` : item.sourceAudio);
  const word = { id: item.id, word: item.english, meaning: item.meaning,
    ipa: item.ipa, example: item.example, exampleZh: item.exampleZh,
    audio: item.audioId ? `media:${item.audioId}` : item.sourceAudio,
    sentenceAudio: sentenceRecording,
    image: item.sourceImage, imageId: item.imageId };
  const question = { id: `q${index + 1}`, wordId: item.id, item: word,
    word: item.english, meaning: item.meaning, mode, promptVersion: 2,
    expected: mode === 'en-zh' ? item.meaning : item.english, options: [] };
  if (mode === 'cloze') {
    const source = clozeContext(item);
    const [start, end] = source.range;
    question.expected = item.kind === 'sentence' ? source.sentence.slice(start, end) : item.english;
    question.context = { before: source.sentence.slice(0, start), after: source.sentence.slice(end), chinese: source.chinese };
    question.item.sentenceAudio = source.sourceAudio || (source.audioId ? `media:${source.audioId}` : '');
  }
  if (['en-zh', 'listen'].includes(mode)) {
    const field = mode === 'listen' ? 'english' : 'meaning';
    const options = [{ label: item[field], wordId: item.id, image: item.sourceImage, imageId: item.imageId }];
    const seen = new Set([norm(item[field])]);
    for (const alternative of shuffle(pool.filter(row => row.id !== item.id))) {
      if (seen.has(norm(alternative[field]))) continue;
      seen.add(norm(alternative[field]));
      options.push({ label: alternative[field], wordId: alternative.id,
        image: alternative.sourceImage, imageId: alternative.imageId });
      if (options.length === 4) break;
    }
    question.options = options.sort((a, b) => a.label.localeCompare(b.label));
  }
  return question;
}

export async function recordPractice(studentId, mode, questions, graded, { answers = {}, selfTest = false, review = false, run = '' } = {}) {
  if (!studentId || studentId === 'personal') return;
  return update(data => {
    if (run) {
      data.recordedPracticeRuns ||= {};
      const runs = data.recordedPracticeRuns[studentId] || [];
      if (runs.includes(run)) return;
      data.recordedPracticeRuns[studentId] = [...runs.slice(-255), run];
    }
    data.practiceHistory ||= {};
    const usedModes = new Set(questions.map(question => question.mode || mode));
    for (const usedMode of usedModes) {
      const key = `${studentId}:${usedMode}`;
      const previous = data.practiceHistory[key] || { completedIds: [], attempts: 0 };
      const completed = questions.filter(question => (question.mode || mode) === usedMode
        && graded[question.id] === true).map(question => question.wordId);
      data.practiceHistory[key] = { completedIds: unique([...previous.completedIds, ...completed]),
        attempts: previous.attempts + 1, lastAt: Date.now() };
    }
    for (const question of questions) {
      if (selfTest && graded[question.id] === false) {
        addPracticeMistake(data, studentId, question, answers[question.id]);
      }
      if (review && graded[question.id] === true) resolvePracticeMistake(data, studentId, question);
    }
  });
}

export function practiceProgress(data, studentId, mode) {
  return data.practiceHistory?.[`${studentId}:${mode}`] || { completedIds: [], attempts: 0 };
}
