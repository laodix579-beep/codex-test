import { $, empty, esc, heading, metric, requireRole, showMessage, table } from './shell.js';
import { accountStatus, dateKey, members, pendingApplications, read, roster, studentClasses, watch } from './store.js';
import { archiveStudent, disbandClass, reviewApplication, saveClass, saveStudent } from './roster.js';
import { accountBadge, applicationDrawer, classEditor, memberPicker, studentAvatar, studentDetails, studentEditor } from './management-views.js';

const content = $('#content');
const pageSize = 10;
const filters = { group: '', expiry: '', query: '', page: 1 };
const notes = { classes: new Map(), students: new Map() };
const drawer = document.createElement('dialog');
const confirmDialog = document.createElement('dialog');
drawer.className = 'management-drawer';
confirmDialog.className = 'management-confirm';
drawer.setAttribute('aria-labelledby', 'drawer-title');
confirmDialog.setAttribute('aria-labelledby', 'confirm-title');
let activePanel;
let activeConfirmation;
let opener;
let working = false;

function mount() {
  content.innerHTML = heading('班级与学生管理', '管理班级和学生档案，审核入班申请，维护学生的所属班级和有效期。')
    + `<div class="metrics management-metrics" id="management-metrics"></div>
    <section class="panel" aria-labelledby="classes-title">
      <header class="panel-heading"><h2 id="classes-title">班级管理</h2>
        <button type="button" class="button primary" data-open="class-create"><span aria-hidden="true">＋</span>创建班级</button></header>
      <div id="class-cards" class="class-cards"></div>
    </section>
    <section class="panel" aria-labelledby="students-title">
      <header class="panel-heading"><h2 id="students-title">学生列表</h2></header>
      <div class="roster-toolbar">
        <select id="roster-class-filter" aria-label="班级筛选"></select>
        <button type="button" class="button unassigned" id="unassigned-filter" aria-pressed="false">未加入班级</button>
        <select id="roster-expiry-filter" aria-label="到期提醒">
          <option value="">到期提醒</option><option value="normal">正常</option>
          <option value="expiring">即将到期（7天内）</option><option value="expired">已到期</option>
        </select>
        <input id="roster-search" aria-label="搜索学生姓名或账号" type="search" placeholder="搜索学生姓名或账号">
        <button type="button" class="button primary" data-open="student-create"><span aria-hidden="true">＋</span>添加学生</button>
      </div>
      <div id="roster-results"></div>
    </section>`;
  document.body.append(drawer, confirmDialog);
}

function renderClasses(data) {
  $('#class-cards').innerHTML = data.classes.map(group => `<article class="class-card${filters.group === group.id ? ' selected' : ''}">
    <button class="class-card-select" type="button" data-filter-group="${esc(group.id)}" aria-pressed="${filters.group === group.id}">
      <span class="metric-icon purple" aria-hidden="true">▤</span><span><strong>${esc(group.name)}</strong>
      <span>学生：${members(data, group.id).length}</span></span>
    </button>
    <details class="class-menu"><summary aria-label="${esc(group.name)}班级菜单">⋯</summary>
      <div><button type="button" data-open="class-edit" data-id="${esc(group.id)}">编辑班级</button>
      <button type="button" data-confirm="class" data-id="${esc(group.id)}">删除班级</button></div></details>
  </article>`).join('') || empty('暂无班级。');
  $('#roster-class-filter').value = filters.group === 'unassigned' ? '' : filters.group;
  $('#unassigned-filter').setAttribute('aria-pressed', filters.group === 'unassigned');
}

function filteredStudents(data) {
  const search = filters.query.trim().normalize('NFKC').toLowerCase();
  return roster(data).filter(student => {
    const groups = studentClasses(data, student);
    const inGroup = !filters.group || (filters.group === 'unassigned' ? !groups.length
      : groups.some(group => group.id === filters.group));
    return inGroup && (!filters.expiry || accountStatus(student) === filters.expiry)
      && (student.name + ' ' + student.account).normalize('NFKC').toLowerCase().includes(search);
  });
}

