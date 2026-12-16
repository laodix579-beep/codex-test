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
const modeSymbols = { cloze: '✎', 'zh-en': '中', 'en-zh': 'A', listen: '♫', dictation: '✍' };
const identity = globalThis.LaokSession.student()?.id || 'personal';
let route;
let exercise;
let feedback = '';
let reusableAudio;
let redo;
let mediaUrls = [];
let renderToken = 0;
const focusAnswer = bindAnswerFocus(content);
const newRunId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function reviewAudio(question) {
  const source = question.mode === 'cloze'
    ? question.item?.sentenceAudio || question.item?.audio
    : question.item?.audio || question.item?.sentenceAudio;
  if (!source) return '';
  const audioSource = source.startsWith('media:')
    ? `data-media-id="${esc(source.slice(6))}"`
    : `src="${esc(url(source))}"`;
  return `<audio class="cw-result-review-audio" preload="none" hidden ${audioSource}
      aria-label="${esc(question.word || '练习内容')}发音"></audio>
    <button class="cw-result-audio" type="button" data-result-audio
      aria-label="播放${esc(question.word || '正确答案')}发音" title="播放发音">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false">
        <path d="m11 4-6 5H2v6h3l6 5zM16 8a6 6 0 0 1 0 8m3-12a11 11 0 0 1 0 16"></path>
      </svg></button>`;
}

function readRoute() {
  const params = new URLSearchParams(location.search);
  const requestedMode = params.get('mode');
  const mode = Object.hasOwn(modes, requestedMode) ? requestedMode : '';
  const planId = params.get('plan') || '';
  const packId = params.get('pack') || '';
  const requested = Number(params.get('count'));
  const data = read();
  const assignedSize = mode ? studentPracticeItems(data, identity, mode, planId, packId).length : 0;
  const size = mode ? assignedSize
    : Number.isSafeInteger(requested) && requested > 0 ? requested : defaultSize;
  const selectedPack = packId ? studentPlans(data, identity).find(row => row.id === packId) : null;
  const allowAnswerReveal = !packId || Boolean(selectedPack
    && (selectedPack.answerRevealModes?.[mode] ?? selectedPack.allowAnswerReveal !== false));
  const revisions = studentPracticeAllocations(data, identity).filter(row => !planId || row.id === planId)
    .map(row => row.id).sort().join(',');
  const packVersion = packId ? studentPlans(data, identity).find(row => row.id === packId)?.packVersion || '' : '';
  const flow = params.get('flow') === '1';
  const choose = params.get('choose') === '1';
  const resumeMode = params.get('resumeMode') || '';
  const runId = params.get('run') || '';
  const key = `laok-practice:v2:${identity}:${mode}:${size}:${planId}:${packId}:${packVersion}:${allowAnswerReveal}:${flow}:${runId}:${revisions}`;
  return { mode, planId, packId, packVersion, allowAnswerReveal, flow, choose, resumeMode, runId, size, key };
}

function availablePackModes(data, packId) {
  return practiceModes.filter(mode => studentPracticeItems(data, identity, mode, '', packId).length);
}

function packPracticeHref(data, packId, mode, runId = '') {
  const count = studentPracticeItems(data, identity, mode, '', packId).length;
  if (!count) return '';
  const params = new URLSearchParams({ pack: packId, flow: '1', run: runId || newRunId(), mode, count });
  return url(base + '?' + params);
}

