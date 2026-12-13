import { $, badge, empty, esc, heading, requireRole, showMessage, url } from './shell.js';
import { categories } from './catalog.js';
import { words } from './words.js';
import { archiveItem, archivePack, allocatePack, importItems, publishItems, revokeAllocations,
  packItems, saveItem, savePack, teacherLibrary } from './library-data.js';
import { mediaUrl, putMedia, removeMedia } from './library-media.js';
import { tileImage } from './question-view.js';
import { members, roster, watch } from './store.js';

const content = $('#content');
const kindNames = { word: '单词', phrase: '短语', sentence: '短句' };
const state = { tab: 'mine', query: '', kind: '', audio: '', page: 1, drawer: null, packCategory: categories[0]?.id,
  selected: new Set(), importRows: [], importName: '' };
let objectUrls = [];
const clearUrls = () => { objectUrls.forEach(value => URL.revokeObjectURL(value)); objectUrls = []; };
const fmt = value => value ? new Date(value).toLocaleDateString('zh-CN') : '—';
const status = published => badge(published ? '已发布' : '草稿', published ? 'green' : 'amber');
const q = value => esc(value ?? '');
const button = (label, action, primary = false) => `<button class="button${primary ? ' primary' : ''}" type="button" data-action="${action}">${label}</button>`;

function tabBar(snapshot) {
  const tabs = [['system', `系统词库 <small>${words.length}</small>`],
    ['mine', `我的内容 <small>${snapshot.items.length}</small>`],
    ['packs', `教学包 <small>${snapshot.packs.length + snapshot.systemPacks.length}</small>`],
    ['allocations', `已分配 <small>${snapshot.allocations.length}</small>`]];
  return `<div class="lb-tabs" role="tablist" aria-label="词库类别">${tabs.map(([id, label]) =>
    `<button type="button" role="tab" aria-selected="${state.tab === id}" data-tab="${id}">${label}</button>`).join('')}</div>`;
}

function filterBar(system = false) {
  return `<div class="lb-filters"><label class="lb-search"><span class="sr-only">搜索英文或中文</span>
    <input type="search" id="lb-search" placeholder="搜索英文、中文或分类…" value="${q(state.query)}"></label>
    <select id="lb-kind" aria-label="内容类型"><option value="">全部类型</option>
      ${Object.entries(kindNames).map(([id, label]) => `<option value="${id}"${state.kind === id ? ' selected' : ''}>${label}</option>`).join('')}</select>
    ${system ? '' : `<select id="lb-audio" aria-label="音频状态"><option value="">音频状态</option><option value="yes"${state.audio === 'yes' ? ' selected' : ''}>已上传</option><option value="no"${state.audio === 'no' ? ' selected' : ''}>未上传</option></select>`}
    <span class="lb-filter-note">${system ? '系统资料只读，可复制到我的内容' : `已选 ${state.selected.size} 条`}</span></div>`;
}

function matches(item) {
  const search = state.query.trim().toLowerCase();
  return (!search || [item.english, item.meaning, item.category, item.grade].some(value => String(value || '').toLowerCase().includes(search)))
    && (!state.kind || item.kind === state.kind)
    && (!state.audio || Boolean(item.audioId || item.sourceAudio) === (state.audio === 'yes'));
}

function pageSlice(rows) {
  const count = Math.max(1, Math.ceil(rows.length / 10));
  state.page = Math.min(state.page, count);
  return { count, rows: rows.slice((state.page - 1) * 10, state.page * 10) };
}

function ownTable(snapshot) {
  const filtered = snapshot.items.filter(matches);
  const part = pageSlice(filtered);
  const packCounts = new Map(snapshot.items.map(item => [item.id, snapshot.packs.filter(pack => pack.itemIds.includes(item.id)).length]));
  return `<section class="panel lb-table-panel">${filterBar()}<div class="lb-scroll"><table class="lb-table"><thead><tr>
    <th><input type="checkbox" id="lb-select-page" aria-label="选择当前页"></th><th>英文内容</th><th>中文释义</th><th>类型</th>
    <th>音频</th><th>所属教学包</th><th>状态</th><th>操作</th></tr></thead><tbody>
    ${part.rows.map(item => `<tr><td><input type="checkbox" data-select-item="${q(item.id)}"${state.selected.has(item.id) ? ' checked' : ''} aria-label="选择${q(item.english)}"></td>
      <td><strong>${q(item.english)}</strong><small>${q(item.ipa)}</small></td><td>${q(item.meaning)}</td>
      <td>${kindNames[item.kind]}</td><td>${item.audioId || item.sourceAudio ? '♪ 已上传' : '<span class="lb-amber">待补音频</span>'}</td>
      <td>${packCounts.get(item.id) ? `${packCounts.get(item.id)} 个` : '—'}</td><td>${status(item.status === 'published')}</td>
      <td><button class="lb-link" data-action="edit-item" data-id="${q(item.id)}">查看 / 编辑 ›</button></td></tr>`).join('') || `<tr><td colspan="8">${empty('还没有符合条件的内容。可以新增内容或批量导入。')}</td></tr>`}
    </tbody></table></div>${pager(filtered.length, part.count)}</section>
    <div class="lb-bottom"><span>批量操作会作用于已勾选的内容。</span>${button('加入教学包', 'pack-selected')}${button('批量发布', 'publish-selected')}</div>`;
}

