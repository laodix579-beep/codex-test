import { $, empty, esc, requireRole, url } from './shell.js';
import { expandedEnglish, modes } from './questions.js';
import { practiceMistakes } from './study-room-data.js';
import { read, watch } from './store.js';

const content = $('#content');
const studentId = globalThis.LaokSession.student()?.id;

function render() {
  let entries;
  let error;
  try {
    entries = practiceMistakes(read(), studentId);
  } catch (problem) {
    entries = [];
    error = problem.message;
  }
  const header = `<header class="room-page-heading">
    <a class="room-back" href="${url('student.html?session=student#home')}">‹ 返回首页</a>
    <div class="room-section-heading"><div><h1>错题库</h1>
      <p class="muted">${entries.length} 道待复习</p></div>
      ${entries.length ? `<a class="room-button" href="${url('student/practice/?review=1')}">复习错题 →</a>` : ''}
    </div>
  </header>`;
  if (!entries.length) {
    content.innerHTML = header + empty(error || '暂无待复习的错题。');
    return;
  }
  content.innerHTML = header + `<ol class="room-mistake-list">${entries.map(({ question, answer }) => {
    const submitted = Array.isArray(answer) ? answer.join(' / ') : answer;
    const expected = question.mode === 'en-zh' ? question.expected : expandedEnglish(question.expected);
    return `<li class="room-mistake-card">
      <header><strong>${esc(question.word)}</strong><small>${esc(modes[question.mode])}</small></header>
      <p>${esc(question.context?.chinese || question.meaning)}</p>
      <dl><div><dt>你的答案</dt><dd class="room-wrong-answer">${esc(submitted)}</dd></div>
      <div><dt>正确答案</dt><dd class="room-right-answer">${esc(expected)}</dd></div></dl>
    </li>`;
  }).join('')}</ol>`;
}

if (requireRole('student')) {
  render();
  watch(render);
}
