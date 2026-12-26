#!/usr/bin/env node
// 用真的 Chrome 走一遍網頁版。Google（Gemini、登入、Drive）全部是假的，跑在這台電腦上；
// Chrome 用 DNS 對應連過來，所以頁面的網址和 CSP 都和正式版一樣，也不會有任何請求送到外面。
//   node tutor/e2e/site.js [--wrangler <wrangler 執行檔>] [--shots <資料夾>]
// 沒給 --wrangler 時用內建的簡單伺服器；給了就用 wrangler dev（Cloudflare 的本機 runtime）。
'use strict';
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const https = require('https');
const net = require('net');
const os = require('os');
const path = require('path');
const { build } = require('../../tools/build-site');
const { startMock } = require('../mock/live');
const { listLessons, loadBank } = require('../lib/bank');

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const KEY = 'fake-e2e-key-0123456789abcdef', tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zt-e2e-')), shots = arg('--shots');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cleanup = [];
if (shots) fs.mkdirSync(shots, { recursive: true });

/* 假的 Google */
const FAKE_GIS = `window.google={accounts:{oauth2:{hasGrantedAllScopes:()=>true,revoke:(t,f)=>f({successful:true}),initTokenClient:c=>({requestAccessToken:()=>setTimeout(()=>c.callback({access_token:'tok-'+(window.E2E_ACCOUNT||'a'),expires_in:3600,scope:c.scope}),20)})}}};`;
async function startGoogle(mock) {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=e2e', '-keyout', `${tmp}/k.pem`, '-out', `${tmp}/c.pem`], { stdio: 'ignore' });
  const files = new Map(), log = [], mockPort = Number(new URL(mock.httpBase).port); let n = 0;
  const server = https.createServer({ key: fs.readFileSync(`${tmp}/k.pem`), cert: fs.readFileSync(`${tmp}/c.pem`) }, async (req, res) => {
    const u = new URL(req.url, `https://${req.headers.host}`), cors = { 'access-control-allow-origin': req.headers.origin || '*', 'access-control-allow-headers': 'content-type,x-goog-api-key,authorization', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE' };
    const send = (s, b, type = 'application/json') => { res.writeHead(s, { ...cors, 'content-type': type }); res.end(b); };
    let body = ''; for await (const c of req) body += c;
    log.push({ host: u.hostname, method: req.method, path: u.pathname, body, headers: req.headers });
    if (req.method === 'OPTIONS') return send(204);
    if (u.hostname === 'accounts.google.com') return send(200, FAKE_GIS, 'text/javascript');
    if (u.hostname === 'generativelanguage.googleapis.com') {
      const r = await fetch(mock.httpBase + req.url, { method: req.method, headers: { 'content-type': 'application/json', 'x-goog-api-key': req.headers['x-goog-api-key'] || '' }, body });
      return send(r.status, await r.text());
    }
    const who = (req.headers.authorization || '').replace('Bearer tok-', ''), id = u.pathname.match(/files\/([^/]+)$/)?.[1];
    if (u.pathname.endsWith('/about')) return send(200, JSON.stringify({ user: { permissionId: who, emailAddress: `${who}@example.com` } }));
    if (req.method === 'POST') { files.set(`${who}${++n}`, body.split('\r\n\r\n')[2].split('\r\n--')[0]); return send(200, '{}'); }
    if (req.method === 'PATCH') { files.set(id, body); return send(200, '{}'); }
    if (req.method === 'DELETE') { files.delete(id); return send(204); }
    return id ? send(200, files.get(id)) : send(200, JSON.stringify({ files: [...files.keys()].filter(k => k.startsWith(who)).map(id => ({ id })) }));
  });
  server.on('upgrade', (req, socket, head) => {
    log.push({ host: req.headers.host, method: 'WS', path: req.url, body: '', headers: req.headers });
    const up = net.connect(mockPort, '127.0.0.1', () => { up.write(`GET ${req.url} HTTP/1.1\r\n${Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`); up.write(head); socket.pipe(up).pipe(socket); });
    for (const s of [up, socket]) s.on('error', () => { up.destroy(); socket.destroy(); });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  cleanup.push(() => { server.closeAllConnections(); server.close(); });
  return { port: server.address().port, files, log };
}

/* 網站 */
async function startSite(dist) {
  const probe = http.createServer(); await new Promise(r => probe.listen(0, '127.0.0.1', r)); const { port } = probe.address(); await new Promise(r => probe.close(r));
  const base = `http://127.0.0.1:${port}`, wrangler = arg('--wrangler');
  if (wrangler) {
    fs.writeFileSync(`${tmp}/wrangler.jsonc`, JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(__dirname, '../../wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, '')), assets: { directory: dist, not_found_handling: '404-page' } }));
    const p = spawn(wrangler, ['dev', '--config', `${tmp}/wrangler.jsonc`, '--port', String(port), '--ip', '127.0.0.1'], { cwd: tmp, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' }, stdio: 'ignore', detached: true });
    cleanup.push(() => { try { process.kill(-p.pid); } catch { /* 已經停了 */ } });
  } else {
    const head = Object.fromEntries(fs.readFileSync(`${dist}/_headers`, 'utf8').split('\n').filter(l => /^ {2}/.test(l)).map(l => { const i = l.indexOf(':'); return [l.slice(2, i), l.slice(i + 1).trim()]; }));
    const TYPE = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
    const s = http.createServer((req, res) => {
      const u = new URL(req.url, base); let f = path.join(dist, u.pathname.endsWith('/') ? `${u.pathname}index.html` : u.pathname);
      if (!fs.existsSync(f)) f += '.html';
      const ok = f.startsWith(dist) && fs.existsSync(f); res.writeHead(ok ? 200 : 404, { ...head, 'content-type': TYPE[path.extname(f)] || 'text/plain' }); res.end(ok ? fs.readFileSync(f) : '');
    });
    await new Promise(r => s.listen(port, '127.0.0.1', r)); cleanup.push(() => { s.closeAllConnections(); s.close(); });
  }
  for (let i = 0; ; i++) { if (await fetch(base).then(r => r.ok, () => false)) return base; if (i > 60) throw new Error('網站沒有啟動'); await sleep(500); }
}

/* Chrome */
async function startChrome(googlePort) {
  const map = ['generativelanguage.googleapis.com', 'www.googleapis.com', 'accounts.google.com', 'oauth2.googleapis.com'].map(h => `MAP ${h}:443 127.0.0.1:${googlePort}`);
  const p = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${tmp}/chrome`, '--no-first-run', '--disable-backgrounding-occluded-windows', // 被蓋住的視窗會停掉平滑捲動
     '--ignore-certificate-errors', `--host-resolver-rules=${map.join(', ')}, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`,
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  cleanup.push(() => p.kill());
  const url = await new Promise((ok, no) => { let s = ''; p.stderr.on('data', d => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); p.on('exit', () => no(new Error('Chrome 沒有啟動'))); });
  const ws = new WebSocket(url), wait = new Map(), pages = new Map(); let n = 0;
  await new Promise(r => { ws.onopen = r; });
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id) { const w = wait.get(m.id); wait.delete(m.id); if (m.error) w.no(new Error(m.error.message)); else w.ok(m.result); } else pages.get(m.sessionId)?.(m); };
  const cdp = (method, params = {}, sessionId) => new Promise((ok, no) => { wait.set(++n, { ok, no }); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });
  /** 每個 context 有自己的儲存空間，等於另一台裝置 */
  const device = async () => {
    const { browserContextId } = await cdp('Target.createBrowserContext');
    return async () => {
      const { targetId } = await cdp('Target.createTarget', { url: 'about:blank', browserContextId }), { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
      const c = (m, p) => cdp(m, p, sessionId), problems = []; let loaded = () => {};
      pages.set(sessionId, m => {
        if (m.method === 'Page.loadEventFired') loaded();
        if (m.method === 'Page.javascriptDialogOpening') c('Page.handleJavaScriptDialog', { accept: page.accept });
        if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
        if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/favicon/.test(m.params.entry.url || '')) problems.push(m.params.entry.text);
      });
      await Promise.all(['Page', 'Runtime', 'Log'].map(d => c(`${d}.enable`)));
      const page = {
        problems, accept: true, close: () => cdp('Target.closeTarget', { targetId }),
        async go(to) { const done = new Promise(r => { loaded = r; }); await c('Page.navigate', { url: to }); await done; },
        async reload() { const done = new Promise(r => { loaded = r; }); await c('Page.reload'); await done; },
        async eval(f, ...a) { const r = await c('Runtime.evaluate', { expression: typeof f === 'string' ? f : `(${f})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; },
        async until(what, f, ...a) { for (let i = 0; i < 150; i++) { if (await page.eval(f, ...a)) return; await sleep(80); } throw new Error(`等不到：${what}\n${await page.eval(() => document.querySelector('.tv,main')?.innerText.slice(0, 800))}\n${problems.join('\n')}`); },
        async click(sel) { await page.until(`可以按 ${sel}`, s => { const e = document.querySelector(s); return !!e && !e.disabled && e.offsetParent !== null; }, sel); await page.eval(s => document.querySelector(s).click(), sel); },
        async view(width, theme, height = 900) { await c('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 }); await c('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] }); await sleep(120); },
        async shot(name) { if (shots) fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from((await c('Page.captureScreenshot')).data, 'base64')); },
      };
      return page;
    };
  };
  return device;
}

