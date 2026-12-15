import { $, badge, empty, esc, showMessage, url } from './shell.js';
import { categories } from './catalog.js';
import { expandedEnglish, isAnswered, isCorrect, modes, practiceModes, shuffle } from './questions.js';
import { correctAnswerView, questionClick, questionView, registerMediaFallback, tileImage } from './question-view.js';
import { playCorrectRecording, playRecording, replaceAudio, stopRecording } from './question-audio.js';
import { bindAnswerFocus, bindStudyShortcuts, clearWrongAnswer, enteredAnswer, markWrongAnswer, practiceEffect } from './study-interactions.js';
import { studentPlans, studiedIds } from './library-data.js';
import { assignedQuestion, recordPractice, studentPracticeAllocations, studentPracticeItems } from './practice-data.js';
import { mediaUrl } from './library-media.js';
import { read } from './store.js';

const content = $('#content');
const defaultSize = 10;
const base = 'student/practice/';
const modeSymbols = { cloze: '✎', 'zh-en': '中', 'en-zh': 'A', dictation: '♫', listen: '▥' };
const identity = globalThis.LaokSession.student()?.id || 'personal';
let route;
let exercise;
let feedback = '';
let reusableAudio;
let redo;
let mediaUrls = [];
let renderToken = 0;
const focusAnswer = bindAnswerFocus(content);

function readRoute() {
  const params = new URLSearchParams(location.search);
  const requestedMode = params.get('mode');
  const mode = Object.hasOwn(modes, requestedMode) ? requestedMode : '';
  const planId = params.get('plan') || '';
  const requested = Number(params.get('count'));
  const size = Number.isSafeInteger(requested) && requested > 0 ? requested : defaultSize;
  const revisions = studentPracticeAllocations(read(), identity).filter(row => !planId || row.id === planId)
    .map(row => row.id).sort().join(',');
  const key = `laok-practice:v2:${identity}:${mode}:${size}:${planId}:${revisions}`;
  return { mode, planId, size, key };
}

