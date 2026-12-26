import { $, badge, empty, esc, heading, panel, requireRole, showMessage, table, url } from './shell.js';
import { categories, scopes } from './catalog.js';
import { byId, homeworkModes, matchesScope, modes, norm, types } from './questions.js';
import { composeExam, formatScore } from './paper.js';
import { audienceFor, publishTask, saveDraft, settleExpired, taskStatus, teacherData } from './course-repository.js';
import { audienceSelect, labels, latestSubmissions, scopeOptions, stateTone, taskLink, when } from './course-ui.js';
import { words } from './words.js';
import { showReport } from './course-report.js';
import { members, watch } from './store.js';
import { recordingPath } from './pronunciation.js';

const content = $('#content');
const fresh = () => ({
  title: '', audience: '', scope: '', description: '', selected: [], modes: [], goal: '', due: '',
  strategy: 'manual', randomCount: '', distribution: {}, direction: 'mixed',
  start: '', attempts: '', minutes: '', scores: {}, pass: '', timed: false, autoSubmit: false,
  shuffleQuestions: false, shuffleChoices: false, immediate: false, showAnswers: false,
});
const drafts = { homework: fresh(), exam: fresh() };
let tab = 'homework';
let step = 'compose';
let filter = '';
let search = '';
let page = 0;
let selecting = new Set();
let published;
let busy = false;
let wordAudio;
const task = () => drafts[tab];
const isExam = () => tab === 'exam';
const actions = label => `<button class="button primary" type="submit" form="cw-editor">${label}</button>`;
const button = (label, action, extra = '') => `<button class="button quiet" type="button" data-cw="${action}" ${extra}>${label}</button>`;
const numeric = (field, value, min = 0, stepSize = '1') => `<input type="number" min="${min}" step="${stepSize}"
  data-field="${field}" value="${esc(value)}">`;

function textInput(label, field, value, type = 'text', extra = '') {
  return `<label><span>${label}</span><input data-field="${field}" type="${type}" value="${esc(value)}" ${extra}></label>`;
}

function titleFields(data, draft) {
  return textInput(isExam() ? '试卷名称' : '作业名称', 'title', draft.title, 'text', 'maxlength="80" required')
    + `<div class="cw-field"><label for="cw-audience">发布对象</label>${audienceSelect(data, draft.audience)}</div>`;
}

function description(draft) {
  return `<label><span>${isExam() ? '考试说明' : '作业说明'}</span>
  <textarea data-field="description" maxlength="200" placeholder="选填">${esc(draft.description)}</textarea></label>`;
}

function wordPicker(draft) {
  const randomOnly = isExam() && draft.strategy === 'random';
  const scope = `<div class="cw-field"><label for="cw-scope">词汇范围</label><select id="cw-scope" data-field="scope">${scopeOptions(draft.scope)}</select></div>`;
  const picks = '<section id="cw-picks"></section>';
  const picker = `<div class="cw-picker-grid">
      <div class="cw-categories" aria-label="词库分类"><strong>词库分类</strong>
      ${categories.map(group => `<button type="button" class="button quiet" data-shelf="${group.id}">${esc(group.name)}</button>`).join('')}</div>
      <div class="cw-candidates"><label for="cw-search">候选词汇</label>
        <input type="search" id="cw-search" placeholder="搜索英文或中文释义" value="${esc(search)}">
        <div id="cw-candidates"></div><div class="cw-actions">
        ${button('添加选中词汇', 'add-selected', 'id="cw-add-selected"')}${button('添加当前页', 'add-page')}</div>
      </div></div>`;
  return `<section class="cw-picker">${scope}${randomOnly ? '' : isExam() ? picker + picks
    : `<details class="cw-word-details"><summary>选择词汇</summary>${picker}</details>${picks}`}</section>`;
}

