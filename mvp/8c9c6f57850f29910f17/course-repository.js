import { scopes } from './catalog.js';
import { buildHomework, grade, priceExam } from './paper.js';
import { byId, canAsk, examModes, isAnswered, matchesScope, shuffle, typeOf, types } from './questions.js';
import { activeStudents, members, newId, read, roster, studentClasses, update } from './store.js';
import { allowedTask, learnerData, taskStatus } from './student-courses.js';

export { learnerData, taskStatus } from './student-courses.js';

const owner = 'demo-teacher';
const session = globalThis.LaokSession;
const blank = () => ({ tasks: [], attempts: [], drafts: [] });
const courses = data => data.coursework || blank();
const writable = data => data.coursework ||= blank();

function actor(role) {
  if (session.role() !== role) throw new Error('请先进入对应的演示身份。');
  return role === 'teacher' ? owner : session.student().id;
}

const teacherWrite = change => update(data => {
  actor('teacher');
  return change(data, writable(data));
});

export function teacherData() {
  actor('teacher');
  const data = read();
  const work = courses(data);
  const tasks = work.tasks.filter(task => task.owner === owner);
  const taskIds = new Set(tasks.map(task => task.id));
  return {
    data, tasks, attempts: work.attempts.filter(attempt => taskIds.has(attempt.taskId)),
    drafts: work.drafts.filter(draft => draft.owner === owner),
  };
}

export function audienceFor(data, selection) {
  if (selection === 'all') {
    return { label: '全部班级', students: members(data), classes: data.classes.map(group => group.id) };
  }
  const [kind, id] = selection.split(':');
  if (kind === 'class') {
    const group = data.classes.find(row => row.id === id);
    if (group) return { label: group.name, students: members(data, id), classes: [id] };
  }
  if (kind === 'student') {
    const student = roster(data).find(row => row.id === id);
    if (student) return { label: `指定学生 · ${student.name}`, students: [student], classes: [] };
  }
  return { label: '请选择发布对象', students: [], classes: [] };
}

function allowed(data, task, studentId) {
  const student = activeStudents(data).find(row => row.id === studentId);
  return Boolean(student && allowedTask(task, studentId, studentClasses(data, student)));
}

export function saveDraft(kind, form) {
  return teacherWrite((_data, work) => {
    const id = form.id || newId();
    const index = work.drafts.findIndex(row => row.id === id && row.owner === owner);
    const record = { id, kind, owner, updatedAt: Date.now(), form: { ...form, id } };
    if (index >= 0) work.drafts[index] = record;
    else work.drafts.unshift(record);
    return id;
  });
}

function checkedPaper(draft) {
  const { packet, distribution, scope, strategy } = draft;
  if (!packet?.questions?.length) throw new Error('请先完成组卷。');
  const ids = new Set(packet.questions.map(question => question.wordId));
  const groups = Object.keys(types);
  const correctRange = packet.randomIds.every(id => byId.has(id) && matchesScope(byId.get(id), scope));
  const manual = strategy === 'random' ? [] : [...new Set(draft.selected)];
  const random = strategy === 'manual' ? 0 : Number(draft.randomCount);
  if (ids.size !== packet.questions.length || !correctRange || packet.manualIds.join() !== manual.join()
    || packet.randomIds.length !== random || ids.size !== manual.length + random
    || [...manual, ...packet.randomIds].some(id => !ids.has(id))
    || groups.some(type => packet.questions.filter(row => typeOf(row.mode) === type).length !== Number(distribution[type] || 0))
    || packet.questions.some(question => !examModes.includes(question.mode) || !canAsk(byId.get(question.wordId), question.mode))) {
    throw new Error('试卷与当前组卷设置不一致，请返回重新组卷。');
  }
  return packet.questions;
}

