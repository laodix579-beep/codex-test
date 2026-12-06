import { esc, url } from './shell.js';
import { categories } from './catalog.js';
import { byId, legacyCloze, recordingFor } from './questions.js';

export function tileImage(image) {
  if (!image) return '';
  return `<span class="cw-art-tile" style="aspect-ratio:${image.aspect}">
    <img alt="" src="${url(image.src)}" decoding="async"
    style="width:${image.columns * 100}%;height:${image.rows * 100}%;transform:translate(-${image.column * 100 / image.columns}%,-${image.row * 100 / image.rows}%)">
    </span>`;
}

export function sceneImage(word) {
  if (!word?.image) return '<div class="cw-picture-missing">暂无场景图，请使用文字或录音提示。</div>';
  return `<figure class="cw-scene">${tileImage(word.image)}<figcaption hidden>场景图暂未加载。</figcaption></figure>`;
}

function audioPlayer(source, sentence) {
  if (!source) return '';
  return `<div class="cw-audio">
    <small>${sentence ? '听原句朗读' : 'GA 美式发音'}</small>
    <audio controls preload="metadata" src="${url(source)}" aria-label="${sentence ? '例句录音' : '单词录音'}"></audio>
    <button class="button quiet" type="button" data-replay>重听</button>
    <span class="cw-media-error" role="status" hidden>录音暂未加载，可点击重听重试。</span>
  </div>`;
}

function choiceFields(question, answer, illustrated = false) {
  return `<fieldset class="cw-choices"><legend class="sr-only">选择答案</legend>${question.options.map(({label, wordId}, index) =>
    `<label><input type="radio" name="answer" value="${esc(label)}"${label === answer ? ' checked' : ''}>
       ${illustrated ? tileImage(byId.get(wordId)?.image) : ''}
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

export function questionView(question, answer = '', { exam = false, practice = false, homework = false } = {}) {
  const word = byId.get(question.wordId);
  const {mode} = question;
  const revised = practice || question.promptVersion === 2;
  const letterBoxes = ['spell', 'dictation'].includes(mode) || mode === 'zh-en' && revised;
  const text = `<input class="cw-answer" name="answer" aria-label="输入英文答案" value="${esc(answer)}"
    autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="${letterBoxes ? question.word.length : 160}">`;
  const boxes = letterBoxes
    ? `<div class="cw-spell-input">${text}<div class="cw-slots" aria-hidden="true">${spellingSlots(question, answer)}</div></div>` : '';
  const player = audioPlayer(revised ? recordingFor(word, mode) : word?.audio, mode === 'cloze');
  const missingAudio = '<p role="status">这道题暂时没有录音，可以跳到下一题。</p>';
  let body;
  if (mode === 'listen') {
    body = `<h2>听录音，选择听到的英文</h2>${practice && player ? '' : player || missingAudio}${choiceFields(question, answer, exam)}`;
  } else if (mode === 'en-zh') {
    body = `<div class="cw-vocab-title"><strong>${esc(question.word)}</strong>
      ${word?.ipa ? `<span class="badge" aria-label="DJ 音标">${esc(word.ipa)}${player && !exam ? ' <button type="button" class="cw-inline-play" data-replay aria-label="播放读音">♪</button>' : ''}</span>` : ''}</div>
      <h2>请选择正确的中文意思</h2>${choiceFields(question, answer)}`;
  } else if (mode === 'cloze') {
    const { before, after, chinese } = question.context;
    body = `<div class="cw-vocab-title"><strong>${esc(chinese)}</strong></div>
      ${homework ? '<h2>请补全英文句子</h2>' : ''}
      <div class="cw-cloze"><span>${esc(before)}</span>${text}<span>${esc(after)}</span></div>
      <p class="cw-hint">词义提示 · ${esc(question.meaning)}</p>`;
  } else if (mode === 'zh-en' && revised) {
    body = `<h2>请输入对应的英文单词</h2><p class="cw-definition">${esc(question.meaning)}</p>${boxes}`;
  } else if (mode === 'zh-en') {
    const sentence = legacyCloze(word);
    body = `<div class="cw-vocab-title"><strong>${esc(sentence ? word.exampleZh : question.meaning)}</strong></div>
      <h2>请补全英文</h2><div class="cw-cloze">${sentence ? `<span>${esc(sentence[0])}</span>` : ''}
      ${text}${sentence ? `<span>${esc(sentence[1])}</span>` : ''}</div>
      ${sentence ? `<p class="cw-hint">词义提示 · ${esc(question.meaning)}</p>` : ''}`;
  } else if (mode === 'dictation') {
    body = `<h2>请听发音，写出你听到的单词。</h2>${player ? '' : missingAudio}${boxes}`;
  } else {
    body = `<div class="cw-vocab-title"><strong>单词拼写</strong><span class="badge">
      ${Array.from(question.word.replace(/\s/g, '')).length} 个字符</span></div><h2>请根据提示拼写单词</h2>
      <p class="cw-hint">${esc(question.meaning)}</p>
      ${boxes}
      <div class="cw-letter-bank"><span>选择字母</span>${question.letters.map(letter =>
        `<button class="button quiet" type="button" data-letter="${esc(letter)}">${esc(letter)}</button>`).join('')}
      ${question.word.includes(' ') ? '<button class="button quiet" type="button" data-letter=" ">空格</button>' : ''}
      <button class="button quiet" type="button" data-letter-back>退格</button></div>`;
  }
  let visual = '';
  if (mode === 'listen' && !exam) {
    visual = `<div class="cw-image-options">${question.options.map(option => sceneImage(byId.get(option.wordId))).join('')}</div>`;
  } else if (mode === 'cloze' || mode === 'spell' || !revised && mode !== 'listen' && mode !== 'dictation') {
    visual = sceneImage(word);
  } else if (practice && ['en-zh', 'zh-en'].includes(mode) && categories[0].image) {
    visual = `<div class="cw-neutral-art" aria-hidden="true">${tileImage(categories[0].image)}</div>`;
  }
  const atTop = mode === 'listen' ? practice : (!exam || letterBoxes);
  const supportingAudio = atTop ? (homework && mode === 'cloze' && player
    ? `<div class="student-audio-only">${player}</div>` : player) : '';
  return `<div class="cw-question" data-question-mode="${mode}">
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
    if (target instanceof HTMLImageElement && target.closest('.cw-art-tile')) {
      target.closest('.cw-art-tile').hidden = true;
      const caption = target.closest('.cw-scene')?.querySelector('figcaption');
      if (caption) caption.hidden = false;
    }
    if (target instanceof HTMLAudioElement && target.closest('.cw-audio')) {
      target.closest('.cw-audio').querySelector('.cw-media-error').hidden = false;
    }
  }, true);
}