function homeworkEditor(data, draft) {
  return panel('创建任务', `<form id="cw-editor" class="cw-fields cw-homework">
    ${titleFields(data, draft)}${wordPicker(draft)}
    <fieldset class="cw-checks"><legend>练习模式</legend>${homeworkModes.map(id =>
      `<label><input type="checkbox" data-mode="${id}"${draft.modes.includes(id) ? ' checked' : ''}>${modes[id]}</label>`).join('')}</fieldset>
    <div class="cw-pair">
      ${textInput('截止时间', 'due', draft.due, 'datetime-local', 'required')}
      <label><span>学习目标（词）</span>${numeric('goal', draft.goal, 1)}</label>
    </div>${description(draft)}
    <div class="cw-actions">${actions('发布作业')}${button('保存草稿', 'save-draft')}</div></form>`);
}

function examEditor(data, draft) {
  const strategies = [['manual', '手动选词', '指定重点词汇'], ['random', '随机抽题', '按所选范围抽取'], ['mixed', '混合组卷', '手动选词与随机抽题']];
  return panel('组卷设置', `<form id="cw-editor" class="cw-fields">
    <div class="cw-pair">${titleFields(data, draft)}</div>
    <fieldset class="cw-checks cw-strategies"><legend>组卷方式</legend>${strategies.map(([id, label, hint]) =>
      `<label><input type="radio" name="strategy" data-field="strategy" value="${id}"${id === draft.strategy ? ' checked' : ''}>
      <span><strong>${label}</strong><small>${hint}</small></span></label>`).join('')}</fieldset>
    ${wordPicker(draft)}
    ${draft.strategy !== 'manual' ? `<label class="cw-short-field"><span>随机抽题数量</span>${numeric('randomCount', draft.randomCount, 1)}</label>` : ''}
    <fieldset class="cw-fields"><legend>题型数量</legend><div class="cw-three">
      ${Object.entries(types).map(([type, label]) => `<label><span>${label}</span>${numeric('distribution.' + type, draft.distribution[type])}</label>`).join('')}
    </div><label class="cw-short-field"><span>翻译方向</span><select data-field="direction" aria-label="翻译方向">
        ${[['mixed', '英译中与中译英'], ['en-zh', '英译中'], ['zh-en', '中译英']].map(([id, text]) =>
          `<option value="${id}"${id === draft.direction ? ' selected' : ''}>${text}</option>`).join('')}</select></label></fieldset>
    </form>`);
}

function ruleEditor(data, draft) {
  const options = [
    ['timed', '限时答题'], ['autoSubmit', '到时自动交卷'], ['shuffleQuestions', '题目顺序随机'],
    ['shuffleChoices', '选项顺序随机'], ['immediate', '立即公布成绩'], ['showAnswers', '交卷后显示正确答案'],
  ];
  return panel('考试规则设置', `<form id="cw-editor" class="cw-fields cw-rules">
    <fieldset class="cw-fields"><legend>基础信息</legend><div class="cw-pair">${titleFields(data, draft)}</div>${description(draft)}</fieldset>
    <fieldset class="cw-fields"><legend>时间与次数</legend>
      <div class="cw-pair">${textInput('开始时间', 'start', draft.start, 'datetime-local', 'required')}
      ${textInput('截止时间', 'due', draft.due, 'datetime-local', 'required')}</div>
      <div class="cw-pair"><label><span>考试时长（分钟）</span>${numeric('minutes', draft.minutes, 1)}</label>
        <label><span>允许考试次数</span>${numeric('attempts', draft.attempts, 1)}</label></div></fieldset>
    <fieldset class="cw-fields"><legend>分值设置</legend>
      <div class="cw-three">${Object.entries(types).filter(([type]) => Number(draft.distribution[type]) > 0).map(([type, label]) =>
        `<label><span>${label}分值</span>${numeric('scores.' + type, draft.scores[type], .01, '.01')}</label>`).join('')}</div>
      <div class="cw-pair"><label><span>及格线</span>${numeric('pass', draft.pass, 0, '.01')}</label><p id="cw-total-score"></p></div>
    </fieldset>
    <fieldset class="cw-checks"><legend>考试规则</legend>
      ${options.map(([id, label]) => `<label><input type="checkbox" data-field="${id}"${draft[id] ? ' checked' : ''}>${label}</label>`).join('')}
    </fieldset><div class="cw-actions">${button('返回修改组卷', 'compose')}${actions('发布试卷')}</div></form>`);
}

