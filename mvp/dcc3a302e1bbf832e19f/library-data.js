import { activeStudents, newId, read, roster, studentClasses, update } from './store.js';
import { expandedEnglish } from './questions.js';
import { categories } from './catalog.js';
import { words } from './words.js';

const blank = () => ({ items: [], packs: [], allocations: [] });
export const libraryOf = data => data.teachingLibrary || blank();
const writable = data => data.teachingLibrary ||= blank();
const owner = 'demo-teacher';
const today = () => globalThis.LaokSession.dateKey();
const text = (value, limit) => String(value ?? '').trim().slice(0, limit);
const unique = values => [...new Set(values)];
const systemWords = new Map(words.map(word => [word.id, word]));
const wordsBySubcategory = new Map();
for (const word of words) {
  if (!wordsBySubcategory.has(word.subcategoryId)) wordsBySubcategory.set(word.subcategoryId, []);
  wordsBySubcategory.get(word.subcategoryId).push(word);
}

// Built-in packs are derived from the published catalog so existing teacher
// data stays small and every second-level category retains its source order.
export const systemPacks = categories.flatMap(category => category.subcategories.map((subcategory, index) => ({
  id: `system:${subcategory.id}`, owner: 'system', source: 'system', status: 'published', version: 1,
  categoryId: category.id, categoryName: category.name, subcategoryId: subcategory.id,
  title: `${category.name} · ${subcategory.name}`, image: subcategory.image, position: index + 1,
  itemIds: (wordsBySubcategory.get(subcategory.id) || []).map(word => word.id),
})));
const systemPacksById = new Map(systemPacks.map(pack => [pack.id, pack]));

export function systemItem(word) {
  if (!word) return null;
  const category = categories.find(row => row.id === word.categoryId);
  const subcategory = category?.subcategories.find(row => row.id === word.subcategoryId);
  return {
    id: word.id, owner: 'system', status: 'published', version: 1,
    kind: /[.!?]/.test(word.word) ? 'sentence' : word.word.includes(' ') ? 'phrase' : 'word',
    english: word.word, meaning: word.meaning, ipa: word.ipa || '',
    example: word.example || '', exampleZh: word.exampleZh || '',
    category: subcategory?.name || category?.name || '', grade: '',
    sourceAudio: word.audio || '', sourceImage: word.image || null,
  };
}

export function packItems(library, pack) {
  return pack.source === 'system'
    ? pack.itemIds.map(id => systemItem(systemWords.get(id))).filter(Boolean)
    : pack.itemIds.map(id => library.items.find(item => item.id === id && !item.archivedAt)).filter(Boolean);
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
    grade: text(input.grade, 40), audioId: text(input.audioId, 80),
    imageId: text(input.imageId, 80), sourceAudio: text(input.sourceAudio, 250),
  };
}

export function teacherLibrary() {
  teacher();
  const data = read();
  const library = libraryOf(data);
  return { data, library, items: library.items.filter(item => item.owner === owner && !item.archivedAt),
    packs: library.packs.filter(pack => pack.owner === owner && !pack.archivedAt),
    systemPacks, allocations: library.allocations.filter(row => row.owner === owner && !row.revokedAt) };
}

export function saveItem(input, publish = false) {
  teacher();
  const checked = checkItem(input);
  return update(data => {
    const library = writable(data);
    const previous = library.items.find(row => row.id === input.id && row.owner === owner);
    if (input.id && !previous) throw new Error('找不到要编辑的教学内容。');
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
    const now = Date.now();
    const pack = { ...previous, id: previous?.id || newId(), owner, title, description, itemIds,
      status: publish ? 'published' : 'draft', version: (previous?.version || 0) + 1,
      createdAt: previous?.createdAt || now, updatedAt: now };
    if (previous) Object.assign(previous, pack);
    else library.packs.unshift(pack);
    return pack;
  });
}

export function archivePack(id) {
  teacher();
  return update(data => {
    const pack = writable(data).packs.find(row => row.id === id && row.owner === owner && !row.archivedAt);
    if (!pack) throw new Error('找不到该教学包。');
    pack.archivedAt = Date.now();
  });
}

export function allocatePack(input) {
  teacher();
  return update(data => {
    const library = writable(data);
    const pack = library.packs.find(row => row.id === input.packId && row.owner === owner
      && row.status === 'published' && !row.archivedAt) || systemPacksById.get(input.packId);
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
    const extraPackIds = unique(input.extraPackIds || []);
    const baseItems = packItems(library, pack);
    const extraPacks = extraPackIds.map(id => library.packs.find(row => row.id === id && row.owner === owner
      && row.status === 'published' && !row.archivedAt) || systemPacksById.get(id));
    if (extraPacks.some(row => !row)) throw new Error('补充教学包已不存在。');
    const extraItems = extraIds.map(id => library.items.find(row => row.id === id && row.owner === owner && !row.archivedAt)
      || systemItem(systemWords.get(id)));
    if (baseItems.length !== pack.itemIds.length
      || extraPacks.some(row => packItems(library, row).length !== row.itemIds.length)
      || extraItems.some(item => !item)) throw new Error('教学包包含已删除的内容。');
    const extras = [...new Map([
      ...extraItems, ...extraPacks.flatMap(row => packItems(library, row)),
    ].map(item => [item.id, item])).values()];
    if (baseItems.some(item => item.status !== 'published')
      || extras.some(item => item.status !== 'published')) {
      throw new Error('分配的内容必须全部处于已发布状态。');
    }
    if (adjustmentIds.length && !extras.length) throw new Error('请为个别学生选择补充或替换的内容。');
    const mode = input.mode === 'replace' ? 'replace' : 'supplement';
    const start = text(input.start, 10) || today();
    const end = text(input.end, 10);
    if (end && end < start) throw new Error('结束日期不能早于开始日期。');
    const snapshot = items => items.map(item => ({ ...item }));
    const allocation = {
      id: newId(), owner, packId: pack.id, packTitle: pack.title, packVersion: pack.version,
      classIds, studentIds, adjustmentIds, mode, start, end,
      items: snapshot(baseItems), extraItems: snapshot(extras), createdAt: Date.now(),
    };
    library.allocations.unshift(allocation);
    return allocation;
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
  if (!student) return [];
  const groupIds = new Set(studentClasses(data, student).map(row => row.id));
  const date = today();
  return libraryOf(data).allocations.filter(row => !row.revokedAt && row.start <= date
    && (!row.end || row.end >= date)
    && (row.studentIds.includes(studentId) || row.classIds.some(id => groupIds.has(id))))
    .map(row => {
      const adjusted = row.adjustmentIds.includes(studentId);
      const items = adjusted && row.mode === 'replace' ? row.extraItems : adjusted
        ? [...row.items, ...row.extraItems.filter(item => !row.items.some(base => base.id === item.id))]
        : row.items;
      return { ...row, items, adjusted };
    }).filter(row => row.items.length);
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