function center() {
  const data = read();
  const plans = studentPlans(data, identity);
  const selectedPack = route.packId ? plans.find(row => row.id === route.packId) : null;
  const packModes = selectedPack ? availablePackModes(data, selectedPack.id) : [];
  const resumeMode = packModes.includes(route.resumeMode) ? route.resumeMode : packModes[0];
  const continueTeacherHref = selectedPack && resumeMode
    ? packPracticeHref(data, selectedPack.id, resumeMode,
      route.resumeMode === resumeMode ? route.runId : '') : '';
  const counts = Object.fromEntries(practiceModes.map(mode =>
    [mode, route.packId && !selectedPack ? 0
      : studentPracticeItems(data, identity, mode, '', selectedPack?.id || '').length]));
  const descriptions = { cloze: '听整句，在句子里填写缺少的英文',
    'zh-en': '看中文，写出对应英文', 'en-zh': '听英文，选择中文意思',
    listen: '听录音，选择听到的英文', dictation: '听清发音，写出单词' };
  const teacherSection = selectedPack ? `<section class="panel cw-teacher-plans cw-selected-pack"><div class="cw-teacher-plans-head">
    <div><h2>老师教的：${esc(selectedPack.packTitle)}</h2><p>继续当前教学包的练习，题目只来自老师已开放的内容。</p></div>
    <div class="cw-selected-pack-actions">${continueTeacherHref ? `<a class="button primary" href="${continueTeacherHref}">继续学习老师教的 →</a>` : ''}
      <a href="${url('student/lessons/')}">更换教学包</a></div></div>
    <div class="cw-selected-pack-meta">${selectedPack.items.length} 条教学内容 · ${selectedPack.adjusted ? '老师为你做了个别调整' : '老师统一安排'}</div></section>`
    : route.packId ? `<section class="panel cw-teacher-plans"><div class="cw-teacher-plans-head">
      <div><h2>教学包暂不可用</h2><p>这个教学包可能已撤回或不在开放日期内。</p></div>
      <a href="${url('student/lessons/')}">查看老师教的 →</a></div></section>`
    : plans.length ? `<section class="panel cw-teacher-plans"><div class="cw-teacher-plans-head">
    <div><h2>老师教的</h2><p>李老师为你安排的教学内容</p></div>
    <a href="${url('student/lessons/')}">查看全部 →</a></div>
    <div class="cw-teacher-plan-grid">${plans.slice(0, 3).map(plan => {
      const done = studiedIds(data, identity, plan.id).filter(id => plan.items.some(item => item.id === id)).length;
      const practiceUrl = url(`student/practice/?${new URLSearchParams({ pack: plan.id, flow: '1' })}`);
      const lessonUrl = url(`student/lessons/?${new URLSearchParams({ plan: plan.id })}`);
      return `<article><strong>${esc(plan.packTitle)}</strong>
        <span>${plan.items.length} 条内容 · 已学 ${done} 条${plan.adjusted ? ' · 为你调整' : ''}</span>
        <a class="button primary" href="${practiceUrl}">开始练习 →</a><a class="cw-plan-cards-link" href="${lessonUrl}">浏览词卡</a></article>`;
    }).join('')}</div></section>` : '';
  return `<section class="cw-center-hero">
    <div class="cw-hero-student" aria-hidden="true">${tileImage(categories[0].image)}</div>
    <div><h1>${selectedPack ? '老师教的' : '学习中心'}</h1><p>${selectedPack
      ? `继续练习「${esc(selectedPack.packTitle)}」教学包里老师安排的内容。`
      : '听一听、想一想，跟着老师的安排快乐练习。'}</p></div>
    <div class="cw-hero-books" aria-hidden="true">${tileImage(categories.find(category => category.id === 'C03')?.image)}</div>
    </section>${teacherSection}
    <section class="panel cw-center-panel"><div class="cw-center-heading">
      <div><h2>${selectedPack ? `老师教的 · ${esc(selectedPack.packTitle)} · 选择练习方式` : '选择一种方式，开始练习'}</h2>
        <p>${selectedPack ? '按顺序练习此教学包中已开放的模式，也可以从题目页返回后自行选择。' : '题目来自老师为你分配的练习内容。'}</p></div>
    </div>
      <div class="cw-assigned-mode-grid" role="group" aria-label="五种练习模式">${practiceModes.map((id, index) =>
        `<article class="cw-assigned-mode" data-mode="${id}"><span class="cw-assigned-icon" aria-hidden="true">${modeSymbols[id]}</span>
          <small>0${index + 1} · ${id === 'cloze' ? '短句应用' : '单词与短语'}</small><h3>${modes[id]}</h3>
          <p>${descriptions[id]}</p><div class="cw-assigned-foot"><strong>${counts[id]} 题可练</strong>
          <button class="button ${counts[id] ? 'primary' : 'quiet'}" type="button" data-practice-start="${id}" ${counts[id] ? '' : 'disabled'}>
            ${counts[id] ? route.resumeMode === id ? '继续老师教的 →' : selectedPack ? '练习老师教的 →' : '开始练习 →' : selectedPack ? '此模式未开放' : '等待老师分配'}</button></div></article>`).join('')}</div>
      ${Object.values(counts).some(Boolean) ? '' : `<p class="cw-assigned-empty" role="status">${selectedPack
        ? '这个教学包暂时没有可练习的内容。可以查看词卡，或请老师为教学包配置练习模式。'
        : '老师还没有分配练习内容。你可以先查看「老师教的」或等待老师安排。'}</p>`}
      ${selectedPack ? `<a class="button quiet cw-view-pack-cards" href="${url(`student/lessons/?${new URLSearchParams({ plan: selectedPack.id })}`)}">先浏览这个教学包的词卡</a>` : ''}
    </section>`;
}

