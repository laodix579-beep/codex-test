import { matchesEnglish } from './questions.js';
import { sound } from './practice-sound.js';

const shortcuts = { ArrowLeft: 'previous', ArrowRight: 'next', ArrowDown: 'reveal' };
const student = globalThis.LaokSession.student();
const studyKey = 'frog-local-english-v1' + (student?.managed ? ':student:' + student.id : '');
let preferences;

window.addEventListener('storage', ({ key }) => {
  if (key === studyKey || key === null) preferences = undefined;
});

export function practiceEffect(kind, root) {
  try {
    const settings = preferences ??= JSON.parse(localStorage.getItem(studyKey))?.settings ?? {};
    const typing = kind === 'key' || kind === 'backspace';
    if ((typing ? settings.keySounds : settings.effects) === false) return;
    const audio = root.querySelector('audio');
    const speaking = audio && !audio.paused && !audio.ended;
    sound(kind, (settings.volume ?? .25) * (speaking ? .15 : 1));
  } catch {
    // Audio effects are optional while answering.
  }
}

export function bindStudyShortcuts(root) {
  document.addEventListener('keydown', event => {
    const confirm = event.key === ' ' || event.key === 'Enter';
    const action = confirm ? 'check' : shortcuts[event.key];
    if (!action || event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey
      || document.querySelector('dialog[open]')) return;
    const target = event.target;
    if (target !== document.body && (!root.contains(target) || target.closest('audio, select, textarea, [contenteditable]'))) return;
    const button = root.querySelector(`button[data-study-key="${action}"]`);
    if (!button) return;
    if (event.repeat) {
      event.preventDefault();
      return;
    }
    if (confirm) {
      const field = target.matches?.('input.cw-answer[name="answer"]') ? target : null;
      const group = field?.closest('.cw-word-inputs') || (target === document.body ? root.querySelector('.cw-word-inputs') : null);
      // Native Enter/Space on a button should keep its ordinary button action.
      if (!field && target !== document.body && !target.matches?.('input[type="radio"]')) return;
      if (group && advanceWordInput(group, field, button)) {
        event.preventDefault();
        return;
      }
    }
    event.preventDefault();
    if (!button.disabled) button.click();
  });
}

function advanceWordInput(group, field, button) {
  const fields = Array.from(group.querySelectorAll('input[name="answer"]'));
  if (!fields.length) return false;
  // An opt-in slot for a later contraction lesson accepts "I am" in one
  // field: the first Space opens the full form, a second Space can advance.
  if (field?.dataset.fullForm && field.value.trim()
    && field.value.trim().split(/\s+/).length === 1 && field.dataset.spacePending !== '1') {
    field.dataset.spacePending = '1';
    field.value = field.value.trimEnd() + ' ';
    field.setSelectionRange(field.value.length, field.value.length);
    return true;
  }
  if (field) delete field.dataset.spacePending;
  const incomplete = fields.find(next => !next.value.trim());
  if (!incomplete) {
    if (!button.disabled) button.click();
    return true;
  }
  const current = fields.indexOf(field);
  const next = fields.slice(current + 1).find(candidate => !candidate.value.trim()) || incomplete;
  next.focus();
  return true;
}

export function enteredAnswer(target, root) {
  const group = target.closest('.cw-word-inputs');
  if (!group) return target.value;
  delete target.dataset.spacePending;
  const fields = Array.from(group.querySelectorAll('input'));
  const parts = target.value.trim().split(/\s+/);
  if (parts.length > 1 && fields.length > 1 && !target.dataset.fullForm) {
    // A pasted phrase fills successive word fields and retains excess text for grading.
    const start = fields.indexOf(target);
    for (let offset = 0; offset < fields.length - start && offset < parts.length; offset += 1) {
      const index = start + offset;
      fields[index].value = index === fields.length - 1 ? parts.slice(offset).join(' ') : parts[offset];
      clearWrongAnswer(fields[index]);
    }
  }
  return fields.map(field => field.value.trim()).join(' ');
}

export function clearWrongAnswer(field) {
  field.removeAttribute('aria-invalid');
  const choices = field.closest('.cw-choices');
  choices?.querySelector('.cw-wrong-choice')?.classList.remove('cw-wrong-choice');
}

export function markWrongAnswer(root) {
  root.querySelectorAll('.cw-word-inputs input').forEach(field => {
    if (!matchesEnglish(field.dataset.expectedWord || '', field.value)) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  });
  root.querySelector('.cw-choices input:checked')?.closest('label').classList.add('cw-wrong-choice');
}
