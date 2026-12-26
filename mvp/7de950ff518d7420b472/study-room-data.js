import { textbookPackId } from './textbook-course.js';
import { studentPlans } from './library-data.js';
import { update } from './store.js';
import { completeDailyCheckIn } from './checkin-data.js';

export function appliedPackIds(data, studentId) {
  const ids = new Set(data.appliedStudyPacks?.[studentId] || []);
  if (studyRoom(data, studentId).textbookCourseApplied !== false) ids.add(textbookPackId);
  return ids;
}

export const studyRoom = (data, studentId) => data.studyRooms?.[studentId] || {};

export function editStudyRoom(data, studentId) {
  return (data.studyRooms ||= {})[studentId] ||= {};
}

export function studyPacks(data, studentId) {
  const room = studyRoom(data, studentId);
  const assigned = studentPlans(data, studentId);
  const active = appliedPackIds(data, studentId);
  const reviewing = new Set(room.reviewing || []);
  const available = assigned.filter(pack => !Object.hasOwn(room.mastered || {}, pack.id));
  const mastered = assigned.filter(pack => Object.hasOwn(room.mastered || {}, pack.id));
  const applied = available.filter(pack => active.has(pack.id));
  return { available, mastered, applied, reviewing, practice: [...applied, ...mastered.filter(pack => reviewing.has(pack.id))] };
}

function refreshDailyCheckIn(data, studentId) {
  const room = studyRoom(data, studentId);
  if (room.goal) completeDailyCheckIn(room, studyPacks(data, studentId).practice);
}

export function setPackApplication(studentId, packId, applied) {
  if (!studentId || globalThis.LaokSession.student()?.id !== studentId) throw new Error('请先进入学生版。');
  return update(data => {
    if (!studyPacks(data, studentId).available.some(pack => pack.id === packId)) {
      throw new Error('这个自习包已不可用。');
    }
    if (packId === textbookPackId) editStudyRoom(data, studentId).textbookCourseApplied = applied;
    const ids = appliedPackIds(data, studentId);
    if (applied) ids.add(packId);
    else ids.delete(packId);
    data.appliedStudyPacks ||= {};
    data.appliedStudyPacks[studentId] = [...ids];
    refreshDailyCheckIn(data, studentId);
  });
}

export function setPackReview(studentId, packId, enabled) {
  if (!studentId || globalThis.LaokSession.student()?.id !== studentId) throw new Error('请先进入学生版。');
  return update(data => {
    const { mastered, reviewing } = studyPacks(data, studentId);
    if (!mastered.some(pack => pack.id === packId)) throw new Error('这个自习包已不可用。');
    if (enabled) reviewing.add(packId);
    else reviewing.delete(packId);
    editStudyRoom(data, studentId).reviewing = [...reviewing];
    refreshDailyCheckIn(data, studentId);
  });
}

export function markPackMastered(data, studentId, packId, run) {
  const room = editStudyRoom(data, studentId);
  (room.mastered ||= {})[packId] = { run, at: Date.now() };
  data.appliedStudyPacks ||= {};
  data.appliedStudyPacks[studentId] = (data.appliedStudyPacks[studentId] || []).filter(id => id !== packId);
  if (packId === textbookPackId) room.textbookCourseApplied = false;
  refreshDailyCheckIn(data, studentId);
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
    const key = `${attempt.packId}:${attempt.fullPack ? 'all' : attempt.mode}`;
    if (attempt.finished) {
      if (entries[key]?.runId === attempt.runId) delete entries[key];
      if (attempt.fullPack) {
        for (const [previousKey, previous] of Object.entries(entries)) {
          if (previous.packId === attempt.packId && !previous.fullPack) delete entries[previousKey];
        }
      }
    } else {
      entries[key] = { ...attempt, updatedAt: Date.now() };
    }
    sessionStorage.setItem(resumeKey(studentId), JSON.stringify(entries));
  } catch {
    // Answers can still be submitted if browser session storage is unavailable.
  }
}
