import { sentenceQuestion } from './sentence-phonics.js';
import { phonicsQuestion } from './phonics.js';
import { activeStudents, newId, read, roster, studentClasses, update } from './store.js';
import { canonicalWord, modes, norm, practiceModes, shuffle } from './questions.js';
import { libraryOf, studentPlans } from './library-data.js';
import { clozeContext, withClozeContext } from './practice-cloze.js';
import { choicePool, packModeItems, packPracticeItems, practiceEligible } from './practice-items.js';
import { completeDailyCheckIn } from './checkin-data.js';
import { addPracticeMistake, editStudyRoom, markPackMastered, resolvePracticeMistake, selfTestResumptions,
  studyPacks, studyRoom } from './study-room-data.js';

export { clozeRange } from './practice-cloze.js';
export { packPracticeItems, practiceEligible } from './practice-items.js';

const owner = 'demo-teacher';
const unique = values => [...new Set(values || [])];
const today = () => globalThis.LaokSession.dateKey();
export const selfTestModes = ['zh-en', 'en-zh', 'listen', 'dictation'];

export function practiceCounts(modeItemIds, items, relatedItems = items) {
  const byId = new Map(items.map(item => [item.id, item]));
  return Object.fromEntries(practiceModes.map(mode => {
    const selected = unique(modeItemIds?.[mode]).map(id => byId.get(id))
      .filter(item => practiceEligible(item, mode, { phraseDictation: true, relatedItems }));
    return [mode, choicePool(selected, mode).length];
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
  const teachingPackages = packId ? studentPlans(data, studentId).filter(row => row.id === packId)
    : planId ? [] : studyPacks(data, studentId).practice;
  for (const row of teachingPackages) {
    for (const item of packModeItems(row, mode)) {
      if (seen.has(item.id)) continue;
      seen.add(item.id); result.push(item);
    }
  }
  return choicePool(result, mode);
}

const practicePrefix = studentId => `laok-practice:v3:${studentId}:`;
const drillPrefix = studentId => `laok-practice:v4:${studentId}:drill:`;
export const practiceRunId = /^[a-z0-9-]{1,48}$/;
export const practiceSources = items => items.map(item => `${item.id}:${item.version || 1}`).join(',');

export function regularPracticeKey(studentId, { mode, planId = '', drillId = '', runId, pool }) {
  const prefix = drillId ? `${drillPrefix(studentId)}${drillId}:${mode}` : `${practicePrefix(studentId)}${mode}:::${planId}`;
  return `${prefix}:${runId}:${practiceSources(pool)}`;
}

export function savedPractice(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key));
  } catch {
    return null;
  }
}

export function latestPracticeResume(data, studentId, activePacks) {
  let keys;
  try { keys = Object.keys(sessionStorage); } catch { return null; }
  const regular = practicePrefix(studentId);
  const drill = drillPrefix(studentId);
  let latest = null;
  for (const key of keys) {
    let practice;
    if (key.startsWith(drill)) {
      const [drillId, mode, runId] = key.slice(drill.length).split(':', 3);
      practice = { drillId, mode, runId };
    } else if (key.startsWith(regular)) {
      const [mode, pack, group, planId, runId] = key.slice(regular.length).split(':', 5);
      if (pack || group) continue;
      practice = { mode, planId, runId };
    } else continue;
    const { mode, drillId, planId, runId } = practice;
    if (!practiceModes.includes(mode) || !runId || !practiceRunId.test(runId)) continue;
    const attempt = savedPractice(key);
    if (!attempt?.questions?.[attempt.index] || attempt.finished) continue;
    // Older drafts only have the creation time encoded in the run ID.
    const updatedAt = attempt.updatedAt || Number.parseInt(runId.split('-')[0], 36) || 0;
    if (latest && updatedAt <= latest.updatedAt) continue;
    const pack = activePacks.find(row => row.id === drillId);
    if (drillId && !pack) continue;
    const pool = pack ? packPracticeItems(pack, mode) : studentPracticeItems(data, studentId, mode, planId);
    if (!pool.length || regularPracticeKey(studentId, { ...practice, pool }) !== key) continue;
    latest = { ...practice, updatedAt };
  }
  return latest;
}

export function selfTestPacks(data, studentId) {
  return studyPacks(data, studentId).applied.filter(pack => selfTestModes.some(mode => packPracticeItems(pack, mode).length));
}

export function selfTestResume(data, studentId, packId = '') {
  const packs = selfTestPacks(data, studentId);
  return selfTestResumptions(studentId).find(attempt => (!packId || attempt.packId === packId)
    && packs.some(pack => pack.id === attempt.packId)
    && (attempt.fullPack || selfTestModes.includes(attempt.mode)));
}

