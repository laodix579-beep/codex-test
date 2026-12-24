import { words } from './words.js';
import { practiceModes } from './questions.js';
import { practiceEligible } from './practice-items.js';

export const textbookPackId = 'minjiao-g3-upper-2024-course';
const items = words.map(word => ({ id: word.id, sourceId: word.id, owner: 'system', status: 'published',
  version: 3, kind: word.word.includes(' ') ? 'phrase' : 'word', english: word.word, meaning: word.meaning,
  ipa: word.ipa, example: word.example, exampleZh: word.exampleZh,
  sourceCollection: 'minjiao-g3-upper-2024', categoryId: word.subcategoryId,
  sourceAudio: word.audio, sourceSentenceAudio: word.sentenceAudio, sourceImage: word.image }));
const modeItemIds = Object.fromEntries(practiceModes.map(mode => [mode,
  items.filter(item => practiceEligible(item, mode, { phraseDictation: true })).map(item => item.id)]));
export const textbookCourse = {
  id: textbookPackId, packId: textbookPackId, packTitle: '三年级英语上册', title: '三年级英语上册',
  version: 3, packVersion: 3, builtIn: true, adjusted: false, items, extraItems: [], modeItemIds, extraModeItemIds: {},
  classIds: [], studentIds: [], adjustmentIds: [], start: '2024-01-01', end: '',
  answerRevealModes: Object.fromEntries(practiceModes.map(mode => [mode, true])),
};
