import { teachingMaterials } from './teaching-materials-data.js';
import { byId, practiceModes } from './questions.js';
import { practiceEligible } from './practice-items.js';

// Apply the collection to older browser workspaces as well as new ones.
// The caller persists upgrades once; later imports and teacher edits stay intact.
export function installTeachingMaterials(data) {
  const material = teachingMaterials;
  if (data.teachingLibrary?.materialImports?.[material.id] >= material.version) return;
  const library = data.teachingLibrary ||= { items: [], packs: [], allocations: [], categories: [] };
  library.items ||= [];
  library.packs ||= [];
  library.allocations ||= [];
  library.categories ||= [];
  const parent = category(material.title, '', material.id);
  const folders = new Map(material.units.map(unit => [unit.number,
    category(unit.name, parent.id, `${material.id}-unit-${unit.number}`)]));
  const retained = new Map();
  const sourceRows = new Map();
  const added = [];
  const now = Date.now();
  for (const row of material.items) {
    const folder = folders.get(row.unit);
    let item = library.items.find(candidate => candidate.id === row.id)
      || library.items.find(candidate => candidate.owner === 'demo-teacher' && candidate.categoryId === folder.id
        && normalize(candidate.english) === normalize(row.english) && candidate.meaning === row.meaning);
    const reference = byId.get(row.systemWordId);
    if (!item) {
      item = {
        id: row.id, owner: 'demo-teacher', status: 'published', version: 1,
        kind: row.kind, english: row.english, meaning: row.meaning, ipa: row.ipa,
        example: row.example, exampleZh: row.exampleZh, exampleOrigin: row.exampleOrigin,
        grade: material.grade, categoryId: folder.id, category: `${parent.name} · ${folder.name}`,
        sourceCollection: material.id, sourceSpellings: [...row.sourceSpellings],
        sourceId: reference?.id || '', sourceAudio: row.sourceAudio || reference?.audio || '',
        sourceSentenceAudio: row.sourceSentenceAudio || (reference?.example === row.example ? reference.sentenceAudio || '' : ''),
        sourceImage: reference?.image || null, audioId: '', imageId: '',
        createdAt: now, updatedAt: now,
      };
      item.practiceModes = practiceModes.filter(mode => practiceEligible(item, mode, { phraseDictation: true }));
      added.push(item);
    } else {
      item.sourceCollection = material.id;
      item.sourceSpellings ||= [...row.sourceSpellings];
      const hadWordAudio = Boolean(item.sourceAudio || item.audioId);
      fillRecordings(item, row);
      // Newly recorded content gains the modes that were unavailable without
      // audio. Preserve intentional mode selections on already playable cards.
      if (!hadWordAudio && item.sourceAudio) {
        item.practiceModes = practiceModes.filter(mode => practiceEligible(item, mode, { phraseDictation: true }));
      }
    }
    item.categoryId = folder.id;
    item.category = `${parent.name} · ${folder.name}`;
    retained.set(item.id, item);
    sourceRows.set(item.id, row);
  }
  library.items.unshift(...added);
  if (!(library.materialCleanups?.[material.id] >= material.cleanupVersion)) {
    cleanPreviousContent();
    (library.materialCleanups ||= {})[material.id] = material.cleanupVersion;
  }
  // Published allocations keep their content snapshots. Only complete missing
  // recordings for the unchanged textbook words/examples within those snapshots.
  for (const allocation of [...library.allocations, ...(library.practiceAllocations || [])]) {
    for (const item of [...(allocation.items || []), ...(allocation.extraItems || [])]) {
      const row = sourceRows.get(item.id);
      if (row) fillRecordings(item, row);
    }
  }
  (library.materialImports ||= {})[material.id] = material.version;
  return true;

  function fillRecordings(item, row) {
    if (normalize(item.english) === normalize(row.english) && !item.audioId) item.sourceAudio ||= row.sourceAudio || '';
    if (normalize(item.example) === normalize(row.example) && !item.sentenceAudioId) item.sourceSentenceAudio ||= row.sourceSentenceAudio || '';
    if (normalize(item.clozeExample) === normalize(row.example) && !item.clozeAudioId) item.clozeSourceAudio ||= row.sourceSentenceAudio || '';
  }

  function cleanPreviousContent() {
    const removed = library.items.filter(item => item.owner === 'demo-teacher' && !retained.has(item.id) && !item.archivedAt);
    const replacements = new Map([...retained.values()].filter(item => !item.archivedAt)
      .map(item => [normalize(item.english), item.id]));
    const remap = new Map(removed.filter(item => item.kind !== 'sentence')
      .map(item => [item.id, replacements.get(normalize(item.english)) || '']));
    const keep = id => retained.has(id) && !retained.get(id).archivedAt;
    const remapped = ids => [...new Set((ids || []).map(id => keep(id) ? id : remap.get(id)).filter(Boolean))];
    const backup = { at: now, itemIds: removed.map(item => item.id), categories: [], packs: [], practicePlans: [] };
    for (const item of removed) {
      item.archivedAt = now;
      item.archivedReason = 'minjiao-grade3-upper-cleanup';
    }
    for (const pack of library.packs) {
      if (pack.owner !== 'demo-teacher' || pack.archivedAt) continue;
      backup.packs.push(structuredClone(pack));
      pack.itemIds = remapped(pack.itemIds);
      if (pack.modeItemIds) {
        pack.modeItemIds = Object.fromEntries(practiceModes.map(mode => [mode,
          remapped(pack.modeItemIds[mode]).filter(id => pack.itemIds.includes(id))]));
      }
      pack.clozeContexts = Object.fromEntries((pack.modeItemIds?.cloze || []).flatMap(id => {
        const item = retained.get(id);
        return item.example ? [[id, { sentence: item.example, chinese: item.exampleZh,
          audioId: item.sentenceAudioId || '', sourceAudio: item.sourceSentenceAudio || '' }]] : [];
      }));
      pack.version = (pack.version || 0) + 1;
      pack.updatedAt = now;
      if (!pack.itemIds.length) { pack.archivedAt = now; pack.archivedReason = 'minjiao-grade3-upper-cleanup'; }
    }
    for (const plan of library.practicePlans || []) {
      if (plan.owner !== 'demo-teacher' || plan.archivedAt) continue;
      backup.practicePlans.push(structuredClone(plan));
      plan.modeItemIds = Object.fromEntries(practiceModes.map(mode => [mode, remapped(plan.modeItemIds?.[mode])]));
      plan.version = (plan.version || 0) + 1;
      plan.updatedAt = now;
      if (!Object.values(plan.modeItemIds).some(ids => ids.length)) {
        plan.archivedAt = now;
        plan.archivedReason = 'minjiao-grade3-upper-cleanup';
      }
    }
    const keptFolders = new Set([parent.id, ...[...folders.values()].map(folder => folder.id)]);
    for (const item of library.items) {
      if (item.owner === 'demo-teacher' || item.archivedAt) continue;
      const folder = library.categories.find(row => row.id === item.categoryId);
      if (folder) { keptFolders.add(folder.id); if (folder.parentId) keptFolders.add(folder.parentId); }
    }
    backup.categories = library.categories.filter(folder => !keptFolders.has(folder.id));
    library.categories = library.categories.filter(folder => keptFolders.has(folder.id));
    (library.materialCleanupArchives ||= {})[material.id] = backup;
  }

  function category(name, parentId, id) {
    let row = library.categories.find(candidate => candidate.id === id)
      || library.categories.find(candidate => candidate.parentId === parentId && candidate.name === name);
    if (!row) {
      row = { id, name, parentId };
      library.categories.push(row);
    }
    row.name = name;
    row.parentId = parentId;
    return row;
  }
}

const normalize = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
