import { englishWords } from './questions.js';

const cleanEnglish = value => String(value || '').replace(/[’‘]/g, "'").trim();
const escaped = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function findRange(sentenceValue, targetValue) {
  const sentence = cleanEnglish(sentenceValue);
  const target = cleanEnglish(targetValue);
  if (!target || !/^[A-Za-z0-9 ]+$/.test(target) || !englishWords(target).length || /\w-\w/.test(target)) return null;
  const pattern = escaped(target).replace(/\s+/g, '\\s+');
  const matches = [...sentence.matchAll(new RegExp(`(?<![A-Za-z0-9])${pattern}(?![A-Za-z0-9])`, 'gi'))];
  return matches.length === 1 ? [matches[0].index, matches[0].index + matches[0][0].length] : null;
}

function sourceFor(item, relatedItems) {
  if (item?.kind === 'sentence' && item.english && item.clozeText && item.meaning) {
    const source = { sentence: item.english, target: item.clozeText, chinese: item.meaning,
      audioId: item.audioId, sourceAudio: item.sourceSentenceAudio || item.sourceAudio };
    if (findRange(source.sentence, source.target)) return source;
  }
  if (!['word', 'phrase'].includes(item?.kind) || !item.english) return null;
  if (item.clozeExample && item.clozeExampleZh) {
    const source = { sentence: item.clozeExample, target: item.english, chinese: item.clozeExampleZh,
      audioId: item.clozeAudioId, sourceAudio: item.clozeSourceAudio };
    if (findRange(source.sentence, source.target)) return source;
  }
  if (item.example && item.exampleZh) {
    const source = { sentence: item.example, target: item.english, chinese: item.exampleZh,
      audioId: item.clozeAudioId, sourceAudio: item.sourceSentenceAudio || item.clozeSourceAudio };
    if (findRange(source.sentence, source.target)) return source;
  }
  const pattern = new RegExp(`(^|[^A-Za-z0-9])${escaped(item.english)}(?![A-Za-z0-9])`, 'i');
  const related = relatedItems.filter(row => row.id !== item.id && ['phrase', 'sentence'].includes(row.kind)
    && row.english && row.meaning && (row.sourceItemIds?.includes(item.id) || pattern.test(row.english))
    && findRange(row.english, item.english))
    .sort((left, right) => Number(right.sourceItemIds?.includes(item.id)) - Number(left.sourceItemIds?.includes(item.id))
      || ['sentence', 'phrase'].indexOf(left.kind) - ['sentence', 'phrase'].indexOf(right.kind));
  const row = related[0];
  return row ? { sentence: row.english, target: item.english, chinese: row.meaning,
    audioId: row.audioId, sourceAudio: row.sourceSentenceAudio || row.sourceAudio } : null;
}

export function clozeSource(item, relatedItems = []) {
  return sourceFor(item, relatedItems);
}

export function clozeRange(item, relatedItems = []) {
  const source = sourceFor(item, relatedItems);
  return source ? findRange(source.sentence, source.target) : null;
}

export function clozeContext(item, relatedItems = []) {
  const source = sourceFor(item, relatedItems);
  const range = source ? findRange(source.sentence, source.target) : null;
  return source && range ? { ...source, range } : null;
}

export function withClozeContext(item, relatedItems = []) {
  const source = clozeContext(item, relatedItems);
  return source ? { ...item, clozeExample: source.sentence, clozeExampleZh: source.chinese,
    clozeAudioId: source.audioId || '', clozeSourceAudio: source.sourceAudio || '' } : item;
}
