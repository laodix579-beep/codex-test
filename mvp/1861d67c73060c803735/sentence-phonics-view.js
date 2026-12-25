import { esc } from './shell.js';
import { sentenceProgress, sentenceWordSpec } from './sentence-phonics.js';
import { phonicsLabels, selectedGroups } from './phonics.js';
import { recordingPath } from './pronunciation.js';

export function sentenceAudio(question, progress) {
  if (progress.stage === 0) {
    const word = sentenceWordSpec(question,progress.index);
    return { source: recordingPath(word.audio || question.item.sentenceAudio), context: !word.audio,
      fallback: word.audio ? '' : question.item.fallbackSentenceAudio, rate:1 };
  }
  return { source: recordingPath(question.item.sentenceAudio), context:true,
    fallback:question.item.fallbackSentenceAudio, rate:progress.stage===2?progress.rate:1 };
}

export function sentenceView(question, answer, helpers) {
  const progress = sentenceProgress(question,answer);
  const { audioPlayer, replayIcon, sceneImage, phonicsSlots } = helpers;
  const voice = sentenceAudio(question,progress);
  const step = `<nav class="cw-sentence-steps" aria-label="短句练习步骤">${['拼单词','组短句','读整句'].map((label,i) =>
    `<button type="button" data-sentence-stage="${i}"${i>progress.unlocked?' disabled':''}${i===progress.stage?' aria-current="step"':''}><span>${i+1}</span> ${label}</button>`).join('')}</nav>`;
  const audio = audioPlayer(voice.source,voice.context,{inline:true,fallback:voice.fallback});
  let body;
  if (progress.stage === 0) {
    const word = sentenceWordSpec(question,progress.index);
    const chosen = selectedGroups(progress.words[progress.index]);
    const remaining = [...chosen];
    const image = helpers.wordImage?.(word.text) || question.item;
    body = `<h2>听读音，拼出单词</h2><p class="cw-sentence-word-count">单词 ${progress.index+1} / ${question.sentence.tokens.length}</p>
      <div class="cw-sentence-picture">${sceneImage(image)}</div>
      <p class="cw-phonics-meaning"><strong>${esc(word.meaning)}</strong><button type="button" class="button quiet cw-sentence-replay" data-replay aria-label="${voice.context?'听整句':'播放单词'}">${voice.context?'听整句':'播放单词'} ${replayIcon().match(/<svg[\s\S]*<\/svg>/)?.[0]||'🔊'}</button></p>
      ${voice.context?'<p class="cw-sentence-context">结合整句听当前词的发音</p>':''}
      <p class="cw-sentence-chinese">${esc(question.sentence.chinese)}</p>
      <input type="hidden" name="answer" data-sentence-word-answer data-phonics-answer data-slots="${word.groups.length}" value="${esc(progress.words[progress.index])}">
      <div class="cw-phonics-answer"><div class="cw-phonics-slots">${phonicsSlots(word,chosen)}</div><button type="button" class="button quiet" data-phonics-undo${chosen.length?'':' disabled'}>撤回</button></div>
      <p class="cw-phonics-help">按顺序点选字母组合</p>
      <div class="cw-phonics-bank"><div>${word.candidates.map(group=>{
        const index=remaining.indexOf(group);if(index>=0)remaining.splice(index,1);
        return `<button type="button" class="cw-phonics-card${group.length>2?' is-wide':''}${index>=0?' is-used':''}" data-phonics-group="${esc(group)}"${index>=0||chosen.length>=word.groups.length?' disabled':''}>${esc(group)}</button>`;
      }).join('')}</div></div>
      <details class="cw-phonics-tip"><summary>拼读提示 · ${esc(phonicsLabels[word.type] || (word.type==='proper-name'?'人名':'字母组合'))}</summary><p>${esc(word.note||'听清发音，再把相应的字母组合连在一起。')}</p></details>
      <span class="sr-only cw-phonics-status" aria-live="polite">已选择 ${chosen.length} / ${word.groups.length} 组</span>`;
  } else if (progress.stage === 1) {
    const tokens = question.sentence.tokens;
    // Rotate then reverse so the visible order does not give away the sentence.
    const options = tokens.map((_,i)=>i).reverse();
    if(options.length>2)options.push(options.shift());
    body = `<h2>把单词组成短句</h2><p class="cw-sentence-chinese">${esc(question.sentence.chinese)}</p>
      <button class="button quiet cw-sentence-replay" type="button" data-replay>🔊 听整句</button>
      <div class="cw-sentence-order-tools"><button class="button quiet" type="button" data-sentence-undo${progress.assembly.length?'':' disabled'}>撤回</button></div>
      <div class="cw-sentence-order" aria-label="按顺序组成句子">${tokens.map((token,i)=>`<span class="cw-sentence-order-unit"><span class="cw-sentence-word-slot${i===progress.assembly.length?' is-current':''}" data-sentence-slot="${i}">${esc(tokens[progress.assembly[i]]?.text||'')}</span><span class="cw-sentence-punctuation">${esc(token.after.trim())}</span></span>`).join('')}</div>
      <p class="cw-phonics-help">按顺序点选单词</p>
      <div class="cw-sentence-word-bank" role="group" aria-label="单词卡片">${options.map(id=>`<button type="button" class="cw-sentence-tile${progress.assembly.includes(id)?' is-used':''}" data-sentence-tile="${id}"${progress.assembly.includes(id)||progress.assembly.length>=tokens.length?' disabled':''}>${esc(tokens[id].text)}</button>`).join('')}</div>
      <p class="cw-sentence-context">单词之间的空格和标点已保留</p>`;
  } else {
    body = `<h2>听一遍，再跟读</h2><div class="cw-sentence-picture">${sceneImage(question.item)}</div>
      <p class="cw-sentence-complete">${esc(question.sentence.text)}</p><p class="cw-sentence-chinese">${esc(question.sentence.chinese)}</p>
      <div class="cw-sentence-voice-actions"><button type="button" class="button quiet" data-sentence-rate="1" aria-pressed="${progress.rate===1}">🔊 正常速度</button><button type="button" class="button quiet" data-sentence-rate="0.8" aria-pressed="${progress.rate===.8}">🔊 慢速重听</button></div>
      <p class="cw-sentence-read-instruction" role="status" data-sentence-read-status>${progress.read?'本句三个步骤已完成':progress.heard?'现在请自己读一遍，再点下方按钮':'播放结束后，自己读一遍'}</p>
      <p class="cw-sentence-context">注意单词之间的停连 · 跟读按自主完成记录</p>`;
  }
  return `<section class="cw-question cw-sentence-question" data-question-mode="sentence-phonics" data-sentence-step="${progress.stage}">${step}${audio}<div class="cw-sentence-body">${body}</div></section>`;
}

export function sentenceControls(question, answer, {previousDisabled=false,nextLabel='下一题'}={}) {
  const progress = sentenceProgress(question,answer);
  if(progress.stage===2)return `<div class="cw-practice-controls cw-sentence-reading-controls"><button class="button quiet" type="button" data-sentence-rate="1">再听一次</button><button class="button primary" type="submit" form="cw-practice-form" data-study-key="check" data-sentence-read${progress.heard?'':' disabled'}>${progress.read?nextLabel:nextLabel==='下一题'?'我读完了，下一题':'我读完了，'+nextLabel}</button></div>`;
  return `<div class="cw-practice-controls"><button type="button" class="button quiet" data-practice="previous" data-study-key="previous"${previousDisabled?' disabled':''}>上一题</button><button type="button" class="button quiet" data-practice="next" data-study-key="next">${nextLabel}</button><button type="button" class="button quiet" data-practice="reveal" data-study-key="reveal">查看答案</button><button class="button primary" type="submit" form="cw-practice-form" data-study-key="check">提交答案</button></div>`;
}