function newExercise() {
  const { mode, planId, packId, size } = route;
  const pool = studentPracticeItems(read(), identity, mode, planId, packId);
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
  const { mode, packId, size, allowAnswerReveal } = route;
  if (!exercise) {
    showMarkup(center());
    return;
  }
  const total = exercise.questions.length;
  const returnQuery = new URLSearchParams({ count: size });
  if (packId) {
    returnQuery.set('pack', packId);
    returnQuery.set('choose', '1');
    returnQuery.set('resumeMode', mode);
    if (route.flow) returnQuery.set('flow', '1');
    if (route.runId) returnQuery.set('run', route.runId);
  }
  const back = `<a class="button quiet" data-practice-center href="${url(base + '?' + returnQuery)}">${packId ? '← 返回模式选择' : '← 学习中心'}</a>`;
  const selectedPack = packId ? studentPlans(read(), identity).find(row => row.id === packId) : null;
  const title = `<div class="cw-practice-title">${back}<h1>${selectedPack ? `${esc(selectedPack.packTitle)} · ` : ''}${modes[mode]}${selectedPack ? ' · 教学包练习' : ' · 自主练习'}</h1>${badge(selectedPack ? '老师分配的内容' : '自主练习')}</div>`;
  if (!total) {
    showMarkup(title + empty('老师还没有为你分配这一模式的练习内容。请返回学习中心。'));
    return;
  }
  if (exercise.finished) {
    const correct = exercise.questions.filter(question => exercise.graded[question.id] === true).length;
    const accuracy = Math.round(correct / total * 100);
    const reviewQuestions = exercise.questions;
    const sequence = route.flow && packId ? availablePackModes(read(), packId) : [];
    const nextMode = sequence[sequence.indexOf(mode) + 1];
    const returnQuery = new URLSearchParams({ count: size });
    if (packId) returnQuery.set('pack', packId);
    const returnLabel = packId ? '返回模式选择' : '返回练习中心';
    const returnLink = `<a class="button quiet" data-practice-center href="${url(base + '?' + returnQuery)}">${returnLabel}</a>`;
    const nextMessage = route.flow
      ? nextMode ? `下一项练习：${modes[nextMode]}` : '这个教学包已完成全部开放模式。'
      : '本次练习已完成，可以重新练习或返回练习中心。';
    const nextAction = route.flow && nextMode
      ? `<button class="button primary" type="button" data-practice="next-mode">继续：${modes[nextMode]} →</button>`
      : returnLink;
    const result = `答对 ${correct} / ${total} 题 · 正确率 ${accuracy}%`;
    const reviewLabel = '查看本次答题回顾';
    const reviewRows = reviewQuestions.map(question => {
      const grade = exercise.graded[question.id];
      const status = grade === true ? '回答正确' : grade === false ? '本题答错' : '本题未提交';
      const statusClass = grade === true ? 'cw-review-status-correct'
        : grade === false ? 'cw-review-status-wrong' : 'cw-review-status-unanswered';
      const prompt = question.mode === 'en-zh' ? question.word
        : question.mode === 'cloze' ? question.context?.chinese : question.meaning;
      const submitted = exercise.answers[question.id];
      const submittedText = Array.isArray(submitted) ? submitted.join(' / ') : String(submitted ?? '').trim();
      const expected = question.mode === 'en-zh' ? esc(question.expected) : esc(expandedEnglish(question.expected));
      const answerView = question.mode === 'cloze'
        ? `${esc(expandedEnglish(question.context.before))}${expected}${esc(expandedEnglish(question.context.after))}`
        : expected;
      const answerStatus = grade === true ? 'cw-review-answer-correct'
        : grade === false ? 'cw-review-wrong' : 'cw-review-unanswered';
      const phonetic = question.item?.ipa ? `<span class="cw-result-review-ipa">${esc(question.item.ipa)}</span>` : '';
      return `<li class="cw-result-review-item"><div class="cw-result-review-heading">
        <strong>${esc(prompt || question.word)}</strong><span class="${statusClass}">${status}</span></div>
        <div class="cw-result-review-answers">
          <div class="cw-result-review-answer"><small>你的答案</small>
            <span class="cw-result-review-value ${answerStatus}">${submittedText ? esc(submittedText) : '未作答'}</span></div>
          <div class="cw-result-review-answer"><small>正确答案</small>
            <span class="cw-result-review-answer-block"><span class="cw-result-review-correct-line">
              <span class="cw-review-correct${phonetic ? ' cw-review-correct-one-line' : ''}">${answerView}</span></span>${phonetic}${reviewAudio(question)}</span></div>
        </div></li>`;
    }).join('');
    const review = packId ? `<button class="button quiet cw-result-review-toggle" type="button"
        data-practice="review-toggle" aria-controls="cw-result-review" aria-expanded="false">${reviewLabel}（${reviewQuestions.length}）</button>
      <section class="cw-result-review" id="cw-result-review" aria-label="答题回顾" hidden>
        <h3>本次答题回顾</h3>${reviewQuestions.length
          ? `<ol class="cw-result-review-list">${reviewRows}</ol>`
          : '<p class="cw-review-all-correct">本次没有答题记录。</p>'}
      </section>` : '';
    showMarkup(title + `<section class="panel cw-practice-panel cw-practice-completion" data-practice-layout="${mode}">
      <div class="cw-progress"><strong>本模式已完成</strong><progress aria-label="练习进度" max="${total}" value="${total}"></progress></div>
      <div class="cw-completion-summary"><span class="cw-completion-mark" aria-hidden="true">✓</span>
        <div><h2>练习完成</h2><p>${result}</p></div></div>
      ${review}
      <div class="cw-completion-next"><p>${nextMessage}</p></div>
      <div class="cw-practice-controls cw-practice-completion-controls">
        <button class="button quiet" type="button" data-practice="restart">再练一次</button>${nextAction}
      </div></section>`);
    return;
  }
  const item = exercise.questions[exercise.index];
  const repeating = redo?.id === item.id;
  const solved = exercise.graded[item.id] === true && !repeating;
  const submitted = Boolean(packId && typeof exercise.graded[item.id] === 'boolean' && !repeating);
  const plays = playNewQuestion && !solved && practiceModes.includes(mode) ? 2 : 0;
  showMarkup(title + `<section class="panel cw-practice-panel" data-practice-layout="${mode}">
    <div class="cw-progress"><strong>第 ${exercise.index + 1} / ${total} 题</strong>
    <progress aria-label="小测进度" max="${total}" value="${exercise.index + 1}"></progress></div>
    <form id="cw-practice-form">${submitted
      ? '<p class="cw-submission-ack" data-practice-solved="true" role="status">答案已提交，可继续下一题或选择修改重做。</p>'
      : solved ? allowAnswerReveal ? correctAnswerView(item)
        : '<p class="cw-correct-locked" data-practice-solved="true" role="status">✓ 回答正确，已记录。</p>'
      : questionView(item, repeating ? redo.answer : exercise.answers[item.id], {practice: true})}</form>
    <div class="cw-practice-controls${allowAnswerReveal ? '' : ' cw-practice-controls-no-reveal'}">
      <button class="button quiet" type="button" data-practice="previous" data-study-key="previous" aria-keyshortcuts="ArrowLeft"${exercise.index ? '' : ' disabled'}>上一题</button>
      ${allowAnswerReveal ? '<button class="button quiet" type="button" data-practice="reveal" data-study-key="reveal" aria-keyshortcuts="ArrowDown">显示答案</button>' : ''}
      ${submitted ? '<button class="button primary" type="button" data-practice="redo">修改重做</button>'
        : solved ? '<button class="button primary" type="button" data-practice="redo">再做一遍</button>'
        : '<button class="button primary" type="submit" form="cw-practice-form" data-study-key="check" aria-keyshortcuts="Space">提交答案</button>'}
      <button class="button quiet" type="button" data-practice="next" data-study-key="next" aria-keyshortcuts="${solved || submitted ? 'ArrowRight Space' : 'ArrowRight'}">${exercise.index + 1 === total ? '完成小测' : '下一题'}</button>
    </div><p class="cw-feedback" id="cw-practice-feedback" aria-live="polite">${esc(feedback || (allowAnswerReveal ? '' : '老师暂未开放查看答案。'))}</p></section>`, plays, playCorrect);
  if (!packId && (repeating ? redo.wrong : exercise.graded[item.id] === false)) markWrongAnswer(content);
  focusAnswer();
}

