import { $, empty, heading, requireRole, showMessage, url } from './shell.js';
import { studentHero } from './catalog.js';
import { elapsed } from './course-ui.js';
import { patchAttempt, settleExpired, startAttempt, submitAttempt } from './course-repository.js';
import { formatScore } from './paper.js';
import { expandedEnglish, isAnswered, isCorrect } from './questions.js';
import { correctAnswerView, questionClick, registerMediaFallback, spellingSlots } from './question-view.js';
import { playCorrectRecording, stopRecording } from './question-audio.js';
import { bindAnswerFocus, bindStudyShortcuts, clearWrongAnswer, enteredAnswer, markWrongAnswer, practiceEffect } from './study-interactions.js';
import { answeredCount, currentQuestion, examDetails, examRunner, homeworkDetails, homeworkRunner,
  indexLinks, resultView, taskListView } from './student-task-views.js';
import { learnerData, taskAudience } from './student-courses.js';
import { watch } from './store.js';

const content = $('#content');
const taskList = url('student/tasks/');
const state = {
  task: null, active: null, acknowledged: false, working: false, timedOut: null,
  queue: Promise.resolve(), boundaryTimer: null, reviewed: new Set(),
};
const reviewKey = (attempt, question) => attempt.id + ':' + question.id;
let focusAnswer = () => {};

function readPage() {
  const params = new URLSearchParams(location.search);
  return { id: params.get('task'), taking: params.get('view') === 'work', result: params.get('result'),
    query: (params.get('q') || '').trim() };
}

function show(params, replace = false) {
  const search = new URLSearchParams(params).toString();
  history[replace ? 'replaceState' : 'pushState'](null, '', taskList + (search ? '?' + search : ''));
  state.acknowledged = false;
  showMessage('');
  render();
  window.scrollTo(0, 0);
}

function watchBoundary(snapshot) {
  const now = Date.now();
  const timestamps = snapshot.tasks.flatMap(task => [task.startAt, task.dueAt])
    .concat(snapshot.attempts.filter(row => !row.submittedAt).map(row => row.endsAt));
  const boundary = Math.min(...timestamps.filter(time => time > now));
  if (Number.isFinite(boundary)) {
    state.boundaryTimer = setTimeout(async () => {
      await settleExpired().catch(error => showMessage(error.message, true));
      if (!state.active) render();
    }, Math.min(boundary - now + 10, 2147483647));
  }
}

function render() {
  clearTimeout(state.boundaryTimer);
  stopRecording(content.querySelector('audio'));
  try {
    const page = readPage();
    const snapshot = learnerData();
    const item = snapshot.tasks.find(row => row.id === page.id);
    const attempts = snapshot.attempts.filter(row => row.taskId === page.id);
    state.task = item;
    state.active = page.taking ? attempts.find(row => !row.submittedAt) : null;
    if (!page.id) {
      content.innerHTML = taskListView(snapshot, page.query);
    } else if (!item) {
      content.innerHTML = heading('我的任务', '当前身份没有这项任务。',
        `<a class="button quiet" href="${taskList}">返回任务列表</a>`);
    } else {
      const audience = taskAudience(item, snapshot.classes);
      const outcome = attempts.find(row => row.id === page.result && row.submittedAt);
      if (outcome) content.innerHTML = resultView(item, outcome);
      else if (state.active) {
        const attempt = state.active;
        const question = currentQuestion(item, attempt);
        const solved = state.reviewed.has(reviewKey(attempt, question)) && isCorrect(question, attempt.answers[question.id]);
        content.innerHTML = item.kind === 'exam' ? examRunner(item, attempt)
          : homeworkRunner(item, attempt, audience.teacher, solved);
      }
      else if (page.taking && attempts.at(-1)?.submittedAt) {
        show({ task: item.id, result: attempts.at(-1).id }, true);
        return;
      } else if (item.kind === 'exam') {
        content.innerHTML = examDetails(item, attempts, { student: snapshot.student, ...audience }, state.acknowledged);
      } else content.innerHTML = homeworkDetails(item, attempts, audience);
    }
    const search = $('#student-task-query');
    if (search && document.activeElement !== search) search.value = page.query;
    if (state.active && item.kind === 'homework') focusAnswer();
    const title = content.querySelector('h1')?.textContent ?? '我的任务';
    document.title = `${title} · 老K学英语`;
    if (!state.active) watchBoundary(snapshot);
  } catch (error) {
    content.innerHTML = empty('无法打开任务。');
    showMessage(error.message, true);
  }
}

function progress() {
  const attempt = state.active;
  if (!attempt || !$('#cw-count')) return;
  const done = answeredCount(attempt);
  const total = attempt.order.length;
  $('#cw-count').textContent = `${done} / ${total}`;
  $('#cw-run-progress').value = done;
  const links = $('#cw-question-links');
  if (links) {
    links.innerHTML = indexLinks(attempt, Date.now() >= attempt.endsAt);
    $('[data-answered]').textContent = `已答 ${done}`;
    $('[data-unanswered]').textContent = `未答 ${total - done}`;
  } else {
    $('[data-homework-answered]').textContent = `${done} / ${total}`;
    $('[data-homework-remaining]').textContent = `${total - done} 题`;
  }
}

function saveAnswer(question, value) {
  const { id: attemptId, taskId } = state.active;
  state.queue = state.queue.then(async () => {
    const updated = await patchAttempt(taskId, attemptId, { answer: { id: question.id, value } });
    if (state.active?.id === attemptId) {
      // A different tab may have saved its position while this question was open.
      state.active = { ...updated, index: state.active.index };
      progress();
    }
  }).catch(error => showMessage(error.message, true));
}

