import { $, badge, empty, esc, url } from './shell.js';
import { categories, scopes } from './catalog.js';
import { byId, canAsk, isAnswered, isCorrect, makeQuestion, matchesScope, modes, pilot, practiceModes, recordingFor, shuffle } from './questions.js';
import { words } from './words.js';
import { questionClick, questionView, registerMediaFallback, spellingSlots, tileImage } from './question-view.js';

const content = $('#content');
const params = new URLSearchParams(location.search);
const mode = params.get('mode');
const scope = params.get('scope') || 'pilot';
const defaultSize = 10;
const requested = Number(params.get('count'));
const size = Number.isSafeInteger(requested) && requested > 0 ? requested : defaultSize;
const selected = params.get('selected');
const base = 'student/practice/';
const modeSymbols = { cloze: '✎', 'zh-en': '中', 'en-zh': 'A', dictation: '♫', listen: '▥' };
const identity = globalThis.LaokSession.student()?.id || 'personal';
const key = `laok-practice:v1:${identity}:${mode}:${scope}${scope === 'pilot' ? '' : `:${size}`}`;
let exercise;
let feedback = '';
let selectedMode = practiceModes.includes(selected) ? selected : '';

function centerHint() {
  return selectedMode ? `已选「${modes[selectedMode]}」，点击分类开始练习。` : '先选择练习模式，再点击下方分类。';
}

function center() {
  return `<section class="cw-center-hero">
    <div class="cw-hero-student" aria-hidden="true">${tileImage(categories[0].image)}</div>
    <div><h1>练习中心</h1><p>按分类练习词汇和短句。</p></div>
    <div class="cw-hero-books" aria-hidden="true">${tileImage(categories.find(category => category.id === 'C03')?.image)}</div>
    </section>
    <section class="panel cw-center-panel">
      <div class="cw-mode-cards" role="group" aria-label="练习模式">${practiceModes.map(id =>
        `<button class="cw-mode-card" type="button" data-practice-mode="${id}" aria-pressed="${selectedMode === id}">
          <span aria-hidden="true">${modeSymbols[id]}</span><strong>${modes[id]}</strong></button>`).join('')}</div>
      <div class="cw-center-controls"><p id="practice-instruction" role="status">${centerHint()}</p>
        <label class="inline-field">小测题数 <input type="number" min="1" max="${words.length}" id="practice-count"
          value="${Math.min(size, words.length)}"></label></div>
      <div class="cw-category-cards" role="group" aria-label="词库分类">${categories.map(category =>
        `<button type="button" class="cw-category-card" data-practice-category="${category.id}"
            aria-label="${esc(category.name)}" ${selectedMode ? '' : 'disabled'}>
          <strong>${esc(category.name)}</strong>
          <span class="cw-category-subnames">${category.subcategories.map(sub => `<span>${esc(sub.name)}</span>`).join('')}</span>
          <span class="cw-category-count">${scopes.get(category.id).count} 个词条</span>
          <span class="cw-category-art" aria-hidden="true">${tileImage(category.image)}</span>
          <span class="cw-category-arrow" aria-hidden="true">→</span>
        </button>`).join('')}</div>
    </section>`;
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
    content.innerHTML = center();
    return;
  }
  const total = exercise.questions.length;
  const returnQuery = new URLSearchParams({ selected: mode, count: size });
  const back = `<a class="button quiet" href="${url(base + '?' + returnQuery)}">← 练习中心</a>`;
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
  const replay = recordingFor(byId.get(item.wordId), mode);
  content.innerHTML = title + `<section class="panel cw-practice-panel">
    <div class="cw-progress"><strong>第 ${exercise.index + 1} / ${total} 题</strong>
    <progress aria-label="小测进度" max="${total}" value="${exercise.index + 1}"></progress></div>
    <form id="cw-practice-form">${questionView(item, exercise.answers[item.id], {practice: true})}</form>
    <div class="cw-practice-controls">
      <button class="button primary" type="submit" form="cw-practice-form">提交答案</button>
      <button class="button quiet" type="button" data-practice="reveal">显示答案</button>
      ${replay ? '<button class="button quiet" type="button" data-replay>朗读</button>' : ''}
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
  if (!button) return;
  if (!exercise) {
    if (button.dataset.practiceMode) {
      selectedMode = button.dataset.practiceMode;
      for (const option of content.querySelectorAll('[data-practice-mode]')) {
        option.setAttribute('aria-pressed', option === button);
      }
      for (const category of content.querySelectorAll('[data-practice-category]')) category.disabled = false;
      $('#practice-instruction').textContent = centerHint();
      const current = new URL(location.href);
      current.searchParams.set('selected', selectedMode);
      history.replaceState(null, '', current);
    }
    if (button.dataset.practiceCategory && selectedMode) {
      const count = $('#practice-count').valueAsNumber;
      const requested = Number.isSafeInteger(count) && count > 0 ? count : defaultSize;
      const range = button.dataset.practiceCategory;
      const query = new URLSearchParams({ mode: selectedMode, scope: range, count: Math.min(requested, scopes.get(range).count) });
      location.assign(url(base + '?' + query));
    }
    return;
  }
  if (questionClick(button, content)) return;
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
