import { sentenceView } from './sentence-phonics-view.js';
import { sentenceLesson } from './sentence-phonics.js';
import { selectedGroups, phonicsLabels } from './phonics.js';
import { esc, url } from './shell.js';
import { britishPhonetic, byId, canonicalWord, englishWords, expandedEnglish, legacyCloze, norm, recordingFor } from './questions.js';
import { playRecording } from './question-audio.js';
import { recordingLabel, recordingPath } from './pronunciation.js';

export function favoriteButton(key, saved) {
  return `<button class="room-favorite-button" type="button" data-favorite-question="${esc(key)}" data-favorited="${saved}">
    <span class="room-favorite-star" aria-hidden="true"></span>
    <span class="room-favorite-add">收藏本题</span><span class="room-favorite-remove">取消收藏</span>
  </button>`;
}

export function tileImage(image) {
  if (!image) return '';
  return `<span class="cw-art-tile" style="aspect-ratio:${image.aspect}">
    <img alt="" src="${url(image.src)}" decoding="async"
    style="width:${image.columns * 100}%;height:${image.rows * 100}%;transform:translate(-${image.column * 100 / image.columns}%,-${image.row * 100 / image.rows}%)">
    </span>`;
}

export function sceneImage(word) {
  if (word?.imageId) return `<figure class="cw-scene cw-uploaded-scene"><img data-media-id="${esc(word.imageId)}" alt="情境配图"><figcaption hidden>图片暂未加载。</figcaption></figure>`;
  const image = word?.image || canonicalWord(word)?.image;
  if (!image) return '<div class="cw-picture-missing">暂无场景图，请使用文字或录音提示。</div>';
  return `<figure class="cw-scene">${tileImage(image)}<figcaption hidden>场景图暂未加载。</figcaption></figure>`;
}

const sentenceScenes = new Map([...byId.values()].map(word => [norm(word.example), word.image]));

export function sentenceContext(question) {
  const lesson = sentenceLesson(question);
  const visual = {
    imageId: question.item?.imageId,
    image: sentenceScenes.get(norm(lesson.text)),
  };
  return `<aside class="cw-sentence-context-card" aria-label="句意">
    <div class="cw-sentence-picture">${sceneImage(visual)}</div>
    <div class="cw-sentence-caption"><span>句意</span><p>${esc(lesson.chinese)}</p></div>
  </aside>`;
}

const replayIcon = () => `<button type="button" class="cw-replay-icon" data-replay aria-label="重播音频" title="重播音频">
  <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false">
    <path d="m11 4-6 5H2v6h3l6 5zM16 8a6 6 0 0 1 0 8m3-12a11 11 0 0 1 0 16"></path>
  </svg></button>`;

function audioPlayer(source, sentence, { exam = false, inline = false, fallback = '' } = {}) {
  if (!source) return '';
  const uploaded = source.startsWith('media:');
  return `<div class="cw-audio${inline ? ' cw-inline-audio' : ''}">
    ${inline ? '' : `<small>${sentence ? '听原句朗读' : recordingLabel(source)}</small>`}
    <audio ${inline ? ' hidden' : ' controls'} preload="metadata" ${uploaded ? `data-media-id="${esc(source.slice(6))}"${fallback ? ` data-fallback-src="${url(recordingPath(fallback))}"` : ''}` : `src="${url(source)}"`} aria-label="${sentence ? '例句录音' : '单词录音'}"></audio>
    ${inline ? '' : exam ? '<button class="button quiet" type="button" data-replay>重听</button>' : replayIcon()}
    <span class="cw-media-error" role="status" hidden>录音暂未加载，请点重播重试。</span>
  </div>`;
}

function choiceFields(question, answer, illustrated = false) {
  const hasIllustration = illustrated && question.options.every(option => option.image || option.imageId || byId.get(option.wordId)?.image);
  return `<fieldset class="cw-choices${hasIllustration ? ' cw-choices-illustrated' : ''}"><legend class="sr-only">选择答案</legend>${question.options.map(({ label, wordId, image, imageId }, index) =>
    `<label>${hasIllustration ? `<span class="cw-choice-photo">${sceneImage({ image: image || byId.get(wordId)?.image, imageId })}</span>` : ''}
      <span class="cw-choice-caption"><input type="radio" name="answer" value="${esc(label)}"${label === answer ? ' checked' : ''}>
        <span>${String.fromCharCode(65 + index)}. ${esc(question.mode === 'listen' ? expandedEnglish(label) : label)}</span></span></label>`).join('')}</fieldset>`;
}

