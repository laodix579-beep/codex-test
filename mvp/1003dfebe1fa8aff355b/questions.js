import { pilotIds, words } from './words.js';

export const modes = {
  'en-zh': '英译中', 'zh-en': '中译英', spell: '单词拼写', listen: '词汇听力',
};
export const types = { listen: '词汇听力', spell: '单词拼写', translate: '英汉互译' };
export const byId = new Map(words.map(word => [word.id, word]));
export const pilot = pilotIds.map(id => byId.get(id));
const bySubcategory = new Map();
for (const word of words) {
  if (!bySubcategory.has(word.subcategoryId)) bySubcategory.set(word.subcategoryId, []);
  bySubcategory.get(word.subcategoryId).push(word);
}

export const typeOf = mode => (mode === 'listen' || mode === 'spell') ? mode : 'translate';
export const canAsk = (word, mode) => Boolean(word?.word && word.meaning && (mode !== 'listen' || word.audio));
export const matchesScope = (word, scope) => !scope || scope === word.categoryId || scope === word.subcategoryId;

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

export function cloze(word) {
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
  return {
    id: `q${index + 1}`, wordId: word.id, word: word.word, meaning: word.meaning, mode,
    expected: mode === 'en-zh' ? word.meaning : word.word,
    options: (mode === 'listen' || mode === 'en-zh') ? choiceOptions(word, mode) : [],
    letters: mode === 'spell' ? shuffle(Array.from(word.word.toLowerCase()).filter(char => char !== ' ')) : [],
  };
}

export const isAnswered = answer => Boolean(norm(answer));
export const isCorrect = (question, answer) => isAnswered(answer) && norm(question.expected) === norm(answer);
