import './practice-launch.js';
import { $, esc, heading, requireRole, url } from './shell.js';
import { read, watch } from './store.js';
import { studentPlans, studiedIds } from './library-data.js';
import { practiceProgress, studentPracticeItems } from './practice-data.js';
import { modes, practiceModes } from './questions.js';
import { learnerData, learnerTasks } from './student-courses.js';

const content = $('#content');

function render() {
  const studentId = globalThis.LaokSession.student()?.id;
  if (!studentId) return;
  const data = read();
  const plans = studentPlans(data, studentId);
  const tasks = learnerTasks(learnerData());
  content.innerHTML = `${heading('学习进度', '看看自己走过的每一步，继续向前！')}
    <section class="panel cw-student-progress-section"><div class="cw-student-progress-head"><span aria-hidden="true">▤</span>
      <div><h2>老师教的</h2><p>教学包的已学记录</p></div></div>
      ${plans.map(plan => {
        const done = studiedIds(data, studentId, plan.id).filter(id => plan.items.some(item => item.id === id)).length;
        return `<div class="cw-student-progress-row"><div><strong>${esc(plan.packTitle)}</strong><small>已学 ${done} / ${plan.items.length} 条</small></div>
          <progress value="${done}" max="${plan.items.length || 1}" aria-label="${esc(plan.packTitle)} 学习进度"></progress>
          <a href="${url(`student/practice/?${new URLSearchParams({ pack: plan.id, flow: '1' })}`)}">继续练习 →</a></div>`;
      }).join('') || '<p class="cw-progress-empty">老师还没有安排教学包。</p>'}</section>
    <section class="panel cw-student-progress-section"><div class="cw-student-progress-head"><span aria-hidden="true">✎</span>
      <div><h2>自主练习</h2><p>七种模式分别记录，答对的内容只计一次。</p></div></div>
      <div class="cw-student-progress-modes">${practiceModes.map(mode => {
        const total = studentPracticeItems(data, studentId, mode).length;
        const record = practiceProgress(data, studentId, mode);
        const assigned = new Set(studentPracticeItems(data, studentId, mode).map(item => item.id));
        const done = record.completedIds.filter(id => assigned.has(id)).length;
        return `<article><strong>${modes[mode]}</strong><small>当前 ${done} / ${total} 题已答对 · 累计答对 ${record.completedIds.length} 题 · 完成 ${record.attempts} 次</small>
          <progress value="${done}" max="${total || 1}" aria-label="${modes[mode]} 掌握进度"></progress>
          ${total ? `<a href="${url(`student/practice/?mode=${mode}`)}">继续练习 →</a>` : '<span>等待老师分配</span>'}</article>`;
      }).join('')}</div></section>
    <section class="panel cw-student-progress-section"><div class="cw-student-progress-head"><span aria-hidden="true">✓</span>
      <div><h2>作业与考试</h2><p>老师布置的任务单独统计。</p></div></div>
      <div class="cw-student-task-counts"><div><strong>${tasks.homework.history.length}</strong><span>已完成 / 截止作业</span></div>
        <div><strong>${tasks.exam.history.length}</strong><span>已提交 / 截止考试</span></div>
        <div><strong>${tasks.homework.pending.length + tasks.exam.pending.length}</strong><span>待处理任务</span></div></div>
      <a class="button quiet" href="${url('student/tasks/')}">查看我的任务 →</a></section>`;
}

if (requireRole('student')) { render(); watch(render); }
