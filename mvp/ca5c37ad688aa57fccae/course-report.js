import { $, badge, empty, esc, heading, metric, panel, showMessage, table, url } from './shell.js';
import { formatScore, percent } from './paper.js';
import { examTypes, modes, typeOf } from './questions.js';
import { releaseResults, saveExamComment, settleExpired, taskStatus, teacherData } from './course-repository.js';
import { displayName, elapsed, latestSubmissions, stateTone, taskLink, when } from './course-ui.js';
import { watch } from './store.js';

function submissionState(task, attempt, started) {
  if (!attempt) return started ? '未交卷' : '未参加';
  if (task.kind !== 'exam') return '已完成';
  return attempt.result.score >= task.rules.minimum ? '合格' : '未合格';
}

function chart(label, value, note, max = 100) {
  return `<div class="cw-chart-row"><span>${esc(label)}</span>
    <progress value="${value}" max="${Math.max(1, max)}" aria-label="${esc(label)}"></progress><span>${esc(note)}</span></div>`;
}

function analysis(task, submissions, typeLabels) {
  const results = [...submissions.values()];
  const scores = { listen: [0, 0], spell: [0, 0], translate: [0, 0] };
  const words = new Map();
  for (const attempt of results) {
    const grades = new Map(attempt.result.items.map(item => [item.id, item]));
    for (const question of task.questions) {
      const result = grades.get(question.id);
      const type = typeOf(question.mode);
      scores[type][0] += result.earned;
      scores[type][1] += question.points;
      if (!words.has(question.wordId)) words.set(question.wordId, { question, wrong: new Set(), types: new Set() });
      if (!result.correct) {
        words.get(question.wordId).wrong.add(attempt.studentId);
        words.get(question.wordId).types.add(type);
      }
    }
  }
  const weak = [...words.values()].filter(row => row.wrong.size).sort((a, b) => b.wrong.size - a.wrong.size);
  const rated = results.map(row => 100 * row.result.score / task.rules.maximum);
  const intervals = [[90, 101, '90–100%'], [80, 90, '80–89%'], [70, 80, '70–79%'], [60, 70, '60–69%'], [0, 60, '低于 60%']];
  const distribution = intervals.map(([min, max, label]) => {
    const count = rated.filter(value => value >= min && value < max).length;
    return chart(label, count, `${count} 人（${percent(count, results.length)}%）`, results.length);
  }).join('');
  const sections = Object.entries(typeLabels).filter(([id]) => scores[id][1]).map(([id, label]) => {
    const rate = percent(...scores[id]);
    return chart(label, rate, `${rate}%`);
  }).join('');
  return {
    weak,
    distribution: results.length ? distribution : empty('暂无交卷数据。'),
    sections: results.length ? sections : empty('暂无题型得分。'),
  };
}