function openRoute() {
  route = readRoute();
  if (route.flow && route.packId && !route.runId && !route.choose) {
    const params = new URLSearchParams(location.search);
    params.set('run', newRunId());
    history.replaceState(null, '', url(base + '?' + params));
    route = readRoute();
  }
  if (route.flow && route.packId && !route.mode && !route.choose) {
    const mode = availablePackModes(read(), route.packId)[0];
    if (mode) {
      const maximum = studentPracticeItems(read(), identity, mode, '', route.packId).length;
      const params = new URLSearchParams({ pack: route.packId, flow: '1', run: route.runId,
        mode, count: maximum });
      history.replaceState(null, '', url(base + '?' + params));
      route = readRoute();
    }
  }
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
  if (route.packId && typeof exercise.graded[item.id] === 'boolean' && !repeating) return;
  const answer = repeating ? redo.answer : exercise.answers[item.id];
  if (!isAnswered(answer)) feedback = '请先作答。';
  else {
    const correct = isCorrect(item, answer);
    if (repeating && route.packId) {
      exercise.graded[item.id] = correct;
      redo = null;
      save();
    } else if (repeating) redo.wrong = !correct;
    else {
      exercise.graded[item.id] = correct;
      save();
    }
    stopRecording(reusableAudio);
    if (route.packId) {
      feedback = '';
      render();
      return;
    }
    practiceEffect(correct ? 'correct' : 'wrong', content);
    if (correct) {
      redo = null;
      feedback = '';
      render(false, true);
      return;
    }
    markWrongAnswer(content);
    feedback = route.allowAnswerReveal ? '再想一想，或点击「显示答案」。' : '老师暂未开放查看答案。';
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
  if (button.dataset.practice === 'review-toggle') {
    const reviewPanel = content.querySelector('#cw-result-review');
    if (!reviewPanel) return;
    reviewPanel.hidden = !reviewPanel.hidden;
    const expanded = !reviewPanel.hidden;
    button.setAttribute('aria-expanded', String(expanded));
    button.textContent = expanded ? '收起答题回顾' : `查看本次答题回顾（${exercise.questions.length}）`;
    return;
  }
  if (button.hasAttribute('data-result-audio')) {
    const audio = button.closest('.cw-result-review-answer')?.querySelector('audio');
    stopRecording(reusableAudio);
    content.querySelectorAll('.cw-result-review-audio').forEach(other => {
      if (other !== audio) stopRecording(other);
    });
    if (audio) playRecording(audio);
    return;
  }
  if (!exercise) {
    if (button.dataset.practiceStart) {
      const mode = button.dataset.practiceStart;
      const maximum = studentPracticeItems(read(), identity, mode, '', route.packId).length;
      if (!maximum) return;
      const resume = route.packId && route.resumeMode === mode;
      const query = new URLSearchParams({ mode, count: maximum });
      if (resume) {
        if (route.flow) query.set('flow', '1');
        if (route.runId) query.set('run', route.runId);
      } else query.set('run', newRunId());
      if (route.packId) {
        query.set('pack', route.packId);
        if (!resume) query.set('flow', '1');
      }
      goTo(url(base + '?' + query));
    }
    return;
  }
  if (questionClick(button, content)) return;
  const item = exercise.questions[exercise.index];
  if (button.dataset.practice === 'reveal' && route.allowAnswerReveal) {
    feedback = `参考答案：${item.mode === 'en-zh' ? item.expected : expandedEnglish(item.expected)}`;
    $('#cw-practice-feedback').textContent = feedback;
  }
  if (button.dataset.practice === 'previous') moveQuestion(-1);
  if (button.dataset.practice === 'next') moveQuestion(1);
  if (button.dataset.practice === 'redo' && (exercise.graded[item.id] === true
    || (route.packId && typeof exercise.graded[item.id] === 'boolean'))) {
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
  if (button.dataset.practice === 'next-mode' && route.flow && route.packId) {
    const sequence = availablePackModes(read(), route.packId);
    const nextMode = sequence[sequence.indexOf(route.mode) + 1];
    if (!nextMode) return;
    const maximum = studentPracticeItems(read(), identity, nextMode, '', route.packId).length;
    const query = new URLSearchParams({ pack: route.packId, flow: '1', run: route.runId,
      mode: nextMode, count: maximum });
    goTo(url(base + '?' + query));
  }
});