export function spellingSlots(question, answer = '') {
  const letters = Array.from(answer.replace(/[^a-z0-9]/gi, ''));
  let index = 0;
  return Array.from(question.word, char => {
    if (char === ' ') return '<span class="cw-letter-gap" aria-hidden="true"></span>';
    if (!/[a-z0-9]/i.test(char)) return `<span class="cw-static-punctuation">${esc(char)}</span>`;
    const value = letters[index++] || '';
    return `<span class="cw-letter">${esc(value)}</span>`;
  }).join('');
}

function wordFields(question, answer, practice) {
  const words = englishWords(question.expected, { contractionSlots: question.contractionSlots });
  const typed = answer.split(' ');
  return `<span class="cw-word-inputs${practice ? ' cw-word-underlines' : ''}">
    ${words.map(({ word, suffix }, index) => {
      const value = index + 1 === words.length ? typed.slice(index).join(' ') : typed[index] || '';
      const label = words.length === 1 ? '输入英文答案' : `输入英文答案，第 ${index + 1} 个单词`;
      const expanded = expandedEnglish(word);
      return `<span class="cw-word-unit"><input type="text" class="cw-answer" name="answer" aria-label="${label}" value="${esc(value)}"
        data-expected-word="${esc(word)}"${question.contractionSlots && expanded !== word ? ` data-full-form="${esc(expanded)}"` : ''}
        style="--cw-word-width:${Math.max(6, Math.min(word.length + 3, 20))}ch" autocomplete="off" autocorrect="off"
        autocapitalize="off" spellcheck="false" maxlength="160">${suffix ? `<span class="cw-answer-punctuation" aria-hidden="true">${esc(suffix)}</span>` : ''}</span>`;
    }).join('')}
    </span>`;
}

function wordTitle(word, prompt, replay) {
  const phonetic = britishPhonetic(word);
  return `<div class="cw-vocab-title"><strong>${esc(prompt)}</strong>
    ${phonetic ? `<span class="badge" aria-label="英式 DJ 音标">${esc(phonetic)}</span>` : ''}
    ${replay ? replayIcon() : ''}</div>`;
}

export function phonicsSlots(spec, chosen, solved = false) {
  return spec.groups.map((group, index) => {
    const separator = spec.separators?.[index];
    const classes = ['cw-phonics-slot', index === chosen.length && !solved ? 'is-current' : '',
      chosen[index] ? 'has-value' : '', group.length>2?'is-wide':'', spec.silent?.includes(index) && chosen[index]?.toLowerCase() === group.toLowerCase() ? 'is-silent' : '',
      spec.splitPairs?.some(pair => pair.includes(index)) ? 'is-split' : ''].filter(Boolean).join(' ');
    return `${separator ? `<span class="cw-phonics-separator" aria-label="${separator === ' ' ? '空格' : separator === "'" ? '撇号' : '连字符'}">${separator === ' ' ? '·' : esc(separator)}</span>` : ''}<span class="${classes}" data-silent="${spec.silent?.includes(index) ? esc(group) : ''}">${esc(chosen[index] || '')}</span>`;
  }).join('');
}

export function correctAnswerView(question) {
  const word = question.item || byId.get(question.wordId);
  const phonetic = britishPhonetic(word);
  const source = recordingFor(word, question.mode);
  const audio = audioPlayer(source, question.mode === 'cloze', { inline: true,
    fallback: question.mode === 'cloze' ? word?.fallbackSentenceAudio : word?.fallbackAudio || canonicalWord(word)?.audio });
  const context = question.context;
  const illustration = ['cloze', 'listen', 'phonics'].includes(question.mode) ? sceneImage(word) : '';
  const term = esc(expandedEnglish(context ? question.expected : question.word));
  const sentence = context ? `${esc(expandedEnglish(context.before))}<strong>${term}</strong>${esc(expandedEnglish(context.after))}` : `<strong>${term}</strong>`;
  return `<section class="cw-solved" aria-label="答对页">
    ${audio}${illustration}
    ${question.phonics ? `<div class="cw-phonics-solved">${phonicsSlots(question.phonics, question.phonics.groups, true)}</div>${question.phonics.note ? `<p class="cw-phonics-solved-note">${esc(question.phonics.note)}</p>` : ''}` : ''}
    <div class="cw-solved-sentence"><span>${sentence}</span>${source ? replayIcon() : ''}</div>
    ${phonetic ? `<span class="badge" aria-label="英式 DJ 音标">${esc(phonetic)}</span>` : ''}
    <p class="cw-solved-meaning">${esc(context?.chinese || question.meaning)}</p>
    <div class="cw-correct-feedback" role="status"><h2><span aria-hidden="true">✓</span> 回答正确！</h2>
      ${word?.example && !context ? `<p>${esc(expandedEnglish(word.example))}</p><p>${esc(word.exampleZh)}</p>` : ''}
      ${context ? `<p>${term} · ${esc(question.meaning)}</p>` : ''}</div></section>`;
}

