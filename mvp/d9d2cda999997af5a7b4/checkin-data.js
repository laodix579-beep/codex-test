import { packPracticeItems } from './practice-items.js';
import { practiceModes } from './questions.js';

function studyGoal(saved = {}) {
  const minutes = saved.minutes || 0;
  if (Array.isArray(saved.modes)) {
    return { minutes, rounds: saved.rounds || 1, modes: practiceModes.filter(mode => saved.modes.includes(mode)) };
  }
  const packs = Object.values(saved.packs || {});
  return { minutes, rounds: packs.reduce((rounds, pack) => Math.max(rounds, pack.rounds || 1), 1),
    modes: practiceModes.filter(mode => packs.some(pack => pack.modes?.includes(mode))) };
}

export function formatStudyTime(ms) {
  const seconds = Math.max(0, Math.floor((ms || 0) / 1000));
  const minutes = Math.floor(seconds / 60);
  if (!minutes) return `${seconds} 秒`;
  return `${minutes} 分 ${String(seconds % 60).padStart(2, '0')} 秒`;
}

export function nextStudyTask(summary) {
  const target = summary.packs.find(pack => pack.completed < pack.rounds);
  if (!target) return null;
  return { target, mode: target.modes.find(mode => target.counts[mode] === target.completed) };
}

export function dailyStudy(room, activePacks, day = globalThis.LaokSession.dateKey()) {
  const goal = studyGoal(room.goal || {});
  const records = Object.values(room.activity || {})
    .filter(record => record.day === day).sort((a, b) => b.at - a.at);
  const byMode = Object.fromEntries(practiceModes.map(mode => [mode, []]));
  for (const record of records) {
    for (const row of record.stats) byMode[row.mode]?.push({ ...row, at: record.at });
  }
  const ms = Object.values(byMode).flat().reduce((total, row) => total + row.ms, 0);
  const packs = activePacks.flatMap(pack => {
    const modes = goal.modes.filter(mode => packPracticeItems(pack, mode).length);
    if (!modes.length) return [];
    const counts = Object.fromEntries(modes.map(mode => [mode,
      records.filter(record => record.credit?.[pack.id]?.includes(mode)).length]));
    return [{ id: pack.id, title: pack.packTitle, modes, counts, rounds: goal.rounds,
      completed: Math.min(goal.rounds, ...Object.values(counts)) }];
  });
  const rounds = packs.length * goal.rounds;
  const completed = packs.reduce((total, pack) => total + pack.completed, 0);
  const hasGoal = Boolean(goal.modes.length || goal.minutes);
  const waitingForPacks = Boolean(goal.modes.length && !packs.length);
  const done = day === globalThis.LaokSession.dateKey()
    ? hasGoal && !waitingForPacks && completed >= rounds && ms >= goal.minutes * 60000
    : Boolean(room.checkedIn?.[day]);
  return { goal, byMode, ms, packs, rounds, completed, activeCount: activePacks.length, hasGoal, waitingForPacks, done };
}

export function completeDailyCheckIn(room, activePacks, day = globalThis.LaokSession.dateKey()) {
  if (room.goal && dailyStudy(room, activePacks, day).done) {
    (room.checkedIn ||= {})[day] ||= Date.now();
  }
}
