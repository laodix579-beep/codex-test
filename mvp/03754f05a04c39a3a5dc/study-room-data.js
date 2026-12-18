import { studentPlans } from './library-data.js';
import { update } from './store.js';

export function appliedPackIds(data, studentId) {
  return new Set(data.appliedStudyPacks?.[studentId] || []);
}

export function setPackApplication(studentId, packId, applied) {
  if (!studentId || globalThis.LaokSession.student()?.id !== studentId) throw new Error('请先进入学生版。');
  return update(data => {
    if (!studentPlans(data, studentId).some(pack => pack.id === packId)) {
      throw new Error('这个自习包已不可用。');
    }
    const ids = appliedPackIds(data, studentId);
    if (applied) ids.add(packId);
    else ids.delete(packId);
    data.appliedStudyPacks ||= {};
    data.appliedStudyPacks[studentId] = [...ids];
  });
}

export const practiceQuestionKey = question => `${question.mode}:${question.wordId}`;

export function practiceFavorites(data, studentId) {
  return data.practiceFavorites?.[studentId] || {};
}

export async function setPracticeFavorite(studentId, question, saved) {
  if (!studentId || globalThis.LaokSession.student()?.id !== studentId) throw new Error('请先登录学生账号。');
  const key = practiceQuestionKey(question);
  return update(data => {
    const favorites = practiceFavorites(data, studentId);
    if (saved === Object.hasOwn(favorites, key)) return false;
    if (saved) {
      data.practiceFavorites ||= {};
      data.practiceFavorites[studentId] = favorites;
      favorites[key] = { question, savedAt: Date.now() };
    } else {
      delete favorites[key];
    }
    return true;
  });
}

export function practiceMistakes(data, studentId) {
  return Object.values(data.practiceMistakes?.[studentId] || {}).sort((a, b) => b.lastAt - a.lastAt);
}

export function addPracticeMistake(data, studentId, question, answer) {
  data.practiceMistakes ||= {};
  const entries = data.practiceMistakes[studentId] ||= {};
  entries[practiceQuestionKey(question)] = { question, answer, lastAt: Date.now() };
}

export function resolvePracticeMistake(data, studentId, question) {
  const entries = data.practiceMistakes?.[studentId];
  const key = practiceQuestionKey(question);
  if (entries?.[key] && entries[key].lastAt === question.mistakeAt) delete entries[key];
}

const resumeKey = studentId => `laok-self-test-resume:${studentId}`;

function resumptions(studentId) {
  try {
    return JSON.parse(sessionStorage.getItem(resumeKey(studentId))) || {};
  } catch {
    return {};
  }
}

export function selfTestResumptions(studentId) {
  return Object.values(resumptions(studentId)).sort((a, b) => b.updatedAt - a.updatedAt);
}

export function saveSelfTestResume(studentId, attempt) {
  try {
    const entries = resumptions(studentId);
    const key = `${attempt.packId}:${attempt.mode}`;
    if (attempt.finished) {
      if (entries[key]?.runId === attempt.runId) delete entries[key];
    } else {
      entries[key] = { ...attempt, updatedAt: Date.now() };
    }
    sessionStorage.setItem(resumeKey(studentId), JSON.stringify(entries));
  } catch {
    // Answers can still be submitted if browser session storage is unavailable.
  }
}
