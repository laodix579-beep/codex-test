import { esc, url } from './shell.js';
import { accountLabel, changeOwnPassword } from './roster.js';
import { learnerData, learnerTasks } from './student-courses.js';
import { read, watch } from './store.js';
import { packPracticeItems, selfTestPacks, selfTestResume, studentPracticeItems } from './practice-data.js';
import { practiceFavorites, practiceMistakes, studyPacks } from './study-room-data.js';
import { dailyStudy, nextStudyMode } from './checkin-data.js';
import { modes, practiceModes } from './questions.js';

const taskList = url('student/tasks/');
const libraryUrl = url('student/lessons/');
const mistakesUrl = url('student/mistakes/');
const favoritesUrl = url('student/favorites/');
const masteredUrl = url('student/mastered/');
const checkInUrl = url('student/check-in/');
const goalUrl = url('student/check-in/?goal=1');
const panels = new Map();

const practiceUrl = params => url('student/practice/?' + new URLSearchParams(params));
const translateArrows = 'M3 7h17l-4-4m5 14H4l4 4';
const icons = {
  cloze: 'm4 16-1 5 5-1L21 7l-4-4L4 16Zm10-10 4 4',
  'zh-en': translateArrows,
  'en-zh': 'M21 7H4l4-4M3 17h17l-4 4',
  listen: 'M3 13v-2a9 9 0 0 1 18 0v2M3 13h4v7H3zM17 13h4v7h-4z',
  dictation: 'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0V6Zm-3 6a6 6 0 0 0 12 0m-6 6v4m-4 0h8',
  test: 'M9 4a3 3 0 0 1 6 0h2v4H7V4h2ZM7 6H4v15h16V6h-3m-8 8 2 2 4-5',
  mistakes: 'M12 5c-2.6-2-6-2.2-10-1v15c4-1.2 7.4-.9 10 1 2.6-1.9 6-2.2 10-1V4c-4-1.2-7.4-1-10 1v15',
  library: 'm12 2 10 6-10 6L2 8l10-6ZM2 12l10 6 10-6M2 16l10 6 10-6',
  mastered: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Zm-14 .5 3 3 5-6',
  favorites: 'm12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.9-6.2-3.3-6.2 3.3L7 14.2 2 9.3l6.9-1L12 2Z',
};
const art = name => `<svg class="room-art" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;

function practiceSummary(entries, hasPacks) {
  const hint = !entries.some(row => row.count) && hasPacks
    ? `<p class="room-practice-hint">先到<a class="room-quiet-link" href="${libraryUrl}">自习词库</a>应用自习包。</p>` : '';
  return `<section class="room-practice" aria-labelledby="room-practice-title">
    <h2 class="room-practice-divider" id="room-practice-title">练习模式</h2>
    <div class="room-practice-grid">${entries.map(({ mode, count }) => {
      const tag = count ? 'a' : 'article';
      const href = count ? ` href="${practiceUrl({ mode })}"` : '';
      return `<${tag} class="room-mode"${href} data-room-mode="${mode}">
        ${art(mode)}<span><strong>${modes[mode]}</strong><small>${count} 题可练</small></span>
      </${tag}>`;
    }).join('')}</div>${hint}
  </section>`;
}

function homeCard(kind, title, href, detail, shortcut = '') {
  return `<article class="room-home-card room-home-card-${kind}">
    <a class="room-home-entry" href="${href}" aria-label="${title}">
      <span class="room-home-icon">${art(kind)}</span>
      <strong class="room-home-entry-action">${title}</strong>${detail ? `<small>${detail}</small>` : ''}
    </a>${shortcut ? `<div class="room-home-shortcuts">${shortcut}</div>` : ''}
  </article>`;
}

function selfTestCard(data, studentId) {
  const packs = selfTestPacks(data, studentId);
  const resume = selfTestResume(data, studentId);
  const pack = packs.find(row => row.id === resume?.packId) || packs[0];
  const start = resume ? practiceUrl({ self: '1', pack: resume.packId, run: resume.runId })
    : pack ? practiceUrl({ self: '1', pack: pack.id }) : libraryUrl;
  const detail = resume ? `第 ${resume.index + 1} / ${resume.total} 题` : esc(pack?.packTitle || '');
  return homeCard('test', resume ? '继续自测' : '开始自测', start, detail);
}

function checkIn(daily, packs, entries) {
  const waiting = daily.packs.filter(target => target.completed < target.rounds);
  const active = new Map(packs.practice.map(pack => [pack.id, pack]));
  let next;
  for (const target of waiting) {
    const pack = active.get(target.id);
    if (!pack) continue;
    const mode = nextStudyMode(target, target.modes.filter(kind => packPracticeItems(pack, kind).length));
    if (mode && target.counts[mode] < target.rounds) {
      next = { target, mode };
      break;
    }
  }
  const focus = next?.target || waiting[0] || daily.packs[0];
  const minutes = Math.floor(daily.ms / 60000);
  const time = `${minutes}${daily.goal.minutes ? ` / ${daily.goal.minutes}` : ''} 分钟`;
  const rounds = daily.rounds ? `${daily.completed} / ${daily.rounds} 遍` : '';
  const fraction = daily.rounds ? daily.completed / daily.rounds : daily.ms / (daily.goal.minutes * 60000);
  const percent = daily.hasGoal ? Math.min(100, Math.max(0, fraction * 100)) : 0;
  const modeForTime = entries.find(row => row.count)?.mode;
  let primary = daily.hasGoal ? { text: '查看打卡', href: checkInUrl } : { text: '设置每日目标', href: goalUrl };
  if (!daily.done && next) {
    primary = { text: '继续练习', href: practiceUrl({ drill: next.target.id, mode: next.mode, checkin: '1' }) };
  } else if (!daily.done && waiting.length) {
    primary = { text: '查看待练自习包', href: checkInUrl };
  } else if (!daily.done && daily.goal.minutes && modeForTime) {
    primary = { text: '继续练习', href: practiceUrl({ mode: modeForTime }) };
  }
  const title = daily.done ? '今日已打卡' : daily.packs.length > 1 ? '全部自习包' : focus?.title || '自习打卡';
  const secondary = daily.hasGoal ? { text: '调整目标', href: goalUrl } : { text: '打卡记录', href: checkInUrl };
  return `<section class="room-daily" aria-label="自习打卡">
    <div class="room-goal-ring">
      <svg class="room-ring-track" viewBox="0 0 240 240" aria-hidden="true">
        <circle cx="120" cy="120" r="110"/>
        ${percent ? `<circle class="room-ring-value" cx="120" cy="120" r="110" pathLength="100"
          stroke-dasharray="${percent} 100" transform="rotate(-90 120 120)"/>` : ''}
      </svg>
      <div class="room-ring-copy"><span>${esc(title)}</span><strong>${rounds || time}</strong>
        <span>${rounds ? time : '今日用时'}</span></div>
    </div>
    ${focus ? `<ul class="room-daily-modes" aria-label="${esc(focus.title)}练习进度">${focus.modes.map(mode => {
      const count = Math.min(focus.rounds, focus.counts[mode]);
      const done = count === focus.rounds;
      return `<li${done ? ' class="is-done"' : ''}><span class="room-daily-marker" aria-hidden="true">${done ? '✓' : ''}</span>
        <span>${modes[mode]} <strong>${count} / ${focus.rounds}</strong></span></li>`;
    }).join('')}</ul>` : ''}
    <div class="room-daily-actions">
      <a class="room-button room-daily-primary" href="${primary.href}">${primary.text}</a>
      <a class="room-button room-button-outline" href="${secondary.href}">${secondary.text}</a>
      ${daily.hasGoal && primary.href !== checkInUrl ? `<a class="room-quiet-link" href="${checkInUrl}">打卡记录</a>` : ''}
    </div>
  </section>`;
}

function roomSummary(data, studentId) {
  const packs = studyPacks(data, studentId);
  const daily = dailyStudy(data, studentId);
  const entries = practiceModes.map(mode => ({ mode, count: studentPracticeItems(data, studentId, mode).length }));
  const mistakes = practiceMistakes(data, studentId).length;
  const favorites = Object.keys(practiceFavorites(data, studentId)).length;
  return checkIn(daily, packs, entries) + practiceSummary(entries, packs.available.length + packs.mastered.length > 0)
    + `<nav class="room-home-cards" aria-label="自习室功能">
    ${selfTestCard(data, studentId)}
    ${homeCard('mistakes', '错题库', mistakesUrl, mistakes ? `${mistakes} 道待复习` : '',
      mistakes ? `<a href="${practiceUrl({ review: '1' })}">复习错题</a>` : '')}
    ${homeCard('library', '自习词库', libraryUrl, packs.available.length ? `${packs.available.length} 个自习包` : '')}
    ${homeCard('mastered', '已掌握词库', masteredUrl, packs.mastered.length ? `${packs.mastered.length} 个已掌握` : '')}
    ${homeCard('favorites', '我的收藏', favoritesUrl, favorites ? `${favorites} 道已收藏` : '')}
  </nav>`;
}

function countLinks(lists) {
  return `<div class="student-study-counts">
    <a href="${taskList}"><span aria-hidden="true">▤</span>待完成作业<strong>${lists.homework.pending.length}</strong><span aria-hidden="true">›</span></a>
    <a href="${taskList}"><span aria-hidden="true">✓</span>待参与考试<strong>${lists.exam.pending.length}</strong><span aria-hidden="true">›</span></a>
  </div>`;
}

function profileView(snapshot, lists, avatar) {
  const { student, classes } = snapshot;
  const className = classes.map(group => group.name).join('、') || '未加入班级';
  const teacher = [...new Set(classes.map(group => group.teacher).filter(Boolean))].join('、');
  const status = accountLabel[student.status];
  const fields = [
    ['账号', student.account], ['姓名', student.name], ['年龄', student.age], ['性别', student.gender],
    ['在校年级', student.grade], ['所属班级', className], ['创建时间', student.createdOn],
    ['到期时间', student.expiresOn || '长期有效'],
  ];
  return `<section class="student-hero with-art"><h1>我的资料</h1><p>查看和管理你的个人信息</p></section>
    <section class="student-profile-banner">
      <img src="${esc(avatar)}" alt="" width="84" height="84"><div><h2>${esc(student.name)}</h2>
      <div><span>账号 ${esc(student.account)}</span><span class="student-account-status ${student.status}">${esc(status)}</span>
      <span>班级 ${esc(className)}</span></div></div>
    </section>
    <div class="student-detail-grid">
      <section class="student-profile-card"><h2>基本资料</h2><dl class="managed-learning-profile">
        ${fields.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value || '未填写')}</dd></div>`).join('')}
      </dl></section>
      <div class="student-stack"><section class="student-profile-card"><h2>班级与老师信息</h2>
        <p><strong>${esc(teacher || '暂无班级老师')}</strong></p><p>当前加入的班级 · ${esc(className)}</p>${countLinks(lists)}</section>
      <section class="student-profile-card"><h2>账号与学习</h2><div class="student-profile-actions">
        <button class="button" type="button" id="student-password-open">修改密码</button>
        <a class="button" href="${taskList}">查看我的任务</a>
        <a class="button" href="${url('student/progress/')}">查看学习进度</a></div>
        <p id="student-profile-feedback" role="status"></p>
      </section></div>
    </div>`;
}

