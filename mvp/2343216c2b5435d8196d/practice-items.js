import { sentenceFor } from './sentence-phonics.js';
import { phonicsFor } from './phonics.js';
import { norm } from './questions.js';
import { clozeContext } from './practice-cloze.js';

export function practiceEligible(item, mode, { phraseDictation = false, relatedItems = [] } = {}) {
  if (!item || item.status !== 'published') return false;
  if (mode === 'sentence-phonics') return Boolean(sentenceFor(item) && item.exampleZh
    && (item.sentenceAudioId || item.sourceSentenceAudio));
  if (mode === 'phonics' && !phonicsFor(item)) return false;
  if (mode === 'cloze') return Boolean(clozeContext(item, relatedItems));
  if (!item.audioId && !item.sourceAudio) return false;
  if (!['word', 'phrase'].includes(item.kind) || !item.english || !item.meaning) return false;
  if (mode === 'dictation' && item.kind === 'phrase' && !phraseDictation) return false;
  return !['zh-en', 'dictation'].includes(mode) || !/\w-\w/.test(item.english);
}

export function choicePool(items, mode) {
  const field = mode === 'listen' ? 'english' : 'meaning';
  return ['en-zh', 'listen'].includes(mode) && new Set(items.map(item => norm(item[field]))).size < 2 ? [] : items;
}

export function packModeItems(pack, mode) {
  const base = pack.modeItemIds?.[mode] || [];
  const extra = pack.extraModeItemIds?.[mode] || [];
  const ids = new Set(pack.adjusted && pack.mode === 'replace' ? extra : [...base, ...(pack.adjusted ? extra : [])]);
  return pack.items.filter(item => ids.has(item.id)
    && practiceEligible(item, mode, { phraseDictation: true, relatedItems: pack.items }));
}

export function packPracticeItems(pack, mode) {
  return choicePool(packModeItems(pack, mode), mode);
}
