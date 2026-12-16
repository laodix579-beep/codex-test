import { categories } from './catalog.js';
import { esc, url } from './shell.js';
import { activeStudents, roster } from './store.js';

export const labels = { homework: '作业', exam: '模拟考试' };
export const stateTone = status => ({ '未开始': 'purple', '进行中': 'green', '已结束': 'amber' }[status] || 'blue');
export const when = time => new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
}).format(time);
export const elapsed = milliseconds => {
  const seconds = Math.ceil(Math.max(0, milliseconds) / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
};
export const taskLink = (role, id) => url(`${role === 'teacher' ? 'teacher/assignments/' : 'student/tasks/'}?task=${encodeURIComponent(id)}`);

export function scopeOptions(selected) {
  return `<option value="">全部词库</option>${categories.map(group => `<optgroup label="${esc(group.name)}">
    <option value="${group.id}"${group.id === selected ? ' selected' : ''}>${esc(group.name)} · 全部</option>
    ${group.subcategories.map(item => `<option value="${item.id}"${item.id === selected ? ' selected' : ''}>${esc(item.name)}</option>`).join('')}</optgroup>`).join('')}`;
}

export function audienceSelect(data, selected) {
  const options = [
    ['all', '全部班级'],
    ...data.classes.map(group => [`class:${group.id}`, group.name]),
    ...roster(data).map(student => [`student:${student.id}`, `指定学生 · ${student.name}`]),
  ];
  return `<select data-field="audience" id="cw-audience" required><option value="">请选择发布对象</option>
    ${options.map(([id, text]) => `<option value="${esc(id)}"${id === selected ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select>`;
}

export function latestSubmissions(attempts, taskId) {
  const latest = new Map();
  for (const attempt of attempts) {
    if (attempt.taskId !== taskId || !attempt.submittedAt) continue;
    if ((latest.get(attempt.studentId)?.submittedAt || 0) <= attempt.submittedAt) latest.set(attempt.studentId, attempt);
  }
  return latest;
}

export function displayName(data, recipient) {
  return activeStudents(data).find(student => student.id === recipient.id)?.name || recipient.name;
}