export function questionView(question, answer = '', { exam = false, practice = false, homework = false, selfTest = false } = {}) {
  const word = question.item || byId.get(question.wordId);
  const { mode } = question;
  if (mode === 'phonics') {
    const chosen = selectedGroups(answer);
    const used = [...chosen];
    const { groups, candidates } = question.phonics;
    return `<div class="cw-question cw-phonics-question" data-question-mode="phonics" data-long="${groups.length > 5}">
      ${audioPlayer(recordingFor(word, mode), false, { inline: true, fallback: word?.fallbackAudio || canonicalWord(word)?.audio })}
      <h2>听单词，选择字母组合</h2>
      <span class="cw-phonics-kind">${esc(phonicsLabels[question.phonics.type] || '字母组合')}</span>
      ${sceneImage(word)}
      <p class="cw-phonics-meaning">${esc(question.meaning)} ${replayIcon()}</p>
      <input type="hidden" name="answer" data-phonics-answer data-slots="${groups.length}" value="${esc(answer)}">
      <div class="cw-phonics-answer" aria-label="按顺序选择的字母组合">
        <div class="cw-phonics-slots">${phonicsSlots(question.phonics, chosen)}</div>
        <button class="button quiet" type="button" data-phonics-undo${chosen.length ? '' : ' disabled'}>撤回</button>
      </div>
      <p class="cw-phonics-help">${question.phonics.separators ? '按顺序选择拼写组合，空格和连字符已给出' : '点选下方卡片，按顺序拼成单词'}</p>
      ${question.phonics.note ? `<details class="cw-phonics-tip"><summary>拼读提示</summary><p>${esc(question.phonics.note)}</p></details>` : ''}
      <div class="cw-phonics-bank" role="group" aria-label="字母组合">
        <h3>字母组合</h3><div>${candidates.map(group => {
          const index = used.indexOf(group);
          if (index >= 0) used.splice(index, 1);
          return `<button type="button" class="cw-phonics-card${group.length > 2 ? ' is-wide' : ''}${index >= 0 ? ' is-used' : ''}" data-phonics-group="${esc(group)}"${index >= 0 || chosen.length >= groups.length ? ' disabled' : ''}>${esc(group)}</button>`;
        }).join('')}</div>
      </div><span class="sr-only cw-phonics-status" aria-live="polite">已选择 ${chosen.length} / ${groups.length} 组</span>
    </div>`;
  }
  if (mode === 'sentence-phonics') return sentenceView(question, answer, {audioPlayer, replayIcon, phonicsSlots});
  const study = practice || homework;
  const revised = practice || question.promptVersion === 2;
  const letterBoxes = ['spell', 'dictation'].includes(mode) || mode === 'zh-en' && revised;
  const text = study ? wordFields(question, answer, practice)
    : `<input class="cw-answer" name="answer" aria-label="输入英文答案" value="${esc(answer)}"
      autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="${letterBoxes ? question.word.length : 160}">`;
  const input = letterBoxes && !study
    ? `<div class="cw-spell-input">${text}<div class="cw-slots" aria-hidden="true">${spellingSlots(question, answer)}</div></div>`
    : text;
  const inline = practice || homework && ['en-zh', 'zh-en', 'cloze'].includes(mode);
  const source = revised ? recordingFor(word, mode, { exam: exam || selfTest }) : recordingPath(word?.audio);
  const player = audioPlayer(source, mode === 'cloze', { exam, inline,
    fallback: mode === 'cloze' ? word?.fallbackSentenceAudio : word?.fallbackAudio || canonicalWord(word)?.audio });
  const speaker = inline && source ? replayIcon() : '';
  const missingAudio = '<p role="status">这道题暂时没有录音，可以跳到下一题。</p>';
  let body;
  if (mode === 'listen') {
    body = `<h2 class="cw-listen-prompt"><span>听录音，选择听到的英文</span>${speaker}</h2>
      ${practice ? '' : player}${source ? '' : missingAudio}${choiceFields(question, answer, exam || practice)}`;
  } else if (mode === 'en-zh') {
    body = wordTitle(word, expandedEnglish(question.word), Boolean(source && study))
      + `<h2>请选择正确的中文意思</h2>${choiceFields(question, answer)}`;
  } else if (mode === 'cloze') {
    const { before, after, chinese } = question.context;
    body = `<div class="cw-vocab-title"><strong>${esc(chinese)}</strong>${speaker}</div>
      ${homework ? '<h2>请补全英文句子</h2>' : ''}
      <div class="cw-cloze">${before ? `<span>${esc(expandedEnglish(before))}</span>` : ''}${text}
      ${after ? `<span>${esc(expandedEnglish(after))}</span>` : ''}</div>
      <p class="cw-hint">词义提示 · ${esc(question.meaning)}</p>`;
  } else if (mode === 'zh-en' && revised) {
    body = `<h2>请输入对应的英文单词</h2><p class="cw-definition">${esc(question.meaning)}${speaker}</p>${input}`;
  } else if (mode === 'zh-en') {
    const sentence = legacyCloze(word);
    body = `<div class="cw-vocab-title"><strong>${esc(sentence ? word.exampleZh : question.meaning)}</strong>
      ${speaker}</div>
      <h2>请补全英文</h2><div class="cw-cloze">${sentence ? `<span>${esc(sentence[0])}</span>` : ''}
      ${text}${sentence ? `<span>${esc(sentence[1])}</span>` : ''}</div>
      ${sentence ? `<p class="cw-hint">词义提示 · ${esc(question.meaning)}</p>` : ''}`;
  } else if (mode === 'dictation') {
    body = `<h2 class="cw-listen-prompt"><span>请听发音，写出你听到的单词。</span>${speaker}</h2>${player ? '' : missingAudio}${input}`;
  } else {
    body = `<div class="cw-vocab-title"><strong>单词拼写</strong><span class="badge">
      ${Array.from(question.word.replace(/[^a-z0-9]/gi, '')).length} 个字符</span></div><h2>请根据提示拼写单词</h2>
      <p class="cw-hint">${esc(question.meaning)}</p>
      ${input}
      <div class="cw-letter-bank"><span>选择字母</span>${question.letters.map(letter =>
        `<button class="button quiet" type="button" data-letter="${esc(letter)}">${esc(letter)}</button>`).join('')}
      ${question.word.includes(' ') ? '<button class="button quiet" type="button" data-letter=" ">空格</button>' : ''}
      <button class="button quiet" type="button" data-letter-back>退格</button></div>`;
  }
  let visual = '';
  if (mode === 'listen' && homework) {
    visual = `<div class="cw-image-options">${question.options.map(option => sceneImage(byId.get(option.wordId))).join('')}</div>`;
  } else if (mode === 'cloze' || mode === 'spell' && !practice || !revised && !['listen', 'dictation'].includes(mode)) {
    visual = sceneImage(word);
  }
  const atTop = !practice && mode !== 'listen' && (!exam || letterBoxes);
  const multipleWords = study && !question.options.length
    && englishWords(question.expected, { contractionSlots: question.contractionSlots }).length > 1;
  return `<div class="cw-question${practice && !visual ? ' cw-centered-question' : ''}" data-question-mode="${mode}">
    ${atTop ? player : ''}<div class="cw-question-body${visual ? ' has-visual' : ''}">${visual}
      <div class="cw-prompt">${body}${practice ? player : ''}
        ${multipleWords ? '<p class="cw-word-help">空格或 Enter 切换单词；填完后再按一次提交。</p>' : ''}</div></div></div>`;
}