function systemKind(word) {
  if (/[.!?]/.test(word.word) || word.word.split(' ').length > 5) return 'sentence';
  return word.word.includes(' ') ? 'phrase' : 'word';
}

function systemTable() {
  const filtered = words.map(word => {
    const category = categories.find(c => c.id === word.categoryId);
    return { ...word, english: word.word, kind: systemKind(word),
      category: [category?.name, category?.subcategories.find(sub => sub.id === word.subcategoryId)?.name].filter(Boolean).join(' · ') };
  })
    .filter(row => (!state.query || [row.word, row.meaning, row.category].some(value => value.toLowerCase().includes(state.query.toLowerCase())))
      && (!state.kind || state.kind === row.kind));
  const part = pageSlice(filtered);
  return `<section class="panel lb-table-panel">${filterBar(true)}<div class="lb-scroll"><table class="lb-table"><thead><tr>
    <th>英文内容</th><th>中文释义</th><th>分类</th><th>音频</th><th>操作</th></tr></thead><tbody>
    ${part.rows.map(word => `<tr><td><strong>${q(word.word)}</strong><small>${q(word.ipa)}</small></td>
      <td>${q(word.meaning)}</td><td>${q(word.category)}</td><td>${word.audio ? '♪ 已有' : '—'}</td>
      <td><button class="lb-link" data-action="copy-system" data-id="${q(word.id)}">复制到我的内容 ›</button></td></tr>`).join('')}
    </tbody></table></div>${pager(filtered.length, part.count)}</section>`;
}

function pager(total, pages) {
  return `<div class="lb-pager"><span>共 ${total} 条 · 第 ${state.page} / ${pages} 页</span><div>
    <button type="button" data-page="prev"${state.page === 1 ? ' disabled' : ''}>上一页</button>
    <button type="button" data-page="next"${state.page === pages ? ' disabled' : ''}>下一页</button></div></div>`;
}

function packCards(snapshot) {
  const card = pack => {
    const items = packItems(snapshot.library, pack);
    const audio = items.filter(item => item.audioId || item.sourceAudio).length;
    const system = pack.source === 'system';
    return `<article class="panel lb-pack${system ? ' lb-system-pack' : ''}" data-pack-id="${q(pack.id)}">
      <div class="lb-pack-top"><span class="lb-pack-icon">${system ? String(pack.position).padStart(2, '0') : '▤'}</span>
      <small>${system ? '系统内置 · 原词库内容' : `版本 ${pack.version} · ${fmt(pack.updatedAt)}`}</small></div>
      ${system && pack.image ? `<span class="lb-pack-art" aria-hidden="true">${tileImage(pack.image)}</span>` : ''}
      <h2>${q(pack.title)}</h2><p>${items.length} 条内容 · ${audio} 条有音频</p>
      <div class="lb-pack-foot">${system ? badge('可分配', 'green') : status(pack.status === 'published')}<div>
      <button class="lb-link" data-action="preview-pack" data-id="${q(pack.id)}">预览内容</button>
      ${system ? '' : `<button class="lb-link" data-action="edit-pack" data-id="${q(pack.id)}">编辑</button>`}
      ${pack.status === 'published' ? `<button class="lb-link" data-action="assign-pack" data-id="${q(pack.id)}">分配 ›</button>` : ''}</div></div></article>`;
  };
  const current = categories.find(row => row.id === state.packCategory) || categories[0];
  const system = snapshot.systemPacks.filter(pack => pack.categoryId === current.id);
  return `<section class="lb-pack-section"><div class="lb-pack-section-head"><div><h2>系统教学包 <small>${snapshot.systemPacks.length}</small></h2>
    <p>每个二级分类对应一个教学包，包含原词条、音频与配图，可直接分配给班级或学生。</p></div></div>
    <div class="lb-pack-categories" role="group" aria-label="选择系统教学包分类">${categories.map(category =>
      `<button type="button" data-pack-category="${q(category.id)}" aria-pressed="${category.id === current.id}">${q(category.name)}</button>`).join('')}</div>
    <div class="lb-pack-grid">${system.map(card).join('')}</div></section>
    <section class="lb-pack-section"><div class="lb-pack-section-head"><div><h2>我创建的教学包 <small>${snapshot.packs.length}</small></h2>
    <p>选择自己发布的内容，组合成教学包。</p></div></div>
    <div class="lb-pack-grid">${snapshot.packs.map(card).join('') || `<div class="panel">${empty('还没有自己创建的教学包。可以先发布教学内容，再新建教学包。')}</div>`}</div></section>
    <div class="lb-tip">班级教学包适用于全班；对个别学生可补充或替换。已分配版本会保留，不受后续编辑影响。</div>`;
}

