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
    const action = confirm ? (root.querySelector('.cw-solved, [data-practice-solved="true"]') ? 'next' : 'check') : shortcuts[event.key];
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
      const retryFromButton = action === 'check' && target === button
        && root.querySelector('.cw-word-inputs input[aria-invalid="true"]');
      // Native Enter/Space on a button should keep its ordinary button action.
      if (!field && target !== document.body && !target.matches?.('input[type="radio"]')
        && !retryFromButton && !(action === 'next' && target.matches?.('button[data-study-key="check"]:disabled'))) return;
      if (action === 'check' && (field || target === document.body || retryFromButton)) {
        event.preventDefault();
        confirmAnswer(root, field, button);
        return;
      }
    }
    event.preventDefault();
    if (!button.disabled) button.click();
  });
}

export function confirmAnswer(root, field, button = root.querySelector('button[data-study-key="check"]')) {
  if (!button) return;
  const group = field?.closest('.cw-word-inputs') || root.querySelector('.cw-word-inputs');
  if (group && advanceWordInput(group, field, button)) return;
  if (!button.disabled) button.click();
}

// Keep the word and caret while the learner looks at a picture, blank area,
// or the replay icon. Native controls and Tab navigation retain their focus.
export function bindAnswerFocus(root, { deleteAcrossWords = false } = {}) {
  let caret = null;
  let lastTabAt = -Infinity;
  const fields = () => Array.from(root.querySelectorAll('.cw-word-inputs input.cw-answer[name="answer"]'));
  const remember = () => {
    const field = document.activeElement;
    if (!fields().includes(field)) return;
    caret = { field, start: field.selectionStart, end: field.selectionEnd, direction: field.selectionDirection };
  };
  const restore = () => {
    const available = fields();
    if (!available.length) return;
    const field = available.includes(caret?.field) ? caret.field
      : available.find(input => !input.value.trim()) || available.at(-1);
    field.focus({ preventScroll: true });
    if (field === caret?.field) field.setSelectionRange(caret.start, caret.end, caret.direction);
    remember();
  };
  if (deleteAcrossWords) {
    const deletePreviousCharacter = event => {
      if (event.defaultPrevented || event.isComposing || !event.cancelable) return;
      const available = fields();
      const current = available.indexOf(event.target);
      if (current < 1 || event.target.value) return;
      const previous = available.slice(0, current).findLast(input => input.value && !input.readOnly && !input.disabled);
      if (!previous) return;
      event.preventDefault();
      previous.value = previous.value.replace(/.$/u, '');
      previous.focus();
      previous.setSelectionRange(previous.value.length, previous.value.length);
      previous.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
    };
    root.addEventListener('keydown', event => {
      if ((event.key === 'Backspace' || event.key === 'Delete') && !event.ctrlKey && !event.altKey
        && !event.metaKey && !event.shiftKey) deletePreviousCharacter(event);
    });
    root.addEventListener('beforeinput', event => {
      if (event.inputType === 'deleteContentBackward' || event.inputType === 'deleteContentForward') {
        deletePreviousCharacter(event);
      }
    });
  }
  document.addEventListener('keydown', event => {
    lastTabAt = event.key === 'Tab' ? performance.now() : -Infinity;
  }, true);
  document.addEventListener('pointerdown', event => {
    if (!(event.target instanceof HTMLAudioElement)) lastTabAt = -Infinity;
    remember();
  }, true);
  document.addEventListener('pointerup', event => {
    // Native media controls may consume click events inside their shadow UI.
    if (event.target instanceof HTMLAudioElement && fields().length) setTimeout(restore, 0);
  }, true);
  for (const name of ['focusin', 'selectionchange', 'input', 'keyup', 'select']) {
    document.addEventListener(name, remember);
  }
  document.addEventListener('focusin', event => {
    // Chromium's native audio controls send focusin but swallow pointer/click events.
    if (event.target instanceof HTMLAudioElement && fields().length && performance.now() - lastTabAt > 150) {
      setTimeout(() => {
        if (document.activeElement === event.target) restore();
      }, 0);
    }
  }, true);
  document.addEventListener('click', event => {
    if (event.detail === 0 || event.button !== 0 || !fields().length || document.querySelector('dialog[open]')) return;
    const control = event.target.closest('button, a, input, textarea, select, label, summary, audio, [contenteditable], [role="button"], [tabindex]:not([tabindex="-1"])');
    if (control instanceof HTMLAudioElement) {
      // Let the browser finish the native playback/seek action before returning to typing.
      setTimeout(restore, 0);
      return;
    }
    if (control && !control.matches('button[data-replay]')) return;
    restore();
  });
  return () => {
    caret = null;
    if (fields().length && !matchMedia('(pointer: coarse)').matches) restore();
  };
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
  const wrong = fields.filter(next => next.getAttribute('aria-invalid') === 'true');
  if (wrong.length) {
    const current = fields.indexOf(field);
    const next = field ? fields[(current + 1) % fields.length] : wrong[0];
    next.focus();
    if (next.getAttribute('aria-invalid') === 'true') next.select();
    return true;
  }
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
