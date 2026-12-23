import { teachingMaterials } from './teaching-materials-data.js';
import { byId, practiceModes } from './questions.js';
import { practiceEligible } from './practice-items.js';

// Apply the collection to older browser workspaces as well as new ones.
// Subsequent writes persist the marker together with edits and deletions.
export function installTeachingMaterials(data) {
  const material = teachingMaterials;
  if (data.teachingLibrary?.materialImports?.[material.id] >= material.version) return;
  const library = data.teachingLibrary ||= { items: [], packs: [], allocations: [], categories: [] };
  library.categories ||= [];
  const parent = category(material.title, '', material.id);
  const folders = new Map(material.units.map(unit => [unit.number,
    category(unit.name, parent.id, `${material.id}-unit-${unit.number}`)]));
  const ids = new Set(library.items.map(item => item.id));
  const existing = new Set(library.items.filter(item => item.owner === 'demo-teacher')
    .map(item => `${item.categoryId}\0${item.english.toLowerCase()}\0${item.meaning}`));
  const added = [];
  const now = Date.now();
  for (const row of material.items) {
    const folder = folders.get(row.unit);
    const key = `${folder.id}\0${row.english.toLowerCase()}\0${row.meaning}`;
    if (ids.has(row.id) || existing.has(key)) continue;
    const reference = byId.get(row.systemWordId);
    const item = {
      id: row.id, owner: 'demo-teacher', status: 'published', version: 1,
      kind: row.kind, english: row.english, meaning: row.meaning, ipa: row.ipa,
      example: row.example, exampleZh: row.exampleZh, exampleOrigin: row.exampleOrigin,
      grade: material.grade, categoryId: folder.id, category: `${parent.name} · ${folder.name}`,
      sourceCollection: material.id, sourceSpellings: [...row.sourceSpellings],
      sourceId: reference?.id || '', sourceAudio: reference?.audio || '',
      sourceSentenceAudio: reference?.example === row.example ? reference.sentenceAudio || '' : '',
      sourceImage: reference?.image || null, audioId: '', imageId: '',
      createdAt: now, updatedAt: now,
    };
    item.practiceModes = practiceModes.filter(mode => practiceEligible(item, mode, { phraseDictation: true }));
    added.push(item);
    ids.add(row.id);
    existing.add(key);
  }
  library.items.unshift(...added);
  (library.materialImports ||= {})[material.id] = material.version;

  function category(name, parentId, id) {
    let row = library.categories.find(candidate => candidate.id === id)
      || library.categories.find(candidate => candidate.parentId === parentId && candidate.name === name);
    if (!row) {
      row = { id, name, parentId };
      library.categories.push(row);
    }
    return row;
  }
}
