(() => {
  if (globalThis.LaokVoice) return;
  const labels = Object.freeze({ 'en-US': '美式英语', 'en-GB': '英式英语' });
  const key = () => 'laok-pronunciation-v1:' + (globalThis.LaokSession?.student()?.id || 'personal');

  function selected() {
    try {
      return localStorage.getItem(key()) === 'en-GB' ? 'en-GB' : 'en-US';
    } catch {
      return 'en-US';
    }
  }

  function select(locale) {
    if (!Object.hasOwn(labels, locale)) throw new Error('请选择一种英语发音。');
    localStorage.setItem(key(), locale);
    window.dispatchEvent(new Event('laok-pronunciation-changed'));
  }

  const label = () => labels[selected()];

  function updateLabels(root = document) {
    for (const element of root.querySelectorAll('[data-voice-label]')) element.textContent = label();
  }

  globalThis.LaokVoice = { labels, selected, select, label, updateLabels };
})();
