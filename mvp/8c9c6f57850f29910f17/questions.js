import { pilotIds, words } from './words.js';

export const modes = {
  cloze: '中译英短句填空', 'zh-en': '中译英', 'en-zh': '英译中',
  dictation: '单词听写', listen: '词汇听力', spell: '单词拼写',
};
export const practiceModes = ['cloze', 'zh-en', 'en-zh', 'dictation', 'listen'];
export const homeworkModes = ['en-zh', 'zh-en', 'spell', 'listen', 'cloze'];
export const examModes = ['listen', 'dictation', 'en-zh', 'zh-en'];
// Keep the group key used by saved drafts and scores. New papers use dictation.
export const types = { listen: modes.listen, spell: modes.dictation, translate: '英汉互译' };
export const examTypes = questions => questions.some(question => question.mode === 'spell')
  ? { ...types, spell: modes.spell } : types;
export const byId = new Map(words.map(word => [word.id, word]));
export const pilot = pilotIds.map(id => byId.get(id));
const bySubcategory = new Map();
for (const word of words) {
  if (!bySubcategory.has(word.subcategoryId)) bySubcategory.set(word.subcategoryId, []);
  bySubcategory.get(word.subcategoryId).push(word);
}

export function typeOf(mode) {
  if (mode === 'listen') return 'listen';
  return ['spell', 'dictation'].includes(mode) ? 'spell' : 'translate';
}
export const canAsk = (word, mode) => Boolean(word?.word && word.meaning
  && (mode !== 'cloze' || word.cloze)
  && (!['listen', 'dictation'].includes(mode) || word.audio));
export const matchesScope = (word, scope) => !scope || scope === word.categoryId || scope === word.subcategoryId;
export function recordingFor(word, mode, { exam = false } = {}) {
  if (mode === 'cloze') return word?.sentenceAudio;
  if (exam && mode === 'zh-en') return undefined;
  return word?.audio;
}

export function shuffle(values) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export const norm = value => String(value ?? '').normalize('NFKC').replace(/[’‘]/g, "'")
  .trim().replace(/\s+/g, ' ').toLowerCase();

// Existing published 中译英 questions used this exact-word gap.
export function legacyCloze(word) {
  if (!word?.example || !word.exampleZh) return null;
  const target = word.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${target}(?![\\p{L}\\p{N}])`, 'giu');
  const matches = [...word.example.matchAll(pattern)];
  if (matches.length !== 1) return null;
  const match = matches[0];
  return [word.example.slice(0, match.index), word.example.slice(match.index + match[0].length)];
}

function choiceOptions(word, mode) {
  const field = mode === 'listen' ? 'word' : 'meaning';
  const seen = new Set([norm(word[field])]);
  const options = [{ label: word[field], wordId: word.id }];
  for (const item of shuffle(bySubcategory.get(word.subcategoryId))) {
    const key = norm(item[field]);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    options.push({ label: item[field], wordId: item.id });
    if (options.length === 4) break;
  }
  if (options.length < 2) throw new Error(`「${word.word}」所在子分类没有足够的可用选项。`);
  return options.sort((a, b) => a.label.localeCompare(b.label));
}

export function makeQuestion(word, mode, index) {
  if (!Object.hasOwn(modes, mode) || !canAsk(word, mode)) throw new Error('这个词缺少该题型所需资料。');
  const question = {
    id: `q${index + 1}`, wordId: word.id, word: word.word, meaning: word.meaning, mode,
    promptVersion: 2,
    expected: mode === 'en-zh' ? word.meaning : word.word,
    options: (mode === 'listen' || mode === 'en-zh') ? choiceOptions(word, mode) : [],
    letters: mode === 'spell' ? shuffle(Array.from(word.word.toLowerCase()).filter(char => char !== ' ')) : [],
  };
  if (mode === 'cloze') {
    const [start, end] = word.cloze;
    question.expected = word.example.slice(start, end);
    question.context = { before: word.example.slice(0, start), after: word.example.slice(end), chinese: word.exampleZh };
  }
  return question;
}

export const isAnswered = answer => Boolean(norm(answer));
export const isCorrect = (question, answer) => isAnswered(answer) && norm(question.expected) === norm(answer);
