import { $, empty, esc, showMessage, url } from './shell.js';
import { expandedEnglish, isAnswered, isCorrect, modes, practiceModes, shuffle } from './questions.js';
import { correctAnswerView, favoriteButton, questionClick, questionView, registerMediaFallback } from './question-view.js';
import { playCorrectRecording, playRecording, replaceAudio, stopRecording } from './question-audio.js';
import { bindAnswerFocus, bindStudyShortcuts, clearWrongAnswer, enteredAnswer, markWrongAnswer, practiceEffect } from './study-interactions.js';
import { studentPlans } from './library-data.js';
import { assignedQuestion, recordPractice, selfTestResume, studentPracticeAllocations, studentPracticeItems } from './practice-data.js';
import { addPracticeMistake, practiceFavorites, practiceMistakes, practiceQuestionKey, saveSelfTestResume,
  setPracticeFavorite } from './study-room-data.js';
import { mediaUrl } from './library-media.js';
import { read, update, watch } from './store.js';

const content = $('#content');
const base = 'student/practice/';
const home = url('student.html#home');
const mistakesPage = url('student/mistakes/');
const identity = globalThis.LaokSession.student()?.id || 'personal';
let route;
let exercise;
let feedback = '';
let reusableAudio;
let redo;
let submittedHeight = 0;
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
  const packId = params.get('pack') || '';
  const planId = params.get('plan') || '';
  const review = params.get('review') === '1' && !packId;
  const requestedMode = params.get('mode');
  const mode = practiceModes.includes(requestedMode) && !review ? requestedMode : '';
  const choose = params.get('choose') === '1';
  const flow = params.get('flow') === '1';
  const runId = params.get('run') || '';
  const data = read();
  const plans = studentPlans(data, identity);
  const pack = packId ? plans.find(row => row.id === packId) : null;
  const pool = mode ? studentPracticeItems(data, identity, mode, planId, packId) : [];
  const attempts = review ? practiceMistakes(data, identity) : [];
  const sources = pool.map(item => `${item.id}:${item.version || 1}`).join(',');
  const key = review ? `laok-practice:v3:${identity}:review:${runId}`
    : `laok-practice:v3:${identity}:${mode}:${packId}:${pack?.packVersion || ''}:${planId}:${runId}:${sources}`;
  const oldReveal = pack?.answerRevealModes?.[mode] ?? pack?.allowAnswerReveal !== false;
  const oldRevisions = pack && mode ? studentPracticeAllocations(data, identity)
    .filter(row => !planId || row.id === planId).map(row => row.id).sort().join(',') : '';
  const legacyKey = pack && mode
    ? `laok-practice:v2:${identity}:${mode}:${pool.length}:${planId}:${packId}:${pack.packVersion || ''}:${oldReveal}:${flow}:${runId}:${oldRevisions}`
    : '';
  return { mode, packId, pack, planId, review, pool, attempts, flow, choose, runId, key, legacyKey };
}

function availablePackModes(data, packId) {
  return practiceModes.filter(mode => studentPracticeItems(data, identity, mode, '', packId).length);
}

function packChooserHref(packId) {
  const params = new URLSearchParams({ choose: '1' });
  if (packId) params.set('pack', packId);
  return url(base + '?' + params);
}

function packPracticeHref(packId, mode, runId = '') {
  const params = new URLSearchParams({ pack: packId, flow: '1', mode });
  if (runId) params.set('run', runId);
  return url(base + '?' + params);
}

function lessonHref(packId) {
  return url('student/lessons/?' + new URLSearchParams({ plan: packId }));
}

