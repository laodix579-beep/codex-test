import { $, badge, empty, esc, heading, metric, panel, requireRole, showMessage, table, url, view } from './shell.js';
import {
  checkedIn, checkInGoal, daily, dateKey, inviteCode, members, newId, read,
  statusLabels, statusTones, studentClasses, totals, update, watch, weekDates,
} from './store.js';
import { categories, scopes } from './catalog.js';

let classFilter = '';
let studentQuery = '';
let selectedStudent = new URLSearchParams(location.search).get('student');
let attendanceDate = dateKey();
let missedOnly = false;

const buttonLink = (path, label) => `<a class="button primary" href="${url(path)}">${label}</a>`;
const metrics = (...cards) => `<div class="metrics">${cards.join('')}</div>`;
const className = (data, id) => data.classes.find(group => group.id === id)?.name || '未分班';
const studentName = (data, id) => data.students.find(student => student.id === id)?.name || '学生';
const status = row => badge(statusLabels[row.status], statusTones[row.status]);

function groupOptions(data, all = false) {
  return (all ? '<option value="">全部班级</option>' : '') + data.classes.map(group =>
    `<option value="${esc(group.id)}"${all && classFilter === group.id ? ' selected' : ''}>${esc(group.name)}</option>`
  ).join('');
}

function classSelect(data) {
  return `<label class="inline-field"><span id="class-filter-label">班级</span>
    <select id="class-filter" aria-labelledby="class-filter-label">${groupOptions(data, true)}</select></label>`;
}

function person(student) {
  return `<span class="person"><span class="avatar" aria-hidden="true">${esc(student.name.slice(0, 1))}</span>${esc(student.name)}</span>`;
}

function detailLink(student) {
  return `<a href="${url('teacher/students/?student=' + encodeURIComponent(student.id))}">查看详情</a>`;
}

function assignmentRow(data, item) {
  const students = members(data, item.classId);
  const done = students.filter(student => item.completed.includes(student.id)).length;
  return [
    `<strong>${esc(item.title)}</strong>`, esc(className(data, item.classId)),
    esc(scopes.get(item.scope)?.name), esc(item.deadline),
    `<span class="completion"><progress max="${Math.max(1, students.length)}" value="${done}" aria-label="演示作业完成情况"></progress>${done} / ${students.length}</span>`,
  ];
}

function dashboard(data) {
  const students = members(data);
  const count = students.filter(student => checkedIn(daily(student, dateKey()))).length;
  const pending = data.applications.filter(row => row.status === 'pending').length;
  const recent = data.assignments[0];
  return heading('教师工作台', '查看班级动态和今天的教学任务。')
    + `<section class="welcome"><div><h2>李老师，欢迎回来</h2><p>${pending ? `有 ${pending} 条入班申请等待处理。` : '目前没有待处理的入班申请。'}</p></div>
      ${buttonLink('teacher/assignments/', '＋ 布置作业')}</section>`
    + metrics(
      metric('我的班级', data.classes.length, '▤'),
      metric('学生总数', students.length, '◎', 'blue'),
      metric('今日打卡', `${count} / ${students.length}`, '✓', 'green'),
      metric('待审核申请', pending, '…', 'amber'),
    )
    + `<div class="split dashboard-grid">
      ${panel('班级学习概况', table(['班级', '成员', '今日打卡', '待审核'], data.classes.map(group => {
        const groupStudents = members(data, group.id);
        return [
          `<strong>${esc(group.name)}</strong>`, groupStudents.length,
          `${groupStudents.filter(student => checkedIn(daily(student, dateKey()))).length} 人`,
          data.applications.filter(row => row.classId === group.id && row.status === 'pending').length,
        ];
      })), `<a href="${url('teacher/classes/')}">管理班级</a>`)}
      ${panel('最近教学重点', recent
        ? `<div class="focus-card">${badge(scopes.get(recent.scope)?.name || '词汇练习')}
          <h3>${esc(recent.title)}</h3><p>${esc(className(data, recent.classId))} · 学习 ${recent.goal} 个单词</p>
          <p>截止 ${esc(recent.deadline)}</p></div><a href="${url('teacher/assignments/')}">查看作业 →</a>`
        : empty('发布作业后会在这里显示。'))}
      </div>`
    + panel('学生学习概况', table(['学生', '今日时长', '练习词数', '打卡', ''], students.slice(0, 5).map(student => {
      const today = daily(student, dateKey());
      return [person(student), `${today.minutes} 分钟`, `${today.words} 个`,
        checkedIn(today) ? badge('已完成', 'green') : badge('未达标', 'amber'), detailLink(student)];
    })));
}

