import { teachingMaterials } from './teaching-materials-data.js';
import { byId, practiceModes } from './questions.js';
import { practiceEligible } from './practice-items.js';

// Apply the collection to older browser workspaces as well as new ones.
// The caller persists upgrades once; later imports and teacher edits stay intact.
export function installTeachingMaterials(data) {
  const material = teachingMaterials;
  if (data.teachingLibrary?.materialImports?.[material.id] >= material.version) return repairPictures(data.teachingLibrary);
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
    item.version = Math.max(item.version || 1, material.version);
    item.sourceId = reference?.id || item.sourceId || '';
    item.sourceImage ||= reference?.image || null;
    if (practiceEligible(item, 'sentence-phonics') && !item.practiceModes?.includes('sentence-phonics')) (item.practiceModes ||= []).push('sentence-phonics');
    if (practiceEligible(item, 'phonics') && !item.practiceModes?.includes('phonics')) (item.practiceModes ||= []).push('phonics');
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
  // Refresh textbook recording references in saved allocation snapshots while
  // retaining teacher edits and uploaded media.
  for (const allocation of [...library.allocations, ...(library.practiceAllocations || [])]) {
    for (const item of [...(allocation.items || []), ...(allocation.extraItems || [])]) {
      const row = sourceRows.get(item.id);
      if (row) fillRecordings(item, row);
    }
  }
  upgradePhonics();
  repairSavedQuestions();
  (library.materialImports ||= {})[material.id] = material.version;
  return true;

  function fillRecordings(item, row) {
    if (normalize(item.english) === normalize(row.english) && !item.audioId) item.sourceAudio = row.sourceAudio || item.sourceAudio || '';
    if (normalize(item.example) === normalize(row.example) && !item.sentenceAudioId) item.sourceSentenceAudio = row.sourceSentenceAudio || item.sourceSentenceAudio || '';
    if (normalize(item.clozeExample) === normalize(row.example) && !item.clozeAudioId) item.clozeSourceAudio = row.sourceSentenceAudio || item.clozeSourceAudio || '';
  }

  function upgradePhonics() {
    const eligible = ids => [...new Set(ids || [])].filter(id => retained.has(id)
      && practiceEligible(retained.get(id), 'phonics'));
    for (const pack of library.packs) {
      if (pack.archivedAt) continue;
      pack.modeItemIds ||= {};
      pack.modeItemIds.phonics = eligible(pack.itemIds);
      pack.modeItemIds['sentence-phonics'] = (pack.itemIds || []).filter(id=>practiceEligible(retained.get(id),'sentence-phonics'));
      pack.version = (pack.version || 0) + 1;
      pack.updatedAt = now;
    }
    for (const plan of library.practicePlans || []) {
      if (plan.archivedAt) continue;
      const ids = Object.values(plan.modeItemIds || {}).flat();
      plan.modeItemIds ||= {};
      plan.modeItemIds.phonics = eligible(ids);
      plan.modeItemIds['sentence-phonics'] = [...new Set(ids)].filter(id=>practiceEligible(retained.get(id),'sentence-phonics'));
      plan.version = (plan.version || 0) + 1;
      plan.updatedAt = now;
    }
    for (const row of [...library.allocations, ...(library.practiceAllocations || [])]) {
      if (row.revokedAt) continue;
      row.modeItemIds ||= {};
      row.extraModeItemIds ||= {};
      row.modeItemIds.phonics = eligible((row.items || []).map(item => item.id));
      row.modeItemIds['sentence-phonics'] = (row.items || []).filter(item=>practiceEligible(item,'sentence-phonics')).map(item=>item.id);
      row.extraModeItemIds['sentence-phonics'] = (row.extraItems || []).filter(item=>practiceEligible(item,'sentence-phonics')).map(item=>item.id);
      row.extraModeItemIds.phonics = eligible((row.extraItems || []).map(item => item.id));
      row.version = (row.version || 0) + 1;
      for (const item of [...(row.items || []), ...(row.extraItems || [])]) {
        if (retained.has(item.id)) item.version = Math.max(item.version || 1, material.version);
      }
    }
  }

  function repairSavedQuestions() {
    const byEnglish = new Map(material.items.map(row => [normalize(row.english), row]));
    const repair = question => {
      if (!question) return;
      const row = byEnglish.get(normalize(question.word || question.item?.word));
      if (!row || !question.item) return;
      const item = question.item;
      item.fallbackAudio = row.sourceAudio;
      item.fallbackSentenceAudio = normalize(item.example) === normalize(row.example)
        && (!question.context || normalize(question.context.before + question.expected + question.context.after) === normalize(row.example)) ? row.sourceSentenceAudio : '';
      if (!item.audio?.startsWith('media:')) item.audio = row.sourceAudio;
      if (normalize(item.example) === normalize(row.example) && !item.sentenceAudio?.startsWith('media:')) {
        item.sentenceAudio = row.sourceSentenceAudio;
      }
    };
    for (const field of ['practiceFavorites', 'practiceMistakes']) {
      for (const entries of Object.values(data[field] || {})) {
        for (const entry of Object.values(entries)) repair(entry.question);
      }
    }
    try {
      for (const key of Object.keys(sessionStorage)) {
        if (!key.startsWith('laok-practice:')) continue;
        const saved = JSON.parse(sessionStorage.getItem(key));
        if (!Array.isArray(saved?.questions)) continue;
        saved.questions.forEach(repair);
        sessionStorage.setItem(key, JSON.stringify(saved));
      }
    } catch { /* A corrupt legacy draft must not prevent reading the library. */ }
  }

  function cleanPreviousContent() {
    const previous = new Map(library.items.map(item => [item.id, item]));
    const byEnglish = new Map([...retained.values()].map(item => [normalize(item.english), item]));
    const replacement = id => retained.get(id) || (previous.get(id)?.kind !== 'sentence'
      && byEnglish.get(normalize(previous.get(id)?.english)));
    const remapped = ids => [...new Set((ids || []).map(id => replacement(id)?.id).filter(Boolean))];
    // Delete old source cards, generated examples and the previous hidden archive.
    library.items = [...retained.values()];
    library.categories = [parent, ...folders.values()];
    delete library.materialCleanupArchives;
    for (const pack of library.packs) {
      pack.itemIds = remapped(pack.itemIds);
      pack.modeItemIds = Object.fromEntries(practiceModes.map(mode => [mode,
        (mode === 'phonics' || !pack.modeItemIds ? pack.itemIds : remapped(pack.modeItemIds[mode]))
          .filter(id => pack.itemIds.includes(id) && practiceEligible(retained.get(id), mode, { phraseDictation: true }))]));
      pack.clozeContexts = {};
      pack.version = (pack.version || 0) + 1;
      if (!pack.itemIds.length) pack.archivedAt = now;
    }
    for (const plan of library.practicePlans || []) {
      plan.modeItemIds = Object.fromEntries(practiceModes.map(mode => [mode,
        remapped(plan.modeItemIds?.[mode]).filter(id => practiceEligible(retained.get(id), mode, { phraseDictation: true }))]));
      plan.version = (plan.version || 0) + 1;
      if (!Object.values(plan.modeItemIds).some(ids => ids.length)) plan.archivedAt = now;
    }
    for (const allocation of [...library.allocations, ...(library.practiceAllocations || [])]) {
      for (const field of ['items', 'extraItems']) allocation[field] = [...new Map((allocation[field] || [])
        .map(item => (retained.get(item.id) || (item.kind !== 'sentence' && byEnglish.get(normalize(item.english)))))
        .filter(Boolean).map(item => [item.id, structuredClone(item)])).values()];
      for (const field of ['modeItemIds', 'extraModeItemIds']) {
        allocation[field] = Object.fromEntries(practiceModes.map(mode => [mode,
          remapped(allocation[field]?.[mode]).filter(id => practiceEligible(retained.get(id), mode, { phraseDictation: true }))]));
      }
      allocation.version = (allocation.version || 0) + 1;
      if (!allocation.items.length && !allocation.extraItems.length) allocation.revokedAt = now;
    }
    // Keep dates, scores, totals and check-ins, while deleting obsolete question
    // bodies in mistakes, favorites, papers and saved result snapshots.
    const obsoleteIds = new Set([...previous.keys()].filter(id => !retained.has(id)));
    const obsolete = id => typeof id === 'string' && (/^C0[1-8]-/.test(id) || obsoleteIds.has(id));
    function clean(value) {
      if (!value || typeof value !== 'object') return value;
      if (obsolete(value.wordId) || obsolete(value.sourceId)
        || value.question && (obsolete(value.question.wordId) || obsolete(value.question.sourceId))) return undefined;
      if (Array.isArray(value)) return value.map(clean).filter(item => item !== undefined);
      for (const key of Object.keys(value)) {
        const next = clean(value[key]);
        if (next === undefined) delete value[key]; else value[key] = next;
      }
      return value;
    }
    const previousQuestionCounts = new Map((data.coursework?.tasks || []).map(task => [task.id, task.questions?.length || 0]));
    for (const field of ['practiceMistakes', 'practiceFavorites', 'papers', 'coursework', 'homework', 'exams', 'homeworkAttempts', 'examAttempts']) {
      if (data[field]) clean(data[field]);
    }
    for (const task of data.coursework?.tasks || []) {
      if ((task.questions?.length || 0) < previousQuestionCounts.get(task.id)) {
        task.dueAt = Math.min(task.dueAt, now);
        task.startAt = Math.min(task.startAt, now);
        task.contentRetired = true;
      }
    }
    if (data.coursework) data.coursework.drafts = [];
    data.assignments = (data.assignments || []).filter(row => !/^C0[1-8]/.test(row.scope || ''));
    try {
      for (const key of Object.keys(sessionStorage)) {
        if (/^laok-(practice|self-test)/.test(key)) sessionStorage.removeItem(key);
      }
    } catch { /* Storage may be disabled; the new content version also invalidates drafts. */ }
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

// Refresh bundled illustrations on the original entries and allocation
// snapshots without changing versions or replacing teacher uploads.
function repairPictures(library) {
  let changed = false;
  const rows = [...(library.items || []), ...[...(library.allocations || []), ...(library.practiceAllocations || [])]
    .flatMap(allocation => [...(allocation.items || []), ...(allocation.extraItems || [])])];
  for (const item of rows) {
    if (item.imageId) continue;
    const reference = byId.get(item.sourceId || item.id);
    if (!reference?.image || normalize(reference.word) !== normalize(item.english)) continue;
    if (item.sourceImage) {
      const bundled = item.sourceCollection === teachingMaterials.id
        && normalize(reference.example) === normalize(item.example)
        && /^assets\/images\/[a-f0-9]{64}\.webp$/.test(item.sourceImage.src || '');
      if (!bundled || Object.keys(reference.image).every(key => item.sourceImage[key] === reference.image[key])) continue;
    }
    item.sourceImage = reference.image;
    changed = true;
  }
  return changed;
}