function allocationTable(snapshot) {
  const data = snapshot.data;
  return `<section class="panel lb-table-panel"><div class="lb-list-heading"><h2>已分配的教学内容</h2><span>分配学习内容不会自动生成作业或考试。</span></div>
    <div class="lb-scroll"><table class="lb-table"><thead><tr><th><input type="checkbox" id="lb-select-allocations" aria-label="选择全部分配"></th>
    <th>教学包</th><th>班级 / 学生</th><th>个别调整</th><th>展示时间</th><th>内容</th><th>操作</th></tr></thead><tbody>
    ${snapshot.allocations.map(row => {
      const groups = row.classIds.map(id => data.classes.find(c => c.id === id)?.name).filter(Boolean);
      const students = row.studentIds.map(id => data.students.find(s => s.id === id)?.name).filter(Boolean);
      return `<tr><td><input type="checkbox" data-select-allocation="${q(row.id)}" aria-label="选择${q(row.packTitle)}"></td>
      <td><strong>${q(row.packTitle)}</strong><small>版本 ${row.packVersion}</small></td>
      <td>${q([...groups, ...students].join('、') || '—')}</td><td>${row.adjustmentIds.length ? `${row.adjustmentIds.length} 人 · ${row.mode === 'replace' ? '替换' : '补充'}` : '—'}</td>
      <td>${q(row.start)} 至 ${q(row.end || '持续展示')}</td><td>${row.items.length} 条</td>
      <td><button class="lb-link" data-action="revoke-one" data-id="${q(row.id)}">撤回</button></td></tr>`;
    }).join('') || `<tr><td colspan="7">${empty('尚未分配教学包。')}</td></tr>`}</tbody></table></div></section>
    <div class="lb-bottom"><span>撤回后，学生的“老师教的”将不再显示该分配。</span>${button('批量撤回', 'revoke-selected')}</div>`;
}

function mediaPreview(item) {
  return `<div class="lb-media-preview"><audio controls id="lb-saved-audio"${item.audioId || item.sourceAudio ? '' : ' hidden'}></audio>
    <img id="lb-saved-image" alt="已上传的情境图片" hidden></div>`;
}

function itemDrawer(snapshot) {
  const item = snapshot.items.find(row => row.id === state.drawer.id) || {};
  return drawerShell(item.id ? '编辑教学内容' : '新增教学内容', '英文、中文为必填；音频和配图按教学需要上传。',
    `<form id="lb-item-form" class="lb-form"><div class="lb-field"><label for="lb-item-kind">内容类型 *</label><select id="lb-item-kind" name="kind">
      ${Object.entries(kindNames).map(([id, label]) => `<option value="${id}"${item.kind === id ? ' selected' : ''}>${label}</option>`).join('')}</select></div>
      <div class="lb-pair"><div class="lb-field"><label for="lb-item-english">英文内容 *</label><input id="lb-item-english" name="english" required maxlength="120" value="${q(item.english)}"></div>
      <div class="lb-field"><label for="lb-item-meaning">中文释义 *</label><input id="lb-item-meaning" name="meaning" required maxlength="160" value="${q(item.meaning)}"></div></div>
      <div class="lb-pair"><div class="lb-field"><label for="lb-item-ipa">音标（选填）</label><input id="lb-item-ipa" name="ipa" maxlength="100" value="${q(item.ipa)}"></div>
      <div class="lb-field"><label for="lb-item-grade">年级（选填）</label><input id="lb-item-grade" name="grade" maxlength="40" value="${q(item.grade)}" placeholder="如：三年级"></div></div>
      <div class="lb-field"><label for="lb-item-category">分类（选填）</label><input id="lb-item-category" name="category" maxlength="60" value="${q(item.category)}" placeholder="如：问候与礼貌用语"></div>
      <div class="lb-field"><label for="lb-item-example">使用场景 / 英文例句（选填）</label><textarea id="lb-item-example" name="example" maxlength="240">${q(item.example)}</textarea></div>
      <div class="lb-field"><label for="lb-item-example-zh">例句中文（选填）</label><input id="lb-item-example-zh" name="exampleZh" maxlength="240" value="${q(item.exampleZh)}"></div>
      <div class="lb-field"><label for="lb-item-audio">内容音频 · MP3 / M4A</label><div class="lb-upload"><input id="lb-item-audio" class="lb-hidden-file" type="file" name="audio" accept=".mp3,.m4a,audio/mpeg,audio/mp4" aria-describedby="lb-audio-note"><span id="lb-audio-filename">${item.audioId || item.sourceAudio ? '已上传音频，可重新选择文件替换' : '可上传清晰的教学朗读'}</span><label class="button" for="lb-item-audio">选择音频</label></div><small id="lb-audio-note">单个音频不超过 8 MB。上传后可试听；听力题型需要音频。</small><audio controls id="lb-new-audio" hidden></audio></div>
      <div class="lb-field"><label for="lb-item-image">情境图片（选填）</label><div class="lb-upload"><input id="lb-item-image" class="lb-hidden-file" type="file" name="image" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"><span id="lb-image-filename">${item.imageId ? '已上传图片，可重新选择文件替换' : '适合看图学习的内容可添加配图'}</span><label class="button" for="lb-item-image">选择图片</label></div><small>单张图片不超过 5 MB。</small><img id="lb-new-image" alt="新图片预览" hidden></div>
      ${mediaPreview(item)}<div class="lb-note">发布前会校验内容；缺少音频时仍可用于文字学习，暂不进入听力题型。</div></form>`,
    `<button class="button" type="button" data-action="save-item">保存草稿</button>
      <button class="button primary" type="button" data-action="publish-item">校验并发布</button>
      ${item.id ? `<button class="lb-text-danger" type="button" data-action="archive-item" data-id="${q(item.id)}">归档</button>` : ''}`);
}