function classes(data) {
  const pending = data.applications.filter(row => row.status === 'pending');
  const groupRows = data.classes.map(group => [
    `<strong>${esc(group.name)}</strong>`,
    `<code>${esc(group.code)}</code>`,
    `${members(data, group.id).length} 人`,
    `<button type="button" class="button quiet" data-members="${esc(group.id)}">查看成员</button>`,
  ]);
  const requests = data.applications.slice().reverse().map(row => `<li class="request">
    <div><strong>${esc(studentName(data, row.studentId))}</strong>
    <span>${esc(className(data, row.classId))} · ${esc(row.date)}</span></div>
    <div class="request-actions">${status(row)}
    ${row.status === 'pending' ? `<button type="button" class="button success" data-review="${esc(row.id)}" data-decision="approved"
      aria-label="通过${esc(studentName(data, row.studentId))}的申请">通过</button>
    <button type="button" class="button danger" data-review="${esc(row.id)}" data-decision="rejected"
      aria-label="拒绝${esc(studentName(data, row.studentId))}的申请">拒绝</button>` : ''}</div></li>`).join('');
  return heading('班级管理', '建班后，将邀请码交给同一浏览器里的演示学生体验申请流程。')
    + metrics(metric('我的班级', data.classes.length, '▤'), metric('班级成员', members(data).length, '◎', 'blue'),
      metric('待审核申请', pending.length, '…', 'amber'))
    + `<div class="split">
      <div>
        ${panel('我的班级', table(['班级名称', '演示邀请码', '成员', ''], groupRows) + `
          <form class="compact-form" data-form="class">
            <label>班级名称<input required maxlength="40" name="name" placeholder="例如：三年三班"></label>
            <button class="button primary" type="submit">＋ 创建演示班级</button>
          </form>`)}
        <section id="member-list" class="panel" hidden></section>
      </div>
      ${panel('入班申请', requests ? `<ul class="request-list">${requests}</ul>` : empty('当前没有入班申请。'),
        badge(`${pending.length} 条待审核`, 'amber'))}
    </div>`;
}

function studentsResults(data) {
  const query = studentQuery.trim().toLowerCase();
  const rows = members(data, classFilter).filter(student => student.name.toLowerCase().includes(query));
  const selected = rows.find(student => student.id === selectedStudent) || rows[0];
  const list = table(['学生', '所属班级', '本周练习', ''], rows.map(student => [
    person(student), esc(studentClasses(data, student).map(group => group.name).join('、')),
    `${totals(student).words} 个词`,
    `<button type="button" class="button quiet" data-student="${esc(student.id)}"
      aria-pressed="${selected?.id === student.id}">查看</button>`,
  ]), '没有符合条件的班级成员。');
  if (!selected) return panel('学生名单', list);
  const total = totals(selected);
  const related = data.assignments.filter(item =>
    studentClasses(data, selected).some(group => group.id === item.classId));
  const assignments = related.map(item => `<li><span>${esc(item.title)}</span>${
    item.completed.includes(selected.id) ? badge('已完成', 'green') : badge('待完成', 'amber')
  }</li>`).join('');
  return `<div class="split">
    ${panel('学生名单', list)}
    ${panel('学生详情', `<h3 class="detail-person">${person(selected)}</h3>
      <p class="muted">${esc(studentClasses(data, selected).map(group => group.name).join('、'))}</p>
      <dl class="detail-list"><div><dt>近 7 日学习时长</dt><dd>${total.minutes} 分钟</dd></div>
      <div><dt>近 7 日练习词数</dt><dd>${total.words} 个</dd></div></dl>
      <h3>演示作业</h3>${assignments ? `<ul class="line-list">${assignments}</ul>` : empty('还没有布置作业。')}`)}
    </div>`;
}

