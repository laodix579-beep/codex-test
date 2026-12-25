import { badge, esc, empty } from './shell.js';
import { accountStatus, dateKey, roster, studentClasses } from './store.js';
import { accountLabel, genders, grades } from './roster.js';

const cancel = '<button type="button" class="button quiet" data-close-drawer>取消</button>';
export const accountBadge = student => {
  const state = accountStatus(student);
  return badge(accountLabel[state], { normal: 'green', expiring: 'amber', expired: 'red' }[state]);
};
export const studentAvatar = student => `<span class="avatar" aria-hidden="true">${esc(student.name.slice(0, 1))}</span>`;

function noteEditor(note) {
  return `<label class="note-field"><span>自定义备注 <small>仅教师可见</small></span>
    <textarea maxlength="200" name="note" placeholder="添加备注（最多 200 字）">${esc(note)}</textarea>
    <span class="note-caption"><small>仅保留在当前页面。</small><small data-note-count>${note.length} / 200</small></span>
  </label>`;
}

function submit(form, label) {
  return cancel + `<button type="submit" form="${form}" class="button primary">${label}</button>`;
}

export function classEditor(group, note) {
  const editing = Boolean(group);
  return {
    title: editing ? '编辑班级' : '创建班级',
    body: `<form id="class-editor" class="stacked-form class-editor">
      <p class="drawer-hint">可从已有学生中选择成员。新加入的学生会调整到本班级。</p>
      <label><span class="required-label">班级名称</span><input name="name" maxlength="40" required value="${esc(group?.name)}" placeholder="例如：初中英语基础班"></label>
      ${noteEditor(note)}
      <div class="student-picker">
        <label for="member-query">添加学生</label>
        <input type="search" id="member-query" autocomplete="off" placeholder="搜索已有学生姓名或账号">
        <div id="member-options" hidden></div>
        <div id="selected-members"></div>
      </div>
    </form>`,
    footer: submit('class-editor', editing ? '保存修改' : '创建班级'),
  };
}

export function memberPicker(data, selected, query = '') {
  const find = query.trim().normalize('NFKC').toLowerCase();
  const names = roster(data);
  const choices = names.filter(student => !selected.has(student.id)
    && (student.name + ' ' + student.account).normalize('NFKC').toLowerCase().includes(find)).slice(0, 12);
  const chosen = names.filter(student => selected.has(student.id));
  return {
    options: choices.length ? `<ul class="member-options">${choices.map(student =>
      `<li><button type="button" data-pick="${esc(student.id)}"><strong>${esc(student.name)}</strong>
       <span>${esc(student.account || '—')}</span></button></li>`).join('')}</ul>`
      : '<p class="muted member-empty">没有匹配的可选学生。</p>',
    chips: `<div class="member-caption"><span>已选择 ${chosen.length} 名学生</span>${chosen.length
      ? '<button type="button" class="text-action" data-clear-members>清空全部</button>' : ''}</div>
      <div class="member-chips">${chosen.map(student =>
        `<button type="button" data-unpick="${esc(student.id)}" aria-label="移除${esc(student.name)}">${esc(student.name)} <span aria-hidden="true">×</span></button>`
      ).join('')}</div>`,
  };
}

function options(choices, current, placeholder) {
  return `<option value="">${placeholder}</option>` + choices.map(([value, title]) =>
    `<option value="${esc(value)}"${value === current ? ' selected' : ''}>${esc(title)}</option>`).join('');
}