export function openPasswordDialog(node) {
  const trigger = node.querySelector('#student-password-open');
  const dialog = document.createElement('dialog');
  dialog.className = 'student-password-dialog';
  dialog.setAttribute('aria-labelledby', 'student-password-title');
  dialog.innerHTML = `<h2 id="student-password-title">修改密码</h2><form>
    <label>当前密码<input type="password" name="current" required maxlength="64" autocomplete="current-password"></label>
    <label>新密码<input type="password" name="replacement" required minlength="6" maxlength="64" autocomplete="new-password"></label>
    <label>确认新密码<input type="password" name="confirm" required maxlength="64" autocomplete="new-password"></label>
    <p role="status"></p><div class="student-actions"><button class="button" type="button">取消</button>
    <button class="button primary" type="submit">保存密码</button></div></form>`;
  const form = dialog.querySelector('form');
  const save = form.querySelector('[type="submit"]');
  form.querySelector('[type="button"]').addEventListener('click', () => dialog.close());
  form.addEventListener('submit', async event => {
    event.preventDefault();
    event.stopPropagation();
    const { current, replacement, confirm } = form.elements;
    const message = form.querySelector('[role="status"]');
    if (replacement.value !== confirm.value) { message.textContent = '两次输入的新密码不一致。'; return; }
    save.disabled = true;
    try {
      await changeOwnPassword(current.value, replacement.value);
      dialog.close();
      const feedback = node.querySelector('#student-profile-feedback');
      if (feedback) feedback.textContent = '密码已更新。';
    } catch (error) {
      message.textContent = error.message;
    } finally {
      save.disabled = false;
    }
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (trigger?.isConnected) trigger.focus();
  }, { once: true });
  node.append(dialog);
  dialog.showModal();
}

export function mountStudentPanel(node, { hero, avatar }) {
  const refresh = () => {
    if (!node.isConnected) return;
    try {
      if (node.id === 'student-room-summary') {
        const studentId = globalThis.LaokSession.student()?.id || 'personal';
        node.innerHTML = roomSummary(read(), studentId);
        return;
      }
      if (node.querySelector('dialog[open]')) return;
      const snapshot = learnerData();
      node.style.setProperty('--student-hero', `url("${hero}")`);
      node.innerHTML = profileView(snapshot, learnerTasks(snapshot), avatar);
      node.querySelector('#student-password-open').addEventListener('click', () => openPasswordDialog(node));
    } catch {
      node.innerHTML = '<p class="student-panel-error">暂时无法读取学生数据，请刷新后重试。</p>';
    }
  };
  panels.set(node.id, refresh);
  refresh();
}

watch(() => {
  for (const [id, refresh] of panels) {
    if (document.getElementById(id)) refresh();
    else panels.delete(id);
  }
});
