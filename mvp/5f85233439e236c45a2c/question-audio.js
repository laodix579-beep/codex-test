const playing = new WeakMap();
const scheduled = new WeakMap();
const started = new WeakSet();

// A 10 ms silent PCM clip lets the tap start this player while an uploaded
// recording is retrieved from storage. The same player then plays the file.
const silence = 'data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';

export async function prepareUploadedRecording(audio) {
  if (started.has(audio) || navigator.userActivation?.isActive === false) return false;
  audio.src = silence;
  try {
    await audio.play();
    started.add(audio);
  } catch {
    // The recording can still be played with its replay button.
  }
  return true;
}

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

export function playRecording(audio, count = 1, { onBlocked, onError, onFinish } = {}) {
  if (!audio) return;
  stopRecording(audio);
  const token = {};
  playing.set(audio, token);
  const hint = audio.closest('.cw-audio')?.querySelector('.cw-media-error');
  let remaining = count;
  let retries = 0;
  function play() {
    if (playing.get(audio) !== token || !audio.isConnected) return;
    if (audio.error) audio.load();
    audio.currentTime = 0;
    audio.play().then(() => {
      if (playing.get(audio) !== token) return;
      remaining -= 1;
      started.add(audio);
      if (hint && playing.get(audio) === token) hint.hidden = true;
    }).catch(error => {
      if (playing.get(audio) !== token) return;
      const blocked = error.name === 'NotAllowedError';
      if (!blocked && error.name !== 'AbortError' && retries === 0) {
        const retry = new URL(audio.src, location.href);
        if (retry.origin === location.origin && /\/audio\/[0-9a-f]{64}\.mp3$/.test(retry.pathname)) {
          retries += 1;
          retry.searchParams.set('audioRetry', Date.now());
          audio.src = retry.href;
          audio.load();
          play();
          return;
        }
      }
      if (hint) {
        hint.textContent = blocked ? '点击小喇叭播放录音。' : '录音暂未加载，请点小喇叭重试。';
        hint.hidden = false;
      }
      stopRecording(audio);
      if (blocked) onBlocked?.();
      onError?.();
    });
  }
  audio.onended = () => {
    if (remaining > 0) play();
    else {
      stopRecording(audio);
      onFinish?.();
    }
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
  delete previous.dataset.fallbackSrc;
  if (audio.dataset.fallbackSrc) previous.dataset.fallbackSrc = audio.dataset.fallbackSrc;
  if (audio.dataset.mediaId) {
    previous.removeAttribute('src');
    previous.load();
    previous.dataset.mediaId = audio.dataset.mediaId;
  } else if (previous.src !== audio.src) previous.src = audio.src;
  else previous.currentTime = 0;
  audio.replaceWith(previous);
  return previous;
}
