import { $, badge, empty, esc, url } from './shell.js';
import { categories, scopes } from './catalog.js';
import { canAsk, expandedEnglish, isAnswered, isCorrect, makeQuestion, matchesScope, modes, pilot, practiceModes, shuffle } from './questions.js';
import { words } from './words.js';
import { correctAnswerView, questionClick, questionView, registerMediaFallback, tileImage } from './question-view.js';
import { playCorrectRecording, playRecording, replaceAudio, stopRecording } from './question-audio.js';
import { bindAnswerFocus, bindStudyShortcuts, clearWrongAnswer, enteredAnswer, markWrongAnswer, practiceEffect } from './study-interactions.js';
import { studentPlans, studiedIds } from './library-data.js';
import { read } from './store.js';

const content = $('#content');
const defaultSize = 10;
const base = 'student/practice/';
const modeSymbols = { cloze: '✎', 'zh-en': '中', 'en-zh': 'A', dictation: '♫', listen: '▥' };
const identity = globalThis.LaokSession.student()?.id || 'personal';
let route;
let exercise;
let feedback = '';
let selectedMode = '';
let categoryButton;
let reusableAudio;
let redo;
const focusAnswer = bindAnswerFocus(content);

function readRoute() {
  const params = new URLSearchParams(location.search);
  const requestedMode = params.get('mode');
  const mode = Object.hasOwn(modes, requestedMode) ? requestedMode : '';
  const scope = params.get('scope') || 'pilot';
  const groupId = params.get('group') || '';
  const requested = Number(params.get('count'));
  const size = Number.isSafeInteger(requested) && requested > 0 ? requested : defaultSize;
  const groupKey = groupId ? `:group=${encodeURIComponent(groupId)}` : '';
  const key = `laok-practice:v1:${identity}:${mode}:${scope}${scope === 'pilot' ? '' : `:${size}`}${groupKey}`;
  const activeGroup = scopes.get(scope)?.groups?.find(group => group.id === groupId);
  const selected = params.get('selected');
  return { mode, scope, groupId, size, key, activeGroup, selected };
}

function centerHint() {
  return selectedMode ? `已选「${modes[selectedMode]}」，点击分类选择练习内容。` : '先选择练习模式，再点击下方分类。';
}

function center() {
  const data = read();
  const plans = studentPlans(data, identity);
  const teacherSection = plans.length ? `<section class="panel cw-teacher-plans"><div class="cw-teacher-plans-head">
    <div><h2>老师教的</h2><p>李老师为你安排的教学内容</p></div>
    <a href="${url('student/lessons/')}">查看全部 →</a></div>
    <div class="cw-teacher-plan-grid">${plans.slice(0, 3).map(plan => {
      const done = studiedIds(data, identity, plan.id).filter(id => plan.items.some(item => item.id === id)).length;
      return `<a href="${url(`student/lessons/?${new URLSearchParams({ plan: plan.id })}`)}"><strong>${esc(plan.packTitle)}</strong>
        <span>${plan.items.length} 条内容 · 已学 ${done} 条${plan.adjusted ? ' · 为你调整' : ''}</span><b>开始学习 →</b></a>`;
    }).join('')}</div></section>` : '';
  return `<section class="cw-center-hero">
    <div class="cw-hero-student" aria-hidden="true">${tileImage(categories[0].image)}</div>
    <div><h1>学习中心</h1><p>按分类练习词汇和短句。</p></div>
    <div class="cw-hero-books" aria-hidden="true">${tileImage(categories.find(category => category.id === 'C03')?.image)}</div>
    </section>${teacherSection}
    <section class="panel cw-center-panel">
      <div class="cw-mode-cards" role="group" aria-label="练习模式">${practiceModes.map(id =>
        `<button class="cw-mode-card" type="button" data-practice-mode="${id}" aria-pressed="${selectedMode === id}">
          <span aria-hidden="true">${modeSymbols[id]}</span><strong>${modes[id]}</strong></button>`).join('')}</div>
      <div class="cw-center-controls"><p id="practice-instruction" role="status">${centerHint()}</p>
        <label class="inline-field">小测题数 <input type="number" min="1" max="${words.length}" id="practice-count"
          value="${Math.min(route.size, words.length)}"></label></div>
      <div class="cw-category-cards" role="group" aria-label="词库分类">${categories.map(category =>
        `<button type="button" class="cw-category-card" data-practice-category="${category.id}" aria-haspopup="dialog"
            aria-label="${esc(category.name)}" ${selectedMode ? '' : 'disabled'}>
          <strong>${esc(category.name)}</strong>
          <span class="cw-category-subnames">${category.subcategories.map(sub => `<span>${esc(sub.name)}</span>`).join('')}</span>
          <span class="cw-category-count">${scopes.get(category.id).count} 个词条</span>
          <span class="cw-category-art" aria-hidden="true">${tileImage(category.image)}</span>
          <span class="cw-category-arrow" aria-hidden="true">→</span>
        </button>`).join('')}</div>
    </section>
    <dialog id="cw-practice-picker" class="cw-dialog cw-practice-picker" aria-labelledby="cw-picker-title" aria-describedby="cw-picker-description"></dialog>`;
}

