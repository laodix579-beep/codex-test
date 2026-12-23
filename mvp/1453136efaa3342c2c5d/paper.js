import { byId, canAsk, homeworkModes, isCorrect, makeQuestion, matchesScope, norm, shuffle, typeOf, types } from './questions.js';
import { words } from './words.js';

function selectedWords(ids) {
  const list = [...new Set(ids || [])].map(id => byId.get(id));
  if (list.some(word => !word)) throw new Error('有词条已不可用，请重新选择。');
  return list;
}

export function buildHomework(ids, selectedModes, goal) {
  const list = selectedWords(ids);
  const directions = [...new Set(selectedModes)];
  if (!list.length || !directions.length || directions.some(mode => !homeworkModes.includes(mode))) {
    throw new Error('请至少选择一个词和一种练习模式。');
  }
  if (!Number.isInteger(goal) || goal < 1 || goal > list.length) throw new Error('学习目标须在已选词数范围内。');
  return list.flatMap(word => directions.map(mode => ({ word, mode }))).map(({ word, mode }, index) => {
    if (!canAsk(word, mode)) throw new Error(`「${word.word}」缺少${mode === 'cloze' ? '短句填空素材' : '录音'}，请选择其他词或练习模式。`);
    return { ...makeQuestion(word, mode, index), points: 100 };
  });
}

export function composeExam({ strategy, selected, scope, randomCount, distribution, direction }) {
  if (!['manual', 'random', 'mixed'].includes(strategy)) throw new Error('请选择组卷方式。');
  const manual = strategy === 'random' ? [] : selectedWords(selected);
  const random = strategy === 'manual' ? 0 : Number(randomCount);
  if ((strategy !== 'random' && !manual.length)
    || (strategy !== 'manual' && (!Number.isInteger(random) || random < 1))) {
    throw new Error('请完成本组卷方式所需的选词或设置抽题数量。');
  }
  const seen = new Set(manual.map(word => norm(word.word)));
  if (seen.size !== manual.length) throw new Error('手动选词包含相同拼写，请移除重复词。');
  const counts = Object.fromEntries(Object.keys(types).map(type => [type, Number(distribution[type] || 0)]));
  const total = manual.length + random;
  if (Object.values(counts).some(count => !Number.isInteger(count) || count < 0)
    || Object.values(counts).reduce((sum, count) => sum + count, 0) !== total) {
    throw new Error(`题型数量合计需要等于 ${total} 题。`);
  }
  if (!['en-zh', 'zh-en', 'mixed'].includes(direction)) throw new Error('请选择翻译方向。');

  const pool = [];
  const available = new Set(seen);
  // Use only the selected scope. Deduplicate a spelling, including manually
  // selected variants of the same word, before the draw.
  const eligible = random ? shuffle(words.filter(word => matchesScope(word, scope))) : [];
  eligible.sort((a, b) => Number(Boolean(b.audio)) - Number(Boolean(a.audio)));
  for (const word of eligible) {
    const spelling = norm(word.word);
    if (!available.has(spelling)) {
      pool.push(word);
      available.add(spelling);
    }
  }
  if (random > pool.length) throw new Error('所选范围内没有足够的不重复词条。');
  const audioRequired = counts.listen + counts.spell;
  const shortage = Math.max(0, audioRequired - manual.filter(word => canAsk(word, 'listen')).length);
  const audioPool = shuffle(pool.filter(word => canAsk(word, 'listen')));
  if (shortage > random || shortage > audioPool.length) throw new Error('可用录音不足，请调整选词、范围或听力与听写的题数。');
  const needed = audioPool.slice(0, shortage);
  const drawn = [...needed, ...shuffle(pool.filter(word => !needed.includes(word))).slice(0, random - needed.length)];
  const chosen = [...manual, ...drawn];
  const audible = chosen.filter(word => canAsk(word, 'listen')).slice(0, audioRequired);
  const others = chosen.filter(word => !audible.includes(word));
  const byMode = [
    ...audible.slice(0, counts.listen).map(word => [word, 'listen']),
    ...audible.slice(counts.listen).map(word => [word, 'dictation']),
    ...others.map((word, index) => [word, direction === 'mixed' ? (index % 2 ? 'zh-en' : 'en-zh') : direction]),
  ];
  return {
    manualIds: manual.map(word => word.id),
    randomIds: drawn.map(word => word.id),
    questions: byMode.map(([word, mode], index) => makeQuestion(word, mode, index)),
  };
}

export function priceExam(questions, scores, pass) {
  const groups = Object.keys(types);
  const counts = Object.fromEntries(groups.map(type => [type, questions.filter(q => typeOf(q.mode) === type).length]));
  const totals = {};
  for (const type of groups) {
    if (!counts[type]) {
      totals[type] = 0;
      continue;
    }
    const value = Number(scores[type]);
    if (!Number.isFinite(value) || value <= 0 || !/^\d+(?:\.\d{1,2})?$/.test(String(scores[type]))) {
      throw new Error(`请设置${types[type]}分值（最多两位小数）。`);
    }
    totals[type] = Math.round(value * 100);
    if (!Number.isSafeInteger(totals[type]) || totals[type] < counts[type]) {
      throw new Error(`请输入有效的${types[type]}分值，每题至少 0.01 分。`);
    }
  }
  const maximum = Object.values(totals).reduce((sum, value) => sum + value, 0);
  if (!Number.isSafeInteger(maximum)) throw new Error('请降低总分。');
  const minimum = Math.round(Number(pass) * 100);
  if (!/^\d+(?:\.\d{1,2})?$/.test(String(pass)) || !Number.isSafeInteger(minimum) || minimum < 0 || minimum > maximum) {
    throw new Error('请填写不超过总分的及格线。');
  }
  const assigned = { listen: 0, spell: 0, translate: 0 };
  return {
    maximum, minimum, totals,
    questions: questions.map(question => {
      const type = typeOf(question.mode);
      const bonus = assigned[type]++ < totals[type] % counts[type] ? 1 : 0;
      return { ...question, points: Math.floor(totals[type] / counts[type]) + bonus };
    }),
  };
}

export function grade(questions, answers) {
  const items = questions.map(question => {
    const answer = answers[question.id] || '';
    const correct = isCorrect(question, answer);
    return { id: question.id, answer, correct, earned: correct ? question.points : 0 };
  });
  return {
    items, score: items.reduce((sum, item) => sum + item.earned, 0),
    correct: items.filter(item => item.correct).length,
  };
}

export const formatScore = cents => String(Math.round(cents) / 100);
export const percent = (value, total) => total ? Math.round(value * 100 / total) : 0;
