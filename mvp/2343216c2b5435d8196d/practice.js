import { sentenceMode, sentenceProgress, sentenceWordSpec, sentenceWordCorrect, sentenceOrderCorrect,
  sentenceAnswerSummary, sentenceChunks, sentenceLesson, sentenceBlockRecording } from './sentence-phonics.js';
import { sentenceControls, sentenceQuestionPicker, sentenceSteps } from './sentence-phonics-view.js';
import { phonicsClick, selectedGroups } from './phonics.js';
import { $, empty, esc, showMessage, url } from './shell.js';
import { britishPhonetic, canonicalWord, expandedEnglish, isAnswered, isCorrect, modes, practiceModes, shuffle } from './questions.js';
import { correctAnswerView, favoriteButton, questionClick, questionView, registerMediaFallback, sentenceContext } from './question-view.js';
import { playCorrectRecording, playRecording, prepareUploadedRecording, replaceAudio, stopRecording } from './question-audio.js';
import { bindAnswerFocus, bindStudyShortcuts, clearWrongAnswer, enteredAnswer, markWrongAnswer, practiceEffect } from './study-interactions.js';
import { bindPracticeKeyboard } from './practice-keyboard.js';
import { recordingPath } from './pronunciation.js';
import { studentPlans } from './library-data.js';
import { assignedQuestion, packPracticeItems, practiceRunId, practiceSources, recordPractice, regularPracticeKey,
  savedPractice, selfTestModes, selfTestPacks, selfTestResume, studentPracticeItems } from './practice-data.js';
import { addPracticeMistake, practiceFavorites, practiceMistakes, practiceQuestionKey, saveSelfTestResume,
  setPracticeFavorite, studyPacks } from './study-room-data.js';
import { formatStudyTime } from './checkin-data.js';
import { mediaUrl } from './library-media.js';
import { read, update, watch } from './store.js';

const base = 'student/practice/';
const home = url('student.html#home');
const mistakesPage = url('student/mistakes/');
const favoritesPage = url('student/favorites/');
const checkInPage = url('student/check-in/');
const libraryPage = url('student/lessons/');
const masteredPage = url('student/mastered/');
const mobile = matchMedia('(hover: none) and (pointer: coarse)');
let content;
let notice;
let identity;
let focusAnswer;
let updateKeyboard;
let route;
let exercise;
let feedback = '';
let reusableAudio;
let blockedRecording;
let sentenceBlockPlayback;
let manualSentencePlayback = false;
let redo;
let submittedHeight = 0;
let mediaUrls = [];
let renderToken = 0;
const newRunId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function reviewAudio(question) {
  const source = recordingPath(['cloze',sentenceMode].includes(question.mode)
    ? question.item?.sentenceAudio || question.item?.audio
    : question.item?.audio || question.item?.sentenceAudio);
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
  const data = read();
  const selfTest = params.has('self') || params.has('pack') || params.has('choose');
  const review = !selfTest && params.get('review') === '1';
  const favorites = !selfTest && !review && params.get('favorites') === '1';
  const planId = params.get('plan') || '';
  const drillId = !selfTest && !review && !favorites ? params.get('drill') || '' : '';
  const requestedMode = params.get('mode');
  const mode = practiceModes.includes(requestedMode) && !selfTest && !review && !favorites ? requestedMode : '';
  const resume = selfTest && selfTestResume(data, identity, params.get('pack') || '');
  const candidates = selfTest ? selfTestPacks(data, identity) : [];
  const packId = selfTest ? params.get('pack') || resume?.packId || candidates[0]?.id || '' : '';
  const pack = selfTest ? studentPlans(data, identity).find(row => row.id === packId)
    : drillId ? studyPacks(data, identity).practice.find(row => row.id === drillId) : null;
  const allowed = selfTest ? candidates.some(row => row.id === packId) : !drillId || Boolean(pack);
  const runId = practiceRunId.test(params.get('run') || '') ? params.get('run') : resume?.runId || '';
  const pools = selfTest && pack ? selfTestModes.map(kind => [kind, packPracticeItems(pack, kind)]) : [];
  const pool = mode && allowed ? pack ? packPracticeItems(pack, mode) : studentPracticeItems(data, identity, mode, planId) : [];
  const attempts = review ? practiceMistakes(data, identity) : favorites
    ? Object.values(practiceFavorites(data, identity)).sort((a, b) => b.savedAt - a.savedAt) : [];
  const key = selfTest ? `laok-practice:v4:${identity}:self:${packId}:${pack?.packVersion || ''}:${runId}:${pools.map(([kind, rows]) => kind + ':' + practiceSources(rows)).join('|')}`
    : review || favorites ? `laok-practice:v3:${identity}:${review ? 'review' : 'favorites'}:${runId}`
    : regularPracticeKey(identity, { mode, planId, drillId, runId, pool });
  return { mode, selfTest, packId, pack, drillId, review, favorites, pool, pools, attempts,
    runId, key, allowed, resume, checkIn: Boolean(drillId && params.has('checkin')) };
}