const pageSize = 10;
function candidates() {
  const draft = task();
  const query = norm(search);
  return words.filter(word => matchesScope(word, draft.scope) && (!query || norm(word.word + ' ' + word.meaning).includes(query)));
}

function refreshPicker() {
  if (!$('#cw-candidates')) return;
  const draft = task();
  const list = candidates();
  const pages = Math.max(1, Math.ceil(list.length / pageSize));
  page = Math.max(0, Math.min(pages - 1, page));
  $('#cw-candidates').innerHTML = table(['', '英文', '中文释义', '录音'], list.slice(page * pageSize, (page + 1) * pageSize).map(word => [
    `<label><input type="checkbox" data-pick="${word.id}" aria-label="选择 ${esc(word.word)}"
      ${selecting.has(word.id) || draft.selected.includes(word.id) ? ' checked' : ''}${draft.selected.includes(word.id) ? ' disabled' : ''}></label>`,
    `<strong>${esc(word.word)}</strong>`, esc(word.meaning),
    word.audio ? `<button class="cw-inline-play" data-word-audio="${word.id}" type="button" aria-label="试听 ${esc(word.word)}">♪</button>` : '—',
  ]), '没有匹配的词汇。') + `<div class="cw-page-controls">
    ${button('上一页', 'prev', page === 0 ? 'disabled' : '')}<span>${page + 1} / ${pages} 页 · ${list.length} 词</span>
    ${button('下一页', 'next', page + 1 >= pages ? 'disabled' : '')}</div>`;
  for (const control of content.querySelectorAll('[data-shelf]')) {
    control.setAttribute('aria-pressed', control.dataset.shelf === draft.scope.split('-')[0]);
  }
  refreshPicks();
}

function refreshPicks() {
  if (!$('#cw-picks')) return;
  const ids = task().selected;
  $('#cw-picks').innerHTML = `<strong>已选词汇（${ids.length} 词）</strong>
  <div class="cw-selected">${ids.map(id => {
    const word = byId.get(id);
    return word ? `<button type="button" class="badge" data-remove="${id}" aria-label="移除 ${esc(word.word)}">
      ${esc(word.word)} ×</button>` : '';
  }).join('')}</div>`;
  $('#cw-add-selected').textContent = `添加选中词汇（${selecting.size}）`;
  $('#cw-add-selected').disabled = !selecting.size;
}

function refreshPreview() {
  const target = $('#cw-preview');
  if (!target) return;
  const draft = task();
  const audience = audienceFor(teacherData().data, draft.audience).label;
  const count = draft.selected.length;
  const random = isExam() && draft.strategy !== 'manual' ? Number(draft.randomCount || 0) : 0;
  const manual = isExam() && draft.strategy === 'random' ? 0 : count;
  const ready = draft.due && Number.isFinite(Date.parse(draft.due)) ? `截止 ${when(Date.parse(draft.due))}` : '待设置截止时间';
  const finiteScore = Object.entries(draft.scores).filter(([key]) => Number(draft.distribution[key]) > 0)
    .reduce((sum, [, value]) => sum + Math.round((Number(value) || 0) * 100), 0);
  const totalScore = formatScore(finiteScore);
  target.innerHTML = `<div class="focus-card">${badge(isExam() ? '考试' : '作业')}
    <h3>${esc(draft.title || (isExam() ? '试卷名称' : '作业名称'))}</h3>
    <p>${esc(audience)} · ${isExam() ? `${manual + random} 题` : `${count} 个词`} · ${ready}</p>
    ${draft.description ? `<p>${esc(draft.description)}</p>` : ''}
    ${isExam() && step === 'rules' ? `<p>总分 ${totalScore} · ${draft.timed ? `${esc(draft.minutes || '—')} 分钟` : '不限时长'}
      · ${esc(draft.attempts || '—')} 次</p>` : ''}</div>`;
  if (isExam()) target.innerHTML += `<section class="cw-preview-details"><h3>题型分布</h3>
    ${Object.entries(types).map(([id, text]) => `<div class="cw-preview-row"><span>${text}</span>
      <progress max="${Math.max(manual + random, 1)}" value="${Number(draft.distribution[id]) || 0}" aria-label="${text}题量"></progress>
      <span>${Number(draft.distribution[id]) || 0} 题${step === 'rules' && draft.scores[id] ? ` / ${esc(draft.scores[id])} 分` : ''}</span></div>`).join('')}
    </section><section class="cw-preview-details"><h3>抽题说明</h3>
      <p>手动选词 ${manual} 词 · 随机抽题 ${random} 题</p><p>随机范围 · ${esc(scopes.get(draft.scope)?.name || '全部词库')}</p>
      ${draft.packet && step === 'rules' ? button('预览题目', 'preview-questions') : ''}</section>`;
  else target.innerHTML += `<section class="cw-preview-details">
    <p>学习目标 ${esc(draft.goal || '—')} 词</p><p>${draft.modes.map(mode => modes[mode]).join('、') || '请选择练习模式'}</p>
    ${count ? `<p>${draft.selected.slice(0, 8).map(id => esc(byId.get(id)?.word)).join('、')}${count > 8 ? ' 等' : ''}</p>` : ''}
    </section>`;
  if ($('#cw-total-score')) $('#cw-total-score').textContent = `总分 ${totalScore} 分`;
  if (step === 'rules' && $('#cw-editor [data-field="minutes"]')) $('#cw-editor [data-field="minutes"]').disabled = !draft.timed;
}

