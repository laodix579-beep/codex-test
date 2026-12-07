import { norm } from './questions.js';
import { sound } from './practice-sound.js';

const shortcuts = { ArrowLeft: 'previous', ArrowRight: 'next', ArrowDown: 'reveal', ' ': 'check' };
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
    const action = shortcuts[event.key];
    if (!action || event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey
      || document.querySelector('dialog[open]')) return;
    const target = event.target;
    if (target !== document.body && (!root.contains(target) || target.closest('audio, select, textarea, [contenteditable]'))) return;
    const button = root.querySelector(`button[data-study-key="${action}"]`);
    if (!button) return;
    event.preventDefault();
    if (!event.repeat && !button.disabled) button.click();
  });
}

export function enteredAnswer(target, root) {
  const group = target.closest('.cw-word-inputs');
  if (!group) return target.value;
  const fields = Array.from(group.querySelectorAll('input'));
  const parts = target.value.trim().split(/\s+/);
  if (parts.length > 1 && fields.length > 1) {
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

export function markWrongAnswer(root, expected) {
  const words = norm(expected).split(' ');
  root.querySelectorAll('.cw-word-inputs input').forEach((field, index) => {
    if (norm(field.value) !== words[index]) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  });
  root.querySelector('.cw-choices input:checked')?.closest('label').classList.add('cw-wrong-choice');
}
