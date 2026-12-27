import { esc } from './shell.js';
import { sentenceProgress, sentenceWordSpec, sentenceLesson, sentenceChunks, sentenceBlockRecording } from './sentence-phonics.js';
import { phonicsLabels, selectedGroups } from './phonics.js';
import { recordingPath } from './pronunciation.js';

export function sentenceSteps(question, answer) {
  const progress = sentenceProgress(question, answer);
  const steps = ['拼单词', '组短句', '读整句'];
  return `<nav class="cw-sentence-steps" aria-label="短句练习步骤">${steps.map((label, index) => {
    const complete = index < progress.unlocked;
    const current = index === progress.stage;
    return `<button type="button" data-sentence-stage="${index}"${index > progress.unlocked ? ' disabled' : ''}${current ? ' aria-current="step"' : ''}${complete ? ' data-complete="true"' : ''}>
      <span class="cw-sentence-step-number" aria-hidden="true">${complete && !current ? '✓' : index + 1}</span>
      <span>${label}</span></button>`;
  }).join('<span class="cw-sentence-step-line" aria-hidden="true"></span>')}</nav>`;
}

export function sentenceQuestionPicker({ questions, graded, index }) {
  const answered = questions.map(question => graded[question.id] === true);
  const done = answered.filter(Boolean).length;
  return `<header class="cw-sentence-picker-head">
      <h2 id="cw-sentence-picker-title">选择题目</h2>
      <form method="dialog">
        <button class="cw-sentence-picker-close" type="submit" aria-label="关闭选题">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg>
        </button>
      </form>
    </header>
    <ul class="cw-sentence-picker-legend">
      <li class="is-answered">已答 ${done}</li>
      <li>未答 ${questions.length - done}</li>
      <li class="is-current">当前题</li>
    </ul>
    <div class="cw-sentence-picker-grid" role="group" aria-label="本轮题号">${answered.map((complete, i) => {
      const current = i === index;
      return `<button class="cw-sentence-picker-number${complete ? ' is-answered' : ''}" type="button" data-sentence-question="${i}"
        aria-label="第 ${i + 1} 题，${complete ? '已答' : '未答'}"${current ? ' aria-current="step" autofocus' : ''}>
        ${i + 1}${complete ? '<span aria-hidden="true">✓</span>' : ''}</button>`;
    }).join('')}</div>`;
}

function readingStrip(question, lesson, speaker) {
  const chunks = lesson.chunks.map(chunk => {
    const parts = lesson.grammar.filter(part => part.start >= chunk.start && part.end <= chunk.end);
    return `<div class="cw-reading-chunk" data-reading-chunk="${esc(chunk.text)}">${parts.map(part => {
      const words = lesson.tokens.slice(part.start, part.end).map((token, offset) => {
        const spec = sentenceWordSpec(question, part.start + offset);
        return `<span class="cw-reading-word" data-reading-word="${esc(token.key)}">
          <strong>${esc(token.text + token.after.trim())}</strong>
          <span class="cw-reading-ipa${spec.ipa ? '' : ' is-name'}" aria-label="${spec.ipa ? '英式词典音标' : '姓名读音'}">${esc(spec.ipa || spec.ipaHint)}</span>
        </span>`;
      }).join(' ');
      const playable = sentenceBlockRecording(part.text, 'en-US');
      return `<button type="button" class="cw-reading-part" data-role="${esc(part.role)}"
        data-sentence-block="${part.start}" aria-label="听${esc(part.role)} ${esc(part.text)}"${playable ? '' : ' disabled'}>
        <b class="cw-reading-role" lang="zh-CN">${esc(part.role)}${playable ? speaker : ''}</b>
        <span class="cw-reading-words">${words}</span>
        <small class="cw-reading-meaning" lang="zh-CN">${esc(part.chinese || chunk.chinese)}</small>
      </button>`;
    }).join('')}</div>`;
  }).join('');
  return `<div class="cw-sentence-reading-chunks" lang="en" aria-label="${esc(lesson.text)}">${chunks}</div>`;
}

export function sentenceAudio(question, progress) {
  if (progress.stage === 0) {
    const word = sentenceWordSpec(question, progress.index);
    return { source: recordingPath(word.audio || question.item.sentenceAudio), context: !word.audio,
      fallback: word.audio ? '' : question.item.fallbackSentenceAudio, rate: 1 };
  }
  return { source: recordingPath(question.item.sentenceAudio), context: true,
    fallback: question.item.fallbackSentenceAudio, rate: progress.stage === 2 ? progress.rate : 1 };
}

