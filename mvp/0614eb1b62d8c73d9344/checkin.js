import { $, empty, esc, requireRole, showMessage, url } from './shell.js';
import { read, update, watch } from './store.js';
import { modes, practiceModes } from './questions.js';
import { editStudyRoom, studyPacks, studyRoom } from './study-room-data.js';
import { completeDailyCheckIn, dailyStudy, formatStudyTime, nextStudyTask } from './checkin-data.js';

const content = $('#content');
const studentId = globalThis.LaokSession.student()?.id;
const today = () => globalThis.LaokSession.dateKey();
let day = today();
let editOnLoad = new URLSearchParams(location.search).has('goal');

function goalForm(goal, open) {
  const preview = [goal.modes.length ? `每包 ${goal.rounds} 遍 · ${goal.modes.length} 种模式` : '',
    goal.minutes ? `${goal.minutes} 分钟` : ''].filter(Boolean).join(' · ');
  return `<details class="panel room-checkin-settings" id="daily-goal"${open ? ' open' : ''}>
    <summary><strong>每日计划</strong>${preview ? `<span class="room-plan-preview">${preview}</span>` : ''}</summary>
    <form id="checkin-goal" class="room-plan-form">
      <div class="room-plan-fields">
        <label>每日遍数<span><input type="number" name="rounds" min="1" required value="${goal.rounds}"><small>遍 / 包</small></span></label>
        <label>每日目标时长<span><input type="number" name="minutes" min="0" max="1440" required value="${goal.minutes}"><small>分钟</small></span></label>
      </div>
      <fieldset class="room-checkin-goal"><legend>练习模式</legend>
        <div class="room-checkin-modes">${practiceModes.map(mode =>
          `<label class="room-checkin-select"><input type="checkbox" name="modes" value="${mode}"${goal.modes.includes(mode) ? ' checked' : ''}> ${modes[mode]}</label>`).join('')}</div>
      </fieldset>
      <p class="room-plan-note">计划自动跟随当前应用的自习包。时长填 0 时，只按遍数打卡。</p>
      <div class="room-plan-actions"><button class="room-button" type="submit">保存每日目标</button>
        <p class="feedback" id="goal-feedback" role="status"></p></div>
    </form></details>`;
}

function goalProgress(summary) {
  const next = nextStudyTask(summary);
  const time = summary.goal.minutes ? `${Math.floor(summary.ms / 60000)} / ${summary.goal.minutes} 分钟`
    : formatStudyTime(summary.ms);
  const practice = next ? url('student/practice/?' + new URLSearchParams({
    drill: next.target.id, mode: next.mode, checkin: '1',
  })) : '';
  return `<section class="panel room-checkin-progress" id="today-progress">
    <div class="room-checkin-progress-head"><h2>${summary.done ? '今日已打卡' : '今日进度'}</h2>
      <span>${summary.activeCount} 个自习包已应用</span></div>
    <div class="room-checkin-metrics">
      ${summary.rounds ? `<div><span>已完成遍数</span><strong>${summary.completed} / ${summary.rounds} 遍</strong>
        <progress aria-label="练习遍数进度" value="${summary.completed}" max="${summary.rounds}"></progress></div>` : ''}
      <div><span>累计用时</span><strong>${time}</strong>${summary.goal.minutes
        ? `<progress aria-label="练习时长进度" value="${Math.min(summary.ms / 60000, summary.goal.minutes)}" max="${summary.goal.minutes}"></progress>` : ''}</div>
    </div>
    ${summary.waitingForPacks ? `<p class="room-plan-note">${summary.activeCount ? '当前自习包没有开放所选模式，请调整计划。' : '应用自习包后即可按计划打卡。'}</p>` : ''}
    ${!summary.done && practice ? `<a class="room-button room-button-outline" href="${practice}">练习${modes[next.mode]}</a>` : ''}
    ${summary.waitingForPacks && !summary.activeCount ? `<a class="room-quiet-link" href="${url('student/lessons/')}">前往自习词库 →</a>` : ''}
    ${summary.activeCount > summary.packs.length && summary.packs.length ? `<p class="room-plan-note">${summary.activeCount - summary.packs.length} 个自习包没有开放所选模式。</p>` : ''}
  </section>`;
}

