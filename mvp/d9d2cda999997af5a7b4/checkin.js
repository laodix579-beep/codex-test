import { $, empty, requireRole, showMessage, url } from './shell.js';
import { read, update, watch } from './store.js';
import { modes, practiceModes } from './questions.js';
import { editStudyRoom, studyPacks, studyRoom } from './study-room-data.js';
import { completeDailyCheckIn, dailyStudy, formatStudyTime } from './checkin-data.js';

const content = $('#content');
const studentId = globalThis.LaokSession.student()?.id;
const clock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  timeZone: globalThis.LaokSession.cloud() ? 'Asia/Shanghai' : undefined });
const fullDate = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const utcDate = key => new Date(`${key}T00:00:00Z`);
const dateKey = date => date.toISOString().slice(0, 10);
const dateLabel = key => fullDate.format(utcDate(key));
const weekdayIndex = date => (date.getUTCDay() + 6) % 7;
let day;
let calendarMonth;
let week;
let recordCounts;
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

function answerViewCount(rows) {
  const recorded = rows.filter(row => Number.isSafeInteger(row.answerViews) && row.answerViews >= 0);
  if (!recorded.length) return '未记录';
  const times = recorded.reduce((total, row) => total + row.answerViews, 0);
  return `${times} 次${recorded.length < rows.length ? '（部分未记录）' : ''}`;
}

function practiceDays(room, today) {
  const counts = new Map();
  for (const record of Object.values(room.activity || {})) {
    if (record.day <= today && record.stats?.some(row => practiceModes.includes(row.mode))) {
      counts.set(record.day, (counts.get(record.day) || 0) + 1);
    }
  }
  return counts;
}