export function questionClick(button, root) {
  if (button.hasAttribute('data-replay')) {
    playRecording(root.querySelector('audio'));
    return true;
  }
  if (button.hasAttribute('data-letter') || button.hasAttribute('data-letter-back')) {
    const fields = Array.from(root.querySelectorAll('input[name="answer"]'));
    const group = root.querySelector('.cw-word-inputs');
    const index = Number(group?.dataset.focusedWord || 0);
    const input = fields[index];
    if (!input) return true;
    if (group && button.dataset.letter === ' ') {
      fields[index + 1]?.focus();
      return true;
    }
    input.value = button.hasAttribute('data-letter-back') ? Array.from(input.value).slice(0, -1).join('')
      : (input.value + button.dataset.letter).slice(0, input.maxLength);
    input.dispatchEvent(new InputEvent('input', {
      bubbles: true, inputType: button.hasAttribute('data-letter-back') ? 'deleteContentBackward' : 'insertText',
      data: button.dataset.letter ?? null,
    }));
    input.focus();
    return true;
  }
  return false;
}

export function registerMediaFallback(root) {
  root.addEventListener('focusin', ({ target }) => {
    const group = target.closest('.cw-word-inputs');
    if (group) group.dataset.focusedWord = Array.from(group.querySelectorAll('input')).indexOf(target);
  });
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
