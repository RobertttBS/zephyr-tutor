// 存在使用者自己瀏覽器裡的進度。語音課和筆記放 IndexedDB；選擇題由 quiz.js 放在 localStorage，這裡只負責轉換。
import { emptyDoc, parseDoc, merge } from './site-progress.mjs';
import { wipeStats } from './stats.mjs';
import { CACHE } from './stats-cache.mjs';

const DB = 'zephyr-tutor', KV = 'kv', ACTIVE = 'active:';
const ask = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

/** 讀寫都在同一個 transaction 裡，兩個分頁同時存也不會互相蓋掉 */
async function openIdb(idb) {
  const req = idb.open(DB, 1);
  req.onupgradeneeded = () => req.result.createObjectStore(KV);
  const db = await ask(req);
  db.onversionchange = () => db.close();
  return {
    persistent: true,
    async get(key) { return ask(db.transaction(KV).objectStore(KV).get(key)); },
    async keys() { return ask(db.transaction(KV).objectStore(KV).getAllKeys()); },
    /** change(舊值) 回傳新值；extra 是同一次要一起寫的其他項目，值是 null 就刪掉 */
    async update(key, change, extra = {}) {
      const tx = db.transaction(KV, 'readwrite'), kv = tx.objectStore(KV);
      const done = new Promise((ok, no) => { tx.oncomplete = ok; tx.onabort = tx.onerror = () => no(tx.error || new Error('瀏覽器沒有存成功')); });
      done.catch(() => {}); // 下面丟出錯誤時，這個 promise 沒有人等
      let next;
      try {
        next = change(await ask(kv.get(key)));
        kv.put(next, key);
        for (const [k, v] of Object.entries(extra)) if (v == null) kv.delete(k); else kv.put(v, k);
      } catch (e) { try { tx.abort(); } catch { /* 已經結束了 */ } throw e; }
      await done;
      return next;
    },
    async clear() { const tx = db.transaction(KV, 'readwrite'); await ask(tx.objectStore(KV).clear()); },
  };
}

/** 瀏覽器不准用 IndexedDB 時（例如某些無痕模式）先放記憶體，關掉頁面就沒了。測試也用這個 */
export function memoryBackend() {
  const m = new Map(), copy = v => (v === undefined ? undefined : structuredClone(v));
  return {
    persistent: false,
    async get(k) { return copy(m.get(k)); },
    async keys() { return [...m.keys()]; },
    async update(k, change, extra = {}) {
      const next = change(copy(m.get(k)));
      m.set(k, copy(next));
      for (const [a, v] of Object.entries(extra)) if (v == null) m.delete(a); else m.set(a, copy(v));
      return next;
    },
    async clear() { m.clear(); },
  };
}

/* 選擇題：'tutor:<回>' 是 { 題目: 選項 }（公開頁一直用的格式），'tutor-at:<回>' 是 { 題目: 時間 } */
const PICK = 'tutor:', AT = 'tutor-at:';
const json = (ls, k) => { try { const o = JSON.parse(ls.getItem(k)); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };

export function readQuiz(ls) {
  const quiz = {}, banks = new Set();
  for (let i = 0; i < ls.length; i++) { const m = ls.key(i).match(/^tutor(?:-at)?:(.+)$/); if (m) banks.add(m[1]); }
  for (const bank of banks) {
    const pick = json(ls, PICK + bank), at = json(ls, AT + bank);
    quiz[bank] = Object.fromEntries([...new Set([...Object.keys(pick), ...Object.keys(at)])].map(id => [id, { i: pick[id] ?? null, at: at[id] ?? 1 }])); // 舊紀錄沒有時間，當成最早的
  }
  return parseDoc({ ...emptyDoc(), quiz }).quiz;
}
export function writeQuiz(ls, quiz) {
  for (const [bank, qs] of Object.entries(quiz)) {
    ls.setItem(PICK + bank, JSON.stringify(Object.fromEntries(Object.entries(qs).filter(([, a]) => a.i != null).map(([id, a]) => [id, a.i]))));
    ls.setItem(AT + bank, JSON.stringify(Object.fromEntries(Object.entries(qs).map(([id, a]) => [id, a.at]))));
  }
}

export function createStore({ backend, ls }) {
  const full = saved => ({ ...emptyDoc(), ...saved, quiz: ls ? readQuiz(ls) : {} });
  return {
    persistent: backend.persistent,
    async read() { return full(await backend.get('doc')); },
    /** change(doc) 直接改 doc，或回傳新的 doc。active 是 { 題庫 id: 沒上完的課 | null } */
    async update(change, { active = {} } = {}) {
      let out;
      await backend.update('doc', saved => {
        const doc = full(saved);
        out = change(doc) || doc;
        const { quiz, ...rest } = out;
        return rest;
      }, Object.fromEntries(Object.entries(active).map(([b, s]) => [ACTIVE + b, s])));
      return out;
    },
    /** 會動到選擇題的操作（同步、匯入、重設）才用這個，一般上課不碰選擇題 */
    async updateAll(change) {
      const doc = await this.update(change);
      if (ls) writeQuiz(ls, merge({ ...emptyDoc(), quiz: readQuiz(ls) }, doc).quiz); // 這段時間別的分頁可能又作答了
      return doc;
    },
    async active(bank) { return (await backend.get(ACTIVE + bank)) || null; },
    async activeBanks() { return (await backend.keys()).filter(k => k.startsWith(ACTIVE)).map(k => k.slice(ACTIVE.length)); },
    async dropActive() { for (const b of await this.activeBanks()) await this.update(() => {}, { active: { [b]: null } }); },
    /** 只清這台裝置，不留刪除紀錄，所以不會影響雲端和其他裝置 */
    async wipe() {
      if (ls) for (const k of Array.from({ length: ls.length }, (_, i) => ls.key(i))) if (/^(tutor|tutor-at):|^zt-/.test(k)) ls.removeItem(k);
      if (ls) { wipeStats(ls); ls.removeItem(CACHE); }
      await backend.clear();
    },
  };
}

export async function openStore() {
  let ls = null, backend;
  try { ls = window.localStorage; } catch { /* 不准存 */ }
  try { backend = await openIdb(indexedDB); } catch { backend = memoryBackend(); }
  return createStore({ backend, ls });
}
