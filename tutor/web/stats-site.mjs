// 每堂課的人數和學習排名：這個網站各頁怎麼接上去。只有網頁版會載入（tools/build-site.js 加的），GitHub Pages 和本機服務沒有。
import { GOOGLE_CLIENT_ID } from './site-config.mjs';
import { quizStatus, quizSummary, sectionStatus } from './site-progress.mjs';
import { openStore } from './site-store.mjs';
import { createStats } from './stats.mjs';
import { cachedFetch } from './stats-cache.mjs';
import { lessonPage, listPage, settingsPage } from './stats-ui.mjs';

const bank = window.TUTOR_BANK, SETTINGS = '/settings#rank', PRIVACY = '/privacy';
/** 回 → 每一節兩題確認題的正確選項。教材頁只有自己這一回 */
const keys = window.TUTOR_LESSONS || (bank ? { [bank.id]: bank.sections.map(s => s.confirm.map(q => q.options.findIndex(o => o.correct)).join('')).join(' ') } : {});
const store = await openStore();
/** 和首頁的「已完成」同一個標準：語音課或選擇題，任一種全部通過 */
async function finished() {
  const doc = await store.read(), quiz = quizSummary(doc);
  return Object.entries(keys).filter(([id, key]) => {
    const ks = key.split(' '), picks = quiz.get(id)?.picks || {};
    return ks.every((k, i) => sectionStatus(doc, id, i + 1) === 'passed') || ks.every((k, i) => quizStatus(picks, i + 1, k) === 'passed');
  }).map(([id]) => id);
}
let ls = null; try { ls = window.localStorage; } catch { /* 不准存：只看得到人數 */ }
const stats = createStats({ ls, finished, fetchImpl: cachedFetch({ ls }) });

const box = document.getElementById('rank-box');
if (box) document.addEventListener('tutor:wiped', () => stats.flush()); // 清除這台裝置之後頁面不會重新載入，所以馬上刪掉伺服器上的編號
if (box) settingsPage({ stats, box, clientId: GOOGLE_CLIENT_ID, google: async () => {
  for (let i = 0; i < 100 && !window.google?.accounts?.id; i++) await new Promise(r => setTimeout(r, 100)); // site-settings.mjs 會載入
  return window.google?.accounts?.id || null;
} });
else if (bank) lessonPage({ stats, id: bank.id, settings: SETTINGS, privacy: PRIVACY, done: async () => (await finished()).length > 0, onProgress: f => document.addEventListener('tutor:progress', f) });
else listPage({ stats, settings: SETTINGS, card: [...document.querySelectorAll('main > .ch')].at(-1), rows: [...document.querySelectorAll('li[data-bank]')].map(li => [li.dataset.bank, li.querySelector('a')]) });
