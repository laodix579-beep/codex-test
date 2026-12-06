import { $, badge, empty, esc, heading, panel, requireRole, showMessage, table, url } from './shell.js';
import { examTypes, isAnswered, modes, typeOf } from './questions.js';
import { formatScore, percent } from './paper.js';
import { learnerData, patchAttempt, settleExpired, startAttempt, submitAttempt, taskStatus } from './course-repository.js';
import { elapsed, labels, stateTone, taskLink, when } from './course-ui.js';
import { questionClick, questionView, registerMediaFallback, spellingSlots } from './question-view.js';
import { watch } from './store.js';

const content = $('#content');
const taskId = new URLSearchParams(location.search).get('task');
const taskList = url('student/tasks/');
let active;
let opened;
let completed;
let viewedStatus;
let queue = Promise.resolve();
let working = false;
let waitingForTime = false;

function availableTask() {
  const snapshot = learnerData();
  return { snapshot, task: snapshot.tasks.find(row => row.id === taskId) };
}

function listView(snapshot) {
  const rows = snapshot.tasks.map(item => {
    const attempts = snapshot.attempts.filter(row => row.taskId === item.id);
    const pending = attempts.find(row => !row.submittedAt);
    const status = pending ? (pending.endsAt > Date.now() ? '答题中' : '未交卷')
      : attempts.length ? '已提交' : taskStatus(item);
    return [badge(labels[item.kind]), esc(item.title), esc(item.audience), when(item.dueAt), badge(status, stateTone(status)),
      `<a class="button quiet" href="${taskLink('student', item.id)}">进入任务</a>`];
  });
  return heading('我的任务', '查看老师布置给你的词汇作业和模拟考试。')
    + panel('已收到的任务', table(['类型', '名称', '发布对象', '截止时间', '状态', '操作'], rows, '当前还没有发给你的任务。'));
}

function backLink(label = '返回我的任务') {
  return `<a class="button quiet" href="${taskList}">${label}</a>`;
}

function intro(item, attempts) {
  const status = taskStatus(item);
  const done = attempts.filter(row => row.submittedAt);
  const canStart = status === '进行中' && attempts.length < item.rules.attempts;
  return heading(item.title, labels[item.kind], backLink())
    + panel('任务说明', `<div class="cw-task-overview">
    ${badge(status, stateTone(status))}<p>${esc(item.audience)} · ${item.questions.length} 题</p>
    <p>${item.kind === 'exam' ? `开始 ${when(item.startAt)} · ` : ''}截止 ${when(item.dueAt)}</p>
    ${item.description ? `<p>${esc(item.description)}</p>` : ''}
    ${item.kind === 'exam' ? `<p>总分 ${formatScore(item.rules.maximum)} 分 · ${done.length} / ${item.rules.attempts} 次已用</p>`
      : `<p>学习目标 ${item.goal} 个词 · ${[...new Set(item.questions.map(row => modes[row.mode]))].join('、')}</p>`}
    <div class="cw-actions">
      ${canStart ? `<button class="button primary" type="button" data-study="begin">${item.kind === 'exam' ? '开始考试' : '开始作业'}</button>` : ''}
      ${done.length ? `<button class="button quiet" type="button" data-result="${done.at(-1).id}">查看提交结果</button>` : ''}
    </div></div>`);
}

function resultView(item, attempt) {
  const visible = item.rules.immediate || item.releasedAt;
  const details = item.rules.showAnswers;
  const score = formatScore(attempt.result.score);
  return heading('提交结果', item.title, backLink()) + panel('已提交', `<div class="cw-task-overview">
    <p>${when(attempt.submittedAt)} · ${elapsed(attempt.elapsed)}</p>
    ${visible ? `<p class="cw-result-score">${score} / ${formatScore(item.rules.maximum)} 分</p>
      <p>答对 ${attempt.result.correct} / ${item.questions.length} 题</p>` : '<p>成绩尚未公布。</p>'}
    ${attempt.automatic ? '<p>已到时自动交卷。</p>' : ''}
    ${details ? table(['题号', '题型', '我的答案', '参考答案'], attempt.order.map((id, index) => {
      const question = item.questions.find(row => row.id === id);
      const result = attempt.result.items.find(row => row.id === id);
      return [index + 1, modes[question.mode], esc(result.answer || '未答'), esc(question.expected)];
    })) : ''}
    </div>`);
}

function currentQuestion(item, attempt) {
  const question = item.questions.find(q => q.id === attempt.order[attempt.index]);
  const order = attempt.optionOrder[question.id];
  return order ? { ...question, options: order.map(label => question.options.find(option => option.label === label)) } : question;
}

