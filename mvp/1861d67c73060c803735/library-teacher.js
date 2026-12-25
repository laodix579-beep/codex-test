import { $, badge, empty, esc, heading, requireRole, showMessage, url } from './shell.js';
import { categories } from './catalog.js';
import { words } from './words.js';
import { recordingPath } from './pronunciation.js';
import { archiveItem, deletePack, allocatePack, categorizeItems, categoryPath, collectSystemWords,
  deleteCategory, generateSentenceDrafts, importItems, packItems, publishItems, revokeAllocations,
  saveCategory, saveItem, savePack, setAllocationAnswerReveal, systemItem, systemKind, teacherLibrary } from './library-data.js';
import { mediaUrl, putMedia, removeMedia } from './library-media.js';
import { clozeRange, practiceCounts, practiceEligible, savePracticePlan, allocatePractice,
  revokePractice, teacherPracticeAllocations, teacherPracticePlans } from './practice-data.js';
import { canonicalWord, modes, practiceModes } from './questions.js';
import { tileImage } from './question-view.js';
import { members, roster, watch } from './store.js';
import { cloudActive } from './sync.js';

const content = $('#content');
const kindNames = { word: '单词', phrase: '短语', sentence: '短句' };
const state = { tab: 'mine', query: '', kind: '', audio: '', category: '', systemCategory: '', systemSubcategory: '',
  page: 1, layout: 'cards', drawer: null, selected: new Set(), systemSelected: new Set(), importRows: [], importName: '' };
let objectUrls = [];
const cardAudioUrls = new Map();
const clearUrls = () => { objectUrls.forEach(value => URL.revokeObjectURL(value)); objectUrls = []; cardAudioUrls.clear(); };
const fmt = value => value ? new Date(value).toLocaleDateString('zh-CN') : '—';
const status = published => badge(published ? '已发布' : '草稿', published ? 'green' : 'amber');
const q = value => esc(value ?? '');
const button = (label, action, primary = false) => `<button class="button${primary ? ' primary' : ''}" type="button" data-action="${action}">${label}</button>`;
const shortModes = { cloze: '短句填空', 'zh-en': '中译英', 'en-zh': '英译中', listen: '词汇听力', dictation: '单词听写', phonics: '自然拼读', 'sentence-phonics': '短句拼读' };

function itemModeDefaults(items) {
  return Object.fromEntries(practiceModes.map(mode => [mode,
    items.filter(item => item.practiceModes?.includes(mode)).map(item => item.id)]));
}

function packModeSettings(pack, items) {
  return pack.modeItemIds || itemModeDefaults(items);
}

function packModeSummary(pack, items) {
  const counts = practiceCounts(packModeSettings(pack, items), items);
  return practiceModes.filter(mode => counts[mode]).map(mode => `${shortModes[mode]} ${counts[mode]}`).join(' · ')
    || '练习模式待设置';
}

function tabBar(snapshot) {
  const tabs = [['system', `系统词库 <small>${words.length}</small>`],
    ['mine', `我的内容 <small>${snapshot.items.length}</small>`],
    ['packs', `教学包 <small>${snapshot.packs.length}</small>`],
    ['practice', `练习配置 <small>${teacherPracticePlans(snapshot.data).length}</small>`],
    ['allocations', `已分配 <small>${snapshot.allocations.length}</small>`]];
  return `<div class="lb-tabs" role="tablist" aria-label="词库类别">${tabs.map(([id, label]) =>
    `<button type="button" role="tab" aria-selected="${state.tab === id}" data-tab="${id}">${label}</button>`).join('')}</div>`;
}

const normalize = value => String(value || '').normalize('NFKC').trim().toLowerCase();
function folderOptions(snapshot, selected, all = '全部分类') {
  const roots = snapshot.categories.filter(row => !row.parentId);
  return `<option value=""${selected ? '' : ' selected'}>${all}</option>` + roots.map(root =>
    `<option value="${q(root.id)}"${selected === root.id ? ' selected' : ''}>${q(root.name)}</option>`
    + snapshot.categories.filter(row => row.parentId === root.id).map(child =>
      `<option value="${q(child.id)}"${selected === child.id ? ' selected' : ''}>　${q(child.name)}</option>`).join('')).join('');
}

function filterBar(snapshot, system = false) {
  const source = categories.find(row => row.id === state.systemCategory);
  return `<div class="lb-filters"><label class="lb-search"><span class="sr-only">搜索英文或中文</span>
    <input type="search" id="lb-search" placeholder="搜索英文、中文或分类…" value="${q(state.query)}"></label>
    ${system ? `<select id="lb-system-category" aria-label="系统一级分类"><option value="">全部大类</option>${categories.map(row =>
      `<option value="${q(row.id)}"${state.systemCategory === row.id ? ' selected' : ''}>${q(row.name)}</option>`).join('')}</select>
      <select id="lb-system-subcategory" aria-label="系统二级分类"${source ? '' : ' disabled'}><option value="">全部细分类</option>${(source?.subcategories || []).map(row =>
        `<option value="${q(row.id)}"${state.systemSubcategory === row.id ? ' selected' : ''}>${q(row.name)}</option>`).join('')}</select>`
    : `<select id="lb-category-filter" aria-label="我的内容分类">${folderOptions(snapshot, state.category)}</select>`}
    <select id="lb-kind" aria-label="内容类型"><option value="">全部类型</option>
      ${Object.entries(kindNames).map(([id, label]) => `<option value="${id}"${state.kind === id ? ' selected' : ''}>${label}</option>`).join('')}</select>
    ${system ? '' : `<select id="lb-audio" aria-label="音频状态"><option value="">音频状态</option><option value="yes"${state.audio === 'yes' ? ' selected' : ''}>已上传</option><option value="no"${state.audio === 'no' ? ' selected' : ''}>未上传</option></select>`}
    <div class="lb-layout-toggle" role="group" aria-label="词库显示方式">
      <button type="button" data-library-layout="cards" aria-pressed="${state.layout === 'cards'}">单词卡</button>
      <button type="button" data-library-layout="table" aria-pressed="${state.layout === 'table'}">表格</button></div>
    <span class="lb-filter-note">${system ? `系统资料只读 · 已选 ${state.systemSelected.size} 条` : `已选 ${state.selected.size} 条`}</span></div>`;
}

function matches(item, snapshot) {
  const search = normalize(state.query);
  const folder = snapshot.categories.find(row => row.id === item.categoryId);
  return (!search || [item.english, item.meaning, item.category, item.grade, item.example, item.exampleZh]
    .some(value => normalize(value).includes(search)))
    && (!state.kind || item.kind === state.kind)
    && (!state.audio || Boolean(item.audioId || item.sourceAudio) === (state.audio === 'yes'))
    && (!state.category || item.categoryId === state.category || folder?.parentId === state.category);
}

function pageSlice(rows) {
  const pageSize = state.layout === 'cards' ? 50 : 10;
  const count = Math.max(1, Math.ceil(rows.length / pageSize));
  state.page = Math.min(state.page, count);
  return { count, rows: rows.slice((state.page - 1) * pageSize, state.page * pageSize) };
}

function audioButton(item, sentence = false) {
  const mediaId = sentence ? item.sentenceAudioId || (item.kind === 'sentence' ? item.audioId : '') : item.audioId;
  const source = sentence ? item.sourceSentenceAudio || (item.kind === 'sentence' ? item.sourceAudio : '') : item.sourceAudio;
  const original = canonicalWord(item);
  const fallback = sentence ? normalize(item.example) === normalize(original?.example) ? original?.sentenceAudio : '' : original?.audio;
  if (!mediaId && !source && !fallback) return '';
  return `<button class="lb-card-audio" type="button" data-card-audio data-audio-id="${q(mediaId)}"
    data-audio-src="${q(source ? url(recordingPath(source)) : '')}" data-fallback-src="${q(fallback ? url(recordingPath(fallback)) : '')}" aria-label="播放${q(item.english)}${sentence ? '例句' : ''}发音">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Zm12.5 3a4.5 4.5 0 0 0-2.5-4.03v8.05A4.5 4.5 0 0 0 16.5 12Zm-2.5-9v2.06a7 7 0 0 1 0 13.88V21a9 9 0 0 0 0-18Z"/></svg></button>`;
}