function packDrawer(snapshot, preview = false) {
  const pack = [...snapshot.packs, ...snapshot.systemPacks].find(row => row.id === state.drawer.id) || {};
  const chosen = new Set(pack.itemIds || state.drawer.preselected || []);
  const items = preview ? packItems(snapshot.library, pack) : snapshot.items;
  const system = pack.source === 'system';
  return drawerShell(preview ? '预览教学包' : pack.id ? '编辑教学包' : '新建教学包',
    preview ? '显示当前教学包中的内容。' : '从已发布的内容中选词，建立一个教学单元。',
    preview ? `<h3>${q(pack.title)}</h3><p class="lb-muted">${system ? `系统词库 · ${items.length} 条 · ${items.filter(item => item.sourceAudio).length} 条有音频` : q(pack.description)}</p>
      <div class="lb-picker lb-pack-preview">${items.map(item => `<div class="lb-picker-row lb-preview-item"><div><strong>${q(item.english)}</strong><span>${q(item.meaning)}</span></div>
        ${item.audioId ? '<span>♪ 已上传</span>' : item.sourceAudio ? `<audio controls preload="none" src="${url(item.sourceAudio)}" aria-label="${q(item.english)} 的发音"></audio>` : ''}</div>`).join('')}</div>`
      : `<form id="lb-pack-form" class="lb-form"><div class="lb-field"><label for="lb-pack-title">教学包名称 *</label><input id="lb-pack-title" name="title" required maxlength="80" value="${q(pack.title)}" placeholder="例如：Unit 2 · 问候与介绍"></div>
        <div class="lb-field"><label for="lb-pack-description">教学目标（选填）</label><textarea id="lb-pack-description" name="description" maxlength="200">${q(pack.description)}</textarea></div>
        <div class="lb-field"><label>选择内容 · ${snapshot.items.filter(item => item.status === 'published').length} 条可用</label>
        <div class="lb-picker">${snapshot.items.filter(item => item.status === 'published' || chosen.has(item.id)).map(item => `<label class="lb-picker-row">
          <input type="checkbox" name="itemId" value="${q(item.id)}"${chosen.has(item.id) ? ' checked' : ''}${item.status !== 'published' ? ' disabled' : ''}>
          <strong>${q(item.english)}</strong><span>${q(item.meaning)}</span></label>`).join('') || empty('请先发布教学内容。')}</div></div>
        <div class="lb-note">已分配版本会保留；编辑后如需更新学生看到的内容，请重新分配。</div></form>`,
    preview ? (system ? `<button class="button primary" type="button" data-action="assign-pack" data-id="${q(pack.id)}">分配教学包</button>`
      : `<button class="button primary" type="button" data-action="edit-pack" data-id="${q(pack.id)}">编辑教学包</button>`)
      : `<button class="button" type="button" data-action="save-pack">保存草稿</button><button class="button primary" type="button" data-action="publish-pack">发布教学包</button>
      ${pack.id ? `<button class="lb-text-danger" type="button" data-action="archive-pack" data-id="${q(pack.id)}">归档</button>` : ''}`);
}