const selfTestHref = packId => url(base + '?' + new URLSearchParams({ self: '1', pack: packId }));

function selfTestQuestions() {
  return route.pools.flatMap(([kind, items]) =>
    items.map((item, index) => assignedQuestion(item, kind, index, items, { ordered: true })))
    .map((question, index) => ({ ...question, id: `q${index + 1}` }));
}

function savedExercise() {
  const saved = savedPractice(route.key);
  if (route.selfTest && saved?.questionCount > 0) {
    const questions = selfTestQuestions();
    return questions.length === saved.questionCount ? { ...saved, questions } : null;
  }
  return saved?.questions?.length ? saved : null;
}

function carryForwardSelfTest(attempt) {
  if (!route.resume || route.resume.fullPack || route.runId !== route.resume.runId) return;
  try {
    const legacy = Object.keys(sessionStorage).filter(key => selfTestModes.some(kind => {
      const prefix = `laok-practice:v3:${identity}:${kind}:${route.packId}:`;
      return key.startsWith(prefix) && key.slice(prefix.length).split(':')[2] === route.runId;
    }));
    const oldQuestions = new Map();
    for (const key of legacy) {
      const previous = JSON.parse(sessionStorage.getItem(key));
      for (const question of previous?.questions || []) {
        oldQuestions.set(practiceQuestionKey(question), { question, previous });
      }
    }
    for (const question of attempt.questions) {
      const old = oldQuestions.get(practiceQuestionKey(question));
      if (old?.question.expected !== question.expected) continue;
      const id = old.question.id;
      if (typeof old.previous.graded[id] === 'boolean') attempt.graded[question.id] = old.previous.graded[id];
      const answer = old.previous.answers[id];
      if (isAnswered(answer) && (!question.options.length || question.options.some(option => option.label === answer))) {
        attempt.answers[question.id] = answer;
      }
    }
    const first = attempt.questions.findIndex(question => attempt.graded[question.id] !== true);
    if (first >= 0) attempt.index = first;
  } catch {
    // A saved exercise from an earlier release can be incomplete.
  }
}

function newExercise() {
  const { mode, pool, selfTest, review, favorites, attempts } = route;
  const questions = review || favorites
    ? attempts.map(({ question, lastAt }, index) => ({ ...question, id: `q${index + 1}`, mistakeAt: lastAt }))
    : selfTest ? selfTestQuestions()
    : shuffle(pool).map((item, index) => assignedQuestion(item, mode, index, pool));
  const answerViews = Object.fromEntries(practiceModes.map(mode => [mode, 0]));
  const attempt = { questions, index: 0, answers: {}, graded: {}, elapsed: {}, answerViews, finished: false, recorded: false };
  if (selfTest) carryForwardSelfTest(attempt);
  return attempt;
}

let clock = null;
function pauseClock() {
  if (!clock) return;
  const elapsed = exercise.elapsed ||= {};
  elapsed[clock.mode] = (elapsed[clock.mode] || 0) + performance.now() - clock.started;
  clock = null;
}

function startClock() {
  const mode = exercise?.questions[exercise.index]?.mode;
  if (mode && !exercise.finished && !clock && !document.hidden && document.hasFocus()) {
    clock = { started: performance.now(), mode };
  }
}

function save() {
  pauseClock();
  if (!exercise?.questions.length) return;
  try {
    const { questions, ...progress } = exercise;
    // Large self-tests can rebuild their questions from the same pack version on return.
    const snapshot = route.selfTest && questions.length > 256
      ? { ...progress, questionCount: questions.length }
      : route.mode ? { ...exercise, updatedAt: Date.now(), redo } : exercise;
    sessionStorage.setItem(route.key, JSON.stringify(snapshot));
    if (route.selfTest && route.packId && route.runId) {
      saveSelfTestResume(identity, { packId: route.packId, mode: exercise.questions[exercise.index].mode,
        fullPack: true, runId: route.runId, index: exercise.index, total: exercise.questions.length,
        finished: exercise.finished && exercise.recorded });
    }
  } catch {
    // The current exercise remains available in memory.
  }
  startClock();
}

async function hydrateMedia(element, token) {
  const value = await mediaUrl(element.dataset.mediaId).catch(() => '');
  if (token !== renderToken || !element.isConnected) { if (value) URL.revokeObjectURL(value); return; }
  if (value) { mediaUrls.push(value); element.src = value; }
  else if (element instanceof HTMLAudioElement) {
    if (element.dataset.fallbackSrc) {
      element.src = element.dataset.fallbackSrc;
      delete element.dataset.mediaId;
      return;
    }
    const error = element.closest('.cw-audio')?.querySelector('.cw-media-error');
    if (error) { error.textContent = '本题录音暂不可用。'; error.hidden = false; }
  }
}

