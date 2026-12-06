import { esc, url } from './shell.js';
import { byId, cloze } from './questions.js';

export function sceneImage(word) {
  const image = word?.image;
  if (!image) return '<div class="cw-picture-missing">暂无场景图，请使用文字或录音提示。</div>';
  return `<figure class="cw-scene"><div class="cw-scene-tile" style="aspect-ratio:${image.aspect}">
    <img alt="" src="${url(image.src)}" decoding="async" style="width:${image.columns * 100}%;height:${image.rows * 100}%;transform:translate(-${image.column * 100 / image.columns}%,-${image.row * 100 / image.rows}%)">
    </div><figcaption hidden>场景图暂未加载。</figcaption></figure>`;
}

export function audioPlayer(word) {
  if (!word?.audio) return '';
  return `<div class="cw-audio">
    <small>GA 美式发音</small><audio controls preload="metadata" src="${url(word.audio)}" aria-label="单词录音"></audio>
    <button class="button quiet" type="button" data-replay>重听</button>
    <span class="cw-media-error" role="status" hidden>录音暂未加载，可点击重听重试。</span>
  </div>`;
}

function choiceFields(question, answer) {
  return `<fieldset class="cw-choices"><legend class="sr-only">选择答案</legend>${question.options.map(({label}, index) =>
    `<label><input type="radio" name="answer" value="${esc(label)}"${label === answer ? ' checked' : ''}>
       <span>${String.fromCharCode(65 + index)}. ${esc(label)}</span></label>`).join('')}</fieldset>`;
}

export function spellingSlots(question, answer = '') {
  const letters = Array.from(answer.replace(/\s/g, ''));
  let index = 0;
  return Array.from(question.word, char => {
    if (char === ' ') return '<span class="cw-letter-gap" aria-hidden="true"></span>';
    const value = letters[index++] || '';
    return `<span class="cw-letter">${esc(value)}</span>`;
  }).join('');
}

export function questionView(question, answer = '', { exam = false } = {}) {
  const word = byId.get(question.wordId);
  const text = `<input class="cw-answer" name="answer" aria-label="输入英文答案" value="${esc(answer)}"
    autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="${question.mode === 'spell' ? question.word.length : 160}">`;
  const player = audioPlayer(word);
  let body;
  if (question.mode === 'listen') {
    body = `<h2>听录音，选择听到的英文</h2>${player || '<p role="status">这道题暂时没有录音，可以跳到下一题。</p>'}${choiceFields(question, answer)}`;
  } else if (question.mode === 'en-zh') {
    body = `<div class="cw-vocab-title"><strong>${esc(question.word)}</strong>
      ${word?.ipa ? `<span class="badge" aria-label="DJ 音标">${esc(word.ipa)}${player && !exam ? ' <button type="button" class="cw-inline-play" data-replay aria-label="播放读音">♪</button>' : ''}</span>` : ''}</div>
      <h2>请选择正确的中文意思</h2>${choiceFields(question, answer)}`;
  } else if (question.mode === 'zh-en') {
    const sentence = cloze(word);
    body = `<div class="cw-vocab-title"><strong>${esc(sentence ? word.exampleZh : question.meaning)}</strong></div>
      <h2>请补全英文</h2><div class="cw-cloze">${sentence ? `<span>${esc(sentence[0])}</span>` : ''}
      ${text}${sentence ? `<span>${esc(sentence[1])}</span>` : ''}</div>
      ${sentence ? `<p class="cw-hint">词义提示 · ${esc(question.meaning)}</p>` : ''}`;
  } else {
    body = `<div class="cw-vocab-title"><strong>单词拼写</strong><span class="badge">
      ${Array.from(question.word.replace(/\s/g, '')).length} 个字符</span></div><h2>请根据提示拼写单词</h2>
      <p class="cw-hint">${esc(question.meaning)}</p>
      <div class="cw-spell-input">${text}<div class="cw-slots" aria-hidden="true">${spellingSlots(question, answer)}</div></div>
      <div class="cw-letter-bank"><span>选择字母</span>${question.letters.map(letter =>
        `<button class="button quiet" type="button" data-letter="${esc(letter)}">${esc(letter)}</button>`).join('')}
      ${question.word.includes(' ') ? '<button class="button quiet" type="button" data-letter=" ">空格</button>' : ''}
      <button class="button quiet" type="button" data-letter-back>退格</button></div>`;
  }
  const gallery = question.mode === 'listen' && !exam
    ? `<div class="cw-image-options">${question.options.map(option => sceneImage(byId.get(option.wordId))).join('')}</div>` : '';
  const visual = question.mode === 'listen' ? gallery : sceneImage(word);
  const supportingAudio = question.mode !== 'listen' && (!exam || question.mode === 'spell') ? player : '';
  return `<div class="cw-question" data-question-mode="${question.mode}">
    ${supportingAudio}<div class="cw-question-body${visual ? ' has-visual' : ''}">${visual}
      <div class="cw-prompt">${body}</div></div></div>`;
}

export function questionClick(button, root) {
  if (button.hasAttribute('data-replay')) {
    const audio = root.querySelector('audio');
    if (audio) {
      const hint = root.querySelector('.cw-media-error');
      if (audio.error) audio.load();
      audio.currentTime = 0;
      audio.play().then(() => { if (hint) hint.hidden = true; }).catch(() => { if (hint) hint.hidden = false; });
    }
    return true;
  }
  if (button.hasAttribute('data-letter') || button.hasAttribute('data-letter-back')) {
    const input = root.querySelector('input[name="answer"]');
    if (!input) return true;
    input.value = button.hasAttribute('data-letter-back') ? Array.from(input.value).slice(0, -1).join('')
      : (input.value + button.dataset.letter).slice(0, input.maxLength);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
    return true;
  }
  return false;
}

export function registerMediaFallback(root) {
  root.addEventListener('error', ({ target }) => {
    if (target instanceof HTMLImageElement && target.closest('.cw-scene')) {
      target.parentElement.hidden = true;
      target.closest('figure').querySelector('figcaption').hidden = false;
    }
    if (target instanceof HTMLAudioElement && target.closest('.cw-audio')) {
      target.closest('.cw-audio').querySelector('.cw-media-error').hidden = false;
    }
  }, true);
}
