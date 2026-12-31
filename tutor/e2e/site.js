#!/usr/bin/env node
// 用真的 Chrome 走一遍網頁版。Google（Gemini、登入、Drive）全部是假的，跑在這台電腦上；
// Chrome 用 DNS 對應連過來，所以頁面的網址和 CSP 都和正式版一樣，也不會有任何請求送到外面。
//   node tutor/e2e/site.js [--wrangler <wrangler 執行檔>] [--shots <資料夾>] [--only journey,talk,controls,redo,phone,resize,follow,writeback,rank,pages,live]
// 沒給 --wrangler 時用內建的簡單伺服器；給了就用 wrangler dev（Cloudflare 的本機 runtime），並多跑 live 段（tools/check-live.js）。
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
const { checkLive } = require('../../tools/check-live');
const { startMock } = require('../mock/live');
const { createServer } = require('../server');
const { listLessons, loadBank } = require('../lib/bank');

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const KEY = 'fake-e2e-key-0123456789abcdef', tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zt-e2e-')), shots = arg('--shots');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cleanup = [];
if (shots) fs.mkdirSync(shots, { recursive: true });

/* 假的 Google */
const FAKE_GIS = `window.google={accounts:{id:{initialize:o=>{window.E2E_GSI=o},renderButton:e=>{const b=document.createElement('button');b.id='gsi';b.textContent='使用 Google 帳號繼續';b.style.height='40px';b.onclick=()=>window.E2E_GSI.callback({credential:window.E2E_ID});e.append(b)}},oauth2:{hasGrantedAllScopes:()=>true,revoke:(t,f)=>f({successful:true}),initTokenClient:c=>({requestAccessToken:()=>setTimeout(()=>c.callback({access_token:'tok-'+(window.E2E_ACCOUNT||'a'),expires_in:3600,scope:c.scope}),20)})}}};`;
async function startGoogle(mock, name = 'main') {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=e2e', '-keyout', `${tmp}/${name}-k.pem`, '-out', `${tmp}/${name}-c.pem`], { stdio: 'ignore' });
  const files = new Map(), log = [], mockPort = Number(new URL(mock.httpBase).port); let n = 0;
  const server = https.createServer({ key: fs.readFileSync(`${tmp}/${name}-k.pem`), cert: fs.readFileSync(`${tmp}/${name}-c.pem`) }, async (req, res) => {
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
    const conf = JSON.parse(fs.readFileSync(path.join(__dirname, '../../wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
    fs.writeFileSync(`${tmp}/wrangler.jsonc`, JSON.stringify({ ...conf, assets: { ...conf.assets, directory: dist } }));
    for (const d of ['worker', 'tutor/web']) fs.cpSync(path.join(__dirname, '../..', d), `${tmp}/${d}`, { recursive: true }); // 設定裡的路徑是相對的
    execFileSync(wrangler, ['d1', 'migrations', 'apply', conf.d1_databases[0].database_name, '--local', '--config', `${tmp}/wrangler.jsonc`], { cwd: tmp, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' }, stdio: 'ignore' });
    const p = spawn(wrangler, ['dev', '--config', `${tmp}/wrangler.jsonc`, '--port', String(port), '--ip', '127.0.0.1'], { cwd: tmp, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' }, stdio: 'ignore', detached: true });
    cleanup.push(() => { try { process.kill(-p.pid); } catch { /* 已經停了 */ } });
  } else {
    const rules = fs.readFileSync(`${dist}/_headers`, 'utf8').trim().split('\n\n').map(b => { const [at, ...ls] = b.split('\n'); return [at.replace('*', ''), ls.map(l => { const i = l.indexOf(':'); return [l.slice(2, i), l.slice(i + 1).trim()]; })]; });
    const head = p => Object.fromEntries(rules.filter(([at]) => p.startsWith(at)).flatMap(([, h]) => h));
    const TYPE = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
    const api = require('../test/fake-d1').fakeWorker(); // 每堂課的人數和排名
    const s = http.createServer(async (req, res) => {
      if (await api(req, res)) return;
      const u = new URL(req.url, base); let f = path.join(dist, u.pathname.endsWith('/') ? `${u.pathname}index.html` : u.pathname);
      if (!fs.existsSync(f)) f += '.html';
      const ok = f.startsWith(dist) && fs.existsSync(f); res.writeHead(ok ? 200 : 404, { ...head(u.pathname), 'content-type': TYPE[path.extname(f)] || 'text/plain' }); res.end(ok ? fs.readFileSync(f) : '');
    });
    await new Promise(r => s.listen(port, '127.0.0.1', r)); cleanup.push(() => { s.closeAllConnections(); s.close(); });
  }
  for (let i = 0; ; i++) { if (await fetch(base).then(r => r.ok, () => false)) return base; if (i > 60) throw new Error('網站沒有啟動'); await sleep(500); }
}

/* Chrome */
async function startChrome(googlePort, name = 'main') {
  const map = ['generativelanguage.googleapis.com', 'www.googleapis.com', 'accounts.google.com', 'oauth2.googleapis.com'].map(h => `MAP ${h}:443 127.0.0.1:${googlePort}`);
  const p = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${tmp}/chrome-${name}`, '--no-first-run', '--disable-backgrounding-occluded-windows', // 被蓋住的視窗會停掉平滑捲動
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
      if (name !== 'tour') await c('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('zt-tour', '1'); } catch {}" }); // 其他段落都當成看過使用導覽
      const page = {
        problems, accept: true, close: () => cdp('Target.closeTarget', { targetId }),
        async go(to) { const done = new Promise(r => { loaded = r; }); await c('Page.navigate', { url: to }); await done; },
        async reload() { const done = new Promise(r => { loaded = r; }); await c('Page.reload'); await done; },
        async eval(f, ...a) { const r = await c('Runtime.evaluate', { expression: typeof f === 'string' ? f : `(${f})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; },
        async until(what, f, ...a) { for (let i = 0; i < 150; i++) { if (await page.eval(f, ...a)) return; await sleep(80); } throw new Error(`等不到：${what}\n${await page.eval(() => document.querySelector('.tv,main')?.innerText.slice(0, 800))}\n${problems.join('\n')}`); },
        /** 收在「⋯」裡的，先打開「⋯」 */
        async click(sel) { await page.until(`可以按 ${sel}`, s => { const e = document.querySelector(s); if (e && !e.hidden && e.closest('.tv-menu[hidden]')) document.querySelector('[data-do=more]').click(); return !!e && !e.disabled && e.offsetParent !== null; }, sel); await page.eval(s => document.querySelector(s).click(), sel); },
        async view(width, theme, height = 900) { await c('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 }); await c('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] }); await sleep(120); },
        /** 按住拖曳時的 mouseMoved，clickCount 給 0 */
        mouse: (type, x, y, clickCount = 1) => c('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && clickCount ? 'none' : 'left', buttons: type === 'mousePressed' || clickCount === 0 ? 1 : 0, clickCount }),
        wheel: (x, y, deltaY) => c('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY }),
        async key(key) { for (const type of ['keyDown', 'keyUp']) await c('Input.dispatchKeyEvent', { type, key, code: key }); },
        /** 這一頁之後連不到符合的網址；空陣列就恢復 */
        async block(urls) { await c('Network.enable'); await c('Network.setBlockedURLs', { urls }); },
        async preload(source) { await c('Page.addScriptToEvaluateOnNewDocument', { source }); },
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

/** 等這一題可以作答 */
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

async function controls({ url, bank }) {
  const { device, mock } = await world('controls');
  const d = await device(), v = await d(); await v.go(`${url}?tutor`); await v.until('key 表單', () => !!document.querySelector('.tv .tk'));
  await v.eval(k => { document.querySelector('#tk-key').value = k; }, KEY); await v.click('.tk .tq-btn.main');
  const base = mock.log.conns.length, conn = async n => { for (let i = 0; i < 100 && !mock.log.conns[base + n]?.received.some(m => m.clientContent); i++) await sleep(80); return mock.log.conns[base + n]; };
  const seen = () => v.eval(() => Object.fromEntries([...document.querySelectorAll('.tv [data-do]')].map(e => [e.dataset.do, !e.hidden]))); // 收在「⋯」裡的也算有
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
  ok('隨時可以跳過本節；喇叭也能打開直接插話；說「進下一節」就換；最後一節引導按結束');
}

/** 另一組假的 Google 和 Chrome，可以和主流程同時跑，不會搶到對方的連線 */
async function world(name, opts = { manual: true }) {
  const mock = await startMock(opts); cleanup.push(() => mock.close());
  const google = await startGoogle(mock, name), device = await startChrome(google.port, name);
  const conn = async n => { for (let i = 0; i < 100 && !mock.log.conns[n]?.received.some(m => m.clientContent); i++) await sleep(80); return mock.log.conns[n]; };
  const enter = async (p, url) => { await p.go(`${url}?tutor`); await p.until('key 表單', () => !!document.querySelector('.tv .tk')); };
  const useKey = async p => { await p.eval(k => { document.querySelector('#tk-key').value = k; }, KEY); await p.click('.tk .tq-btn.main'); };
  return { mock, google, device, conn, enter, useKey };
}
const keyOf = (q, right = true) => 'ABCD'[q.options.findIndex(o => !!o.correct === right)];
const LESSON = '這一節的重點是這樣。'.repeat(8);

/** 手機直放和橫放：每個狀態的控制項都按得到、排成一排、只有一顆實心按鈕；等作答時面板增高 */
async function phone({ url, bank }) {
  const { device, conn, enter, useKey } = await world('phone'), p = await (await device())();
  const SIZES = [[390, 664], [844, 390]], pose = ([w, h], theme = 'light') => p.view(w, theme, h);
  const check = async (name, { row = true, typing = false, menu = false } = {}) => {
    for (const size of SIZES) {
      await pose(size); await sleep(200);
      const r = await p.eval(() => {
        const vis = e => e.checkVisibility(), bad = [], all = [...document.querySelectorAll('.tv button, .tv select, .tv input, .tv a.tq-btn, .tv-open')].filter(e => vis(e) && !e.closest('.tv-body'));
        for (const e of all) {
          const hit = e.closest('label') || e, b = hit.getBoundingClientRect(), at = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
          if (b.height < 40 || b.width < 40 || b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight || !(at === hit || hit.contains(at))) bad.push(`${e.dataset.do || e.className || e.tagName} ${JSON.stringify(b)}`);
        }
        const bar = [...document.querySelectorAll('.tv-ft')].at(-1), mids = [...bar.children].filter(vis).map(e => { const b = e.getBoundingClientRect(); return Math.round(b.y + b.height / 2); });
        const t = document.querySelector('.tv').getBoundingClientRect();
        return { bad, rows: new Set(mids).size, main: [...document.querySelectorAll('.tq-btn.main')].filter(e => vis(e) && !e.closest('article')).map(e => e.textContent), overflow: document.documentElement.scrollWidth - innerWidth, panel: [t.left, t.top, innerWidth - t.right, innerHeight - t.bottom], h: t.height, say: vis(document.querySelector('.tv-say')), menu: vis(document.querySelector('.tv-menu')), pad: getComputedStyle(document.body).paddingBottom };
      });
      const at = `${name} ${size}：${JSON.stringify(r)}`; await p.shot(`phone-${name}-${size[0]}`);
      assert.deepEqual([r.bad, r.overflow, r.say, r.menu], [[], 0, typing, menu], at); assert.ok(r.main.length <= 1, at); if (row) assert.equal(r.rows, 1, at);
      if (size[0] === 844) { assert.deepEqual([r.panel[1], r.panel[2], r.panel[3], r.pad], [0, 0, 0, '0px'], at); assert.ok(r.panel[0] > 400, at); } else assert.ok(r.h <= 664 * 0.65 + 1, at);
      check.last = { ...check.last, [size[0]]: r };
    }
    return check.last;
  };
  /** 目前這一題露出幾個完整的選項 */
  const asking = async (name, opt) => {
    await check(name, opt);
    for (const size of SIZES) { await pose(size); await sleep(200); const n = await p.eval(() => { const b = document.querySelector('.tv-body').getBoundingClientRect(); return [...document.querySelectorAll('.tv .tq-opt:not(:disabled)')].filter(e => { const r = e.getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= b.bottom + 1; }).length; }); assert.ok(n >= 2, `${name} ${size} 只看得到 ${n} 個選項`); }
  };
  const mains = r => [r[390].main, r[844].main];
  await pose(SIZES[0]); await enter(p, url); await sleep(200); assert.equal(await p.eval(() => { const b = document.querySelector('.tv-body').getBoundingClientRect(), i = document.querySelector('#tk-key').getBoundingClientRect(); return i.top >= b.top && i.bottom <= b.bottom; }), true, '一打開就要看得到 key 的輸入框'); await check('key'); await useKey(p); assert.deepEqual(mains(await check('idle')), [['開始'], ['開始']]);
  await p.click('[data-do=start]'); let c = await conn(0); c.call('show_question', { kind: 'probe' }); await nextQ(p, 's1-probe'); await asking('ask-probe');
  // 題庫裡每一題換進來量：不管題目多長，都至少看得到兩個選項
  const qs = listLessons().flatMap(l => loadBank(l.id).sections.flatMap(s => [s.probe, ...s.confirm]).map(q => ({ id: `${l.id} ${q.id}`, q: q.q, o: q.options.map(o => o.text) })));
  for (const size of SIZES) {
    await pose(size);
    const short = await p.eval(qs => {
      const el = document.querySelector('.tv .tq:has(.tq-opt:not(:disabled))'), box = document.querySelector('.tv-body'), keep = el.innerHTML, fmt = window.TUTOR_LOCAL.fmt, out = [];
      for (const { id, q, o } of qs) {
        el.querySelector('.tq-q').innerHTML = fmt(q); el.querySelectorAll('.tq-opt').forEach((e, i) => { e.lastElementChild.innerHTML = fmt(o[i]); });
        box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - 8;
        const b = box.getBoundingClientRect(), n = [...el.querySelectorAll('.tq-opt')].filter(e => e.getBoundingClientRect().bottom <= b.bottom + 1).length;
        if (n < 2) out.push(`${id}（${n}）`);
      }
      // 事件綁在原本的按鈕上，所以把字換回去，不換掉元素
      const t = document.createElement('div'); t.innerHTML = keep; el.querySelector('.tq-q').innerHTML = t.querySelector('.tq-q').innerHTML; el.querySelectorAll('.tq-opt').forEach((e, i) => { e.lastElementChild.innerHTML = t.querySelectorAll('.tq-opt')[i].lastElementChild.innerHTML; });
      return out;
    }, qs);
    assert.deepEqual(short, [], `${size}：${short.length}/${qs.length} 題露不出兩個選項`);
  }
  const askH = check.last[390].h; await pose(SIZES[0]);
  await p.click('[data-do=more]'); await check('menu', { menu: true }); await p.click('[data-do=more]');
  await p.click('[data-do=type]'); await check('typing', { typing: true }); assert.equal(await p.eval(() => document.activeElement.closest('.tv-say') !== null), true);
  await p.eval(() => { document.querySelector('.tv-say input').value = '我想一下'; }); await p.click('.tv-say button'); await check('typed');
  await p.click('.tv [data-qid="s1-probe"] [data-k="A"]');
  for (let i = 0; i < 100 && !JSON.stringify(c.received).includes('判定結果'); i++) await sleep(50); // 判定會把講解字數歸零，要等它回來才開講
  c.speak(LESSON); c.turn(); const after = await check('answered');
  assert.ok(askH > 664 * 0.5 + 1 && after[390].h <= 664 * 0.5 + 1, `面板高度 ${askH} → ${after[390].h}`);
  const [q1] = bank.sections[0].confirm;
  c.call('show_question', { kind: 'confirm' }); await nextQ(p, q1.id); await asking('ask-confirm'); await p.click(`.tv [data-qid="${q1.id}"] [data-k="${keyOf(q1)}"]`);
  // 上完了，家教還在講：「進入下一節」是主要按鈕，「我要插話」也按得到
  c.speak(`對。${LESSON}`); c.turn(); await p.until('進入下一節', () => !document.querySelector('[data-do=next]').hidden);
  for (let i = 0; i < 120; i++) c.speak(''); await p.until('我要插話', () => !document.querySelector('[data-do=hush]').hidden); assert.deepEqual(mains(await check('next-talking')), [['進入下一節'], ['進入下一節']]);
  await p.click('[data-do=hush]'); c.turn(); await p.click('[data-do=pause]'); assert.deepEqual(mains(await check('paused')), [['繼續'], ['繼續']]);
  await p.click('.tv-x'); await sleep(100); for (const size of SIZES) { await pose(size); assert.equal(await p.eval(() => { const e = document.querySelector('.tv-open'), b = e.getBoundingClientRect(); return b.right <= innerWidth && b.bottom <= innerHeight && document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) === e; }), true); }
  await p.eval(() => document.querySelector('.tv-open').click()); await p.click('[data-do=next]'); c = await conn(1);
  // 跳到最後一節，上完後「結束並存筆記」在外面
  await p.click('[data-do=skip]'); c = await conn(2); const last = bank.sections.at(-1).confirm[0];
  c.call('show_question', { kind: 'probe' }); await nextQ(p, 's3-probe'); await p.click('.tv [data-qid="s3-probe"] [data-k="A"]'); c.speak(LESSON); c.turn();
  c.call('show_question', { kind: 'confirm' }); await nextQ(p, last.id); await p.click(`.tv [data-qid="${last.id}"] [data-k="${keyOf(last)}"]`); c.speak(LESSON); c.turn(); await p.until('結束變成主要按鈕', () => document.querySelector('[data-do=stop]').classList.contains('main'));
  assert.deepEqual(mains(await check('last')), [['結束並存筆記'], ['結束並存筆記']]);
  await p.click('[data-do=stop]'); await p.until('下課', () => !!document.querySelector('.tv .tk-b')); await check('ended');
  assert.deepEqual(p.problems, []);
  ok('手機直放和橫放：控制項都按得到、排成一排、只有一顆實心按鈕，每一題至少露出兩個選項');
}

/** 桌面拖曳面板左緣：正文讓位、邊界、鍵盤、記住寬度；手機不受影響 */
async function resize({ url }) {
  const { device, enter, useKey, conn } = await world('resize'), dev = await device(), p = await dev();
  await p.view(1440, 'light'); await enter(p, url);
  const at = () => p.eval(() => {
    const t = document.querySelector('.tv').getBoundingClientRect(), g = document.querySelector('.tv-rz'), a = document.querySelector('article').getBoundingClientRect(), vis = s => document.querySelector(s).checkVisibility();
    return { w: t.width, left: t.left, top: t.top, pad: parseFloat(getComputedStyle(document.body).paddingRight), aria: ['now', 'min', 'max'].map(k => +g.getAttribute(`aria-value${k}`)), text: g.getAttribute('aria-valuetext'), grip: vis('.tv-rz'), toc: vis('nav.toc'), gap: t.left - a.right, saved: localStorage.getItem('zt-panel-w'), over: document.documentElement.scrollWidth - document.documentElement.clientWidth, drag: document.body.classList.contains('tv-drag') };
  });
  const is = async (w, saved, what) => { const r = await at(); assert.deepEqual([r.w, r.pad, r.aria[0], r.text, r.saved, r.over, r.drag], [w, w, w, `${w} 像素`, saved, 0, false], `${what}：${JSON.stringify(r)}`); assert.ok(r.gap >= 0, `${what}：面板蓋住正文`); return r; };
  const dragTo = async x => { const { left } = await at(); await p.mouse('mouseMoved', left, 300); await p.mouse('mousePressed', left, 300); for (const f of [0.3, 0.7, 1]) await p.mouse('mouseMoved', left + (x - left) * f, 320, 0); await p.mouse('mouseReleased', x, 320); await sleep(60); };

  let r = await is(400, null, '預設'); assert.deepEqual([r.aria, r.toc, r.grip], [[400, 320, 720], true, true]);
  await p.eval(() => document.querySelector('#s2').scrollIntoView({ behavior: 'instant' })); await sleep(100);
  const place = () => p.eval(() => [...document.querySelectorAll('article h2, article p, article pre, article figure')].findIndex(e => !e.closest('.tq') && e.getBoundingClientRect().top >= 56));
  const where = await place(), y = i => p.eval(k => document.querySelectorAll('article h2, article p, article pre, article figure')[k].getBoundingClientRect().top, i), y0 = await y(where);
  await dragTo(1440 - 560); r = await is(560, '560', '拖寬'); assert.equal(r.toc, false); assert.ok(Math.abs(await y(where) - y0) <= 2, '正在看的段落跑掉了'); await p.shot('resize-560');
  await dragTo(100); await is(720, '720', '超過最大'); await look(p, 'resize-max');
  await is(720, '720', '看過其他視窗寬度後恢復');
  await dragTo(1435); await is(320, '320', '低於最小'); await look(p, 'resize-min');
  ok('拖曳：正文同步讓位、停在 320 和 720、讀者看的段落不跑掉');

  await p.eval(() => document.querySelector('.tv-rz').focus());
  await p.key('ArrowLeft'); await is(340, '340', '←'); await p.key('ArrowRight'); await is(320, '320', '→');
  await p.key('End'); await is(720, '720', 'End'); await p.key('Home'); await is(320, '320', 'Home');
  await dragTo(1440 - 500); await p.reload(); await p.until('面板', () => !!document.querySelector('.tv:not([hidden])')); await is(500, '500', '重新整理');
  await p.click('.tv-x'); assert.equal((await at()).pad, 0); await p.eval(() => document.querySelector('.tv-open').click()); await is(500, '500', '收起再打開');
  ok('鍵盤 ←→ Home End；重新整理、收起再打開都記得寬度');

  // 視窗變窄只是暫時縮小，不改掉選好的寬度；再拖到底也一樣
  await p.view(900, 'light'); await is(420, '500', '900px'); await dragTo(10); await is(420, '500', '900px 拖到底');
  await p.view(1440, 'light'); await is(500, '500', '視窗恢復');
  for (const [w, h] of [[390, 664], [844, 390], [932, 430]]) {
    await p.view(w, 'light', h); r = await at(); assert.equal(r.grip, false); assert.equal(r.over, 0); await p.shot(`resize-phone-${w}`);
    assert.equal(r.w, w === 390 ? 390 : 400, `手機 ${w}：${JSON.stringify(r)}`); assert.equal(r.pad, w === 390 ? 0 : 400);
  }
  await p.view(1440, 'light'); const { left } = await at();
  for (const n of [1, 2]) { await p.mouse('mousePressed', left, 300, n); await p.mouse('mouseReleased', left, 300, n); }
  await sleep(60); await is(400, null, '按兩下還原');
  await p.eval(() => localStorage.setItem('zt-panel-w', 'abc')); await p.reload(); await p.until('面板', () => !!document.querySelector('.tv:not([hidden])')); await is(400, 'abc', '存壞的值');
  ok('手機直放、橫放不受影響；按兩下還原；存壞的值當成沒存');

  // 上課中有題目在等：最窄和最寬都看得到題目開頭，控制項沒有超出面板
  await useKey(p); await p.click('[data-do=start]'); (await conn(0)).call('show_question', { kind: 'probe' }); await nextQ(p, 's1-probe');
  for (const [name, x, w] of [['min', 1435, 320], ['max', 100, 720]]) {
    await dragTo(x); await is(w, String(w), `上課中 ${name}`); await sleep(100);
    const bad = await p.eval(() => { const t = document.querySelector('.tv').getBoundingClientRect(), b = document.querySelector('.tv-body').getBoundingClientRect(), q = document.querySelector('.tv .tq-now').getBoundingClientRect(); return [...document.querySelectorAll('.tv button, .tv input')].filter(e => e.checkVisibility()).filter(e => { const r = e.getBoundingClientRect(); return r.left < t.left || r.right > t.right; }).map(e => e.textContent).concat(q.top < b.top - 1 || q.bottom > b.bottom + 1 ? ['看不到「目前作答」'] : []); });
    assert.deepEqual(bad, [], `上課中 ${name}`); await p.shot(`resize-ask-${name}`);
  }
  ok('上課中有題目在等時，最窄和最寬都放得下'); assert.deepEqual(p.problems, []);
}

/** 對話區跟著新內容捲；讀者往上捲就停，捲回底部、按「回到最新」或自己送出東西才恢復 */
async function follow({ url, bank }) {
  const { device, conn, enter, useKey } = await world('follow'), p = await (await device())(); await p.view(1440, 'light'); await enter(p, url); await useKey(p);
  const at = () => p.eval(() => { const b = document.querySelector('.tv-body'); return { top: b.scrollTop, gap: b.scrollHeight - b.scrollTop - b.clientHeight, more: !!document.querySelector('.tv-new button')?.checkVisibility() }; });
  const has = t => p.until(t, s => document.querySelector('.tv-body').textContent.includes(s), t);
  let c, n = 0;
  /** 家教一小段一小段講，講完等畫面穩定 */
  const stream = async (turns = 1) => { const end = `第${++n}段講完`; for (let i = 0; i < turns; i++) { for (const s of `${LESSON}${i === turns - 1 ? end : ''}`.match(/[\s\S]{1,12}/g)) c.speak(s); c.turn(); } await has(end); await sleep(150); return at(); };
  /** 真的滾輪；直接設定位置時也會送出 scroll 事件 */
  const wheel = async dy => { const [x, y] = await p.eval(() => { const b = document.querySelector('.tv-body').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }); await p.wheel(x, y, dy); await sleep(300); return at(); };
  const gapTo = async g => { await p.eval(g => { const b = document.querySelector('.tv-body'); b.scrollTop = b.scrollHeight - b.clientHeight - g; }, g); await sleep(400); return at(); }; // 等「正在往上捲」的 250ms 過去
  const bottom = (r, what) => assert.ok(r.gap <= 1 && !r.more, `${what}：${JSON.stringify(r)}`);
  /** 內容變多，但位置沒動，而且有按鈕 */
  const stay = (from, r, what) => { assert.ok(Math.abs(r.top - from.top) <= 1 && r.gap > from.gap, `${what}被拉走：${JSON.stringify([from, r])}`); assert.equal(r.more, true, `${what}要有「回到最新」`); };

  await p.click('[data-do=start]'); c = await conn(0); c.call('show_question', { kind: 'probe' }); await nextQ(p, 's1-probe'); await answer(p, 's1-probe', 'A');
  for (let i = 0; i < 100 && !JSON.stringify(c.received).includes('判定結果'); i++) await sleep(50);
  bottom(await stream(8), '預設跟隨');
  // 上滑：字幕和系統訊息都不拉回
  let up = await wheel(-300); assert.ok(up.gap > 24 && !up.more, `還沒有新內容時不用按鈕：${JSON.stringify(up)}`);
  let r = await stream(2); stay(up, r, '字幕'); up = r;
  await p.eval(() => document.querySelector('.tv-barge input').click()); await has('已允許直接插話'); await sleep(100); r = await at(); stay(up, r, '系統訊息'); await look(p, 'follow-paused');
  // 滑回底部：恢復
  r = await wheel(5000); bottom(r, '滑回底部'); bottom(await stream(2), '滑回底部後跟隨');
  // 門檻 24px
  await gapTo(20); bottom(await stream(), '離底 20px 還在跟隨'); up = await gapTo(40); r = await stream(); stay(up, r, '離底 40px 的字幕');
  // 慢慢往上捲，每次都不到 24px，字幕同時一直來：也要捲得上去
  await p.click('.tv-new button'); await sleep(100); for (let i = 0; i < 25; i++) { if (i % 3 === 0) c.speak('一邊捲一邊講。'); await p.eval(() => { document.querySelector('.tv-body').scrollTop -= 4; }); await sleep(40); }
  r = await at(); assert.ok(r.gap >= 90 && r.more, `慢慢往上捲被拉回：${JSON.stringify(r)}`); c.turn();
  // 按鈕
  await p.click('.tv-new button'); await sleep(100); bottom(await at(), '按「回到最新」'); assert.equal(await p.eval(() => document.activeElement.className), 'tv-body'); bottom(await stream(2), '按完後跟隨');
  ok('上滑後字幕和系統訊息不拉回；滑回底部或按「回到最新」恢復跟隨');

  // 打字送出：回到底部
  up = await wheel(-300); assert.ok(up.gap > 24); await p.eval(() => { document.querySelector('.tv-say input').value = '我想問一下'; document.querySelector('.tv-say button').click(); }); await has('我想問一下'); await sleep(100); bottom(await at(), '打字送出'); bottom(await stream(2), '打字後跟隨');
  // 往上看時出題也不搶；作答後回到底部
  const q = bank.sections[0].confirm[0]; up = await wheel(-300); c.call('show_question', { kind: 'confirm' }); await nextQ(p, q.id); await sleep(150); r = await at(); stay(up, r, '出題');
  await answer(p, q.id, keyOf(q)); await p.until('判定', i => /答對了/.test(document.querySelector(`.tv [data-qid="${i}"] .tq-out`).textContent), q.id); await sleep(150); bottom(await at(), '作答'); bottom(await stream(2), '作答後跟隨');
  // 自己按換節：回到底部。題目擺在開頭不算讀者捲走，口頭回答後照樣跟隨
  await wheel(-300); await p.click('[data-do=next]'); c = await conn(1); await has('第 2 節：'); await sleep(150); bottom(await at(), '換節');
  await p.view(844, 'light', 390); c.call('show_question', { kind: 'probe' }); await nextQ(p, 's2-probe'); await sleep(200); up = await at(); assert.ok(up.gap > 24, `題目要比對話區高，才測得到：${JSON.stringify(up)}`);
  r = await stream(); assert.ok(Math.abs(r.top - up.top) <= 1 && !r.more, `唸題目時要停在題目上：${JSON.stringify([up, r])}`);
  c.send({ serverContent: { inputTranscription: { text: '我覺得是第一個' } } }); await has('我覺得是第一個'); bottom(await stream(2), '口頭回答後跟隨');
  // 題目還沒作答，讀者自己捲到最底：跟著字幕
  await p.click('[data-do=skip]'); c = await conn(2); await has('第 3 節：'); c.call('show_question', { kind: 'probe' }); await nextQ(p, 's3-probe'); await stream(2);
  bottom(await wheel(5000), '題目未作答，捲到最底'); bottom(await stream(2), '題目未作答，捲到最底後跟隨');
  await p.view(1440, 'light');
  // 跟隨中拖窄面板或收起再打開，還是停在最底；往上看時收起再打開不恢復跟隨
  await p.eval(() => document.querySelector('.tv-rz').focus()); for (const k of ['Home', 'End']) { await p.key(k); await sleep(200); bottom(await at(), `面板寬度 ${k}`); }
  const reopen = async () => { await p.click('.tv-x'); await stream(); await p.eval(() => document.querySelector('.tv-open').click()); await sleep(200); return at(); };
  bottom(await reopen(), '收起再打開'); await wheel(-300); r = await reopen(); assert.ok(r.gap > 24 && r.more, `往上看時收起再打開：${JSON.stringify(r)}`);
  // 下課後再開課：從最新的看起
  await p.click('[data-do=stop]'); await p.until('下課', () => !!document.querySelector('.tv .tk-b')); await sleep(150); bottom(await at(), '下課'); await wheel(-300);
  await p.click('[data-do=start]'); c = await conn(3); await sleep(200); bottom(await at(), '開課'); bottom(await stream(8), '開課後跟隨');
  // 題目還沒作答，按「回到最新」：跟著字幕
  c.call('show_question', { kind: 'probe' }); await p.until('題目', () => !!document.querySelector('.tv .tq-opt:not(:disabled)')); await wheel(-300); r = await stream(2); assert.equal(r.more, true);
  await p.click('.tv-new button'); await sleep(100); bottom(await at(), '題目未作答，按「回到最新」'); bottom(await stream(2), '題目未作答，按「回到最新」後跟隨');
  assert.deepEqual(p.problems, []); ok('送出回答、換節、下課、開課都回到底部；往上看時出題不搶畫面');
}

/** 課堂作答寫回頁面：下課和重新整理後，頁面上的選擇題狀態都在 */
async function writeback({ url, base, lesson, bank }) {
  const { device, conn, enter, useKey } = await world('back'), p = await (await device())();
  const [a, b] = bank.sections, [a1, a2] = a.confirm, [b1, b2] = b.confirm, idx = (q, right) => q.options.findIndex(o => !!o.correct === right), unsure = q => q.options.findIndex(o => o.level === 'unsure');
  const store = k => p.eval(k => JSON.parse(localStorage.getItem(k) || '{}'), `tutor${k || ''}:${lesson.id}`), has = (what, want) => p.until(what, (k, w) => JSON.stringify(Object.entries(JSON.parse(localStorage.getItem(k) || '{}')).sort()) === w, `tutor:${lesson.id}`, JSON.stringify(Object.entries(want).sort()));
  /** 頁面上每一題的樣子：選了哪個、對或錯 */
  const page = () => p.eval(() => Object.fromEntries([...document.querySelectorAll('article .tq')].flatMap(t => { const e = t.querySelector('[aria-pressed]'); return e ? [[t.id.slice(2), `${e.dataset.i}${e.classList.contains('ok') ? ' ok' : e.classList.contains('no') ? ' no' : ''}`]] : []; })));
  const mark = n => p.eval(n => document.querySelector(`nav.toc a[data-s="${n}"] .tq-mark`)?.textContent || '', n);
  // 以前在頁面上作答過：第一題錯、第二題對
  await p.go(url); await p.click(`#q-${a1.id} [data-i="${idx(a1, false)}"]`); await p.click(`#q-${a1.id} .tq-btn.main`); await p.click(`#q-${a2.id} [data-i="${idx(a2, true)}"]`); assert.equal(await mark(1), '已確認');
  const homePage = async () => { await p.go(`${base}/`); await p.until('首頁進度', () => !!document.querySelector('li[data-bank] .st').textContent); };
  await homePage(); assert.deepEqual(await p.eval(() => [document.querySelector('li[data-bank] .st').textContent, document.querySelector('#go').textContent.slice(0, 2), document.querySelector('#go').getAttribute('href')]), [`選擇題 1/${bank.sections.length} 節`, '繼續', `/${lesson.page.replace(/\.html$/, '')}`], '只做選擇題，不自動打開家教');
  const far = listLessons()[5]; await p.go(`${base}/${far.page}`); await p.click('article .tq [data-i="0"]'); await homePage(); assert.ok((await p.eval(() => document.querySelector('#go').getAttribute('href'))) === `/${far.page.replace(/\.html$/, '')}`, '主要按鈕要指到最近學的那一回');
  // 上課：探底題口頭說不確定
  await enter(p, url); await useKey(p); await p.click('[data-do=start]'); let c = await conn(0);
  c.call('show_question', { kind: 'probe' }); await nextQ(p, a.probe.id); c.call('submit_answer', { question_id: a.probe.id, choice: 'unsure' });
  await has('不確定記到那個選項', { [a.probe.id]: unsure(a.probe), [a1.id]: idx(a1, false), [a2.id]: idx(a2, true) });
  // 第一題確認題：以這次為準，舊的第二題清掉，並留下刪除時間給同步用
  c.speak(LESSON); c.turn(); c.call('show_question', { kind: 'confirm' }); await nextQ(p, a1.id); const before = await store('-at'); await p.click(`.tv [data-qid="${a1.id}"] [data-k="${keyOf(a1, false)}"]`);
  await has('舊的第二題清掉', { [a.probe.id]: unsure(a.probe), [a1.id]: idx(a1, false) }); const times = await store('-at'); assert.ok(times[a1.id] > before[a1.id] && times[a2.id] > before[a2.id]);
  c.speak(LESSON); c.turn(); c.call('show_question', { kind: 'confirm' }); await nextQ(p, a2.id); c.call('submit_answer', { question_id: a2.id, choice: keyOf(a2, false) });
  const one = { [a.probe.id]: unsure(a.probe), [a1.id]: idx(a1, false), [a2.id]: idx(a2, false) }; await has('第二題', one);
  c.call('submit_answer', { question_id: a1.id, choice: keyOf(a1, false) }); await sleep(300); await has('重送舊的作答不能清掉第二題', one);
  c.speak(LESSON); c.turn(); await p.click('[data-do=next]'); c = await conn(1);
  // 第 2 節：確認題說不確定，頁面沒有這個選項，不寫；之後的第二題也沒有地方可以放
  c.call('show_question', { kind: 'probe' }); await nextQ(p, b.probe.id); await p.click(`.tv [data-qid="${b.probe.id}"] [data-k="B"]`); c.speak(LESSON); c.turn();
  c.call('show_question', { kind: 'confirm' }); await nextQ(p, b1.id); c.call('submit_answer', { question_id: b1.id, choice: 'unsure' }); c.speak(LESSON); c.turn();
  c.call('show_question', { kind: 'confirm' }); await nextQ(p, b2.id); await p.click(`.tv [data-qid="${b2.id}"] [data-k="${keyOf(b2)}"]`); await p.until('判定', i => /答對了/.test(document.querySelector(`.tv [data-qid="${i}"] .tq-out`).textContent), b2.id);
  const all = { ...one, [b.probe.id]: 1 }; await has('確認題不確定不寫', all);
  // 下課後頁面上看得到，重新整理也在
  await p.click('[data-do=stop]'); await p.until('下課', () => !!document.querySelector('.tv .tk-b')); const want = { [a.probe.id]: `${unsure(a.probe)}`, [a1.id]: `${idx(a1, false)} no`, [a2.id]: `${idx(a2, false)} no`, [b.probe.id]: '1' };
  const seen = async () => { assert.deepEqual([await page(), await mark(1), await mark(2)], [want, '待複習', '']); assert.equal(await p.eval(i => document.getElementById(`q-${i}`).checkVisibility(), a1.id), true); };
  await seen(); await p.eval(i => document.getElementById(`q-${i}`).scrollIntoView({ block: 'center', behavior: 'instant' }), a2.id); await p.shot('writeback'); await p.reload(); await seen();
  await p.click(`#q-${a1.id} [data-redo]`); await has('之後在頁面上重答，也以最近一次為準', { [a.probe.id]: unsure(a.probe), [b.probe.id]: 1 });
  await homePage(); const home = await p.eval(() => [document.querySelector('li[data-bank] .st').textContent, document.querySelector('#go').getAttribute('href')]); assert.match(home[0], /^語音課 1\/3 節，1 節待複習選擇題 0\/3 節$/); assert.equal(home[1], `/${lesson.page.replace(/\.html$/, '')}?tutor`); await look(p, 'home-both');
  assert.deepEqual(p.problems, []);
  // Claude Code 版：即時的作答記下來，重新連線後重播的不記
  const server = createServer({ key: '', model: 'x', lang: 'zh-Hant', voice: '', notesDir: fs.mkdtempSync(`${tmp}/notes-`), apiVersion: 'v1beta', httpBase: 'http://127.0.0.1:0', wsBase: 'ws://127.0.0.1:0' });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); cleanup.push(() => { server.closeAllConnections(); server.close(); });
  const local = `http://127.0.0.1:${server.address().port}`, call = (name, body) => fetch(`${local}/api/tutor/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
  const { id } = await call('start', { bank: lesson.id, section: 1, remote: true }), tool = (name, args) => call('tool', { id, name, args, said: 999 }); await tool('show_question', { kind: 'probe' });
  await p.preload("{const E=EventSource;window.EventSource=class extends E{constructor(...a){super(...a);window.ES=this}}}"); await p.go(`${local}/${lesson.page}?tutor=claude`); await nextQ(p, a.probe.id);
  await p.eval((b, r) => window.ES.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'answer', name: 'answer', bank: b, replay: true, result: r }) })), lesson.id, { question_id: a1.id, kind: 'confirm', choice: 'A', correct: false, why: '' }); await sleep(200); await has('重播不記', {});
  await tool('submit_answer', { question_id: a.probe.id, choice: 'A' }); await has('口頭作答記下來', { [a.probe.id]: 0 });
  await tool('show_question', { kind: 'confirm' }); await nextQ(p, a1.id); await p.click(`.tv [data-qid="${a1.id}"] [data-k="${keyOf(a1)}"]`); await has('點選也記下來', { [a.probe.id]: 0, [a1.id]: idx(a1, true) });
  // 往上看時，系統訊息不拉走畫面；開新的一課從最新的看起
  await p.until('判定', i => !!document.querySelector(`.tv [data-qid="${i}"]`)?.dataset.done, a1.id); await p.view(1440, 'light', 510); const box = () => p.eval(() => { const b = document.querySelector('.tv-body'); return [b.scrollTop, b.scrollHeight - b.clientHeight, !!document.querySelector('.tv-new button').checkVisibility()]; });
  await p.eval(() => { document.querySelector('.tv-body').scrollTop = 0; }); await sleep(400); assert.ok((await box())[1] > 24);
  await p.eval(b => window.ES.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'tool', name: 'next_section', bank: b, result: { finished: true } }) })), lesson.id); await sleep(100); { const [top, , more] = await box(); assert.deepEqual([top, more], [0, true]); }
  await call('start', { bank: lesson.id, section: 1, remote: true }); await p.until('新的一課', () => !document.querySelector('.tv-body').textContent.includes('這是最後一節')); await sleep(100); assert.equal((await box())[2], false, '開課後恢復跟隨'); await p.view(1440, 'light');
  assert.deepEqual(await p.eval(() => ['stop', 'more'].map(k => document.querySelector(`[data-do=${k}]`).checkVisibility())), [true, false], '這個模式只有一顆結束按鈕');
  ok('課堂作答寫回頁面，下課和重新整理後都在；重播的不記；首頁算進選擇題');
}

async function redo({ url, base, lesson, bank }) {
  const { device } = await world('redo');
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
  // 小結只有一個主要動作：還沒做完時沒有，有待複習就去複習，全過就到下一回；本章最後一回接下一章，全書最後一回沒有
  const f = await (await device())(), all = listLessons(), last = all.filter(l => l.ch === lesson.ch).at(-1), nextCh = all.find(l => l.ch === lesson.ch + 1), next = all.find(l => l.ch === lesson.ch && l.no === lesson.no + 1);
  const main = () => f.eval(() => [...document.querySelectorAll('.tq-sum .main')].map(a => [a.textContent, new URL(a.href).pathname.replace(/\.html$/, '') + new URL(a.href).hash])), clean = p => `/${p.replace(/\.html$/, '')}`;
  const doAll = async (b, wrong) => { for (const s of b.sections) await f.click(`#q-${s.confirm[0].id} [data-i="${at(s.confirm[0], s.n !== wrong)}"]`); };
  await f.go(url); assert.deepEqual(await main(), [], '還沒作答'); await f.click(`#q-${q1.id} [data-i="${at(q1, true)}"]`); assert.deepEqual(await main(), [], '還沒做完');
  await f.eval(() => { localStorage.clear(); localStorage.setItem('zt-tour', '1'); }); await f.go(url); await doAll(bank, 1); await f.click(`#q-${q1.id} .tq-btn.main`); await f.click(`#q-${q2.id} [data-i="${at(q2, false)}"]`);
  assert.deepEqual(await main(), [[`複習第 1 節：${bank.sections[0].title}`, `${clean(lesson.page)}#q-${q1.id}`]]);
  await f.click(`#q-${q2.id} [data-redo]`); await f.click(`#q-${q2.id} [data-i="${at(q2, true)}"]`); assert.deepEqual(await main(), [[`下一回：${next.title}`, clean(next.page)]]);
  for (const [w, theme] of [[1440, 'light'], [1440, 'dark'], [390, 'light'], [390, 'dark']]) {
    await f.view(w, theme); await f.eval(() => document.querySelector('.tq-sum').scrollIntoView({ block: 'center', behavior: 'instant' })); await f.shot(`recap-${w}-${theme}`);
    const s = await f.eval(() => ({ over: document.documentElement.scrollWidth - innerWidth, clear: document.querySelectorAll('.tq-sum button').length, small: [...document.querySelectorAll('.tq-sum .tq-btn')].filter(b => b.getBoundingClientRect().height < 40).length, marks: [...document.querySelectorAll('nav.toc > a .tq-mark')].filter(m => m.checkVisibility() && (m.getClientRects().length > 1 || parseFloat(getComputedStyle(m).fontSize) < 13)).length }));
    assert.deepEqual(s, { over: Math.min(0, s.over), clear: 1, small: 0, marks: 0 }, `${w} ${theme}`);
  }
  await f.view(1440, 'light'); await f.go(`${base}/${last.page}`); await doAll(loadBank(last.id)); { const [[text, to]] = await main(); assert.match(text, new RegExp(`^下一章：Ch${nextCh.ch}`)); assert.ok(to.startsWith(`/codestory/${nextCh.id.split('/')[0]}/`), to); }
  await f.go(`${base}/${all.at(-1).page}`); await doAll(loadBank(all.at(-1).id)); assert.deepEqual(await main(), [], '全書最後一回沒有下一步');
  // 首頁：總進度、只展開下一步那一章；讀者自己打開的章，按上一頁回來時不動
  await f.go(`${base}/`); await f.until('總進度', () => !document.querySelector('#total').hidden); assert.equal(await f.eval(() => document.querySelector('#total').textContent), `已完成 3 / ${all.length} 回`);
  const open = () => f.eval(() => [...document.querySelectorAll('.ch[open]')].map(d => d.contains([...d.querySelectorAll('li a')].find(a => a.getAttribute('href') === document.querySelector('#go').getAttribute('href')))));
  assert.deepEqual(await open(), [true]); await f.eval(() => { document.querySelectorAll('.ch')[9].open = true; dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); }); await sleep(300); assert.equal((await open()).length, 2);
  ok('小結的主要按鈕跟著作答走；首頁有總進度，只展開下一步那一章');

  assert.deepEqual([...r.problems, ...o.problems, ...f.problems], []);
  ok('選擇題不管對錯都能重新作答，清除會同步到其他裝置');
}

/** 模型出包、捲走再回來、換節由使用者決定 */
async function talk({ url, bank }) {
  const { mock, device } = await world('talk');
  // 家教把工具呼叫說成文字、使用者口頭回答探底題：確認題照樣出現，舊題收掉，標籤不顯示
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
  // 上課中頁面上的題目收起來，小結的「複習第 N 節」要帶到那一節，不能按了沒反應
  const y0 = await v.eval(() => scrollY); for (const nth of ['第一次', '捲回小結再']) {
  await sleep(400); // 等前一次捲動停住：緊接著按，Chrome 會丟掉新的平滑捲動
  await v.click('.tq-sum .main'); await v.until(`上課中${nth}按複習，捲到那一節`, () => location.hash === '#s1' && Math.abs(document.querySelector('#s1').getBoundingClientRect().top) < 120); // 平滑捲動約 1 秒
  await v.eval(() => document.querySelector('.tq-sum').scrollIntoView({ behavior: 'instant' })); }
  await v.eval(y => { history.replaceState(null, '', location.pathname + location.search); scrollTo(0, y); }, y0);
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
  assert.deepEqual(v.problems, []); ok('上完一節會停下來等，按「進入下一節」或口頭說了才換節'); ok('工具呼叫變成文字時，確認題照樣出現，標籤不顯示'); ok('家教沒有標示時，由程式標出正在講的地方；家教自己標的優先');
}

/** 測試用的 Google 登入憑證。內建伺服器在這個程序裡執行 worker/app.mjs，所以攔下它向 Google 拿公鑰的請求就好，簽章照樣會驗 */
async function fakeSignIn() {
  const { CLIENT_ID } = require('../../worker/site.mjs'), b64 = x => Buffer.from(x).toString('base64url'), alg = 'RSASSA-PKCS1-v1_5', real = globalThis.fetch;
  const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: alg, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...await crypto.subtle.exportKey('jwk', publicKey), kid: 'e2e' };
  globalThis.fetch = (url, ...a) => (url === 'https://www.googleapis.com/oauth2/v3/certs' ? Promise.resolve(Response.json({ keys: [jwk] })) : real(url, ...a));
  cleanup.push(() => { globalThis.fetch = real; });
  return async sub => {
    const n = Math.floor(Date.now() / 1000), text = `${b64(JSON.stringify({ alg: 'RS256', kid: 'e2e' }))}.${b64(JSON.stringify({ iss: 'https://accounts.google.com', aud: CLIENT_ID, sub, iat: n, exp: n + 3600 }))}`;
    return `${text}.${b64(new Uint8Array(await crypto.subtle.sign(alg, privateKey, new TextEncoder().encode(text))))}`;
  };
}

/** 每堂課的人數和學習排名：上過、上完、加入、改名、登出、換裝置、退出；統計連不上時教材照常 */
async function rank({ base }) {
  const lesson = listLessons().at(-1), bank = loadBank(lesson.id), url = `${base}/${lesson.page.replace(/\.html$/, '')}`; // 其他段落不碰這一回，人數才會剛好
  const { device } = await world('rank'), A = await device(), p = await A(), settings = `${base}/settings#rank`;
  const text = (q, sel) => q.eval(s => document.querySelector(s)?.innerText || '', sel), has = (q, sel, t) => q.until(`${sel} 有「${t}」`, (s, t) => !!document.querySelector(s)?.innerText.includes(t), sel, t);
  const finish = async q => { for (const s of bank.sections) await q.click(`#q-${s.confirm[0].id} [data-i="${s.confirm[0].options.findIndex(o => o.correct)}"]`); };
  // 統計連不上：人數和排名不出現，教材、作答和首頁進度照常
  const d = await (await device())(); await d.block(['*/api/*']); await d.go(url); await finish(d); await d.until('照樣判定', () => document.querySelectorAll('article .tq-opt.ok').length > 0);
  await d.go(settings); await has(d, '#rank-box', '排名暫時連不上'); await d.go(`${base}/`); await d.until('首頁進度', () => [...document.querySelectorAll('li[data-bank] .st')].at(-1).textContent !== ''); await sleep(500);
  assert.deepEqual(await d.eval(() => [document.querySelectorAll('.sc-card, .sc').length]), [0], '連不上時不能留下空的排名'); assert.deepEqual(d.problems.filter(m => !/Failed to load resource/.test(m)), []); await d.close();
  ok('統計連不上時，人數和排名不出現，教材和作答照常');

  await p.go(url); assert.equal(await p.eval(() => !!document.querySelector('.hero .sc')?.checkVisibility()), false, '沒有人上過時不顯示');
  // 選「不要」：不產生編號、不送，之後也不再問
  const no = await (await device())(), refused = () => no.eval(() => localStorage.getItem('study-count')); await no.go(url); await no.until('詢問', () => document.querySelectorAll('.sc-ask button').length === 2);
  await no.eval(() => [...document.querySelectorAll('.sc-ask button')].find(b => b.textContent === '不要').click()); await has(no, '.sc-ask', '好，不會算進去'); await finish(no); await sleep(2000); assert.equal(await refused(), '{"consent":"no"}');
  await no.go(url); await sleep(1000); assert.equal(await no.eval(() => !!document.querySelector('.sc-ask')), false, '選過不要就不再問'); assert.deepEqual((await (await fetch(`${base}/api/stats`)).json()).lessons, {}, '選不要就不能送'); assert.deepEqual(no.problems, []); await no.close();
  // 人數要先問。沒回答之前作答也不送、不記
  await p.until('詢問', () => document.querySelectorAll('.sc-ask button').length === 2); assert.equal(await p.eval(() => document.querySelector('.sc-ask a').getAttribute('href')), '/privacy'); await look(p, 'ask-count');
  await finish(p); await sleep(2000); assert.deepEqual(await p.eval(() => [localStorage.getItem('study-count'), document.querySelector('.hero .sc').hidden]), [null, true], '還沒同意就算了');
  await p.click('.sc-ask button'); await has(p, '.hero .sc', '這一回：1 人上過，1 人上完'); await has(p, '#recap', '想知道自己排第幾？');
  const to = await p.eval(() => document.querySelector('#recap .sc-now a').href); assert.equal(to, settings);
  await p.go(`${base}/`); await has(p, '.sc-card', '加入學習排名'); assert.equal(await p.eval(id => document.querySelector(`li[data-bank="${id}"] .sc`)?.textContent, lesson.id), '1 人上過，1 人上完'); assert.equal(await p.eval(() => document.querySelector('.sc-card a').href), settings); await look(p, 'rank-home-out');
  await p.go(to); await p.until('Google 登入按鈕', () => !!document.querySelector('#rank-box #gsi')); assert.equal(await p.eval(() => window.E2E_GSI.client_id), 'e2e.apps.googleusercontent.com'); await look(p, 'rank-out');
  if (arg('--wrangler')) { assert.deepEqual(p.problems, []); return ok('每堂課的人數和還沒加入的排名畫面（加入流程未測：wrangler 會向真的 Google 拿公鑰，用內建伺服器時才測）'); }

  const sign = await fakeSignIn(), as = async (q, sub) => { await q.until('Google 登入按鈕', () => !!document.querySelector('#rank-box #gsi')); const id = await sign(sub); await q.eval(t => { window.E2E_ID = t; }, id); };
  const name = (q, v) => q.eval(v => { document.querySelector('.sc-name input').value = v; }, v), press = async (q, t) => { await q.until(`可以按「${t}」`, t => [...document.querySelectorAll('#rank-box button')].some(b => b.textContent === t && !b.disabled && b.checkVisibility()), t); await q.eval(t => [...document.querySelectorAll('#rank-box button')].find(b => b.textContent === t).click(), t); };
  const msg = (q, t) => has(q, '.sc-msg', t), me = '你上完 1 堂。目前只有你參加。';
  // 忘了填暱稱：不用重新登入，補上就好
  await as(p, '10001'); await p.click('#gsi'); await msg(p, '請先取一個暱稱'); await name(p, '阿明'); await press(p, '用這個暱稱加入'); await has(p, '#rank-box', me); await has(p, '#rank-box .sc-top', '阿明（你）'); await look(p, 'rank-in');
  await p.go(`${base}/`); await has(p, '.sc-card', me); await p.click('.sc-card summary'); await has(p, '.sc-top', '阿明（你）'); await look(p, 'rank-home-in');
  // 改名後首頁馬上是新的，不能拿到暫存的舊名字
  await p.go(settings); await has(p, '#rank-box', me); await name(p, '小明 2'); await press(p, '改暱稱'); await msg(p, '暱稱改好了'); await p.go(`${base}/`); await has(p, '.sc-card', me); await p.click('.sc-card summary'); await has(p, '.sc-top', '小明 2（你）');
  await p.go(settings); await press(p, '在這台登出'); await msg(p, '已經登出'); await p.go(`${base}/`); await has(p, '.sc-card', '加入學習排名');
  ok('人數、加入排名、改名和登出，教材頁、首頁和設定頁都跟著變');

  // 另一個人：暱稱重複要換；第一個人換裝置登入還是同一個人
  const q = await (await device())(); await q.go(settings); await as(q, '10002'); await name(q, '小明2'); await q.click('#gsi'); await msg(q, '有人用了'); await name(q, '小華'); await press(q, '用這個暱稱加入'); await has(q, '#rank-box', '你還沒上完任何一堂。目前有 2 人參加。');
  const r = await (await device())(); await r.go(settings); await as(r, '10001'); await r.click('#gsi'); await has(r, '#rank-box', '你上完 1 堂'); /* 總人數來自快照，會晚幾分鐘，由 stats.test.js 測 */ await has(r, '#rank-box .sc-top', '小明 2（你）');
  // 退出要按兩次；退出後伺服器不記得他
  await press(r, '退出排名'); assert.match(await text(r, '#rank-box'), /確定退出排名？再按一次/); await press(r, '確定退出排名？再按一次'); await msg(r, '已經退出'); await as(r, '10001'); await r.click('#gsi'); await msg(r, '請先取一個暱稱');
  assert.deepEqual([p, q, r].flatMap(x => x.problems).filter(m => !/status of 409/.test(m)), []); ok('暱稱重複、換裝置登入和退出排名');

  // 清除這台裝置：頁面不會重新載入，伺服器上的編號也要馬上刪掉（刪掉之後，瀏覽器才不再留著它）
  await p.go(settings); await p.until('有勾', () => !!document.querySelector('.sc-off input')?.checked); await p.click('#wipe'); await p.until('編號刪掉', () => localStorage.getItem('study-count') === null); assert.equal(await p.eval(() => document.querySelector('.sc-off input').checked), false, '同意過的，清除後重新問');
  assert.deepEqual(p.problems.filter(m => !/status of 409/.test(m)), []); ok('人數先問再算；清除裝置時，伺服器上的編號也刪掉');
}

/** 只在 --wrangler 時跑：部署後的檢查腳本，先對本機的 Cloudflare runtime 跑一次 */
async function live({ base, files }) {
  const conf = 'tutor/web/site-config.mjs', { count, bad } = await checkLive({ base, files: new Map(files).set(conf, withClient(files.get(conf))), retries: 0 });
  assert.deepEqual(bad, []); ok(`check-live：檔案、標頭、轉址、404 和 API 共 ${count} 項`);
}

/** 每一頁都打得開，圖解頁在手機上好按 */
async function pages({ url, base, files }) {
  // 事後塞進來的 inline script 不會執行
  const { device } = await world('pages'), A = await device(), x = await A(), p = await A(); await x.go(url); await x.eval(() => { const s = document.createElement('script'); s.textContent = 'window.HACKED=1'; document.body.append(s); });
  assert.equal(await x.eval(() => window.HACKED === undefined), true);
  assert.equal(await x.eval(() => fetch('https://example.com/?steal').then(() => 'sent', () => 'blocked')), 'blocked');
  assert.ok(x.problems.length && x.problems.every(m => /Content Security Policy|violates/.test(m)), x.problems.join('\n')); ok('CSP 擋下外加的 script 和其他網站的連線');

  for (const f of [...files.keys()].filter(f => /^codeviz\/.*intro\.html$/.test(f)).slice(0, 1)) { await p.go(`${base}/${f}`); await p.view(390, 'light'); await p.shot('codeviz-390'); assert.equal(await p.eval(() => document.documentElement.scrollWidth <= innerWidth), true); }
  // 圖解頁：手機上按鈕固定在畫面底部，每顆至少 40px；深淺色沿用章節頁選的
  const viz = [...files.keys()].find(f => /^codeviz\/05.*overview\.html$/.test(f)); await p.go(`${base}/${viz}`);
  for (const [w, h] of [[390, 664], [844, 390]]) {
    await p.view(w, 'light', h); await p.eval(() => scrollTo(0, 0)); await p.shot(`viz-${w}`);
    const f = await p.eval(() => { const b = document.querySelector('footer').getBoundingClientRect(), n = document.querySelector('#bNext').getBoundingClientRect(); return { long: document.documentElement.scrollHeight > innerHeight, bottom: Math.round(innerHeight - b.bottom), h: b.height, small: [...document.querySelectorAll('footer button, .phases button, #say a.drill')].filter(e => e.checkVisibility() && e.getBoundingClientRect().height < 40).length, hit: document.elementFromPoint(n.x + n.width / 2, n.y + n.height / 2)?.id }; });
    assert.ok(f.long && f.bottom === 0 && f.small === 0 && f.hit === 'bNext' && f.h < h * 0.3, `${w}：${JSON.stringify(f)}`);
  }
  await p.view(1440, 'light'); await p.shot('viz-1440'); await p.go(url); await p.click('#theme'); await p.go(`${base}/${viz}`);
  assert.deepEqual(await p.eval(() => [document.documentElement.dataset.theme, getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g).slice(0, 3).every(v => v < 60)]), ['dark', true]); await p.shot('viz-1440-dark'); ok('圖解頁在手機上按鈕固定在底部，深淺色沿用章節頁');

  // 章節首頁：先地圖和目錄，再來才是量測環境；教材頁在手機上頂列只有一行，手指按的地方至少 40px
  const index = [...files.keys()].filter(f => /^codestory\/[^/]+\/index\.html$/.test(f)); assert.ok(index.length);
  for (const f of index) {
    await p.view(390, 'light'); await p.go(`${base}/${f}`);
    const r = await p.eval(() => { const top = s => document.querySelector(s)?.getBoundingClientRect().top; return { order: top('.chs') < (top('#env') ?? Infinity), draft: [...document.querySelectorAll('.chs .st')].some(e => !/^約 \d+ 分鐘$/.test(e.textContent)), env: document.querySelector('#env')?.textContent.trim().length > 20, bar: document.querySelector('.top').offsetHeight, over: document.documentElement.scrollWidth > innerWidth }; });
    assert.ok(r.order && !r.draft && r.env && r.bar <= 58 && !r.over, `${f}：${JSON.stringify(r)}`);
  }
  let anims = 0;
  // 每條平行線要有自己的視窗：同一個視窗只有最前面的分頁會跑 requestAnimationFrame，其他分頁的動畫不會動
  const lanes = 6;
  await Promise.all(Array.from({ length: lanes }, async (_, k) => { const t = await (await device())(); await t.view(390, 'light'); for (const l of listLessons().filter((_, i) => i % lanes === k)) {
    await t.go(`${base}/${l.page}`);
    const r = await t.eval(() => ({ skew: (([a, b]) => Math.abs(a - b))([...document.querySelectorAll('#crumb > *')].slice(0, 2).map(e => { const g = document.createRange(); g.selectNodeContents(e); const b = g.getBoundingClientRect(); return b.top + b.height / 2; })), bar: document.querySelector('.top').offsetHeight, home: document.querySelector('#home').checkVisibility(), over: document.documentElement.scrollWidth > innerWidth, small: [...document.querySelectorAll('.top a, .top button, nav.toc summary, .aside summary, .conclude summary')].filter(e => e.checkVisibility() && e.getBoundingClientRect().height < 40).map(e => `${e.textContent} ${e.getBoundingClientRect().height}`) }));
    assert.ok(r.skew <= 2 && r.bar <= 58 && !r.home && !r.over && !r.small.length, `${l.page}：${JSON.stringify(r)}`);
    // 有動畫的回：按「下一步」走得到最後一步，沒有錯誤
    const got = await t.eval(async () => { const out = []; for (const h of document.querySelectorAll('figure.fig .af-fig')) if (h.afApi) {
      const n = h.afApi.steps, next = h.querySelector('.af-next'), at = () => h.querySelector('.af-count').textContent;
      for (let i = 2; i <= n; i++) { next.click(); for (let j = 0; j < 60 && at() !== `${i} / ${n}`; j++) await new Promise(r => setTimeout(r, 50)); }
      out.push([at() === `${n} / ${n}` && next.disabled, h.querySelector('.af-cap-live').textContent === h.afApi.say(n)]);
    } return out; });
    assert.ok(got.flat().every(Boolean), `${l.page} 的動畫走不到最後一步`); assert.deepEqual(t.problems.splice(0), [], l.page); anims += got.length;
  } }));
  ok(`章節首頁先看到地圖和目錄；手機頂列只有一行，都好按；${anims} 張動畫都能一步一步走完`);

  // 每一個圖解頁都從頭按到尾，再退一步。「先想再看」打開時，有些步驟要按兩次
  const walk = [...files.keys()].filter(f => f.startsWith('codeviz/') && f.endsWith('.html') && !f.endsWith('/index.html')), broken = []; let steps = 0; assert.ok(walk.length);
  await Promise.all(Array.from({ length: 4 }, async () => { const t = await A(); for (let f; (f = walk.pop());) {
    await t.view(1280, 'light', 800); await t.go(`${base}/${f}`);
    const r = await t.eval(() => {
      const bad = new Set(), $ = s => document.querySelector(s), at = () => $('#count').textContent.split('/').map(Number), [, n] = at();
      const look = () => { const cut = $('#say').scrollHeight - $('#say').clientHeight; if (cut > 4) bad.add(`第 ${at()[0]} 步的說明被切掉 ${cut}px`); if (!$('#say').innerText.trim()) bad.add(`第 ${at()[0]} 步沒有說明`); for (const b of document.querySelectorAll('button, a')) if (b.checkVisibility() && !b.textContent.trim() && !b.getAttribute('aria-label')) bad.add(`第 ${at()[0]} 步有空白的按鈕或連結`); };
      if (at()[0] !== 1 || !(n > 1)) bad.add(`開頭是 ${$('#count').textContent}`);
      look();
      for (let i = 2; i <= n; i++) { const was = $('#say').innerHTML; $('#left').scrollTop = 1e4; $('#bNext').click(); if ($('#left').scrollTop) bad.add(`第 ${i} 步的左欄沒有回到最上面`); if (at()[0] === i - 1 && $('#say').innerHTML !== was) $('#bNext').click(); if (at()[0] !== i) { bad.add(`按下一步到不了第 ${i} 步`); break; } look(); }
      const home = `/codestory/${location.pathname.split('/')[2]}/`; if (!$('#bNext').disabled || ![...document.querySelectorAll('#say a.drill')].some(a => a.pathname === home && a.textContent.includes('回本章連載'))) bad.add('最後一步沒有出口');
      $('#bPrev').click(); if ($('#bNext').disabled) bad.add('退回後下一步還是停用'); if (at()[0] !== n - 1) bad.add('按上一步沒有退回');
      return { n, bad: [...bad] };
    });
    await t.view(390, 'light', 844); await t.go('about:blank'); await t.go(`${base}/${f}#${r.n}`);
    const m = await t.eval(() => { const on = document.querySelector('.phases .on')?.getBoundingClientRect(); return { head: document.querySelector('header').offsetHeight, seen: !on || (on.left >= 0 && on.left < innerWidth - 40), y: scrollY, over: document.documentElement.scrollWidth > innerWidth }; }); if (m.head > 240 || !m.seen || m.y || m.over) r.bad.push(`手機頁首 ${JSON.stringify(m)}`);
    steps += r.n; await sleep(30); for (const m of [...r.bad, ...t.problems.splice(0)]) broken.push(`${f}：${m}`);
  } }));
  assert.deepEqual(broken, []); ok(`圖解頁每一步都走得到，沒有空白按鈕（共 ${steps} 步）`);

  // 每一頁都打得開，沒有錯誤
  const all = [...files.keys()].filter(f => f.endsWith('.html') && f !== '404.html'), bad = [];
  await Promise.all(Array.from({ length: 6 }, async () => { const t = await A(); for (let f; (f = all.pop());) { await t.go(`${base}/${f}`); await sleep(60); if (!await t.eval(() => !!document.querySelector('a[href="/"]')?.offsetParent)) bad.push(`${f}：看不到回首頁的連結`); if (!await t.eval(() => !!document.querySelector('a[href="/LICENSE.txt"]')?.checkVisibility())) bad.push(`${f}：看不到授權說明`); if (t.problems.length) bad.push(`${f}：${t.problems.splice(0).join(' / ')}`); } }));
  assert.deepEqual(bad, []); ok('全部頁面打得開，沒有 CSP 或程式錯誤');
}

/** 主流程：貼 key、上課、接續、同步、重設 */
async function journey({ url, base, lesson, bank }) {
  const { mock, google, device } = await world('journey', {}), A = await device();
  const correct = id => { const q = bank.sections.flatMap(s => s.confirm).find(q => q.id === id); return 'ABCD'[q.options.findIndex(o => o.correct)]; };

  // 首頁
  const p = await A(); await p.go(`${base}/`);
  assert.equal(await p.eval(() => document.querySelectorAll('li[data-bank]').length), listLessons().length);
  const ch = await p.eval(() => ({ asks: [...document.querySelectorAll('.ch summary small')].map(e => e.textContent.trim().length), open: [...document.querySelectorAll('.ch')].findIndex(d => d.open), n: document.querySelectorAll('.ch[open]').length, total: document.querySelector('#total').hidden, go: document.querySelector('#go').textContent }));
  assert.equal(ch.asks.length, new Set(listLessons().map(l => l.ch)).size); assert.ok(ch.asks.every(n => n > 10)); assert.deepEqual([ch.open, ch.n, ch.total, ch.go], [0, 1, true, '從第 1 章開始']);
  await p.until('排名卡片', () => !!document.querySelector('.sc-card')); assert.equal(await p.eval(() => document.querySelector('.sc-card').previousElementSibling === [...document.querySelectorAll('.ch')].at(-1)), true, '排名放在章節目錄後面');
  await look(p, 'home'); ok('首頁列出所有的回，每一章說出要回答的問題');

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
  await old.click('#q-s3-c1 [data-i="0"]'); assert.deepEqual(await old.eval(b => JSON.parse(localStorage.getItem(`tutor:${b}`)), lesson.id), { 's3-c1': 0 }); await old.close();
  await q.click('#sync'); await q.until('同步完成', () => document.querySelector('#msg').textContent === '同步完成。');
  await p.click('#sync'); await p.until('同步完成', () => document.querySelector('#msg').textContent === '同步完成。');
  // 首頁畫好後，只剩舊分頁在重設之後答的那一題。那一節還沒答完，所以是 0 節
  await p.go(`${base}/`); await p.until('重設後的首頁', n => document.querySelector('li[data-bank] .st').textContent === `選擇題 0/${n} 節`, bank.sections.length);
  await p.go(`${base}/settings.html`); await p.click('#wipe'); await p.until('清除', () => /已清除/.test(document.querySelector('#msg').textContent));
  assert.equal(await p.eval(k => JSON.stringify({ ...localStorage, ...sessionStorage }).includes(k), KEY), false);
  assert.equal(await p.eval(() => document.querySelector('#cloud-del').hidden), true); assert.equal(google.files.size, 1); ok('重設會傳到其他裝置；清除這台裝置不影響雲端');

  assert.deepEqual([...p.problems, ...q.problems], []);
}

/** 使用導覽：從首頁走到教材頁，再把 key 設定好；每一步的彈窗都在畫面裡，也沒有蓋住它指的按鈕 */
async function tour({ base, bank }) {
  const { device } = await world('tour'), p = await (await device())();
  const step = async (title, name) => {
    await p.until(title, t => document.querySelector('.tour h2')?.textContent === t, title);
    for (const [w, theme, h] of [[1440, 'light', 900], [1440, 'dark', 900], [390, 'light', 844], [390, 'dark', 664]]) {
      await p.view(w, theme, h); await sleep(700);
      const r = await p.eval(() => { const b = document.querySelector('.tour').getBoundingClientRect(), t = document.querySelector('.tour-ring').getBoundingClientRect(), f = document.querySelector('.tv:not([hidden])')?.getBoundingClientRect(); return { inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1, ring: t.width > 0 && t.top < innerHeight && t.bottom > 0, side: document.querySelector('.tour').dataset.side, small: [...document.querySelectorAll('.tour button')].filter(e => e.offsetParent && e.offsetHeight < 40).length, over: document.documentElement.scrollWidth > innerWidth, covers: !!f && b.right > f.left + 1 && b.bottom > f.top + 1 }; });
      await p.shot(`tour-${name}-${w}-${theme}`); assert.ok(r.inside && r.ring && (r.side || name === 'quiz') && /* 小手機上題目比較長，彈窗貼在畫面底部 */ !r.small && !r.over && !r.covers, `${name} ${w}x${h}：${JSON.stringify(r)}`);
    }
    await p.view(1440, 'light');
  };
  const next = () => p.click('.tour-next');
  await p.go(`${base}/`); await step('從這裡開始讀', 'start'); await next(); await step('進度存在這個瀏覽器', 'settings');
  await next(); await step('每一節先猜一題', 'quiz'); assert.equal(await p.eval(() => location.hash), '');
  await next(); await step('想用說的上課，按這裡', 'voice'); await next(); await step('先拿一把 API key', 'get-key');
  await next(); await step('把 key 貼在這裡', 'paste-key');
  await p.eval(k => { document.querySelector('#tk-key').value = k; }, KEY); await p.click('.tk .tq-btn.main'); await step('存好 key，就按「開始」', 'begin');
  await next(); assert.equal(await p.eval(() => !!document.querySelector('.tour, .tour-ring')), false);
  // 從教材頁開始的新讀者：人數已經暫存，回首頁時導覽還是會自己出現
  const q = await (await device())(); await q.go(`${base}/codestory/${bank.id}`); await q.until('人數已經暫存', () => !!localStorage.getItem('study-cache')); await q.go(`${base}/`); await q.until('導覽自己出現', () => !!document.querySelector('.tour')); await q.close();
  // 只出現一次；可以重開；Esc 關掉
  await p.go(`${base}/`); await sleep(800); assert.equal(await p.eval(() => !!document.querySelector('.tour')), false, '第二次來不再跳出來');
  await p.click('[data-tour=start]'); await p.until('重開', () => !!document.querySelector('.tour')); await p.key('Escape'); await p.until('關掉', () => !document.querySelector('.tour'));
  assert.deepEqual(p.problems, []); ok('使用導覽從首頁走到設定好 key；四種畫面都看得到；只自動出現一次');
}

const PARTS = { tour, journey, talk, controls, redo, phone, resize, follow, writeback, rank, pages, ...(arg('--wrangler') && { live }) };
/** 換成測試用的 client ID */
const withClient = text => text.replace(/GOOGLE_CLIENT_ID = '[^']*'/, "GOOGLE_CLIENT_ID = 'e2e.apps.googleusercontent.com'");
async function main() {
  const dist = path.join(tmp, 'dist'), files = build(dist);
  const conf = path.join(dist, 'tutor/web/site-config.mjs'); fs.writeFileSync(conf, withClient(fs.readFileSync(conf, 'utf8')));
  const base = await startSite(dist), lesson = listLessons()[0], ctx = { files, base, lesson, bank: loadBank(lesson.id), url: `${base}/${lesson.page}` };
  // 每一段有自己的 Chrome 和假的 Google，互不影響，所以同時跑
  const only = arg('--only')?.split(',') || Object.keys(PARTS), done = await Promise.allSettled(only.map(k => PARTS[k](ctx)));
  const bad = done.flatMap((r, i) => (r.status === 'rejected' ? [`✗ ${only[i]}：${r.reason?.stack || r.reason}`] : []));
  if (bad.length) throw new Error(bad.join('\n\n'));
  if (arg('--only')) return;

  // 還沒填 client ID 的版本：說明還沒開放，不載入 Google 的程式，其他功能照常
  fs.writeFileSync(conf, fs.readFileSync(conf, 'utf8').replace('e2e.apps.googleusercontent.com', ''));
  const { google, device } = await world('nocid'), n = google.log.length, z = await (await device())();
  for (let i = 0; i < 20; i++) { await z.go(`${base}/settings.html`); await sleep(250); if (await z.eval(() => /還沒開放/.test(document.querySelector('#sync-state').textContent))) break; }
  assert.deepEqual(await z.eval(() => [/還沒開放/.test(document.querySelector('#sync-state').textContent), document.querySelector('#sync').hidden, !!document.querySelector('.tk'), !!document.querySelector('script[src*="gsi"]')]), [true, true, true, false]);
  assert.deepEqual(z.problems, []); assert.ok(google.log.slice(n).length <= 1, JSON.stringify(google.log.slice(n).map(r => `${r.method} ${r.host}${r.path}`))); await look(z, 'no-client-id'); ok('沒有 client ID 時說明還沒開放，不擋其他功能');
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(async () => { for (const f of cleanup.reverse()) f(); await sleep(500); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(); });
