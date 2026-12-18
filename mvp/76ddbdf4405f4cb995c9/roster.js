import {
  accountStatus, dateKey, inviteCode, members, newId, pendingApplications, read, roster, studentClasses, update,
} from './store.js';
import { changeCloudPassword, cloudActive } from './sync.js';

const session = globalThis.LaokSession;
export const grades = [
  '幼儿园', '一年级', '二年级', '三年级', '四年级', '五年级', '六年级',
  '初一', '初二', '初三', '高一', '高二', '高三', '大学', '成人学习',
];
export const genders = ['男', '女'];

export const accountLabel = { normal: '正常', expiring: '即将到期', expired: '已到期' };

const teacherUpdate = change => update(data => {
  if (session.role() !== 'teacher') throw new Error('请以教师演示身份进入。');
  return change(data);
});

function groupById(data, id) {
  const group = data.classes.find(item => item.id === id);
  if (!group) throw new Error('该班级已不存在。');
  return group;
}

function studentById(data, id) {
  const student = roster(data).find(item => item.id === id);
  if (!student) throw new Error('该学员已不在当前名单中。');
  return student;
}

function editMembership(data, student, classId) {
  data.applications = data.applications.filter(row =>
    row.studentId !== student.id || row.status !== 'approved' || row.classId === classId);
  student.classId = classId || null;
  student.owned = true;
  const application = data.applications.find(row => row.studentId === student.id && row.classId === classId);
  if (application) application.status = 'approved';
}

export function saveClass(id, name, selectedIds) {
  return teacherUpdate(data => {
    if (!name || name.length > 40) throw new Error('请填写 40 字以内的班级名称。');
    if (data.classes.some(group => group.id !== id && group.name === name)) throw new Error('已有同名班级。');
    const group = id ? groupById(data, id) : {
      id: newId(), code: inviteCode(data.classes), teacher: '李老师',
    };
    const selected = new Set(selectedIds);
    selected.forEach(studentId => studentById(data, studentId));
    const current = members(data, group.id);
    const existing = new Set(current.map(student => student.id));
    for (const student of current) {
      if (selected.has(student.id)) continue;
      if (student.classId === group.id) student.classId = null;
      student.owned = true;
      data.applications = data.applications.filter(row =>
        row.studentId !== student.id || row.classId !== group.id || row.status !== 'approved');
    }
    for (const student of data.students) {
      if (selected.has(student.id) && !existing.has(student.id)) editMembership(data, student, group.id);
    }
    group.name = name;
    if (!id) data.classes.push(group);
    return group.id;
  });
}

export function disbandClass(id) {
  return teacherUpdate(data => {
    groupById(data, id);
    for (const student of data.students) {
      if (student.classId === id) {
        student.classId = null;
        student.owned = true;
      }
      if (data.applications.some(row => row.classId === id && row.studentId === student.id && row.status === 'approved')) {
        student.owned = true;
      }
    }
    data.classes = data.classes.filter(group => group.id !== id);
    data.applications = data.applications.filter(row => row.classId !== id);
  });
}

export function reviewApplication(id, approved) {
  return teacherUpdate(data => {
    const row = pendingApplications(data).find(item => item.id === id);
    if (!row) throw new Error('这条申请已处理。');
    row.status = approved ? 'approved' : 'rejected';
    if (approved) data.students.find(student => student.id === row.studentId).owned = true;
  });
}

const accountKey = account => account.trim().normalize('NFKC').toLowerCase();
const validDate = date => /^\d{4}-\d{2}-\d{2}$/.test(date) && dateKey(0, new Date(date + 'T12:00:00')) === date;
const toHex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');

async function passwordHash(password, salt) {
  if (!crypto.subtle) throw new Error('请通过 HTTPS 或本机地址体验学生账号。');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const saltBytes = Uint8Array.from(salt.match(/../g), hex => parseInt(hex, 16));
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', iterations: 210000, salt: saltBytes,
  }, key, 256);
  return toHex(new Uint8Array(bits));
}

export async function saveStudent(id, fields, password) {
  const { classId, account, name, age, gender, grade, createdOn, expiresOn } = fields;
  if (!account || account.length > 40 || !name || name.length > 30) throw new Error('请填写账号和姓名。');
  if ((!id && !password) || (password && (password.length < 6 || password.length > 64))) {
    throw new Error('请输入 6 到 64 位演示密码。');
  }
  if (age !== null && (!Number.isInteger(age) || age < 1 || age > 120)) throw new Error('请输入有效年龄。');
  if ((grade && !grades.includes(grade)) || (gender && !genders.includes(gender))) throw new Error('请检查年级和性别。');
  if (!validDate(createdOn) || (expiresOn && (!validDate(expiresOn) || expiresOn < createdOn))) {
    throw new Error('到期日期不能早于创建日期。');
  }
  let credential;
  if (password) {
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    credential = { salt, hash: await passwordHash(password, salt) };
  }
  return teacherUpdate(data => {
    if (data.students.some(student => student.id !== id && accountKey(student.account || '') === accountKey(account))) {
      throw new Error('该学生账号已存在。');
    }
    if (classId) groupById(data, classId);
    const student = id ? studentById(data, id) : { id: newId(), days: {}, owned: true };
    const previous = student.classId || studentClasses(data, student)[0]?.id || '';
    if (!id || previous !== classId) editMembership(data, student, classId);
    Object.assign(student, { account, name, age, gender, grade, createdOn, expiresOn });
    if (credential) student.credential = credential;
    if (!id) data.students.push(student);
    return student.id;
  });
}

export function archiveStudent(id) {
  return teacherUpdate(data => {
    studentById(data, id).archivedAt = new Date().toISOString();
  });
}

export async function signInStudent(account, password) {
  if (password.length < 6 || password.length > 64) throw new Error('账号或密码不正确。');
  const student = read().students.find(row => accountKey(row.account || '') === accountKey(account));
  const verifier = student?.credential;
  if (!verifier || student.archivedAt || await passwordHash(password, verifier.salt) !== verifier.hash) {
    throw new Error('账号或密码不正确。');
  }
  const active = read().students.find(row => row.id === student.id);
  if (!active || active.archivedAt || active.credential?.hash !== verifier.hash) throw new Error('账号或密码不正确。');
  if (accountStatus(active) === 'expired') throw new Error('此演示账号已到期，请联系教师。');
  session.start('student', active.id);
}

export async function changeOwnPassword(current, replacement) {
  const identity = session.student();
  if (!identity?.managed) throw new Error('请先登录教师创建的学生账号。');
  if (replacement.length < 6 || replacement.length > 64) throw new Error('请输入 6 到 64 位新密码。');
  if (current === replacement) throw new Error('新密码需要与当前密码不同。');
  if (cloudActive()) return changeCloudPassword(current, replacement);
  const previous = read().students.find(row => row.id === identity.id)?.credential;
  if (!previous || await passwordHash(current, previous.salt) !== previous.hash) throw new Error('当前密码不正确。');
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await passwordHash(replacement, salt);
  return update(data => {
    const record = data.students.find(row => row.id === identity.id);
    if (session.student()?.id !== identity.id || record?.credential?.hash !== previous.hash) {
      throw new Error('账号已变更，请重新登录。');
    }
    record.credential = { salt, hash };
  });
}
