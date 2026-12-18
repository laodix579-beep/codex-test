import { $, empty, esc, requireRole, showMessage, url } from './shell.js';
import { read, update, watch } from './store.js';
import { modes, practiceModes } from './questions.js';
import { editStudyRoom, studyPacks, studyRoom } from './study-room-data.js';
import { completeDailyCheckIn, dailyStudy, formatStudyTime } from './checkin-data.js';

const content = $('#content');
const studentId = globalThis.LaokSession.student()?.id;
const today = () => globalThis.LaokSession.dateKey();
const clock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  timeZone: globalThis.LaokSession.cloud() ? 'Asia/Shanghai' : undefined });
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

function answerViewCount(rows) {
  const recorded = rows.filter(row => Number.isSafeInteger(row.answerViews) && row.answerViews >= 0);
  if (!recorded.length) return '未记录';
  const times = recorded.reduce((total, row) => total + row.answerViews, 0);
  return `${times} 次${recorded.length < rows.length ? '（部分未记录）' : ''}`;
}

function modeRecords(summary, day, expanded) {
  const [year, month, date] = day.split('-').map(Number);
  const dateLabel = `${year}年${month}月${date}日`;
  const performed = practiceModes.filter(mode => summary.byMode[mode].length);
  return `<section class="panel room-checkin-records" id="practice-records" aria-labelledby="practice-records-title">
    <header><h2 id="practice-records-title">各模式练习记录</h2><time datetime="${esc(day)}">${dateLabel}</time></header>
    ${performed.length ? performed.map(mode => {
      const rows = summary.byMode[mode];
      const total = rows.reduce((sum, row) => sum + row.total, 0);
      const answered = rows.reduce((sum, row) => sum + row.correct + row.wrong, 0);
      const ms = rows.reduce((sum, row) => sum + row.ms, 0);
      return `<details class="room-checkin-mode" data-record-mode="${mode}"${expanded.has(mode) ? ' open' : ''}><summary>
        <strong>${modes[mode]}</strong><span>${rows.length} 次 · ${total} 题</span>
        <span>已答题 ${answered} 题</span><span>查看答案 ${answerViewCount(rows)}</span>
        <span>累计 ${formatStudyTime(ms)}</span></summary>
        <ul>${rows.map(row => `<li><time datetime="${new Date(row.at).toISOString()}">${dateLabel} ${clock.format(row.at)}</time>
          <span>${row.total} 题 · 已答题 ${row.correct + row.wrong} 题 · 查看答案 ${answerViewCount([row])}</span>
          <span>本次用时 ${formatStudyTime(row.ms)}</span></li>`).join('')}</ul>
      </details>`;
    }).join('') : '<p class="room-plan-note">当天还没有练习记录。</p>'}
  </section>`;
}

function render(preserveDraft = false) {
  try {
    const data = read();
    const isToday = day === today();
    const summary = dailyStudy(studyRoom(data, studentId), [], day);
    const expanded = new Set(preserveDraft ? [...content.querySelectorAll('[data-record-mode][open]')]
      .map(item => item.dataset.recordMode) : []);
    const records = modeRecords(summary, day, expanded);
    if (preserveDraft && isToday && content.querySelector('#daily-goal[open]')) {
      content.querySelector('#practice-records').outerHTML = records;
      return;
    }
    content.innerHTML = `<div class="room-checkin-page"><header class="room-page-heading"><a class="room-back" href="${url('student.html#home')}">‹ 返回首页</a>
      <div class="room-section-heading"><h1>自习打卡</h1>
        <label class="room-checkin-date">查看日期 <input type="date" id="checkin-date" max="${today()}" value="${day}"></label></div></header>
      ${isToday ? goalForm(summary.goal, editOnLoad || !summary.hasGoal)
        : summary.done ? '<p class="room-mastered-mark">✓ 当日已打卡</p>' : ''}
      ${records}</div>`;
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