const LAYOUT = fs.readFileSync(path.join(__dirname, '../../.claude/skills/pm-review/scripts/layout-check.js'), 'utf8');
/** 三種寬度、深淺色都看版面 */
async function look(page, name) {
  for (const [w, theme] of [[1440, 'light'], [1024, 'dark'], [390, 'light'], [390, 'dark']]) {
    await page.view(w, theme); const r = await page.eval(LAYOUT);
    r.small = r.small.filter(x => !['button ◐', 'input '].includes(x)); r.ok = !r.covered.length && !r.overflowX && !r.small.length; // 教材頁原有的主題鈕；勾選框外面的 label 有 40px 高
    await page.shot(`${name}-${w}-${theme}`); assert.ok(r.ok, `${name} ${w}：${JSON.stringify(r)}`);
  }
  await page.view(1440, 'light');
}
/** 有醒目標示的題目，以及標示裡文字對比的最低值 */
const ASKING = () => {
  const rgb = c => c.match(/[\d.]+/g).map(Number), lum = c => rgb(c).slice(0, 3).map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const bg = e => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (rgb(c)[3] !== 0) return c; } return 'rgb(255,255,255)'; };
  const on = [...document.querySelectorAll('.tv .tq')].filter(e => e.querySelector('.tq-now')?.checkVisibility());
  const ratio = e => { const [a, b] = [lum(getComputedStyle(e).color), lum(bg(e))].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05); };
  return { ids: on.map(e => e.dataset.qid), border: on.map(e => getComputedStyle(e).borderTopWidth), low: Math.min(99, ...on.flatMap(e => [...e.querySelectorAll('.tq-h *, .tq-q, .tq-q code, .tq-opt span, .tq-opt code')].map(ratio))) };
};
const ok = msg => console.log(`✓ ${msg}`);