function wordsFor(range, practiceMode, group = '') {
  const memberIds = group ? scopes.get(range)?.groups?.find(item => item.id === group)?.wordIds : null;
  if (group && !memberIds) return [];
  const members = memberIds && new Set(memberIds);
  const pool = range === 'pilot' ? pilot : words;
  return pool.filter(word => (
    (range === 'pilot' || range === 'all' || matchesScope(word, range))
    && (!members || members.has(word.id))
    && canAsk(word, practiceMode)
  ));
}

function optionCard(label, count, attributes, all = false) {
  return `<button type="button" class="cw-group-card${all ? ' cw-group-whole' : ''}" ${attributes}${count ? '' : ' disabled'}>
    <strong>${esc(label)}</strong><small>共 ${count} 个词条</small><span aria-hidden="true">→</span></button>`;
}

function renderScopePicker(dialog, range) {
  const category = scopes.get(range);
  const inCategory = Boolean(category.subcategories);
  const children = inCategory ? category.subcategories : category.groups.length > 1 ? category.groups : [];
  const options = children.map(item => inCategory
    ? optionCard(item.name, wordsFor(item.id, selectedMode).length, `data-practice-subcategory="${esc(item.id)}"`)
    : optionCard(item.name, wordsFor(range, selectedMode, item.id).length,
      `data-practice-start="${esc(range)}" data-practice-group="${esc(item.id)}"`)).join('');
  const all = optionCard(category.name + '整组练习', wordsFor(range, selectedMode).length, `data-practice-start="${esc(range)}"`, true);
  dialog.innerHTML = `<header><h2 id="cw-picker-title" tabindex="-1">选择练习内容</h2>
    <div class="cw-actions">${inCategory ? '' : '<button class="button quiet" type="button" data-practice-up>返回上一级</button>'}
      <form method="dialog"><button class="button quiet" type="submit">关闭</button></form>
    </div></header><p id="cw-picker-description">${esc(category.name)} · ${inCategory ? '选择一个子分类，或从整个分类抽题。'
      : '可以整组练习，也可以选择一个小类。'}</p>
    ${all}${options ? `<div class="cw-group-cards">${options}</div>` : ''}`;
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('h2').focus();
}

function newExercise() {
  const { scope, mode, groupId, size } = route;
  const pool = wordsFor(scope, mode, groupId);
  const available = scope === 'pilot' ? pool : shuffle(pool);
  const questions = available.slice(0, scope === 'pilot' ? pilot.length : size)
    .map((word, index) => makeQuestion(word, mode, index));
  return { questions, index: 0, answers: {}, graded: {}, finished: false };
}

function save() {
  try {
    sessionStorage.setItem(route.key, JSON.stringify(exercise));
  } catch {
    // The current exercise remains available in memory.
  }
}

function load() {
  if (route.groupId && !route.activeGroup) return newExercise();
  try {
    const saved = JSON.parse(sessionStorage.getItem(route.key));
    if (saved?.questions?.length) return saved;
  } catch {
    // Start a new independent attempt.
  }
  return newExercise();
}