function renderList(data) {
  const entries = filteredStudents(data);
  const lastPage = Math.max(1, Math.ceil(entries.length / pageSize));
  filters.page = Math.min(filters.page, lastPage);
  const start = (filters.page - 1) * pageSize;
  const rows = entries.slice(start, start + pageSize).map(student => [
    `<span class="person">${studentAvatar(student)}${esc(student.name)}</span>`,
    esc(student.account || '—'), esc(studentClasses(data, student).map(group => group.name).join('、') || '未加入班级'),
    esc(student.grade || '—'), esc(student.createdOn || '—'), esc(student.expiresOn || '—'), accountBadge(student),
    `<button class="text-action" type="button" data-open="student-detail" data-id="${esc(student.id)}">查看</button>`,
  ]);
  $('#roster-results').innerHTML = table(
    ['学生姓名', '账号', '所属班级', '在校年级', '创建时间', '到期时间', '状态', '操作'], rows, '没有符合筛选条件的学生。',
  ) + `<nav class="roster-pages" aria-label="学生列表分页">
    <span>共 ${entries.length} 人 · 第 ${filters.page} / ${lastPage} 页</span>
    <button class="button quiet" type="button" data-step="-1"${filters.page <= 1 ? ' disabled' : ''}>上一页</button>
    <button class="button quiet" type="button" data-step="1"${filters.page >= lastPage ? ' disabled' : ''}>下一页</button>
  </nav>`;
}

function render(data = read()) {
  if (filters.group !== 'unassigned' && !data.classes.some(group => group.id === filters.group)) filters.group = '';
  const students = roster(data);
  const count = wanted => students.filter(student => accountStatus(student) === wanted).length;
  $('#management-metrics').innerHTML = [
    metric('班级数', data.classes.length, '▤'), metric('学生总数', students.length, '◎', 'blue'),
    `<button class="metric metric-action" type="button" data-open="applications" aria-label="查看待审核申请">
      <span class="metric-icon green" aria-hidden="true">✓</span><span><span class="muted">待审核申请</span>
      <strong>${pendingApplications(data).length}</strong></span></button>`,
    metric('即将到期（7天内）', count('expiring'), '◷', 'amber'), metric('已到期', count('expired'), '▦', 'red'),
  ].join('');
  $('#roster-class-filter').innerHTML = '<option value="">全部班级</option>' + data.classes.map(group =>
    `<option value="${esc(group.id)}">${esc(group.name)}</option>`).join('');
  renderClasses(data);
  renderList(data);
}

function updatePicker(open) {
  const query = $('#member-query');
  const { options, chips } = memberPicker(read(), activePanel.selected, query.value);
  const suggestions = $('#member-options');
  suggestions.innerHTML = options;
  suggestions.hidden = !open;
  $('#selected-members').innerHTML = chips;
}

function showPanel(kind, id, from = document.activeElement) {
  const data = read();
  const group = data.classes.find(row => row.id === id);
  const student = roster(data).find(row => row.id === id);
  if ((kind === 'class-edit' && !group) || (['student-edit', 'student-detail'].includes(kind) && !student)) {
    showMessage('该记录已不可用。', true);
    drawer.close();
    return;
  }
  if (!drawer.open) opener = from;
  activePanel = { kind, id };
  let display;
  if (kind.startsWith('class-')) {
    activePanel.selected = new Set(id ? members(data, id).map(item => item.id) : []);
    display = classEditor(group, notes.classes.get(id) || '');
  } else if (kind === 'student-detail') {
    display = studentDetails(data, student, notes.students.get(id) || '');
  } else if (kind === 'applications') {
    display = applicationDrawer(data, pendingApplications(data));
  } else {
    display = studentEditor(data, student, notes.students.get(id) || '', filters.group === 'unassigned' ? '' : filters.group);
  }
  drawer.innerHTML = `<header class="drawer-header"><h2 id="drawer-title" tabindex="-1">${display.title}</h2>
    <button class="close-control" type="button" aria-label="关闭" data-close-drawer>×</button></header>
    <div class="drawer-body">${display.body}</div>
    <p class="dialog-error" id="drawer-error" role="alert"></p><footer class="drawer-footer">${display.footer}</footer>`;
  if (activePanel.selected) updatePicker(false);
  if (!drawer.open) drawer.showModal();
  $('#drawer-title').focus();
}

