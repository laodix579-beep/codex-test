import { esc, url } from './shell.js';
import { accountLabel, changeOwnPassword } from './roster.js';
import { learnerData, learnerTasks, wordProgress } from './student-courses.js';
import { watch } from './store.js';
import { read } from './store.js';
import { studentPlans, studiedIds } from './library-data.js';
import { practiceProgress, studentPracticeItems } from './practice-data.js';
import { modes, practiceModes } from './questions.js';

const taskList = url('student/tasks/');
const panels = new Map();

function lessonSummary(data, studentId) {
  const plans = studentPlans(data, studentId);
  const first = plans[0];
  const done = first ? studiedIds(data, studentId, first.id).filter(id => first.items.some(item => item.id === id)).length : 0;
  return `<div class="home-card-heading"><h2>老师教的</h2><a class="text-button" href="${url('student/lessons/')}">查看全部 ›</a></div>
    ${first ? `<div class="student-home-lesson"><span class="student-home-lesson-icon" aria-hidden="true">▤</span><div>
      <strong>${esc(first.packTitle)}</strong><p>${first.items.length} 条教学内容 · 已学 ${done} 条</p>
      <progress value="${done}" max="${first.items.length || 1}" aria-label="教学包学习进度"></progress></div>
      <a class="button primary" href="${url(`student/practice/?${new URLSearchParams({ pack: first.id, flow: '1' })}`)}">开始练习 →</a></div>`
    : '<p class="student-home-empty">老师还没有安排教学包。收到教学内容后会显示在这里。</p>'}`;
}

function goalSummary(data, studentId) {
  const open = practiceModes.filter(mode => studentPracticeItems(data, studentId, mode).length).length;
  const completed = practiceModes.reduce((sum, mode) => sum + practiceProgress(data, studentId, mode).completedIds.length, 0);
  return `<div class="home-card-heading"><h2>我的学习脚步</h2><a class="text-button" href="${url('student/progress/')}">查看进度 ›</a></div>
    <div class="student-home-goals"><div><span>已开放模式</span><strong>${open} <small>/ 5</small></strong></div>
      <div><span>练习过的内容</span><strong>${completed} <small>题</small></strong></div></div>
    <p class="student-home-encourage">☀ 每天进步一点点，明天会更棒！</p>`;
}

function practiceSummary(data, studentId) {
  const descriptions = { cloze: '在句子里填词', 'zh-en': '看中文写英文', 'en-zh': '看英文选中文',
    listen: '听音选择', dictation: '听音拼写' };
  const icons = { cloze: '✎', 'zh-en': '中', 'en-zh': 'A', listen: '♫', dictation: '✍' };
  return `<div class="home-section-heading"><h2>轻松练一练</h2><a class="text-button" href="${url('student/practice/')}">进入学习中心 →</a></div>
    <p class="student-home-practice-intro">选择一种练习方式，从老师分配的内容开始。</p>
    <div class="student-home-practice-grid">${practiceModes.map(mode => {
      const count = studentPracticeItems(data, studentId, mode).length;
      return `<article class="student-home-practice-card"><span class="student-home-practice-icon" aria-hidden="true">${icons[mode]}</span>
        <strong>${modes[mode]}</strong><small>${descriptions[mode]}</small><span>${count} 题可练</span>
        ${count ? `<a href="${url(`student/practice/?mode=${mode}`)}">开始练习 →</a>`
          : '<em>等待老师分配</em>'}</article>`;
    }).join('')}</div>`;
}

const date = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' });
const linkTo = item => taskList + '?' + new URLSearchParams({ task: item.id });

function countLinks(lists) {
  return `<div class="student-study-counts">
    <a href="${taskList}"><span aria-hidden="true">▤</span>待完成作业<strong>${lists.homework.pending.length}</strong><span aria-hidden="true">›</span></a>
    <a href="${taskList}"><span aria-hidden="true">✓</span>待参与考试<strong>${lists.exam.pending.length}</strong><span aria-hidden="true">›</span></a>
  </div>`;
}

function homeSummary(lists) {
  const featured = [lists.homework.pending[0], lists.exam.pending[0]].filter(Boolean);
  const recent = featured.map(({ task, teacher, active, status }) => {
    const exam = task.kind === 'exam';
    const { done, total } = wordProgress(task, active);
    return `<div class="student-home-task ${exam ? 'is-exam' : ''}">
      <span class="student-task-icon" aria-hidden="true">${exam ? '考' : '作'}</span>
      <div><strong>${esc(task.title)}</strong><small>${esc(teacher)} · ${exam ? `${task.questions.length} 题` : `${total} 个单词`}
        · 截止 ${date.format(task.dueAt)}</small></div>
      ${exam ? `<span class="student-home-state">${esc(status)}</span>`
        : `<div class="student-home-progress"><small>进度 ${done} / ${total}</small>
          <progress value="${done}" max="${total || 1}" aria-label="作业词汇进度"></progress></div>`}
      <a class="button ${exam ? '' : 'primary'}" href="${linkTo(task)}">${exam ? '查看考试' : '查看作业'}</a>
    </div>`;
  }).join('');
  return `<div class="home-card-heading"><h2>老师布置的任务</h2><a class="text-button" href="${taskList}">查看全部 ›</a></div>
    <div class="student-home-task-layout">${countLinks(lists)}
    <div class="student-home-task-list">${recent || '<p class="student-home-state">当前没有待办任务。</p>'}</div></div>`;
}

