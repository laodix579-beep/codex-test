import { confirmAnswer } from './study-interactions.js';

const rows = [
  Array.from('qwertyuiop'),
  Array.from('asdfghjkl'),
  ['Shift', ...'zxcvbnm', 'Backspace'],
  ["'", '-', ' ', 'Enter'],
];
const specialKeys = {
  Shift: ['⇧', '大写'], Backspace: ['⌫', '退格'], ' ': ['空格', '空格'], Enter: ['确认', '确认'],
};

function keyMarkup(key) {
  const special = specialKeys[key];
  const label = special ? ` aria-label="${special[1]}"` : '';
  return `<button type="button" data-answer-key="${key}"${label}${key === 'Shift' ? ' aria-pressed="false"' : ''}>
    ${special ? special[0] : key.toUpperCase()}</button>`;
}

function editField(field, key) {
  const backspace = key === 'Backspace';
  const inputType = backspace ? 'deleteContentBackward' : 'insertText';
  const data = backspace ? null : key;
  const start = field.selectionStart ?? field.value.length;
  const end = field.selectionEnd ?? start;
  if (!field.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType, data }))) return;
  if (backspace && end === 0) return;
  const from = backspace && start === end ? Math.max(0, start - 1) : start;
  if (!backspace && field.maxLength >= 0 && field.value.length - (end - start) + key.length > field.maxLength) return;
  field.setRangeText(data || '', from, end, 'end');
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType, data }));
}

export function bindPracticeKeyboard(root) {
  const touch = matchMedia('(hover: none) and (pointer: coarse)');
  const workspace = root.closest('.room-workspace');
  const viewport = window.visualViewport;
  const keyboard = document.createElement('div');
  keyboard.className = 'cw-practice-keyboard';
  keyboard.setAttribute('role', 'group');
  keyboard.setAttribute('aria-label', '练习键盘');
  keyboard.hidden = true;
  keyboard.innerHTML = rows.map(row => `<div class="cw-keyboard-row">${row.map(keyMarkup).join('')}</div>`).join('');
  root.closest('.work-area').append(keyboard);
  const shift = keyboard.querySelector('[data-answer-key="Shift"]');
  const fields = () => Array.from(root.querySelectorAll('#cw-practice-form input.cw-answer[type="text"]'));
  const setShift = active => shift.setAttribute('aria-pressed', String(active));

  function fitScreen() {
    if (!touch.matches) return;
    workspace.style.setProperty('--cw-phone-height', `${Math.floor(viewport?.height || window.innerHeight)}px`);
    workspace.style.setProperty('--cw-phone-top', `${Math.max(0, viewport?.offsetTop || 0)}px`);
  }

  function updateKeyboard() {
    const inputs = fields();
    const visible = touch.matches && inputs.length > 0;
    for (const input of inputs) {
      if (visible) input.inputMode = 'none';
      else input.removeAttribute('inputmode');
    }
    keyboard.hidden = !visible;
    document.body.classList.toggle('cw-touch-typing', visible);
    setShift(false);
  }

  keyboard.addEventListener('pointerdown', event => {
    if (event.target.closest('button')) event.preventDefault();
  });
  keyboard.addEventListener('click', event => {
    const button = event.target.closest('button[data-answer-key]');
    if (!button || keyboard.hidden) return;
    const inputs = fields();
    const group = root.querySelector('.cw-word-inputs');
    const focused = document.activeElement;
    const field = inputs.includes(focused) ? focused
      : inputs[Number(group?.dataset.focusedWord)] || inputs.find(input => !input.value) || inputs.at(-1);
    if (!field) return;
    field.focus({ preventScroll: true });
    const key = button.dataset.answerKey;
    const shifted = shift.getAttribute('aria-pressed') === 'true';
    if (key === 'Shift') setShift(!shifted);
    else if (key === ' ' || key === 'Enter') confirmAnswer(root, field);
    else {
      const uppercase = shifted && /^[a-z]$/.test(key);
      editField(field, uppercase ? key.toUpperCase() : key);
      if (uppercase) setShift(false);
    }
  });
  function updateLayout() {
    workspace.classList.toggle('cw-phone-workspace', touch.matches);
    document.documentElement.classList.toggle('cw-phone-practice', touch.matches);
    fitScreen();
    updateKeyboard();
  }
  touch.addEventListener('change', updateLayout);
  viewport?.addEventListener('resize', fitScreen);
  viewport?.addEventListener('scroll', fitScreen);
  window.addEventListener('resize', fitScreen);
  window.addEventListener('pageshow', fitScreen);
  updateLayout();
  return updateKeyboard;
}
