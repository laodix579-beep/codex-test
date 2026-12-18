import { esc, url } from './shell.js';
import { accountLabel, changeOwnPassword } from './roster.js';
import { learnerData, learnerTasks } from './student-courses.js';
import { read, watch } from './store.js';
import { studentPlans } from './library-data.js';
import { selfTestResume, studentPracticeItems } from './practice-data.js';
import { practiceMistakes } from './study-room-data.js';
import { modes, practiceModes } from './questions.js';

const taskList = url('student/tasks/');
const libraryUrl = url('student/lessons/');
const mistakesUrl = url('student/mistakes/');
const panels = new Map();

const practiceUrl = params => url('student/practice/?' + new URLSearchParams(params));
const art = name => `<span class="room-art room-art-${name}" aria-hidden="true"></span>`;
const descriptions = {
  cloze: '看中文，补全英文句子',
  'zh-en': '看中文，写英文',
  'en-zh': '看英文，选中文',
  listen: '听发音，选单词',
  dictation: '听发音，写单词',
};

function practiceSummary(data, studentId, hasPacks) {
  const entries = practiceModes.map(mode => ({ mode, count: studentPracticeItems(data, studentId, mode).length }));
  const hint = entries.some(row => row.count) ? '练习时可随时查看答案'
    : hasPacks ? `先到<a class="room-quiet-link" href="${libraryUrl}">自习词库</a>应用自习包` : '暂无可练内容';
  return `<section class="room-practice" aria-labelledby="room-practice-title">
    <div class="room-section-heading">
      <h2 id="room-practice-title">练习模式</h2>
      <p>${hint}</p>
    </div>
    <div class="room-practice-grid">${entries.map(({ mode, count }) => {
      const tag = count ? 'a' : 'article';
      const href = count ? ` href="${practiceUrl({ mode })}"` : '';
      return `<${tag} class="room-mode room-mode-${mode}"${href} data-room-mode="${mode}">
        ${art(mode)}
        <div class="room-mode-copy"><h3>${modes[mode]}</h3><p>${descriptions[mode]}</p></div>
        <div class="room-mode-foot"><span>${count} 题可练</span>
          <strong>${count ? '开始练习 →' : '暂无题目'}</strong></div>
      </${tag}>`;
    }).join('')}</div>
  </section>`;
}

function selfTestCard(data, studentId, packs) {
  const resume = selfTestResume(data, studentId);
  const pack = packs.find(row => row.id === resume?.packId)
    || packs.find(row => practiceModes.some(mode => studentPracticeItems(data, studentId, mode, '', row.id).length))
    || packs[0];
  const list = practiceUrl({ choose: '1' });
  const start = resume ? practiceUrl({ pack: resume.packId, mode: resume.mode, run: resume.runId, flow: '1' })
    : pack ? practiceUrl({ pack: pack.id, choose: '1' }) : list;
  const hasModes = pack && practiceModes.some(mode => studentPracticeItems(data, studentId, mode, '', pack.id).length);
  const details = resume
    ? `<p>${modes[resume.mode]} · 第 ${resume.index + 1} / ${resume.total} 题</p>
      <progress max="${resume.total}" value="${resume.index + 1}" aria-label="自测进度"></progress>`
    : `<p>${pack ? `${pack.items.length} 条内容` : '暂无可自测的自习包。'}</p>`;
  return `<section class="room-home-card room-test-card">
    <div class="room-card-heading"><h2>开始自测</h2><a href="${list}">全部自习包 ›</a></div>
    <div class="room-home-card-body">${art('test')}<div class="room-home-card-copy">
      ${pack ? `<strong class="room-pack-feature">${esc(pack.packTitle)}</strong>` : ''}
      ${details}
      <div class="room-home-actions">
        ${hasModes ? `<a class="room-button" href="${start}">${resume ? '继续自测' : '开始自测'} →</a>` : ''}
        ${pack ? `<a class="room-quiet-link" href="${libraryUrl}?${new URLSearchParams({ plan: pack.id })}">浏览词卡</a>` : ''}
      </div>
    </div></div>
  </section>`;
}

function roomSummary(data, studentId) {
  const packs = studentPlans(data, studentId);
  const mistakes = practiceMistakes(data, studentId).length;
  return practiceSummary(data, studentId, packs.length > 0) + `<div class="room-home-cards">
    ${selfTestCard(data, studentId, packs)}
    <section class="room-home-card">
      <div class="room-card-heading"><h2>错题库</h2><a href="${mistakesUrl}">查看全部 ›</a></div>
      <div class="room-home-card-body">${art('mistakes')}<div class="room-home-card-copy">
        <p class="room-number"><strong>${mistakes}</strong> 道待复习</p>
        ${mistakes ? `<a class="room-button" href="${practiceUrl({ review: '1' })}">复习错题 →</a>`
          : '<button type="button" class="room-button" disabled>复习错题</button>'}
      </div></div>
    </section>
    <section class="room-home-card">
      <div class="room-card-heading"><h2>自习词库</h2></div>
      <div class="room-home-card-body">${art('library')}<div class="room-home-card-copy">
        <p class="room-number"><strong>${packs.length}</strong> 个自习包</p>
        <a class="room-button" href="${libraryUrl}">进入词库 →</a>
      </div></div>
    </section>
  </div>`;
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

function openPasswordDialog(node) {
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
