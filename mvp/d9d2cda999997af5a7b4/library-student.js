import { $, empty, esc, requireRole, showMessage, table, url, view } from './shell.js';
import { setPackApplication, setPackReview, studyPacks } from './study-room-data.js';
import { read, watch } from './store.js';

const content = $('#content');
const studentId = globalThis.LaokSession.student()?.id;
const masteredView = view === 'mastered';
const libraryPath = masteredView ? 'student/mastered/' : 'student/lessons/';
const libraryTitle = masteredView ? '已掌握词库' : '自习词库';
const selectedId = new URLSearchParams(location.search).get('plan');

function title(name, back, label) {
  return `<header class="room-page-heading${name === '自习词库' ? ' room-library-heading' : ''}">
    <a href="${url(back)}" class="room-back">‹ ${label}</a>
    <h1>${esc(name)}</h1>
  </header>`;
}

function packGrid(plans, applied) {
  if (!plans.length) return empty(masteredView ? '还没有已掌握的自习包。' : '暂无可查看的自习包。');
  return `<div class="room-pack-grid">${plans.map(pack => {
    const active = applied.has(pack.id);
    const action = active ? '取消' : masteredView ? '复习' : '应用';
    const link = url(libraryPath + '?' + new URLSearchParams({ plan: pack.id }));
    return `<article class="room-pack${active ? ' is-applied' : ''}">
      <a class="room-pack-name" href="${link}"><strong>${esc(pack.packTitle)}</strong>
        <small>${pack.items.length} 个词条${masteredView ? ' <span class="room-mastered-mark">✓ 已掌握</span>' : ''}</small></a>
      <button type="button" class="room-button ${active ? 'room-button-outline' : ''}"
        data-pack-toggle="${esc(pack.id)}" data-apply="${!active}"
        aria-label="${action}${esc(pack.packTitle)}">${action}</button>
    </article>`;
  }).join('')}</div>`;
}

function render() {
  try {
    const data = read();
    const { available, mastered, applied, reviewing } = studyPacks(data, studentId);
    const plans = masteredView ? mastered : available;
    if (!selectedId) {
      content.innerHTML = title(libraryTitle, 'student.html?session=student#home', '返回首页')
        + packGrid(plans, masteredView ? reviewing : new Set(applied.map(pack => pack.id)));
      return;
    }
    const pack = plans.find(row => row.id === selectedId);
    content.innerHTML = title(pack?.packTitle || '自习包', libraryPath, `返回${libraryTitle}`)
      + (pack ? `<section class="room-vocab-table" aria-label="${esc(pack.packTitle)}词表">${table(
        ['英文', '中文', '音标'],
        pack.items.map(item => [esc(item.english), esc(item.meaning), esc(item.ipa || '—')]),
      )}</section>` : empty('这个自习包暂不可用。'));
  } catch (error) {
    content.innerHTML = title(libraryTitle, 'student.html#home', '返回首页') + empty(error.message);
  }
}

if (requireRole('student')) {
  render();
  watch(render);
  content.addEventListener('click', async event => {
    const button = event.target.closest('[data-pack-toggle]');
    if (!button || button.disabled) return;
    const { packToggle, apply } = button.dataset;
    const applied = apply === 'true';
    button.disabled = true;
    try {
      await (masteredView ? setPackReview : setPackApplication)(studentId, packToggle, applied);
      render();
      content.querySelector(`[data-pack-toggle="${CSS.escape(packToggle)}"]`)?.focus({ preventScroll: true });
      showMessage(applied ? '已加入练习模式。' : '已从练习模式移除。');
    } catch (error) {
      button.disabled = false;
      showMessage(error.message, true);
    }
  });
}