function publishedList(snapshot) {
  const tabs = [['', '全部'], ['homework', '作业'], ['exam', '模拟考试']].map(([id, text]) =>
    `<button class="button ${filter === id ? 'primary' : 'quiet'}" type="button" data-filter-course="${id}" aria-pressed="${filter === id}">${text}</button>`).join('');
  const rows = snapshot.tasks.filter(item => !filter || item.kind === filter).map(item => {
    const submitted = latestSubmissions(snapshot.attempts, item.id).size;
    const status = taskStatus(item);
    return [
      badge(labels[item.kind]), esc(item.title), esc(item.audience), `<span title="${esc(item.scope)}">${esc(item.scope)}</span>`,
      when(item.dueAt), `<div class="cw-completion"><progress value="${submitted}" max="${item.recipients.length}" aria-label="提交进度"></progress>
      ${submitted} / ${item.recipients.length}</div>`,
      badge(status, stateTone(status)), `<a href="${taskLink('teacher', item.id)}">${item.kind === 'exam' ? '查看成绩' : '查看详情'}</a>`,
    ];
  });
  if (filter !== 'exam') {
    for (const item of snapshot.data.assignments) {
      const group = snapshot.data.classes.find(row => row.id === item.classId);
      if (!group) continue;
      const students = members(snapshot.data, group.id);
      const completed = students.filter(student => item.completed.includes(student.id)).length;
      rows.push([badge('旧版演示', 'blue'), esc(item.title), esc(group.name), esc(scopes.get(item.scope)?.name),
        esc(item.deadline), `${completed} / ${students.length}`, '—', '旧版记录']);
    }
  }
  return panel('已发布任务', table(['类型', '名称', '发布对象', '内容范围', '截止时间', '完成情况', '状态', '操作'], rows,
    '暂无已发布任务。'), `<div class="cw-actions">${tabs}</div>`);
}

function draftList(snapshot) {
  const strategies = { manual: '手动选词', random: '随机抽题', mixed: '混合组卷' };
  const columns = isExam() ? ['试卷名称', '组卷方式', '发布对象', '题量', '最后修改', '操作']
    : ['名称', '发布对象', '最后修改', '操作'];
  const rows = snapshot.drafts.filter(row => row.kind === tab).map(row => [
    esc(row.form.title || '未命名'),
    ...(isExam() ? [strategies[row.form.strategy]] : []),
    esc(audienceFor(snapshot.data, row.form.audience).label),
    ...(isExam() ? [Object.values(row.form.distribution).reduce((sum, value) => sum + Number(value), 0) + ' 题'] : []),
    when(row.updatedAt),
    `<button type="button" class="button quiet" data-resume-draft="${row.id}">继续编辑</button>`,
  ]);
  return rows.length ? panel(isExam() ? '已保存试卷草稿' : '作业草稿', table(columns, rows)) : '';
}