async function controls({ device, url, mock, nextQ, bank }) {
  const d = await device(), v = await d(); await v.go(`${url}?tutor`); await v.until('key 表單', () => !!document.querySelector('.tv .tk'));
  await v.eval(k => { document.querySelector('#tk-key').value = k; }, KEY); await v.click('.tk .tq-btn.main');
  const base = mock.log.conns.length, conn = async n => { for (let i = 0; i < 100 && !mock.log.conns[base + n]?.received.some(m => m.clientContent); i++) await sleep(80); return mock.log.conns[base + n]; };
  const seen = () => v.eval(() => Object.fromEntries([...document.querySelectorAll('.tv [data-do]')].map(e => [e.dataset.do, e.checkVisibility()])));
  const four = async name => { for (const [w, theme] of [[1440, 'light'], [1440, 'dark'], [390, 'light'], [390, 'dark']]) { await v.view(w, theme); const r = await v.eval(LAYOUT); assert.ok(!r.covered.length && !r.overflowX, `${name} ${w}：${JSON.stringify(r)}`); await v.shot(`${name}-${w}-${theme}`); } await v.view(1440, 'light'); };
  const head = n => v.until(`第 ${n} 節`, k => document.querySelector('.tv-body').textContent.includes(`第 ${k} 節：`), n);
  assert.deepEqual([(await seen()).skip, (await seen()).barge], [false, false], '還沒上課不用出現');
  await v.click('[data-do=start]'); let c = await conn(0); c.call('show_question', { kind: 'probe' }); await nextQ(v, 's1-probe');
  // 允許直接插話：假的麥克風認不出耳機，所以預設要按「我要插話」
  c.speak('這是一段比較長的話。'); for (let i = 0; i < 40; i++) c.speak('');
  await v.until('我要插話', () => !document.querySelector('[data-do=hush]').hidden); await four('ctl-speaker');
  const sound = () => c.received.filter(m => m.realtimeInput?.audio).slice(-3).some(m => /[^A=]/.test(m.realtimeInput.audio.data));
  for (let i = 0; i < 100; i++) c.speak(''); await v.until('家教正在講', () => !document.querySelector('[data-do=hush]').hidden); await sleep(400); assert.equal(sound(), false, '沒打開時，家教講話期間只能送靜音');
  await v.eval(() => document.querySelector('.tv-barge input').click()); await v.until('直接插話', () => document.querySelector('[data-do=hush]').hidden && /可以直接插話/.test(document.querySelector('.tv-st').textContent) && /麥克風可能收到家教的聲音/.test(document.querySelector('.tv-body').textContent));
  for (let i = 0; i < 40 && !sound(); i++) await sleep(50); assert.equal(sound(), true, '打開後要真的送出聲音'); await four('ctl-barge');
  // 題目還沒答就跳過
  await v.click('[data-do=skip]'); await head(2); c = await conn(1); assert.equal(await v.eval(() => document.querySelectorAll('.tv .tq-opt:not(:disabled)').length), 0);
  await v.reload(); await v.until('選擇要記住', () => document.querySelector('.tv-barge input')?.checked === true); await v.until('接續選項', () => document.querySelector('.tv select')?.value === 'resume');
  await v.click('[data-do=start]'); c = await conn(2); await head(2);
  // 上完第 2 節，說「進下一節」就換，家教不用呼叫工具，也不會再問一次
  const say = t => { c.speak(t); c.turn(); }, q = bank.sections[1].confirm[0], ask = '還有沒有想問的問題？';
  c.call('show_question', { kind: 'probe' }); await nextQ(v, 's2-probe'); await v.click('.tv [data-qid="s2-probe"] [data-k="A"]'); say('這一節的重點是這樣。'.repeat(8));
  c.call('show_question', { kind: 'confirm' }); await nextQ(v, 's2-c1'); await v.click(`.tv [data-qid="s2-c1"] [data-k="${'ABCD'[q.options.findIndex(o => o.correct)]}"]`); say(`對。${ask}`); await v.until('進入下一節', () => !document.querySelector('[data-do=next]').hidden);
  c.send({ serverContent: { inputTranscription: { text: '進下一節' } } }); say(ask); await head(3); c = await conn(3);
  assert.equal(await v.eval(a => document.querySelector('.tv-body').textContent.split(a).length - 1, ask), 1, '又問了一次');
  // 最後一節：沒有跳過；上完後「結束並存筆記」變成主要按鈕，按了就存
  const last = bank.sections.at(-1); assert.equal(last.n, 3); const s = await seen(); assert.deepEqual([s.skip, s.next, s.stop], [false, false, true]);
  const main = () => v.eval(() => document.querySelector('[data-do=stop]').classList.contains('main')); assert.equal(await main(), false);
  c.call('show_question', { kind: 'probe' }); await nextQ(v, 's3-probe'); await v.click('.tv [data-qid="s3-probe"] [data-k="A"]'); say('這一節的重點是這樣。'.repeat(8));
  c.call('show_question', { kind: 'confirm' }); await nextQ(v, 's3-c1'); await v.click(`.tv [data-qid="s3-c1"] [data-k="${'ABCD'[last.confirm[0].options.findIndex(o => o.correct)]}"]`); await v.until('作答', () => /答對了/.test(document.querySelector('.tv [data-qid="s3-c1"] .tq-out').textContent));
  assert.equal(await main(), true); say('沒問題的話，請按「結束並存筆記」。'); await sleep(300); await four('ctl-last');
  await v.click('[data-do=stop]'); await v.until('下課', () => !!document.querySelector('.tv .tk-b')); assert.equal((await seen()).barge, false); assert.deepEqual(v.problems, []);
}

