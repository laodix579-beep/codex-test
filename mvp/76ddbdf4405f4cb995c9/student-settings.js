import { $, esc, url } from './shell.js';
import { playRecording } from './question-audio.js';
import { openPasswordDialog } from './student-study.js';
import { words } from './words.js';

const content = $('#content');
const settings = url('student/settings/');
const tab = new URLSearchParams(location.search).get('tab');
const student = globalThis.LaokSession.student();

function heading(title, href = settings, back = '返回设置') {
  return `<header class="room-page-heading"><a class="room-back" href="${href}">‹ ${back}</a><h1>${title}</h1></header>`;
}

function link(title, href) {
  return `<a class="room-settings-row" href="${href}"><strong>${title}</strong><span aria-hidden="true">›</span></a>`;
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
  const sample = words.find(word => word.audio && word.word.toLowerCase() === 'hello') || words.find(word => word.audio);
  return heading('选择发音') + `<section class="panel room-account">
    <label class="room-voice"><input type="radio" name="voice" value="course" checked> <strong>美式英语</strong></label>
    ${sample ? `<audio id="room-voice-sample" hidden preload="none" src="${esc(url(sample.audio))}"></audio>
      <button class="room-button room-button-outline" type="button" id="room-voice-preview">试听发音</button>` : ''}
  </section>`;
}

$('#workspace').hidden = false;
content.innerHTML = tab === 'account' ? account() : tab === 'pronunciation' ? pronunciation()
  : heading('设置', url('student.html#home'), '返回首页') + `<nav class="panel room-settings-list" aria-label="设置项目">
      ${link('账号', settings + '?tab=account')}
      ${link('我的资料', url('student.html#profile'))}
      ${link('选择发音', settings + '?tab=pronunciation')}
      <button class="room-settings-row" type="button" data-signout="student"><strong>退出</strong><span aria-hidden="true">›</span></button>
    </nav>`;
$('#student-password-open')?.addEventListener('click', () => openPasswordDialog(content));
$('#room-voice-preview')?.addEventListener('click', () => playRecording($('#room-voice-sample')));