function phraseRelated(item, candidates) {
  if (item.kind !== 'word') return [];
  const term = normalize(item.english);
  if (!term) return [];
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const includesWord = new RegExp(`(^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`, 'i');
  return candidates.filter(candidate => candidate.id !== item.id && ['phrase', 'sentence'].includes(candidate.kind)
    && (candidate.sourceItemIds?.includes(item.id) || includesWord.test(normalize(candidate.english))))
    .sort((left, right) => Number(right.sourceItemIds?.includes(item.id)) - Number(left.sourceItemIds?.includes(item.id))
      || ['phrase', 'sentence'].indexOf(left.kind) - ['phrase', 'sentence'].indexOf(right.kind))
    .filter((candidate, index, rows) => rows.findIndex(row => normalize(row.english) === normalize(candidate.english)
      && normalize(row.meaning) === normalize(candidate.meaning)) === index);
}

function relatedMarkup(item, candidates) {
  const allRelated = phraseRelated(item, candidates);
  const linked = allRelated.filter(row => normalize(row.english) !== normalize(item.example)
    || normalize(row.meaning) !== normalize(item.exampleZh));
  const related = linked.slice(0, 3);
  const existingExample = item.example && item.example.trim()
    ? `<div class="lb-related-line"><span><small>${item.exampleOrigin === 'original' ? '原创练习例句' : '例句'}</small><strong>${q(item.example)}</strong>${item.exampleZh ? `<em>${q(item.exampleZh)}</em>` : ''}</span>${audioButton(item, true)}</div>` : '';
  const linkedExamples = rows => rows.map(row =>
    `<div class="lb-related-line"><span><small>${kindNames[row.kind] || '短语'}</small><strong>${q(row.english)}</strong><em>${q(row.meaning)}</em></span>${audioButton(row, row.kind === 'sentence')}</div>`).join('');
  const linkedMarkup = linkedExamples(related);
  if (!existingExample && !linkedMarkup) return '<div class="lb-related-empty">暂无关联短语或短句</div>';
  return `<div class="lb-card-related"><span class="lb-related-title">相关短语 / 短句</span>${existingExample}${linkedMarkup}
    ${linked.length > related.length ? `<details class="lb-related-extra"><summary>展开另外 ${linked.length - related.length} 条</summary>${linkedExamples(linked.slice(3))}</details>` : ''}</div>`;
}

function vocabCard(item, candidates, { system = false, packCount = 0 } = {}) {
  const selectName = system ? 'data-select-system' : 'data-select-item';
  const selected = system ? state.systemSelected.has(item.id) : state.selected.has(item.id);
  const hasAudio = item.audioId || item.sourceAudio;
  return `<article class="lb-vocab-card">
    <div class="lb-vocab-card-head"><label class="lb-card-select"><input type="checkbox" ${selectName}="${q(item.id)}"${selected ? ' checked' : ''}
      aria-label="选择${q(item.english)}"></label><span class="lb-card-kind">${q(kindNames[item.kind] || '内容')}</span>
      ${system ? '' : status(item.status === 'published')}</div>
    <div class="lb-vocab-card-main"><strong title="${q(item.english)}">${q(item.english)}</strong><span class="lb-vocab-meaning">${q(item.meaning)}</span>
      ${item.ipa ? `<span class="lb-vocab-ipa">${q(item.ipa)}</span>` : ''}
      ${hasAudio ? audioButton(item) : '<span class="lb-audio-missing">待补音频</span>'}</div>
    ${relatedMarkup(item, candidates)}
    <div class="lb-vocab-card-foot"><span class="lb-vocab-category">${q(item.category || '未分类')}${packCount ? ` · ${packCount} 个教学包` : ''}</span>
      ${system ? `<button class="lb-link" data-action="collect-one" data-id="${q(item.id)}">收录 ›</button>`
        : `<button class="lb-link" data-action="edit-item" data-id="${q(item.id)}">编辑卡片 ›</button>`}</div>
  </article>`;
}

function ownTable(snapshot) {
  const filtered = snapshot.items.filter(item => matches(item, snapshot));
  const part = pageSlice(filtered);
  const packCounts = new Map(snapshot.items.map(item => [item.id, snapshot.packs.filter(pack => pack.itemIds.includes(item.id)).length]));
  const cards = state.layout === 'cards';
  const results = cards ? `<div class="lb-card-grid-tools"><label><input type="checkbox" id="lb-select-page" aria-label="选择本页内容"> 全选本页</label>
      <span>${filtered.length} 条内容 · 当前显示 ${part.rows.length} 张卡片</span></div>
      <div class="lb-vocab-grid">${part.rows.map(item => vocabCard(item, snapshot.items, { packCount: packCounts.get(item.id) || 0 })).join('')
        || `<div class="lb-card-empty">${empty('还没有符合条件的内容。可以从系统词库收录，也可以新增内容。')}</div>`}</div>`
    : `<div class="lb-scroll"><table class="lb-table"><thead><tr>
      <th><input type="checkbox" id="lb-select-page" aria-label="选择当前页"></th><th>英文内容</th><th>中文释义</th><th>类型</th>
      <th>分类</th><th>音频</th><th>所属教学包</th><th>状态</th><th>操作</th></tr></thead><tbody>
      ${part.rows.map(item => `<tr><td><input type="checkbox" data-select-item="${q(item.id)}"${state.selected.has(item.id) ? ' checked' : ''} aria-label="选择${q(item.english)}"></td>
        <td><strong>${q(item.english)}</strong><small>${q(item.ipa)}</small></td><td>${q(item.meaning)}</td>
        <td>${kindNames[item.kind]}</td><td>${q(item.category || '未分类')}</td><td>${item.audioId || item.sourceAudio ? '♪ 已上传' : '<span class="lb-amber">待补音频</span>'}</td>
        <td>${packCounts.get(item.id) ? `${packCounts.get(item.id)} 个` : '—'}</td><td>${status(item.status === 'published')}</td>
        <td><button class="lb-link" data-action="edit-item" data-id="${q(item.id)}">查看 / 编辑 ›</button></td></tr>`).join('') || `<tr><td colspan="9">${empty('还没有符合条件的内容。可以从系统词库收录，也可以新增内容。')}</td></tr>`}
      </tbody></table></div>`;
  return `${categoryPanel(snapshot)}<section class="panel lb-table-panel lb-vocabulary-panel">${filterBar(snapshot)}<div data-library-results>${results}${pager(filtered.length, part.count)}</div></section>
    <div class="lb-bottom"><span>已选 ${state.selected.size} 条内容。</span>${button('批量归类', 'categorize-selected')}
      ${button('生成应用短句草稿', 'generate-sentences')}${button('加入教学包', 'pack-selected')}${button('批量发布', 'publish-selected')}</div>`;
}

function categoryPanel(snapshot) {
  return `<section class="panel lb-category-panel"><div><strong>我的分类</strong><p>按教学需要整理单词和短语；收录系统内容时会沿用原分类。</p></div>
    <div class="lb-category-chips">${snapshot.categories.map(row => `<button type="button" data-filter-category="${q(row.id)}"
      aria-pressed="${state.category === row.id}">${row.parentId ? '↳ ' : ''}${q(row.name)}</button>`).join('') || '<span class="lb-muted">还没有分类，可先从系统词库收录。</span>'}</div>
    ${button('管理分类', 'manage-categories')}</section>`;
}

