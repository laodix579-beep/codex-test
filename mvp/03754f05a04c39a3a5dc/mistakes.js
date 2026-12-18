import { $, empty, esc, requireRole, showMessage, url, view } from './shell.js';
import { expandedEnglish, modes } from './questions.js';
import { favoriteButton } from './question-view.js';
import { practiceFavorites, practiceMistakes, practiceQuestionKey, setPracticeFavorite } from './study-room-data.js';
import { read, watch } from './store.js';

const content = $('#content');
const studentId = globalThis.LaokSession.student()?.id;
const favoritesView = view === 'favorites';
const title = favoritesView ? '我的收藏' : '错题库';
let entries = [];

function render() {
  let favorites = {};
  let error;
  try {
    const data = read();
    favorites = practiceFavorites(data, studentId);
    entries = favoritesView ? Object.values(favorites).sort((a, b) => b.savedAt - a.savedAt) : practiceMistakes(data, studentId);
  } catch (problem) {
    entries = [];
    error = problem.message;
  }
  const header = `<header class="room-page-heading">
    <a class="room-back" href="${url('student.html?session=student#home')}">‹ 返回首页</a>
    <div class="room-section-heading"><div><h1 tabindex="-1">${title}</h1>
      <p class="muted">${entries.length} 道${favoritesView ? '已收藏' : '待复习'}</p></div>
      ${!favoritesView && entries.length ? `<a class="room-button" href="${url('student/practice/?review=1')}">复习错题 →</a>` : ''}
    </div>
  </header>`;
  if (!entries.length) {
    content.innerHTML = header + empty(error || (favoritesView ? '还没有收藏的题目。' : '暂无待复习的错题。'));
    return;
  }
  content.innerHTML = header + `<ol class="room-mistake-list">${entries.map(({ question, answer }) => {
    const submitted = Array.isArray(answer) ? answer.join(' / ') : answer;
    const expected = question.mode === 'en-zh' ? question.expected : expandedEnglish(question.expected);
    const key = practiceQuestionKey(question);
    const sentence = favoritesView && question.context
      ? `<p lang="en">${esc(expandedEnglish(question.context.before))}＿＿${esc(expandedEnglish(question.context.after))}</p>` : '';
    const response = favoritesView ? '' : `<div><dt>你的答案</dt><dd class="room-wrong-answer">${esc(submitted)}</dd></div>`;
    return `<li class="room-mistake-card">
      <header><strong>${esc(question.word)}</strong><small>${esc(modes[question.mode])}</small></header>
      <p>${esc(question.context?.chinese || question.meaning)}</p>${sentence}
      <dl>${response}
      <div><dt>正确答案</dt><dd class="room-right-answer">${esc(expected)}</dd></div></dl>
      ${favoriteButton(key, Object.hasOwn(favorites, key))}
    </li>`;
  }).join('')}</ol>`;
}

if (requireRole('student')) {
  render();
  watch(render);
  content.addEventListener('click', async event => {
    const button = event.target.closest('[data-favorite-question]');
    if (!button || button.disabled) return;
    const { favoriteQuestion, favorited } = button.dataset;
    const index = entries.findIndex(({ question }) => practiceQuestionKey(question) === favoriteQuestion);
    if (index < 0) return;
    const saved = favorited !== 'true';
    button.disabled = true;
    try {
      await setPracticeFavorite(studentId, entries[index].question, saved);
      render();
      const buttons = content.querySelectorAll('[data-favorite-question]');
      (buttons[Math.min(index, buttons.length - 1)] || content.querySelector('h1')).focus({ preventScroll: true });
      showMessage(saved ? '已加入我的收藏。' : '已取消收藏。');
    } catch (error) {
      button.disabled = false;
      showMessage(error.message, true);
    }
  });
}
