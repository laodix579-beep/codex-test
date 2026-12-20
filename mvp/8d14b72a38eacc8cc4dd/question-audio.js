const playing = new WeakMap();
const scheduled = new WeakMap();

export function stopRecording(audio) {
  if (!audio) return;
  clearTimeout(scheduled.get(audio));
  scheduled.delete(audio);
  playing.delete(audio);
  audio.onended = null;
  audio.pause();
}

export function playCorrectRecording(audio) {
  if (!audio) return;
  stopRecording(audio);
  const timer = setTimeout(() => {
    if (scheduled.get(audio) !== timer || !audio.isConnected || !audio.closest('.cw-solved')) return;
    scheduled.delete(audio);
    playRecording(audio, 1);
  }, 430); // Let the short success effect finish before the pronunciation.
  scheduled.set(audio, timer);
}

export function playRecording(audio, count = 1, { onBlocked } = {}) {
  if (!audio) return;
  stopRecording(audio);
  const token = {};
  playing.set(audio, token);
  const hint = audio.closest('.cw-audio')?.querySelector('.cw-media-error');
  let remaining = count;
  function play() {
    if (playing.get(audio) !== token || !audio.isConnected) return;
    if (audio.error) audio.load();
    audio.currentTime = 0;
    remaining -= 1;
    audio.play().then(() => {
      if (hint && playing.get(audio) === token) hint.hidden = true;
    }).catch(error => {
      if (playing.get(audio) !== token) return;
      const blocked = error.name === 'NotAllowedError';
      if (hint) {
        hint.textContent = blocked ? '点击小喇叭播放录音。' : '录音暂未加载，请点小喇叭重试。';
        hint.hidden = false;
      }
      stopRecording(audio);
      if (blocked) onBlocked?.();
    });
  }
  audio.onended = () => {
    if (remaining > 0) play();
    else stopRecording(audio);
  };
  play();
}

export function replaceAudio(root, previous) {
  const audio = root.querySelector('.cw-audio audio');
  if (!audio || !previous) return audio;
  // Reuse the same media element after the user starts the exercise.
  previous.controls = audio.controls;
  previous.hidden = audio.hidden;
  previous.preload = audio.preload;
  previous.setAttribute('aria-label', audio.getAttribute('aria-label'));
  delete previous.dataset.mediaId;
  if (audio.dataset.mediaId) {
    previous.removeAttribute('src');
    previous.load();
    previous.dataset.mediaId = audio.dataset.mediaId;
  } else if (previous.src !== audio.src) previous.src = audio.src;
  else previous.currentTime = 0;
  audio.replaceWith(previous);
  return previous;
}
