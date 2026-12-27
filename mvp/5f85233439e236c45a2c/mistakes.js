import { sentenceMode, sentenceAnswerSummary } from './sentence-phonics.js';
import './practice-launch.js';
import { $, empty, esc, requireRole, showMessage, url, view } from './shell.js';
import { britishPhonetic, expandedEnglish, modes } from './questions.js';
import { favoriteButton } from './question-view.js';
import { playRecording, stopRecording } from './question-audio.js';
import { recordingPath } from './pronunciation.js';
import { mediaUrl } from './library-media.js';
import { practiceFavorites, practiceMistakes, practiceQuestionKey, setPracticeFavorite } from './study-room-data.js';
import { read, watch } from './store.js';

const content = $('#content');
const studentId = globalThis.LaokSession.student()?.id;
const favoritesView = view === 'favorites';
const title = favoritesView ? '我的收藏' : '错题库';
let entries = [];
let recording;
let uploadedUrl = '';
let audioRequest = 0;

function stopAudio() {
  audioRequest++;
  stopRecording(recording);
  if (uploadedUrl) URL.revokeObjectURL(uploadedUrl);
  uploadedUrl = '';
}

function render() {
  stopAudio();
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
      ${entries.length ? `<a class="room-button" href="${url(`student/practice/?${favoritesView ? 'favorites' : 'review'}=1`)}">
        ${favoritesView ? '练习收藏' : '复习错题'} →</a>` : ''}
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
    const sentence = question.context
      ? `<p lang="en">${esc(expandedEnglish(question.context.before))}＿＿${esc(expandedEnglish(question.context.after))}</p>` : '';
    const response = favoritesView ? '' : `<div><dt>你的答案</dt><dd class="room-wrong-answer">${esc(question.mode===sentenceMode?sentenceAnswerSummary(question,answer):submitted)}</dd></div>`;
    const prompt = question.mode === 'en-zh' ? question.word : question.context?.chinese || question.meaning || question.word;
    const source = recordingPath(question.mode===sentenceMode?question.item?.sentenceAudio:question.item?.audio || question.item?.sentenceAudio);
    const phonetic = question.mode===sentenceMode?'':britishPhonetic(question.item);
    const audio = source ? `<button type="button" class="room-word-speaker" data-phrase-audio="${esc(source)}"
        aria-label="播放${esc(question.word)}发音"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m11 4-6 5H2v6h3l6 5zM16 8a6 6 0 0 1 0 8m3-12a11 11 0 0 1 0 16"/></svg></button>` : '';
    return `<li class="room-mistake-card">
      <header><small>${esc(modes[question.mode])}</small><strong>${esc(prompt)}</strong></header>
      ${sentence}
      <dl>${response}
      <div><dt>正确答案</dt><dd class="room-right-answer">${esc(expected)}</dd></div></dl>
      ${phonetic ? `<span class="room-word-ipa" aria-label="英式 DJ 音标">${esc(phonetic)}</span>` : ''}
      ${audio}
      ${favoriteButton(key, Object.hasOwn(favorites, key))}
    </li>`;
  }).join('')}</ol>`;
}

if (requireRole('student')) {
  render();
  watch(render);
  window.addEventListener('pagehide', stopAudio);
  content.addEventListener('click', async event => {
    const speaker = event.target.closest('[data-phrase-audio]');
    if (speaker) {
      stopAudio();
      const request = audioRequest;
      const source = speaker.dataset.phraseAudio;
      const media = source.startsWith('media:');
      speaker.disabled = true;
      try {
        const src = media ? await mediaUrl(source.slice(6)) : new URL(source, url());
        if (!src) throw new Error('暂时无法播放本题录音。');
        if (!media && src.origin !== location.origin) throw new Error('暂时无法播放本题录音。');
        if (request !== audioRequest || !speaker.isConnected) {
          if (media) URL.revokeObjectURL(src);
          return;
        }
        if (media) uploadedUrl = src;
        if (!recording) {
          recording = new Audio();
          recording.hidden = true;
          document.body.append(recording);
        }
        recording.src = src;
        playRecording(recording);
      } catch (error) {
        if (request === audioRequest) showMessage(error.message, true);
      } finally { speaker.disabled = false; }
      return;
    }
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