function center() {
  const data = read();
  const plans = studentPlans(data, identity);
  const { packId, pack } = route;
  const back = packId
    ? `<a class="room-back" data-practice-center href="${packChooserHref()}">‹ 全部自习包</a>`
    : `<a class="room-back" href="${home}">‹ 返回首页</a>`;
  const heading = `<header class="room-page-heading">${back}<h1>${esc(pack?.packTitle || '开始自测')}</h1></header>`;
  if (!packId) {
    return heading + (plans.length ? `<div class="room-test-grid">${plans.map(row => {
      const resume = selfTestResume(data, identity, row.id);
      return `<article class="room-test-option">
        <h2>${esc(row.packTitle)}</h2>
        <p class="muted">${resume ? `${modes[resume.mode]} · 第 ${resume.index + 1} / ${resume.total} 题`
          : `${row.items.length} 条内容`}</p>
        <div class="room-home-actions">
          ${resume ? `<a class="room-button" href="${packPracticeHref(row.id, resume.mode, resume.runId)}">继续自测</a>` : ''}
          <a class="room-quiet-link" data-practice-center href="${packChooserHref(row.id)}">选择模式 ›</a>
        </div>
      </article>`;
    }).join('')}</div>` : empty('暂无可自测的自习包。'));
  }
  if (!pack) return heading + empty('这个自习包暂不可用。');
  const summary = `<div class="room-test-summary">
    <p>答题时隐藏答案，完成后可查看正确率和答题回顾。</p>
    <a class="room-quiet-link" href="${lessonHref(pack.id)}">浏览词卡</a>
  </div>`;
  const options = availablePackModes(data, pack.id);
  return heading + summary + (options.length ? `<div class="room-test-grid">${options.map(mode => {
    const count = studentPracticeItems(data, identity, mode, '', pack.id).length;
    const resume = selfTestResume(data, identity, pack.id, mode);
    return `<article class="room-test-option">
      <h2>${modes[mode]}</h2><p class="muted">${resume ? `第 ${resume.index + 1} / ${resume.total} 题` : `${count} 题`}</p>
      <a class="room-button" href="${packPracticeHref(pack.id, mode, resume?.runId)}">${resume ? '继续自测' : '开始自测'} →</a>
    </article>`;
  }).join('')}</div>` : empty('这个自习包暂时没有开放的自测模式。'));
}

function newExercise() {
  const { mode, pool, review, attempts } = route;
  const questions = review
    ? attempts.map(({ question, lastAt }, index) => ({ ...question, id: `q${index + 1}`, mistakeAt: lastAt }))
    : shuffle(pool).map((item, index) => assignedQuestion(item, mode, index, pool));
  return { questions, index: 0, answers: {}, graded: {}, finished: false, recorded: false };
}

function save() {
  if (!exercise?.questions.length) return;
  try {
    sessionStorage.setItem(route.key, JSON.stringify(exercise));
    if (route.packId && route.runId) {
      saveSelfTestResume(identity, { packId: route.packId, mode: route.mode, runId: route.runId,
        index: exercise.index, total: exercise.questions.length, finished: exercise.finished });
    }
  } catch {
    // The current exercise remains available in memory.
  }
}

