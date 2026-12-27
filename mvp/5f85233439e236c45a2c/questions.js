import { sentenceFor, sentenceQuestion, sentenceCorrect } from './sentence-phonics.js';
import { pilotIds, words } from './words.js';
import { phonicsFor, correctGroups, phonicsQuestion } from './phonics.js';
import { recordingPath } from './pronunciation.js';

export const modes = {
  cloze: '中译英短句填空', 'zh-en': '中译英', 'en-zh': '英译中',
  'sentence-phonics': '短句自然拼读', phonics: '自然拼读', dictation: '单词听写', listen: '词汇听力', spell: '单词拼写',
};
export const practiceModes = ['cloze', 'zh-en', 'en-zh', 'listen', 'dictation', 'phonics', 'sentence-phonics'];
export const homeworkModes = ['en-zh', 'zh-en', 'spell', 'listen', 'cloze'];
export const examModes = ['listen', 'dictation', 'en-zh', 'zh-en'];
// Keep the group key used by saved drafts and scores. New papers use dictation.
export const types = { listen: modes.listen, spell: modes.dictation, translate: '英汉互译' };
export const examTypes = questions => questions.some(question => question.mode === 'spell')
  ? { ...types, spell: modes.spell } : types;
export const byId = new Map(words.map(word => [word.id, word]));
const byEnglish = new Map(words.map(word => [word.word.toLowerCase(), word]));
export function canonicalWord(item) {
  const text = String(item?.english || item?.word || '').trim().toLowerCase();
  const original = byId.get(item?.sourceId || item?.id);
  return original?.word.toLowerCase() === text ? original : byEnglish.get(text);
}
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
  && (mode !== 'phonics' || phonicsFor(word) && word.audio)
  && (mode !== 'sentence-phonics' || sentenceFor(word) && word.sentenceAudio)
  && (!['listen', 'dictation'].includes(mode) || word.audio)
  // Until hyphen entry has its own lesson, do not draw new fill-in questions.
  && (!['cloze', 'zh-en', 'dictation', 'spell'].includes(mode)
    || !/\w-\w/.test(mode === 'cloze' && word.cloze
      ? word.example.slice(...word.cloze) : word.word)));
export const matchesScope = (word, scope) => !scope || scope === word.categoryId || scope === word.subcategoryId;
export function recordingFor(word, mode, { exam = false } = {}) {
  if (exam && mode === 'zh-en') return undefined;
  return recordingPath(['cloze','sentence-phonics'].includes(mode) ? word?.sentenceAudio : word?.audio);
}

export function britishPhonetic(word) {
  if (word?.ipa) return word.ipa;
  if (!word?.audio) return '';
  return words.find(original => original.audio === word.audio && original.word === word.word)?.ipa || '';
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

const contractions = {
  "i'm": 'i am', "it's": 'it is', "you're": 'you are', "don't": 'do not',
  "that's": 'that is', "what's": 'what is', "let's": 'let us', "i'll": 'i will',
};
const contractionPattern = /\b(?:i['’‘]m|it['’‘]s|you['’‘]re|don['’‘]t|that['’‘]s|what['’‘]s|let['’‘]s|i['’‘]ll)\b/gi;

// Reserved for old saved questions and later contraction lessons. Newly
// generated questions already use these full forms in their compiled bank.
export function expandedEnglish(value) {
  return String(value ?? '').normalize('NFKC')
    .replace(contractionPattern, found => {
      const full = contractions[found.toLowerCase().replace(/[’‘]/g, "'")];
      return found[0] === found[0].toUpperCase() ? full[0].toUpperCase() + full.slice(1) : full;
    });
}

const bareContractions = {
  iam: 'i am', its: 'it is', youre: 'you are', dont: 'do not',
  thats: 'that is', whats: 'what is', lets: 'let us', ill: 'i will',
};

export function englishWords(value, { contractionSlots = false } = {}) {
  const text = contractionSlots ? String(value ?? '').normalize('NFKC') : expandedEnglish(value);
  const matches = [...text.matchAll(/[a-z0-9]+(?:['’‘-][a-z0-9]+)*/gi)];
  return matches.map((match, index) => {
    const after = text.slice(match.index + match[0].length, matches[index + 1]?.index ?? text.length);
    return { word: match[0], suffix: after.replace(/\s+/g, '') };
  });
}

function comparable(value, expected = '') {
  const full = expandedEnglish(value).toLowerCase();
  const allowedBare = Object.entries(bareContractions).reduce((text, [bare, expanded]) =>
    expected.includes(expanded) ? text.replace(new RegExp(`\\b${bare}\\b`, 'g'), expanded) : text, full);
  return allowedBare.replace(/[.,!?;:，。！？；：“”‘’"'()]/g, '')
    .replace(/[-‐‑‒–—]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function matchesEnglish(expected, answer) {
  const standard = comparable(expected);
  const actual = comparable(answer, standard);
  return Boolean(actual) && (actual === standard || expected.includes('-')
    && actual === comparable(expected.replace(/[-‐‑‒–—]/g, '')));
}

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
    letters: mode === 'spell' ? shuffle(Array.from(word.word.toLowerCase()).filter(char => /[a-z0-9]/.test(char))) : [],
  };
  if (mode === 'phonics') question.phonics = phonicsQuestion(word);
  if (mode === 'sentence-phonics') {question.sentence=sentenceQuestion({example:word.example,exampleZh:word.exampleZh});question.expected=word.example;}
  if (mode === 'cloze') {
    const [start, end] = word.cloze;
    question.expected = word.example.slice(start, end);
    question.context = { before: word.example.slice(0, start), after: word.example.slice(end), chinese: word.exampleZh };
  }
  return question;
}

export const isAnswered = answer => Boolean(norm(answer));
export const isCorrect = (question, answer) => isAnswered(answer) && (
  question.mode === 'sentence-phonics' ? sentenceCorrect(question, answer)
    : question.mode === 'phonics' ? correctGroups(question, answer)
    : question.mode === 'en-zh' ? norm(question.expected) === norm(answer)
    : matchesEnglish(question.expected, answer));