function showMarkup(html, plays = 0) {
  stopRecording(reusableAudio);
  content.innerHTML = html;
  const audio = replaceAudio(content, reusableAudio);
  if (audio) {
    reusableAudio = audio;
    if (plays) playRecording(audio, plays);
  }
}

function render(playNewQuestion = false) {
  const { mode, scope, size, activeGroup } = route;
  if (!exercise) {
    showMarkup(center());
    const picker = $('#cw-practice-picker');
    picker.addEventListener('close', () => categoryButton?.focus());
    picker.addEventListener('click', event => {
      if (event.target !== picker) return;
      const bounds = picker.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
        picker.close();
      }
    });
    return;
  }
  const total = exercise.questions.length;
  const returnQuery = new URLSearchParams({ selected: mode, count: size });
  const back = `<a class="button quiet" data-practice-center href="${url(base + '?' + returnQuery)}">← 学习中心</a>`;
  const scopeLabel = scope === 'pilot' ? '少量单词测试' : scopes.get(scope)?.name || (scope === 'all' ? '全部词库' : '词库小测');
  const label = activeGroup ? `${scopeLabel} · ${activeGroup.name}` : scopeLabel;
  const title = `<div class="cw-practice-title">${back}<h1>${modes[mode]} · 小测模式</h1>${badge(label)}</div>`;
  if (!total) {
    showMarkup(title + empty('本范围没有该模式所需的词库资料，请返回选择其他范围。'));
    return;
  }
  if (exercise.finished) {
    const correct = exercise.questions.filter(question => exercise.graded[question.id] === true).length;
    showMarkup(title + `<section class="panel cw-practice-panel"><h2>专项练习完成</h2>
      <p>答对 ${correct} / ${total} 题</p>
      <button class="button primary" type="button" data-practice="restart">再练一次</button></section>`);
    return;
  }
  const item = exercise.questions[exercise.index];
  const repeating = redo?.id === item.id;
  const solved = exercise.graded[item.id] === true && !repeating;
  const plays = playNewQuestion && !solved && practiceModes.includes(mode) ? 2 : 0;
  showMarkup(title + `<section class="panel cw-practice-panel" data-practice-layout="${mode}">
    <div class="cw-progress"><strong>第 ${exercise.index + 1} / ${total} 题</strong>
    <progress aria-label="小测进度" max="${total}" value="${exercise.index + 1}"></progress></div>
    <form id="cw-practice-form">${solved ? correctAnswerView(item) : questionView(item, repeating ? redo.answer : exercise.answers[item.id], {practice: true})}</form>
    <div class="cw-practice-controls">
      <button class="button quiet" type="button" data-practice="previous" data-study-key="previous" aria-keyshortcuts="ArrowLeft"${exercise.index ? '' : ' disabled'}>上一题</button>
      <button class="button quiet" type="button" data-practice="reveal" data-study-key="reveal" aria-keyshortcuts="ArrowDown">显示答案</button>
      ${solved ? '<button class="button primary" type="button" data-practice="redo">再做一遍</button>'
        : '<button class="button primary" type="submit" form="cw-practice-form" data-study-key="check" aria-keyshortcuts="Space">提交答案</button>'}
      <button class="button quiet" type="button" data-practice="next" data-study-key="next" aria-keyshortcuts="${solved ? 'ArrowRight Space' : 'ArrowRight'}">${exercise.index + 1 === total ? '完成小测' : '下一题'}</button>
    </div><p class="cw-feedback" id="cw-practice-feedback" aria-live="polite">${esc(feedback)}</p></section>`, plays);
  if (repeating ? redo.wrong : exercise.graded[item.id] === false) markWrongAnswer(content);
  focusAnswer();
}

function openRoute() {
  route = readRoute();
  selectedMode = practiceModes.includes(route.selected) ? route.selected : '';
  exercise = route.mode ? load() : null;
  redo = null;
  feedback = '';
  if (exercise) save();
  render(true);
}

function goTo(next) {
  history.pushState(null, '', next);
  openRoute();
  window.scrollTo(0, 0);
}

function moveQuestion(step) {
  const next = exercise.index + step;
  if (next < 0) return;
  redo = null;
  exercise.finished = next === exercise.questions.length;
  if (!exercise.finished) exercise.index = next;
  feedback = '';
  save();
  render(true);
}