function load() {
  try {
    const keys = [route.key, route.legacyKey].filter(Boolean);
    for (const key of keys) {
      const saved = JSON.parse(sessionStorage.getItem(key));
      if (saved?.questions?.length && (route.review || saved.questions.length === route.pool.length)) return saved;
    }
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
  const { packId, pack, review: reviewing } = route;
  if (!exercise) {
    showMarkup(center());
    return;
  }
  const total = exercise.questions.length;
  const item = exercise.questions[exercise.index];
  const mode = item?.mode || route.mode;
  const returnHref = packId ? packChooserHref(packId) : reviewing ? mistakesPage : home;
  const returnLabel = packId ? '返回模式选择' : reviewing ? '返回错题库' : '返回首页';
  const back = `<a class="button quiet"${packId ? ' data-practice-center' : ''} href="${returnHref}">← ${returnLabel}</a>`;
  const heading = packId ? `${esc(pack?.packTitle || '自习包')} · ${modes[mode]} · 自测`
    : reviewing ? '复习错题' : modes[mode];
  const title = `<div class="cw-practice-title">${back}<h1>${heading}</h1></div>`;
  if (!total) {
    showMarkup(title + empty(reviewing ? '暂无待复习的错题。'
      : packId ? '这个自习包暂时没有可用的自测题目。' : '此模式暂无可练题目。可到自习词库应用自习包。'));
    return;
  }
  const favorites = identity === 'personal' ? null : practiceFavorites(read(), identity);
  const bookmark = question => {
    const key = practiceQuestionKey(question);
    return favorites ? favoriteButton(key, Object.hasOwn(favorites, key)) : '';
  };
  if (exercise.finished) {
    const correct = exercise.questions.filter(question => exercise.graded[question.id] === true).length;
    const accuracy = Math.round(correct / total * 100);
    const reviewQuestions = exercise.questions;
    const sequence = route.flow && packId ? availablePackModes(read(), packId) : [];
    const nextMode = sequence[sequence.indexOf(mode) + 1];
    const returnLink = `<a class="button quiet"${packId ? ' data-practice-center' : ''} href="${returnHref}">${returnLabel}</a>`;
    const nextMessage = nextMode ? `下一项自测：${modes[nextMode]}` : '';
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
        </div>${bookmark(question)}</li>`;
    }).join('');
    const review = packId ? `<button class="button quiet cw-result-review-toggle" type="button"
        data-practice="review-toggle" aria-controls="cw-result-review" aria-expanded="false">${reviewLabel}（${reviewQuestions.length}）</button>
      <section class="cw-result-review" id="cw-result-review" aria-label="答题回顾" hidden>
        <h3>本次答题回顾</h3>${reviewQuestions.length
          ? `<ol class="cw-result-review-list">${reviewRows}</ol>`
          : '<p class="cw-review-all-correct">本次没有答题记录。</p>'}
      </section>` : '';
    const completed = packId ? '自测完成' : reviewing ? '错题复习完成' : '练习完成';
    showMarkup(title + `<section class="panel cw-practice-panel cw-practice-completion" data-practice-layout="${mode}">
      <div class="cw-progress"><strong>已完成</strong><progress aria-label="练习进度" max="${total}" value="${total}"></progress></div>
      <div class="cw-completion-summary"><span class="cw-completion-mark" aria-hidden="true">✓</span>
        <div><h2>${completed}</h2><p>${result}</p></div></div>
      ${review}
      ${nextMessage ? `<div class="cw-completion-next"><p>${nextMessage}</p></div>` : ''}
      <div class="cw-practice-controls cw-practice-completion-controls">
        ${identity !== 'personal' && !exercise.recorded ? '<button class="button primary" type="button" data-practice="save-result">重试保存结果</button>' : ''}
        ${reviewing ? '' : `<button class="button quiet" type="button" data-practice="restart">${packId ? '再测一次' : '再练一次'}</button>`}${nextAction}
      </div></section>`);
    return;
  }
  const repeating = redo?.id === item.id;
  const solved = exercise.graded[item.id] === true && !repeating;
  const submitted = Boolean(packId && typeof exercise.graded[item.id] === 'boolean' && !repeating);
  const allowAnswerReveal = !packId;
  const plays = playNewQuestion && !solved && !submitted ? 2 : 0;
  showMarkup(title + `<section class="panel cw-practice-panel" data-practice-layout="${mode}">
    <div class="cw-progress"><strong>第 ${exercise.index + 1} / ${total} 题</strong>
    <progress aria-label="小测进度" max="${total}" value="${exercise.index + 1}"></progress>${bookmark(item)}</div>
    <form id="cw-practice-form"${submitted ? ` class="cw-submitted-form" style="--submitted-height:${submittedHeight}px"` : ''}>${submitted
      ? '<p class="cw-submission-ack" data-practice-solved="true" role="status">答案已提交，可继续下一题或选择修改重做。</p>'
      : solved ? allowAnswerReveal ? correctAnswerView(item)
        : '<p class="cw-correct-locked" data-practice-solved="true" role="status">✓ 回答正确，已记录。</p>'
      : questionView(item, repeating ? redo.answer : exercise.answers[item.id], { practice: true, selfTest: Boolean(packId) })}</form>
    <div class="cw-practice-controls${allowAnswerReveal ? '' : ' cw-practice-controls-no-reveal'}">
      <button class="button quiet" type="button" data-practice="previous" data-study-key="previous" aria-keyshortcuts="ArrowLeft"${exercise.index ? '' : ' disabled'}>上一题</button>
      ${allowAnswerReveal ? '<button class="button quiet" type="button" data-practice="reveal" data-study-key="reveal" aria-keyshortcuts="ArrowDown">显示答案</button>' : ''}
      ${submitted ? '<button class="button primary" type="button" data-practice="redo">修改重做</button>'
        : solved ? '<button class="button primary" type="button" data-practice="redo">再做一遍</button>'
        : '<button class="button primary" type="submit" form="cw-practice-form" data-study-key="check" aria-keyshortcuts="Space">提交答案</button>'}
      <button class="button quiet" type="button" data-practice="next" data-study-key="next" aria-keyshortcuts="${solved || submitted ? 'ArrowRight Space' : 'ArrowRight'}">${exercise.index + 1 === total ? packId ? '完成自测' : '完成练习' : '下一题'}</button>
    </div><p class="cw-feedback" id="cw-practice-feedback" aria-live="polite">${esc(feedback || (packId ? '完成自测后可以查看答案。' : ''))}</p></section>`, plays, playCorrect);
  if (!packId && (repeating ? redo.wrong : exercise.graded[item.id] === false)) markWrongAnswer(content);
  focusAnswer();
}

function openRoute() {
  try {
    route = readRoute();
    if (!route.mode && !route.review && !route.choose && !route.packId) {
      location.replace(home);
      return;
    }
    if (route.flow && route.packId && !route.mode && !route.choose) {
      const mode = availablePackModes(read(), route.packId)[0];
      if (mode) {
        const resume = selfTestResume(read(), identity, route.packId, mode);
        history.replaceState(null, '', packPracticeHref(route.packId, mode, route.runId || resume?.runId));
        route = readRoute();
      }
    }
    if ((route.mode || route.review) && !route.runId && !route.choose) {
      const params = new URLSearchParams(location.search);
      params.set('run', newRunId());
      history.replaceState(null, '', url(base + '?' + params));
      route = readRoute();
    }
    exercise = !route.choose && (route.mode || route.review) ? load() : null;
    redo = null;
    submittedHeight = 0;
    feedback = '';
    save();
    render(true);
  } catch (error) {
    exercise = null;
    showMarkup(`<a class="room-back" href="${home}">‹ 返回首页</a>${empty(error.message)}`);
  }
}

function goTo(next) {
  history.pushState(null, '', next);
  openRoute();
  window.scrollTo(0, 0);
}

async function moveQuestion(step) {
  if (!exercise || exercise.finished) return;
  const activeExercise = exercise;
  const activeRoute = route;
  const next = exercise.index + step;
  if (next < 0) return;
  redo = null;
  submittedHeight = 0;
  exercise.finished = next === exercise.questions.length;
  if (!exercise.finished) exercise.index = next;
  if (exercise.finished && !exercise.recorded) {
    save();
    await saveResult(activeExercise, activeRoute);
  }
  if (activeRoute !== route || activeExercise !== exercise) return;
  feedback = '';
  save();
  render(true);
}

async function saveResult(attempt, activeRoute) {
  const run = [activeRoute.runId, activeRoute.mode || 'review', activeRoute.packId].filter(Boolean).join('_');
  try {
    await recordPractice(identity, activeRoute.mode, attempt.questions, attempt.graded, {
      answers: attempt.answers, selfTest: Boolean(activeRoute.packId), review: activeRoute.review, run,
    });
    attempt.recorded = true;
    if (exercise === attempt) showMessage('');
  } catch (error) {
    if (exercise === attempt) showMessage(error.message || '本次练习已完成，暂未保存结果。', true);
  }
}

function refreshFavoriteButtons() {
  const buttons = content.querySelectorAll('[data-favorite-question]');
  if (!buttons.length) return;
  const favorites = practiceFavorites(read(), identity);
  buttons.forEach(button => {
    button.dataset.favorited = String(Object.hasOwn(favorites, button.dataset.favoriteQuestion));
  });
}

async function saveFavorite(question, saved, automatic = false) {
  try {
    const changed = await setPracticeFavorite(identity, question, saved);
    refreshFavoriteButtons();
    if (changed) showMessage(automatic ? '已自动加入我的收藏。' : saved ? '已加入我的收藏。' : '已取消收藏。');
  } catch (error) {
    showMessage(error.message, true);
  }
}

$('#workspace').hidden = false;
registerMediaFallback(content);
bindStudyShortcuts(content);
openRoute();
window.addEventListener('popstate', openRoute);
window.addEventListener('pagehide', () => stopRecording(reusableAudio));
function refreshRoute() {
  if ((globalThis.LaokSession.student()?.id || 'personal') !== identity) {
    location.replace(home);
    return;
  }
  try {
    if (!exercise || readRoute().key !== route.key) openRoute();
    else refreshFavoriteButtons();
  } catch {
    openRoute();
  }
}
watch(refreshRoute);
window.addEventListener('laok-session-ended', refreshRoute);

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
  if (!exercise || exercise.finished) return;
  const item = exercise.questions[exercise.index];
  const repeating = redo?.id === item.id;
  if (exercise.graded[item.id] === true && !repeating) return;
  if (route.packId && typeof exercise.graded[item.id] === 'boolean' && !repeating) return;
  const answer = repeating ? redo.answer : exercise.answers[item.id];
  if (!isAnswered(answer)) feedback = '请先作答。';
  else {
    const correct = isCorrect(item, answer);
    if (repeating && route.packId) {
      exercise.answers[item.id] = answer;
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
      submittedHeight = Math.ceil(event.target.getBoundingClientRect().height);
      render();
      return;
    }
    if (!correct && identity !== 'personal') {
      if (route.review) saveFavorite(item, true, true);
      else update(data => addPracticeMistake(data, identity, item, answer)).catch(error => {
        showMessage(error.message || '这道错题暂未保存。', true);
      });
    }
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
content.addEventListener('click', async event => {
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
  if (!exercise) return;
  if (button.dataset.favoriteQuestion) {
    const question = exercise.questions.find(item => practiceQuestionKey(item) === button.dataset.favoriteQuestion);
    if (!question || button.disabled) return;
    button.disabled = true;
    await saveFavorite(question, button.dataset.favorited !== 'true');
    button.disabled = false;
    return;
  }
  if (button.dataset.practice === 'save-result' && exercise.finished) {
    button.disabled = true;
    const attempt = exercise;
    await saveResult(attempt, route);
    if (exercise === attempt && attempt.recorded) render();
    else button.disabled = false;
    return;
  }
  if (button.dataset.practice === 'restart') {
    const params = new URLSearchParams(location.search);
    params.set('run', newRunId());
    goTo(url(base + '?' + params));
    return;
  }
  if (button.dataset.practice === 'next-mode' && route.flow && route.packId) {
    const data = read();
    const sequence = availablePackModes(data, route.packId);
    const nextMode = sequence[sequence.indexOf(route.mode) + 1];
    if (!nextMode) return;
    const resume = selfTestResume(data, identity, route.packId, nextMode);
    goTo(packPracticeHref(route.packId, nextMode, resume?.runId || route.runId));
    return;
  }
  if (exercise.finished || !exercise.questions.length) return;
  if (questionClick(button, content)) return;
  const item = exercise.questions[exercise.index];
  if (button.dataset.practice === 'reveal' && !route.packId) {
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
});