function shiftMonth(month, offset) {
  const date = utcDate(`${month}-01`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return dateKey(date).slice(0, 7);
}

function calendarGrid() {
  const earliest = [...recordCounts.keys()].sort().at(0) || week.at(-1);
  const first = utcDate(`${calendarMonth}-01`);
  const last = utcDate(`${shiftMonth(calendarMonth, 1)}-01`);
  last.setUTCDate(0);
  const [year, month] = calendarMonth.split('-').map(Number);
  return `<div class="room-calendar-month">
    <button type="button" data-calendar-step="-1" aria-label="上个月"${calendarMonth <= earliest.slice(0, 7) ? ' disabled' : ''}><span aria-hidden="true">‹</span></button>
    <strong aria-live="polite">${year}年${month}月</strong>
    <button type="button" data-calendar-step="1" aria-label="下个月"${calendarMonth >= week.at(-1).slice(0, 7) ? ' disabled' : ''}><span aria-hidden="true">›</span></button>
  </div>
  <div class="room-calendar-days" role="group" aria-label="${year}年${month}月的练习日期">
    ${weekdays.map(label => `<span class="room-calendar-weekday">${label.slice(1)}</span>`).join('')}
    ${'<span aria-hidden="true"></span>'.repeat(weekdayIndex(first))}
    ${Array.from({ length: last.getUTCDate() }, (_, index) => {
      const date = index + 1;
      const key = `${calendarMonth}-${String(date).padStart(2, '0')}`;
      const count = recordCounts.get(key);
      return `<button type="button" data-record-day="${key}" aria-pressed="${day === key}"
        aria-label="${dateLabel(key)}，${count ? `${count} 次练习` : '无练习记录'}"${count ? '' : ' disabled'}>${date}</button>`;
    }).join('')}
  </div>`;
}

function recentDays() {
  return `<div class="room-record-week" role="group" aria-label="最近 7 天">${week.map(key => {
    const count = recordCounts.get(key);
    const date = utcDate(key);
    return `<button type="button" data-record-day="${key}" aria-pressed="${day === key}"
      aria-label="${dateLabel(key)}，${count ? `${count} 次练习` : '无练习记录'}"${count ? '' : ' disabled'}>
      <span>${key === week.at(-1) ? '今天' : weekdays[weekdayIndex(date)]}</span>
      <time datetime="${key}">${date.getUTCMonth() + 1}/${date.getUTCDate()}</time>
      <small>${count ? `${count} 次` : '—'}</small>
    </button>`;
  }).join('')}</div>`;
}

function practiceDetails(mode, rows) {
  return `<div class="room-record-detail"><table aria-label="${modes[mode]}练习明细">
    <colgroup><col><col><col><col><col></colgroup>
    <thead><tr><th scope="col">时间</th><th scope="col">总题数</th><th scope="col">已答题</th>
      <th scope="col">查看答案</th><th scope="col">本次用时</th></tr></thead>
    <tbody>${rows.map(row => `<tr>
      <td><time datetime="${new Date(row.at).toISOString()}">${clock.format(row.at)}</time></td>
      <td>${row.total} 题</td><td>${row.correct + row.wrong} 题</td>
      <td>${answerViewCount([row])}</td><td>${formatStudyTime(row.ms)}</td>
    </tr>`).join('')}</tbody>
  </table></div>`;
}

function modeRecords(summary, expanded) {
  const performed = practiceModes.filter(mode => summary.byMode[mode].length);
  return `${recentDays()}
    <div class="room-record-date"><h3 id="practice-record-date" tabindex="-1"><time datetime="${day}">${dateLabel(day)}</time>
      <span>${weekdays[weekdayIndex(utcDate(day))]}</span></h3>
      ${day !== week.at(-1) && summary.done ? '<span class="room-record-check">✓ 当日已打卡</span>' : ''}</div>
    ${performed.length ? performed.map(mode => {
      const rows = summary.byMode[mode];
      const total = rows.reduce((sum, row) => sum + row.total, 0);
      const answered = rows.reduce((sum, row) => sum + row.correct + row.wrong, 0);
      const ms = rows.reduce((sum, row) => sum + row.ms, 0);
      return `<details class="room-checkin-mode" data-record-mode="${mode}"${expanded.has(mode) ? ' open' : ''}><summary>
        <strong>${modes[mode]}</strong><span>${rows.length} 次 · ${total} 题</span>
        <span>已答题 ${answered} 题</span><span>查看答案 ${answerViewCount(rows)}</span>
        <span>累计 ${formatStudyTime(ms)}</span></summary>
        ${practiceDetails(mode, rows)}
      </details>`;
    }).join('') : '<p class="room-plan-note">当天还没有练习记录。</p>'}`;
}

function render({ preserveDraft = false, preserveModes = false } = {}) {
  try {
    const room = studyRoom(read(), studentId);
    week = Array.from({ length: 7 }, (_, index) => globalThis.LaokSession.dateKey(index - 6));
    recordCounts = practiceDays(room, week.at(-1));
    if (!recordCounts.has(day)) {
      const latest = week.findLast(key => recordCounts.has(key)) || week.at(-1);
      if (day !== latest) calendarMonth = latest.slice(0, 7);
      day = latest;
    }
    const summary = dailyStudy(room, [], day);
    const expanded = new Set(preserveModes ? [...content.querySelectorAll('[data-record-mode][open]')]
      .map(item => item.dataset.recordMode) : []);
    const records = modeRecords(summary, expanded);
    const plan = $('#daily-goal');
    if (plan) {
      if (!preserveDraft || !plan.open) plan.outerHTML = goalForm(summary.goal, !summary.hasGoal);
      $('#practice-records-body').innerHTML = records;
      $('#checkin-calendar-grid').innerHTML = calendarGrid();
    } else {
      content.innerHTML = `<div class="room-checkin-page"><header class="room-page-heading">
        <div class="room-checkin-navigation">
          <a class="room-button room-button-outline room-checkin-back" href="${url('student.html#home')}"><span aria-hidden="true">←</span>返回首页</a>
        </div><h1>自习打卡</h1></header>
        ${goalForm(summary.goal, editOnLoad || !summary.hasGoal)}
        <section class="panel room-checkin-records" id="practice-records" aria-labelledby="practice-records-title">
          <header>
            <h2 id="practice-records-title">各模式练习记录</h2>
            <details class="room-checkin-calendar" id="checkin-calendar">
              <summary class="room-button room-button-outline"><span class="room-calendar-icon" aria-hidden="true"></span>查看日期</summary>
              <div class="room-calendar-popover" id="checkin-calendar-grid">${calendarGrid()}</div>
            </details>
          </header>
          <div id="practice-records-body">${records}</div>
        </section></div>`;
    }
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
  watch(() => render({ preserveDraft: true, preserveModes: true }));
  content.addEventListener('click', event => {
    const button = event.target.closest('button[data-calendar-step], button[data-record-day]');
    if (!button || button.disabled) return;
    const calendar = $('#checkin-calendar');
    if (button.hasAttribute('data-calendar-step')) {
      calendarMonth = shiftMonth(calendarMonth, Number(button.dataset.calendarStep));
      const grid = $('#checkin-calendar-grid');
      grid.innerHTML = calendarGrid();
      const sameStep = grid.querySelector(`[data-calendar-step="${button.dataset.calendarStep}"]:enabled`);
      (sameStep || grid.querySelector('[data-calendar-step]:enabled'))?.focus();
      return;
    }
    const fromCalendar = calendar.contains(button);
    day = button.dataset.recordDay;
    calendarMonth = day.slice(0, 7);
    calendar.open = false;
    render({ preserveDraft: true });
    if (fromCalendar) $('#practice-record-date').focus();
    else $(`.room-record-week [data-record-day="${day}"]`)?.focus({ preventScroll: true });
  });
  document.addEventListener('click', event => {
    const calendar = $('#checkin-calendar[open]');
    if (calendar && !event.composedPath().includes(calendar)) calendar.open = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const calendar = $('#checkin-calendar[open]');
    if (!calendar) return;
    calendar.open = false;
    calendar.querySelector('summary').focus();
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