export function studentEditor(data, student, note, selectedClass) {
  const editing = Boolean(student);
  const cloud = Boolean(globalThis.LaokSession.cloud());
  const classId = student?.classId || (student ? studentClasses(data, student)[0]?.id : selectedClass);
  const hint = editing ? '密码留空表示保留原密码。' : cloud
    ? '创建后，将账号和密码交给学生。学生可在手机或电脑上登录。' : '创建本浏览器可使用的演示账号。';
  return {
    title: editing ? '编辑学生资料' : '添加学生',
    body: `<p class="drawer-hint">${hint}</p>
      <form id="student-editor" class="student-editor" autocomplete="off">
        <label><span class="required-label">学生账号</span><input name="account" maxlength="40" required value="${esc(student?.account)}" placeholder="请输入学生账号"></label>
        <label><span class="${editing ? '' : 'required-label'}">登录密码</span><input name="password" type="password" minlength="6" maxlength="64"
          autocomplete="new-password" ${editing ? '' : 'required'} placeholder="${editing ? '留空保持不变' : '请输入 6 到 64 位密码'}"></label>
        <label><span class="required-label">姓名</span><input name="name" maxlength="30" required value="${esc(student?.name)}" placeholder="请输入学生姓名"></label>
        <label><span>年龄</span><input type="number" name="age" min="1" max="120" step="1" value="${esc(student?.age)}" placeholder="选填"></label>
        <label><span id="student-gender-label">性别</span><select name="gender" aria-labelledby="student-gender-label">
          ${options(genders.map(value => [value, value]), student?.gender, '请选择性别（选填）')}</select></label>
        <label><span id="student-grade-label">在校年级</span><select name="grade" aria-labelledby="student-grade-label">
          ${options(grades.map(value => [value, value]), student?.grade, '请选择在校年级（选填）')}</select></label>
        <label><span id="student-class-label">所属班级</span><select name="classId" aria-labelledby="student-class-label">
          ${options(data.classes.map(group => [group.id, group.name]), classId, '未加入班级')}</select></label>
        <label><span>创建时间</span><input type="date" name="createdOn" required value="${esc(student?.createdOn || dateKey())}"></label>
        <div class="expiry-field"><label><span>到期时间</span><input type="date" name="expiresOn" value="${esc(student?.expiresOn)}"></label>
          <button type="button" class="button quiet" data-thirty-days>30 天</button></div>
        ${noteEditor(note)}
      </form>`,
    footer: submit('student-editor', editing ? '保存修改' : '创建学生账号'),
  };
}

export function studentDetails(data, student, note) {
  const groups = studentClasses(data, student);
  const values = [
    ['学生账号', student.account], ['姓名', student.name], ['年龄', student.age ? `${student.age} 岁` : ''],
    ['性别', student.gender], ['在校年级', student.grade], ['所属班级', groups.map(group => group.name).join('、') || '未加入班级'],
    ['创建时间', student.createdOn], ['到期时间', student.expiresOn],
  ];
  return {
    title: '学生详细资料',
    body: `<div class="profile-hero">${studentAvatar(student)}<div><strong>${esc(student.name)}</strong>
      <span>账号：${esc(student.account || '—')}</span></div></div>
      <dl class="student-details">${values.map(([label, value]) =>
        `<div><dt>${label}</dt><dd>${esc(value || '—')}</dd></div>`).join('')}
        <div><dt>账号状态</dt><dd>${accountBadge(student)}</dd></div></dl>
      <section class="note-preview"><h3>自定义备注 <small>仅教师可见</small></h3>
        <p>${esc(note || '暂无备注')}</p></section>`,
    footer: `<button type="button" class="button delete-outline" data-delete-student>删除学员</button>
      <button type="button" class="button primary" data-edit-student>编辑学生资料</button>`,
  };
}

export function applicationDrawer(data, pending) {
  return {
    title: '待审核申请',
    body: `${pending.length ? `<ul class="request-list">${pending.map(row => {
      const name = data.students.find(student => student.id === row.studentId)?.name || '学生';
      const group = data.classes.find(item => item.id === row.classId);
      return `<li class="request"><div><strong>${esc(name)}</strong>
        <span>${esc(group?.name)} · ${esc(row.date)}</span></div>
        <div class="request-actions"><button type="button" class="button success" data-review="${esc(row.id)}"
          aria-label="通过${esc(name)}的申请">通过</button>
          <button type="button" class="button danger" data-review="${esc(row.id)}" data-reject
          aria-label="拒绝${esc(name)}的申请">拒绝</button></div></li>`;
    }).join('')}</ul>` : empty('当前没有待审核申请。')}
      <div class="invite-summary"><h3>班级邀请码</h3>
      ${data.classes.map(group => `<p>${esc(group.name)} <code>${esc(group.code)}</code></p>`).join('')}</div>`,
    footer: '<button type="button" class="button quiet" data-close-drawer>关闭</button>',
  };
}