export function publishTask(kind, form) {
  return teacherWrite((data, work) => {
    const audience = audienceFor(data, form.audience);
    const title = form.title.trim();
    const now = Date.now();
    const isExam = kind === 'exam';
    const startAt = isExam ? Date.parse(form.start) : now;
    const dueAt = Date.parse(form.due);
    if (!title || title.length > 80 || !audience.students.length) throw new Error('请填写名称并选择有学生的发布对象。');
    if (!Number.isFinite(startAt) || !Number.isFinite(dueAt) || dueAt <= startAt || dueAt <= now) {
      throw new Error('截止时间必须晚于开始时间和当前时间。');
    }
    let rules;
    let questions;
    let goal;
    if (isExam) {
      const attempts = Number(form.attempts);
      const minutes = form.timed ? Number(form.minutes) : 0;
      if (!Number.isSafeInteger(attempts) || attempts < 1
        || (form.timed && (!Number.isSafeInteger(minutes) || minutes < 1))) {
        throw new Error('请填写有效的考试次数和限时时长。');
      }
      const scored = priceExam(checkedPaper(form), form.scores, form.pass);
      questions = scored.questions;
      rules = {
        attempts, minutes, maximum: scored.maximum, minimum: scored.minimum, totals: scored.totals,
        timed: form.timed, autoSubmit: form.autoSubmit, shuffleQuestions: form.shuffleQuestions,
        shuffleChoices: form.shuffleChoices, immediate: form.immediate, showAnswers: form.showAnswers,
      };
    } else {
      goal = Number(form.goal);
      questions = buildHomework(form.selected, form.modes, goal);
      rules = { attempts: 1, maximum: questions.length * 100, immediate: true, showAnswers: true };
    }
    const scopeIds = [...new Set(questions.map(question => byId.get(question.wordId)?.subcategoryId))];
    const scopeLabel = scopeIds.map(id => scopes.get(id)?.name).filter(Boolean).join('、');
    const entry = {
      id: newId(), owner, kind, title, audience: audience.label, classIds: audience.classes,
      recipients: audience.students.map(student => ({ id: student.id, name: student.name,
        classIds: studentClasses(data, student).map(group => group.id) })),
      scope: scopeLabel || '所选词汇', description: form.description.trim().slice(0, 200),
      publishedAt: now, startAt, dueAt, questions, rules, goal,
    };
    work.tasks.unshift(entry);
    work.drafts = work.drafts.filter(draft => draft.id !== form.id || draft.owner !== owner || draft.kind !== kind);
    return entry;
  });
}

function attemptEnd(task, startedAt) {
  return task.rules.timed ? Math.min(task.dueAt, startedAt + task.rules.minutes * 60000) : task.dueAt;
}

function finalise(task, attempt, now, automatic = false) {
  const result = grade(task.questions, attempt.answers);
  attempt.submittedAt = automatic ? attempt.endsAt : now;
  attempt.elapsed = Math.max(0, Math.min(attempt.endsAt, now) - attempt.startedAt);
  attempt.result = result;
  attempt.automatic = automatic;
  return attempt;
}

export async function settleExpired() {
  const role = session.role();
  if (role !== 'student' && role !== 'teacher') return false;
  const snapshot = role === 'teacher' ? teacherData() : learnerData();
  const seen = new Map(snapshot.tasks.map(task => [task.id, task]));
  if (!snapshot.attempts.some(row => !row.submittedAt && row.endsAt <= Date.now() && seen.get(row.taskId)?.rules.autoSubmit)) {
    return false;
  }
  return update((data) => {
    const id = actor(role);
    const work = courses(data);
    const now = Date.now();
    let changed = false;
    for (const attempt of work.attempts) {
      if (attempt.submittedAt || attempt.endsAt > now) continue;
      const task = work.tasks.find(row => row.id === attempt.taskId && row.rules.autoSubmit);
      if (!task || (role === 'teacher' ? task.owner !== id : attempt.studentId !== id || !allowed(data, task, id))) continue;
      finalise(task, attempt, now, true);
      changed = true;
    }
    return changed;
  });
}

function studentWrite(taskId, change) {
  return update(data => {
    const studentId = actor('student');
    const work = writable(data);
    const task = work.tasks.find(row => row.id === taskId && allowed(data, row, studentId));
    if (!task) throw new Error('这个任务未发布给当前学生。');
    return change(task, work, studentId);
  });
}