function center() {
  const data = read();
  const plans = studentPlans(data, identity);
  const counts = Object.fromEntries(practiceModes.map(mode =>
    [mode, studentPracticeItems(data, identity, mode).length]));
  const descriptions = { cloze: '听整句，在句子里填写缺少的英文',
    'zh-en': '看中文，写出对应英文', 'en-zh': '听英文，选择中文意思',
    dictation: '听清发音，写出单词', listen: '听录音，选择听到的英文' };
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
    <div><h1>学习中心</h1><p>听一听、想一想，跟着老师的安排快乐练习。</p></div>
    <div class="cw-hero-books" aria-hidden="true">${tileImage(categories.find(category => category.id === 'C03')?.image)}</div>
    </section>${teacherSection}
    <section class="panel cw-center-panel"><div class="cw-center-heading">
      <div><h2>选择一种方式，开始练习</h2><p>题目来自老师为你分配的练习内容。</p></div>
      <label class="inline-field">每次题数 <input type="number" min="1" max="100" id="practice-count" value="${Math.min(route.size, 100)}"></label></div>
      <div class="cw-assigned-mode-grid" role="group" aria-label="五种练习模式">${practiceModes.map((id, index) =>
        `<article class="cw-assigned-mode" data-mode="${id}"><span class="cw-assigned-icon" aria-hidden="true">${modeSymbols[id]}</span>
          <small>0${index + 1} · ${id === 'cloze' ? '短句应用' : '单词与短语'}</small><h3>${modes[id]}</h3>
          <p>${descriptions[id]}</p><div class="cw-assigned-foot"><strong>${counts[id]} 题可练</strong>
          <button class="button ${counts[id] ? 'primary' : 'quiet'}" type="button" data-practice-start="${id}" ${counts[id] ? '' : 'disabled'}>
            ${counts[id] ? '开始练习 →' : '等待老师分配'}</button></div></article>`).join('')}</div>
      ${Object.values(counts).some(Boolean) ? '' : '<p class="cw-assigned-empty" role="status">老师还没有分配练习内容。你可以先查看「老师教的」或等待老师安排。</p>'}
    </section>`;
}

function newExercise() {
  const { mode, planId, size } = route;
  const pool = studentPracticeItems(read(), identity, mode, planId);
  const questions = shuffle(pool).slice(0, size).map((item, index) => assignedQuestion(item, mode, index, pool));
  return { questions, index: 0, answers: {}, graded: {}, finished: false, recorded: false };
}

function save() {
  try {
    sessionStorage.setItem(route.key, JSON.stringify(exercise));
  } catch {
    // The current exercise remains available in memory.
  }
}

function load() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(route.key));
    if (saved?.questions?.length) return saved;
  } catch {
    // Start a new independent attempt.
  }
  return newExercise();
}

async function hydrateMedia(root, token) {
  const media = [...root.querySelectorAll('[data-media-id]')];
  await Promise.all(media.map(async element => {
    const value = await mediaUrl(element.dataset.mediaId).catch(() => '');
    if (token !== renderToken || !element.isConnected) { if (value) URL.revokeObjectURL(value); return; }
    if (value) { mediaUrls.push(value); element.src = value; }
    else if (element instanceof HTMLAudioElement) {
      const error = element.closest('.cw-audio')?.querySelector('.cw-media-error');
      if (error) { error.textContent = '录音文件暂未加载，请联系老师检查本机上传文件。'; error.hidden = false; }
    }
  }));
}

function showMarkup(html, plays = 0, correct = false) {
  stopRecording(reusableAudio);
  mediaUrls.forEach(value => URL.revokeObjectURL(value)); mediaUrls = [];
  const token = ++renderToken;
  content.innerHTML = html;
  const fresh = content.querySelector('audio');
  const audio = fresh?.dataset.mediaId ? fresh : replaceAudio(content, reusableAudio);
  if (audio) {
    reusableAudio = audio;
  }
  hydrateMedia(content, token).then(() => {
    if (token !== renderToken || !audio?.isConnected || !audio.src) return;
    if (correct) playCorrectRecording(audio);
    else if (plays) playRecording(audio, plays);
  });
}

function render(playNewQuestion = false, playCorrect = false) {
  const { mode, size } = route;
  if (!exercise) {
    showMarkup(center());
    return;
  }
  const total = exercise.questions.length;
  const returnQuery = new URLSearchParams({ count: size });
  const back = `<a class="button quiet" data-practice-center href="${url(base + '?' + returnQuery)}">← 学习中心</a>`;
  const title = `<div class="cw-practice-title">${back}<h1>${modes[mode]} · 自主练习</h1>${badge('老师分配的内容')}</div>`;
  if (!total) {
    showMarkup(title + empty('老师还没有为你分配这一模式的练习内容。请返回学习中心。'));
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
    </div><p class="cw-feedback" id="cw-practice-feedback" aria-live="polite">${esc(feedback)}</p></section>`, plays, playCorrect);
  if (repeating ? redo.wrong : exercise.graded[item.id] === false) markWrongAnswer(content);
  focusAnswer();
}

function openRoute() {
  route = readRoute();
  exercise = practiceModes.includes(route.mode) ? load() : null;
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

async function moveQuestion(step) {
  if (exercise.finished) return;
  const next = exercise.index + step;
  if (next < 0) return;
  redo = null;
  exercise.finished = next === exercise.questions.length;
  if (!exercise.finished) exercise.index = next;
  if (exercise.finished && !exercise.recorded) {
    try {
      await recordPractice(identity, route.mode, exercise.questions, exercise.graded);
      exercise.recorded = true;
    } catch {
      showMessage('本次练习已完成，但进度暂未保存。', true);
    }
  }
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
      render(false, true);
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
    if (button.dataset.practiceStart) {
      const count = $('#practice-count').valueAsNumber;
      const requested = Number.isSafeInteger(count) && count > 0 ? count : defaultSize;
      const mode = button.dataset.practiceStart;
      const maximum = studentPracticeItems(read(), identity, mode).length;
      if (!maximum) return;
      const query = new URLSearchParams({ mode, count: Math.min(requested, maximum) });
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