function profileView(snapshot, lists, avatar) {
  const { student, classes } = snapshot;
  const className = classes.map(group => group.name).join('、') || '未加入班级';
  const teacher = [...new Set(classes.map(group => group.teacher).filter(Boolean))].join('、');
  const status = accountLabel[student.status];
  const fields = [
    ['账号', student.account], ['姓名', student.name], ['年龄', student.age], ['性别', student.gender],
    ['在校年级', student.grade], ['所属班级', className], ['创建时间', student.createdOn],
    ['到期时间', student.expiresOn || '长期有效'],
  ];
  return `<section class="student-hero with-art"><h1>我的资料</h1><p>查看和管理你的个人信息</p></section>
    <section class="student-profile-banner">
      <img src="${esc(avatar)}" alt="" width="84" height="84"><div><h2>${esc(student.name)}</h2>
      <div><span>账号 ${esc(student.account)}</span><span class="student-account-status ${student.status}">${esc(status)}</span>
      <span>班级 ${esc(className)}</span></div></div>
    </section>
    <div class="student-detail-grid">
      <section class="student-profile-card"><h2>基本资料</h2><dl class="managed-learning-profile">
        ${fields.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value || '未填写')}</dd></div>`).join('')}
      </dl></section>
      <div class="student-stack"><section class="student-profile-card"><h2>班级与老师信息</h2>
        <p><strong>${esc(teacher || '暂无班级老师')}</strong></p><p>当前加入的班级 · ${esc(className)}</p>${countLinks(lists)}</section>
      <section class="student-profile-card"><h2>账号与学习</h2><div class="student-profile-actions">
        <button class="button" type="button" id="student-password-open">修改密码</button>
        <a class="button" href="${taskList}">查看我的任务</a>
        <a class="button" href="${url('student/progress/')}">查看学习进度</a></div>
        <p id="student-profile-feedback" role="status"></p>
      </section></div>
    </div>`;
}

function openPasswordDialog(node) {
  const trigger = node.querySelector('#student-password-open');
  const dialog = document.createElement('dialog');
  dialog.className = 'student-password-dialog';
  dialog.setAttribute('aria-labelledby', 'student-password-title');
  dialog.innerHTML = `<h2 id="student-password-title">修改密码</h2><form>
    <label>当前密码<input type="password" name="current" required maxlength="64" autocomplete="current-password"></label>
    <label>新密码<input type="password" name="replacement" required minlength="6" maxlength="64" autocomplete="new-password"></label>
    <label>确认新密码<input type="password" name="confirm" required maxlength="64" autocomplete="new-password"></label>
    <p role="status"></p><div class="student-actions"><button class="button" type="button">取消</button>
    <button class="button primary" type="submit">保存密码</button></div></form>`;
  const form = dialog.querySelector('form');
  const save = form.querySelector('[type="submit"]');
  form.querySelector('[type="button"]').addEventListener('click', () => dialog.close());
  form.addEventListener('submit', async event => {
    event.preventDefault();
    event.stopPropagation();
    const { current, replacement, confirm } = form.elements;
    const message = form.querySelector('[role="status"]');
    if (replacement.value !== confirm.value) { message.textContent = '两次输入的新密码不一致。'; return; }
    save.disabled = true;
    try {
      await changeOwnPassword(current.value, replacement.value);
      dialog.close();
      const feedback = node.querySelector('#student-profile-feedback');
      if (feedback) feedback.textContent = '密码已更新。';
    } catch (error) {
      message.textContent = error.message;
    } finally {
      save.disabled = false;
    }
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (trigger?.isConnected) trigger.focus();
  }, { once: true });
  node.append(dialog);
  dialog.showModal();
}

export function mountStudentPanel(node, { hero, avatar }) {
  const refresh = () => {
    if (!node.isConnected) return;
    try {
      if (['student-lesson-summary', 'student-goal-summary', 'student-practice-summary'].includes(node.id)) {
        const data = read();
        const studentId = globalThis.LaokSession.student()?.id || 'personal';
        node.innerHTML = node.id === 'student-lesson-summary' ? lessonSummary(data, studentId)
          : node.id === 'student-goal-summary' ? goalSummary(data, studentId) : practiceSummary(data, studentId);
        return;
      }
      const snapshot = learnerData();
      const lists = learnerTasks(snapshot);
      if (node.id === 'student-task-summary') {
        node.innerHTML = homeSummary(lists);
      } else {
        if (node.querySelector('dialog[open]')) return;
        node.style.setProperty('--student-hero', `url("${hero}")`);
        node.innerHTML = profileView(snapshot, lists, avatar);
        node.querySelector('#student-password-open').addEventListener('click', () => openPasswordDialog(node));
      }
    } catch {
      node.innerHTML = '<p class="student-panel-error">暂时无法读取学生账号或任务，请刷新后重试。</p>';
    }
  };
  panels.set(node.id, refresh);
  refresh();
}

watch(() => {
  for (const [id, refresh] of panels) {
    if (document.getElementById(id)) refresh();
    else panels.delete(id);
  }
});
