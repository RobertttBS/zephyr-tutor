// 網頁版的教材頁：準備好瀏覽器端的「本機服務」，再打開語音家教面板。由 quiz.js 載入。
import { LIVE } from './site-config.mjs';
import { getKey } from './site-key.mjs';
import { openStore } from './site-store.mjs';
import { sectionStatus } from './site-progress.mjs';
import { createSiteApi } from './site-api.mjs';
import { download, keyForm } from './site-ui.mjs';
import { extractData } from './core-page.mjs';

const L = window.TUTOR_LOCAL;
const store = await openStore();

async function load(id) {
  const r = await fetch(new URL(`../bank/${id}.json`, import.meta.url));
  if (!r.ok) throw new Error('載入不了這一回的題目。請檢查網路，再試一次。');
  const script = [...document.scripts].find(s => /^const D = \{/m.test(s.textContent));
  return { bank: { id, ...await r.json() }, page: extractData(script.textContent) };
}

/** 分頁關掉或當掉時，瀏覽器會自動放開 */
const lock = id => (navigator.locks ? new Promise(got => {
  navigator.locks.request(`zt-lesson:${id}`, { ifAvailable: true }, l => { if (!l) { got(null); return; } return new Promise(done => got(done)); });
}) : Promise.resolve(() => {}));

const cfg = { ...LIVE, get key() { return getKey(); } };
const cloud = L.cloud = {
  root: L.root, download, keyForm, onWarn: () => {},
  /** 沒上完的課停在第幾節；沒有就是 null */
  async resumeAt() { const s = await store.active(L.bank).catch(() => null); return s && s.records?.some(r => r.probe || r.status !== 'open') ? s.idx + 1 : null; },
  /** 第一個還沒通過的節；全部通過就從頭 */
  async nextSection() { const doc = await store.read(); return L.sections.find(s => sectionStatus(doc, L.bank, s.n) !== 'passed')?.n || 1; },
  persistent: store.persistent,
};
L.api = createSiteApi({ cfg, store, load, lock, warn: m => cloud.onWarn(m) });
L.status = { tutor: true, model: cfg.model, get hasKey() { return !!cfg.key; } };
await import('./voice.mjs');