function heading(title, side = '') {
  return `<div class="cw-sentence-task-heading"><h2>${title}</h2>${side}</div>`;
}

function spellingView(question, lesson, progress, voice, speaker, phonicsSlots) {
  const word = sentenceWordSpec(question, progress.index);
  const chosen = selectedGroups(progress.words[progress.index]);
  const remaining = [...chosen];
  const count = `<p class="cw-sentence-word-count">单词 ${progress.index + 1} / ${lesson.tokens.length}</p>`;
  const audioLabel = voice.context ? '听整句' : '听单词';
  const candidates = word.candidates.map(group => {
    const index = remaining.indexOf(group);
    const used = index >= 0;
    if (used) remaining.splice(index, 1);
    return `<button type="button" class="cw-phonics-card${group.length > 2 ? ' is-wide' : ''}${used ? ' is-used' : ''}"
      data-phonics-group="${esc(group)}"${used || chosen.length >= word.groups.length ? ' disabled' : ''}>${esc(group)}</button>`;
  }).join('');
  return `${heading('听读音，拼出单词', count)}
    <div class="cw-phonics-meaning">
      <span>词义 <strong>${esc(word.meaning)}</strong></span>
      <button type="button" class="button quiet cw-sentence-replay" data-replay>${speaker}${audioLabel}</button>
    </div>
    ${voice.context ? '<p class="cw-sentence-context">结合整句听当前词的发音</p>' : ''}
    <input type="hidden" name="answer" data-sentence-word-answer data-phonics-answer data-slots="${word.groups.length}" value="${esc(progress.words[progress.index])}">
    <div class="cw-phonics-answer" aria-label="按顺序选择的字母组合">
      <div class="cw-phonics-slots">${phonicsSlots(word, chosen)}</div>
      <button type="button" class="button quiet cw-sentence-undo" data-phonics-undo${chosen.length ? '' : ' disabled'}>撤回</button>
    </div>
    <div class="cw-sentence-select is-spelling">
      <p class="cw-phonics-help">按顺序点选字母组合</p>
      <details class="cw-phonics-tip">
        <summary>拼读提示</summary>
        <p><b>${esc(phonicsLabels[word.type] || (word.type === 'proper-name' ? '人名' : '字母组合'))}</b>　${esc(word.note || '听清发音，再把相应的字母组合连在一起。')}</p>
      </details>
      <div class="cw-phonics-bank" role="group" aria-label="字母组合"><div>${candidates}</div></div>
    </div>
    <span class="sr-only cw-phonics-status" aria-live="polite">已选择 ${chosen.length} / ${word.groups.length} 组</span>`;
}

function assemblyView(question, progress, speaker) {
  const tokens = sentenceChunks(question);
  const options = tokens.map((_, index) => index).reverse();
  if (options.length > 2) options.push(options.shift());
  const replay = `<button class="button quiet cw-sentence-replay" type="button" data-replay>${speaker}听整句</button>`;
  const slots = tokens.map((token, index) => {
    const placed = tokens[progress.assembly[index]];
    const state = placed ? ' is-filled' : index === progress.assembly.length ? ' is-current' : '';
    const punctuation = token.after.trim();
    return `<span class="cw-sentence-order-unit">
      <span class="cw-sentence-slot-stack">
        ${token.hint ? `<small class="cw-sentence-chunk-hint">${esc(token.hint)}</small>` : ''}
        <span class="cw-sentence-word-slot${state}" data-sentence-slot="${index}">
          <strong lang="en">${esc(placed?.text || '')}</strong><small>${esc(placed?.chinese || '')}</small>
        </span>
      </span>${punctuation ? `<span class="cw-sentence-punctuation" aria-hidden="true">${esc(punctuation)}</span>` : ''}
    </span>`;
  }).join('');
  const bank = options.map(id => {
    const used = progress.assembly.includes(id);
    return `<button type="button" class="cw-sentence-tile${used ? ' is-used' : ''}" data-sentence-tile="${id}"${used || progress.assembly.length >= tokens.length ? ' disabled' : ''}>
      <strong lang="en">${esc(tokens[id].text)}</strong><small>${esc(tokens[id].chinese)}</small>
    </button>`;
  }).join('');
  return `${heading('按词块，组成短句', replay)}
    <div class="cw-sentence-assembly">
      <div class="cw-sentence-order-tools"><span>我的句子</span><button class="button quiet cw-sentence-undo" type="button" data-sentence-undo${progress.assembly.length ? '' : ' disabled'}>撤回</button></div>
      <div class="cw-sentence-order" aria-label="按顺序组成句子">${slots}</div>
    </div>
    <div class="cw-sentence-select">
      <p class="cw-phonics-help">按顺序点选下方词块</p>
      <div class="cw-sentence-word-bank" role="group" aria-label="词块卡片">${bank}</div>
    </div>`;
}

