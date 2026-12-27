import { $, esc, url } from './shell.js';
import { playRecording, stopRecording } from './question-audio.js';
import { recordingPath } from './pronunciation.js';
import { openPasswordDialog } from './student-study.js';
import { words } from './words.js';

const content = $('#content');
const settings = url('student/settings/');
const tab = new URLSearchParams(location.search).get('tab');
const student = globalThis.LaokSession.student();
const settingsItems = $('#student-settings-items');
const voice = globalThis.LaokVoice;
const sample = words.find(word => word.audio && word.word.toLowerCase() === 'hello') || words.find(word => word.audio);

function heading(title, href = settings, back = '返回设置') {
  return `<header class="room-page-heading"><a class="room-back" href="${href}">‹ ${back}</a><h1>${title}</h1></header>`;
}

function account() {
  const name = student?.account || student?.name || (student ? '演示学生' : '个人学习');
  return heading('账号') + `<section class="panel room-account">
    <p>当前账号 <strong>${esc(name)}</strong></p>
    ${student?.managed ? '<button id="student-password-open" class="button" type="button">修改密码</button>'
      : `<a class="button" href="${url('student/login/?next=settings')}">登录学生账号</a>`}
    <a class="button quiet" href="${url('student.html#settings')}">备份与恢复</a>
    <p id="student-profile-feedback" role="status"></p>
  </section>`;
}

function pronunciation() {
  return heading('选择发音') + `<section class="panel room-account">
    <div class="room-voice-options" role="group" aria-label="英语发音">${Object.entries(voice.labels).map(([locale, label]) =>
      `<label class="room-voice"><input type="radio" name="voice" value="${locale}"${voice.selected() === locale ? ' checked' : ''}>
      <strong>${label}</strong></label>`).join('')}</div>
    ${sample ? `<audio id="room-voice-sample" hidden preload="none" src="${esc(url(recordingPath(sample.audio)))}"></audio>
      <button class="room-button room-button-outline" type="button" id="room-voice-preview">试听发音</button>` : ''}
    <p id="room-voice-feedback" role="status"></p>
  </section>`;
}

$('#workspace').hidden = false;
content.innerHTML = tab === 'account' ? account() : tab === 'pronunciation' ? pronunciation()
  : heading('设置', url('student.html#home'), '返回首页')
      + `<nav class="panel room-settings-list" aria-label="设置项目">${settingsItems.innerHTML}</nav>`;
voice.updateLabels(content);
$('#student-password-open')?.addEventListener('click', () => openPasswordDialog(content));
content.addEventListener('change', ({ target }) => {
  if (target.name !== 'voice') return;
  const feedback = $('#room-voice-feedback');
  const player = $('#room-voice-sample');
  try {
    voice.select(target.value);
    if (player) {
      stopRecording(player);
      player.src = url(recordingPath(sample.audio));
    }
    feedback.textContent = `已选择${voice.labels[target.value]}`;
  } catch {
    content.querySelector(`input[name="voice"][value="${voice.selected()}"]`).checked = true;
    feedback.textContent = '无法保存发音设置，请检查浏览器存储权限。';
  }
});
$('#room-voice-preview')?.addEventListener('click', () => playRecording($('#room-voice-sample')));