function csvDownload(task, rows) {
  const cell = value => {
    let text = String(value ?? '');
    if (/^[\s]*[=+\-@]/.test(text) || /^[\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  const csv = [['学生', '得分', '正确率', '耗时', '状态'], ...rows].map(row => row.map(cell).join(',')).join('\r\n');
  const link = document.createElement('a');
  link.download = task.title.replace(/[\\/:*?"<>|]/g, '') + '-成绩.csv';
  link.href = URL.createObjectURL(new Blob(['\ufeff', csv], {type: 'text/csv;charset=utf-8'}));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function detail(task, attempts, name) {
  const dialog = document.createElement('dialog');
  dialog.className = 'cw-dialog';
  const fill = index => {
    const record = attempts[index];
    const result = new Map(record.result.items.map(item => [item.id, item]));
    const rows = record.order.map((id, position) => {
      const question = task.questions.find(row => row.id === id);
      const item = result.get(id);
      return [position + 1, modes[question.mode], esc(question.word), esc(item.answer || '未答'),
        esc(question.expected), formatScore(item.earned), item.correct ? badge('正确', 'green') : badge('错误', 'red')];
    });
    dialog.innerHTML = `<h2>${esc(name)} · 答题详情</h2>
      <label class="inline-field"><span id="cw-attempt-label">提交记录</span><select aria-labelledby="cw-attempt-label">
        ${attempts.map((item, i) => `<option value="${i}"${i === index ? ' selected' : ''}>${when(item.submittedAt)} ·
        ${formatScore(item.result.score)} 分</option>`).join('')}</select></label>
      <p>用时 ${elapsed(record.elapsed)}${record.automatic ? ' · 自动交卷' : ''}</p>
      ${table(['题号', '题型', '词汇', '学生答案', '参考答案', '得分', '判定'], rows)}
      ${task.kind === 'exam' ? `<form class="stacked-form cw-exam-comment" data-attempt-comment="${esc(record.id)}">
        <label>老师评语<textarea name="comment" maxlength="300" rows="2">${esc(record.teacherComment || '')}</textarea></label>
        <button class="button quiet" type="submit">保存评语</button><p role="status" class="feedback"></p></form>` : ''}
      <form method="dialog"><button class="button primary">关闭</button></form>`;
  };
  fill(attempts.length - 1);
  dialog.addEventListener('change', ({ target }) => {
    if (target.matches('select')) fill(Number(target.value));
  });
  dialog.addEventListener('submit', async event => {
    const form = event.target;
    const id = form.dataset.attemptComment;
    if (!id) return;
    event.preventDefault();
    const button = form.querySelector('button');
    const feedback = form.querySelector('[role="status"]');
    button.disabled = true;
    try {
      const comment = await saveExamComment(task.id, id, form.elements.comment.value);
      attempts.find(row => row.id === id).teacherComment = comment;
      showMessage('评语已保存。', false, feedback);
    } catch (error) {
      showMessage(error.message, true, feedback);
    } finally {
      button.disabled = false;
    }
  });
  dialog.addEventListener('close', () => dialog.remove(), {once: true});
  document.body.append(dialog);
  dialog.showModal();
}

export function showReport(taskId) {
  const content = $('#content');
  let task;
  let attempts;
  let recipients;
  let exportRows;
  let group = '';
  let viewStatus = '';
  function render() {
    const snapshot = teacherData();
    task = snapshot.tasks.find(item => item.id === taskId);
    const back = `<a class="button quiet" href="${url('teacher/assignments/')}">返回已发布任务</a>`;
    if (!task) {
      content.innerHTML = heading('已发布任务', '当前身份没有这项任务。', back);
      return;
    }
    const exam = task.kind === 'exam';
    const status = taskStatus(task);
    recipients = task.recipients.filter(person => !group || person.classIds?.includes(group));
    const ids = new Set(recipients.map(person => person.id));
    attempts = snapshot.attempts.filter(row => row.taskId === task.id && ids.has(row.studentId));
    const submitted = latestSubmissions(attempts, task.id);
    const started = new Set(attempts.map(row => row.studentId));
    const gradeRows = recipients.map(person => {
      const attempt = submitted.get(person.id);
      const state = submissionState(task, attempt, started.has(person.id));
      const name = displayName(snapshot.data, person);
      return { person, name, attempt, state };
    });
    exportRows = gradeRows.map(({name, attempt, state}) => [
      name, attempt ? formatScore(attempt.result.score) : '',
      attempt ? percent(attempt.result.correct, task.questions.length) + '%' : '',
      attempt ? elapsed(attempt.elapsed) : '', state,
    ]);
    const rows = gradeRows.filter(row => !viewStatus || row.state === viewStatus).map(({person, name, attempt, state}) => [
      esc(name), attempt ? formatScore(attempt.result.score) : '—',
      attempt ? percent(attempt.result.correct, task.questions.length) + '%' : '—',
      attempt ? elapsed(attempt.elapsed) : '—',
      badge(state, ({ '合格': 'green', '未合格': 'red', '未参加': 'amber', '已完成': 'green' })[state] || 'blue'),
      attempt ? `<button class="button quiet" type="button" data-attempt-for="${esc(person.id)}">查看详情</button>` : '—',
    ]);
    const groups = snapshot.data.classes.filter(row => task.classIds.includes(row.id));
    const statuses = exam ? ['合格', '未合格', '未交卷', '未参加'] : ['已完成', '未交卷', '未参加'];
    const controls = `<div class="filter-bar">
      ${exam ? `<label class="inline-field"><span id="cw-paper-label">试卷</span>
      <select id="cw-paper" aria-labelledby="cw-paper-label">${snapshot.tasks.filter(row => row.kind === 'exam').map(row =>
        `<option value="${row.id}" ${row.id === task.id ? 'selected' : ''}>${esc(row.title)}</option>`).join('')}</select></label>` : ''}
      ${groups.length > 1 ? `<label class="inline-field"><span id="cw-group-label">班级</span>
      <select id="cw-report-group" aria-labelledby="cw-group-label"><option value="">全部班级</option>${groups.map(row =>
        `<option value="${row.id}" ${row.id === group ? 'selected' : ''}>${esc(row.name)}</option>`).join('')}</select></label>` : badge(task.audience)}
      ${badge(status, stateTone(status))}
      <label class="inline-field"><span id="cw-status-label">学生状态</span><select id="cw-report-status" aria-labelledby="cw-status-label">
      <option value="">全部</option>${statuses.map(value => `<option ${value === viewStatus ? 'selected' : ''}>${value}</option>`).join('')}</select></label>
      ${exam && !task.rules.immediate && !task.releasedAt && submitted.size
        ? '<button class="button primary" type="button" data-release-results>公布成绩</button>' : ''}</div>`;
    const people = panel(exam ? '学生成绩列表' : '学生提交详情',
      table(['学生', '得分', '正确率', '耗时', '状态', '操作'], rows, '没有符合条件的学生。'),
      `<span class="muted">已提交 ${submitted.size} / ${recipients.length}</span>`);
    let body = people;
    if (exam) {
      const values = [...submitted.values()].map(row => row.result.score);
      const typeLabels = examTypes(task.questions);
      const detail = analysis(task, submitted, typeLabels);
      const passed = values.filter(value => value >= task.rules.minimum).length;
      const totals = `<div class="metrics">${metric('参考人数', started.size, '◎')}
        ${metric('平均分', values.length ? formatScore(values.reduce((sum, value) => sum + value, 0) / values.length) : '—', '☆')}
        ${metric('最高分', values.length ? formatScore(Math.max(...values)) : '—', '◇')}
        ${metric('合格率', values.length ? percent(passed, values.length) + '%' : '—', '↗')}
        ${metric('未参加', recipients.length - started.size, '▦')}</div>`;
      const weak = panel('薄弱词汇分析', table(['单词', '中文释义', '错误人数', '错误率', '错误题型'], detail.weak.map(row => [
        esc(row.question.word), esc(row.question.meaning), row.wrong.size,
        `${percent(row.wrong.size, submitted.size)}%`, [...row.types].map(type => badge(typeLabels[type])).join(' '),
      ]), submitted.size ? '当前没有错词。' : '暂无交卷数据。'));
      const advice = detail.weak.length
        ? `<p>优先复习错误人数最多的词汇：${detail.weak.slice(0, 3).map(row => esc(row.question.word)).join('、')}。</p>`
        : '<p class="muted">交卷后可根据错词复习。</p>';
      body = totals + `<div class="cw-analysis-grid">${people}
        ${panel('成绩分布', detail.distribution + '<h3>题型得分率</h3>' + detail.sections)}
        ${weak}${panel('教学建议', advice + (submitted.size ? '<button class="button primary" type="button" data-export-results>导出成绩报告</button>' : ''))}</div>`;
    }
    content.innerHTML = heading(exam ? '考试成绩与错词分析' : '作业详情', task.title, back) + controls + body;
  }
  render();
  const refresh = () => settleExpired().then(() => render()).catch(error => showMessage(error.message, true));
  void refresh();
  watch(render);
  setInterval(refresh, 15000);
  content.addEventListener('change', ({target}) => {
    if (target.id === 'cw-paper') location.assign(taskLink('teacher', target.value));
    if (target.id === 'cw-report-group') { group = target.value; render(); }
    if (target.id === 'cw-report-status') { viewStatus = target.value; render(); }
  });
  content.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button || !task) return;
    if (button.dataset.attemptFor) {
      const person = recipients.find(row => row.id === button.dataset.attemptFor);
      const own = attempts.filter(row => row.studentId === person.id && row.submittedAt);
      detail(task, own, person.name);
    }
    if (button.hasAttribute('data-export-results')) csvDownload(task, exportRows);
    if (button.hasAttribute('data-release-results')) {
      try {
        await releaseResults(task.id);
        render();
        showMessage('成绩已公布。');
      } catch (error) {
        showMessage(error.message, true);
      }
    }
  });
}