function answeredCount(attempt) {
  return Object.values(attempt.answers).filter(isAnswered).length;
}

function rulesPanel(item) {
  const categories = item.kind === 'exam' ? examTypes(item.questions) : modes;
  return panel(item.kind === 'exam' ? '本次考试说明' : '本次作业说明', `<dl class="cw-exam-info">
    <div><dt>总分</dt><dd>${formatScore(item.rules.maximum)} 分</dd></div>
    <div><dt>时长</dt><dd>${item.rules.timed ? `${item.rules.minutes} 分钟` : '不限时长'}</dd></div>
    ${Object.entries(categories).map(([type, label]) => {
      const count = item.questions.filter(q => (item.kind === 'exam' ? typeOf(q.mode) : q.mode) === type).length;
      return count ? `<div><dt>${label}</dt><dd>${count} 题</dd></div>` : '';
    }).join('')}</dl><p class="muted">${esc(item.description || '提交后自动评分。')}</p>`);
}

function runner(item, attempt) {
  const question = currentQuestion(item, attempt);
  const total = attempt.order.length;
  const done = answeredCount(attempt);
  const ended = Date.now() >= attempt.endsAt;
  const isExam = item.kind === 'exam';
  const lock = ended ? '<p role="status">答题时间已到，答案已锁定。</p>' : '';
  const action = isExam ? '提交试卷' : '提交作业';
  const timeLabel = item.rules.timed ? `<span>倒计时 <strong id="cw-clock">${elapsed(attempt.endsAt - Date.now())}</strong></span>` : '';
  const typeList = isExam ? `<div class="cw-mode-strip"><span>试卷题型</span>${Object.entries(examTypes(item.questions))
    .filter(([type]) => item.questions.some(row => typeOf(row.mode) === type))
    .map(([type, label]) => badge(label, type === typeOf(question.mode) ? 'purple' : 'blue')).join('')}</div>` : '';
  return heading(isExam ? '模拟考试' : '词汇作业', isExam ? '请在规定时间内完成答题。' : '按照老师选定的内容完成作业。', backLink())
    + `<section class="panel cw-exam-summary"><span><strong>${isExam ? '试卷' : '作业'}名称</strong> ${esc(item.title)}</span>
      <span><strong>发布对象</strong> ${esc(item.audience)}</span>${timeLabel}
      <span>第 ${attempt.index + 1} / ${total} 题 · 已答 <strong id="cw-count">${done} / ${total}</strong></span>
      <progress id="cw-run-progress" value="${done}" max="${total}" aria-label="答题进度"></progress></section>
    ${lock}<div class="cw-exam-layout">
      ${panel(modes[question.mode], ended ? empty('此题作答已结束。')
        : questionView(question, attempt.answers[question.id], {exam: isExam}) + typeList)}
      ${rulesPanel(item)}</div>
    <section class="panel cw-run-controls">
      <div class="cw-question-nav"><strong>题号导航</strong><div id="cw-question-links">${indexLinks(attempt, ended)}</div></div>
      <div class="cw-actions">
        <button type="button" class="button quiet" data-index="${attempt.index - 1}"${attempt.index === 0 || ended ? ' disabled' : ''}>上一题</button>
        <button type="button" class="button quiet" data-study="mark" aria-pressed="${attempt.marked.includes(question.id)}"${ended ? ' disabled' : ''}>标记此题</button>
        <button type="button" class="button primary" data-index="${attempt.index + 1}"${attempt.index + 1 === total || ended ? ' disabled' : ''}>下一题</button>
      </div>
      <button type="button" class="button primary" data-study="confirm"${ended && !isExam ? ' disabled' : ''}>${action}</button>
    </section>`;
}

function indexLinks(attempt, ended = false) {
  return attempt.order.map((id, index) => {
    const answered = isAnswered(attempt.answers[id]);
    const marked = attempt.marked.includes(id);
    return `<button type="button" class="button ${answered ? 'is-answered' : ''}" data-index="${index}"
      aria-label="第 ${index + 1} 题${answered ? '，已答' : ''}${marked ? '，已标记' : ''}" ${attempt.index === index ? 'aria-current="step"' : ''}
      ${ended ? 'disabled' : ''}>${index + 1}${marked ? ' ·' : ''}</button>`;
  }).join('');
}