function students(data) {
  return heading('学生管理', '按班级查看演示成员、学习概况和作业完成情况。')
    + `<div class="filter-bar">${classSelect(data)}
      <label class="inline-field">查找学生<input type="search" id="student-search" value="${esc(studentQuery)}" placeholder="输入学生姓名"></label>
    </div><div id="student-results">${studentsResults(data)}</div>`;
}

function assignments(data) {
  const scopeOptions = categories.map(category => `<optgroup label="${esc(category.name)}">
    <option value="${category.id}">${esc(category.name)} · 全部</option>
    ${category.subcategories.map(sub => `<option value="${sub.id}">${esc(sub.name)}</option>`).join('')}
    </optgroup>`).join('');
  return heading('作业布置', '从现有词库选取学习范围，布置后学生可在班级页查看。')
    + `<div class="split">
    ${panel('创建演示作业', `<form class="stacked-form" data-form="assignment">
      <label>作业名称<input name="title" required maxlength="80" placeholder="例如：认识房间里的物品"></label>
      <label><span id="assignment-class-label">班级</span>
        <select name="classId" aria-labelledby="assignment-class-label" required>${groupOptions(data)}</select></label>
      <label><span id="assignment-scope-label">词汇范围</span>
        <select name="scope" aria-labelledby="assignment-scope-label" required>${scopeOptions}</select></label>
      <div class="form-pair">
        <label>截止日期<input name="deadline" type="date" min="${dateKey()}" value="${dateKey(3)}" required></label>
        <label>学习目标（词）<input name="goal" type="number" min="1" value="12" required step="1"></label>
      </div>
      <button type="submit" class="button primary">发布演示作业</button>
    </form>`)}
    ${panel('学生端预览', '<div id="assignment-preview" class="focus-card"></div>')}
    </div>`
    + panel('已发布的作业', table(['作业', '班级', '词汇范围', '截止日期', '演示完成'], data.assignments.map(item =>
      assignmentRow(data, item)
    ), '还没有已发布的作业。'));
}

function syncAssignmentPreview() {
  const form = $('[data-form="assignment"]');
  if (!form) return;
  const { title, scope, classId, deadline, goal } = form.elements;
  const range = scopes.get(scope.value);
  if (!range) return;
  goal.max = range.count;
  const classText = classId.selectedOptions[0]?.textContent || '';
  $('#assignment-preview').innerHTML = `${badge(range.name)}<h3>${esc(title.value.trim() || '作业名称')}</h3>
    <p>${esc(classText)} · 学习 ${esc(goal.value || '—')} 个单词</p>
    <p>范围内有 ${range.count} 个词</p><p>截止 ${esc(deadline.value || '待填写')}</p>`;
}

function progress(data) {
  const students = members(data, classFilter);
  const dates = weekDates();
  const dailyMinutes = dates.map(date => students.reduce((sum, student) => sum + daily(student, date).minutes, 0));
  const weekMinutes = dailyMinutes.reduce((a, b) => a + b, 0);
  const weekWords = students.reduce((sum, student) => sum + totals(student, dates).words, 0);
  const max = Math.max(1, ...dailyMinutes);
  const trend = students.length ? `<ul class="trend" aria-label="近七日学习时长">
    ${dailyMinutes.map((minutes, index) => `<li>
      <span>${minutes}<span class="sr-only"> 分钟</span></span>
      <span class="trend-track" aria-hidden="true"><span style="height:${100 * minutes / max}%"></span></span>
      <time datetime="${dates[index]}">${dates[index].slice(5)}</time>
    </li>`).join('')}</ul>` : empty('选中的班级暂无成员。');
  return heading('学习进度', '按班级查看近 7 日的示例趋势。本机个人练习记录独立保存。')
    + `<div class="filter-bar">${classSelect(data)}</div>`
    + metrics(metric('班级成员', students.length, '◎', 'blue'),
      metric('练习词次', weekWords, '▤', 'green'),
      metric('学习总时长', `${weekMinutes} 分钟`, '◷', 'amber'),
      metric('每人平均时长', `${students.length ? Math.round(weekMinutes / students.length) : 0} 分钟`, '↗'))
    + `<div class="split">
    ${panel('近 7 日学习趋势', trend, '<span class="muted">分钟</span>')}
    ${panel('学生学习进度', table(['学生', '学习时长', '练习词次', ''], students.map(student => {
      const total = totals(student, dates);
      return [person(student), `${total.minutes} 分钟`, total.words, detailLink(student)];
    })))}</div>`;
}