function assignmentDrawer(snapshot) {
  const pack = [...snapshot.packs, ...snapshot.systemPacks].find(row => row.id === state.drawer.id);
  const students = roster(snapshot.data);
  return drawerShell('分配教学内容', '确定学生在“老师教的”里看到什么。',
    `<form id="lb-assign-form" class="lb-form"><div class="lb-pack-summary"><strong>${q(pack.title)}</strong><small>${pack.itemIds.length} 条内容 · 版本 ${pack.version}</small></div>
      <div class="lb-field"><label>分配到班级（可多选）</label><div class="lb-check-grid">${snapshot.data.classes.map(group => `<label>
        <input type="checkbox" name="classId" value="${q(group.id)}">${q(group.name)} · ${members(snapshot.data, group.id).length} 人</label>`).join('')}</div></div>
      <div class="lb-pair"><div class="lb-field"><label for="lb-assign-start">开始展示</label><input type="date" name="start" id="lb-assign-start" value="${globalThis.LaokSession.dateKey()}"></div>
      <div class="lb-field"><label for="lb-assign-end">结束展示（选填）</label><input type="date" name="end" id="lb-assign-end"></div></div>
      <div class="lb-field"><label>直接分配给学生（选填，可多选）</label><div class="lb-check-grid lb-students">${students.map(student => `<label>
        <input type="checkbox" name="studentId" value="${q(student.id)}">${q(student.name)}</label>`).join('')}</div></div>
      <div class="lb-field"><label>个别学生调整（选填）</label><div class="lb-check-grid lb-students">${students.map(student => `<label>
        <input type="checkbox" name="adjustmentId" value="${q(student.id)}">${q(student.name)}</label>`).join('')}</div></div>
      <div class="lb-field"><label for="lb-adjust-mode">调整方式</label><select id="lb-adjust-mode" name="mode"><option value="supplement">补充班级内容</option>
        <option value="replace">替换班级内容</option></select></div>
      <div class="lb-field"><label>补充 / 替换的内容</label><div class="lb-picker lb-small-picker">${snapshot.items.filter(item => item.status === 'published').map(item => `<label class="lb-picker-row">
        <input type="checkbox" name="extraItemId" value="${q(item.id)}"><strong>${q(item.english)}</strong><span>${q(item.meaning)}</span></label>`).join('') || empty('请先发布教学内容。')}</div></div>
      <div class="lb-field"><label>补充 / 替换的系统教学包（选填）</label><div class="lb-check-grid lb-extra-packs">${snapshot.systemPacks.filter(row => row.id !== pack.id).map(row => `<label>
        <input type="checkbox" name="extraPackId" value="${q(row.id)}">${q(row.title)} · ${row.itemIds.length} 条</label>`).join('')}</div></div>
      <div class="lb-preview" id="lb-allocation-preview">选择班级或学生后，这里显示影响人数。</div>
      <div class="lb-note">分配学习内容不会自动生成作业或考试。需要评分与截止时间时，仍在“作业布置”中创建任务。</div></form>`,
    `<button class="button primary" type="button" data-action="confirm-assign">确认并批量分配</button>`);
}

function importDrawer() {
  const rows = state.importRows;
  return drawerShell('批量导入内容', '支持 CSV 与 Excel（.xlsx）；导入后先存草稿供核对。',
    `<div class="lb-form"><div class="lb-field"><label for="lb-import-file">选择文件</label>
      <input id="lb-import-file" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
      <small>第一行应包含：英文、中文；可选：类型、音标、分类、年级、例句、例句中文。每次最多 500 行。</small></div>
      ${rows.length ? `<div class="lb-preview">${q(state.importName)} · 解析出 ${rows.length} 行。重复内容会跳过；音频可在导入后逐条上传。</div>
        <div class="lb-picker">${rows.slice(0, 12).map(row => `<div class="lb-picker-row"><strong>${q(row.english)}</strong><span>${q(row.meaning)}</span></div>`).join('')}</div>` : '<div class="lb-note">支持 Excel 保存为 CSV 后导入；上传 .xlsx 时将在本机浏览器中解析，不发送到其他服务器。</div>'}</div>`,
    `<button class="button primary" type="button" data-action="confirm-import"${rows.length ? '' : ' disabled'}>导入 ${rows.length} 条草稿</button>`);
}

