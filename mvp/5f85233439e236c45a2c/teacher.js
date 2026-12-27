import { $, badge, empty, esc, heading, metric, panel, requireRole, showMessage, table, url, view } from './shell.js';
import {
  checkedIn, checkInGoal, daily, dateKey, members, pendingApplications, read, readLocal, roster, totals, update, watch, weekDates,
} from './store.js';
import { scopes } from './catalog.js';
import { taskLink, when } from './course-ui.js';
import { canImportWorkspace, cloudActive, importWorkspace } from './sync.js';
import { importLocalMedia } from './library-media.js';

let classFilter = '';
let attendanceDate = dateKey();
let missedOnly = false;

const buttonLink = (path, label) => `<a class="button primary" href="${url(path)}">${label}</a>`;
const metrics = (...cards) => `<div class="metrics">${cards.join('')}</div>`;
const className = (data, id) => data.classes.find(group => group.id === id)?.name || '未分班';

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
  return `<a href="${url('teacher/classes/?student=' + encodeURIComponent(student.id))}">查看详情</a>`;
}

function dashboard(data) {
  const students = members(data);
  const count = students.filter(student => checkedIn(daily(student, dateKey()))).length;
  const pending = pendingApplications(data);
  const recentTask = data.coursework?.tasks.find(item => item.owner === 'demo-teacher');
  const recent = data.assignments.find(item => data.classes.some(group => group.id === item.classId));
  const focus = recentTask ? `<div class="focus-card">${badge(recentTask.kind === 'exam' ? '模拟考试' : '词汇作业')}
    <h3>${esc(recentTask.title)}</h3><p>${esc(recentTask.audience)} · ${recentTask.questions.length} 题</p>
    <p>截止 ${when(recentTask.dueAt)}</p></div><a href="${taskLink('teacher', recentTask.id)}">查看任务 →</a>`
    : recent ? `<div class="focus-card">${badge(scopes.get(recent.scope)?.name || '词汇练习')}
    <h3>${esc(recent.title)}</h3><p>${esc(className(data, recent.classId))} · 学习 ${recent.goal} 个单词</p>
    <p>截止 ${esc(recent.deadline)}</p></div><a href="${url('teacher/assignments/')}">查看作业 →</a>`
    : empty('发布作业后会在这里显示。');
  return heading('教师工作台', '查看班级动态和今天的教学任务。')
    + `<section class="welcome"><div><h2>${cloudActive() ? '老师，欢迎回来' : '李老师，欢迎回来'}</h2><p>${pending.length ? `有 ${pending.length} 条入班申请等待处理。` : '目前没有待处理的入班申请。'}</p></div>
      ${buttonLink('teacher/assignments/', '＋ 布置作业')}</section>`
    + metrics(
      metric('我的班级', data.classes.length, '▤'),
      metric('学生总数', roster(data).length, '◎', 'blue'),
      metric('今日打卡', `${count} / ${students.length}`, '✓', 'green'),
      metric('待审核申请', pending.length, '…', 'amber'),
    )
    + `<div class="split dashboard-grid">
      ${panel('班级学习概况', table(['班级', '成员', '今日打卡', '待审核'], data.classes.map(group => {
        const groupStudents = members(data, group.id);
        return [
          `<strong>${esc(group.name)}</strong>`, groupStudents.length,
          `${groupStudents.filter(student => checkedIn(daily(student, dateKey()))).length} 人`,
          pending.filter(row => row.classId === group.id).length,
        ];
      })), `<a href="${url('teacher/classes/')}">管理班级</a>`)}
      ${panel('最近教学重点', focus)}
      </div>`
    + panel('学生学习概况', table(['学生', '今日时长', '练习词数', '打卡', ''], students.slice(0, 5).map(student => {
      const today = daily(student, dateKey());
      return [person(student), `${today.minutes} 分钟`, `${today.words} 个`,
        checkedIn(today) ? badge('已完成', 'green') : badge('未达标', 'amber'), detailLink(student)];
    })));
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
  if (cloudActive()) {
    const identity = globalThis.LaokSession.cloud();
    return heading('设置', '管理教师账号和教学资料。')
      + panel('教师账号', `<p>${esc(identity.email)}</p><p>学生用自己的账号登录后，可在自习词库查看已分配的自习包。</p>`)
      + (canImportWorkspace() && localStorage.getItem(globalThis.LaokSession.storeKey)
        ? panel('导入本机资料', `<p>把此浏览器保存的班级、学生账号、自习包及录音图片导入当前账号。已创建的学生账号及密码继续有效。</p>
        <button type="button" class="button primary" data-import-workspace>导入本机资料</button>`) : '');
  }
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

const pages = { dashboard, progress, attendance, settings };
const content = $('#content');

function render() {
  try {
    content.innerHTML = pages[view](read());
  } catch (error) {
    content.innerHTML = empty('教师资料暂不可用。');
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
  watch(render);

  content.addEventListener('click', async event => {
    const button = event.target.closest('[data-import-workspace]');
    if (!button) return;
    button.disabled = true;
    try {
      const data = readLocal();
      const library = data.teachingLibrary || {};
      const items = [
        ...(library.items || []),
        ...(library.allocations || []).flatMap(row => [...row.items, ...row.extraItems]),
        ...(library.practiceAllocations || []).flatMap(row => row.items),
      ];
      const ids = new Set(items.flatMap(item => [item.imageId, item.audioId, item.clozeAudioId]).filter(Boolean));
      for (const pack of library.packs || []) {
        for (const context of Object.values(pack.clozeContexts || {})) if (context.audioId) ids.add(context.audioId);
      }
      await importLocalMedia(ids);
      await importWorkspace(data);
      render();
      showMessage('本机资料已同步到教师账号。');
    } catch (error) {
      showMessage(error.message, true);
    } finally { button.disabled = false; }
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