async function hydrateRecording(audio, token, autoplay) {
  if (autoplay && mobile.matches && await prepareUploadedRecording(audio)) {
    if (token !== renderToken) return;
    audio.removeAttribute('src');
    audio.load();
  }
  if (token === renderToken) await hydrateMedia(audio, token);
}

function showMarkup(html, plays = 0, correct = false) {
  stopSentenceBlock();
  stopRecording(reusableAudio);
  content.querySelectorAll('.cw-result-review-audio').forEach(stopRecording);
  blockedRecording = null;
  manualSentencePlayback = false;
  mediaUrls.forEach(value => URL.revokeObjectURL(value)); mediaUrls = [];
  const token = ++renderToken;
  content.innerHTML = html;
  updateKeyboard();
  const audio = replaceAudio(content, reusableAudio);
  if (audio) {
    reusableAudio = audio;
    const current = exercise?.questions[exercise.index];
    if (current?.mode === sentenceMode) {
      const progress = sentenceProgress(current, exercise.answers[current.id]);
      audio.dataset.sentenceQuestion = current.id;audio.dataset.sentenceStage = progress.stage;
      audio.playbackRate = progress.stage === 2 ? progress.rate : 1;
      audio.preservesPitch = true;
    } else {delete audio.dataset.sentenceQuestion;delete audio.dataset.sentenceStage;audio.playbackRate=1;}
  }
  const startRecording = () => {
    if (token !== renderToken || manualSentencePlayback || !audio?.isConnected || !audio.src) return;
    if (correct) playCorrectRecording(audio);
    else if (plays) playRecording(audio, plays, {
      onBlocked: () => { blockedRecording = { audio, plays }; },
    });
  };
  // Built-in recordings can start within the navigation tap. Uploaded audio
  // waits only for its own source, even when the picture is still loading.
  if (audio?.dataset.mediaId) hydrateRecording(audio, token, plays || correct).then(startRecording);
  else startRecording();
  content.querySelectorAll('[data-media-id]').forEach(element => {
    if (element !== audio) hydrateMedia(element, token);
  });
}