function modeRecords(summary) {
  return `<section class="panel room-checkin-records"><h2>各模式练习记录</h2><div class="room-checkin-grid">
    ${practiceModes.map(mode => {
      const rows = summary.byMode[mode];
      const total = rows.reduce((sum, row) => sum + row.total, 0);
      const right = rows.reduce((sum, row) => sum + row.correct, 0);
      const wrong = rows.reduce((sum, row) => sum + row.wrong, 0);
      const ms = rows.reduce((sum, row) => sum + row.ms, 0);
      return `<details class="room-checkin-mode"><summary>
        <strong>${modes[mode]}</strong><span>${rows.length} 次 · ${total} 题</span>
        <span>答对 ${right} · 答错 ${wrong} · 未作答 ${total - right - wrong}</span>
        <span>累计 ${formatStudyTime(ms)}</span></summary>
        ${rows.length ? `<ul>${rows.map(row => `<li><time datetime="${new Date(row.at).toISOString()}">${new Date(row.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</time>
          ${row.total} 题 · 答对 ${row.correct} · 答错 ${row.wrong} · 未作答 ${row.total - row.correct - row.wrong}<br>本次用时 ${formatStudyTime(row.ms)}</li>`).join('')}</ul>` : '<p>当天还没有练习记录。</p>'}
      </details>`;
    }).join('')}
  </div></section>`;
}

function render(preserveDraft = false) {
  try {
    const data = read();
    const isToday = day === today();
    const active = isToday ? studyPacks(data, studentId).practice : [];
    const summary = dailyStudy(studyRoom(data, studentId), active, day);
    if (preserveDraft && isToday && content.querySelector('#daily-goal[open]')) {
      content.querySelector('#today-progress').outerHTML = goalProgress(summary);
      return;
    }
    content.innerHTML = `<div class="room-checkin-page"><header class="room-page-heading"><a class="room-back" href="${url('student.html#home')}">‹ 返回首页</a>
      <div class="room-section-heading"><h1>自习打卡</h1>
        <label class="room-checkin-date">查看日期 <input type="date" id="checkin-date" max="${today()}" value="${day}"></label></div></header>
      ${isToday ? `<div class="room-checkin-layout">${goalForm(summary.goal, editOnLoad || !summary.hasGoal)}${goalProgress(summary)}</div>`
        : summary.done ? '<p class="room-mastered-mark">✓ 当日已打卡</p>' : ''}
      ${modeRecords(summary)}</div>`;
    if (editOnLoad) {
      editOnLoad = false;
      content.querySelector('#daily-goal summary')?.focus();
    }
  } catch (error) {
    content.innerHTML = empty(error.message);
  }
}

if (requireRole('student')) {
  render();
  watch(() => render(true));
  content.addEventListener('change', event => {
    if (event.target.id === 'checkin-date' && event.target.validity.valid && event.target.value) {
      day = event.target.value;
      render();
    }
  });
  content.addEventListener('submit', async event => {
    if (event.target.id !== 'checkin-goal') return;
    event.preventDefault();
    const button = event.submitter;
    const fields = new FormData(event.target);
    const feedback = $('#goal-feedback');
    button.disabled = true;
    try {
      const minutes = Number(fields.get('minutes'));
      const rounds = Number(fields.get('rounds'));
      const chosen = fields.getAll('modes');
      if (!Number.isSafeInteger(minutes) || minutes < 0 || minutes > 1440) throw new Error('请填写有效的每日时长。');
      if (!Number.isSafeInteger(rounds) || rounds < 1) throw new Error('请填写有效的每日遍数。');
      await update(data => {
        const room = editStudyRoom(data, studentId);
        room.goal = { minutes, rounds, modes: practiceModes.filter(mode => chosen.includes(mode)), packs: {} };
        completeDailyCheckIn(room, studyPacks(data, studentId).practice);
      });
      render();
      content.querySelector('#daily-goal summary')?.focus({ preventScroll: true });
      showMessage('每日目标已保存。');
    } catch (error) {
      showMessage(error.message, true, feedback);
    } finally { button.disabled = false; }
  });
}
