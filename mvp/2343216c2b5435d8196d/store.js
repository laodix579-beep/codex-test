import './session.js';
import { changeCloud, cloudActive, cloudData, openCloud, watchCloud } from './sync.js';
import { installTeachingMaterials } from './teaching-materials.js';

await openCloud();

export const { storeKey, demoStudentId, dateKey, accountStatus } = globalThis.LaokSession;
export const exampleCode = 'LK3826';
export const checkInGoal = { minutes: 15, words: 12 };

export const weekDates = () => Array.from({ length: 7 }, (_, index) => dateKey(index - 6));

function seed() {
  const students = [
    ['xiaoyu', '王小雨', 'class-32', [[11, 13], [16, 14], [17, 16], [13, 11], [18, 15], [22, 17], [20, 16]]],
    ['yihang', '李一航', 'class-32', [[9, 7], [12, 9], [18, 12], [15, 12], [19, 14], [15, 13], [18, 14]]],
    ['tiantian', '赵甜甜', 'class-32', [[0, 0], [10, 6], [13, 10], [16, 12], [14, 8], [18, 12], [10, 14]]],
    ['chenxi', '陈子熙', 'class-41', [[21, 15], [14, 10], [19, 15], [16, 13], [19, 17], [24, 18], [19, 15]]],
    ['zihan', '刘子涵', 'class-41', [[5, 3], [13, 10], [15, 12], [8, 9], [17, 15], [15, 11], [16, 9]]],
    ['haoyu', '周浩宇', 'class-53', [[16, 13], [12, 9], [0, 0], [17, 12], [18, 14], [20, 16], [17, 13]]],
    ['keke', '林可', null, []],
    ['guoguo', '陈果', null, []],
    [demoStudentId, '演示学生', null, []],
  ];
  const dates = weekDates();
  return {
    version: 1,
    classes: [
      { id: 'class-32', name: '三年二班', code: exampleCode, teacher: '李老师' },
      { id: 'class-41', name: '四年一班', code: 'LK4108', teacher: '李老师' },
      { id: 'class-53', name: '五年三班', code: 'LK5320', teacher: '李老师' },
    ],
    students: students.map(([id, name, classId, log]) => ({
      id, name, classId,
      days: Object.fromEntries(log.map(([minutes, words], index) => [dates[index], { minutes, words }])),
    })),
    applications: [
      { id: 'pending-keke', studentId: 'keke', classId: 'class-32', status: 'pending', date: dateKey(-1) },
      { id: 'pending-guoguo', studentId: 'guoguo', classId: 'class-41', status: 'pending', date: dateKey() },
    ],
    assignments: [
      {
        id: 'sample-assignment', title: '三年级英语上册 · Unit 1', classId: 'class-32', scope: 'minjiao-g3-upper-2024-unit-1',
        deadline: dateKey(4), goal: 12, completed: ['xiaoyu', 'yihang'],
      },
    ],
    preferences: { applications: true, assignments: true, progress: false },
  };
}

export function read() {
  return cloudActive() ? withRosterFields(cloudData()) : readLocal();
}

export function readLocal() {
  try {
    const raw = localStorage.getItem(storeKey);
    const data = raw === null ? seed() : JSON.parse(raw);
    if (data.version !== 1 || !Array.isArray(data.classes) || !Array.isArray(data.students)
      || !Array.isArray(data.applications) || !Array.isArray(data.assignments) || !data.preferences) {
      throw new Error('Invalid demo data');
    }
    if (installTeachingMaterials(data)) localStorage.setItem(storeKey, JSON.stringify(data));
    return withRosterFields(data);
  } catch {
    throw new Error('无法读取演示数据。请检查浏览器是否允许使用本地存储。');
  }
}

function withRosterFields(data) {
  const samples = ['xiaoyu', 'yihang', 'tiantian', 'chenxi', 'zihan', 'haoyu'];
  const approved = new Set(data.applications.filter(row => row.status === 'approved').map(row => row.studentId));
  data.students = data.students.map(student => {
    const index = samples.indexOf(student.id);
    const sampleDay = Object.keys(student.days ?? {}).at(-1);
    const base = sampleDay ? new Date(`${sampleDay}T12:00:00`) : new Date();
    return {
      owned: index >= 0 || Boolean(student.classId) || approved.has(student.id),
      account: index >= 0 ? `LK${3001 + index}` : '',
      grade: index >= 0 ? ['三年级', '三年级', '三年级', '四年级', '四年级', '五年级'][index] : '',
      createdOn: dateKey(-30, base),
      expiresOn: index >= 0 ? dateKey(index === 1 ? 5 : 45, base) : '',
      ...student,
    };
  });
  return data;
}

export async function update(change) {
  if (cloudActive()) return changeCloud(data => change(withRosterFields(data)));
  const write = () => {
    const data = read();
    const result = change(data);
    try {
      localStorage.setItem(storeKey, JSON.stringify(data));
    } catch {
      throw new Error('未能保存此次演示操作，请检查浏览器存储后重试。');
    }
    return result;
  };
  return navigator.locks ? navigator.locks.request(storeKey, write) : write();
}

export function watch(render) {
  if (cloudActive()) { watchCloud(render); return; }
  window.addEventListener('storage', event => {
    if (event.key === storeKey || event.key === null) render();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) render();
  });
}

export function newId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(2)), value =>
    value.toString(36).padStart(7, '0')).join('');
}

export function inviteCode(classes) {
  let code;
  do {
    code = 'LK' + (crypto.getRandomValues(new Uint32Array(1))[0] % 1679616)
      .toString(36).toUpperCase().padStart(4, '0');
  } while (classes.some(group => group.code === code));
  return code;
}

export function members(data, classId = '') {
  return activeStudents(data).filter(student => studentClasses(data, student).some(group => !classId || group.id === classId));
}

export const activeStudents = data => data.students.filter(student => !student.archivedAt);
export const roster = data => activeStudents(data).filter(student => student.owned || studentClasses(data, student).length);

export function pendingApplications(data) {
  const groups = new Set(data.classes.map(group => group.id));
  const students = new Set(activeStudents(data).map(student => student.id));
  return data.applications.filter(row => row.status === 'pending' && groups.has(row.classId) && students.has(row.studentId));
}

export function studentClasses(data, student) {
  return data.classes.filter(group => group.id === student.classId ||
    data.applications.some(row => row.classId === group.id && row.studentId === student.id && row.status === 'approved'));
}

export function daily(student, date) {
  return student.days[date] ?? { minutes: 0, words: 0 };
}

export function checkedIn({ minutes, words }) {
  return minutes >= checkInGoal.minutes && words >= checkInGoal.words;
}

export function totals(student, dates = weekDates()) {
  return dates.reduce((result, day) => {
    const { minutes, words } = daily(student, day);
    result.minutes += minutes;
    result.words += words;
    return result;
  }, { minutes: 0, words: 0 });
}

export const statusLabels = { pending: '等待老师审核', approved: '已通过', rejected: '未通过' };
export const statusTones = { pending: 'amber', approved: 'green', rejected: 'red' };
