#!/usr/bin/env node
// 部署後檢查線上網站：每個公開檔案、標頭、轉址、404、中文編碼和兩支 API。只送 GET，不寫任何資料。
//   node tools/check-live.js [網址]
// 應有的內容從目前的工作區算出來，所以要在部署的那個 commit 上執行。
// 看不到的：每日排程、流量限制、Google 登入、畫面（畫面用 tutor/e2e/site.js）。
'use strict';
const { execFileSync } = require('child_process');
const { REPO } = require('../tutor/lib/page');
const { collect } = require('./build-site');

const SITE = 'https://zephyr-tutor.robertttbs.workers.dev';
const TYPES = { html: 'text/html', txt: 'text/plain', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', woff2: 'font/woff2' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** 檔案 → 讀者看到的網址。主機把 .html 拿掉 */
const urlOf = f => `/${f.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '')}`;

/** _headers 的內容 → 這個網址應該有的標頭 */
function headerRules(text) {
  const rules = text.trim().split('\n\n').map(b => { const [at, ...ls] = b.split('\n'); return [at.replace('*', ''), ls.map(l => { const i = l.indexOf(':'); return [l.slice(0, i).trim().toLowerCase(), l.slice(i + 1).trim()]; })]; });
  return p => rules.filter(([at]) => p.startsWith(at)).flatMap(([, h]) => h);
}

/** 回傳問題清單，空的就是通過。files 是 collect() 的結果；剛部署時各節點可能還沒同步，所以只重試有問題的項目 */
async function checkLive({ base, files, retries = 3, wait = 30000, log = () => {} }) {
  const get = p => fetch(base + p, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
  const want = headerRules(files.get('_headers')), jobs = [];
  const add = (p, f) => jobs.push({ p, f });
  for (const [f, text] of files) {
    if (f === '_headers') continue;
    const p = urlOf(f), ext = f.split('.').pop();
    add(p, async () => {
      const r = await get(p), body = Buffer.from(await r.arrayBuffer()), type = r.headers.get('content-type') || '', bad = [];
      if (r.status !== 200) return [`狀態是 ${r.status}，應該是 200`];
      if (!body.equals(Buffer.from(text))) bad.push('內容和這個 commit 不同');
      if (TYPES[ext] && !type.startsWith(TYPES[ext])) bad.push(`content-type 是 ${type}`);
      if (ext === 'txt' && body.some(b => b > 127) && !/charset=utf-8/i.test(type) && body.subarray(0, 3).toString('hex') !== 'efbbbf') bad.push('有中文，但沒有 charset 也沒有 UTF-8 記號，會變亂碼');
      const rules = want(p), cache = r.headers.get('cache-control') || '';
      for (const [k, v] of rules) if (r.headers.get(k) !== v) bad.push(`標頭 ${k} 是 ${r.headers.get(k)}，應該是 ${v}`);
      if (!rules.some(([k]) => k === 'cache-control') && !/max-age=0\b|no-cache|no-store/.test(cache)) bad.push(`沒有每次驗證：cache-control 是 ${cache}`);
      return bad;
    });
    if (ext === 'html') add(`/${f}`, async () => {
      const r = await get(`/${f}`), to = r.headers.get('location'); await r.arrayBuffer();
      return r.status >= 301 && r.status <= 308 && to && new URL(to, base).pathname === p ? [] : [`應該轉到 ${p}，實際是 ${r.status} ${to}`];
    });
  }
  for (const p of ['/no-such-page', '/.env', '/wrangler.jsonc', '/worker/app.mjs', '/.zephyr-tutor-dist']) add(p, async () => {
    const r = await get(p), body = await r.text();
    return [...(r.status === 404 ? [] : [`狀態是 ${r.status}，應該是 404`]), ...(body === files.get('404.html') ? [] : ['不是網站自己的 404 頁'])];
  });
  add('/api/stats', async () => {
    const r = await get('/api/stats'), { lessons } = await r.json().catch(() => ({}));
    const good = r.status === 200 && lessons && typeof lessons === 'object' && Object.entries(lessons).every(([id, n]) => files.has(`codestory/${id}.html`) && n.length === 2 && n.every(Number.isInteger));
    return good ? [] : [`狀態 ${r.status}，人數讀不到或格式不對（資料庫或 migration 可能有問題）`];
  });
  add('/api/rank', async () => { const r = await get('/api/rank'), j = await r.json().catch(() => ({})); return r.status === 401 && j.code === 'session' ? [] : [`沒登入應該是 401，實際是 ${r.status}`]; });

  let left = jobs;
  for (let turn = 0; ; turn++) {
    const queue = [...left], failed = [];
    await Promise.all(Array.from({ length: 8 }, async () => { for (let j; (j = queue.shift());) { const bad = await j.f().catch(e => [`連不上：${e.cause?.code || e.message}`]); if (bad.length) failed.push({ ...j, bad }); } }));
    if (!failed.length || turn >= retries) return { count: jobs.length, bad: failed.flatMap(j => j.bad.map(b => `${j.p}：${b}`)) };
    log(`${failed.length} 項不對，${wait / 1000} 秒後重試（第 ${turn + 1}/${retries} 次）。例：${failed[0].p}：${failed[0].bad[0]}`);
    left = failed; await sleep(wait);
  }
}

async function main() {
  const base = (process.argv[2] || SITE).replace(/\/$/, ''), git = (...a) => execFileSync('git', a, { cwd: REPO, encoding: 'utf8' }).trim();
  const at = `${git('rev-parse', '--short', 'HEAD')}${git('status', '--porcelain') ? '，加上還沒 commit 的改動' : ''}`;
  console.log(`比對 ${base} 和本機（${at}）`);
  const { count, bad } = await checkLive({ base, files: collect(), log: console.log });
  for (const b of bad) console.error(`✗ ${b}`);
  console.log(bad.length ? `${bad.length} 個問題，共檢查 ${count} 項。如果線上部署的不是這個 commit，先切到那個 commit 再跑` : `✓ 線上正常，共檢查 ${count} 項`);
  process.exitCode = bad.length ? 1 : 0;
}
if (require.main === module) main().catch(e => { console.error(e.message); process.exitCode = 1; });
module.exports = { checkLive };
