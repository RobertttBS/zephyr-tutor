// 和使用者自己的 Google Drive 同步。只用 appDataFolder：這個網站專用的隱藏資料夾，看不到使用者的其他檔案。
// 由瀏覽器直接連 Google，不經過我們的伺服器。
import { emptyDoc, merge, parseDoc, same } from './site-progress.mjs';

export const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const FILE = 'zephyr-tutor-progress.json', API = 'https://www.googleapis.com';

export class DriveError extends Error { constructor(message, code) { super(message); this.code = code; } }

export function createDrive({ token, fetchImpl = (...a) => fetch(...a) }) {
  async function call(path, init = {}) {
    let res;
    try { res = await fetchImpl(API + path, { ...init, headers: { authorization: `Bearer ${token}`, ...init.headers }, signal: AbortSignal.timeout(30000) }); }
    catch { throw new DriveError('連不上 Google Drive。請檢查網路，再試一次。', 'network'); }
    if (res.ok) return res;
    if (res.status === 401) throw new DriveError('Google 授權已經過期。請再按一次同步。', 'auth');
    const why = (await res.json().catch(() => ({}))).error;
    throw new DriveError(`Google Drive 沒有接受（${res.status}${why?.message ? `：${String(why.message).slice(0, 200)}` : ''}）`, 'http');
  }
  const json = { 'content-type': 'application/json' };
  return {
    /** 目前授權的是哪個 Google 帳號。只顯示在畫面上，並用來發現換了帳號 */
    async account() { const { user = {} } = await (await call('/drive/v3/about?fields=user(emailAddress,permissionId)')).json(); return { id: user.permissionId || '', email: user.emailAddress || '' }; },
    /** 兩台裝置同時第一次同步，可能各建一個檔，所以全部都要讀 */
    async list() {
      const q = new URLSearchParams({ spaces: 'appDataFolder', q: `name = '${FILE}'`, orderBy: 'createdTime', fields: 'files(id)', pageSize: '100' });
      return ((await (await call(`/drive/v3/files?${q}`)).json()).files || []).map(f => f.id);
    },
    async read(id) { return (await call(`/drive/v3/files/${encodeURIComponent(id)}?alt=media`)).text(); },
    async write(id, text) { await call(`/upload/drive/v3/files/${encodeURIComponent(id)}?uploadType=media`, { method: 'PATCH', headers: json, body: text }); },
    async create(text) {
      const mark = `zt${crypto.randomUUID()}`, part = body => `--${mark}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${body}\r\n`;
      await call('/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'content-type': `multipart/related; boundary=${mark}` },
        body: `${part(JSON.stringify({ name: FILE, parents: ['appDataFolder'] }))}${part(text)}--${mark}--` });
    },
    async remove(id) { await call(`/drive/v3/files/${encodeURIComponent(id)}`, { method: 'DELETE' }); },
  };
}

/**
 * 讀雲端 → 和本機合併 → 有差才寫回去。
 * Drive 不能「沒人改過才寫」，兩台同時同步時後寫的會蓋掉先寫的；但每台都留著自己的完整紀錄，下一次同步就補回來。
 */
export async function sync({ drive, store }) {
  const ids = await drive.list();
  const remote = [];
  for (const id of ids) {
    const text = await drive.read(id);
    try { remote.push(parseDoc(JSON.parse(text))); } catch (e) {
      if (e.code === 'newer') throw e; // 不拿舊格式蓋掉它
      throw new DriveError('雲端的進度檔讀不懂，所以沒有動它。可以先匯出備份，再按「刪除雲端進度」後重新同步。', 'corrupt');
    }
  }
  const cloud = remote.reduce(merge, emptyDoc());
  const doc = await store.updateAll(local => merge(local, cloud));
  if (!ids.length) await drive.create(JSON.stringify(doc));
  else if (!same(remote[0], doc)) await drive.write(ids[0], JSON.stringify(doc));
  return doc;
}

export async function removeCloud(drive) { for (const id of await drive.list()) await drive.remove(id); }