function drawerShell(title, description, body, actions) {
  return `<div class="lb-shade" data-action="close-drawer"></div><aside class="lb-drawer" role="dialog" aria-modal="true" aria-label="${q(title)}">
    <div class="lb-drawer-head"><div><h2>${q(title)}</h2><p>${q(description)}</p></div><button class="lb-close" type="button" data-action="close-drawer" aria-label="关闭抽屉">×</button></div>
    <div class="lb-drawer-scroll">${body}</div><div class="lb-drawer-actions">${actions}</div></aside>`;
}

async function attachMedia(item) {
  const existingAudio = $('#lb-saved-audio');
  if (existingAudio && item.audioId) {
    const value = await mediaUrl(item.audioId);
    if (value && $('#lb-saved-audio') === existingAudio) { objectUrls.push(value); existingAudio.src = value; }
  } else if (existingAudio && item.sourceAudio) existingAudio.src = url(item.sourceAudio);
  const image = $('#lb-saved-image');
  if (image && item.imageId) {
    const value = await mediaUrl(item.imageId);
    if (value && $('#lb-saved-image') === image) { objectUrls.push(value); image.src = value; image.hidden = false; }
  }
}

function render() {
  clearUrls();
  const snapshot = teacherLibrary();
  const actions = state.tab === 'mine' ? `${button('批量导入 CSV / Excel', 'open-import')}${button('＋ 新增内容', 'new-item', true)}`
    : state.tab === 'packs' ? button('＋ 新建教学包', 'new-pack', true) : '';
  const body = state.tab === 'mine' ? ownTable(snapshot) : state.tab === 'system' ? systemTable()
    : state.tab === 'packs' ? packCards(snapshot) : allocationTable(snapshot);
  const published = snapshot.items.filter(item => item.status === 'published').length;
  const stats = state.tab === 'mine' ? `<div class="lb-stats"><div><small>已发布内容</small><strong>${published}</strong></div>
    <div><small>待核对 / 草稿</small><strong>${snapshot.items.length - published}</strong></div>
    <div><small>已分配教学包</small><strong>${snapshot.allocations.length}</strong></div></div>` : '';
  content.innerHTML = `<div class="lb-heading">${heading('教学词库', '整理自己的教学内容，再决定哪些学生可以学习。')}<div class="lb-actions">${actions}</div></div>
    ${tabBar(snapshot)}${stats}${body}<p class="lb-local-note">当前为同一浏览器内的演示数据；跨设备教学同步需要后端账号与存储服务。</p>
    ${state.drawer ? (state.drawer.type === 'item' ? itemDrawer(snapshot)
      : state.drawer.type === 'pack' ? packDrawer(snapshot)
        : state.drawer.type === 'preview-pack' ? packDrawer(snapshot, true)
          : state.drawer.type === 'assign' ? assignmentDrawer(snapshot) : importDrawer()) : ''}`;
  if (state.drawer) {
    $('.lb-close')?.focus();
    if (state.drawer.type === 'item') attachMedia(snapshot.items.find(item => item.id === state.drawer.id) || {}).catch(() => {});
  }
}

function closeDrawer() { state.drawer = null; render(); }
function chosen(form, name) { return [...form.querySelectorAll(`input[name="${name}"]:checked`)].map(row => row.value); }

async function saveContent(publish) {
  const form = $('#lb-item-form');
  if (!form.reportValidity()) return;
  const data = Object.fromEntries(new FormData(form));
  const previous = teacherLibrary().items.find(row => row.id === state.drawer.id) || {};
  data.id = previous.id;
  data.audioId = previous.audioId || '';
  data.imageId = previous.imageId || '';
  data.sourceAudio = previous.sourceAudio || '';
  const audio = form.elements.audio.files[0];
  const image = form.elements.image.files[0];
  const added = [];
  try {
    if (audio) { data.audioId = await putMedia(audio, 'audio'); added.push(data.audioId); data.sourceAudio = ''; }
    if (image) { data.imageId = await putMedia(image, 'image'); added.push(data.imageId); }
    await saveItem(data, publish);
  } catch (error) {
    await removeMedia(added).catch(() => {});
    throw error;
  }
  closeDrawer();
  showMessage(publish ? '教学内容已发布。' : '草稿已保存。');
}

