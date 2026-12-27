import { sentenceFor } from './sentence-phonics.js';
import { activeStudents, newId, read, roster, studentClasses, update } from './store.js';
import { expandedEnglish, practiceModes } from './questions.js';
import { categories } from './catalog.js';
import { words } from './words.js';
import { clozeContext, clozeRange, withClozeContext } from './practice-cloze.js';

import { phonicsFor } from './phonics.js';
import { textbookCourse } from './textbook-course.js';

const blank = () => ({ items: [], packs: [], allocations: [], categories: [] });
export const libraryOf = data => data.teachingLibrary || blank();
function prepareLibrary(library) {
  library.categories ||= [];
  // Older teacher items stored a free-text category. Keep them visible as
  // top-level folders until the teacher chooses a new folder.
  for (const item of library.items) {
    if (item.archivedAt || item.owner !== owner || item.categoryId || !item.category) continue;
    let category = library.categories.find(row => !row.parentId && row.name === item.category);
    if (!category) {
      category = { id: `legacy:${item.category}`, name: item.category, parentId: '' };
      library.categories.push(category);
    }
    item.categoryId = category.id;
  }
  return library;
}
const writable = data => prepareLibrary(data.teachingLibrary ||= blank());
const owner = 'demo-teacher';
const today = () => globalThis.LaokSession.dateKey();
const text = (value, limit) => String(value ?? '').trim().slice(0, limit);
const unique = values => [...new Set(values)];
function answerRevealModes(row) {
  const fallback = row.allowAnswerReveal !== false;
  return Object.fromEntries(practiceModes.map(mode => [mode,
    typeof row.answerRevealModes?.[mode] === 'boolean' ? row.answerRevealModes[mode] : fallback]));
}
const systemWords = new Map(words.map(word => [word.id, word]));
export function systemKind(word) {
  if (/[.!?]/.test(word.word) || word.word.split(' ').length > 5) return 'sentence';
  return word.word.includes(' ') ? 'phrase' : 'word';
}

export function categoryPath(library, id) {
  const row = library.categories?.find(category => category.id === id);
  if (!row) return '';
  const parent = library.categories.find(category => category.id === row.parentId);
  return parent ? `${parent.name} · ${row.name}` : row.name;
}

function ensureCategory(library, name, parentId = '', sourceId = '') {
  const label = text(name, 50);
  let row = (sourceId && library.categories.find(category => category.sourceId === sourceId))
    || library.categories.find(category => category.parentId === parentId && category.name === label);
  if (!row) {
    row = { id: newId(), name: label, parentId, sourceId };
    library.categories.push(row);
  }
  if (sourceId && !row.sourceId) row.sourceId = sourceId;
  return row;
}

export function systemItem(word) {
  if (!word) return null;
  const category = categories.find(row => row.id === word.categoryId);
  const subcategory = category?.subcategories.find(row => row.id === word.subcategoryId);
  return {
    id: word.id, owner: 'system', status: 'published', version: 1,
    kind: systemKind(word),
    english: word.word, meaning: word.meaning, ipa: word.ipa || '',
    example: word.example || '', exampleZh: word.exampleZh || '',
    category: subcategory?.name || category?.name || '', grade: '',
    sourceAudio: word.audio || '', sourceSentenceAudio: word.sentenceAudio || '',
    sourceImage: word.image || null, sourceId: word.id,
  };
}

export function packItems(library, pack) {
  return pack.itemIds.map(id => library.items.find(item => item.id === id && !item.archivedAt))
    .filter(Boolean).map(row => {
      const source = systemWords.get(row.sourceId);
      const item = !row.ipa && source?.ipa && row.english === source.word ? { ...row, ipa: source.ipa } : row;
      const saved = pack.clozeContexts?.[item.id];
      return saved ? { ...item, clozeExample: saved.sentence, clozeExampleZh: saved.chinese,
        clozeAudioId: saved.audioId || '', clozeSourceAudio: saved.sourceAudio || '' }
        : withClozeContext(item, library.items);
    });
}