function readingView(question, lesson, progress, speaker) {
  const instruction = progress.read ? '本句三个步骤已完成' : progress.heard
    ? '现在请自己读一遍，再点下方按钮' : '播放结束后，自己读一遍';
  const extension = lesson.extension;
  const extra = lesson.note || extension ? `<details class="cw-sentence-more"><summary>${extension ? '句子理解与选练' : '句子理解'}</summary>
    ${lesson.note ? `<p class="cw-sentence-structure-note">${esc(lesson.note)}</p>` : ''}
    ${extension ? `<aside class="cw-sentence-extension"><h3>换个词块，说一说</h3>
      <div class="cw-sentence-replacement"><span lang="en">${esc(extension.from)}</span><b aria-label="替换为">→</b><span lang="en">${esc(extension.to)}</span></div>
      <p lang="en">${esc(extension.text)}</p><p>${esc(extension.chinese)}</p>
    </aside>` : ''}
  </details>` : '';
  return `${heading('听一遍，再跟读', '<span class="cw-sentence-ipa-label">英式词典音标</span>')}
    <div class="cw-sentence-block-list">
      <p class="cw-sentence-block-hint">点词块，听它的发音</p>
      ${readingStrip(question, lesson, speaker)}
      <audio data-sentence-block-audio hidden preload="none"></audio>
      <p class="cw-sentence-block-status" data-sentence-block-status role="status"></p>
    </div>
    <div class="cw-sentence-voice-actions">
      <button type="button" class="button quiet" data-sentence-rate="1" aria-pressed="${progress.rate === 1}">${speaker}正常速度</button>
      <button type="button" class="button quiet" data-sentence-rate="0.8" aria-pressed="${progress.rate === .8}">${speaker}慢速重听</button>
    </div>
    <p class="cw-sentence-read-instruction" role="status" data-sentence-read-status>${instruction}</p>
    ${extra}`;
}

export function sentenceView(question, answer, {audioPlayer, replayIcon, phonicsSlots}) {
  const progress = sentenceProgress(question, answer);
  const lesson = sentenceLesson(question);
  const speaker = replayIcon().match(/<svg[\s\S]*<\/svg>/)?.[0] || '';
  const voice = sentenceAudio(question, progress);
  const audio = audioPlayer(voice.source, voice.context, { inline: true, fallback: voice.fallback });
  const body = progress.stage === 0 ? spellingView(question, lesson, progress, voice, speaker, phonicsSlots)
    : progress.stage === 1 ? assemblyView(question, progress, speaker)
      : readingView(question, lesson, progress, speaker);
  return `<section class="cw-question cw-sentence-question" data-question-mode="sentence-phonics" data-sentence-step="${progress.stage}">
    ${audio}<div class="cw-sentence-body">${body}</div>
  </section>`;
}

export function sentenceControls(question, answer, {previousDisabled = false, nextLabel = '下一题'} = {}) {
  const progress = sentenceProgress(question, answer);
  if (progress.stage === 2) {
    return `<div class="cw-practice-controls cw-sentence-reading-controls">
      <button class="button quiet" type="button" data-sentence-rate="1">再听一次</button>
      <button class="button primary" type="submit" form="cw-practice-form" data-study-key="check" data-sentence-read${progress.heard ? '' : ' disabled'}>${progress.read ? nextLabel : '我读完了，' + nextLabel}<span aria-hidden="true">→</span></button>
    </div>`;
  }
  return `<div class="cw-practice-controls cw-sentence-answer-controls">
    <div class="cw-sentence-navigation">
      <button type="button" class="button quiet" data-practice="previous" data-study-key="previous"${previousDisabled ? ' disabled' : ''}><span aria-hidden="true">‹</span> 上一题</button>
      <button type="button" class="button quiet" data-practice="next" data-study-key="next">${nextLabel} <span aria-hidden="true">›</span></button>
    </div>
    <button type="button" class="button quiet" data-practice="reveal" data-study-key="reveal">查看答案</button>
    <button class="button primary" type="submit" form="cw-practice-form" data-study-key="check">提交答案 <span aria-hidden="true">→</span></button>
  </div>`;
}
