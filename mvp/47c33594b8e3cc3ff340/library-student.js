import { $, badge, empty, esc, heading, requireRole, showMessage, url } from './shell.js';
import { markStudied, studentPlans, studiedIds } from './library-data.js';
import { mediaUrl } from './library-media.js';
import { tileImage } from './question-view.js';
import { read, watch } from './store.js';

const content = $('#content');
const studentId = globalThis.LaokSession.student()?.id;
let urls = [];
const clearUrls = () => { urls.forEach(value => URL.revokeObjectURL(value)); urls = []; };

function route() {
  const query = new URLSearchParams(location.search);
  return { planId: query.get('plan'), index: Math.max(0, Number(query.get('item')) || 0) };
}

function setRoute(planId, index = 0) {
  const query = planId ? `?${new URLSearchParams({ plan: planId, item: index })}` : '';
  history.replaceState(null, '', url('student/lessons/') + query);
  render();
}

async function attach(item) {
  const audio = $('#lb-lesson-audio');
  if (audio && item.audioId) {
    const value = await mediaUrl(item.audioId);
    if (value && $('#lb-lesson-audio') === audio) { urls.push(value); audio.src = value; audio.hidden = false; }
  } else if (audio && item.sourceAudio) {
    audio.src = url(item.sourceAudio); audio.hidden = false;
  }
  const image = $('#lb-lesson-image');
  if (image && item.imageId) {
    const value = await mediaUrl(item.imageId);
    if (value && $('#lb-lesson-image') === image) { urls.push(value); image.src = value; image.hidden = false; }
  }
}

function render() {
  clearUrls();
  const data = read();
  const plans = studentPlans(data, studentId);
  const { planId, index } = route();
  const plan = plans.find(row => row.id === planId);
  if (!plan) {
    content.innerHTML = heading('老师教的', '老师分配的教学内容会显示在这里。',
      `<a class="button" href="${url('student/practice/')}">返回学习中心</a>`)
      + (plans.length ? `<div class="lb-plan-grid">${plans.map(row => {
        const done = studiedIds(data, studentId, row.id).filter(id => row.items.some(item => item.id === id)).length;
        return `<article class="panel lb-plan">${badge(row.adjusted ? '为你调整' : '老师安排')}
          <h2>${esc(row.packTitle)}</h2><p>${row.items.length} 条内容 · 已学 ${done} 条</p>
          <small>${esc(row.start)} 开始${row.end ? ` · ${esc(row.end)} 结束` : ' · 持续展示'}</small>
          <a class="button primary" href="${url(`student/lessons/?${new URLSearchParams({ plan: row.id, item: 0 })}`)}">开始学习 →</a></article>`;
      }).join('')}</div>` : empty('老师尚未给你分配教学内容。'));
    return;
  }
  const position = Math.min(index, plan.items.length - 1);
  const item = plan.items[position];
  const done = studiedIds(data, studentId, plan.id);
  content.innerHTML = `<div class="lb-lesson-top"><a class="button" href="${url('student/lessons/')}">← 全部教学包</a>
    <span class="muted">第 ${position + 1} / ${plan.items.length} 条 · 已学 ${done.filter(id => plan.items.some(row => row.id === id)).length} 条</span></div>
    <section class="panel lb-lesson"><div><h1>${esc(plan.packTitle)}</h1><p class="muted">李老师安排 · ${esc(item.category || '教学内容')}</p></div>
      <div class="lb-lesson-word"><strong>${esc(item.english)}</strong><span>${esc(item.ipa)}</span><p>${esc(item.meaning)}</p></div>
      ${item.sourceImage ? `<div class="lb-lesson-source-image" role="img" aria-label="${esc(item.english)} 的情境图片">${tileImage(item.sourceImage)}</div>` : ''}
      ${item.example ? `<div class="lb-lesson-example"><strong>例句</strong><p>${esc(item.example)}</p>
        ${item.exampleZh ? `<p class="muted">${esc(item.exampleZh)}</p>` : ''}</div>` : ''}
      <audio id="lb-lesson-audio" controls aria-label="教学内容音频" hidden></audio>
      <img id="lb-lesson-image" alt="${esc(item.english)} 的情境图片" hidden>
      <div class="lb-lesson-nav"><button class="button" data-move="-1"${position === 0 ? ' disabled' : ''}>上一条</button>
        <button class="button primary" data-studied="${esc(item.id)}"${done.includes(item.id) ? ' disabled' : ''}>${done.includes(item.id) ? '已标记学过' : '标记已学'}</button>
        <button class="button" data-move="1"${position + 1 >= plan.items.length ? ' disabled' : ''}>下一条 →</button></div>
      <p class="lb-local-note">当前教学内容保存在本浏览器。课堂以外的设备同步需要正式账号和后端服务。</p></section>`;
  attach(item).catch(() => showMessage('音频或图片暂时无法读取。', true));
}

if (requireRole('student')) {
  render(); watch(render);
  content.addEventListener('click', async event => {
    const move = event.target.closest('[data-move]');
    if (move) { setRoute(route().planId, route().index + Number(move.dataset.move)); return; }
    const studied = event.target.closest('[data-studied]');
    if (!studied) return;
    try { await markStudied(route().planId, studied.dataset.studied); render(); showMessage('已记录学习进度。'); }
    catch (error) { showMessage(error.message, true); }
  });
  window.addEventListener('popstate', render);
}