export function assignedQuestion(item, mode, index, pool, { ordered = false } = {}) {
  const reference = canonicalWord(item);
  const sentenceRecording = (item.sentenceAudioId ? `media:${item.sentenceAudioId}` : item.sourceSentenceAudio) || (item.audioId ? `media:${item.audioId}` : item.sourceAudio);
  const word = { id: item.id, word: item.english, meaning: item.meaning,
    ipa: item.ipa, example: item.example, exampleZh: item.exampleZh,
    audio: item.audioId ? `media:${item.audioId}` : item.sourceAudio,
    sentenceAudio: sentenceRecording,
    image: item.sourceImage, imageId: item.imageId,
    fallbackAudio: reference?.audio || '',
    fallbackSentenceAudio: norm(item.example) === norm(reference?.example) ? reference?.sentenceAudio || '' : '' };
  const question = { id: `q${index + 1}`, wordId: item.id, item: word,
    word: item.english, meaning: item.meaning, mode, promptVersion: 2,
    expected: mode === 'en-zh' ? item.meaning : item.english, options: [] };
  if (mode === 'phonics') question.phonics = phonicsQuestion(item);
  if (mode === 'sentence-phonics') {
    question.sentence = sentenceQuestion(item);question.expected = item.example;
    question.word = item.example;question.meaning = item.exampleZh;
  }
  if (mode === 'cloze') {
    const source = clozeContext(item);
    const [start, end] = source.range;
    question.expected = item.kind === 'sentence' ? source.sentence.slice(start, end) : item.english;
    question.context = { before: source.sentence.slice(0, start), after: source.sentence.slice(end), chinese: source.chinese };
    question.item.sentenceAudio = source.sourceAudio || (source.audioId ? `media:${source.audioId}` : '');
    if (norm(source.sentence) !== norm(reference?.example)) question.item.fallbackSentenceAudio = '';
  }
  if (['en-zh', 'listen'].includes(mode)) {
    const field = mode === 'listen' ? 'english' : 'meaning';
    const options = [{ label: item[field], wordId: item.id, image: item.sourceImage, imageId: item.imageId }];
    const seen = new Set([norm(item[field])]);
    const alternatives = ordered ? pool : shuffle(pool.filter(row => row.id !== item.id));
    for (const [offset, row] of alternatives.entries()) {
      const alternative = ordered ? pool[(index + offset + 1) % pool.length] : row;
      const label = norm(alternative[field]);
      if (alternative.id === item.id || seen.has(label)) continue;
      seen.add(label);
      options.push({ label: alternative[field], wordId: alternative.id,
        image: alternative.sourceImage, imageId: alternative.imageId });
      if (options.length === 4) break;
    }
    question.options = options.sort((a, b) => a.label.localeCompare(b.label));
  }
  return question;
}

export async function recordPractice(studentId, mode, questions, graded, {
  answers = {}, selfTest = '', review = false, run = '', elapsed = {}, answerViews = {},
} = {}) {
  if (!studentId || studentId === 'personal') return;
  return update(data => {
    const activity = studyRoom(data, studentId).activity;
    const mastered = selfTest && studyRoom(data, studentId).mastered?.[selfTest]?.run === run;
    if (mastered || (run && activity?.[run])) return { mastered: Boolean(mastered) };
    let pack;
    if (selfTest) {
      pack = selfTestPacks(data, studentId).find(entry => entry.id === selfTest);
      if (!pack) throw new Error('这个自习包已结束应用，请返回自习词库。');
      const expected = selfTestModes.flatMap(kind => packPracticeItems(pack, kind).map(item => `${kind}:${item.id}`));
      if (questions.length !== expected.length || questions.some((question, index) => `${question.mode}:${question.wordId}` !== expected[index])) {
        throw new Error('自测内容已更新，请重新开始此自习包。');
      }
    }
    if (run) {
      data.recordedPracticeRuns ||= {};
      const runs = data.recordedPracticeRuns[studentId] || [];
      if (runs.includes(run)) return { mastered: false };
      data.recordedPracticeRuns[studentId] = [...runs.slice(-255), run];
    }
    data.practiceHistory ||= {};
    const modesUsed = [...new Set(questions.map(question => question.mode || mode))].filter(kind => practiceModes.includes(kind));
    const now = Date.now();
    const stats = modesUsed.map(usedMode => {
      const items = questions.filter(question => (question.mode || mode) === usedMode);
      const key = `${studentId}:${usedMode}`;
      const previous = data.practiceHistory[key] || { completedIds: [], attempts: 0 };
      const completed = items.filter(question => graded[question.id] === true).map(question => question.wordId);
      data.practiceHistory[key] = { completedIds: unique([...previous.completedIds, ...completed]),
        attempts: previous.attempts + 1, lastAt: now };
      const viewed = answerViews[usedMode];
      return { mode: usedMode, total: items.length, correct: completed.length,
        ...(Number.isSafeInteger(viewed) && viewed >= 0 ? { answerViews: viewed } : {}),
        wrong: items.filter(question => graded[question.id] === false).length, ms: Math.round(elapsed[usedMode] || 0) };
    });
    for (const question of questions) {
      if (selfTest && graded[question.id] === false) {
        addPracticeMistake(data, studentId, question, answers[question.id]);
      }
      if (review && graded[question.id] === true) resolvePracticeMistake(data, studentId, question);
    }
    if (pack && questions.length && questions.every(question => graded[question.id] === true)) {
      markPackMastered(data, studentId, pack.id, run);
      return { mastered: true };
    }
    if (!selfTest && run) {
      const attempted = new Set(questions.filter(question => typeof graded[question.id] === 'boolean')
        .map(question => `${question.mode || mode}:${question.wordId}`));
      const packs = studyPacks(data, studentId).practice;
      const credit = Object.fromEntries(packs.map(entry => [entry.id, modesUsed.filter(kind => {
        const pool = packPracticeItems(entry, kind);
        return pool.length && pool.every(item => attempted.has(`${kind}:${item.id}`));
      })]).filter(([, kinds]) => kinds.length));
      const room = editStudyRoom(data, studentId);
      const day = today();
      (room.activity ||= {})[run] = { day, at: now, stats, credit };
      completeDailyCheckIn(room, packs, day);
    }
    return { mastered: false };
  });
}

export function practiceProgress(data, studentId, mode) {
  return data.practiceHistory?.[`${studentId}:${mode}`] || { completedIds: [], attempts: 0 };
}
