import { editStudyRoom, studyRoom } from './study-room-data.js';
import { practiceModes } from './questions.js';

export const studyGoal = (data, studentId) => studyRoom(data, studentId).goal || { minutes: 0, packs: {} };

export function formatStudyTime(ms) {
  const seconds = Math.max(0, Math.floor((ms || 0) / 1000));
  const minutes = Math.floor(seconds / 60);
  if (!minutes) return `${seconds} 秒`;
  return `${minutes} 分 ${String(seconds % 60).padStart(2, '0')} 秒`;
}

export function nextStudyMode(target, eligible = target.modes) {
  const completed = Math.min(...eligible.map(mode => target.counts[mode]));
  return eligible.find(mode => target.counts[mode] === completed);
}

export function dailyStudy(data, studentId, day = globalThis.LaokSession.dateKey()) {
  const goal = studyGoal(data, studentId);
  const records = Object.values(studyRoom(data, studentId).activity || {})
    .filter(record => record.day === day).sort((a, b) => b.at - a.at);
  const byMode = Object.fromEntries(practiceModes.map(mode => [mode, []]));
  for (const record of records) {
    for (const row of record.stats) byMode[row.mode]?.push({ ...row, at: record.at });
  }
  const ms = Object.values(byMode).flat().reduce((total, row) => total + row.ms, 0);
  const packs = Object.entries(goal.packs).map(([id, target]) => {
    const counts = Object.fromEntries(target.modes.map(mode => [mode,
      records.filter(record => record.credit?.[id]?.includes(mode)).length]));
    return { id, ...target, counts, completed: Math.min(target.rounds, ...Object.values(counts)) };
  });
  const rounds = packs.reduce((total, pack) => total + pack.rounds, 0);
  const completed = packs.reduce((total, pack) => total + pack.completed, 0);
  const hasGoal = Boolean(rounds || goal.minutes);
  return { goal, byMode, ms, packs, rounds, completed, hasGoal,
    done: Boolean(studyRoom(data, studentId).checkedIn?.[day]) || (hasGoal && completed >= rounds && ms >= goal.minutes * 60000) };
}

export function completeDailyCheckIn(data, studentId, day) {
  if (dailyStudy(data, studentId, day).done) {
    const room = editStudyRoom(data, studentId);
    (room.checkedIn ||= {})[day] ||= Date.now();
  }
}