function showConfirmation(kind, id) {
  const data = read();
  const isClass = kind === 'class';
  const name = (isClass ? data.classes : roster(data)).find(row => row.id === id)?.name;
  if (!name) return;
  activeConfirmation = { kind, id };
  const description = isClass ? `解散「${name}」后，班级成员将从该班级移出，学生账号和学习记录会保留。`
    : `移除「${name}」后，该学员将从教师列表中移除，演示账号会停用，历史学习记录会保留。`;
  confirmDialog.innerHTML = `<button class="close-control" type="button" aria-label="关闭" data-cancel-confirm>×</button>
    <header><span class="metric-icon red" aria-hidden="true">!</span><h2 id="confirm-title">${isClass ? '确认解散班级' : '确认删除学员'}</h2></header>
    <p>${esc(description)}</p><p class="dialog-error" id="confirm-error" role="alert"></p>
    <footer><button class="button quiet" type="button" data-cancel-confirm autofocus>取消</button>
      <button class="button ${isClass ? 'primary' : 'delete-solid'}" type="button" data-proceed>${isClass ? '确认解散' : '确认删除'}</button></footer>`;
  confirmDialog.showModal();
}

function bindDialog(dialog) {
  dialog.addEventListener('cancel', event => { if (working) event.preventDefault(); });
  dialog.addEventListener('click', event => {
    if (working || event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) {
      dialog.close();
    }
  });
}

async function perform(button, task, onSuccess, message) {
  if (working) return;
  working = true;
  const error = confirmDialog.open ? $('#confirm-error') : $('#drawer-error');
  error.textContent = '';
  if (button) button.disabled = true;
  try {
    const result = await task();
    render();
    onSuccess(result);
    showMessage(message);
  } catch (failure) {
    error.textContent = failure.message;
  } finally {
    if (button) button.disabled = false;
    working = false;
  }
}

function handleForms(event) {
  event.preventDefault();
  const form = event.target;
  const fields = Object.fromEntries(new FormData(form));
  const note = fields.note.trim();
  const id = activePanel.id;
  if (form.id === 'class-editor') {
    perform(event.submitter, () => saveClass(id, fields.name.trim(), activePanel.selected), groupId => {
      notes.classes.set(groupId, note);
      drawer.close();
    }, id ? '班级修改已保存。' : '班级已创建。');
  } else {
    const password = fields.password;
    const student = {
      account: fields.account.trim().normalize('NFKC'), name: fields.name.trim(), age: fields.age ? Number(fields.age) : null,
      gender: fields.gender, grade: fields.grade, classId: fields.classId, createdOn: fields.createdOn, expiresOn: fields.expiresOn,
    };
    form.elements.password.value = '';
    perform(event.submitter, () => saveStudent(id, student, password), studentId => {
      notes.students.set(studentId, note);
      drawer.close();
    }, id ? '学生资料已保存。' : '学生演示账号已创建。');
  }
}

function handleDrawer(event) {
  const button = event.target.closest('button');
  if (!button || working) return;
  const { pick, unpick, review } = button.dataset;
  if (button.hasAttribute('data-close-drawer')) drawer.close();
  if (button.hasAttribute('data-edit-student')) showPanel('student-edit', activePanel.id);
  if (button.hasAttribute('data-delete-student')) showConfirmation('student', activePanel.id);
  if (button.hasAttribute('data-thirty-days')) {
    const { createdOn, expiresOn } = $('#student-editor').elements;
    expiresOn.value = dateKey(30, createdOn.value ? new Date(createdOn.value + 'T12:00:00') : new Date());
  }
  if (pick || unpick || button.hasAttribute('data-clear-members')) {
    if (pick) activePanel.selected.add(pick);
    else if (unpick) activePanel.selected.delete(unpick);
    else activePanel.selected.clear();
    $('#member-query').focus();
    updatePicker(true);
  }
  if (review) {
    const approved = !button.hasAttribute('data-reject');
    perform(button, () => reviewApplication(review, approved), () => showPanel('applications'),
      approved ? '已通过入班申请。' : '已拒绝入班申请。');
  }
}