function render() {
  const snapshot = teacherData();
  const draft = task();
  const switches = `<div class="cw-actions cw-switches">
    <button type="button" class="button ${tab === 'homework' ? 'primary' : 'quiet'}" data-tab="homework">布置作业</button>
    <button type="button" class="button ${isExam() ? 'primary' : 'quiet'}" data-tab="exam">发布试卷</button></div>`;
  const rules = isExam() && step === 'rules';
  const steps = isExam() && step !== 'compose' ? `<div class="cw-rule-steps">
    ${badge('1 组卷')} ${badge('2 规则设置', rules ? 'purple' : 'blue')} ${badge('3 发布完成', published ? 'green' : 'blue')}</div>` : '';
  let left = isExam() ? (rules ? ruleEditor(snapshot.data, draft) : examEditor(snapshot.data, draft)) : homeworkEditor(snapshot.data, draft);
  if (step === 'done') left = panel('试卷已发布', `<p>${esc(published.title)} · ${esc(published.audience)}</p>
    <div class="cw-actions"><a class="button primary" href="${taskLink('teacher', published.id)}">查看成绩</a>
    ${button('继续组卷', 'compose')}</div>`);
  const previewActions = isExam() && step === 'compose' ? `<div class="cw-actions">
    ${button('保存试卷草稿', 'save-draft')}${button('下一步：考试规则', 'rules')}</div>` : '';
  const guidance = isExam()
    ? (rules ? panel('发布后将生成', '<dl class="cw-guide"><dt>考试记录与学生成绩</dt><dd>在「已发布任务」查看参加情况和每次答题。</dd><dt>错词分析</dt><dd>交卷后显示题型得分率、薄弱词汇和未参加名单。</dd></dl>') : '')
    : panel('功能说明', '<dl class="cw-guide"><dt>自定义选词</dt><dd>可按词库范围搜索英文或中文释义。</dd><dt>多练习模式组合</dt><dd>每个所选单词按勾选的模式出题。</dd><dt>查看完成进度</dt><dd>学生提交后可查看每题的答案和得分。</dd></dl>');
  const savedDrafts = draftList(snapshot);
  content.innerHTML = heading(rules ? '发布试卷' : '作业与考试发布', '根据词库选词，布置作业或组卷。')
    + switches + steps + `<div class="cw-compose-grid">${left}<div>
    ${step === 'done' ? '' : panel(isExam() && !rules ? '试卷预览' : '学生端预览', '<div id="cw-preview"></div>' + previewActions) + guidance}
    </div></div><div id="cw-draft-list"${savedDrafts ? '' : ' hidden'}>${savedDrafts}</div><div id="cw-published">${publishedList(snapshot)}</div>`;
  refreshPicker();
  refreshPreview();
}

function refreshRecords() {
  if (!$('#cw-published')) return;
  const snapshot = teacherData();
  $('#cw-published').innerHTML = publishedList(snapshot);
  const list = draftList(snapshot);
  $('#cw-draft-list').hidden = !list;
  $('#cw-draft-list').innerHTML = list;
}

const parameter = new URLSearchParams(location.search).get('task');

if (requireRole('teacher')) {
  if (parameter) showReport(parameter);
  else {
    render();
    const refresh = () => settleExpired().then(refreshRecords).catch(error => showMessage(error.message, true));
    void refresh();
    watch(refreshRecords);
    setInterval(refresh, 15000);
  }
}

content.addEventListener('input', ({target}) => {
  if (parameter) return;
  if (target.id === 'cw-search') {
    search = target.value;
    page = 0;
    refreshPicker();
    return;
  }
  const draft = task();
  const field = target.dataset.field;
  if (target.dataset.pick) {
    const id = target.dataset.pick;
    if (target.checked) selecting.add(id); else selecting.delete(id);
    refreshPicks();
  }
  if (target.dataset.mode) {
    draft.modes = [...content.querySelectorAll('[data-mode]:checked')].map(control => control.dataset.mode);
  }
  if (field) {
    const [group, key] = field.split('.');
    const value = target.type === 'checkbox' ? target.checked : target.value;
    if (key) draft[group][key] = value; else draft[group] = value;
    if (group === 'scope' || group === 'strategy') {
      page = 0;
      selecting.clear();
      if (group === 'strategy') render(); else refreshPicker();
    }
  }
  refreshPreview();
});

