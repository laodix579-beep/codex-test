/* Shared by the Pages modules and the cached student app. */
(() => {
  'use strict';
  const storeKey = 'laok-mvp:v1';
  const roleKey = 'laok-mvp:role';
  const studentKey = 'laok-mvp:student-id';
  const demoStudentId = 'demo-student';

  function dateKey(offset = 0, base = new Date()) {
    const date = new Date(base);
    date.setDate(date.getDate() + offset);
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0')].join('-');
  }

  function accountStatus(student) {
    const expiry = student.expiresOn;
    if (!expiry) return 'normal';
    if (expiry < dateKey()) return 'expired';
    return expiry <= dateKey(7) ? 'expiring' : 'normal';
  }

  function savedStudent() {
    try {
      if (sessionStorage.getItem(roleKey) !== 'student') return null;
      const id = sessionStorage.getItem(studentKey) || demoStudentId;
      if (id === demoStudentId) return { id, managed: false };
      const data = JSON.parse(localStorage.getItem(storeKey));
      const record = data?.students.find(row => row.id === id);
      if (!record?.credential || record.archivedAt || accountStatus(record) === 'expired') return null;
      const classes = data.classes.filter(group => group.id === record.classId
        || data.applications.some(row => row.classId === group.id && row.studentId === id && row.status === 'approved'));
      return {
        id, managed: true, name: record.name, grade: record.grade || '', account: record.account,
        age: record.age, gender: record.gender, classes: classes.map(group => group.name),
      };
    } catch {
      return null;
    }
  }

  function role() {
    try {
      if (sessionStorage.getItem(roleKey) === 'teacher') return 'teacher';
      return savedStudent() ? 'student' : null;
    } catch {
      return null;
    }
  }

  function start(role, id = demoStudentId) {
    if (role === 'student') sessionStorage.setItem(studentKey, id);
    else sessionStorage.removeItem(studentKey);
    sessionStorage.setItem(roleKey, role);
  }

  function clear() {
    sessionStorage.removeItem(roleKey);
    sessionStorage.removeItem(studentKey);
  }

  globalThis.LaokSession = Object.freeze({
    storeKey, demoStudentId, dateKey, accountStatus, student: savedStudent, role, start, clear,
  });
})();