export function startAttempt(taskId, acknowledged = false) {
  return studentWrite(taskId, (task, work, studentId) => {
    if (task.kind === 'exam' && !acknowledged) throw new Error('请先阅读并勾选考试规则。');
    const now = Date.now();
    const own = work.attempts.filter(row => row.taskId === task.id && row.studentId === studentId);
    const open = own.find(row => !row.submittedAt);
    if (open) {
      if (task.rules.autoSubmit && open.endsAt <= now) finalise(task, open, now, true);
      return open;
    }
    if (taskStatus(task) !== '进行中') throw new Error('当前不在任务答题时间内。');
    if (own.length >= task.rules.attempts) throw new Error('已用完提交次数。');
    const ids = task.questions.map(question => question.id);
    const item = {
      id: newId(), studentId, taskId, startedAt: now, endsAt: attemptEnd(task, now),
      order: task.rules.shuffleQuestions ? shuffle(ids) : ids,
      optionOrder: task.rules.shuffleChoices ? Object.fromEntries(task.questions.filter(q => q.options.length).map(q =>
        [q.id, shuffle(q.options.map(option => option.label))])) : {},
      index: 0, answers: {}, marked: [],
    };
    work.attempts.push(item);
    return item;
  });
}

export function patchAttempt(taskId, attemptId, change) {
  return studentWrite(taskId, (task, work, studentId) => {
    const attempt = work.attempts.find(row => row.taskId === taskId && row.id === attemptId && row.studentId === studentId);
    if (!attempt || attempt.submittedAt) throw new Error('本次答题已结束。');
    if (Date.now() >= attempt.endsAt) throw new Error('答题时间已到，已保存的答案可以交卷。');
    if (change.answer) {
      const { id, value } = change.answer;
      const question = task.questions.find(row => row.id === id);
      if (!question || typeof value !== 'string' || value.length > 160
        || (question.options.length && value && !question.options.some(option => option.label === value))) {
        throw new Error('此答案无效。');
      }
      attempt.answers[id] = value;
    }
    if (Number.isInteger(change.index) && change.index >= 0 && change.index < attempt.order.length) {
      attempt.index = change.index;
    }
    if (attempt.order.includes(change.mark)) {
      attempt.marked = attempt.marked.includes(change.mark)
        ? attempt.marked.filter(id => id !== change.mark) : [...attempt.marked, change.mark];
    }
    return attempt;
  });
}

export function submitAttempt(taskId, attemptId) {
  return studentWrite(taskId, (task, work, studentId) => {
    const attempt = work.attempts.find(row => row.id === attemptId && row.taskId === taskId && row.studentId === studentId);
    if (!attempt) throw new Error('找不到本次答题。');
    if (attempt.submittedAt) return attempt;
    const now = Date.now();
    if (task.kind === 'homework' && (now >= attempt.endsAt || task.questions.some(q => !isAnswered(attempt.answers[q.id])))) {
      throw new Error(now >= attempt.endsAt ? '作业已截止。' : '请完成所有作业题目。');
    }
    return finalise(task, attempt, now, Boolean(task.rules.autoSubmit && now >= attempt.endsAt));
  });
}

export function releaseResults(taskId) {
  return teacherWrite((_data, work) => {
    const task = work.tasks.find(row => row.id === taskId && row.owner === owner && row.kind === 'exam');
    if (!task) throw new Error('找不到试卷。');
    task.releasedAt = Date.now();
  });
}

export function saveExamComment(taskId, attemptId, text) {
  return teacherWrite((_data, work) => {
    const task = work.tasks.find(row => row.id === taskId && row.owner === owner && row.kind === 'exam');
    const attempt = work.attempts.find(row => row.taskId === taskId && row.id === attemptId && row.submittedAt);
    if (!task || !attempt) throw new Error('找不到学生的交卷记录。');
    const comment = text.trim();
    if (comment.length > 300) throw new Error('评语最多 300 字。');
    attempt.teacherComment = comment;
    return comment;
  });
}