function render(playNewQuestion = false, playCorrect = false) {
  const { pack, selfTest, review: reviewing } = route;
  const total = exercise?.questions.length || 0;
  const item = exercise?.questions[exercise.index];
  const mode = item?.mode || route.mode;
  const returnHref = route.favorites ? favoritesPage : reviewing ? mistakesPage : home;
  const returnLabel = route.favorites ? '返回我的收藏' : reviewing ? '返回错题库' : '返回首页';
  const back = `<a class="button quiet" href="${returnHref}">← ${returnLabel}</a>`;
  const heading = selfTest ? pack ? `${esc(pack.packTitle)} · 自测` : '开始自测'
    : route.favorites ? '练习收藏' : reviewing ? '复习错题'
      : pack ? `${esc(pack.packTitle)} · ${modes[mode]}` : modes[mode];
  const title = `<div class="cw-practice-title">${back}<h1>${heading}</h1>${mode === 'phonics' ? '<span class="cw-phonics-tag">听词拆分</span>' : ''}</div>`;
  if (!total) {
    const message = route.favorites ? '还没有收藏的题目。' : reviewing ? '暂无待复习的错题。'
      : selfTest ? '请到自习词库应用可自测的自习包。' : '此模式暂无可练题目。';
    showMarkup(title + empty(message)
      + (selfTest || route.drillId ? `<a class="room-button" href="${libraryPage}">进入自习词库 →</a>` : ''));
    return;
  }
  const favorites = identity === 'personal' ? null : practiceFavorites(read(), identity);
  const bookmark = question => {
    const key = practiceQuestionKey(question);
    return favorites ? favoriteButton(key, Object.hasOwn(favorites, key)) : '';
  };
  if (exercise.finished) {
    const correct = exercise.questions.filter(question => exercise.graded[question.id] === true).length;
    const accuracy = Math.floor(correct / total * 100);
    const reviewQuestions = exercise.questions;
    const snapshot = selfTest ? read() : null;
    const ids = selfTest ? studentPlans(snapshot, identity).map(row => row.id) : [];
    const nextPack = selfTest && selfTestPacks(snapshot, identity).find(row => ids.indexOf(row.id) > ids.indexOf(pack?.id));
    const returnLink = route.checkIn ? `<a class="button quiet" href="${checkInPage}">返回自习打卡</a>`
      : `<a class="button quiet" href="${returnHref}">${returnLabel}</a>`;
    const nextAction = nextPack && exercise.recorded
      ? `<a class="button primary" href="${selfTestHref(nextPack.id)}">继续下一个自习包 →</a>` : returnLink;
    const elapsed = Object.values(exercise.elapsed || {}).reduce((total, ms) => total + ms, 0);
    const result = mode === sentenceMode ? `已完成 ${correct} / ${total} 句 · 拼读与词序已检查，跟读按自主完成记录` : `答对 ${correct} / ${total} 题${route.checkIn ? '' : ` · 正确率 ${accuracy}%`}`;
    const mastered = exercise.mastered
      ? `<div class="cw-completion-next"><p>「${esc(pack.packTitle)}」自习包已全部掌握，已移入「已掌握词库」。</p>
         <a class="room-quiet-link" href="${masteredPage}">查看已掌握词库 →</a></div>` : '';
    const reviewLabel = '查看本次答题回顾';
    const reviewRows = reviewQuestions.map(question => {
      const grade = exercise.graded[question.id];
      const status = question.mode === sentenceMode ? grade === true ? '三个步骤已完成' : '本句尚未完成'
        : grade === true ? '回答正确' : grade === false ? '本题答错' : '本题未提交';
      const statusClass = grade === true ? 'cw-review-status-correct'
        : grade === false ? 'cw-review-status-wrong' : 'cw-review-status-unanswered';
      const prompt = question.mode === 'en-zh' ? question.word
        : question.mode === 'cloze' ? question.context?.chinese : question.meaning;
      const submitted = exercise.answers[question.id];
      const submittedText = question.mode === sentenceMode ? sentenceAnswerSummary(question,submitted) : Array.isArray(submitted) ? submitted.join(' / ') : String(submitted ?? '').trim();
      const expected = question.mode === 'phonics' ? esc(question.phonics.groups.join(' ｜ ')) : question.mode === 'en-zh' ? esc(question.expected) : esc(expandedEnglish(question.expected));
      const answerView = question.mode === 'cloze'
        ? `${esc(expandedEnglish(question.context.before))}${expected}${esc(expandedEnglish(question.context.after))}`
        : expected;
      const answerStatus = grade === true ? 'cw-review-answer-correct'
        : grade === false ? 'cw-review-wrong' : 'cw-review-unanswered';
      const ipa = question.mode === sentenceMode ? '' : britishPhonetic(question.item);
      const phonetic = ipa ? `<span class="cw-result-review-ipa" aria-label="英式 DJ 音标">${esc(ipa)}</span>` : '';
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
    const review = selfTest || route.favorites ? `<button class="button quiet cw-result-review-toggle" type="button"
        data-practice="review-toggle" aria-controls="cw-result-review" aria-expanded="false">${reviewLabel}（${reviewQuestions.length}）</button>
      <section class="cw-result-review" id="cw-result-review" aria-label="答题回顾" hidden>
        <h3>本次答题回顾</h3>${reviewQuestions.length
          ? `<ol class="cw-result-review-list">${reviewRows}</ol>`
          : '<p class="cw-review-all-correct">本次没有答题记录。</p>'}
      </section>` : '';
    const completed = selfTest ? '自测完成' : reviewing ? '错题复习完成' : route.favorites ? '收藏练习完成' : '练习完成';
    showMarkup(title + `<section class="panel cw-practice-panel cw-practice-completion" data-practice-layout="${mode}">
      <div class="cw-progress"><strong>已完成</strong><progress aria-label="练习进度" max="${total}" value="${total}"></progress></div>
      <div class="cw-completion-summary"><span class="cw-completion-mark" aria-hidden="true">✓</span>
        <div><h2>${completed}</h2><p>${result}</p><p>本次用时 <strong>${formatStudyTime(elapsed)}</strong></p></div></div>
      ${review}
      ${mastered}
      <div class="cw-practice-controls cw-practice-completion-controls">
        ${identity !== 'personal' && !exercise.recorded ? '<button class="button primary" type="button" data-practice="save-result">重试保存结果</button>' : ''}
        ${reviewing || exercise.mastered || !exercise.recorded ? '' : `<button class="button quiet" type="button" data-practice="restart">${selfTest ? '再测一次' : '再练一次'}</button>`}${nextAction}
      </div></section>`);
    return;
  }
  const repeating = redo?.id === item.id;
  const solved = item.mode !== sentenceMode && exercise.graded[item.id] === true && !repeating;
  const submitted = Boolean(selfTest && typeof exercise.graded[item.id] === 'boolean' && !repeating);
  const allowAnswerReveal = !selfTest;
  const afterAnswer = solved || submitted;
  const plays = playNewQuestion && !afterAnswer ? item.mode === sentenceMode ? 1 : 2 : 0;
  const nextLabel = exercise.index + 1 < total ? '下一题' : selfTest ? '完成自测' : '完成练习';
  if (mode === sentenceMode) {
    const answer = exercise.answers[item.id];
    const unit = canonicalWord(item.item)?.subcategoryId?.match(/-unit-(\d+)$/)?.[1];
    const controls = sentenceControls(item, answer, { previousDisabled: exercise.index === 0, nextLabel });
    const canChoose = route.mode === sentenceMode;
    const position = `<strong>第 <b>${exercise.index + 1}</b> / ${total} 题</strong>`;
    const answered = canChoose ? exercise.questions.filter(question => exercise.graded[question.id] === true).length : exercise.index + 1;
    showMarkup(`<div class="cw-sentence-shell">
      <header class="cw-sentence-header">
        <h1><img src="${url('brand-logo.svg')}" alt="">短句自然拼读</h1>
        ${sentenceSteps(item, answer)}
        ${back}
      </header>
      <div class="cw-progress">
        ${unit ? `<span class="cw-sentence-unit">Unit ${unit}</span>` : ''}
        ${canChoose ? `<button type="button" class="cw-sentence-picker-trigger" data-practice="choose-question" aria-haspopup="dialog"
          aria-controls="cw-sentence-picker" aria-label="选择题目，第 ${exercise.index + 1} / ${total} 题">${position}
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
        </button>` : position}
        <progress aria-label="${canChoose ? '本轮已答题数' : '练习进度'}" max="${total}" value="${answered}"></progress>
        ${bookmark(item)}
      </div>
      <section class="panel cw-practice-panel cw-sentence-panel" data-practice-layout="${mode}">
        ${sentenceContext(item)}
        <div class="cw-sentence-work">
          <form id="cw-practice-form">${questionView(item, answer, { practice: true })}</form>
          ${controls}
          <p class="cw-feedback" id="cw-practice-feedback" aria-live="polite">${esc(feedback)}</p>
        </div>
      </section>
      ${canChoose ? '<dialog class="cw-dialog cw-sentence-picker" id="cw-sentence-picker" aria-labelledby="cw-sentence-picker-title"></dialog>' : ''}
    </div>`, plays);
    focusAnswer();
    return;
  }
  const controls = afterAnswer
    ? `<div class="cw-practice-controls cw-practice-result-controls">
      <button class="button quiet" type="button" data-practice="redo">返回</button>
      <button class="button primary" type="button" data-practice="next" data-study-key="next" aria-keyshortcuts="ArrowRight Space Enter">继续</button>
    </div>`
    : `<div class="cw-practice-controls${allowAnswerReveal ? '' : ' cw-practice-controls-no-reveal'}">
      <button class="button quiet" type="button" data-practice="previous" data-study-key="previous" aria-keyshortcuts="ArrowLeft"${exercise.index ? '' : ' disabled'}>上一题</button>
      <button class="button quiet" type="button" data-practice="next" data-study-key="next" aria-keyshortcuts="ArrowRight">${nextLabel}</button>
      ${allowAnswerReveal ? '<button class="button quiet" type="button" data-practice="reveal" data-study-key="reveal" aria-keyshortcuts="ArrowDown">查看答案</button>' : ''}
      <button class="button primary" type="submit" form="cw-practice-form" data-study-key="check" aria-keyshortcuts="Space">提交答案</button>
    </div>`;
  showMarkup(title + `<section class="panel cw-practice-panel" data-practice-layout="${mode}">
    <div class="cw-progress"><strong>第 ${exercise.index + 1} / ${total} 题</strong>
    <progress aria-label="小测进度" max="${total}" value="${exercise.index + 1}"></progress>${bookmark(item)}</div>
    ${selfTest || route.favorites || reviewing ? `<p class="cw-practice-kind">${modes[mode]}</p>` : ''}
    <form id="cw-practice-form"${submitted ? ` class="cw-submitted-form" style="--submitted-height:${submittedHeight}px"` : ''}>${submitted
      ? '<p class="cw-submission-ack" data-practice-solved="true" role="status">答案已提交。</p>'
      : solved ? allowAnswerReveal ? correctAnswerView(item)
        : '<p class="cw-correct-locked" data-practice-solved="true" role="status">✓ 回答正确，已记录。</p>'
      : questionView(item, repeating ? redo.answer : exercise.answers[item.id], { practice: true, selfTest })}</form>
    ${controls}<p class="cw-feedback" id="cw-practice-feedback" aria-live="polite">${esc(feedback || (selfTest ? '完成自测后可以查看答案。' : ''))}</p></section>`, plays, playCorrect);
  if (!selfTest && (repeating ? redo.wrong : exercise.graded[item.id] === false)) markWrongAnswer(content);
  focusAnswer();
}

function openRoute() {
  pauseClock();
  try {
    route = readRoute();
    if (!route.mode && !route.review && !route.favorites && !route.selfTest && !route.drillId) {
      location.replace(home);
      return;
    }
    const params = new URLSearchParams(location.search);
    const run = route.runId || newRunId();
    if (params.get('run') !== run || (route.selfTest && route.packId && params.get('pack') !== route.packId)) {
      params.set('run', run);
      if (route.selfTest && route.packId) params.set('pack', route.packId);
      history.replaceState(null, '', url(base + '?' + params));
      route = readRoute();
    }
    const previous = savedExercise();
    if (!route.allowed && route.selfTest && route.pack && previous?.finished) exercise = previous;
    else if (!route.allowed) exercise = null;
    else exercise = previous || newExercise();
    redo = previous?.redo && previous.redo.id === exercise?.questions[exercise.index]?.id ? previous.redo : null;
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
  save();
  history.pushState(null, '', next);
  openRoute();
  window.scrollTo(0, 0);
}

async function moveQuestion(step) {
  if (!exercise || exercise.finished) return;
  pauseClock();
  const activeExercise = exercise;
  const activeRoute = route;
  const next = exercise.index + step;
  if (next < 0) { startClock(); return; }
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
  const run = `${activeRoute.selfTest ? 'test' : 'practice'}_${activeRoute.runId}`;
  try {
    const result = await recordPractice(identity, activeRoute.mode, attempt.questions, attempt.graded, {
      answers: attempt.answers, selfTest: activeRoute.selfTest ? activeRoute.packId : '',
      review: activeRoute.review, run, elapsed: attempt.elapsed, answerViews: attempt.answerViews,
    });
    attempt.mastered = result?.mastered || false;
    attempt.recorded = true;
    if (exercise === attempt) save();
    if (exercise === attempt) showMessage('', false, notice);
  } catch (error) {
    if (exercise === attempt) showMessage(error.message || '本次练习已完成，暂未保存结果。', true, notice);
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
    if (changed) showMessage(automatic ? '已自动加入我的收藏。' : saved ? '已加入我的收藏。' : '已取消收藏。', false, notice);
  } catch (error) {
    showMessage(error.message, true, notice);
  }
}

function resumeBlockedRecording(event) {
  if (!event.isTrusted || !blockedRecording || !event.target.closest('#cw-practice-form, .cw-practice-keyboard')) return;
  const { audio, plays } = blockedRecording;
  blockedRecording = null;
  if (!event.target.closest('[data-replay], [data-sentence-block], [data-sentence-rate]')) playRecording(audio, plays);
}

function refreshRoute() {
  if ((globalThis.LaokSession.student()?.id || 'personal') !== identity) {
    location.replace(home);
    return;
  }
  try {
    const current = readRoute();
    if (!exercise || current.key !== route.key || (!current.allowed && !exercise.finished)) openRoute();
    else refreshFavoriteButtons();
  } catch {
    openRoute();
  }
}

function changeAnswer({ target, inputType }) {
  if (target.name !== 'answer' || !exercise || exercise.finished) return;
  const item = exercise.questions[exercise.index];
  if (item.mode === sentenceMode && target.hasAttribute('data-sentence-word-answer')) {
    const progress = sentenceProgress(item,exercise.answers[item.id]);
    progress.words[progress.index] = target.value;progress.read=false;
    saveSentence(item,progress);return;
  }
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
}

function saveSentence(question, progress, completed = false) {
  exercise.answers[question.id] = JSON.stringify(progress);
  if (completed) exercise.graded[question.id] = true;
  else delete exercise.graded[question.id];
  feedback='';
  const message=$('#cw-practice-feedback');if(message)message.textContent='';
  save();
}

function stopSentenceBlock() {
  if (!sentenceBlockPlayback) return;
  const {audio, button} = sentenceBlockPlayback;
  sentenceBlockPlayback = null;
  stopRecording(audio);
  button.removeAttribute('data-playing');
}

function playSentenceBlock(button, question) {
  const part = sentenceLesson(question).grammar.find(row => String(row.start) === button.dataset.sentenceBlock);
  const source = part && sentenceBlockRecording(part.text, globalThis.LaokVoice.selected());
  const audio = content.querySelector('[data-sentence-block-audio]');
  if (!source || !audio) return;
  stopSentenceBlock();
  stopRecording(reusableAudio);
  blockedRecording = null;
  manualSentencePlayback = true;

  const status = content.querySelector('[data-sentence-block-status]');
  status.textContent = '';
  const playback = {audio, button};
  sentenceBlockPlayback = playback;
  button.dataset.playing = 'true';
  const src = url(source);
  if (audio.src !== src) audio.src = src;
  playRecording(audio, 1, {
    onFinish: stopSentenceBlock,
    onError: () => {
      if (sentenceBlockPlayback !== playback) return;
      stopSentenceBlock();
      status.textContent = '词块录音暂未加载，请点词块重试。';
    },
  });
}

function sentenceControl(button, question) {
  const progress = sentenceProgress(question,exercise.answers[question.id]);
  if (button.hasAttribute('data-sentence-stage')) {
    const stage=Number(button.dataset.sentenceStage);
    if (button.disabled || stage>progress.unlocked) return true;
    progress.stage=stage;if(stage===0)progress.index=0;
    saveSentence(question,progress,progress.read);render(true);return true;
  }
  if (button.hasAttribute('data-sentence-block')) {
    if (progress.stage === 2 && !button.disabled) playSentenceBlock(button, question);
    return true;
  }
  if (button.hasAttribute('data-sentence-rate')) {
    if (progress.stage!==2) return true;
    stopSentenceBlock();
    blockedRecording = null;
    manualSentencePlayback = true;
    const status = content.querySelector('[data-sentence-block-status]');
    if (status) status.textContent = '';
    progress.rate=Number(button.dataset.sentenceRate)===.8?.8:1;
    saveSentence(question,progress,progress.read);
    const audio=content.querySelector('.cw-audio audio');
    if(audio){audio.playbackRate=progress.rate;playRecording(audio,1);}
    content.querySelectorAll('[data-sentence-rate][aria-pressed]').forEach(control=>control.setAttribute('aria-pressed',String(Number(control.dataset.sentenceRate)===progress.rate)));
    return true;
  }
  if (button.hasAttribute('data-sentence-tile') || button.hasAttribute('data-sentence-undo')) {
    if(progress.stage!==1 || button.disabled)return true;
    if(button.hasAttribute('data-sentence-undo'))progress.assembly.pop();
    else {
      const id=Number(button.dataset.sentenceTile);
      if(!Number.isInteger(id)||id<0||id>=sentenceChunks(question).length||progress.assembly.includes(id)||progress.assembly.length>=sentenceChunks(question).length)return true;
      progress.assembly.push(id);
    }
    progress.read=false;progress.heard=false;saveSentence(question,progress);
    const chunks=sentenceChunks(question);
    content.querySelectorAll('[data-sentence-slot]').forEach((slot, index) => {
      const chunk = chunks[progress.assembly[index]];
      slot.querySelector('strong').textContent = chunk?.text || '';
      slot.querySelector('small').textContent = chunk?.chinese || '';
      slot.classList.toggle('is-filled', Boolean(chunk));
      slot.classList.toggle('is-current', index === progress.assembly.length);
    });
    content.querySelectorAll('[data-sentence-tile]').forEach(tile=>{const used=progress.assembly.includes(Number(tile.dataset.sentenceTile));tile.disabled=used||progress.assembly.length>=chunks.length;tile.classList.toggle('is-used',used);});
    content.querySelector('[data-sentence-undo]').disabled=progress.assembly.length===0;
    return true;
  }
  return false;
}

function submitSentence(question) {
  const progress=sentenceProgress(question,exercise.answers[question.id]);
  let error='';
  if(progress.stage===0){
    const word=sentenceWordSpec(question,progress.index);
    if(selectedGroups(progress.words[progress.index]).length!==word.groups.length)error='请先选完当前单词的字母组合。';
    else if(!sentenceWordCorrect(question,progress.index,progress.words[progress.index]))error='这个词的拼写还不对，请再听一次。';
    else {if(progress.index+1<progress.words.length)progress.index++;else progress.stage=1;saveSentence(question,progress);render(true);return;}
  }else if(progress.stage===1){
    if(progress.assembly.length!==sentenceChunks(question).length)error='请先把所有词块放入句子。';
    else if(!sentenceOrderCorrect(question,progress.assembly))error='词序还不对，请调整后再提交。';
    else {progress.stage=2;progress.heard=false;progress.read=false;progress.rate=1;saveSentence(question,progress);render(true);return;}
  }else{
    if(!progress.heard)error='请先完整听一遍整句，再跟读。';
    else {progress.read=true;saveSentence(question,progress,true);redo=null;moveQuestion(1);return;}
  }
  feedback=error;$('#cw-practice-feedback').textContent=error;
  if(error&&!error.startsWith('请先')&&identity!=='personal')update(data=>addPracticeMistake(data,identity,question,JSON.stringify(progress))).catch(problem=>showMessage(problem.message,true,notice));
}

function sentenceHeard(event) {
  const question=exercise?.questions[exercise.index],audio=event.target;
  if(!question||question.mode!==sentenceMode||audio!==reusableAudio||audio.dataset.sentenceQuestion!==question.id||audio.dataset.sentenceStage!=='2')return;
  const progress=sentenceProgress(question,exercise.answers[question.id]);
  if(progress.stage!==2||!Number.isFinite(audio.duration)||audio.error||!audio.played.length)return;
  let end=0;
  for(let i=0;i<audio.played.length;i++){
    if(audio.played.start(i)>end+.2)return;
    end=audio.played.end(i);
  }
  const covered=end>=audio.duration-.15;
  if(!covered)return;
  progress.heard=true;saveSentence(question,progress,progress.read);
  const next=content.querySelector('[data-sentence-read]');if(next)next.disabled=false;
  const status=content.querySelector('[data-sentence-read-status]');if(status)status.textContent=progress.read?'本句三个步骤已完成':'现在请自己读一遍，再点下方按钮';
}

function submitAnswer(event) {
  if (event.target.id !== 'cw-practice-form') return;
  event.preventDefault();
  if (!exercise || exercise.finished) return;
  const item = exercise.questions[exercise.index];
  if (item.mode === sentenceMode) {submitSentence(item);return;}
  const repeating = redo?.id === item.id;
  if (exercise.graded[item.id] === true && !repeating) return;
  if (route.selfTest && typeof exercise.graded[item.id] === 'boolean' && !repeating) return;
  const answer = repeating ? redo.answer : exercise.answers[item.id];
  if (!isAnswered(answer)) feedback = '请先作答。';
  else if (item.mode === 'phonics' && selectedGroups(answer).length !== item.phonics.groups.length) feedback = '请先选完所有字母组合。';
  else {
    const correct = isCorrect(item, answer);
    if (repeating && route.selfTest) {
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
    if (route.selfTest) {
      feedback = '';
      submittedHeight = Math.ceil(event.target.getBoundingClientRect().height);
      render();
      return;
    }
    if (!correct && identity !== 'personal') {
      if (route.review) saveFavorite(item, true, true);
      else update(data => addPracticeMistake(data, identity, item, answer)).catch(error => {
        showMessage(error.message || '这道错题暂未保存。', true, notice);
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
    feedback = '再想一想，或点击「查看答案」。';
  }
  $('#cw-practice-feedback').textContent = feedback;
}

async function usePracticeControl(event) {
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
  if (exercise.finished || !exercise.questions.length) return;
  if (button.dataset.practice === 'choose-question') {
    const dialog = content.querySelector('#cw-sentence-picker');
    if (!dialog || dialog.open) return;
    dialog.innerHTML = sentenceQuestionPicker(exercise);
    dialog.showModal();
    return;
  }
  if (button.hasAttribute('data-sentence-question')) {
    const dialog = button.closest('#cw-sentence-picker');
    const index = Number(button.dataset.sentenceQuestion);
    if (!dialog?.open || !Number.isInteger(index) || index < 0 || index >= exercise.questions.length) return;
    dialog.close();
    if (index !== exercise.index) {
      await moveQuestion(index - exercise.index);
      content.querySelector('[data-practice="choose-question"]')?.focus({ preventScroll: true });
    }
    return;
  }
  const current = exercise.questions[exercise.index];
  if (current.mode === sentenceMode && sentenceControl(button,current)) return;
  if (phonicsClick(button, content) || questionClick(button, content)) return;
  const item = exercise.questions[exercise.index];
  if (button.dataset.practice === 'reveal' && !route.selfTest) {
    const answerViews = exercise.answerViews ||= {};
    answerViews[item.mode] = (answerViews[item.mode] || 0) + 1;
    if (item.mode === sentenceMode) {
      const progress=sentenceProgress(item,exercise.answers[item.id]);
      feedback='参考答案：'+(progress.stage===0?sentenceWordSpec(item,progress.index).groups.join(' ｜ '):item.expected);
    } else feedback = `参考答案：${item.mode === 'phonics' ? item.phonics.groups.join(' ｜ ') : item.mode === 'en-zh' ? item.expected : expandedEnglish(item.expected)}`;
    $('#cw-practice-feedback').textContent = feedback;
    save();
  }
  if (button.dataset.practice === 'previous') moveQuestion(-1);
  if (button.dataset.practice === 'next') moveQuestion(1);
  if (button.dataset.practice === 'redo' && (exercise.graded[item.id] === true
    || (route.selfTest && typeof exercise.graded[item.id] === 'boolean'))) {
    redo = { id: item.id, answer: exercise.answers[item.id] ?? '', wrong: false };
    feedback = '';
    save();
    render(true);
  }
}

export function mountPractice(workspace) {
  if (content) return;
  content = workspace.querySelector('.cw-practice-content');
  notice = workspace.querySelector('.global-feedback');
  identity = globalThis.LaokSession.student()?.id || 'personal';
  focusAnswer = bindAnswerFocus(content, { deleteAcrossWords: true });
  updateKeyboard = bindPracticeKeyboard(content);
  workspace.hidden = false;
  workspace.addEventListener('click', resumeBlockedRecording, true);
  registerMediaFallback(content);
  bindStudyShortcuts(content);
  content.addEventListener('input', changeAnswer);
  content.addEventListener('submit', submitAnswer);
  content.addEventListener('ended', sentenceHeard, true);
  content.addEventListener('click', usePracticeControl);
  window.addEventListener('popstate', () => {
    if (location.pathname === new URL(url(base)).pathname) openRoute();
    else location.reload();
  });
  window.addEventListener('pagehide', () => {
    save();
    pauseClock();
    stopSentenceBlock();
    stopRecording(reusableAudio);
  });
  window.addEventListener('blur', () => { save(); pauseClock(); });
  window.addEventListener('focus', startClock);
  window.addEventListener('pageshow', startClock);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else startClock(); });
  watch(refreshRoute);
  window.addEventListener('laok-session-ended', refreshRoute);
  openRoute();
}

if (document.body.dataset.view === 'practice') mountPractice($('#workspace'));
