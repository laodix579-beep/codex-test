import { $, empty, esc, requireRole, showMessage, table, url } from './shell.js';
import { studentPlans } from './library-data.js';
import { appliedPackIds, setPackApplication } from './study-room-data.js';
import { read, watch } from './store.js';

const content = $('#content');
const studentId = globalThis.LaokSession.student()?.id;
const libraryPath = 'student/lessons/';
const selectedId = new URLSearchParams(location.search).get('plan');

function title(name, back, label) {
  return `<header class="room-page-heading${name === '自习词库' ? ' room-library-heading' : ''}">
    <a href="${url(back)}" class="room-back">‹ ${label}</a>
    <h1>${esc(name)}</h1>
  </header>`;
}

function packGrid(plans, applied) {
  if (!plans.length) return empty('暂无可查看的自习包。');
  return `<div class="room-pack-grid">${plans.map(pack => {
    const active = applied.has(pack.id);
    const action = active ? '取消' : '应用';
    const link = url(libraryPath + '?' + new URLSearchParams({ plan: pack.id }));
    return `<article class="room-pack${active ? ' is-applied' : ''}">
      <a class="room-pack-name" href="${link}">${esc(pack.packTitle)}</a>
      <button type="button" class="room-button ${active ? 'room-button-outline' : ''}"
        data-pack-toggle="${esc(pack.id)}" data-apply="${!active}"
        aria-label="${action}${esc(pack.packTitle)}">${action}</button>
    </article>`;
  }).join('')}</div>`;
}

function render() {
  try {
    const data = read();
    const plans = studentPlans(data, studentId);
    if (!selectedId) {
      content.innerHTML = title('自习词库', 'student.html?session=student#home', '返回首页')
        + packGrid(plans, appliedPackIds(data, studentId));
      return;
    }
    const pack = plans.find(row => row.id === selectedId);
    content.innerHTML = title(pack?.packTitle || '自习包', libraryPath, '返回自习词库')
      + (pack ? `<section class="room-vocab-table" aria-label="${esc(pack.packTitle)}词表">${table(
        ['英文', '中文', '音标'],
        pack.items.map(item => [esc(item.english), esc(item.meaning), esc(item.ipa || '—')]),
      )}</section>` : empty('这个自习包暂不可用。'));
  } catch (error) {
    content.innerHTML = title('自习词库', 'student.html#home', '返回首页') + empty(error.message);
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
      await setPackApplication(studentId, packToggle, applied);
      render();
      content.querySelector(`[data-pack-toggle="${CSS.escape(packToggle)}"]`)?.focus({ preventScroll: true });
      showMessage(applied ? '已加入练习模式。' : '已从练习模式移除。');
    } catch (error) {
      button.disabled = false;
      showMessage(error.message, true);
    }
  });
}