function attendance(data) {
  const dates = weekDates();
  const students = members(data, classFilter);
  const checked = students.filter(student => checkedIn(daily(student, attendanceDate)));
  const visible = missedOnly ? students.filter(student => !checked.includes(student)) : students;
  const precedingDays = dates.filter(date => date <= attendanceDate).reverse();
  const streaks = new Map(students.map(student => {
    const firstMiss = precedingDays.findIndex(date => !checkedIn(daily(student, date)));
    return [student.id, firstMiss === -1 ? precedingDays.length : firstMiss];
  }));
  const dayStrip = `<ul class="week-strip" aria-label="近七日打卡人数">${dates.map(date => `<li>
    <time datetime="${date}">${date.slice(5)}</time>
    <strong>${students.filter(student => checkedIn(daily(student, date))).length} 人</strong>
  </li>`).join('')}</ul>`;
  return heading('打卡追踪', `演示达标规则：学习满 ${checkInGoal.minutes} 分钟并练习 ${checkInGoal.words} 个词。`)
    + `<div class="filter-bar">${classSelect(data)}
    <label class="inline-field">日期<input id="attendance-date" type="date" min="${dates[0]}" max="${dateKey()}" value="${attendanceDate}"></label>
    <label class="check-field"><input id="only-missed" type="checkbox"${missedOnly ? ' checked' : ''}> 只看未打卡</label></div>`
    + metrics(metric('打卡率', `${students.length ? Math.round(checked.length * 100 / students.length) : 0}%`, '↗'),
      metric('已打卡', checked.length, '✓', 'green'), metric('未打卡', students.length - checked.length, '…', 'amber'),
      metric('最长连续打卡', `${Math.max(0, ...streaks.values())} 天`, '↗', 'blue', '近 7 日内'))
    + panel('近 7 日打卡概览', dayStrip)
    + panel('每日打卡明细', table(['学生', '学习时长', '练习词数', '是否达标', '连续打卡'], visible.map(student => {
      const day = daily(student, attendanceDate);
      return [person(student), `${day.minutes} 分钟`, `${day.words} 个`,
        checkedIn(day) ? badge('已打卡', 'green') : badge('未打卡', 'amber'), `${streaks.get(student.id)} 天`];
    }), '没有符合当前筛选条件的学生。'));
}

function settings(data) {
  const preferences = [['applications', '入班申请提醒'], ['assignments', '作业截止提醒'], ['progress', '每周进度提醒']];
  return heading('设置', '管理教师演示资料和本机通知偏好。')
    + `<div class="split">
    ${panel('个人资料', `<div class="detail-person"><span class="avatar warm" aria-hidden="true">李</span><h3>李老师</h3></div>
      <dl class="detail-list"><div><dt>身份</dt><dd>教师（演示）</dd></div><div><dt>管理班级</dt><dd>${data.classes.length} 个</dd></div></dl>
      <h3>演示账号</h3><p class="muted">切换到学生或教师演示身份后即可体验各自流程。</p>
      <button class="button" type="button" data-signout>退出演示登录</button>`)}
    ${panel('通知偏好', `<p class="muted">选项保存在本机，仅用于界面演示。</p>
      <div class="preferences">${preferences.map(([key, label]) => `<label class="preference">
      <span>${label}</span><input type="checkbox" data-preference="${key}"${data.preferences[key] ? ' checked' : ''}></label>`).join('')}</div>`)}
    </div>`;
}

const pages = { dashboard, classes, students, assignments, progress, attendance, settings };
const content = $('#content');

