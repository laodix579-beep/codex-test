import { sentenceCourse } from './sentence-phonics-data.js';
import { selectedGroups } from './phonics.js';

export const sentenceMode = 'sentence-phonics';
const norm = text => String(text || '').trim().replace(/’/g, "'").replace(/\s+/g, ' ').toLowerCase();
export function sentenceFor(item) {
  return sentenceCourse.entries[norm(item?.example)] || null;
}
export function sentenceQuestion(item) {
  const source = sentenceFor(item);
  if (!source) throw new Error('这条例句还没有完成逐词拼读校对。');
  return { ...structuredClone(source), chinese: item.exampleZh || source.chinese, revision: sentenceCourse.version };
}
export function sentenceLesson(question) {
  const saved=question.sentence;
  return saved.chunks ? saved : {...sentenceCourse.entries[norm(saved.text)],chinese:saved.chinese};
}
export function sentenceChunks(question) { return sentenceLesson(question).chunks; }
export function sentenceBlockRecording(text, locale) {
  return sentenceCourse.blockAudio?.[norm(text)]?.[locale === 'en-GB' ? 1 : 0];
}
export function sentenceWordSpec(question, index) {
  const token = sentenceLesson(question).tokens[index];
  const entry = sentenceCourse.lexicon[token.key];
  const groups = [...entry.groups];
  if (/^[A-Z]/.test(token.text)) groups[0] = groups[0][0].toUpperCase() + groups[0].slice(1);
  const candidates = [...groups];
  for (const filler of ['sh','ch','th','ee','oo','a','i','s','t']) {
    if (!candidates.some(group => norm(group) === filler)) candidates.push(filler);
    if (candidates.length >= Math.max(5, groups.length + 2)) break;
  }
  // Deterministic token order keeps saved answers and card focus stable.
  const shift = (index + groups.length) % candidates.length;
  return { ...entry, meaning:token.meaning||entry.meaning, groups, candidates: [...candidates.slice(shift), ...candidates.slice(0,shift)], text: token.text, after: token.after };
}
export function sentenceWordCorrect(question, index, answer) {
  return selectedGroups(answer).map(norm).join('|') === sentenceWordSpec(question,index).groups.map(norm).join('|');
}
export function sentenceOrderCorrect(question, assembly) {
  const tokens = sentenceChunks(question);
  return assembly.length === tokens.length && new Set(assembly).size === tokens.length
    && assembly.every((id,index) => Number.isInteger(id) && tokens[id] && norm(tokens[id].text) === norm(tokens[index].text));
}
export function sentenceProgress(question, value) {
  const lesson=sentenceLesson(question),count=lesson.tokens.length,chunks=lesson.chunks;
  let raw;
  try { raw = typeof value === 'string' ? JSON.parse(value) : value; } catch { raw = null; }
  const answers = Array.from({length:count}, (_,i) => typeof raw?.words?.[i] === 'string' ? raw.words[i].slice(0,300) : '');
  let assembly = Array.isArray(raw?.assembly) ? [...new Set(raw.assembly.filter(id => Number.isInteger(id) && id >= 0 && id < count))] : [];
  if(raw?.version===1 || raw?.version==null && question.sentence.revision===1){
    // Keep correct prefixes of legacy per-word drafts, without pretending that
    // an incorrectly ordered sequence has become a correct chunk answer.
    let prefix=0;while(prefix<assembly.length&&assembly[prefix]===prefix)prefix++;
    assembly=chunks.flatMap((chunk,i)=>chunk.end<=prefix?[i]:[]);
  }else assembly=assembly.filter(id=>id<chunks.length).slice(0,chunks.length);
  const allWords = answers.every((answer,i) => sentenceWordCorrect(question,i,answer));
  const unlocked = allWords ? sentenceOrderCorrect(question,assembly) ? 2 : 1 : 0;
  const stage = Math.min(unlocked, Math.max(0,Math.min(2,Math.floor(Number(raw?.stage)||0))));
  return { version:2, stage, index:Math.max(0,Math.min(count-1,Math.floor(Number(raw?.index)||0))), words:answers, assembly,
    heard: unlocked === 2 && raw?.heard === true, read: unlocked === 2 && raw?.heard === true && raw?.read === true,
    rate: raw?.rate === .8 ? .8 : 1, unlocked };
}
export function sentenceCorrect(question, answer) {
  const state = sentenceProgress(question,answer);
  return state.unlocked === 2 && state.heard && state.read;
}
export function sentenceAnswerSummary(question, answer) {
  const state = sentenceProgress(question,answer);
  return state.read ? '三个步骤已完成' : `已拼读 ${state.words.filter((word,i)=>sentenceWordCorrect(question,i,word)).length}/${state.words.length} 个词${state.unlocked===2?' · 已组句':''}`;
}
