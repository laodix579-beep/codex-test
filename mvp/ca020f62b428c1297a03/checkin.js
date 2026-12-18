import { $, empty, esc, requireRole, showMessage, url } from './shell.js';
import { read, update, watch } from './store.js';
import { modes, practiceModes } from './questions.js';
import { packPracticeItems } from './practice-data.js';
import { editStudyRoom, studyPacks } from './study-room-data.js';
import { completeDailyCheckIn, dailyStudy, formatStudyTime, nextStudyMode } from './checkin-data.js';

const content = $('#content');
const studentId = globalThis.LaokSession.student()?.id;
const today = () => globalThis.LaokSession.dateKey();
let day = today();
let editOnLoad = new URLSearchParams(location.search).has('goal');

function goalForm(packs, goal, open) {
  return `<details class="panel room-checkin-settings" id="daily-goal"${open ? ' open' : ''}><summary>设置每日目标</summary>
    <form id="checkin-goal" class="stacked-form">
      <label>每日目标时长（分钟）<input type="number" name="minutes" min="0" max="1440" required value="${goal.minutes}"></label>
      ${packs.length ? packs.map(pack => {
        const id = esc(pack.id);
        const target = goal.packs[pack.id];
        return `<fieldset class="room-checkin-goal"><legend>${esc(pack.packTitle)}</legend>
          <label class="room-checkin-select"><input type="checkbox" name="pack" value="${id}"${target ? ' checked' : ''}> 加入每日打卡</label>
          <label>每日遍数<input type="number" name="rounds-${id}" min="1" required value="${target?.rounds || 1}"></label>
          <div class="room-checkin-modes">${practiceModes.filter(mode => packPracticeItems(pack, mode).length).map(mode =>
            `<label class="room-checkin-select"><input type="checkbox" name="modes-${id}" value="${mode}"${target?.modes.includes(mode) ? ' checked' : ''}> ${modes[mode]}</label>`).join('')}</div>
        </fieldset>`;
      }).join('') : empty('可到自习词库应用自习包，再设置每包的练习目标。')}
      <button class="room-button" type="submit">保存每日目标</button>
    </form></details>`;
}

function goalProgress(summary, packs) {
  if (!summary.hasGoal) return empty('设置每日目标后，可以按自习包开始打卡。');
  const pool = new Map(packs.practice.map(pack => [pack.id, pack]));
  const visible = new Map([...packs.available, ...packs.mastered].map(pack => [pack.id, pack]));
  const time = `${formatStudyTime(summary.ms)}${summary.goal.minutes ? ` / ${summary.goal.minutes} 分钟` : ''}`;
  return `<section class="panel room-checkin-progress">
    <h2>${summary.done ? '✓ 今日已打卡' : '今日进度'}</h2>
    <p>${summary.rounds ? `<strong>${summary.completed} / ${summary.rounds} 遍</strong>` : ''}<span>${time}</span></p>
    ${summary.packs.map(target => {
      const pack = pool.get(target.id);
      const mode = pack && nextStudyMode(target, target.modes.filter(kind => packPracticeItems(pack, kind).length));
      const params = new URLSearchParams({ drill: target.id, mode, checkin: '1' });
      const href = mode ? url('student/practice/?' + params)
        : url(`student/${packs.mastered.some(pack => pack.id === target.id) ? 'mastered' : 'lessons'}/`);
      return `<article class="room-checkin-pack">
        <div><strong>${esc(visible.get(target.id)?.packTitle || target.title)}</strong>
          <p>${target.completed} / ${target.rounds} 遍 · ${target.modes.map(kind => modes[kind]).join('、')}</p></div>
        <a class="room-button room-button-outline" href="${href}">${mode ? `练习${modes[mode]} →` : '进入词库 →'}</a>
      </article>`;
    }).join('')}
  </section>`;
}

function modeRecords(summary) {
  return `<section class="room-checkin-records"><h2>各模式练习记录</h2><div class="room-checkin-grid">
    ${practiceModes.map(mode => {
      const rows = summary.byMode[mode];
      const total = rows.reduce((sum, row) => sum + row.total, 0);
      const right = rows.reduce((sum, row) => sum + row.correct, 0);
      const wrong = rows.reduce((sum, row) => sum + row.wrong, 0);
      const ms = rows.reduce((sum, row) => sum + row.ms, 0);
      return `<details class="panel room-checkin-mode"><summary>
        <strong>${modes[mode]}</strong><span>${rows.length} 次 · 累计 ${formatStudyTime(ms)}</span>
        <span>${total} 题 · 答对 ${right} · 答错 ${wrong} · 未作答 ${total - right - wrong}</span></summary>
        ${rows.length ? `<ul>${rows.map(row => `<li><time datetime="${new Date(row.at).toISOString()}">${new Date(row.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</time>
          ${row.total} 题 · 答对 ${row.correct} · 答错 ${row.wrong} · 未作答 ${row.total - row.correct - row.wrong}<br>本次用时 ${formatStudyTime(row.ms)}</li>`).join('')}</ul>` : '<p>当天还没有练习记录。</p>'}
      </details>`;
    }).join('')}
  </div></section>`;
}

function render() {
  try {
    const data = read();
    const packs = studyPacks(data, studentId);
    const summary = dailyStudy(data, studentId, day);
    const planned = Object.keys(summary.goal.packs);
    const settings = [...packs.available, ...packs.mastered].filter(pack =>
      planned.includes(pack.id) || packs.practice.some(row => row.id === pack.id));
    content.innerHTML = `<header class="room-page-heading"><a class="room-back" href="${url('student.html#home')}">‹ 返回首页</a>
      <div class="room-section-heading"><h1>自习打卡</h1>
        <label class="room-checkin-date">查看日期 <input type="date" id="checkin-date" max="${today()}" value="${day}"></label></div></header>
      ${(day === today() ? goalProgress(summary, packs) + goalForm(settings, summary.goal, editOnLoad)
        : summary.done ? '<p class="room-mastered-mark">✓ 当日已打卡</p>' : '')}
      ${modeRecords(summary)}`;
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
  watch(() => { if (!content.querySelector('.room-checkin-settings[open]')) render(); });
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
    button.disabled = true;
    try {
      await update(data => {
        const visible = [...studyPacks(data, studentId).available, ...studyPacks(data, studentId).mastered];
        const packs = Object.fromEntries(fields.getAll('pack').map(id => {
          const pack = visible.find(row => row.id === id);
          if (!pack) throw new Error('有自习包已不可用，请刷新后重试。');
          const selected = fields.getAll('modes-' + id);
          const kinds = practiceModes.filter(mode => selected.includes(mode) && packPracticeItems(pack, mode).length);
          if (!kinds.length) throw new Error(`请为「${pack.packTitle}」选择至少一种模式。`);
          const rounds = Number(fields.get('rounds-' + id));
          if (!Number.isInteger(rounds) || rounds < 1) throw new Error('请填写有效的每日遍数。');
          return [id, { title: pack.packTitle, rounds, modes: kinds }];
        }));
        const minutes = Number(fields.get('minutes'));
        if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440) throw new Error('请填写有效的每日时长。');
        editStudyRoom(data, studentId).goal = { minutes, packs };
        completeDailyCheckIn(data, studentId, today());
      });
      render();
      showMessage('每日目标已保存。');
    } catch (error) {
      showMessage(error.message, true);
    } finally { button.disabled = false; }
  });
}