async function redo({ device, url, base, lesson, bank }) {
  const r = await (await device())(), o = await (await device())(); await r.go(url);
  const [q1, q2] = bank.sections[0].confirm, at = (q, right) => q.options.findIndex(x => !!x.correct === right);
  const pick = (id, i) => r.click(`#q-${id} [data-i="${i}"]`), again = id => r.click(`#q-${id} [data-redo]`);
  const store = p => p.eval(b => JSON.parse(localStorage.getItem(`tutor:${b}`) || '{}'), lesson.id);
  const fresh = (p, id) => p.eval(i => { const e = document.getElementById(`q-${i}`); return !!e && !e.querySelector('.tq-opt:disabled, .tq-opt.ok, .tq-opt.no, .tq-opt.pick, [aria-pressed]') && !e.querySelector('.tq-out').textContent; }, id);
  const mark = () => r.eval(() => document.querySelector('nav.toc a[data-s="1"] .tq-mark')?.textContent || '');
  const shots4 = async (name, sel) => { for (const [w, theme] of [[1440, 'light'], [1440, 'dark'], [390, 'light'], [390, 'dark']]) { await r.view(w, theme); await r.eval(s => document.querySelector(s).scrollIntoView({ block: 'center', behavior: 'instant' }), sel); await sleep(150); const l = await r.eval(LAYOUT); assert.ok(!l.overflowX, `${name} ${w} 橫向溢出`); await r.shot(`${name}-${w}-${theme}`); } await r.view(1440, 'light'); };
  // 探底題
  await pick('s1-probe', 0); await again('s1-probe'); assert.deepEqual([await fresh(r, 's1-probe'), await store(r)], [true, {}]);
  // 第一題就答對
  await pick('s1-c1', at(q1, true)); assert.equal(await mark(), '已確認'); await shots4('redo-right', '#q-s1-c1 .tq-out');
  await again('s1-c1'); assert.deepEqual([await fresh(r, 's1-c1'), await store(r), await mark()], [true, {}, '']);
  // 一錯一對：第二題可以單獨重答；從第一題重答會收掉第二題，重新整理後也不會回來
  await pick('s1-c1', at(q1, false)); await r.click('#q-s1-c1 .tq-btn.main'); await pick('s1-c2', at(q2, true)); assert.equal(await mark(), '已確認'); await shots4('redo-mixed', '#q-s1-c2');
  await again('s1-c2'); assert.deepEqual([await fresh(r, 's1-c2'), await store(r), await mark()], [true, { 's1-c1': at(q1, false) }, '']);
  await pick('s1-c2', at(q2, false)); assert.equal(await mark(), '待複習'); await shots4('redo-wrong', '#q-s1-c2 .tq-out');
  await r.reload(); assert.equal(await mark(), '待複習'); await again('s1-c1'); assert.equal(await r.eval(() => !!document.getElementById('q-s1-c2')), false); await r.reload();
  assert.deepEqual([await fresh(r, 's1-c1'), await store(r), await mark()], [true, {}, '']);
  // 兩台都有作答 → 一台清掉整回 → 另一台帶著舊紀錄同步，兩邊都要是清掉的；之後重答又算數
  const sync = async p => { await p.go(`${base}/settings.html`); await p.eval(() => { window.E2E_ACCOUNT = 'r'; }); await p.click('#sync'); await p.until('同步完成', () => document.querySelector('#msg').textContent === '同步完成。'); };
  await pick('s1-probe', 1); await pick('s1-c1', at(q1, true)); await sync(r); await sync(o); assert.deepEqual(await store(o), { 's1-probe': 1, 's1-c1': at(q1, true) });
  await r.go(url); await shots4('redo-sum', '.tq-sum'); r.accept = false; await r.click('.tq-sum button'); assert.equal(Object.keys(await store(r)).length, 2, '按取消不能清'); r.accept = true;
  await r.click('.tq-sum button'); assert.deepEqual([await store(r), await fresh(r, 's1-probe'), await fresh(r, 's1-c1'), await mark(), await r.eval(() => !!document.querySelector('.tq-sum button'))], [{}, true, true, '', false]);
  await r.until('回到第一題', () => { const b = document.querySelector('#q-s1-probe').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }); await r.shot('redo-cleared');
  await sync(o); await sync(r); assert.deepEqual(await store(r), {}, '舊紀錄蓋回來了'); await sync(o); assert.deepEqual(await store(o), {});
  await o.go(url); assert.equal(await fresh(o, 's1-c1'), true);
  await r.go(url); await pick('s1-c1', at(q1, true)); await sync(r); await sync(o); assert.deepEqual(await store(o), { 's1-c1': at(q1, true) });
  assert.deepEqual([...r.problems, ...o.problems], []);
}