function render(preserveForm = false) {
  const drafts = preserveForm ? [...content.querySelectorAll('form[data-form]')].map(form =>
    [form.dataset.form, new FormData(form)]
  ) : [];
  try {
    content.innerHTML = pages[view](read());
    for (const [name, draft] of drafts) {
      const form = content.querySelector(`[data-form="${name}"]`);
      for (const [key, value] of draft) {
        const field = form.elements.namedItem(key);
        if (field instanceof HTMLSelectElement && !Array.from(field.options).some(option => option.value === value)) continue;
        if (field) field.value = value;
      }
    }
    syncAssignmentPreview();
  } catch (error) {
    content.innerHTML = empty('演示数据暂不可用。');
    showMessage(error.message, true);
  }
}

async function mutate(button, change, message) {
  if (button) button.disabled = true;
  try {
    await update(change);
    render();
    showMessage(message);
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    if (button) button.disabled = false;
  }
}

if (requireRole('teacher')) {
  render();
  watch(() => render(true));

  content.addEventListener('submit', event => {
    const { target: form, submitter } = event;
    event.preventDefault();
    const fields = new FormData(form);
    if (form.dataset.form === 'class') {
      const name = fields.get('name').trim();
      mutate(submitter, data => {
        if (!name) throw new Error('请填写班级名称。');
        if (data.classes.some(group => group.name === name)) throw new Error('已有同名班级。');
        data.classes.push({ id: newId(), name, code: inviteCode(data.classes), teacher: '李老师' });
      }, '已创建演示班级，邀请码显示在班级列表。');
    } else if (form.dataset.form === 'assignment') {
      const { title, classId, scope, deadline, goal } = Object.fromEntries(fields);
      mutate(submitter, data => {
        const range = scopes.get(scope);
        const target = Number(goal);
        if (!title.trim() || !data.classes.some(group => group.id === classId) || !range
          || !Number.isInteger(target) || target < 1 || target > range.count
          || !deadline || deadline < dateKey()) {
          throw new Error('请检查作业名称、班级、学习目标和截止日期。');
        }
        data.assignments.unshift({
          id: newId(), title: title.trim(), classId, scope, deadline, goal: target, completed: [],
        });
      }, '已发布演示作业。审核通过的学生可以在班级页查看。');
    }
  });

  content.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { review, decision, members: groupId, student } = button.dataset;
    if (review && ['approved', 'rejected'].includes(decision)) {
      mutate(button, data => {
        const application = data.applications.find(row => row.id === review);
        if (application?.status !== 'pending') throw new Error('这条申请已处理，请刷新查看结果。');
        application.status = decision;
      }, decision === 'approved' ? '已通过入班申请。' : '已拒绝入班申请。');
    }
    if (groupId) {
      const data = read();
      const list = $('#member-list');
      list.innerHTML = `<h2>${esc(className(data, groupId))}成员</h2>${table(['学生', ''], members(data, groupId).map(member =>
        [person(member), detailLink(member)]
      ), '还没有班级成员。')}`;
      list.hidden = false;
      list.scrollIntoView({ block: 'nearest' });
    }
    if (student) {
      selectedStudent = student;
      $('#student-results').innerHTML = studentsResults(read());
      $('#student-results [aria-pressed="true"]')?.focus();
    }
  });

  content.addEventListener('input', ({ target }) => {
    if (target.id === 'student-search') {
      studentQuery = target.value;
      $('#student-results').innerHTML = studentsResults(read());
    }
    if (target.name && target.form?.dataset.form === 'assignment') syncAssignmentPreview();
  });

  content.addEventListener('change', ({ target }) => {
    if (target.id === 'class-filter') {
      classFilter = target.value;
      render();
    }
    if (target.id === 'attendance-date' && target.validity.valid && target.value) {
      attendanceDate = target.value;
      render();
    }
    if (target.id === 'only-missed') {
      missedOnly = target.checked;
      render();
    }
    if (target.dataset.preference) {
      const key = target.dataset.preference;
      mutate(target, data => { data.preferences[key] = target.checked; }, '已保存本机通知偏好。');
    }
  });
}
