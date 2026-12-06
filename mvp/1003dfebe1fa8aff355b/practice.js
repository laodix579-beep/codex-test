import { $, badge, empty, esc, heading, url } from './shell.js';
import { categories, scopes } from './catalog.js';
import { byId, canAsk, isAnswered, isCorrect, makeQuestion, matchesScope, modes, pilot, shuffle } from './questions.js';
import { words } from './words.js';
import { questionClick, questionView, registerMediaFallback, spellingSlots } from './question-view.js';

const content = $('#content');
const params = new URLSearchParams(location.search);
const mode = params.get('mode');
const scope = params.get('scope') || 'pilot';
const defaultSize = 10;
const requested = Number(params.get('count'));
const size = Number.isSafeInteger(requested) && requested > 0 ? requested : defaultSize;
const base = 'student/practice/';
const identity = globalThis.LaokSession.student()?.id || 'personal';
const key = `laok-practice:v1:${identity}:${mode}:${scope}${scope === 'pilot' ? '' : `:${size}`}`;
let exercise;
let feedback = '';

function cards() {
  return heading('专项练习', '选择一种模式，使用现有词库做小测。')
    + `<section class="panel"><div class="cw-actions"><label class="inline-field"><span>词汇范围</span>
    <select id="practice-scope" aria-label="词汇范围">
      <option value="pilot">少量单词测试</option>
      <option value="all">全部词库</option>
      ${categories.map(category => `<optgroup label="${esc(category.name)}">
      <option value="${category.id}">${esc(category.name)} · 全部</option>
      ${category.subcategories.map(item => `<option value="${item.id}">${esc(item.name)}</option>`).join('')}</optgroup>`).join('')}
    </select></label><label class="inline-field">小测题数
      <input type="number" min="1" max="${words.length}" id="practice-count" value="${pilot.length}" disabled></label>
    </div><div class="cw-mode-cards">${Object.entries(modes).map(([id, label]) =>
      `<a class="panel cw-mode-card" data-practice-mode="${id}" href="${url(base + '?mode=' + id)}">
      <strong>${label}</strong><span aria-hidden="true">→</span></a>`).join('')}</div></section>`;
}

function newExercise() {
  const available = scope === 'pilot' ? pilot : shuffle(words.filter(word => scope === 'all' || matchesScope(word, scope)));
  const questions = available.filter(word => canAsk(word, mode)).slice(0, scope === 'pilot' ? pilot.length : size)
    .map((word, index) => makeQuestion(word, mode, index));
  return { questions, index: 0, answers: {}, graded: {}, finished: false };
}

function save() {
  try {
    sessionStorage.setItem(key, JSON.stringify(exercise));
  } catch {
    // The current exercise remains available in memory.
  }
}

function load() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (saved?.questions?.length) return saved;
  } catch {
    // Start a new independent attempt.
  }
  return newExercise();
}

function render() {
  if (!mode || !Object.hasOwn(modes, mode)) {
    content.innerHTML = cards();
    return;
  }
  const total = exercise.questions.length;
  const back = `<a class="button quiet" href="${url(base)}">← 返回</a>`;
  const label = scope === 'pilot' ? '少量单词测试' : scopes.get(scope)?.name || (scope === 'all' ? '全部词库' : '词库小测');
  const title = `<div class="cw-practice-title">${back}<h1>${modes[mode]} · 小测模式</h1>${badge(label)}</div>`;
  if (!total) {
    content.innerHTML = title + empty('本范围没有该模式所需的词库资料，请返回选择其他范围。');
    return;
  }
  if (exercise.finished) {
    const correct = exercise.questions.filter(question => exercise.graded[question.id] === true).length;
    content.innerHTML = title + `<section class="panel cw-practice-panel"><h2>专项练习完成</h2>
      <p>答对 ${correct} / ${total} 题</p>
      <button class="button primary" type="button" data-practice="restart">再练一次</button></section>`;
    return;
  }
  const item = exercise.questions[exercise.index];
  content.innerHTML = title + `<section class="panel cw-practice-panel">
    <div class="cw-progress"><strong>第 ${exercise.index + 1} / ${total} 题</strong>
    <progress aria-label="小测进度" max="${total}" value="${exercise.index + 1}"></progress></div>
    <form id="cw-practice-form">${questionView(item, exercise.answers[item.id])}</form>
    <div class="cw-practice-controls">
      <button class="button primary" type="submit" form="cw-practice-form">提交答案</button>
      <button class="button quiet" type="button" data-practice="reveal">显示答案</button>
      <button class="button quiet" type="button" data-replay${byId.get(item.wordId)?.audio ? '' : ' disabled'}>朗读</button>
      <button class="button quiet" type="button" data-practice="next">${exercise.index + 1 === total ? '完成小测' : '下一题 →'}</button>
    </div><p class="cw-feedback" id="cw-practice-feedback" aria-live="polite">${esc(feedback)}</p></section>`;
}

if (!globalThis.LaokSession.student()) {
  for (const link of $('#workspace').querySelectorAll('a[href*="student.html?session=student"]')) {
    link.href = link.href.replace('?session=student', '');
  }
}
$('#workspace').hidden = false;
registerMediaFallback(content);
if (mode && Object.hasOwn(modes, mode)) {
  exercise = load();
  save();
}
render();

content.addEventListener('input', ({ target }) => {
  if (target.id === 'practice-scope' || target.id === 'practice-count') {
    const range = $('#practice-scope').value;
    const count = $('#practice-count');
    count.disabled = range === 'pilot';
    const maximum = count.disabled ? pilot.length : (scopes.get(range)?.count || words.length);
    const fallback = count.disabled ? pilot.length : Math.min(defaultSize, maximum);
    count.max = maximum;
    if (target.id === 'practice-scope') count.value = fallback;
    const effectiveSize = Number.isSafeInteger(count.valueAsNumber) && count.valueAsNumber > 0
      ? Math.min(count.valueAsNumber, maximum) : fallback;
    for (const link of content.querySelectorAll('[data-practice-mode]')) {
      link.href = url(base + '?' + new URLSearchParams({ mode: link.dataset.practiceMode, scope: range, count: effectiveSize }));
    }
    return;
  }
  if (target.name !== 'answer' || !exercise || exercise.finished) return;
  const item = exercise.questions[exercise.index];
  exercise.answers[item.id] = target.value;
  const slots = content.querySelector('.cw-slots');
  if (slots) slots.innerHTML = spellingSlots(item, target.value);
  save();
});
content.addEventListener('submit', event => {
  if (event.target.id !== 'cw-practice-form') return;
  event.preventDefault();
  const item = exercise.questions[exercise.index];
  const answer = exercise.answers[item.id];
  if (!isAnswered(answer)) feedback = '请先作答。';
  else {
    exercise.graded[item.id] = isCorrect(item, answer);
    feedback = exercise.graded[item.id] ? '回答正确！' : '再想一想，或点击「显示答案」。';
    save();
  }
  $('#cw-practice-feedback').textContent = feedback;
});
content.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button || !exercise || questionClick(button, content)) return;
  const item = exercise.questions[exercise.index];
  if (button.dataset.practice === 'reveal') {
    feedback = `参考答案：${item.expected}`;
    $('#cw-practice-feedback').textContent = feedback;
  }
  if (button.dataset.practice === 'next') {
    exercise.finished = exercise.index + 1 === exercise.questions.length;
    if (!exercise.finished) exercise.index += 1;
    feedback = '';
    save();
    render();
  }
  if (button.dataset.practice === 'restart') {
    exercise = newExercise();
    feedback = '';
    save();
    render();
  }
});