async function main() {
  const dist = path.join(tmp, 'dist'), files = build(dist);
  const conf = path.join(dist, 'tutor/web/site-config.mjs'); fs.writeFileSync(conf, fs.readFileSync(conf, 'utf8').replace(/GOOGLE_CLIENT_ID = '[^']*'/, "GOOGLE_CLIENT_ID = 'e2e.apps.googleusercontent.com'"));
  const mockOpts = {}, mock = await startMock(mockOpts); cleanup.push(() => mock.close());
  const google = await startGoogle(mock), [base, device] = await Promise.all([startSite(dist), startChrome(google.port)]);
  const A = await device(), lesson = listLessons()[0], bank = loadBank(lesson.id), url = `${base}/${lesson.page}`;
  const correct = id => { const q = bank.sections.flatMap(s => s.confirm).find(q => q.id === id); return 'ABCD'[q.options.findIndex(o => o.correct)]; };
  const nextQ = async (p, id) => { await p.until(`題目 ${id}`, i => !!document.querySelector(`.tv [data-qid="${i}"] .tq-opt:not(:disabled)`), id); };
  /** 只有 id 這一題有醒目標示（null：都沒有），四種畫面都看得清楚 */
  const asking = async (p, id, name) => {
    for (const [w, theme] of name ? [[1440, 'light'], [1440, 'dark'], [390, 'light'], [390, 'dark']] : [[1440, 'light']]) {
      await p.view(w, theme); const r = await p.eval(ASKING);
      assert.deepEqual([r.ids, r.border], id ? [[id], ['2px']] : [[], []], '醒目標示的題目不對'); assert.ok(r.low >= 4.5, `${w} ${theme} 對比只有 ${r.low}`);
      if (id && name) await p.until(`${w} ${theme} 看得到「目前作答」`, i => { const b = document.querySelector('.tv-body').getBoundingClientRect(), t = document.querySelector(`.tv [data-qid="${i}"] .tq-now`).getBoundingClientRect(); return t.top >= b.top - 1 && t.bottom <= b.bottom + 1; }, id);
      if (name) await p.shot(`${name}-${w}-${theme}`);
    }
    await p.view(1440, 'light');
  };
  const answer = (p, id, k) => p.click(`.tv [data-qid="${id}"] [data-k="${k}"]`);

  // 首頁
  const p = await A(); await p.go(`${base}/`);
  assert.equal(await p.eval(() => document.querySelectorAll('li[data-bank]').length), listLessons().length);
  await look(p, 'home'); ok('首頁列出所有的回');

  // 沒有 key → 貼 key → 上課
  await p.go(`${url}?tutor`); await p.until('key 表單', () => !!document.querySelector('.tv .tk'));
  assert.equal(await p.eval(() => document.querySelector("[data-do=start]").disabled), true);
  await look(p, 'key');
  await p.eval(() => { document.querySelector('#tk-key').value = '不是 key'; }); await p.click('.tk .tq-btn.main');
  await p.until('錯誤說明', () => /不是 API key/.test(document.querySelector('.tk-err').textContent));
  await p.eval(k => { document.querySelector('#tk-key').value = k; }, KEY); await p.click('.tk .tq-btn.main');
  assert.ok(!(await p.eval(() => JSON.stringify({ ...localStorage }))).includes(KEY), '沒勾選記住，就不能進 localStorage');
  await p.click('[data-do=start]'); await nextQ(p, 's1-probe'); await look(p, 'probe');
  await answer(p, 's1-probe', 'A'); await nextQ(p, 's1-c1'); await answer(p, 's1-c1', correct('s1-c1')); await p.click('[data-do=next]');
  await nextQ(p, 's2-probe'); ok('貼上 key，上完第 1 節');

  // 同一回在另一個分頁開不起來；在那裡清掉 key，這裡也會清掉
  const p2 = await A(); await p2.go(`${url}?tutor`); await p2.until('key 表單', () => !!document.querySelector('.tv .tk'));
  await p2.eval(k => { document.querySelector('#tk-key').value = k; }, KEY); await p2.click('.tk .tq-btn.main'); await p2.click('[data-do=start]');
  await p2.until('另一個分頁', () => /另一個分頁/.test(document.querySelector('.tv-body').textContent));
  await p2.click('[data-do=key]'); await p2.click('.tk [data-clear]'); await p.until('key 一起清掉', () => !sessionStorage.getItem('zt-gemini-key')); await p2.close();
  await p.eval(k => sessionStorage.setItem('zt-gemini-key', k), KEY); ok('兩個分頁不會互相蓋掉進度，清 key 會通知其他分頁');

  // 重新整理 → 接續 → 下課
  await p.reload(); await p.until('接續選項', () => document.querySelector('.tv select')?.value === 'resume');
  await look(p, 'resume'); await p.click('[data-do=start]'); await nextQ(p, 's2-probe');
  await answer(p, 's2-probe', 'A'); await nextQ(p, 's2-c1');
  await p.click('[data-do=stop]'); await p.until('下載按鈕', () => [...document.querySelectorAll('.tv .tk-b button')].map(b => b.textContent).join() === '下載筆記,下載逐字稿');
  await look(p, 'ended'); ok('重新整理後接回同一題，下課有筆記和逐字稿可以下載');

  // key 只送去換 token
  const sent = google.log.filter(r => JSON.stringify(r).includes(KEY));
  assert.ok(sent.length && sent.every(r => r.host === 'generativelanguage.googleapis.com' && r.path === '/v1beta/auth_tokens' && r.headers['x-goog-api-key'] === KEY && !r.path.includes(KEY) && !r.body.includes(KEY)));
  ok('key 只出現在向 Google 換 token 的標頭');

  // 公開頁的選擇題也要進同步
  await p.go(url); await p.click('#q-s3-probe [data-i="1"]');
  await p.go(`${base}/`); await p.until('進度', () => /1\/\d 節/.test(document.querySelector('li[data-bank] .st').textContent) && /^繼續/.test(document.querySelector('#go').textContent));
  await p.shot('home-progress'); ok('首頁看得到進度，主要按鈕指到下一步');

  // 同步到第二台
  await p.go(`${base}/settings.html`); await p.until('筆記', () => document.querySelectorAll('#notes li').length === 1); await look(p, 'settings');
  await p.click('#sync'); await p.until('同步完成', () => document.querySelector('#msg').textContent === '同步完成。'); await look(p, 'synced');
  assert.equal(google.files.size, 1); const cloud = [...google.files.values()][0];
  assert.ok(!cloud.includes(KEY) && !cloud.includes('（示範）我依你的想法') && cloud.includes('s3-probe'));
  const B = await device(), q = await B(); await q.go(`${base}/settings.html`); await q.click('#sync'); await q.until('同步完成', () => document.querySelector('#msg').textContent === '同步完成。');
  await q.go(`${url}?tutor`); await q.until('從第 2 節開始', () => document.querySelector('.tv select')?.value === '2');
  assert.ok(await q.eval(() => document.querySelector('#q-s3-probe [data-i="1"]').classList.contains('pick'))); ok('第二台裝置同步後，語音課進度、選擇題和筆記都在');

  // 換帳號要先問；按取消就什麼都不送
  await q.go(`${base}/settings.html`); await q.eval(() => { window.E2E_ACCOUNT = 'b'; });
  await q.click('#cloud-del'); await q.until('不刪別人的', () => /什麼都沒做/.test(document.querySelector('#msg').textContent)); assert.equal(google.files.size, 1);
  await q.click('#revoke').then(() => q.until('不收回別人的', () => /什麼都沒做/.test(document.querySelector('#msg').textContent))); q.accept = false; await q.click('#switch');
  await q.until('取消', () => /已取消/.test(document.querySelector('#msg').textContent)); assert.ok([...google.files.keys()].every(k => k.startsWith('a'))); q.accept = true; ok('換成別的 Google 帳號時會先問');

  // 中斷連線後換人登入，一樣要問
  await q.eval(() => { window.E2E_ACCOUNT = 'a'; }); await q.click('#revoke'); await q.until('中斷', () => /已中斷/.test(document.querySelector('#msg').textContent));
  await q.eval(() => { window.E2E_ACCOUNT = 'b'; }); q.accept = false; await q.click('#sync'); await q.until('取消', () => /已取消/.test(document.querySelector('#msg').textContent)); q.accept = true;

  // 舊分頁開著時重設，之後在舊分頁作答不會把清掉的帶回來
  const old = await B(); await old.go(url);
  // 重設 → 傳到第一台；清除裝置 → 雲端還在
  await q.eval(() => { window.E2E_ACCOUNT = 'a'; }); await q.click('#reset'); await q.until('重設', () => /已重設/.test(document.querySelector('#msg').textContent));
  await old.click('#q-s2-probe [data-i="0"]'); assert.deepEqual(await old.eval(b => JSON.parse(localStorage.getItem(`tutor:${b}`)), lesson.id), { 's2-probe': 0 }); await old.close();
  await q.click('#sync'); await q.until('同步完成', () => document.querySelector('#msg').textContent === '同步完成。');
  await p.click('#sync'); await p.until('同步完成', () => document.querySelector('#msg').textContent === '同步完成。');
  await p.go(`${base}/`); assert.equal(await p.eval(() => document.querySelector('li[data-bank] .st').textContent), '');
  await p.go(`${base}/settings.html`); await p.click('#wipe'); await p.until('清除', () => /已清除/.test(document.querySelector('#msg').textContent));
  assert.equal(await p.eval(k => JSON.stringify({ ...localStorage, ...sessionStorage }).includes(k), KEY), false);
  assert.equal(await p.eval(() => document.querySelector('#cloud-del').hidden), true); assert.equal(google.files.size, 1); ok('重設會傳到其他裝置；清除這台裝置不影響雲端');

  // 家教把工具呼叫說成文字、使用者口頭回答探底題：確認題照樣出現，舊題收掉，標籤不顯示
  mockOpts.manual = true;
  const v = await (await device())(); await v.go(`${url}?tutor`); await v.until('key 表單', () => !!document.querySelector('.tv .tk'));
  await v.eval(k => { document.querySelector('#tk-key').value = k; }, KEY); await v.click('.tk .tq-btn.main');
  const before = mock.log.conns.length; await v.click('[data-do=start]');
  for (let i = 0; i < 100 && !mock.log.conns[before]?.received.some(m => m.clientContent); i++) await sleep(80);
  const c = mock.log.conns[before], tutor = t => { for (const s of t.match(/[\s\S]{1,3}/g)) c.speak(s); c.turn(); };
  tutor('先看一題。<tools><tool_call>show_question{kind:probe}</tool_call></tools>'); await nextQ(v, 's1-probe'); await asking(v, 's1-probe', 'asking-probe');
  c.send({ serverContent: { inputTranscription: { text: '我覺得是帶參數' } } });
  tutor(`標頭檔是 <zephyr/kernel.h>，如果 a<b 而且 c>d 就會切換。${'這裡把這一節的重點講完整。'.repeat(6)}`);
  // 家教從頭到尾沒有呼叫標示工具，教材上還是要標出正在講的地方，而且看得到
  const marked = () => v.until('標示在畫面裡', () => [...document.querySelectorAll('#s1 .tv-now')].some(e => { const b = e.getBoundingClientRect(); return b.top < innerHeight && b.bottom > 0 && getComputedStyle(e).outlineStyle !== 'none'; }));
  assert.equal(await v.eval(() => document.visibilityState), 'visible'); await marked();
  tutor('我們來確認。<tools> <tool_call> show_question{kind:confirm} </tool_call> </tools>'); await nextQ(v, 's1-c1'); await asking(v, 's1-c1', 'asking-confirm'); // 舊題收掉，標示只留在新的這一題
  assert.equal(await v.eval(() => document.querySelectorAll('.tv .tq:not([data-done])').length), 1, '畫面上只能有一題在等');
  const seen = await v.eval(() => document.querySelector('.tv-body').textContent);
  assert.doesNotMatch(seen, /tool_call|show_question|<\/?tools/); assert.match(seen, /<zephyr\/kernel\.h>，如果 a<b 而且 c>d/); assert.match(seen, /這題沒有作答，已經收掉/);
  await look(v, 'leak'); // 家教自己標的會換掉程式標的；答錯後，程式再標出重講要看的地方
  const now = () => v.eval(() => [...document.querySelectorAll('.tv-now')].map(e => [...e.parentNode.children].indexOf(e)).join());
  const auto = await now(), one = bank.sections[0].confirm[0]; c.call('point_at', { block: 1 }); await v.until('換成家教標的', a => [...document.querySelectorAll('.tv-now')].map(e => [...e.parentNode.children].indexOf(e)).join() !== a, auto);
  const own = await now(); await answer(v, 's1-c1', 'ABCD'[one.options.findIndex(o => !o.correct)]);
  await v.until('答錯後重新標示', a => { const n = [...document.querySelectorAll('.tv-now')].map(e => [...e.parentNode.children].indexOf(e)).join(); return n && n !== a; }, own); await marked(); await asking(v, null, 'asking-done'); await look(v, 'point');
  await v.view(390, 'light'); tutor('換個角度再講一次。'.repeat(8)); c.call('show_question', { kind: 'confirm' }); await nextQ(v, 's1-c2');
  // 手機上家教唸題目時，題目留在畫面裡；使用者開口後跟著對話捲，「目前作答」還在
  const inBody = sel => v.eval(s => { const b = document.querySelector('.tv-body').getBoundingClientRect(), r = [...document.querySelectorAll(s)].at(-1).getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= b.bottom + 1; }, sel);
  const cardSel = '.tv [data-qid="s1-c2"]', has = t => v.until(t, s => document.querySelector('.tv-body').textContent.includes(s), t);
  tutor(`唸題目${'把題目唸出來。'.repeat(8)}唸完了`); await has('唸完了'); await sleep(300); await v.shot('read-390');
  assert.deepEqual([await inBody(`${cardSel} .tq-now`), await inBody(`${cardSel} .tq-q`)], [true, true], '唸題目時題目被推走');
  c.send({ serverContent: { inputTranscription: { text: '等一下，我想一想' } } }); tutor('好，慢慢想，不急。'); await has('不急。'); await sleep(300); await v.shot('talk-390');
  assert.deepEqual([await inBody('.tv-body p.ai'), await inBody(`${cardSel} .tq-now`)], [true, true], '開口後要跟著對話，標示還看得到'); await asking(v, 's1-c2');
  const two = bank.sections[0].confirm[1]; await answer(v, 's1-c2', 'ABCD'[two.options.findIndex(o => !o.correct)]); await v.until('待複習', () => /還差一點/.test(document.querySelector('.tv [data-qid="s1-c2"] .tq-out').textContent));
  // 答錯兩次、講完答案：家教自己呼叫 next_section 也不換節，等使用者按按鈕
  const sec = n => v.eval(k => document.querySelector('.tv-body').textContent.includes(`第 ${k} 節：`), n);
  const skipBtn = () => v.eval(() => { const e = document.querySelector('[data-do=skip]'); return !e.hidden && !e.disabled; });
  const nextBtn = () => v.eval(() => { const e = document.querySelector('[data-do=next]'); if (!e || e.hidden) return null; const r = e.getBoundingClientRect(); return [e.textContent, document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === e]; });
  c.speak('因為連結器會把它們'); assert.deepEqual([await nextBtn(), await skipBtn()], [null, true], '答案還沒講完，「進入下一節」先不出現'); c.call('next_section');
  c.speak(`全部連成一個檔。${'理由再說明清楚一點。'.repeat(8)}還有沒有想問的問題？沒問題的話可以按「進入下一節」，或跟我說要進下一節。`); c.turn(); await v.until('進入下一節', () => { const e = document.querySelector('[data-do=next]'); return e && !e.hidden; });
  // 底部的按鈕折成兩行時，最後的說明也要整句看得到
  const noteCut = pad => v.eval(async h => { const f = [...document.querySelectorAll('.tv-ft')].at(-1); f.style.paddingBottom = h; await new Promise(r => setTimeout(r, 400)); const p = [...document.querySelectorAll('.tv-body p')].find(e => e.textContent.startsWith('這一節上完了')); return Math.max(0, Math.round(p.getBoundingClientRect().bottom - document.querySelector('.tv-body').getBoundingClientRect().bottom)); }, pad);
  assert.equal(await noteCut('90px'), 0, '說明文字被按鈕擠掉'); assert.equal(await noteCut(''), 0);
  await sleep(9000); assert.equal(await sec(2), false, '超過 8 秒自己換節了'); assert.equal(mock.log.conns.length, before + 1);
  assert.deepEqual([await nextBtn(), await skipBtn()], [['進入下一節', true], false], '換節的按鈕只能有一個'); await v.view(390, 'light'); assert.deepEqual(await nextBtn(), ['進入下一節', true]); await look(v, 'next');
  await v.eval(() => { document.querySelector('.tv-say input').value = '那 libkernel.a 呢？'; document.querySelector('.tv-say button').click(); });
  for (let i = 0; i < 50 && !JSON.stringify(c.received.at(-1)).includes('libkernel.a 呢'); i++) await sleep(80);
  tutor('它也一起連進去。'); c.call('next_section'); await v.until('回答', () => document.querySelector('.tv-body').textContent.includes('它也一起連進去。')); await sleep(1000); assert.equal(await sec(2), false, '發問之後換節了');
  await v.eval(() => dispatchEvent(new WheelEvent('wheel'))); // 剛捲過也一樣：自己按的就要帶過去
  await v.click('[data-do=next]'); await v.until('第 2 節', () => document.querySelector('.tv-body').textContent.includes('第 2 節：')); assert.equal(await nextBtn(), null);
  for (let i = 0; i < 100 && !mock.log.conns[before + 1]?.received.some(m => m.clientContent); i++) await sleep(80);
  const c2 = mock.log.conns[before + 1]; c2.call('show_question', { kind: 'probe' }); await nextQ(v, 's2-probe');
  const back = () => v.eval(() => { const e = document.querySelector('.tv-back'); return e.hidden ? null : e.textContent; });
  const backIs = n => v.until(`回到第 ${n} 節的按鈕`, k => { const e = document.querySelector('.tv-back'); return !e.hidden && e.textContent === `回到目前上課位置（第 ${k} 節）`; }, n);
  const browse = n => v.eval(k => { dispatchEvent(new WheelEvent('wheel')); document.getElementById('s' + k).scrollIntoView({ behavior: 'instant' }); }, n);
  const at = n => v.until(`畫面在第 ${n} 節`, k => { const y = document.getElementById('s' + k).getBoundingClientRect().top; return y >= 0 && y < innerHeight / 2; }, n);
  const heard = x => x.received.filter(m => !m.realtimeInput).length;
  await at(2); await sleep(1000); assert.equal(await back(), null, '就在上課的那一節，不用按鈕');
  // 還沒有標示就捲走：不會換節、不會送訊息給家教，有按鈕可以回來，手機寬度也按得到
  const quietN = heard(c2), goBack = () => v.eval(() => document.querySelector('.tv-back').click());
  for (const w of [1440, 390]) {
    await v.view(w, 'light'); await browse(2); await browse(3); await backIs(2);
    assert.deepEqual(await v.eval(() => { const r = document.querySelector('.tv-back').getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return [e.className.includes('tv-back'), r.left >= 0 && r.right <= innerWidth]; }), [true, true], '按鈕被蓋住或超出畫面');
    await v.shot(`back-${w}`); await goBack(); await at(2); await sleep(1000); assert.equal(await back(), null);
  }
  await v.view(1440, 'light'); assert.equal(heard(c2), quietN, '捲動不能送東西給家教'); assert.equal(mock.log.conns.length, before + 2); assert.equal(await sec(3), false);
  // 有標示時，回到標示的地方
  // 在面板裡捲對話不算捲走正文，標示時正文照樣跟過去
  await v.eval(() => { document.querySelector('.tv-body').dispatchEvent(new WheelEvent('wheel', { bubbles: true })); document.getElementById('s3').scrollIntoView({ behavior: 'instant' }); });
  c2.call('point_at', { block: 2 }); await v.until('標示捲進畫面', () => { const r = document.querySelector('#s2 .tv-now')?.getBoundingClientRect(); return !!r && r.top < innerHeight && r.bottom > 64; }); await browse(3); await backIs(2); await goBack();
  await v.until('回到標示', () => { const r = document.querySelector('#s2 .tv-now').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 64; });
  // 正在看別處時家教換節：畫面不動，按鈕改指新的那一節
  await sleep(1000); await browse(1); await sleep(200); const y = await v.eval(() => scrollY);
  c2.send({ serverContent: { inputTranscription: { text: '這一節跳過，進下一節' } } }); c2.call('next_section', { skip: true }); c2.turn();
  await v.until('第 3 節', () => document.querySelector('.tv-body').textContent.includes('第 3 節：'));
  assert.equal(await v.eval(() => document.querySelectorAll('.tv .tq-opt:not(:disabled)').length), 0, '跳過的題目還能按'); await asking(v, null);
  await backIs(3); await sleep(500); assert.equal(await v.eval(() => scrollY), y, '換節搶了畫面'); await goBack(); await at(3);
  // 題目還沒答就下課，標示也要收掉
  for (let i = 0; i < 100 && !mock.log.conns[before + 2]?.received.some(m => m.clientContent); i++) await sleep(80);
  mock.log.conns[before + 2].call('show_question', { kind: 'probe' }); await nextQ(v, 's3-probe'); await asking(v, 's3-probe');
  await browse(1); await backIs(3); await v.click('[data-do=stop]'); await v.until('下課', () => !!document.querySelector('.tv .tk-b')); await sleep(300); assert.equal(await back(), null, '下課後按鈕要收掉'); await asking(v, null); ok('正在等作答的題目有醒目標示，作答、換題、換節、下課後消失');
  ok('捲走後可以回到目前上課位置，換節不搶畫面');
  assert.deepEqual(v.problems, []); mockOpts.manual = false; ok('上完一節會停下來等，按「進入下一節」或口頭說了才換節'); ok('工具呼叫變成文字時，確認題照樣出現，標籤不顯示'); ok('家教沒有標示時，由程式標出正在講的地方；家教自己標的優先');

  // 兩段用不同的裝置，可以同時跑。選擇題：對、錯、一對一錯都能重答；清掉的作答同步後不會跑回來
  mockOpts.manual = true; await Promise.all([controls({ device, url, mock, nextQ, bank }), redo({ device, url, base, lesson, bank })]); mockOpts.manual = false;
  ok('隨時可以跳過本節；喇叭也能打開直接插話；說「進下一節」就換；最後一節引導按結束'); ok('選擇題不管對錯都能重新作答，清除會同步到其他裝置');

  // 事後塞進來的 inline script 不會執行
  const x = await A(); await x.go(url); await x.eval(() => { const s = document.createElement('script'); s.textContent = 'window.HACKED=1'; document.body.append(s); });
  assert.equal(await x.eval(() => window.HACKED === undefined), true);
  assert.equal(await x.eval(() => fetch('https://example.com/?steal').then(() => 'sent', () => 'blocked')), 'blocked');
  assert.ok(x.problems.length && x.problems.every(m => /Content Security Policy|violates/.test(m)), x.problems.join('\n')); ok('CSP 擋下外加的 script 和其他網站的連線');

  for (const f of [...files.keys()].filter(f => /^codeviz\/.*intro\.html$/.test(f)).slice(0, 1)) { await p.go(`${base}/${f}`); await p.view(390, 'light'); await p.shot('codeviz-390'); assert.equal(await p.eval(() => document.documentElement.scrollWidth <= innerWidth), true); }

  // 每一頁都打得開，沒有錯誤
  const all = [...files.keys()].filter(f => f.endsWith('.html') && f !== '404.html'), bad = [];
  await Promise.all(Array.from({ length: 6 }, async () => { const t = await A(); for (let f; (f = all.pop());) { await t.go(`${base}/${f}`); await sleep(60); if (!await t.eval(() => !!document.querySelector('a[href="/"]')?.offsetParent)) bad.push(`${f}：看不到回首頁的連結`); if (!await t.eval(() => !!document.querySelector('a[href="/LICENSE.txt"]')?.checkVisibility())) bad.push(`${f}：看不到授權說明`); if (t.problems.length) bad.push(`${f}：${t.problems.splice(0).join(' / ')}`); } }));
  assert.deepEqual(bad, []); ok('全部頁面打得開，沒有 CSP 或程式錯誤');
  assert.deepEqual([...p.problems, ...q.problems], []);

  // 還沒填 client ID 的版本：說明還沒開放，不載入 Google 的程式，其他功能照常
  fs.writeFileSync(conf, fs.readFileSync(conf, 'utf8').replace('e2e.apps.googleusercontent.com', ''));
  const n = google.log.length, z = await A();
  for (let i = 0; i < 20; i++) { await z.go(`${base}/settings.html`); await sleep(250); if (await z.eval(() => /還沒開放/.test(document.querySelector('#sync-state').textContent))) break; }
  assert.deepEqual(await z.eval(() => [/還沒開放/.test(document.querySelector('#sync-state').textContent), document.querySelector('#sync').hidden, !!document.querySelector('.tk'), !!document.querySelector('script[src*="gsi"]')]), [true, true, true, false]);
  assert.deepEqual(z.problems, []); assert.ok(google.log.slice(n).length <= 1); await look(z, 'no-client-id'); ok('沒有 client ID 時說明還沒開放，不擋其他功能');
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(async () => { for (const f of cleanup.reverse()) f(); await sleep(500); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(); });