function previewAllocation() {
  const form = $('#lb-assign-form');
  if (!form) return;
  const data = teacherLibrary().data;
  const classIds = chosen(form, 'classId');
  const studentIds = chosen(form, 'studentId');
  const affected = new Set(studentIds);
  classIds.forEach(id => members(data, id).forEach(student => affected.add(student.id)));
  const adjusted = chosen(form, 'adjustmentId').filter(id => affected.has(id));
  $('#lb-allocation-preview').textContent = `学生视图预览 · 本次影响 ${affected.size} 人；个别调整 ${adjusted.length} 人。`;
}

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted && char === '"' && text[i + 1] === '"') { cell += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (!quoted && char === ',') { row.push(cell); cell = ''; }
    else if (!quoted && (char === '\n' || char === '\r')) {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += char;
  }
  if (quoted) throw new Error('CSV 引号未正确闭合。');
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

async function parseImport(file) {
  let rows;
  if (file.name.toLowerCase().endsWith('.xlsx')) {
    if (!window.XLSX) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = new URL('./vendor-xlsx.min.js', import.meta.url).href;
        script.onload = resolve;
        script.onerror = () => reject(new Error('无法加载 Excel 解析器，请改用 CSV。'));
        document.head.append(script);
      });
    }
    const workbook = window.XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
    rows = window.XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1, defval: '' });
  } else if (file.name.toLowerCase().endsWith('.csv')) rows = parseCsv((await file.text()).replace(/^\uFEFF/, ''));
  else throw new Error('请选择 CSV 或 .xlsx 文件。');
  const header = rows.shift()?.map(value => String(value).trim().toLowerCase()) || [];
  const columns = { english: ['英文', 'english', '单词', '内容'], meaning: ['中文', '释义', 'meaning'],
    kind: ['类型', 'kind'], ipa: ['音标', 'ipa'], category: ['分类', 'category'],
    grade: ['年级', 'grade'], example: ['例句', 'example'], exampleZh: ['例句中文', 'examplezh'] };
  const index = Object.fromEntries(Object.entries(columns).map(([key, aliases]) => [key, header.findIndex(h => aliases.includes(h))]));
  if (index.english < 0 || index.meaning < 0) throw new Error('首行需要“英文”和“中文”两列。');
  const result = rows.filter(row => row.some(value => String(value).trim())).map(row => {
    const item = Object.fromEntries(Object.entries(index).map(([key, at]) => [key, at < 0 ? '' : String(row[at] ?? '').trim()]));
    item.kind = ({ 单词: 'word', 短语: 'phrase', 短句: 'sentence' })[item.kind] || item.kind || 'word';
    return item;
  });
  if (!result.length || result.length > 500) throw new Error('每次请导入 1 至 500 行内容。');
  if (result.some(row => !row.english || !row.meaning)) throw new Error('有行缺少英文或中文，请先修正文件。');
  return result;
}

async function handleAction(target) {
  const action = target.dataset.action;
  const id = target.dataset.id;
  if (action === 'close-drawer') return closeDrawer();
  if (action === 'new-item' || action === 'edit-item') { state.drawer = { type: 'item', id }; return render(); }
  if (action === 'open-import') { state.drawer = { type: 'import' }; state.importRows = []; return render(); }
  if (action === 'copy-system') {
    const word = words.find(row => row.id === id);
    await saveItem({ kind: systemKind(word), english: word.word, meaning: word.meaning,
      ipa: word.ipa, example: word.example, exampleZh: word.exampleZh,
      category: categories.find(c => c.id === word.categoryId)?.name || '', sourceAudio: word.audio }, false);
    state.tab = 'mine'; render(); showMessage('已复制为教师草稿，可继续编辑后发布。'); return;
  }
  if (action === 'save-item' || action === 'publish-item') return saveContent(action === 'publish-item');
  if (action === 'archive-item') {
    if (!confirm('归档后将从我的内容列表隐藏；已分配内容的历史版本仍会保留。确定归档？')) return;
    await archiveItem(id); closeDrawer(); showMessage('已归档。'); return;
  }
  if (action === 'pack-selected') {
    if (!state.selected.size) throw new Error('请先勾选需要加入教学包的内容。');
    state.drawer = { type: 'pack', preselected: [...state.selected] }; return render();
  }
  if (action === 'publish-selected') {
    const picked = teacherLibrary().items.filter(item => state.selected.has(item.id) && item.status !== 'published');
    if (!picked.length) throw new Error('请选择需要发布的草稿。');
    await publishItems(picked.map(item => item.id));
    render(); showMessage(`已发布 ${picked.length} 条内容。`); return;
  }
  if (action === 'new-pack' || action === 'edit-pack' || action === 'preview-pack') {
    state.drawer = { type: action === 'preview-pack' ? 'preview-pack' : 'pack', id }; return render();
  }
  if (action === 'save-pack' || action === 'publish-pack') {
    const form = $('#lb-pack-form');
    if (!form.reportValidity()) return;
    await savePack({ id: state.drawer.id, title: form.elements.title.value,
      description: form.elements.description.value, itemIds: chosen(form, 'itemId') }, action === 'publish-pack');
    state.selected.clear(); closeDrawer(); showMessage('教学包已保存。'); return;
  }
  if (action === 'archive-pack') {
    if (!confirm('归档教学包后，将无法新建分配；已分配的版本仍继续展示。确定归档？')) return;
    await archivePack(id); closeDrawer(); showMessage('教学包已归档。'); return;
  }
  if (action === 'assign-pack') { state.drawer = { type: 'assign', id }; render(); return previewAllocation(); }
  if (action === 'confirm-assign') {
    const form = $('#lb-assign-form');
    await allocatePack({ packId: state.drawer.id, classIds: chosen(form, 'classId'),
      studentIds: chosen(form, 'studentId'), adjustmentIds: chosen(form, 'adjustmentId'),
      extraItemIds: chosen(form, 'extraItemId'), extraPackIds: chosen(form, 'extraPackId'), mode: form.elements.mode.value,
      start: form.elements.start.value, end: form.elements.end.value });
    state.tab = 'allocations'; closeDrawer(); showMessage('教学内容已分配。'); return;
  }
  if (action === 'confirm-import') {
    const result = await importItems(state.importRows);
    state.tab = 'mine'; closeDrawer(); showMessage(`已导入 ${result.imported} 条草稿，跳过重复 ${result.skipped} 条。`); return;
  }
  if (action === 'revoke-one' || action === 'revoke-selected') {
    const ids = action === 'revoke-one' ? [id]
      : [...content.querySelectorAll('[data-select-allocation]:checked')].map(row => row.dataset.selectAllocation);
    if (!ids.length) throw new Error('请先选择需要撤回的分配。');
    if (!confirm(`确定撤回 ${ids.length} 项教学内容分配？`)) return;
    await revokeAllocations(ids); render(); showMessage('分配已撤回。');
  }
}

