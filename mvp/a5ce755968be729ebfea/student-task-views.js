import { badge, empty, esc, panel, table, url } from './shell.js';
import { elapsed, taskLink, when } from './course-ui.js';
import { formatScore, percent } from './paper.js';
import { byId, isAnswered, modes } from './questions.js';
import { correctAnswerView, questionView, sceneImage } from './question-view.js';
import { learnerTasks, taskStatus, wordProgress } from './student-courses.js';

const taskList = url('student/tasks/');
const back = () => `<a class="button quiet" href="${taskList}">返回任务列表</a>`;
const modeNames = task => [...new Set(task.questions.map(question => modes[question.mode]))];
const lengthLabel = task => task.rules.timed ? `${task.rules.minutes} 分钟` : '不限时';
const score = value => `${formatScore(value)} 分`;
const stage = (title, text = '', extra = '', illustrated = true) => `<header class="student-hero ${illustrated ? 'with-art' : ''}">
  ${extra}<h1>${esc(title)}</h1>${text ? `<p>${esc(text)}</p>` : ''}</header>`;
const progressBar = (value, total, label, id = '') =>
  `<progress value="${value}" max="${total || 1}" aria-label="${label}"${id ? ` id="${id}"` : ''}></progress>`;
function facts(values) {
  return `<dl class="student-facts">${values.map(([label, value]) =>
    `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`;
}

const tone = status => ({ '已截止': 'amber', '待参加': 'amber', '已完成': 'green', '已提交': 'green' })[status] || 'purple';

function taskCard(entry) {
  const { task, teacher, className, status, active, submitted } = entry;
  const exam = task.kind === 'exam';
  const progress = wordProgress(task, active || submitted);
  return `<article class="student-task-card ${exam ? 'is-exam' : ''}">
    <span class="student-task-icon" aria-hidden="true">${exam ? '考' : '作'}</span>
    <div class="student-task-card-copy"><h3>${esc(task.title)}</h3>
      <p>${esc(teacher)} · ${esc(className)}</p>
      ${exam
        ? `<p>${task.questions.length} 题 · ${lengthLabel(task)} · 总分 ${score(task.rules.maximum)}</p>
           <p>开考 ${when(task.startAt)} · 截止 ${when(task.dueAt)}</p>`
        : `<p>${progress.total} 个单词 · ${task.questions.length} 题</p>
           <p>指定模式 · ${esc(modeNames(task).join('、'))}</p><p>截止 ${when(task.dueAt)}</p>
           <div class="student-progress">${progressBar(progress.done, progress.total, '单词完成进度')}
           <span>${progress.done} / ${progress.total}</span></div>`}
    </div><div class="student-card-action">${badge(status, tone(status))}
      <a class="button ${exam ? 'quiet' : 'primary'}" href="${taskLink('student', task.id)}">${exam ? '查看考试' : '查看作业'}</a>
    </div></article>`;
}

export function taskListView(snapshot, query) {
  const lists = learnerTasks(snapshot);
  const matches = ({ task }) => task.title.toLocaleLowerCase().includes(query.toLocaleLowerCase());
  function section(label, kind) {
    const pending = lists[kind].pending.filter(matches);
    const history = lists[kind].history.filter(matches);
    const title = `<header class="student-section-head"><h2>${label}</h2><span>共 ${pending.length} 项</span></header>`;
    const cards = pending.length ? pending.map(taskCard).join('') : empty(query ? '没有匹配的待办任务。' : '当前没有待办任务。');
    const archived = history.length ? `<details class="student-task-history"${query ? ' open' : ''}>
      <summary>已完成和已截止（${history.length}）</summary>${history.map(taskCard).join('')}</details>` : '';
    return `<section class="panel student-task-section">${title}${cards}${archived}</section>`;
  }
  const stat = (name, label, kind) => `<div class="student-task-stat ${kind}"><span aria-hidden="true">${name}</span>
    <h2>${label}</h2><strong data-pending="${kind}">${lists[kind].pending.length}</strong></div>`;
  return stage('我的任务', '集中查看老师布置的作业与模拟考试，选择任务后进入对应场景。', '', false)
    + `<div class="student-task-stats">${stat('作', '待完成作业', 'homework')}${stat('考', '待参与考试', 'exam')}</div>
       <div class="student-task-columns">${section('待完成作业', 'homework')}${section('待参与考试', 'exam')}</div>`;
}

function submissionLinks(item, attempts) {
  return attempts.filter(row => row.submittedAt).map((row, index) => {
    const target = taskLink('student', item.id) + '&' + new URLSearchParams({ result: row.id });
    return `<a class="button quiet" href="${target}">${attempts.length > 1 ? `查看第 ${index + 1} 次提交结果` : '查看提交结果'}</a>`;
  }).join('');
}

function beginButton(exam, active, disabled = false) {
  const label = active ? '继续' + (exam ? '考试' : '作业') : '开始' + (exam ? '考试' : '作业');
  return `<button class="button primary" type="button" data-study="begin"${disabled ? ' disabled' : ''}>${label}</button>`;
}

function wordPreview(task) {
  const words = [...new Map(task.questions.map(question => [question.wordId, question])).values()];
  const rows = words.map((question, index) => [index + 1, esc(question.word), esc(question.meaning)]);
  return panel(`本次作业单词预览（共 ${rows.length} 个）`, table(['序号', '单词', '中文释义'], rows.slice(0, 5))
    + (rows.length > 5 ? `<details class="student-preview-more"><summary>查看其余 ${rows.length - 5} 个单词</summary>
        ${table(['序号', '单词', '中文释义'], rows.slice(5))}</details>` : ''));
}

export function homeworkDetails(item, attempts, { teacher, className }) {
  const active = attempts.find(row => !row.submittedAt);
  const { done, total } = wordProgress(item, active || attempts.at(-1));
  const ended = taskStatus(item) === '已结束';
  const finished = attempts.some(row => row.submittedAt);
  const disabled = ended || !active && attempts.length >= item.rules.attempts;
  const notice = finished ? '作业已完成。' : ended ? '作业已截止。' : '';
  const time = item.rules.timed ? [['预计用时', lengthLabel(item)]] : [];
  return stage(item.title, '老师布置的作业详情', back())
    + `<section class="panel student-facts-strip">${facts([
      ['老师', teacher], ['班级', className], ['词汇量', `${total} 个单词`], ['截止', when(item.dueAt)], ...time,
    ])}</section>
    <div class="student-detail-grid">
      ${panel('任务概览', `<div class="student-task-overview">${sceneImage(byId.get(item.questions[0]?.wordId))}
        <div><h3>${esc(item.title)}</h3><div class="student-section-head"><span>学习进度</span><strong>${done} / ${total}</strong></div>
        ${progressBar(done, total, '作业学习进度')}<h3>指定练习模式</h3>
        <div class="student-mode-list">${modeNames(item).map(mode => badge(mode, 'amber')).join('')}</div></div></div>`)}
      <div class="student-stack">${panel('任务说明', `${item.description ? `<p>${esc(item.description)}</p>` : ''}
        <ul class="student-rules"><li>按指定模式完成所有题目后提交。</li><li>作答进度会自动保存，可以继续上次作答。</li>
        <li>提交后自动记录成绩。</li><li>超过截止时间后停止作答和提交。</li></ul>`)}${wordPreview(item)}</div>
    </div><footer class="panel student-actions">${notice ? `<p>${notice}</p>` : ''}${back()}
    ${submissionLinks(item, attempts)}${beginButton(false, active, disabled)}</footer>`;
}

function examRules(item) {
  return `<ul class="student-rules">
    <li>${item.rules.timed ? `开始作答后计时 ${item.rules.minutes} 分钟。` : '在截止时间前完成作答。'}</li>
    <li>作答进度自动保存。</li>
    <li>正式答题期间请独立作答。</li>
    <li>${item.rules.autoSubmit ? '时间结束后自动交卷。' : '时间结束后锁定答案，请提交试卷。'}</li>
    <li>${item.rules.immediate ? '提交后可查看成绩。' : '老师公布后可查看成绩。'}</li>
  </ul>`;
}

export function examDetails(item, attempts, { student, teacher, className }, acknowledged) {
  const active = attempts.find(row => !row.submittedAt);
  const status = taskStatus(item);
  const available = active ? (active.endsAt > Date.now() || !item.rules.autoSubmit)
    : status === '进行中' && attempts.length < item.rules.attempts;
  const reason = available ? '可以开始作答' : status === '未开始' ? '考试尚未开始。'
    : status === '已结束' ? '考试已截止。' : '可参加次数已用完。';
  return stage('模拟考试', '正式开始前，请先确认考试信息与规则', back())
    + `<div class="student-detail-grid">
      ${panel(item.title, facts([
        ['试卷名称', item.title], ['发布老师', teacher], ['所属班级', className], ['考试时长', lengthLabel(item)],
        ['题量', `${item.questions.length} 题`], ['总分', score(item.rules.maximum)],
        ['开考时间', when(item.startAt)], ['截止时间', when(item.dueAt)], ['可参加次数', `${item.rules.attempts} 次`],
        ['已用次数', `${attempts.filter(row => row.submittedAt).length} / ${item.rules.attempts} 次`],
      ]) + `<h3 class="student-subtitle">本次考试测试内容</h3>
      <div class="student-mode-list">${modeNames(item).map(label => badge(label)).join('')}</div>`
      + (item.description ? `<p class="student-subtitle">${esc(item.description)}</p>` : ''))}
      <div class="student-stack">${panel('考试规则', examRules(item))}
        ${panel('考生信息', facts([['当前考生', student.name], ['所属班级', className]]) + `<p role="status">${esc(reason)}</p>`)}</div>
      </div><footer class="panel student-actions student-exam-entry">
        <label><input id="cw-exam-ack" type="checkbox"${acknowledged ? ' checked' : ''}${available ? '' : ' disabled'}> 我已阅读考试规则</label>
        ${back()}${submissionLinks(item, attempts)}${beginButton(true, active, !available || !acknowledged)}</footer>`;
}

export function currentQuestion(item, attempt) {
  const question = item.questions.find(row => row.id === attempt.order[attempt.index]);
  const order = attempt.optionOrder[question.id];
  return order ? { ...question, options: order.map(label => question.options.find(option => option.label === label)) } : question;
}

export const answeredCount = attempt => Object.values(attempt.answers).filter(isAnswered).length;

export function indexLinks(attempt, ended = false) {
  return attempt.order.map((id, index) => {
    const answered = isAnswered(attempt.answers[id]);
    const marked = attempt.marked.includes(id);
    return `<button type="button" class="button ${answered ? 'is-answered' : ''}" data-index="${index}"
      aria-label="第 ${index + 1} 题${answered ? '，已答' : ''}${marked ? '，已标记' : ''}"
      ${attempt.index === index ? 'aria-current="step"' : ''} ${ended ? 'disabled' : ''}>${index + 1}${marked ? ' ·' : ''}</button>`;
  }).join('');
}

function navigationButton(index, disabled, label, primary = false, shortcut = '', space = false) {
  const attributes = shortcut ? ` data-study-key="${shortcut}" aria-keyshortcuts="${shortcut === 'previous' ? 'ArrowLeft' : 'ArrowRight'}${space ? ' Space' : ''}"` : '';
  return `<button type="button" class="button ${primary ? 'primary' : 'quiet'}" data-index="${index}"${attributes}${disabled ? ' disabled' : ''}>${label}</button>`;
}

export function homeworkRunner(item, attempt, teacher, solved) {
  const question = currentQuestion(item, attempt);
  const total = attempt.order.length;
  const done = answeredCount(attempt);
  const ended = Date.now() >= attempt.endsAt;
  const last = attempt.index + 1 === total;
  const active = ended ? ' disabled' : '';
  const view = ended ? empty('作业已截止，已保存作答进度。')
    : solved ? correctAnswerView(question) : questionView(question, attempt.answers[question.id], { homework: true });
  return stage(`作业练习 · ${modes[question.mode]}`, '老师作业', back())
    + `<section class="panel student-run-strip"><strong>${esc(item.title)}</strong><span>${esc(teacher)}</span>
      <span>第 ${attempt.index + 1} / ${total} 题</span>${progressBar(done, total, '答题进度', 'cw-run-progress')}
      <strong id="cw-count">${done} / ${total}</strong></section>
      <div class="student-run-grid student-homework-run">
        <section class="panel student-question-panel"><div id="cw-homework-question">${view}</div>
          <p id="cw-answer-feedback" class="feedback" role="status"></p></section>
        ${panel('作业信息', `<div class="student-run-info"><dl class="student-facts">
          <div><dt>已完成</dt><dd data-homework-answered>${done} / ${total}</dd></div>
          <div><dt>剩余</dt><dd data-homework-remaining>${total - done} 题</dd></div>
          <div><dt>指定模式</dt><dd>${esc(modeNames(item).join('、'))}</dd></div></dl>
          ${last ? `<button class="button primary" type="button" data-study="confirm"${active}>提交作业</button>` : ''}</div>`)}
      </div><footer class="panel student-actions student-homework-actions">
        ${navigationButton(attempt.index - 1, ended || attempt.index === 0, '上一题', false, 'previous')}
        <button class="button quiet" type="button" data-study="reveal" data-study-key="reveal" aria-keyshortcuts="ArrowDown"${active}>显示答案</button>
        <button class="button primary" type="button" data-study="check" data-study-key="check" aria-keyshortcuts="Space"${ended || solved ? ' disabled' : ''}>提交答案</button>
        ${navigationButton(attempt.index + 1, ended || last, '下一题', false, 'next', solved)}
      </footer>`;
}

export function examRunner(item, attempt) {
  const question = currentQuestion(item, attempt);
  const total = attempt.order.length;
  const done = answeredCount(attempt);
  const ended = Date.now() >= attempt.endsAt;
  return stage(item.title, '模拟考试 · 正式作答')
    + `<section class="panel student-run-strip">
      ${item.rules.timed ? `<span>倒计时 <strong id="cw-clock">${elapsed(attempt.endsAt - Date.now())}</strong></span>`
        : `<span>截止 ${when(attempt.endsAt)}</span>`}
      <span>已作答 <strong id="cw-count">${done} / ${total}</strong></span>
      <span>试卷总分 <strong>${score(item.rules.maximum)}</strong></span>
      ${progressBar(done, total, '答题进度', 'cw-run-progress')}
      </section><div class="student-run-grid">
      ${panel(modes[question.mode], `<p class="student-question-position">当前第 ${attempt.index + 1} 题</p>
        ${ended ? '<p role="status">答题时间已到，答案已锁定。</p>'
          : questionView(question, attempt.answers[question.id], { exam: true })}
        <div class="student-question-controls">
          ${navigationButton(attempt.index - 1, attempt.index === 0 || ended, '上一题')}
          <button type="button" class="button quiet" data-study="mark" aria-pressed="${attempt.marked.includes(question.id)}"${ended ? ' disabled' : ''}>标记此题</button>
          ${navigationButton(attempt.index + 1, attempt.index + 1 === total || ended, '下一题', true)}</div>`)}
      <div class="student-stack">${panel('答题卡', `<div class="student-card-legend">
        <span data-answered>已答 ${done}</span><span data-unanswered>未答 ${total - done}</span></div>
        <div id="cw-question-links">${indexLinks(attempt, ended)}</div>`)}
        ${panel('考试规则', examRules(item))}
        <button type="button" class="button primary student-submit-paper" data-study="confirm">提交试卷</button>
      </div></div>`;
}

const advice = {
  listen: '重听词汇录音，区分容易听混的词。',
  dictation: '听录音后写出单词，再对照检查字母顺序。',
  spell: '分音节记忆单词，再独立写出拼写。',
  'en-zh': '结合例句复习词义，并区分相近释义。',
  'zh-en': '从中文提示回忆英文，在短句中再练一遍。',
  cloze: '回看例句，练习在句子中使用正确词形。',
};

export function resultView(item, attempt) {
  const result = attempt.result;
  const visible = item.rules.immediate || item.releasedAt;
  const total = item.questions.length;
  const rowsById = new Map(result.items.map(row => [row.id, row]));
  const rows = attempt.order.map((id, index) => [item.questions.find(q => q.id === id), rowsById.get(id), index + 1]);
  const mistakes = rows.filter(([, row]) => !row.correct);
  const analysis = modeNames(item).map(label => {
    const questions = rows.filter(([question]) => modes[question.mode] === label);
    const rate = percent(questions.filter(([, row]) => row.correct).length, questions.length);
    return `<div class="student-ability-row"><span>${esc(label)}</span>${progressBar(rate, 100, label)}<strong>${rate}%</strong></div>`;
  }).join('');
  const hints = [...new Set(mistakes.map(([question]) => advice[question.mode]).filter(Boolean))];
  const review = item.rules.showAnswers ? panel(visible ? '错题回顾' : '作答与参考答案', table(
    ['题号', '题型', '题目', '我的答案', '参考答案', ...(visible ? ['学习建议'] : [])],
    (visible ? mistakes : rows).map(([question, row, number]) => [
      number, esc(modes[question.mode]),
      esc(question.mode === 'listen' || question.mode === 'dictation' ? '录音题' : question.context?.chinese || (question.mode === 'en-zh' ? question.word : question.meaning)),
      esc(row.answer || '未答'), esc(question.expected), ...(visible ? [esc(advice[question.mode])] : []),
    ]), '本次没有错题。')) : panel('错题回顾', empty('老师设置了提交后隐藏参考答案。'));
  const stats = [
    ['总分', `${formatScore(result.score)} / ${score(item.rules.maximum)}`], ['正确率', `${percent(result.correct, total)}%`],
    ['用时', elapsed(attempt.elapsed)], ['正确题数', result.correct], ['错误题数', total - result.correct],
  ];
  const metrics = stats.map(([label, value], index) => `<div class="student-result-metric tone-${index}">
    <span>${label}</span><strong${index === 0 ? ' class="cw-result-score"' : ''}>${esc(value)}</strong></div>`).join('');
  return stage(item.kind === 'exam' ? '考试结果' : '作业结果', item.title)
    + `<p class="student-submission" role="status">${attempt.automatic ? '已到时自动交卷。' : '已提交。'} ${when(attempt.submittedAt)}</p>
      ${visible ? `<div class="student-result-metrics">${metrics}</div>
      <div class="student-detail-grid">${panel('成绩分布与能力表现', analysis)}
      ${panel('老师评语 / 学习建议', `<p>${esc(attempt.teacherComment || '老师暂未填写评语。')}</p>
        ${hints.length ? `<ul class="student-rules">${hints.map(hint => `<li>${esc(hint)}</li>`).join('')}</ul>` : '<p>可在学习中心继续巩固所学词汇。</p>'}`)}</div>`
      : '<p class="panel">成绩尚未公布。</p>'}
      ${review}<footer class="student-actions">${back()}
        <a class="button primary" href="${url('student/practice/')}">继续自主练习</a></footer>`;
}
