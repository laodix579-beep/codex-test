import './voice-preference.js';
import { accentRecordings } from './accent-recordings.js';

export function recordingPath(source, locale = globalThis.LaokVoice.selected()) {
  if (!source || source.startsWith('media:')) return source;
  let key = source;
  try {
    const resolved = new URL(source, location.href);
    if (resolved.origin === location.origin) key = resolved.pathname.match(/\/(audio\/.*)$/)?.[1] || source;
  } catch { /* Non-URL uploaded sources retain their original value. */ }
  const recorded = accentRecordings[key] || accentRecordings[source];
  return recorded?.[locale === 'en-GB' ? 1 : 0] || source;
}

export function recordingLabel(source) {
  return source.startsWith('media:') ? '教师上传录音' : globalThis.LaokVoice.label();
}