if (requireRole('teacher')) {
  render(); watch(render);
  content.addEventListener('click', async event => {
    const tab = event.target.closest('[data-tab]');
    if (tab) {
      state.tab = tab.dataset.tab; state.page = 1; state.query = ''; state.kind = ''; state.audio = '';
      state.selected.clear(); render(); return;
    }
    const page = event.target.closest('[data-page]');
    if (page) { state.page += page.dataset.page === 'next' ? 1 : -1; render(); return; }
    const packCategory = event.target.closest('[data-pack-category]');
    if (packCategory) { state.packCategory = packCategory.dataset.packCategory; render(); return; }
    const target = event.target.closest('[data-action]');
    if (!target) return;
    target.disabled = true;
    try { await handleAction(target); }
    catch (error) { showMessage(error.message, true); target.disabled = false; }
  });
  content.addEventListener('input', event => {
    if (event.target.id === 'lb-search') {
      state.query = event.target.value; state.page = 1;
      const start = event.target.selectionStart;
      render();
      const field = $('#lb-search'); field?.focus(); field?.setSelectionRange(start, start);
    }
  });
  content.addEventListener('change', async event => {
    const target = event.target;
    if (target.id === 'lb-kind' || target.id === 'lb-audio') {
      state[target.id === 'lb-kind' ? 'kind' : 'audio'] = target.value; state.page = 1; render();
    }
    if (target.dataset.selectItem) {
      target.checked ? state.selected.add(target.dataset.selectItem) : state.selected.delete(target.dataset.selectItem);
      $('.lb-bottom span').textContent = `已选 ${state.selected.size} 条内容。`;
    }
    if (target.id === 'lb-select-page') {
      content.querySelectorAll('[data-select-item]').forEach(box => {
        box.checked = target.checked;
        target.checked ? state.selected.add(box.dataset.selectItem) : state.selected.delete(box.dataset.selectItem);
      });
      $('.lb-bottom span').textContent = `已选 ${state.selected.size} 条内容。`;
    }
    if (target.id === 'lb-select-allocations') {
      content.querySelectorAll('[data-select-allocation]').forEach(box => { box.checked = target.checked; });
    }
    if (target.closest('#lb-assign-form')) previewAllocation();
    if (target.id === 'lb-import-file' && target.files[0]) {
      try {
        state.importRows = await parseImport(target.files[0]); state.importName = target.files[0].name; render();
      } catch (error) { state.importRows = []; showMessage(error.message, true); }
    }
    if (target.id === 'lb-item-audio' || target.id === 'lb-item-image') {
      const file = target.files[0]; if (!file) return;
      const filename = $(target.id === 'lb-item-audio' ? '#lb-audio-filename' : '#lb-image-filename');
      if (filename) filename.textContent = file.name;
      const value = URL.createObjectURL(file); objectUrls.push(value);
      const preview = $(target.id === 'lb-item-audio' ? '#lb-new-audio' : '#lb-new-image');
      preview.src = value; preview.hidden = false;
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && state.drawer) closeDrawer();
  });
}