function handleConfirmation(event) {
  const button = event.target.closest('button');
  if (!button || working) return;
  if (button.hasAttribute('data-cancel-confirm')) confirmDialog.close();
  if (!button.hasAttribute('data-proceed')) return;
  const { kind, id } = activeConfirmation;
  const isClass = kind === 'class';
  perform(button, () => isClass ? disbandClass(id) : archiveStudent(id), () => {
    (isClass ? notes.classes : notes.students).delete(id);
    confirmDialog.close();
    if (!isClass) drawer.close();
  }, isClass ? '班级已解散，学生账号已保留。' : '学员已移除，学习记录已保留。');
}

if (requireRole('teacher')) {
  mount();
  render();

  content.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { open, id, confirm, filterGroup, step } = button.dataset;
    if (open || confirm) button.closest('.class-menu')?.removeAttribute('open');
    if (open) showPanel(open, id, button);
    if (confirm) showConfirmation(confirm, id);
    if (filterGroup || button.id === 'unassigned-filter') {
      const group = filterGroup || 'unassigned';
      filters.group = filters.group === group ? '' : group;
      filters.page = 1;
      const data = read();
      renderClasses(data);
      renderList(data);
    }
    if (step) {
      filters.page += Number(step);
      renderList(read());
    }
  });

  content.addEventListener('input', ({ target }) => {
    if (target.id !== 'roster-search') return;
    filters.query = target.value;
    filters.page = 1;
    renderList(read());
  });
  content.addEventListener('change', ({ target }) => {
    if (target.id === 'roster-class-filter') filters.group = target.value;
    else if (target.id === 'roster-expiry-filter') filters.expiry = target.value;
    else return;
    filters.page = 1;
    const data = read();
    renderClasses(data);
    renderList(data);
  });
  document.addEventListener('click', ({ target }) => {
    content.querySelectorAll('.class-menu[open]').forEach(menu => { if (!menu.contains(target)) menu.open = false; });
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') content.querySelector('.class-menu[open]')?.removeAttribute('open');
  });
  bindDialog(drawer);
  bindDialog(confirmDialog);
  drawer.addEventListener('submit', handleForms);
  drawer.addEventListener('click', handleDrawer);
  drawer.addEventListener('focusin', ({ target }) => { if (target.id === 'member-query') updatePicker(true); });
  drawer.addEventListener('keydown', event => {
    if (event.target.id === 'member-query' && event.key === 'Enter') event.preventDefault();
  });
  drawer.addEventListener('input', ({ target }) => {
    if (target.id === 'member-query') updatePicker(true);
    if (target.name === 'note') drawer.querySelector('[data-note-count]').textContent = `${target.value.length} / 200`;
  });
  drawer.addEventListener('close', () => {
    if (drawer.open) return;
    activePanel = null;
    drawer.replaceChildren();
    (opener?.isConnected ? opener : $('#main')).focus({ preventScroll: true });
  });
  confirmDialog.addEventListener('click', handleConfirmation);
  confirmDialog.addEventListener('close', () => {
    if (confirmDialog.open) return;
    activeConfirmation = null;
    confirmDialog.replaceChildren();
  });
  watch(() => {
    try {
      render();
      if (drawer.open && !working && ['student-detail', 'applications'].includes(activePanel?.kind) && !confirmDialog.open) {
        showPanel(activePanel.kind, activePanel.id);
      }
    } catch (error) {
      showMessage(error.message, true);
    }
  });
  window.addEventListener('pagehide', () => {
    notes.classes.clear();
    notes.students.clear();
    if (confirmDialog.open) confirmDialog.close();
    if (drawer.open) drawer.close();
  });

  const student = new URLSearchParams(location.search).get('student');
  if (student) showPanel('student-detail', student);
}