if (!globalThis.LaokSession.student()) {
  for (const link of $('#workspace').querySelectorAll('a[href*="student.html?session=student"]')) {
    link.href = link.href.replace('?session=student', '');
  }
}
$('#workspace').hidden = false;
registerMediaFallback(content);
bindStudyShortcuts(content);
openRoute();
window.addEventListener('popstate', openRoute);
window.addEventListener('pagehide', () => stopRecording(reusableAudio));

content.addEventListener('input', ({ target, inputType }) => {
  if (target.name !== 'answer' || !exercise || exercise.finished) return;
  const item = exercise.questions[exercise.index];
  if (redo?.id === item.id) {
    redo.answer = enteredAnswer(target, content);
    redo.wrong = false;
  } else {
    exercise.answers[item.id] = enteredAnswer(target, content);
    delete exercise.graded[item.id];
    save();
  }
  feedback = '';
  $('#cw-practice-feedback').textContent = '';
  clearWrongAnswer(target);
  if (target.type === 'text') practiceEffect(inputType?.startsWith('delete') ? 'backspace' : 'key', content);
});
content.addEventListener('submit', event => {
  if (event.target.id !== 'cw-practice-form') return;
  event.preventDefault();
  const item = exercise.questions[exercise.index];
  const repeating = redo?.id === item.id;
  if (exercise.graded[item.id] === true && !repeating) return;
  const answer = repeating ? redo.answer : exercise.answers[item.id];
  if (!isAnswered(answer)) feedback = '请先作答。';
  else {
    const correct = isCorrect(item, answer);
    if (repeating) redo.wrong = !correct;
    else {
      exercise.graded[item.id] = correct;
      save();
    }
    stopRecording(reusableAudio);
    practiceEffect(correct ? 'correct' : 'wrong', content);
    if (correct) {
      redo = null;
      feedback = '';
      render();
      playCorrectRecording(reusableAudio);
      return;
    }
    markWrongAnswer(content);
    feedback = '再想一想，或点击「显示答案」。';
  }
  $('#cw-practice-feedback').textContent = feedback;
});
content.addEventListener('click', event => {
  const back = event.target.closest('[data-practice-center]');
  if (back && event.button === 0 && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
    event.preventDefault();
    goTo(back.href);
    return;
  }
  const button = event.target.closest('button');
  if (!button) return;
  if (!exercise) {
    const picker = $('#cw-practice-picker');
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
      categoryButton = button;
      renderScopePicker(picker, button.dataset.practiceCategory);
    }
    if (button.dataset.practiceSubcategory) renderScopePicker(picker, button.dataset.practiceSubcategory);
    if (button.hasAttribute('data-practice-up')) renderScopePicker(picker, categoryButton.dataset.practiceCategory);
    if (button.dataset.practiceStart && selectedMode) {
      const count = $('#practice-count').valueAsNumber;
      const requested = Number.isSafeInteger(count) && count > 0 ? count : defaultSize;
      const { practiceStart: range, practiceGroup: group } = button.dataset;
      const maximum = wordsFor(range, selectedMode, group).length;
      if (!maximum) return;
      const query = new URLSearchParams({ mode: selectedMode, scope: range, count: Math.min(requested, maximum) });
      if (group) query.set('group', group);
      picker.close();
      goTo(url(base + '?' + query));
    }
    return;
  }
  if (questionClick(button, content)) return;
  const item = exercise.questions[exercise.index];
  if (button.dataset.practice === 'reveal') {
    feedback = `参考答案：${item.mode === 'en-zh' ? item.expected : expandedEnglish(item.expected)}`;
    $('#cw-practice-feedback').textContent = feedback;
  }
  if (button.dataset.practice === 'previous') moveQuestion(-1);
  if (button.dataset.practice === 'next') moveQuestion(1);
  if (button.dataset.practice === 'redo' && exercise.graded[item.id] === true) {
    redo = { id: item.id, answer: '', wrong: false };
    feedback = '';
    render(true);
  }
  if (button.dataset.practice === 'restart') {
    exercise = newExercise();
    redo = null;
    feedback = '';
    save();
    render(true);
  }
});
