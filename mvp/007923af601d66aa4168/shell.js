import './session.js';

export const view = document.body.dataset.view;
const siteBase = new URL(document.body.dataset.base || './', location.href);
const session = globalThis.LaokSession;
const teacherViews = ['classes', 'students', 'library', 'assignments', 'progress', 'attendance', 'settings'];

export const url = (path = '') => new URL(path, siteBase).href;
export const $ = selector => document.querySelector(selector);
export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

export function showMessage(message, error = false, node = $('#feedback')) {
  node.textContent = message;
  node.classList.toggle('error', error);
}

export function requireRole(role) {
  const current = session.role();
  if (current === role) {
    const name = $('[data-student-name]');
    if (name) name.textContent = session.student()?.name || '演示学生';
    $('#workspace').hidden = false;
    function check() {
      if (session.role() !== role) {
        $('#workspace').hidden = true;
        location.replace(url());
      }
    }
    window.addEventListener('pageshow', check);
    window.addEventListener('focus', check);
    if (role === 'student') window.addEventListener('storage', event => {
      if (event.key === session.storeKey || event.key === null) check();
    });
    return true;
  }

  const label = role === 'teacher' ? '教师' : '学生';
  const mode = current === 'student' || current === 'teacher'
    ? '请切换演示身份后继续。' : '请先进入演示模式。';
  const next = new URLSearchParams(view === 'dashboard' ? {} : { next: view });
  const task = new URLSearchParams(location.search).get('task');
  if (role === 'student' && view === 'tasks' && task) next.set('task', task);
  const query = next.toString();
  const access = $('#access');
  access.innerHTML = `<section class="panel login-panel">
    <span class="mode">测试模式</span><h1>请以${label}身份进入</h1><p>${mode}</p>
    <a class="button primary" href="${url(`${role}/login/${query ? '?' + query : ''}`)}">前往${label}演示登录</a>
    <div class="login-links"><a href="${url()}">返回身份入口</a></div>
  </section>`;
  access.hidden = false;
  return false;
}

export function heading(title, description, action = '') {
  return `<header class="page-heading"><div><h1>${esc(title)}</h1><p>${esc(description)}</p></div>${action}</header>`;
}

export function panel(title, content, detail = '') {
  return `<section class="panel"><div class="panel-heading"><h2>${esc(title)}</h2>${detail}</div>${content}</section>`;
}

export function metric(label, value, symbol, variant = 'purple', detail = '') {
  return `<article class="metric"><span class="metric-icon ${variant}" aria-hidden="true">${symbol}</span>
    <div><span class="muted">${esc(label)}</span><strong>${esc(value)}</strong>
    ${detail ? `<small>${esc(detail)}</small>` : ''}</div></article>`;
}

export function empty(message) {
  return `<p class="empty">${esc(message)}</p>`;
}

export function badge(label, variant = 'purple') {
  return `<span class="badge ${variant}">${esc(label)}</span>`;
}

export function table(columns, rows, message = '暂无演示数据') {
  if (!rows.length) return empty(message);
  return `<div class="table-scroll"><table><thead><tr>${columns.map(column =>
    `<th scope="col">${esc(column)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map(value => `<td>${value}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

export function destination(role) {
  const params = new URLSearchParams(location.search);
  const next = params.get('next');
  if (role === 'student') {
    if (next === 'join') return 'student/class/';
    if (next === 'lessons' || next === 'mistakes') return `student/${next}/`;
    if (next === 'tasks') {
      const task = params.get('task');
      return task ? `student/tasks/?${new URLSearchParams({ task })}` : 'student/tasks/';
    }
    return 'student.html?session=student';
  }
  return teacherViews.includes(next) ? `teacher/${next}/` : 'teacher/';
}

if (view === 'student-alias' || (view === 'entry' && location.hash.length > 1)) {
  location.replace(url('student.html') + location.search + location.hash);
}

const loginButton = $('[data-login]');
loginButton?.addEventListener('click', ({ currentTarget }) => {
  const { login: role } = currentTarget.dataset;
  try {
    session.start(role);
    location.assign(url(destination(role)));
  } catch {
    showMessage('浏览器无法保存演示身份，请允许此网站使用本地存储。', true, $('#login-feedback'));
  }
});
if (loginButton) loginButton.disabled = false;

document.addEventListener('click', event => {
  if (!event.target.closest('[data-signout]')) return;
  try {
    session.clear();
    location.replace(url());
  } catch {
    showMessage('浏览器无法清除当前演示身份。', true);
  }
});