function systemTable(snapshot) {
  const known = new Set(snapshot.items.map(item => item.sourceId).filter(Boolean));
  const matching = new Set(snapshot.items.map(item => `${normalize(item.english)}\0${item.meaning}`));
  const allSystem = words.map(word => {
    const category = categories.find(c => c.id === word.categoryId);
    return { ...systemItem(word), ...word, english: word.word, kind: systemKind(word),
      category: [category?.name, category?.subcategories.find(sub => sub.id === word.subcategoryId)?.name].filter(Boolean).join(' · ') };
  });
  const filtered = allSystem
    .filter(row => (!state.query || [row.english, row.meaning, row.category, row.example, row.exampleZh]
      .some(value => normalize(value).includes(normalize(state.query))))
      && (!state.kind || state.kind === row.kind)
      && (!state.systemCategory || row.categoryId === state.systemCategory)
      && (!state.systemSubcategory || row.subcategoryId === state.systemSubcategory));
  const part = pageSlice(filtered);
  const subcategory = categories.flatMap(row => row.subcategories).find(row => row.id === state.systemSubcategory);
  const collected = word => known.has(word.id) || matching.has(`${normalize(word.english)}\0${word.meaning}`);
  const results = state.layout === 'cards' ? `<div class="lb-card-grid-tools"><label><input type="checkbox" id="lb-select-system-page" aria-label="选择本页系统内容"> 全选本页</label>
      <span>${filtered.length} 条系统内容 · 当前显示 ${part.rows.length} 张卡片</span></div>
      <div class="lb-vocab-grid">${part.rows.map(word => `<article class="lb-vocab-card${collected(word) ? ' is-collected' : ''}">
        <div class="lb-vocab-card-head"><label class="lb-card-select"><input type="checkbox" data-select-system="${q(word.id)}"${state.systemSelected.has(word.id) ? ' checked' : ''} aria-label="选择${q(word.english)}"></label>
          <span class="lb-card-kind">${q(kindNames[word.kind])}</span>${collected(word) ? '<span class="lb-card-collected">已收录</span>' : ''}</div>
        <div class="lb-vocab-card-main"><strong title="${q(word.english)}">${q(word.english)}</strong><span class="lb-vocab-meaning">${q(word.meaning)}</span>
          ${word.ipa ? `<span class="lb-vocab-ipa">${q(word.ipa)}</span>` : ''}${word.audio ? audioButton(word) : '<span class="lb-audio-missing">暂无音频</span>'}</div>
        ${relatedMarkup(word, allSystem)}
        <div class="lb-vocab-card-foot"><span class="lb-vocab-category">${q(word.category)}</span>${collected(word) ? '<span class="lb-muted">只读</span>'
          : `<button class="lb-link" data-action="collect-one" data-id="${q(word.id)}">收录 ›</button>`}</div></article>`).join('')
        || `<div class="lb-card-empty">${empty('没有符合条件的系统内容。')}</div>`}</div>`
    : `<div class="lb-scroll"><table class="lb-table"><thead><tr>
      <th><input type="checkbox" id="lb-select-system-page" aria-label="选择当前页系统内容"></th><th>英文内容</th><th>中文释义</th><th>分类</th><th>音频</th><th>操作</th></tr></thead><tbody>
      ${part.rows.map(word => `<tr><td><input type="checkbox" data-select-system="${q(word.id)}"${state.systemSelected.has(word.id) ? ' checked' : ''} aria-label="选择${q(word.english)}"></td>
        <td><strong>${q(word.english)}</strong><small>${q(word.ipa)}</small></td>
        <td>${q(word.meaning)}</td><td>${q(word.category)}</td><td>${word.audio ? '♪ 已有' : '—'}</td>
        <td>${collected(word) ? '<span class="lb-muted">已收录</span>'
          : `<button class="lb-link" data-action="collect-one" data-id="${q(word.id)}">收录到我的内容 ›</button>`}</td></tr>`).join('') || `<tr><td colspan="6">${empty('没有符合条件的系统内容。')}</td></tr>`}
      </tbody></table></div>`;
  return `<section class="panel lb-table-panel lb-vocabulary-panel">${filterBar(snapshot, true)}<div data-library-results>${results}${pager(filtered.length, part.count)}</div></section>
    <div class="lb-bottom"><span>已选 ${state.systemSelected.size} 条系统内容。</span>${button('收录已选', 'collect-selected')}
      ${subcategory ? button(`收录本类 ${subcategory.count} 条`, 'collect-subcategory', true) : ''}</div>`;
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
    return `<article class="panel lb-pack" data-pack-id="${q(pack.id)}">
      <div class="lb-pack-top"><span class="lb-pack-icon">▤</span>
      <small>版本 ${pack.version} · ${fmt(pack.updatedAt)}</small></div>
      <h2>${q(pack.title)}</h2><p>${items.length} 条内容 · ${audio} 条有音频</p>
      <small class="lb-pack-mode-summary">练习：${q(packModeSummary(pack, items))}</small>
      <div class="lb-pack-foot">${status(pack.status === 'published')}<div>
      <button class="lb-link" data-action="preview-pack" data-id="${q(pack.id)}">预览内容</button>
      <button class="lb-link" data-action="edit-pack" data-id="${q(pack.id)}">编辑</button>
      ${pack.status === 'published' ? `<button class="lb-link" data-action="assign-pack" data-id="${q(pack.id)}">分配 ›</button>` : ''}
      <button class="lb-link lb-delete-link" data-action="delete-pack" data-id="${q(pack.id)}">删除</button></div></div></article>`;
  };
  return `<section class="lb-pack-section"><div class="lb-pack-section-head"><div><h2>我的教学包 <small>${snapshot.packs.length}</small></h2>
    <p>从“我的内容”中选单词和短语，组合教学单元；可逐词设置练习模式，再分配给学生。</p></div></div>
    <div class="lb-pack-grid">${snapshot.packs.map(card).join('') || `<div class="panel">${empty('还没有自己创建的教学包。可以先发布教学内容，再新建教学包。')}</div>`}</div></section>
    <div class="lb-tip">班级教学包适用于全班；对个别学生可补充或替换。已分配版本会保留，不受后续编辑影响。</div>`;
}

function allocationTable(snapshot) {
  const data = snapshot.data;
  return `<section class="panel lb-table-panel"><div class="lb-list-heading"><h2>已分配的教学内容</h2><span>分配学习内容不会自动生成作业或考试。</span></div>
    <div class="lb-scroll"><table class="lb-table"><thead><tr><th><input type="checkbox" id="lb-select-allocations" aria-label="选择全部分配"></th>
    <th>教学包</th><th>班级 / 学生</th><th>个别调整</th><th>展示时间</th><th>内容</th><th>答案权限</th><th>操作</th></tr></thead><tbody>
    ${snapshot.allocations.map(row => {
      const groups = row.classIds.map(id => data.classes.find(c => c.id === id)?.name).filter(Boolean);
      const students = row.studentIds.map(id => data.students.find(s => s.id === id)?.name).filter(Boolean);
      return `<tr><td><input type="checkbox" data-select-allocation="${q(row.id)}" aria-label="选择${q(row.packTitle)}"></td>
      <td><strong>${q(row.packTitle)}</strong><small>版本 ${row.packVersion}</small></td>
      <td>${q([...groups, ...students].join('、') || '—')}</td><td>${row.adjustmentIds.length ? `${row.adjustmentIds.length} 人 · ${row.mode === 'replace' ? '替换' : '补充'}` : '—'}</td>
      <td>${q(row.start)} 至 ${q(row.end || '持续展示')}</td><td>${row.items.length} 条</td>
      <td><div class="lb-answer-mode-list">${practiceModes.map(mode => `<label title="${q(modes[mode])}">
        <input type="checkbox" data-answer-visibility="${q(row.id)}" data-answer-mode="${q(mode)}"${row.answerRevealModes[mode] ? ' checked' : ''} aria-label="${q(shortModes[mode])}允许查看答案">
        <span>${q(shortModes[mode])}</span></label>`).join('')}</div></td>
      <td><button class="lb-link" data-action="revoke-one" data-id="${q(row.id)}">撤回</button></td></tr>`;
    }).join('') || `<tr><td colspan="8">${empty('尚未分配教学包。')}</td></tr>`}</tbody></table></div></section>
    <div class="lb-bottom"><span>撤回后，学生的“老师教的”将不再显示该分配。</span>${button('批量撤回', 'revoke-selected')}</div>`;
}