function showPreview(questions) {
  const dialog = document.createElement('dialog');
  dialog.className = 'cw-dialog';
  const rows = questions.map((row, index) => [
    index + 1, modes[row.mode], esc(row.word),
    row.options.length ? row.options.map(option => esc(option.label)).join(' / ')
      : row.mode === 'dictation' ? '听录音并填写英文' : '填写英文答案',
  ]);
  dialog.innerHTML = `<h2>试卷题目预览</h2>${table(['题号', '题型', '词汇', '答题内容'], rows)}
    <form method="dialog"><button class="button primary">关闭预览</button></form>`;
  dialog.addEventListener('close', () => dialog.remove(), {once: true});
  document.body.append(dialog);
  dialog.showModal();
}

content.addEventListener('click', async event => {
  if (parameter || busy) return;
  const control = event.target.closest('button');
  if (!control) return;
  const draft = task();
  const { tab: switchTo, cw, shelf, remove, resumeDraft, filterCourse, wordAudio: play } = control.dataset;
  try {
    if (switchTo) {
      tab = switchTo; step = 'compose'; search = ''; page = 0; selecting.clear();
      render();
    }
    if (filterCourse !== undefined) {
      filter = filterCourse;
      refreshRecords();
    }
    if (play) {
      wordAudio?.pause();
      wordAudio = new Audio(url(recordingPath(byId.get(play).audio, 'en-US')));
      await wordAudio.play();
    }
    if (shelf) {
      draft.scope = shelf; page = 0; selecting.clear(); $('#cw-scope').value = shelf; refreshPicker();
    }
    if (remove) {
      draft.selected = draft.selected.filter(id => id !== remove); refreshPicker();
    }
    if (resumeDraft) {
      const record = teacherData().drafts.find(row => row.id === resumeDraft);
      if (!record) throw new Error('找不到此草稿。');
      tab = record.kind; drafts[tab] = structuredClone(record.form);
      search = ''; selecting.clear(); page = 0; step = 'compose'; render();
    }
    if (cw === 'prev' || cw === 'next') {
      page += cw === 'prev' ? -1 : 1; refreshPicker();
    }
    if (cw === 'add-selected' || cw === 'add-page') {
      const add = cw === 'add-page' ? candidates().slice(page * pageSize, (page + 1) * pageSize).map(word => word.id) : [...selecting];
      draft.selected = [...new Set([...draft.selected, ...add])];
      selecting.clear(); refreshPicker();
    }
    if (cw === 'save-draft') {
      busy = true;
      draft.id = await saveDraft(tab, draft);
      showMessage('草稿已保存。');
      refreshRecords();
    }
    if (cw === 'rules') {
      if (!draft.title.trim() || !audienceFor(teacherData().data, draft.audience).students.length) {
        throw new Error('请填写试卷名称并选择有学生的发布对象。');
      }
      draft.packet = composeExam(draft); step = 'rules'; render();
    }
    if (cw === 'compose') { step = 'compose'; published = null; render(); }
    if (cw === 'preview-questions') showPreview(draft.packet.questions);
    refreshPreview();
  } catch (error) {
    showMessage(error.message || '操作未完成。', true);
  } finally {
    busy = false;
  }
});

content.addEventListener('submit', async event => {
  if (event.target.id !== 'cw-editor') return;
  event.preventDefault();
  if (busy || (isExam() && step !== 'rules')) return;
  const button = event.submitter;
  try {
    busy = true;
    if (button) button.disabled = true;
    const item = await publishTask(tab, task());
    showMessage(isExam() ? '试卷已发布。' : '作业已发布。');
    published = item;
    drafts[tab] = fresh();
    selecting.clear(); search = ''; page = 0; filter = '';
    if (isExam()) step = 'done';
    render();
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    if (button) button.disabled = false;
    busy = false;
  }
});
