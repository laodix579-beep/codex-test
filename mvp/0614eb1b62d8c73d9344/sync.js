import './session.js';
import { studySyncUrl } from './sync-config.js';

const session = globalThis.LaokSession;
export const cloudEnabled = Boolean(studySyncUrl);
export const cloudActive = () => Boolean(session.cloud());
let snapshot;
let loadError;
let queue = Promise.resolve();
let renewal;
let ready;
let refreshing = false;
let watching = false;

const enqueue = action => {
  const pending = queue.then(action);
  queue = pending.catch(() => {});
  return pending;
};

async function request(action, { token, data, method, file, signal } = {}) {
  let response;
  try {
    response = await fetch(`${studySyncUrl}/${action}`, {
      method: method || (data || file ? 'POST' : 'GET'),
      cache: 'no-store',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(data ? { 'Content-Type': 'application/json' } : {}),
        ...(file ? { 'Content-Type': file.type } : {}),
      },
      body: file || (data ? JSON.stringify(data) : undefined),
      signal: signal || AbortSignal.timeout?.(20000),
    });
  } catch {
    throw new Error('暂时无法连接同步服务，请检查网络后重试。');
  }
  if (!response.ok) {
    const { message } = await response.json().catch(() => ({}));
    const error = new Error(message || '同步服务暂不可用，请稍后重试。');
    error.status = response.status;
    throw error;
  }
  return response;
}

const json = async (action, options) => (await request(action, options)).json();

export async function cloudLogin(role, account, password, redirect = '') {
  if (redirect) return json('teacher-register', { data: { email: account, password, redirect } });
  const result = await json(`${role}-login`, {
    data: role === 'teacher' ? { email: account, password } : { account, password },
  });
  session.startCloud(role, result);
}

async function authFor(identity, force = false) {
  if (identity.role !== 'teacher' || (!force && identity.expiresAt > Date.now() + 30000)) return identity;
  renewal ||= json('teacher-refresh', { data: { refreshToken: identity.refreshToken } }).then(result => {
    const current = session.cloud();
    if (current?.token !== identity.token) return current;
    session.startCloud('teacher', result);
    return session.cloud();
  }).finally(() => { renewal = null; });
  return renewal;
}

async function authenticated(action, options) {
  const identity = session.cloud();
  if (!cloudEnabled || !identity) throw new Error('请先登录云端账号。');
  try {
    const auth = await authFor(identity);
    if (!auth) throw new Error('请重新登录。');
    try {
      return await request(action, { ...options, token: auth.token });
    } catch (error) {
      if (error.status !== 401 || auth.role !== 'teacher' || session.cloud()?.token !== auth.token) throw error;
      const refreshed = await authFor(auth, true);
      return await request(action, { ...options, token: refreshed?.token });
    }
  } catch (error) {
    if (error.status === 401 && session.cloud()?.role === identity.role) {
      session.clear();
      window.dispatchEvent(new Event('laok-session-ended'));
    }
    throw error;
  }
}

const remoteJson = async (action, options) => (await authenticated(action, options)).json();

export async function signOutCloud(identity) {
  if (!cloudEnabled || !identity) return;
  await request('logout', { method: 'POST', token: identity.token, signal: AbortSignal.timeout?.(2500) }).catch(() => {});
}

export async function changeCloudPassword(current, replacement) {
  const identity = session.cloud();
  const { token } = await remoteJson('student-password', { data: { current, replacement } });
  if (session.cloud()?.token === identity.token) session.startCloud('student', { ...identity, token });
}

async function fetchState() {
  const role = session.cloud()?.role;
  const current = await remoteJson(`${role}-state`);
  const changed = !snapshot || snapshot.revision !== current.revision || snapshot.roomRevision !== current.roomRevision
    || snapshot.date !== current.date;
  if (current.profile && session.cloud()?.role === 'student') session.updateProfile(current.profile);
  snapshot = current;
  loadError = null;
  return changed;
}

export function openCloud() {
  if (!cloudActive()) return Promise.resolve();
  ready ||= enqueue(fetchState).catch(error => { loadError = error; });
  return ready;
}

export function cloudData() {
  if (!snapshot) throw loadError || new Error('正在同步资料，请稍候。');
  return structuredClone(snapshot.data);
}

export const canImportWorkspace = () => session.cloud()?.role === 'teacher' && snapshot?.revision === 0;

export function importWorkspace(data) {
  return enqueue(async () => {
    await fetchState();
    if (!canImportWorkspace()) throw new Error('云端工作台已有内容。请回到工作台继续编辑。');
    snapshot = await remoteJson('teacher-state', { data: { revision: 0, importing: true, data } });
  });
}

export function changeCloud(change) {
  return enqueue(async () => {
    const role = session.cloud()?.role;
    if (!snapshot) await fetchState();
    for (let retry = 0; retry < 3; retry++) {
      const data = cloudData();
      const previous = JSON.stringify(data);
      const result = change(data);
      if (JSON.stringify(data) === previous) return result;
      const { revision, roomRevision, date } = snapshot;
      try {
        const learning = role === 'student' ? {
          appliedStudyPacks: data.appliedStudyPacks, practiceMistakes: data.practiceMistakes, practiceFavorites: data.practiceFavorites,
          practiceHistory: data.practiceHistory, recordedPracticeRuns: data.recordedPracticeRuns,
          studyRooms: data.studyRooms,
          teachingLibrary: { progress: data.teachingLibrary?.progress },
        } : data;
        const saved = await remoteJson(`${role}-state`, { data: { revision, roomRevision, date, data: learning } });
        snapshot = { ...snapshot, data, ...saved };
        return result;
      } catch (error) {
        if (error.status !== 412 || retry === 2) throw error;
        await fetchState();
      }
    }
  });
}

export function watchCloud(render) {
  if (!cloudActive()) return;
  window.addEventListener('laok-cloud-change', render);
  startWatching();
}

function startWatching() {
  if (watching) return;
  watching = true;
  const refresh = async () => {
    if (document.hidden || !cloudActive() || refreshing) return;
    refreshing = true;
    try {
      const changed = await enqueue(fetchState);
      if (changed) window.dispatchEvent(new Event('laok-cloud-change'));
    } catch (error) {
      if (!snapshot) loadError = error;
    } finally { refreshing = false; }
  };
  window.setInterval(refresh, 12000);
  window.addEventListener('focus', refresh);
  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  document.addEventListener('visibilitychange', refresh);
}

export const uploadCloudMedia = (id, file) => authenticated('media?' + new URLSearchParams({ id }), { file });
export const deleteCloudMedia = id => authenticated('media?' + new URLSearchParams({ id }), { method: 'DELETE' });
export async function cloudMediaUrl(id) {
  try {
    const response = await authenticated('media?' + new URLSearchParams({ id }));
    return URL.createObjectURL(await response.blob());
  } catch (error) {
    if (error.status === 404) return '';
    throw error;
  }
}