function mediaPreview(item) {
  return `<div class="lb-media-preview"><audio controls id="lb-saved-audio"${item.audioId || item.sourceAudio ? '' : ' hidden'}></audio>
    <img id="lb-saved-image" alt="已上传的情境图片" hidden>
    ${item.sourceImage && !item.imageId ? `<div class="lb-source-preview" role="img" aria-label="原词库配图">${tileImage(item.sourceImage)}</div>` : ''}</div>`;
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
      <div class="lb-field"><label for="lb-item-category">我的分类（选填）</label><select id="lb-item-category" name="categoryId">${folderOptions(snapshot, item.categoryId, '未分类')}</select>
        <small>可在“我的内容”中的“管理分类”添加或调整分类。</small></div>
      <div class="lb-field"><label for="lb-item-example">使用场景 / 英文例句（选填）</label><textarea id="lb-item-example" name="example" maxlength="240">${q(item.example)}</textarea></div>
      <div class="lb-field"><label for="lb-item-example-zh">例句中文（选填）</label><input id="lb-item-example-zh" name="exampleZh" maxlength="240" value="${q(item.exampleZh)}"></div>
      <div class="lb-field" id="lb-cloze-field" ${item.kind === 'sentence' ? '' : 'hidden'}><label for="lb-item-cloze">短句填空 · 要挖空的连续词语</label>
        <input id="lb-item-cloze" name="clozeText" maxlength="120" value="${q(item.clozeText)}" placeholder="例如：half past eight">
        <small>请先核对完整英文、中文和整句音频。挖空词语必须在英文短句里只出现一次，标点留在题目上。</small>
        <p class="lb-cloze-preview" id="lb-cloze-preview"></p></div>
      <div class="lb-field"><label for="lb-item-audio">内容音频 · MP3 / M4A</label><div class="lb-upload"><input id="lb-item-audio" class="lb-hidden-file" type="file" name="audio" accept=".mp3,.m4a,audio/mpeg,audio/mp4" aria-describedby="lb-audio-note"><span id="lb-audio-filename">${item.audioId || item.sourceAudio ? '已上传音频，可重新选择文件替换' : '可上传清晰的教学朗读'}</span><label class="button" for="lb-item-audio">选择音频</label></div><small id="lb-audio-note">单个音频不超过 8 MB。上传后可试听；听力题型需要音频。</small><audio controls id="lb-new-audio" hidden></audio></div>
      <div class="lb-field"><label for="lb-item-image">情境图片（选填）</label><div class="lb-upload"><input id="lb-item-image" class="lb-hidden-file" type="file" name="image" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"><span id="lb-image-filename">${item.imageId ? '已上传图片，可重新选择文件替换' : '适合看图学习的内容可添加配图'}</span><label class="button" for="lb-item-image">选择图片</label></div><small>单张图片不超过 5 MB。</small><img id="lb-new-image" alt="新图片预览" hidden></div>
      ${mediaPreview(item)}${item.sourceItemIds?.length ? `<div class="lb-note">应用短句草稿 · 来源：${item.sourceItemIds.map(id => snapshot.items.find(row => row.id === id)?.english).filter(Boolean).map(q).join('、') || '已收录词条'}。请核对英文、中文和音频后再发布。</div>` : ''}
      <div class="lb-note">发布前会校验内容；练习配置只会列出已发布且有音频的内容。短句还须设置有效的填空范围。</div></form>`,
    `<button class="button" type="button" data-action="save-item">保存草稿</button>
      <button class="button primary" type="button" data-action="publish-item">校验并发布</button>
      ${item.id ? `<button class="lb-text-danger" type="button" data-action="archive-item" data-id="${q(item.id)}">归档</button>` : ''}`);
}

function packDrawer(snapshot, preview = false) {
  const pack = snapshot.packs.find(row => row.id === state.drawer.id) || {};
  const chosen = new Set(pack.itemIds || state.drawer.preselected || []);
  const items = preview ? packItems(snapshot.library, pack) : [...snapshot.items]
    .sort((left, right) => ['word', 'phrase', 'sentence'].indexOf(left.kind) - ['word', 'phrase', 'sentence'].indexOf(right.kind));
  const modeItemIds = packModeSettings(pack, items);
  const modesFor = item => practiceModes.map(mode => {
    const eligible = item.status === 'published' && practiceEligible(item, mode,
      { phraseDictation: true, relatedItems: snapshot.items });
    const checked = modeItemIds[mode]?.includes(item.id) || false;
    return `<label title="${q(modes[mode])} · ${q(item.english)}"><input type="checkbox" name="packModeItem" value="${mode}|${q(item.id)}"
      data-mode-eligible="${eligible}"${checked ? ' checked' : ''}${eligible && chosen.has(item.id) ? '' : ' disabled'}>
      <span class="sr-only">${q(modes[mode])} ${q(item.english)}</span></label>`;
  }).join('');
  return drawerShell(preview ? '预览教学包' : pack.id ? '编辑教学包' : '新建教学包',
    preview ? '显示当前教学包中的内容和练习模式。' : '选择内容，并为每个词设置学生可使用的练习模式。',
    preview ? `<h3>${q(pack.title)}</h3><p class="lb-muted">${q(pack.description)}</p>
      <div class="lb-picker lb-pack-preview">${items.map(item => `<div class="lb-picker-row lb-preview-item"><div><strong>${q(item.english)}</strong><span>${q(item.meaning)}</span></div>
        <small>${q((modeItemIds ? practiceModes.filter(mode => modeItemIds[mode]?.includes(item.id)) : []).map(mode => shortModes[mode]).join(' · ') || '未设置练习模式')}</small>
        ${item.audioId ? '<span>♪ 已上传</span>' : item.sourceAudio ? `<audio controls preload="none" src="${url(recordingPath(item.sourceAudio, 'en-US'))}" aria-label="${q(item.english)} 的发音"></audio>` : ''}</div>`).join('')}</div>`
      : `<form id="lb-pack-form" class="lb-form"><div class="lb-field"><label for="lb-pack-title">教学包名称 *</label><input id="lb-pack-title" name="title" required maxlength="80" value="${q(pack.title)}" placeholder="例如：Unit 2 · 问候与介绍"></div>
        <div class="lb-field"><label for="lb-pack-description">教学目标（选填）</label><textarea id="lb-pack-description" name="description" maxlength="200">${q(pack.description)}</textarea></div>
        <div class="lb-field"><label>选择内容 · ${snapshot.items.filter(item => item.status === 'published').length} 条可用</label>
        <div class="lb-pack-picker-filters"><input type="search" id="lb-pack-search" placeholder="搜索英文、中文或分类" aria-label="搜索教学包内容">
          <select id="lb-pack-category" aria-label="按我的分类筛选">${folderOptions(snapshot, '', '全部分类')}</select>
          <select id="lb-pack-kind" aria-label="按类型筛选"><option value="">全部类型</option>${Object.entries(kindNames).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></div>
        <small id="lb-pack-visible">勾选内容与练习模式。有例句且能匹配卡片英文的单词，可用卡片单词进行短句填空；需要音频的模式会按录音情况启用。</small>
        <div class="lb-pack-bulk"><strong>批量设置给已选内容</strong><div>${practiceModes.map(mode => `<label title="${q(modes[mode])}"><input type="checkbox" name="bulkPackMode" value="${mode}">${shortModes[mode]}</label>`).join('')}
          <button type="button" class="button quiet" data-action="apply-pack-modes">应用</button></div></div>
        <div class="lb-pack-matrix" id="lb-pack-picker"><div class="lb-pack-matrix-head"><span>内容 · 加入教学包</span>${practiceModes.map(mode => `<span title="${q(modes[mode])}">${shortModes[mode]}</span>`).join('')}</div>
      ${items.filter(item => item.status === 'published' || chosen.has(item.id)).map(item => `<div class="lb-pack-matrix-row" data-pack-item data-kind="${q(item.kind)}" data-category="${q(item.categoryId)}" data-search="${q(normalize(`${item.english} ${item.meaning} ${item.category} ${item.example} ${item.exampleZh}`))}">
            <label class="lb-pack-content"><input type="checkbox" name="itemId" value="${q(item.id)}"${chosen.has(item.id) ? ' checked' : ''}${item.status !== 'published' ? ' disabled' : ''}>
              <span><strong>${q(item.english)}</strong><small>${q(item.meaning)} · ${kindNames[item.kind] || '内容'} · ${q(item.category || '未分类')}${practiceEligible(item, 'cloze', { relatedItems: snapshot.items }) ? ' · 短句填空会挖空此词' : ''}</small></span></label>
            ${modesFor(item)}</div>`).join('') || `<div class="lb-pack-empty">${empty('请先发布教学内容。')}</div>`}</div>
        <div class="lb-preview" id="lb-pack-mode-preview">已选模式的可用题数会显示在这里。</div></div>
        <div class="lb-note">已分配版本会保留；编辑后如需更新学生看到的内容，请重新分配。</div></form>`,
    preview ? `<button class="button primary" type="button" data-action="edit-pack" data-id="${q(pack.id)}">编辑教学包</button>`
      : `<button class="button" type="button" data-action="save-pack">保存草稿</button><button class="button primary" type="button" data-action="publish-pack">发布教学包</button>
      ${pack.id ? `<button class="lb-text-danger" type="button" data-action="delete-pack" data-id="${q(pack.id)}">删除教学包</button>` : ''}`);
}

function collectDrawer() {
  const selected = state.drawer.ids.map(id => words.find(word => word.id === id)).filter(Boolean);
  const available = mode => selected.some(word => practiceEligible({ kind: systemKind(word), english: word.word,
    meaning: word.meaning, example: word.example, exampleZh: word.exampleZh,
    status: 'published', sourceAudio: word.audio || '', sourceSentenceAudio: word.sentenceAudio || '' }, mode, { phraseDictation: true }));
  const defaultSelected = mode => available(mode)
    && (mode !== 'dictation' || selected.every(word => systemKind(word) === 'word'));
  return drawerShell('收录系统内容', `已选 ${selected.length} 条。设置这批内容的默认练习模式，可在教学包里逐条调整。`,
    `<form id="lb-collect-form" class="lb-form"><div class="lb-field"><label>可练习模式</label>
      <div class="lb-check-grid">${practiceModes.map(mode => `<label><input type="checkbox" name="collectMode" value="${mode}"${defaultSelected(mode) ? ' checked' : ''}${available(mode) ? '' : ' disabled'}>
        ${q(modes[mode])}${available(mode) ? '' : ' · 暂不可用'}</label>`).join('')}</div>
      <small>卡片例句能唯一匹配单词时，可用卡片单词进行短句填空；独立短句仍需设置有效挖空范围。</small></div>
      <div class="lb-note">此设置作为收录素材的默认值。创建教学包时可以批量应用，也可以单独调整每个词的模式。</div></form>`,
    '<button class="button" type="button" data-action="close-drawer">取消</button><button class="button primary" type="button" data-action="confirm-collect">收录到我的内容</button>');
}

function openCollectDrawer(ids) {
  state.drawer = { type: 'collect', ids };
  render();
}

function categoryDrawer(snapshot) {
  const category = snapshot.categories.find(row => row.id === state.drawer.id) || {};
  const roots = snapshot.categories.filter(row => !row.parentId && row.id !== category.id);
  return drawerShell(category.id ? '编辑我的分类' : '管理我的分类', '可建立一级、二级分类；调整分类不会改动已分配给学生的内容。',
    `<form id="lb-category-form" class="lb-form"><div class="lb-field"><label for="lb-category-name">分类名称 *</label>
      <input id="lb-category-name" name="name" maxlength="50" required value="${q(category.name)}" placeholder="例如：本周重点词"></div>
      <div class="lb-field"><label for="lb-category-parent">所属一级分类</label><select id="lb-category-parent" name="parentId"><option value="">一级分类</option>${roots.map(row =>
        `<option value="${q(row.id)}"${category.parentId === row.id ? ' selected' : ''}>${q(row.name)}</option>`).join('')}</select></div>
      <div class="lb-note">收录系统内容时自动沿用原大类和细分类；之后可重命名、合并或批量归类。</div></form>
      <div class="lb-category-list"><h3>已有分类</h3>${snapshot.categories.map(row => `<button type="button" data-action="edit-category" data-id="${q(row.id)}">
        ${row.parentId ? `↳ ${q(categoryPath(snapshot.library, row.id))}` : q(row.name)}</button>`).join('') || '<p class="lb-muted">尚未创建分类。</p>'}</div>`,
    `<button class="button" type="button" data-action="new-category">新建分类</button>
      <button class="button primary" type="button" data-action="save-category">${category.id ? '保存修改' : '创建分类'}</button>
      ${category.id ? `<button class="lb-text-danger" type="button" data-action="delete-category" data-id="${q(category.id)}">删除</button>` : ''}`);
}

function categorizeDrawer(snapshot) {
  const selected = snapshot.items.filter(item => state.selected.has(item.id));
  return drawerShell('批量归类', `将已选 ${selected.length} 条内容放进指定分类。`,
    `<div class="lb-form"><div class="lb-field"><label for="lb-target-category">目标分类</label>
      <select id="lb-target-category">${folderOptions(snapshot, '', '未分类')}</select></div>
      <div class="lb-picker lb-small-picker">${selected.map(item => `<div class="lb-picker-row"><strong>${q(item.english)}</strong>
        <span>${q(item.category || '未分类')}</span></div>`).join('')}</div></div>`,
    '<button class="button primary" type="button" data-action="apply-category">确认归类</button>');
}

function assignmentDrawer(snapshot) {
  const pack = snapshot.packs.find(row => row.id === state.drawer.id);
  const students = roster(snapshot.data);
  const packItemsNow = packItems(snapshot.library, pack);
  return drawerShell('分配教学内容', '确定学生在“老师教的”里看到什么。',
    `<form id="lb-assign-form" class="lb-form"><div class="lb-pack-summary"><strong>${q(pack.title)}</strong><small>${pack.itemIds.length} 条内容 · 版本 ${pack.version}</small>
      <small>学生可练：${q(packModeSummary(pack, packItemsNow))}</small></div>
      <div class="lb-field"><label>分配到班级（可多选）</label><div class="lb-check-grid">${snapshot.data.classes.map(group => `<label>
        <input type="checkbox" name="classId" value="${q(group.id)}">${q(group.name)} · ${members(snapshot.data, group.id).length} 人</label>`).join('')}</div></div>
      <div class="lb-pair"><div class="lb-field"><label for="lb-assign-start">开始展示</label><input type="date" name="start" id="lb-assign-start" value="${globalThis.LaokSession.dateKey()}"></div>
      <div class="lb-field"><label for="lb-assign-end">结束展示（选填）</label><input type="date" name="end" id="lb-assign-end"></div></div>
      <div class="lb-answer-policy"><strong>按练习模式设置答案权限</strong>
        <div class="lb-answer-mode-grid">${practiceModes.map(mode => `<label><input type="checkbox" name="answerRevealMode" value="${q(mode)}" checked>
          <span>${q(shortModes[mode])}</span></label>`).join('')}</div>
        <small>取消勾选的模式将隐藏答案入口和正确答案。学生的自主练习始终可以查看答案。</small></div>
      <div class="lb-field"><label>直接分配给学生（选填，可多选）</label><div class="lb-check-grid lb-students">${students.map(student => `<label>
        <input type="checkbox" name="studentId" value="${q(student.id)}">${q(student.name)}</label>`).join('')}</div></div>
      <div class="lb-field"><label>个别学生调整（选填）</label><div class="lb-check-grid lb-students">${students.map(student => `<label>
        <input type="checkbox" name="adjustmentId" value="${q(student.id)}">${q(student.name)}</label>`).join('')}</div></div>
      <div class="lb-field"><label for="lb-adjust-mode">调整方式</label><select id="lb-adjust-mode" name="mode"><option value="supplement">补充班级内容</option>
        <option value="replace">替换班级内容</option></select></div>
      <div class="lb-field"><label>补充 / 替换的内容</label><div class="lb-picker lb-small-picker">${snapshot.items.filter(item => item.status === 'published').map(item => `<label class="lb-picker-row">
        <input type="checkbox" name="extraItemId" value="${q(item.id)}"><strong>${q(item.english)}</strong><span>${q(item.meaning)}</span></label>`).join('') || empty('请先发布教学内容。')}</div></div>
      <div class="lb-preview" id="lb-allocation-preview">选择班级或学生后，这里显示影响人数。</div>
      <div class="lb-note">包内已设置模式的内容会开放到学生学习中心。分配学习内容不会自动生成作业或考试；需要评分与截止时间时，仍在“作业布置”中创建任务。</div></form>`,
    `<button class="button primary" type="button" data-action="confirm-assign">确认并批量分配</button>`);
}

function importDrawer() {
  const rows = state.importRows;
  return drawerShell('上传 / 导入单词卡', '支持 CSV 与 Excel（.xlsx）；导入后先存草稿供核对。',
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
  } else if (existingAudio && item.sourceAudio) existingAudio.src = url(recordingPath(item.sourceAudio));
  const image = $('#lb-saved-image');
  if (image && item.imageId) {
    const value = await mediaUrl(item.imageId);
    if (value && $('#lb-saved-image') === image) { objectUrls.push(value); image.src = value; image.hidden = false; }
  }
}

function practiceTable(snapshot) {
  const plans = teacherPracticePlans(snapshot.data);
  const allocations = teacherPracticeAllocations(snapshot.data);
  return `<section class="lb-practice-intro"><div><span>✦ TEACHER PRACTICE</span><h2>把本周所教，变成七种练习</h2>
    <p>从“我的内容”选择已发布且有录音的单词、短语或审核短句。配置后再分配给班级或学生。</p></div>
    ${button('＋ 新建练习配置', 'new-practice', true)}</section>
    <div class="lb-practice-mode-strip">${practiceModes.map((mode, index) => `<span><b>0${index + 1}</b>${q(modes[mode])}</span>`).join('')}</div>
    <section class="panel lb-table-panel"><div class="lb-list-heading"><h2>独立练习方案</h2><span>共 ${plans.length} 个 · 可组合多个教学包之外的内容</span></div>
      ${plans.map(plan => {
        const counts = practiceCounts(plan.modeItemIds, snapshot.items);
        return `<article class="lb-practice-plan"><div><strong>${q(plan.title)}</strong><small>版本 ${plan.version} · ${fmt(plan.updatedAt)}</small>
          <p>${practiceModes.filter(mode => counts[mode]).map(mode => `${q(modes[mode])} ${counts[mode]} 题`).join(' · ')}</p></div>
          <button class="button quiet" type="button" data-action="edit-practice" data-id="${q(plan.id)}">查看 / 编辑</button>
          <button class="button primary" type="button" data-action="assign-practice" data-id="${q(plan.id)}">分配练习 ›</button></article>`;
      }).join('') || empty('还没有练习配置。请先在“我的内容”发布教学素材，再建立练习方案。')}</section>
    <section class="panel lb-table-panel"><div class="lb-list-heading"><h2>分配记录</h2><span>重新分配会保存新快照，旧记录可撤回。</span></div>
      <div class="lb-scroll"><table class="lb-table"><thead><tr><th>方案 / 版本</th><th>班级与学生</th><th>生效时间</th><th>练习题数</th><th>状态</th><th>操作</th></tr></thead><tbody>
      ${allocations.map(row => {
        const audience = [...row.classIds.map(id => snapshot.data.classes.find(group => group.id === id)?.name),
          ...row.studentIds.map(id => snapshot.data.students.find(student => student.id === id)?.name)].filter(Boolean).join('、');
        const count = Object.values(practiceCounts(row.modeItemIds, row.items)).reduce((sum, value) => sum + value, 0);
        return `<tr><td><strong>${q(row.title)}</strong><small>版本 ${row.planVersion}</small></td><td>${q(audience)}</td>
          <td>${q(row.start)} 至 ${q(row.end || '持续开放')}</td><td>${count} 题</td><td>${row.revokedAt ? '已撤回' : row.supersededAt ? '已更新' : '已分配'}</td>
          <td>${row.revokedAt || row.supersededAt ? '—' : `<button class="lb-link" type="button" data-action="revoke-practice" data-id="${q(row.id)}">撤回</button>`}</td></tr>`;
      }).join('') || `<tr><td colspan="6">${empty('尚未分配练习。')}</td></tr>`}</tbody></table></div></section>
    <p class="lb-tip">练习可重复作答。教学包内设置的模式随包分配；独立练习配置可跨内容组合。作业与考试的截止时间和评分仍在「作业布置」设置。</p>`;
}

function practiceMatrix(items, selected, name, title, relatedItems = items) {
  return `<div class="lb-field"><label>${title}</label>
    <div class="lb-practice-matrix" data-practice-matrix><div class="lb-practice-matrix-head"><span>英文 / 中文</span>
      ${practiceModes.map(mode => `<span>${q(modes[mode])}</span>`).join('')}</div>
        ${items.map(item => `<div class="lb-practice-matrix-row" data-practice-item data-category="${q(item.categoryId)}"
        data-search="${q(normalize(`${item.english} ${item.meaning} ${item.category} ${item.example} ${item.exampleZh}`))}">
        <div><strong>${q(item.english)}</strong><small>${q(item.meaning)} · ${kindNames[item.kind]}${practiceEligible(item, 'cloze', { relatedItems })
          ? item.kind === 'sentence' ? ' · 已审核挖空' : ' · 卡片例句可填空'
          : item.kind === 'sentence' ? ' · 待设置填空范围' : ''}</small></div>
        ${practiceModes.map(mode => `<label title="${q(modes[mode])} · ${q(item.english)}"><input type="checkbox" name="${name}" value="${mode}|${q(item.id)}"
          ${selected?.[mode]?.includes(item.id) ? 'checked' : ''} ${practiceEligible(item, mode, { phraseDictation: true, relatedItems }) ? '' : 'disabled'}>
          <span class="sr-only">${q(modes[mode])} ${q(item.english)}</span></label>`).join('')}</div>`).join('') || empty('暂无可选内容。请先收录、审核并发布教学素材。')}</div></div>`;
}

function practiceDrawer(snapshot) {
  const plan = teacherPracticePlans(snapshot.data).find(row => row.id === state.drawer.id) || {};
  const eligible = snapshot.items.filter(item => practiceModes.some(mode => practiceEligible(item, mode,
    { phraseDictation: true, relatedItems: snapshot.items })));
  const people = roster(snapshot.data);
  return drawerShell(plan.id ? '编辑练习配置' : '新建练习配置',
    '先勾选内容与练习模式，再选择班级或学生。老师分配后，学生端才会出现题目。',
    `<form id="lb-practice-form" class="lb-form"><div class="lb-field"><label for="lb-practice-title">方案名称 *</label>
      <input id="lb-practice-title" name="title" required maxlength="80" value="${q(plan.title)}" placeholder="例如：本周问候与介绍"></div>
      <div class="lb-note">单词卡已有例句且能唯一匹配卡片英文时，可用卡片单词作为填空答案；独立短句仍需设置有效挖空范围。需要录音的其他模式会按录音情况启用。</div>
      <div class="lb-pack-picker-filters"><input id="lb-practice-search" type="search" placeholder="搜索英文、中文或我的分类" aria-label="搜索练习内容">
        <select id="lb-practice-category" aria-label="按我的分类筛选">${folderOptions(snapshot, '', '全部分类')}</select></div>
      ${practiceMatrix(eligible, plan.modeItemIds, 'modeItem', '① 选择内容与练习模式', snapshot.items)}
      <div class="lb-preview" id="lb-practice-preview">勾选内容后显示七种模式可用题数。</div>
      <div class="lb-field"><label>② 分配到班级（可多选）</label><div class="lb-check-grid">${snapshot.data.classes.map(group => `<label><input type="checkbox" name="classId" value="${q(group.id)}">${q(group.name)} · ${members(snapshot.data, group.id).length} 人</label>`).join('')}</div></div>
      <div class="lb-field"><label>直接分配给学生（选填）</label><div class="lb-check-grid lb-students">${people.map(student => `<label><input type="checkbox" name="studentId" value="${q(student.id)}">${q(student.name)}</label>`).join('')}</div></div>
      <div class="lb-pair"><div class="lb-field"><label for="lb-practice-start">开始开放</label><input id="lb-practice-start" name="start" type="date" value="${globalThis.LaokSession.dateKey()}"></div>
        <div class="lb-field"><label for="lb-practice-end">结束开放（选填）</label><input id="lb-practice-end" name="end" type="date"></div></div>
      <details class="lb-practice-adjust"><summary>个别学生补充或替换练习（选填）</summary>
        <div class="lb-field"><label>选择要调整的学生</label><div class="lb-check-grid lb-students">${people.map(student => `<label><input type="checkbox" name="adjustmentId" value="${q(student.id)}">${q(student.name)}</label>`).join('')}</div></div>
        <div class="lb-field"><label for="lb-practice-adjustment">调整方式</label><select id="lb-practice-adjustment" name="adjustmentMode">
          <option value="supplement">补充练习</option><option value="replace">替换本次练习</option></select></div>
        ${practiceMatrix(eligible, null, 'extraModeItem', '选择补充 / 替换内容与模式', snapshot.items)}</details>
      <div class="lb-note">保存草稿不会开放给学生；“确认并分配”会保存当前版本及题目快照。旧版本的分配可在列表中撤回。</div></form>`,
    '<button class="button" type="button" data-action="save-practice">保存草稿</button><button class="button primary" type="button" data-action="publish-practice">确认并分配</button>');
}

function selectedPractice(form, name) {
  const rows = Object.fromEntries(practiceModes.map(mode => [mode, []]));
  for (const value of chosen(form, name)) {
    const [mode, id] = value.split('|');
    if (rows[mode]) rows[mode].push(id);
  }
  return rows;
}

function selectedPackPractice(form) {
  const selectedItems = new Set(chosen(form, 'itemId'));
  return Object.fromEntries(practiceModes.map(mode => [mode,
    chosen(form, 'packModeItem').filter(value => value.startsWith(mode + '|'))
      .map(value => value.slice(mode.length + 1)).filter(id => selectedItems.has(id))]));
}

function syncPackModeControls() {
  const form = $('#lb-pack-form');
  if (!form) return;
  for (const row of form.querySelectorAll('[data-pack-item]')) {
    const selected = row.querySelector('input[name="itemId"]')?.checked;
    for (const input of row.querySelectorAll('input[name="packModeItem"]')) {
      input.disabled = !selected || input.dataset.modeEligible !== 'true';
    }
  }
  previewPackModes();
}

function previewPackModes() {
  const form = $('#lb-pack-form');
  const preview = $('#lb-pack-mode-preview');
  if (!form || !preview) return;
  const counts = practiceCounts(selectedPackPractice(form), teacherLibrary().items);
  preview.textContent = '本教学包可用题数 · ' + practiceModes.map(mode => `${shortModes[mode]} ${counts[mode]} 题`).join(' · ')
    + (['en-zh', 'listen'].some(mode => selectedPackPractice(form)[mode].length && !counts[mode])
      ? '。英译中和词汇听力需要至少两条不同内容，满足后学生端会开放。' : '。');
}

function applyPackModes() {
  const form = $('#lb-pack-form');
  const selected = new Set(chosen(form, 'itemId'));
  if (!selected.size) throw new Error('请先勾选需要设置模式的教学内容。');
  const modesToApply = new Set(chosen(form, 'bulkPackMode'));
  for (const row of form.querySelectorAll('[data-pack-item]')) {
    const itemId = row.querySelector('input[name="itemId"]')?.value;
    if (!selected.has(itemId)) continue;
    for (const input of row.querySelectorAll('input[name="packModeItem"]')) {
      input.checked = modesToApply.has(input.value.split('|', 1)[0]) && input.dataset.modeEligible === 'true';
    }
  }
  syncPackModeControls();
}

function previewPractice() {
  const form = $('#lb-practice-form');
  if (!form) return;
  const counts = practiceCounts(selectedPractice(form, 'modeItem'), teacherLibrary().items);
  $('#lb-practice-preview').textContent = '可用题数 · ' + practiceModes.map(mode => `${modes[mode]} ${counts[mode]} 题`).join(' · ')
    + (['en-zh', 'listen'].some(mode => chosen(form, 'modeItem').some(value => value.startsWith(mode + '|')) && !counts[mode])
      ? '。选择题至少选择两条不同内容。' : '。');
}

function filterPracticePicker() {
  const search = normalize($('#lb-practice-search')?.value);
  const categoryId = $('#lb-practice-category')?.value;
  const folders = teacherLibrary().categories;
  content.querySelectorAll('[data-practice-item]').forEach(row => {
    const folder = folders.find(item => item.id === row.dataset.category);
    row.hidden = Boolean((search && !row.dataset.search.includes(search))
      || (categoryId && row.dataset.category !== categoryId && folder?.parentId !== categoryId));
  });
}

function render() {
  clearUrls();
  const snapshot = teacherLibrary();
  const actions = state.tab === 'mine' ? `${button('上传单词卡 CSV / Excel', 'open-import')}${button('＋ 新增单词卡', 'new-item', true)}`
    : state.tab === 'packs' ? button('＋ 新建教学包', 'new-pack', true) : '';
  const body = state.tab === 'mine' ? ownTable(snapshot) : state.tab === 'system' ? systemTable(snapshot)
    : state.tab === 'packs' ? packCards(snapshot) : state.tab === 'practice' ? practiceTable(snapshot) : allocationTable(snapshot);
  const published = snapshot.items.filter(item => item.status === 'published').length;
  const stats = state.tab === 'mine' ? `<div class="lb-stats"><div><small>已发布内容</small><strong>${published}</strong></div>
    <div><small>待核对 / 草稿</small><strong>${snapshot.items.length - published}</strong></div>
    <div><small>已分配教学包</small><strong>${snapshot.allocations.length}</strong></div></div>` : '';
  content.innerHTML = `<div class="lb-heading">${heading('教学词库', '整理自己的教学内容，再决定哪些学生可以学习。')}<div class="lb-actions">${actions}</div></div>
    ${tabBar(snapshot)}${stats}${body}<p class="lb-local-note">${cloudActive()
      ? '分配后的自习包会同步到学生账号。' : '当前为同一浏览器内的演示数据；跨设备教学同步需要后端账号与存储服务。'}</p>
    ${state.drawer ? (state.drawer.type === 'item' ? itemDrawer(snapshot)
      : state.drawer.type === 'pack' ? packDrawer(snapshot)
        : state.drawer.type === 'preview-pack' ? packDrawer(snapshot, true)
          : state.drawer.type === 'practice' ? practiceDrawer(snapshot)
          : state.drawer.type === 'assign' ? assignmentDrawer(snapshot)
            : state.drawer.type === 'category' ? categoryDrawer(snapshot)
              : state.drawer.type === 'categorize' ? categorizeDrawer(snapshot)
                : state.drawer.type === 'collect' ? collectDrawer() : importDrawer()) : ''}`;
  if (state.drawer) {
    $('.lb-close')?.focus();
    if (state.drawer.type === 'item') attachMedia(snapshot.items.find(item => item.id === state.drawer.id) || {}).catch(() => {});
    if (state.drawer.type === 'item') previewCloze();
    if (state.drawer.type === 'practice') previewPractice();
    if (state.drawer.type === 'pack') syncPackModeControls();
  }
}

function closeDrawer() { state.drawer = null; render(); }
function chosen(form, name) { return [...form.querySelectorAll(`input[name="${name}"]:checked`)].map(row => row.value); }

function refreshSearchResults() {
  if (!['system', 'mine'].includes(state.tab)) return;
  const snapshot = teacherLibrary();
  const fresh = document.createElement('div');
  fresh.innerHTML = state.tab === 'system' ? systemTable(snapshot) : ownTable(snapshot);
  content.querySelector('[data-library-results]')?.replaceWith(fresh.querySelector('[data-library-results]'));
}

async function playCardAudio(target) {
  target.disabled = true;
  try {
    const id = target.dataset.audioId;
    let source = id ? '' : target.dataset.audioSrc;
    if (id) {
      source = cardAudioUrls.get(id);
      if (!source) {
        source = await mediaUrl(id);
        if (source) { cardAudioUrls.set(id, source); objectUrls.push(source); }
      }
    }
    source ||= target.dataset.audioSrc || target.dataset.fallbackSrc;
    if (!source) throw new Error('这条内容还没有可播放的音频。');
    const player = new Audio(source);
    await player.play();
  } catch (error) { showMessage(error.message || '音频暂时无法播放。', true); }
  finally { if (target.isConnected) target.disabled = false; }
}

function updatePackPicker() {
  const picker = $('#lb-pack-picker');
  if (!picker) return;
  const query = normalize($('#lb-pack-search')?.value);
  const categoryId = $('#lb-pack-category')?.value;
  const kind = $('#lb-pack-kind')?.value;
  const folders = teacherLibrary().categories;
  let visible = 0;
  picker.querySelectorAll('[data-pack-item]').forEach(row => {
    const folder = folders.find(item => item.id === row.dataset.category);
    row.hidden = Boolean((query && !row.dataset.search.includes(query))
      || (kind && row.dataset.kind !== kind)
      || (categoryId && row.dataset.category !== categoryId && folder?.parentId !== categoryId));
    if (!row.hidden) visible++;
  });
  $('#lb-pack-visible').textContent = `找到 ${visible} 条内容；切换筛选不会清除已勾选的词条。`;
}

function previewCloze() {
  const form = $('#lb-item-form');
  if (!form) return;
  const field = $('#lb-cloze-field');
  field.hidden = form.elements.kind.value !== 'sentence';
  const value = form.elements.clozeText.value.trim();
  const english = form.elements.english.value.trim();
  const range = clozeRange({ kind: 'sentence', english, clozeText: value });
  $('#lb-cloze-preview').textContent = !value ? '未设置填空范围；该短句暂不能分配为填空练习。'
    : range ? `学生预览：${english.slice(0, range[0])}＿＿${english.slice(range[1])}`
      : '请填写英文句子中只出现一次的连续完整词语。';
}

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
  if (action === 'new-practice' || action === 'edit-practice' || action === 'assign-practice') {
    state.drawer = { type: 'practice', id }; return render();
  }
  if (action === 'save-practice' || action === 'publish-practice') {
    const form = $('#lb-practice-form');
    if (!form.reportValidity()) return;
    const plan = await savePracticePlan({ id: state.drawer.id, title: form.elements.title.value,
      modeItemIds: selectedPractice(form, 'modeItem') });
    state.drawer.id = plan.id;
    if (action === 'publish-practice') {
      await allocatePractice({ planId: plan.id, classIds: chosen(form, 'classId'),
        studentIds: chosen(form, 'studentId'), adjustmentIds: chosen(form, 'adjustmentId'),
        adjustmentMode: form.elements.adjustmentMode.value,
        extraModeItemIds: selectedPractice(form, 'extraModeItem'),
        start: form.elements.start.value, end: form.elements.end.value });
    }
    closeDrawer(); showMessage(action === 'publish-practice' ? '练习已分配给学生。' : '练习配置草稿已保存。'); return;
  }
  if (action === 'revoke-practice') {
    if (!confirm('确定撤回这次练习分配？学生端对应题目将不再开放。')) return;
    await revokePractice([id]); render(); showMessage('练习分配已撤回。'); return;
  }
  if (action === 'open-import') { state.drawer = { type: 'import' }; state.importRows = []; return render(); }
  if (['collect-one', 'collect-selected', 'collect-subcategory'].includes(action)) {
    const ids = action === 'collect-one' ? [id] : action === 'collect-selected' ? [...state.systemSelected]
      : words.filter(word => word.subcategoryId === state.systemSubcategory).map(word => word.id);
    if (!ids.length) throw new Error('请先选择要收录的系统内容或细分类。');
    openCollectDrawer(ids); return;
  }
  if (action === 'confirm-collect') {
    const modes = chosen($('#lb-collect-form'), 'collectMode');
    const result = await collectSystemWords(state.drawer.ids, modes);
    state.systemSelected.clear(); render();
    showMessage(`已收录 ${result.imported} 条到“我的内容”，跳过已有 ${result.skipped} 条。`); return;
  }
  if (action === 'manage-categories' || action === 'new-category' || action === 'edit-category') {
    state.drawer = { type: 'category', id: action === 'edit-category' ? id : undefined }; return render();
  }
  if (action === 'save-category') {
    const form = $('#lb-category-form');
    if (!form.reportValidity()) return;
    await saveCategory({ id: state.drawer.id, name: form.elements.name.value,
      parentId: form.elements.parentId.value });
    state.drawer = { type: 'category' }; render(); showMessage('分类已保存。'); return;
  }
  if (action === 'delete-category') {
    if (!confirm('确定删除这个空分类？')) return;
    await deleteCategory(id); state.drawer = { type: 'category' }; render(); showMessage('分类已删除。'); return;
  }
  if (action === 'categorize-selected') {
    if (!state.selected.size) throw new Error('请先勾选需要归类的内容。');
    state.drawer = { type: 'categorize' }; return render();
  }
  if (action === 'apply-category') {
    const count = await categorizeItems([...state.selected], $('#lb-target-category').value);
    state.selected.clear(); closeDrawer(); showMessage(`已为 ${count} 条内容更新分类。`); return;
  }
  if (action === 'generate-sentences') {
    const result = await generateSentenceDrafts([...state.selected]);
    state.selected.clear(); render();
    showMessage(`生成 ${result.generated} 条应用短句草稿，跳过 ${result.skipped} 条无可用例句或重复内容。请审核后发布。`); return;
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
      description: form.elements.description.value, itemIds: chosen(form, 'itemId'),
      modeItemIds: selectedPackPractice(form) }, action === 'publish-pack');
    state.selected.clear(); closeDrawer(); showMessage('教学包已保存。'); return;
  }
  if (action === 'delete-pack') {
    const allocations = teacherLibrary().data.teachingLibrary?.allocations?.filter(row => row.packId === id) || [];
    const active = allocations.some(row => !row.revokedAt);
    const prompt = active
      ? '删除后教学包会从列表移除，不能再次分配；已分配给学生的版本会继续保留，需到“已分配”中撤回才会从学生端移除。确定删除？'
      : allocations.length
        ? '删除后教学包会从列表移除；历史分配快照和学生学习记录会保留。确定删除？'
        : '删除后将无法恢复；包内内容仍保留在“我的内容”。确定删除？';
    if (!confirm(prompt)) { target.disabled = false; return; }
    await deletePack(id); closeDrawer(); showMessage('教学包已删除。'); return;
  }
  if (action === 'apply-pack-modes') { applyPackModes(); target.disabled = false; return; }
  if (action === 'assign-pack') { state.drawer = { type: 'assign', id }; render(); return previewAllocation(); }
  if (action === 'confirm-assign') {
    const form = $('#lb-assign-form');
    await allocatePack({ packId: state.drawer.id, classIds: chosen(form, 'classId'),
      studentIds: chosen(form, 'studentId'), adjustmentIds: chosen(form, 'adjustmentId'),
      extraItemIds: chosen(form, 'extraItemId'), mode: form.elements.mode.value,
      start: form.elements.start.value, end: form.elements.end.value,
      answerRevealModes: Object.fromEntries(practiceModes.map(mode => [mode, chosen(form, 'answerRevealMode').includes(mode)])) });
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
  let composingSearch = false;
  render(); watch(render);
  content.addEventListener('click', async event => {
    const tab = event.target.closest('[data-tab]');
    if (tab) {
      state.tab = tab.dataset.tab; state.page = 1; state.query = ''; state.kind = ''; state.audio = ''; state.category = '';
      state.selected.clear(); state.systemSelected.clear(); render(); return;
    }
    const layout = event.target.closest('[data-library-layout]');
    if (layout) { state.layout = layout.dataset.libraryLayout; state.page = 1; render(); return; }
    const speaker = event.target.closest('[data-card-audio]');
    if (speaker) { await playCardAudio(speaker); return; }
    const page = event.target.closest('[data-page]');
    if (page) { state.page += page.dataset.page === 'next' ? 1 : -1; render(); return; }
    const filterCategory = event.target.closest('[data-filter-category]');
    if (filterCategory) { state.category = state.category === filterCategory.dataset.filterCategory ? '' : filterCategory.dataset.filterCategory;
      state.page = 1; render(); return; }
    const target = event.target.closest('[data-action]');
    if (!target) return;
    target.disabled = true;
    try { await handleAction(target); }
    catch (error) { showMessage(error.message, true); target.disabled = false; }
  });
  content.addEventListener('compositionstart', event => {
    if (event.target.id === 'lb-search') composingSearch = true;
  });
  content.addEventListener('compositionend', event => {
    if (event.target.id !== 'lb-search') return;
    composingSearch = false; state.query = event.target.value; state.page = 1; refreshSearchResults();
  });
  content.addEventListener('input', event => {
    if (event.target.id === 'lb-search') {
      if (composingSearch || event.isComposing) return;
      state.query = event.target.value; state.page = 1; refreshSearchResults();
    }
    if (event.target.id === 'lb-pack-search') updatePackPicker();
    if (event.target.id === 'lb-practice-search') filterPracticePicker();
    if (['lb-item-english', 'lb-item-cloze'].includes(event.target.id)) previewCloze();
  });
  content.addEventListener('change', async event => {
    const target = event.target;
    if (target.matches('[data-answer-visibility][data-answer-mode]')) {
      const allowed = target.checked;
      try {
        const mode = target.dataset.answerMode;
        await setAllocationAnswerReveal(target.dataset.answerVisibility, mode, allowed);
        showMessage(`${allowed ? '已开放' : '已关闭'}学生在“${modes[mode]}”模式查看答案。`);
        render();
      } catch (error) {
        target.checked = !allowed;
        showMessage(error.message, true);
      }
      return;
    }
    if (target.id === 'lb-kind' || target.id === 'lb-audio' || target.id === 'lb-category-filter') {
      state[target.id === 'lb-kind' ? 'kind' : target.id === 'lb-audio' ? 'audio' : 'category'] = target.value;
      state.page = 1; render();
    }
    if (target.id === 'lb-system-category') {
      state.systemCategory = target.value; state.systemSubcategory = ''; state.page = 1; render();
    }
    if (target.id === 'lb-system-subcategory') {
      state.systemSubcategory = target.value; state.page = 1; render();
    }
    if (target.id === 'lb-pack-category' || target.id === 'lb-pack-kind') updatePackPicker();
    if (target.id === 'lb-practice-category') filterPracticePicker();
    if (target.closest('#lb-practice-form') && target.name === 'modeItem') previewPractice();
    if (target.closest('#lb-pack-form') && target.name === 'itemId') syncPackModeControls();
    if (target.closest('#lb-pack-form') && target.name === 'packModeItem') previewPackModes();
    if (target.id === 'lb-item-kind') previewCloze();
    if (target.dataset.selectSystem) {
      target.checked ? state.systemSelected.add(target.dataset.selectSystem) : state.systemSelected.delete(target.dataset.selectSystem);
      $('.lb-bottom span').textContent = `已选 ${state.systemSelected.size} 条系统内容。`;
      $('.lb-filter-note').textContent = `系统资料只读 · 已选 ${state.systemSelected.size} 条`;
    }
    if (target.id === 'lb-select-system-page') {
      content.querySelectorAll('[data-select-system]').forEach(box => {
        box.checked = target.checked;
        target.checked ? state.systemSelected.add(box.dataset.selectSystem) : state.systemSelected.delete(box.dataset.selectSystem);
      });
      $('.lb-bottom span').textContent = `已选 ${state.systemSelected.size} 条系统内容。`;
      $('.lb-filter-note').textContent = `系统资料只读 · 已选 ${state.systemSelected.size} 条`;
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
