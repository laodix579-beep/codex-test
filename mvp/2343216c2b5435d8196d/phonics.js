import { phonicsWords, phonicsVersion } from './phonics-data.js';

export const phonicsLabels = { regular: '字母组合', multisyllable: '多音节词',
  tricky: '特别读法', phrase: '短语拼读', 'letter-name': '字母名称' };

export function phonicsFor(item) {
  const word = String(item?.english || item?.word || '').trim().toLowerCase();
  const spec = phonicsWords[word];
  const spelling = spec?.groups.map((group, index) => (spec.separators?.[index] || '') + group).join('');
  return spelling?.toLowerCase() === word ? spec : null;
}

export function phonicsQuestion(item) {
  const spec = phonicsFor(item);
  if (!spec) throw new Error('这个词尚未完成自然拼读校对。');
  const groups = [...spec.groups];
  const fillers = ['sh', 'ch', 'th', 'ee', 'oo', 'a', 'i', 's', 't'];
  const candidates = [...groups];
  for (const group of fillers) {
    if (!candidates.some(value => value.toLowerCase() === group)) candidates.push(group);
    if (candidates.length >= Math.max(5, groups.length + 2)) break;
  }
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  return { ...structuredClone(spec), groups, candidates, revision: phonicsVersion };
}

export function selectedGroups(value) {
  return String(value || '').split('|').filter(Boolean);
}

export function correctGroups(question, value) {
  return selectedGroups(value).map(part => part.toLowerCase()).join('|')
    === question.phonics.groups.map(part => part.toLowerCase()).join('|');
}

export function phonicsClick(button, root) {
  if (!button.hasAttribute('data-phonics-group') && !button.hasAttribute('data-phonics-undo')) return false;
  const field = root.querySelector('input[data-phonics-answer]');
  if (!field || button.disabled) return true;
  const groups = selectedGroups(field.value);
  if (button.hasAttribute('data-phonics-undo')) groups.pop();
  else if (groups.length < Number(field.dataset.slots)) groups.push(button.dataset.phonicsGroup);
  field.value = groups.join('|');
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
  const slots = [...root.querySelectorAll('.cw-phonics-slot')];
  slots.forEach((slot, index) => {
    slot.textContent = groups[index] || '';
    slot.classList.toggle('is-current', index === groups.length);
    slot.classList.toggle('has-value', Boolean(groups[index]));
    slot.classList.toggle('is-silent', Boolean(slot.dataset.silent && groups[index]?.toLowerCase() === slot.dataset.silent.toLowerCase()));
  });
  const remaining = [...groups];
  root.querySelectorAll('[data-phonics-group]').forEach(card => {
    const index = remaining.indexOf(card.dataset.phonicsGroup);
    card.disabled = index >= 0 || groups.length >= slots.length;
    if (index >= 0) remaining.splice(index, 1);
    card.classList.toggle('is-used', index >= 0);
  });
  root.querySelector('[data-phonics-undo]').disabled = groups.length === 0;
  root.querySelector('.cw-phonics-status').textContent = `已选择 ${groups.length} / ${slots.length} 组`;
  return true;
}
