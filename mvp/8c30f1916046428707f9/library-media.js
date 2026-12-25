import { cloudActive, cloudMediaUrl, deleteCloudMedia, uploadCloudMedia } from './sync.js';

const database = 'laok-teaching-media:v1';
const store = 'files';

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('无法打开教学音频存储。'));
  });
}

export async function putMedia(file, kind) {
  const type = file?.type || '';
  const extension = file?.name?.split('.').pop()?.toLowerCase();
  const audio = kind === 'audio';
  const allowed = audio ? ['audio/mpeg', 'audio/mp4', 'audio/x-m4a']
    : ['image/jpeg', 'image/png', 'image/webp'];
  const extensions = audio ? ['mp3', 'm4a'] : ['jpg', 'jpeg', 'png', 'webp'];
  if (!file || !allowed.includes(type) || !extensions.includes(extension)) {
    throw new Error(audio ? '音频请上传 MP3 或 M4A 文件。' : '图片请上传 JPG、PNG 或 WebP 文件。');
  }
  if (file.size > (audio ? 8 : 5) * 1024 * 1024) {
    throw new Error(audio ? '单个音频不能超过 8 MB。' : '单张图片不能超过 5 MB。');
  }
  const id = crypto.randomUUID();
  if (cloudActive()) {
    await uploadCloudMedia(id, file);
    return id;
  }
  const db = await open();
  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(store, 'readwrite');
      transaction.objectStore(store).put(file, id);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(new Error('媒体文件保存失败，请检查浏览器存储空间。'));
    });
  } finally { db.close(); }
  return id;
}

export async function mediaUrl(id) {
  if (!id) return '';
  if (cloudActive()) return cloudMediaUrl(id);
  const file = await localMedia(id);
  return file ? URL.createObjectURL(file) : '';
}

async function localMedia(id) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(store, 'readonly');
      const request = transaction.objectStore(store).get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error('无法读取已上传的文件。'));
    });
  } finally { db.close(); }
}

export async function importLocalMedia(ids) {
  for (const id of ids) {
    const file = await localMedia(id);
    if (!file) throw new Error('本机缺少教学资料引用的录音或图片，请在原上传设备导入。');
    await uploadCloudMedia(id, file);
  }
}

export async function removeMedia(ids) {
  if (!ids.length) return;
  if (cloudActive()) {
    await Promise.all(ids.map(deleteCloudMedia));
    return;
  }
  const db = await open();
  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(store, 'readwrite');
      ids.forEach(id => transaction.objectStore(store).delete(id));
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(new Error('无法清理未使用的媒体文件。'));
    });
  } finally { db.close(); }
}