function render() {
  try {
    const { snapshot, task: item } = availableTask();
    opened = item;
    viewedStatus = item ? taskStatus(item) : null;
    document.body.classList.remove('cw-taking-exam');
    if (!taskId) {
      active = null;
      content.innerHTML = listView(snapshot);
    } else if (!item) {
      active = null;
      content.innerHTML = heading('我的任务', '当前身份没有这项任务。', backLink());
    } else {
      const attempts = snapshot.attempts.filter(row => row.taskId === taskId);
      active = attempts.find(row => !row.submittedAt);
      const outcome = attempts.find(row => row.id === completed && row.submittedAt);
      if (outcome && !active) content.innerHTML = resultView(item, outcome);
      else if (active) {
        document.body.classList.toggle('cw-taking-exam', item.kind === 'exam');
        content.innerHTML = runner(item, active);
      } else content.innerHTML = intro(item, attempts);
    }
  } catch (error) {
    content.innerHTML = empty('无法打开任务。');
    showMessage(error.message, true);
  }
}

function progress() {
  if (!active || !$('#cw-count')) return;
  const done = answeredCount(active);
  $('#cw-count').textContent = `${done} / ${active.order.length}`;
  $('#cw-run-progress').value = done;
  $('#cw-question-links').innerHTML = indexLinks(active, Date.now() >= active.endsAt);
}

function saveAnswer(question, value) {
  const attemptId = active.id;
  queue = queue.then(async () => {
    const result = await patchAttempt(taskId, attemptId, { answer: { id: question.id, value } });
    if (active?.id === attemptId) { active = result; progress(); }
  }).catch(error => showMessage(error.message, true));
}

function confirmSubmission() {
  const total = active.order.length;
  const remaining = total - answeredCount(active);
  if (opened.kind === 'homework' && remaining) {
    showMessage(`还有 ${remaining} 道题未答，请完成后提交。`, true);
    return;
  }
  const dialog = document.createElement('dialog');
  dialog.className = 'cw-dialog';
  dialog.innerHTML = `<h2>确认${opened.kind === 'exam' ? '交卷' : '提交作业'}</h2>
    <p>${remaining ? `还有 ${remaining} 道题未答，交卷后空题按未答计分。` : '提交后将保存本次答题结果。'}</p>
    <form method="dialog" class="cw-actions"><button class="button quiet" value="cancel">取消</button>
    <button class="button primary" value="submit">确认提交</button></form>`;
  dialog.addEventListener('close', async () => {
    try {
      if (dialog.returnValue !== 'submit' || !active) return;
      const result = await submitAttempt(taskId, active.id);
      completed = result.id;
      render();
    } catch (error) {
      showMessage(error.message, true);
    } finally {
      dialog.remove();
    }
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

async function refreshTimeout() {
  const current = active;
  if (!current || current.endsAt > Date.now() || waitingForTime) return;
  waitingForTime = true;
  await queue;
  try {
    if (await settleExpired()) completed = current.id;
    render();
  } catch (error) {
    showMessage(error.message, true);
  }
}

if (requireRole('student')) {
  registerMediaFallback(content);
  render();
  if (active?.endsAt <= Date.now()) void refreshTimeout();
  else if (!active) settleExpired().then(changed => { if (changed) render(); }).catch(error => showMessage(error.message, true));
  watch(() => {
    if (globalThis.LaokSession.role() !== 'student') return;
    if (!active) { render(); return; }
    const { snapshot, task } = availableTask();
    const attempt = snapshot.attempts.find(row => row.id === active.id);
    if (!task || !attempt || attempt.submittedAt) {
      completed = attempt?.submittedAt ? attempt.id : null;
      render();
    }
  });
  setInterval(() => {
    const clock = $('#cw-clock');
    if (clock && active) clock.textContent = elapsed(active.endsAt - Date.now());
    if (active?.endsAt <= Date.now() && !waitingForTime) void refreshTimeout();
    if (!active && opened && viewedStatus !== taskStatus(opened)) render();
  }, 1000);
  content.addEventListener('input', ({ target }) => {
    if (!active || target.name !== 'answer') return;
    const question = currentQuestion(opened, active);
    const slots = content.querySelector('.cw-slots');
    if (slots) slots.innerHTML = spellingSlots(question, target.value);
    saveAnswer(question, target.value);
  });
  content.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button || questionClick(button, content) || working) return;
    const { study, index, result } = button.dataset;
    if (!study && index === undefined && !result) return;
    working = true;
    try {
      await queue;
      if (study === 'begin') {
        waitingForTime = false;
        const attempt = await startAttempt(taskId);
        completed = attempt.submittedAt ? attempt.id : null;
        render();
      } else if (result) {
        completed = result;
        render();
      } else if (study === 'confirm' && active) {
        confirmSubmission();
      } else if (active) {
        await patchAttempt(taskId, active.id, index === undefined
          ? { mark: active.order[active.index] } : { index: Number(index) });
        render();
      }
    } catch (error) {
      showMessage(error.message, true);
    } finally {
      working = false;
    }
  });
}
