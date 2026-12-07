import { activeStudents, read, studentClasses } from './store.js';

const session = globalThis.LaokSession;

export function allowedTask(task, studentId, classes) {
  return task.recipients.some(row => row.id === studentId)
    && (!task.classIds.length || classes.some(group => task.classIds.includes(group.id)));
}

export function learnerData() {
  const identity = session.student();
  if (!identity) throw new Error('请先以学生身份登录。');
  const data = read();
  const record = activeStudents(data).find(row => row.id === identity.id);
  if (!record) throw new Error('学生账号不存在。');
  const classes = studentClasses(data, record);
  const student = {
    ...identity, name: record.name, account: record.account, grade: record.grade, age: record.age,
    gender: record.gender, createdOn: record.createdOn, expiresOn: record.expiresOn,
    status: session.accountStatus(record),
  };
  const tasks = (data.coursework?.tasks ?? []).filter(task => allowedTask(task, identity.id, classes));
  const ids = new Set(tasks.map(task => task.id));
  const attempts = (data.coursework?.attempts ?? []).filter(row => row.studentId === identity.id && ids.has(row.taskId));
  return { student, classes, studentId: identity.id, tasks, attempts };
}

export function taskStatus(task, now = Date.now()) {
  if (now < task.startAt) return '未开始';
  if (now >= task.dueAt) return '已结束';
  return '进行中';
}

export function taskAudience(task, classes) {
  const groups = task.classIds.length ? classes.filter(group => task.classIds.includes(group.id)) : classes;
  return {
    className: groups.map(group => group.name).join('、') || '未加入班级',
    teacher: [...new Set(groups.map(group => group.teacher).filter(Boolean))].join('、') || task.teacher || '李老师',
  };
}

export function wordProgress(task, attempt) {
  const pending = new Set();
  const words = new Set();
  for (const question of task.questions) {
    words.add(question.wordId);
    if (!attempt?.answers[question.id]?.trim()) pending.add(question.wordId);
  }
  return { total: words.size, done: words.size - pending.size };
}

export function learnerTasks(snapshot, now = Date.now()) {
  const attemptsByTask = new Map();
  for (const attempt of snapshot.attempts) {
    if (!attemptsByTask.has(attempt.taskId)) attemptsByTask.set(attempt.taskId, []);
    attemptsByTask.get(attempt.taskId).push(attempt);
  }
  const lists = { homework: { pending: [], history: [] }, exam: { pending: [], history: [] } };
  for (const task of snapshot.tasks) {
    const attempts = attemptsByTask.get(task.id) ?? [];
    const active = attempts.find(row => !row.submittedAt);
    const submitted = attempts.filter(row => row.submittedAt).at(-1);
    const canSubmit = task.kind === 'exam' && active && !task.rules.autoSubmit;
    const closed = now >= task.dueAt && !canSubmit;
    const status = closed && !submitted ? '已截止'
      : active ? (now < active.endsAt ? '进行中' : '待交卷')
      : submitted ? (task.kind === 'homework' ? '已完成' : '已提交')
      : task.kind === 'exam' ? '待参加' : '待开始';
    const bucket = submitted || closed ? 'history' : 'pending';
    lists[task.kind][bucket].push({
      task, attempts, active, submitted, status, ...taskAudience(task, snapshot.classes),
    });
  }
  return lists;
}
