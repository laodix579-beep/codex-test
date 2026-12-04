import { $, badge, empty, esc, heading, panel, requireRole, showMessage, url } from './shell.js';
import {
  dateKey, exampleCode, newId, read, statusLabels, statusTones, studentClasses, update, watch,
} from './store.js';
import { scopes } from './catalog.js';

let codeValue = '';
let previewId = null;
const content = $('#content');
const learnerId = () => globalThis.LaokSession.student()?.id;

function applications(data) {
  return data.applications.filter(row => row.studentId === learnerId());
}

function classSummary(group) {
  return `<div class="class-summary"><span class="metric-icon purple" aria-hidden="true">▤</span>
    <div><strong>${esc(group.name)}</strong><span>${esc(group.teacher)}</span></div>
    <code>${esc(group.code)}</code></div>`;
}

function classPreview(data) {
  const group = data.classes.find(row => row.id === previewId);
  if (!group) return '';
  const request = applications(data).find(row => row.classId === group.id);
  if (!request && data.students.some(row => row.id === learnerId() && row.classId === group.id)) {
    return `<div class="class-preview"><h3>核对班级信息</h3>${classSummary(group)}${badge('已加入', 'green')}</div>`;
  }
  const canApply = !request || request.status === 'rejected';
  return `<div class="class-preview"><h3>核对班级信息</h3>${classSummary(group)}
    ${canApply ? `<button type="button" class="button primary" data-apply>${request ? '重新提交申请' : '确认提交申请'}</button>`
      : badge(statusLabels[request.status], statusTones[request.status])}</div>`;
}

function assignments(data, groups) {
  const accepted = new Set(groups.map(group => group.id));
  const list = data.assignments.filter(item => accepted.has(item.classId));
  if (!list.length) return empty(accepted.size ? '已加入的班级暂无演示作业。' : '老师通过申请后，班级作业会显示在这里。');
  return `<ul class="request-list">${list.map(item => {
    const range = scopes.get(item.scope);
    const group = data.classes.find(row => row.id === item.classId);
    const completed = item.completed.includes(learnerId());
    const practice = range ? 'student.html?session=student#words/' + range.id.split('-')[0] +
      (range.id.includes('-') ? '/' + range.id : '') : 'student.html?session=student#words';
    return `<li class="request assignment">
      <div><strong>${esc(item.title)}</strong><span>${esc(group?.name)} · ${esc(range?.name)} · ${item.goal} 个词</span>
        <span>截止 ${esc(item.deadline)}</span></div>
      <div class="request-actions"><a class="button" href="${url(practice)}">去练习</a>
        ${completed ? badge('演示已完成', 'green')
          : `<button class="button quiet" type="button" data-complete="${esc(item.id)}">标记完成（演示）</button>`}
      </div></li>`;
  }).join('')}</ul>`;
}

function render() {
  try {
    const data = read();
    const student = data.students.find(row => row.id === learnerId());
    const groups = student ? studentClasses(data, student) : [];
    const requests = applications(data);
    const history = requests.slice().reverse().map(row => {
      const group = data.classes.find(item => item.id === row.classId);
      return `<li class="request"><div><strong>${esc(group?.name)}</strong>
        <span>${esc(group?.teacher)} · ${esc(row.date)}</span></div>
        ${badge(statusLabels[row.status], statusTones[row.status])}</li>`;
    }).join('') + groups.filter(group => !requests.some(row => row.classId === group.id && row.status === 'approved'))
      .map(group => `<li class="request"><div><strong>${esc(group.name)}</strong><span>${esc(group.teacher)}</span></div>${badge('已加入', 'green')}</li>`).join('');
    content.innerHTML = heading('加入班级', '输入老师的邀请码。核对班级后，提交演示申请。')
      + `<div class="split join-grid">
      ${panel('输入班级邀请码', `<form class="stacked-form" id="join-form">
        <label>邀请码<input name="code" id="class-code" maxlength="12" value="${esc(codeValue)}"
          placeholder="请输入邀请码" autocomplete="off" autocapitalize="characters" spellcheck="false" required></label>
        <div class="form-actions"><button type="submit" class="button primary">查找班级</button>
          <button type="button" class="button quiet" id="use-example">使用示例 ${exampleCode}</button></div>
      </form><div id="class-preview">${classPreview(data)}</div>`)}
      ${panel('申请状态', history ? `<ul class="request-list">${history}</ul>` : `<ol class="join-steps">
        <li>输入邀请码，核对班级和老师</li><li>确认信息，提交入班申请</li><li>切换教师身份审核，再回来查看结果</li>
      </ol>`)}
      </div>`
      + panel('班级作业', assignments(data, groups))
      + '<p class="storage-note">演示数据只在当前浏览器内共享。换设备或清除浏览器数据后，演示记录不会同步。</p>';
  } catch (error) {
    content.innerHTML = empty('暂时无法打开班级演示。');
    showMessage(error.message, true);
  }
}

function lookup(code) {
  codeValue = code.trim().toUpperCase();
  previewId = read().classes.find(group => group.code === codeValue)?.id ?? null;
  render();
  if (previewId) {
    $('[data-apply]')?.focus();
    showMessage('');
  } else {
    $('#class-code').focus();
    showMessage('未找到该邀请码，请核对后重试。', true);
  }
}

async function mutate(button, change, message) {
  button.disabled = true;
  try {
    await update(change);
    render();
    showMessage(message);
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    button.disabled = false;
  }
}

if (requireRole('student')) {
  render();
  watch(render);

  content.addEventListener('input', ({ target }) => {
    if (target.id !== 'class-code') return;
    codeValue = target.value;
    previewId = null;
    $('#class-preview').replaceChildren();
    showMessage('');
  });

  content.addEventListener('submit', event => {
    event.preventDefault();
    try {
      lookup(new FormData(event.target).get('code'));
    } catch (error) {
      showMessage(error.message, true);
    }
  });

  content.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.id === 'use-example') {
      try {
        lookup(exampleCode);
      } catch (error) {
        showMessage(error.message, true);
      }
    }
    if (button.hasAttribute('data-apply')) {
      const classId = previewId;
      mutate(button, data => {
        if (!data.classes.some(group => group.id === classId)) throw new Error('班级已不可用，请重新查找。');
        const student = data.students.find(row => row.id === learnerId() && !row.archivedAt);
        if (!student) throw new Error('此演示学员已停用，请联系教师。');
        if (student.classId === classId) throw new Error('你已加入此班级。');
        const record = applications(data).find(row => row.classId === classId);
        if (record) {
          if (record.status !== 'rejected') throw new Error('此班级已有申请，请查看审核状态。');
          record.status = 'pending';
          record.date = dateKey();
        } else {
          data.applications.push({ id: newId(), studentId: student.id, classId, status: 'pending', date: dateKey() });
        }
      }, '申请已提交，等待老师审核。');
    }
    if (button.dataset.complete) {
      const id = button.dataset.complete;
      mutate(button, data => {
        const item = data.assignments.find(row => row.id === id);
        const student = data.students.find(row => row.id === learnerId() && !row.archivedAt);
        if (!item || !student || !studentClasses(data, student).some(group => group.id === item.classId)) {
          throw new Error('作业暂不可用，请查看班级申请状态。');
        }
        if (!item.completed.includes(student.id)) item.completed.push(student.id);
      }, '已标记为演示完成。');
    }
  });
}