function confirmSubmission(attempt, item) {
  const remaining = attempt.order.length - answeredCount(attempt);
  const exam = item.kind === 'exam';
  if (!exam && remaining) {
    showMessage(`还有 ${remaining} 道题未答，请完成后提交。`, true);
    return;
  }
  const dialog = document.createElement('dialog');
  dialog.className = 'cw-dialog';
  dialog.setAttribute('aria-labelledby', 'cw-submit-title');
  dialog.innerHTML = `<h2 id="cw-submit-title">确认${exam ? '交卷' : '提交作业'}</h2>
    <p>${remaining ? `还有 ${remaining} 道题未答，交卷后空题按未答计分。` : '提交后将保存本次答题结果。'}</p>
    <form method="dialog" class="cw-actions"><button class="button quiet" value="cancel">取消</button>
    <button class="button primary" value="submit">确认提交</button></form>`;
  dialog.addEventListener('close', async () => {
    try {
      if (dialog.returnValue !== 'submit' || state.active?.id !== attempt.id || state.working) return;
      state.working = true;
      await state.queue;
      const result = await submitAttempt(item.id, attempt.id);
      if (exam) show({ task: item.id, result: result.id });
      else {
        show({});
        showMessage(`作业已提交，${formatScore(result.result.score)} / ${formatScore(item.rules.maximum)} 分。`);
      }
    } catch (error) {
      showMessage(error.message, true);
    } finally {
      state.working = false;
      dialog.remove();
    }
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

async function refreshTimeout() {
  const active = state.active;
  if (!active || active.endsAt > Date.now() || state.timedOut === active.id) return;
  state.timedOut = active.id;
  await state.queue;
  try {
    await settleExpired();
    if (state.active?.id === active.id) render();
  } catch (error) {
    state.timedOut = null;
    showMessage(error.message, true);
  }
}

if (requireRole('student')) {
  content.style.setProperty('--student-hero', `url("${url(studentHero)}")`);
  registerMediaFallback(content);
  bindStudyShortcuts(content);
  focusAnswer = bindAnswerFocus(content);
  render();
  settleExpired().then(changed => { if (changed) render(); }).catch(error => showMessage(error.message, true));
  watch(() => {
    if (globalThis.LaokSession.role() !== 'student') return;
    if (state.active) {
      const snapshot = learnerData();
      const latest = snapshot.attempts.find(row => row.id === state.active.id);
      if (latest && !latest.submittedAt) return;
    }
    render();
  });
  window.addEventListener('popstate', () => {
    state.acknowledged = false;
    showMessage('');
    render();
  });
  window.addEventListener('pagehide', () => stopRecording(content.querySelector('audio')));
  setInterval(() => {
    const clock = $('#cw-clock');
    if (clock && state.active) clock.textContent = elapsed(state.active.endsAt - Date.now());
    void refreshTimeout();
  }, 1000);
  content.addEventListener('input', ({ target, inputType }) => {
    if (target.id === 'cw-exam-ack') {
      state.acknowledged = target.checked;
      const begin = $('[data-study="begin"]');
      if (begin) begin.disabled = !target.checked;
      return;
    }
    if (!state.active || target.name !== 'answer') return;
    const question = currentQuestion(state.task, state.active);
    if (state.task.kind === 'homework') {
      clearWrongAnswer(target);
      if (target.type === 'text') practiceEffect(inputType?.startsWith('delete') ? 'backspace' : 'key', content);
      showMessage('', false, $('#cw-answer-feedback'));
      saveAnswer(question, enteredAnswer(target, content));
    } else {
      const slots = content.querySelector('.cw-slots');
      if (slots) slots.innerHTML = spellingSlots(question, target.value);
      saveAnswer(question, target.value);
    }
  });
  content.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button || questionClick(button, content) || state.working) return;
    const { study, index } = button.dataset;
    if (!study && index === undefined) return;
    const item = state.task;
    state.working = true;
    try {
      await state.queue;
      showMessage('');
      if (study === 'begin') {
        const attempt = await startAttempt(item.id, state.acknowledged);
        if (attempt.submittedAt) show({ task: item.id, result: attempt.id });
        else show({ task: item.id, view: 'work' });
      } else if (state.active) {
        const attempt = state.active;
        if (study === 'confirm') confirmSubmission(attempt, item);
        else if (study === 'check' || study === 'reveal') {
          const question = currentQuestion(item, attempt);
          const answer = attempt.answers[question.id];
          const feedback = $('#cw-answer-feedback');
          if (study === 'reveal') showMessage(`参考答案 · ${question.mode === 'en-zh' ? question.expected : expandedEnglish(question.expected)}`, false, feedback);
          else if (!isAnswered(answer)) showMessage('请先填写答案。', false, feedback);
          else {
            const correct = isCorrect(question, answer);
            stopRecording(content.querySelector('audio'));
            practiceEffect(correct ? 'correct' : 'wrong', content);
            if (correct) {
              state.reviewed.add(reviewKey(attempt, question));
              $('#cw-homework-question').innerHTML = correctAnswerView(question);
              focusAnswer();
              $('[data-study="check"]').disabled = true;
              showMessage('', false, feedback);
              playCorrectRecording($('#cw-homework-question audio'));
            } else {
              markWrongAnswer(content);
              showMessage('再试一次。', true, feedback);
            }
          }
        } else {
          await patchAttempt(item.id, attempt.id, index === undefined
            ? { mark: attempt.order[attempt.index] } : { index: Number(index) });
          render();
        }
      }
    } catch (error) {
      showMessage(error.message, true);
      render();
    } finally {
      state.working = false;
    }
  });
}