function teacher() {
  if (globalThis.LaokSession.role() !== 'teacher') throw new Error('请先进入教师版。');
}

function checkItem(input) {
  const english = text(input.english, 120).replace(/[’‘]/g, "'").replace(/\s+/g, ' ');
  const meaning = text(input.meaning, 160);
  if (!english || !meaning) throw new Error('请填写英文内容和中文释义。');
  if (!/^[A-Za-z0-9][A-Za-z0-9\s,?.!;:()'\-]*$/.test(english)
    || expandedEnglish(english) !== english) {
    throw new Error('英文内容目前只支持完整写法；请将缩写展开后填写。');
  }
  const kind = ['word', 'phrase', 'sentence'].includes(input.kind) ? input.kind : 'word';
  return {
    kind, english, meaning, ipa: text(input.ipa, 100), example: text(input.example, 240),
    exampleZh: text(input.exampleZh, 240), category: text(input.category, 60),
    categoryId: text(input.categoryId, 90),
    grade: text(input.grade, 40), audioId: text(input.audioId, 80),
    imageId: text(input.imageId, 80), sourceAudio: text(input.sourceAudio, 250),
    clozeText: text(input.clozeText, 120),
  };
}

export function teacherLibrary() {
  teacher();
  const data = read();
  const library = prepareLibrary(libraryOf(data));
  return { data, library, items: library.items.filter(item => item.owner === owner && !item.archivedAt),
    packs: library.packs.filter(pack => pack.owner === owner && !pack.archivedAt),
    categories: library.categories, allocations: library.allocations.filter(row => row.owner === owner && !row.revokedAt)
      .map(row => ({ ...row, answerRevealModes: answerRevealModes(row) })) };
}

export function collectSystemWords(ids, selectedModes = practiceModes) {
  teacher();
  const selected = unique(ids || []);
  if (!selected.length || selected.length > 200) throw new Error('每次请收录 1 至 200 条系统内容。');
  const source = selected.map(id => systemWords.get(id));
  if (source.some(word => !word)) throw new Error('部分系统内容已不存在。');
  const requestedModes = unique(selectedModes).filter(mode => practiceModes.includes(mode));
  return update(data => {
    const library = writable(data);
    const recorded = new Set(library.items.filter(item => item.owner === owner && !item.archivedAt && item.sourceId)
      .map(item => item.sourceId));
    const matching = new Set(library.items.filter(item => item.owner === owner && !item.archivedAt)
      .map(item => `${item.english.toLowerCase()}\0${item.meaning}`));
    const now = Date.now();
    let imported = 0;
    for (const word of source) {
      const key = `${word.word.toLowerCase()}\0${word.meaning}`;
      if (recorded.has(word.id) || matching.has(key)) continue;
      const category = categories.find(row => row.id === word.categoryId);
      const subcategory = category?.subcategories.find(row => row.id === word.subcategoryId);
      const parent = ensureCategory(library, category.name, '', category.id);
      const folder = ensureCategory(library, subcategory.name, parent.id, subcategory.id);
      const item = systemItem(word);
      const practiceModeDefaults = requestedModes.filter(mode => {
        if (mode === 'cloze') return Boolean(clozeRange(item));
        if (mode === 'sentence-phonics') return Boolean(sentenceFor(item) && item.sourceSentenceAudio);
        if (!(item.sourceAudio || item.audioId)) return false;
        if (!['word', 'phrase'].includes(item.kind)) return false;
        if (mode === 'phonics' && !phonicsFor(item)) return false;
        if (['zh-en', 'dictation'].includes(mode) && /\w-\w/.test(item.english)) return false;
        return true;
      });
      library.items.unshift({ ...item, practiceModes: practiceModeDefaults, id: newId(), owner,
        categoryId: folder.id, category: categoryPath(library, folder.id),
        status: 'published', version: 1, createdAt: now, updatedAt: now });
      recorded.add(word.id); matching.add(key); imported++;
    }
    return { imported, skipped: selected.length - imported };
  });
}

export function saveCategory(input) {
  teacher();
  const name = text(input.name, 50);
  if (!name) throw new Error('请填写分类名称。');
  return update(data => {
    const library = writable(data);
    const previous = library.categories.find(row => row.id === input.id);
    if (input.id && !previous) throw new Error('找不到该分类。');
    const parentId = input.parentId || '';
    const parent = library.categories.find(row => row.id === parentId);
    if (parentId && (!parent || parent.parentId || parent.id === input.id)) throw new Error('只能在一级分类下创建二级分类。');
    if (previous && parentId && library.categories.some(row => row.parentId === previous.id)) {
      throw new Error('含有二级分类的一级分类不能移动。');
    }
    if (library.categories.some(row => row.id !== input.id && row.parentId === parentId && row.name === name)) {
      throw new Error('同一级已有这个分类名称。');
    }
    const category = previous || { id: newId() };
    Object.assign(category, { name, parentId });
    if (!previous) library.categories.push(category);
    for (const item of library.items) {
      if (item.categoryId === category.id || library.categories.find(row => row.id === item.categoryId)?.parentId === category.id) {
        item.category = categoryPath(library, item.categoryId);
      }
    }
    return category;
  });
}

export function deleteCategory(id) {
  teacher();
  return update(data => {
    const library = writable(data);
    const row = library.categories.find(category => category.id === id);
    if (!row) throw new Error('找不到该分类。');
    if (library.categories.some(category => category.parentId === id) || library.items.some(item => !item.archivedAt && item.categoryId === id)) {
      throw new Error('请先移走分类内的内容，并删除下级分类。');
    }
    library.categories.splice(library.categories.indexOf(row), 1);
  });
}

export function categorizeItems(ids, categoryId) {
  teacher();
  const chosen = unique(ids || []);
  if (!chosen.length) throw new Error('请先选择内容。');
  return update(data => {
    const library = writable(data);
    if (categoryId && !library.categories.some(row => row.id === categoryId)) throw new Error('分类已不存在。');
    const selected = library.items.filter(item => chosen.includes(item.id) && item.owner === owner && !item.archivedAt);
    if (selected.length !== chosen.length) throw new Error('部分内容已不存在。');
    for (const item of selected) {
      item.categoryId = categoryId || '';
      item.category = categoryPath(library, item.categoryId);
      item.updatedAt = Date.now();
    }
    return selected.length;
  });
}

export function generateSentenceDrafts(ids) {
  teacher();
  const selected = unique(ids || []);
  if (!selected.length || selected.length > 30) throw new Error('每次请选择 1 至 30 条单词或短语。');
  return update(data => {
    const library = writable(data);
    const sources = selected.map(id => library.items.find(item => item.id === id && item.owner === owner && !item.archivedAt));
    if (sources.some(item => !item || item.kind === 'sentence')) throw new Error('只能依据已有的单词或短语生成短句。');
    const seen = new Set(library.items.filter(item => !item.archivedAt && item.owner === owner)
      .map(item => `${item.english.toLowerCase()}\0${item.meaning}`));
    const now = Date.now();
    let generated = 0;
    for (const source of sources) {
      if (!source.example || !source.exampleZh) continue;
      const english = expandedEnglish(source.example).replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
      if (english.length > 120) continue;
      let checked;
      try {
        checked = checkItem({ kind: 'sentence', english, meaning: source.exampleZh,
          categoryId: source.categoryId, category: source.category });
      } catch { continue; }
      const key = `${checked.english.toLowerCase()}\0${checked.meaning}`;
      if (seen.has(key)) continue;
      const related = sources.filter(item => checked.english.toLowerCase().includes(item.english.toLowerCase()))
        .map(item => item.id);
      library.items.unshift({ ...checked, id: newId(), owner, sourceItemIds: related.length ? related : [source.id],
        sourceAudio: english === source.example ? source.sourceSentenceAudio || '' : '',
        status: 'draft', version: 1, createdAt: now, updatedAt: now });
      seen.add(key); generated++;
    }
    return { generated, skipped: sources.length - generated };
  });
}

export function saveItem(input, publish = false) {
  teacher();
  const checked = checkItem(input);
  return update(data => {
    const library = writable(data);
    const previous = library.items.find(row => row.id === input.id && row.owner === owner);
    if (input.id && !previous) throw new Error('找不到要编辑的教学内容。');
    if (!checked.categoryId && checked.category) checked.categoryId = ensureCategory(library, checked.category).id;
    if (checked.categoryId && !library.categories.some(row => row.id === checked.categoryId)) throw new Error('分类已不存在。');
    checked.category = checked.categoryId ? categoryPath(library, checked.categoryId) : '';
    if (library.items.some(row => row.id !== input.id && !row.archivedAt && row.owner === owner
      && row.english.toLowerCase() === checked.english.toLowerCase()
      && row.meaning === checked.meaning)) throw new Error('相同的英文内容与中文释义已存在。');
    const now = Date.now();
    const item = { ...previous, ...checked, id: previous?.id || newId(), owner,
      status: publish ? 'published' : 'draft', version: (previous?.version || 0) + 1,
      createdAt: previous?.createdAt || now, updatedAt: now };
    if (previous) Object.assign(previous, item);
    else library.items.unshift(item);
    return item;
  });
}

export function publishItems(ids) {
  teacher();
  const selected = new Set(ids);
  return update(data => {
    const items = writable(data).items.filter(row => selected.has(row.id) && row.owner === owner && !row.archivedAt);
    if (items.length !== selected.size) throw new Error('部分教学内容已不存在，请刷新后重试。');
    const now = Date.now();
    for (const item of items) {
      checkItem(item);
      if (item.status !== 'published') { item.status = 'published'; item.version += 1; item.updatedAt = now; }
    }
    return items.length;
  });
}

export function importItems(rows) {
  teacher();
  if (!rows.length || rows.length > 500) throw new Error('每次请导入 1 至 500 条内容。');
  const checked = rows.map(checkItem);
  return update(data => {
    const library = writable(data);
    const seen = new Set(library.items.filter(row => !row.archivedAt && row.owner === owner)
      .map(row => `${row.english.toLowerCase()}\0${row.meaning}`));
    const now = Date.now();
    const imported = [];
    for (const item of checked) {
      const key = `${item.english.toLowerCase()}\0${item.meaning}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (item.category) {
        const parts = item.category.split(/\s*\/\s*/).map(part => part.trim()).filter(Boolean).slice(0, 2);
        const root = ensureCategory(library, parts[0]);
        const folder = parts[1] ? ensureCategory(library, parts[1], root.id) : root;
        item.categoryId = folder.id;
        item.category = categoryPath(library, folder.id);
      }
      imported.push({ ...item, id: newId(), owner, status: 'draft', version: 1,
        createdAt: now, updatedAt: now });
    }
    library.items.unshift(...imported);
    return { imported: imported.length, skipped: rows.length - imported.length };
  });
}

export function archiveItem(id) {
  teacher();
  return update(data => {
    const library = writable(data);
    const item = library.items.find(row => row.id === id && row.owner === owner && !row.archivedAt);
    if (!item) throw new Error('找不到该内容。');
    if (library.packs.some(pack => !pack.archivedAt && pack.itemIds.includes(id))) {
      throw new Error('此内容已加入教学包，请先从教学包中移除。');
    }
    item.archivedAt = Date.now();
  });
}

export function savePack(input, publish = false) {
  teacher();
  const title = text(input.title, 80);
  const description = text(input.description, 200);
  const itemIds = unique(input.itemIds || []);
  if (!title || !itemIds.length) throw new Error('请填写教学包名称并至少选择一条内容。');
  if (itemIds.length > 200) throw new Error('一个教学包最多放 200 条内容。');
  return update(data => {
    const library = writable(data);
    const previous = library.packs.find(row => row.id === input.id && row.owner === owner);
    if (input.id && !previous) throw new Error('找不到要编辑的教学包。');
    const items = itemIds.map(id => library.items.find(row => row.id === id && row.owner === owner && !row.archivedAt));
    if (items.some(item => !item)) throw new Error('教学包包含已删除的内容。');
    if (publish && items.some(item => item.status !== 'published')) throw new Error('请先发布教学包中的全部内容。');
    const modeItemIds = Object.fromEntries(practiceModes.map(mode => [mode,
      unique(input.modeItemIds?.[mode] || []).filter(id => itemIds.includes(id))]));
    const clozeContexts = Object.fromEntries(modeItemIds.cloze.flatMap(id => {
      const source = clozeContext(items.find(item => item.id === id), library.items);
      return source ? [[id, { sentence: source.sentence, chinese: source.chinese,
        audioId: source.audioId || '', sourceAudio: source.sourceAudio || '' }]] : [];
    }));
    const now = Date.now();
    const pack = { ...previous, id: previous?.id || newId(), owner, title, description, itemIds,
      modeItemIds, clozeContexts,
      status: publish ? 'published' : 'draft', version: (previous?.version || 0) + 1,
      createdAt: previous?.createdAt || now, updatedAt: now };
    if (previous) Object.assign(previous, pack);
    else library.packs.unshift(pack);
    return pack;
  });
}

export function deletePack(id) {
  teacher();
  return update(data => {
    const library = writable(data);
    const pack = library.packs.find(row => row.id === id && row.owner === owner && !row.archivedAt);
    if (!pack) throw new Error('找不到该教学包。');
    const hasHistory = library.allocations.some(row => row.packId === id);
    if (hasHistory) pack.archivedAt = Date.now();
    else library.packs = library.packs.filter(row => row.id !== id);
  });
}

export function allocatePack(input) {
  teacher();
  return update(data => {
    const library = writable(data);
    const pack = library.packs.find(row => row.id === input.packId && row.owner === owner
      && row.status === 'published' && !row.archivedAt);
    if (!pack) throw new Error('请选择已发布的教学包。');
    const classIds = unique(input.classIds || []).filter(id => data.classes.some(group => group.id === id));
    const validStudents = new Set(roster(data).map(row => row.id));
    const studentIds = unique(input.studentIds || []).filter(id => validStudents.has(id));
    if (!classIds.length && !studentIds.length) throw new Error('请至少选择一个班级或学生。');
    const adjustmentIds = unique(input.adjustmentIds || []).filter(id => validStudents.has(id));
    const affected = new Set(studentIds);
    classIds.forEach(id => activeStudents(data).filter(student => studentClasses(data, student).some(group => group.id === id))
      .forEach(student => affected.add(student.id)));
    if (adjustmentIds.some(id => !affected.has(id))) throw new Error('个别调整的学生必须在本次分配对象中。');
    const extraIds = unique(input.extraItemIds || []);
    const baseItems = packItems(library, pack);
    const extraItems = extraIds.map(id => library.items.find(row => row.id === id && row.owner === owner && !row.archivedAt));
    if (baseItems.length !== pack.itemIds.length
      || extraItems.some(item => !item)) throw new Error('教学包包含已删除的内容。');
    const extras = extraItems;
    if (baseItems.some(item => item.status !== 'published')
      || extras.some(item => item.status !== 'published')) {
      throw new Error('分配的内容必须全部处于已发布状态。');
    }
    if (adjustmentIds.length && !extras.length) throw new Error('请为个别学生选择补充或替换的内容。');
    const mode = input.mode === 'replace' ? 'replace' : 'supplement';
    const start = text(input.start, 10) || today();
    const end = text(input.end, 10);
    if (end && end < start) throw new Error('结束日期不能早于开始日期。');
    const snapshot = items => items.map(item => withClozeContext(item, library.items));
    const allocation = {
      id: newId(), owner, packId: pack.id, packTitle: pack.title, packVersion: pack.version,
      classIds, studentIds, adjustmentIds, mode, start, end,
      answerRevealModes: Object.fromEntries(practiceModes.map(practiceMode => [practiceMode,
        typeof input.answerRevealModes?.[practiceMode] === 'boolean' ? input.answerRevealModes[practiceMode] : true])),
      modeItemIds: Object.fromEntries(practiceModes.map(practiceMode => [practiceMode,
        unique(pack.modeItemIds?.[practiceMode] || []).filter(id => pack.itemIds.includes(id))])),
      extraModeItemIds: Object.fromEntries(practiceModes.map(practiceMode => [practiceMode,
        extraItems.filter(item => item.practiceModes?.includes(practiceMode)).map(item => item.id)])),
      items: snapshot(baseItems), extraItems: snapshot(extras), createdAt: Date.now(),
    };
    library.allocations.unshift(allocation);
    return allocation;
  });
}

export function setAllocationAnswerReveal(id, mode, allowAnswerReveal) {
  teacher();
  if (!practiceModes.includes(mode)) throw new Error('请选择有效的练习模式。');
  return update(data => {
    const row = writable(data).allocations.find(item => item.id === id && item.owner === owner && !item.revokedAt);
    if (!row) throw new Error('这项教学分配已不存在。');
    row.answerRevealModes = answerRevealModes(row);
    row.answerRevealModes[mode] = allowAnswerReveal !== false;
    delete row.allowAnswerReveal;
    return row.answerRevealModes[mode];
  });
}

export function revokeAllocations(ids) {
  teacher();
  return update(data => {
    const selected = new Set(ids);
    for (const row of writable(data).allocations) {
      if (row.owner === owner && selected.has(row.id)) row.revokedAt = Date.now();
    }
  });
}

export function studentPlans(data, studentId) {
  const student = activeStudents(data).find(row => row.id === studentId);
  if (!student) return [textbookCourse];
  const groupIds = new Set(studentClasses(data, student).map(row => row.id));
  const date = today();
  return [textbookCourse, ...libraryOf(data).allocations.filter(row => !row.revokedAt && row.start <= date
    && (!row.end || row.end >= date)
    && (row.studentIds.includes(studentId) || row.classIds.some(id => groupIds.has(id))))
    .map(row => {
      const adjusted = row.adjustmentIds.includes(studentId);
      const items = adjusted && row.mode === 'replace' ? row.extraItems : adjusted
        ? [...row.items, ...row.extraItems.filter(item => !row.items.some(base => base.id === item.id))]
        : row.items;
      return { ...row, items, adjusted, answerRevealModes: answerRevealModes(row) };
    }).filter(row => row.items.length)];
}

export function markStudied(allocationId, itemId) {
  if (globalThis.LaokSession.role() !== 'student') throw new Error('请先进入学生版。');
  const studentId = globalThis.LaokSession.student()?.id;
  return update(data => {
    const plan = studentPlans(data, studentId).find(row => row.id === allocationId);
    if (!plan?.items.some(item => item.id === itemId)) throw new Error('找不到这条学习内容。');
    const library = writable(data);
    library.progress ||= {};
    const key = `${studentId}:${allocationId}`;
    library.progress[key] = unique([...(library.progress[key] || []), itemId]);
    return library.progress[key].length;
  });
}

export function studiedIds(data, studentId, allocationId) {
  return libraryOf(data).progress?.[`${studentId}:${allocationId}`] || [];
}
