// 網頁版：進度合併、瀏覽器端的課堂 API、Drive 同步、dist 白名單。不連外部網路。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { startMock } = require('../mock/live');
const { listBanks, loadBank } = require('../lib/bank');
const { loadPage } = require('../lib/page');
const { build } = require('../../tools/build-site');
const P = require('../web/site-progress.mjs');
const { createStore, memoryBackend, readQuiz } = require('../web/site-store.mjs');
const { createSiteApi } = require('../web/site-api.mjs');
const { createDrive, sync, removeCloud } = require('../web/site-drive.mjs');
const { LiveClient } = require('../web/live-client.mjs');
const { LIVE } = require('../web/site-config.mjs');
const { loadConfig } = require('../lib/config');

const BANK = listBanks()[0], OTHER = listBanks()[1];
const KEY = 'user-secret-key-000000000000';

function fakeStorage() {
  const m = new Map();
  return { get length() { return m.size; }, key: i => [...m.keys()][i] ?? null, getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } };
}
const newStore = () => { const ls = fakeStorage(), backend = memoryBackend(); const held = new Set(), lock = async id => (held.has(id) ? null : (held.add(id), () => held.delete(id))); return { ls, backend, lock, held, store: createStore({ backend, ls }) }; };
const load = async id => { const bank = loadBank(id); return { bank, page: loadPage(bank.page) }; };

/* ---- 合併 ---- */
let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
function randomDoc() {
  const d = P.emptyDoc(), at = () => 1 + rnd(4); // 時間故意很常相同
  for (let n = 1; n <= 3; n++) if (rnd(3)) d.progress[P.sectionKey(BANK, n)] = { grade: rnd(2) ? [['passed', 'review'][rnd(2)], at()] : null, other: rnd(2) ? [['open', 'skipped'][rnd(2)], at()] : null, del: n === 1 || !rnd(3) ? at() : 0 };
  for (const [k, r] of Object.entries(d.progress)) if (!r.grade && !r.other && !r.del) delete d.progress[k]; // 程式不會寫出全空的紀錄
  for (const q of ['s1-probe', 's1-c1']) if (rnd(3)) (d.quiz[BANK] ||= {})[q] = { i: rnd(4) ? rnd(4) : null, at: at() };
  for (const id of ['aaaaaaaa', 'bbbbbbbb']) if (rnd(2)) d.notes[id] = rnd(3) ? { at: at(), bank: BANK, title: 't', name: 'n.md', text: `x${rnd(3)}` } : { at: at(), del: true };
  return d;
}
test('合併：順序、分組、重複都不影響結果', () => {
  for (let i = 0; i < 2000; i++) {
    const a = randomDoc(), b = randomDoc(), c = randomDoc();
    assert.ok(P.same(P.merge(a, b), P.merge(b, a)));
    assert.ok(P.same(P.merge(P.merge(a, b), c), P.merge(a, P.merge(b, c))));
    assert.ok(P.same(P.merge(a, a), a));
    assert.ok(P.same(P.parseDoc(JSON.parse(JSON.stringify(a))), a));
  }
});

test('通過後不會因為跳過而退回；重設和刪除會傳到另一台，之後重上又算數', () => {
  const a = P.emptyDoc();
  P.markSection(a, BANK, 1, 'passed', 100); P.markSection(a, BANK, 1, 'skipped', 200);
  assert.equal(P.sectionStatus(a, BANK, 1), 'passed');
  P.markSection(a, BANK, 1, 'review', 300); assert.equal(P.sectionStatus(a, BANK, 1), 'review');
  P.putNote(a, 'aaaaaaaa', { bank: BANK, title: 't', name: 'n', text: 'x' }, 100);
  a.quiz[BANK] = { 's1-probe': { i: 2, at: 100 } };
  const b = structuredClone(a);
  P.resetProgress(a, 50); P.removeNote(a, 'aaaaaaaa', 50); // 這台的時鐘比較慢，仍然要算比較新
  let m = P.merge(b, a);
  assert.equal(P.sectionStatus(m, BANK, 1), null); assert.equal(P.summary(m).size, 0);
  assert.equal(m.quiz[BANK]['s1-probe'].i, null); assert.deepEqual(P.listNotes(m), []);
  assert.equal(m.notes.aaaaaaaa.text, undefined);
  P.markSection(m, BANK, 1, 'passed', 60); m = P.merge(m, b);
  assert.equal(P.sectionStatus(m, BANK, 1), 'passed');
});

test('外來的進度檔：看不懂的略過，較新版本拒絕，不會污染原型', () => {
  const evil = JSON.parse(`{"app":"zephyr-tutor","v":1,"progress":{"__proto__":{"grade":["passed",1]},"${BANK}#1":{"grade":["passed","1"],"other":["open",5]},"x":1,"${BANK}#2":{"grade":["hacked",1]}},"quiz":{"${BANK}":{"constructor":{"i":1,"at":1},"s1-c1":{"i":9,"at":1},"s1-c2":{"i":1,"at":3}},"__proto__":{"s1-c1":{"i":1,"at":1}}},"notes":{"zzz":{"at":1},"aaaaaaaa":{"at":1,"bank":"../x"}}}`);
  const d = P.parseDoc(evil);
  assert.deepEqual(d.progress, { [`${BANK}#1`]: { grade: null, other: ['open', 5], del: 0 } });
  assert.deepEqual(d.quiz, { [BANK]: { 's1-c2': { i: 1, at: 3 } } });
  assert.deepEqual(d.notes, {}); assert.equal({}.grade, undefined);
  assert.throws(() => P.parseDoc({ app: 'zephyr-tutor', v: 2 }), /較新版本/);
  for (const x of [null, [], {}, 'x']) assert.throws(() => P.parseDoc(x), /不是/);
  // 題庫裡每一題的 id 都要認得，不然同步會默默漏掉
  for (const id of listBanks()) {
    const quiz = { [id]: Object.fromEntries(loadBank(id).sections.flatMap(s => [s.probe, ...s.confirm]).map(q => [q.id, { i: 0, at: 1 }])) };
    assert.deepEqual(P.parseDoc({ ...P.emptyDoc(), quiz }).quiz, quiz);
  }
});

test('外來筆記的下載檔名只留安全字元，結尾一定是 .md；正常檔名不變', () => {
  const parsed = name => P.parseDoc({ ...P.emptyDoc(), notes: { aaaaaaaa: { at: 1, bank: BANK, title: 't', name, text: 'x' } } }).notes.aaaaaaaa.name;
  for (const [name, want] of [['../../evil.command', '-..-evil.command.md'], ['a.html', 'a.html.md'], ['x\u202Edm.exe', 'x-dm.exe.md'], ['a\r\n\0<b>.MD', 'a----b-.md'], ['C:\\x|y.md', 'C--x-y.md'], ['.md', '筆記.md'], [undefined, '筆記.md']]) assert.equal(parsed(name), want);
  const long = parsed('長'.repeat(500)); assert.equal(long.length, 200); assert.equal(parsed(long), long);
  const { noteName } = require('../web/core-note.mjs');
  for (const id of listBanks()) { // 每一回真正會產生的檔名，同步後不能變
    const bank = { id, ...loadBank(id) }, name = `${noteName({ lesson: { bank }, page: loadPage(bank.page) })}.md`;
    assert.equal(parsed(name), name);
  }
});

test('選擇題的舊紀錄（沒有時間）讀得到，清掉之後是刪除標記', () => {
  const { ls } = newStore();
  ls.setItem(`tutor:${BANK}`, '{"s1-probe":1,"s1-c1":2}'); ls.setItem(`tutor-at:${BANK}`, '{"s1-c1":50,"s1-c2":60}'); ls.setItem('cs-theme', 'dark');
  assert.deepEqual(readQuiz(ls), { [BANK]: { 's1-probe': { i: 1, at: 1 }, 's1-c1': { i: 2, at: 50 }, 's1-c2': { i: null, at: 60 } } });
});

test('選擇題摘要：清掉的不算；每一節的結果照題庫判定，第一題答對就不看第二題', () => {
  const d = P.emptyDoc(), pick = (i, at) => ({ i, at });
  d.quiz[BANK] = { 's1-probe': pick(0, 5), 's1-c1': pick(null, 99), 's1-c2': pick(1, 7) }; d.quiz[OTHER] = { 's1-c1': pick(null, 50) };
  assert.deepEqual([...P.quizSummary(d)], [[BANK, { at: 7, picks: { 's1-probe': 0, 's1-c2': 1 } }]]);
  const st = picks => P.quizStatus(picks, 2, '20');
  assert.deepEqual([{}, { 's2-c2': 0 }, { 's2-c1': 2 }, { 's2-c1': 1 }, { 's2-c1': 1, 's2-c2': 0 }, { 's2-c1': 1, 's2-c2': 3 }].map(st), ['open', 'open', 'passed', 'open', 'passed', 'review']);
  P.resetProgress(d); assert.equal(P.quizSummary(d).size, 0);
});

test('首頁帶著每一節兩題確認題的正確選項，和題庫一致', () => {
  const html = require('../../tools/build-site').collect().get('index.html'), keys = [...html.matchAll(/data-bank="([^"]+)" data-total="(\d+)" data-key="([\d ]+)"/g)];
  assert.equal(keys.length, listBanks().length);
  for (const [, id, total, key] of keys) {
    const s = loadBank(id).sections; assert.equal(+total, s.length);
    key.split(' ').forEach((k, i) => { assert.equal(s[i].n, i + 1); s[i].confirm.forEach((q, j) => assert.equal(q.options[+k[j]].correct, true)); });
  }
});

/* ---- 上課 ---- */
async function rig(t, { opts = {}, s = newStore(), bank = BANK, client: extra, key = KEY } = {}) {
  const mock = await startMock(opts), warns = [];
  const api = createSiteApi({ cfg: { ...LIVE, key, httpBase: mock.httpBase, wsBase: mock.wsBase }, store: s.store, load, lock: s.lock, warn: m => warns.push(m) });
  const ev = [], waiters = [];
  const on = (type, data) => { ev.push({ type, data }); for (const w of [...waiters]) if (w.f(type, data)) { waiters.splice(waiters.indexOf(w), 1); w.r(data); } };
  const until = (f, what = '') => new Promise((r, j) => { waiters.push({ f, r }); setTimeout(() => j(new Error(`等不到 ${what}：${JSON.stringify(ev.slice(-3))}`)), 4000).unref(); });
  const urls = [], WebSocketImpl = class extends WebSocket { constructor(u) { super(u); urls.push(u); } };
  const speaker = { play() {}, clear() {}, drained: async () => {}, playing: () => false }, mic = { start() {}, stop() {} };
  const client = new LiveClient({ api, speaker, mic, on, retryMs: 5, WebSocketImpl, ...extra });
  t.after(() => { client.drop(); mock.close(); });
  return { mock, api, client, until, ev, warns, urls, s, bank: loadBank(bank) };
}
const isQ = (kind, n) => (t, d) => t === 'question' && d.kind === kind && d.question_id.startsWith(`s${n}-`);
const right = (bank, q) => { const c = bank.sections.flatMap(s => s.confirm).find(x => x.id === q.question_id); return 'ABCD'[c.options.findIndex(o => o.correct)]; };

test('不靠本機服務走完一回：進度、筆記、逐字稿都有，key 只出現在換 token 的標頭', async t => {
  const r = await rig(t), total = r.bank.sections.length;
  let next = r.until(isQ('probe', 1), 's1');
  await r.client.start({ bank: BANK, section: 1 });
  for (let n = 1; n <= total; n++) {
    const p = await next, c = r.until(isQ('confirm', n), `c${n}`);
    await r.client.pick(p.question_id, 'A'); const q = await c;
    next = n < total ? r.until(isQ('probe', n + 1), `s${n + 1}`) : r.until(t => t === 'ended', '結束');
    const offer = n < total && r.until((t, d) => t === 'offer' && d, `n${n}`);
    if (n % 2) await r.client.pick(q.question_id, right(r.bank, q)); else r.client.type(right(r.bank, q));
    if (offer) { await offer; if (n % 2) await r.client.advance(); else r.client.type('進下一節'); }
  }
  const end = await next, doc = await r.s.store.read();
  assert.equal(end.wip, false); assert.deepEqual(r.warns, []);
  assert.deepEqual([...P.summary(doc).get(BANK).sections.values()], Array(total).fill('passed'));
  const [note] = P.listNotes(doc); assert.match(note.text, new RegExp(`${total} / ${total} 節通過`));
  assert.equal(await r.s.store.active(BANK), null);
  const files = r.api.files(r.client.id); assert.deepEqual(files.map(f => f.kind), ['筆記', '逐字稿']);
  assert.match(files[1].text, /示範/); assert.equal(files[0].text, note.text);
  assert.ok(r.mock.log.mints.every(m => m.key === KEY));
  const everything = JSON.stringify([doc, files, r.ev, r.urls, r.mock.log.conns.map(c => c.received)]);
  assert.ok(!everything.includes(KEY)); assert.ok(!JSON.stringify(doc).includes('（示範）我依你的想法'), '逐字稿不能進同步資料');
});

test('上完一節、還沒進下一節就重新整理：接回同一節，按鈕還在', async t => {
  const a = await rig(t), q = a.until(isQ('probe', 1)); await a.client.start({ bank: BANK, section: 1 });
  const c = a.until(isQ('confirm', 1)); await a.client.pick((await q).question_id, 'A'); const x = await c, off = a.until((t, d) => t === 'offer' && d, '按鈕');
  await a.client.pick(x.question_id, right(a.bank, x)); await off; a.client.drop(); a.s.held.clear();
  const b = await rig(t, { s: a.s }), again = b.until((t, d) => t === 'offer' && d, '接回後的按鈕'); await b.client.start({ bank: BANK, resume: true }); await again; assert.equal(b.client.lesson.section.n, 1);
  const p2 = b.until(isQ('probe', 2), 's2'); await b.client.advance(); await p2;
});

test('重新整理後接回同一題；重新開始時，舊的先存成筆記', async t => {
  const a = await rig(t);
  let q = a.until(isQ('probe', 1)); await a.client.start({ bank: BANK, section: 1 });
  const c = a.until(isQ('confirm', 1)); await a.client.pick((await q).question_id, 'A'); const asked = await c;
  a.client.drop();
  await assert.rejects((await rig(t, { s: a.s })).api('start', { bank: BANK, resume: true }), /另一個分頁/);
  a.s.held.clear(); // 分頁關掉，瀏覽器放開
  const b = await rig(t, { s: a.s });
  q = b.until(isQ('confirm', 1)); await b.client.start({ bank: BANK, resume: true });
  assert.equal((await q).question_id, asked.question_id);
  const graded = b.until(t => t === 'graded'); await b.client.pick(asked.question_id, right(b.bank, asked)); assert.equal((await graded).correct, true);
  b.client.drop(); a.s.held.clear();
  const n = await rig(t, { s: a.s }); await n.client.start({ bank: BANK, section: 2 });
  const doc = await a.s.store.read();
  assert.equal(P.listNotes(doc).length, 1); assert.equal(P.sectionStatus(doc, BANK, 1), 'passed');
});

test('題庫改過就不硬接；沒有 key、key 錯誤、存不進去都有說明', async t => {
  const r = await rig(t, { key: '' });
  const err = r.until((t, d) => t === 'state' && d.state === 'error'); await r.client.start({ bank: BANK, section: 1 });
  assert.match((await err).detail, /API key/);
  const s = newStore(); await s.store.update(() => {}, { active: { [BANK]: { v: 1, id: 'x', bank: BANK, idx: 0, start: 1, records: [{ title: '舊標題' }] } } });
  await assert.rejects((await rig(t, { s })).api('start', { bank: BANK, resume: true }), /教材更新過/);
  const bad = await rig(t, { opts: { badKey: true } });
  const e = bad.until((t, d) => t === 'state' && d.state === 'error'); await bad.client.start({ bank: BANK, section: 1 });
  assert.match((await e).detail, /not valid.*按「API key」/); assert.ok(!JSON.stringify(bad.ev).includes(KEY));
  const full = newStore(); full.backend.update = async () => { throw new Error('quota'); };
  const w = await rig(t, { s: full }); const q = w.until(isQ('probe', 1)); await w.client.start({ bank: BANK, section: 1 }); await q;
  const done = w.until(t => t === 'ended'); await w.client.stop();
  assert.equal((await done).unsaved_note, true); assert.match(w.warns.at(-1), /先下載筆記/); assert.equal(w.api.files(w.client.id)[0].kind, '筆記');
});

test('下課後再收尾一次，不會動到別的分頁新開的課', async t => {
  const a = await rig(t), one = await a.api('start', { bank: BANK, section: 1 }); await a.api('end', { id: one.id });
  const b = await rig(t, { s: a.s }), two = await b.api('start', { bank: BANK, section: 1 });
  await b.api('tool', { id: two.id, name: 'show_question', args: { kind: 'probe' } });
  await a.api('end', { id: one.id });
  assert.equal((await a.s.store.active(BANK)).id, two.id);
});

test('等 token 時清掉 key，錯誤訊息仍然遮得掉', async () => {
  const { mintToken } = require('../web/core-gemini.mjs'), cfg = { ...LIVE, key: KEY };
  const fetchImpl = async () => { cfg.key = ''; return Response.json({ error: { message: `bad ${KEY}` } }, { status: 400 }); };
  await assert.rejects(mintToken({ cfg, setup: {}, fetchImpl }), e => e.message.endsWith('bad （金鑰）'));
});

test('網頁版的模型設定和本機版相同', () => {
  const local = loadConfig({ file: '/nonexistent', env: {} });
  for (const k of Object.keys(LIVE)) assert.equal(LIVE[k], local[k], k);
});

/* ---- Drive ---- */
function fakeDrive() {
  const files = new Map(), log = []; let n = 0, status = 0;
  const fetchImpl = async (url, init) => {
    const u = new URL(url), m = init.method || 'GET', id = u.pathname.match(/files\/([^/]+)$/)?.[1]; log.push(`${m} ${u.pathname}`);
    assert.equal(u.origin, 'https://www.googleapis.com'); assert.equal(init.headers.authorization, 'Bearer tok');
    if (status) return Response.json({ error: { message: 'nope' } }, { status });
    if (u.pathname.endsWith('/about')) return Response.json({ user: { permissionId: 'p1', emailAddress: 'a@example.com' } });
    if (m === 'POST') { assert.match(init.body, /"parents":\["appDataFolder"\]/); files.set(`f${++n}`, init.body.split('\r\n\r\n')[2].split('\r\n--')[0]); return Response.json({ id: `f${n}` }); }
    if (m === 'PATCH') { files.set(id, init.body); return Response.json({}); }
    if (m === 'DELETE') { files.delete(id); return new Response(null, { status: 204 }); }
    if (id) return new Response(files.get(id));
    assert.equal(u.searchParams.get('spaces'), 'appDataFolder'); return Response.json({ files: [...files.keys()].map(id => ({ id })) });
  };
  return { files, log, drive: createDrive({ token: 'tok', fetchImpl }), fail: s => { status = s; } };
}
test('兩台裝置離線各上一節，同步後都保留；沒有變動就不重寫', async () => {
  const g = fakeDrive(), a = newStore(), b = newStore();
  await a.store.update(d => P.markSection(d, BANK, 1, 'passed')); a.ls.setItem(`tutor:${BANK}`, '{"s1-probe":1}');
  await b.store.update(d => P.markSection(d, OTHER, 2, 'review')); b.ls.setItem(`tutor:${OTHER}`, '{"s2-probe":0}');
  for (const x of [a, b, a]) await sync({ drive: g.drive, store: x.store });
  const da = await a.store.read(), db = await b.store.read();
  assert.ok(P.same(da, db)); assert.equal(P.summary(da).size, 2);
  assert.equal(JSON.parse(b.ls.getItem(`tutor:${BANK}`))['s1-probe'], 1); assert.equal(g.files.size, 1);
  const n = g.log.length; await sync({ drive: g.drive, store: a.store }); assert.ok(g.log.slice(n).every(l => l.startsWith('GET')));
  // 同時第一次同步而多出來的檔案也要讀
  const c = P.emptyDoc(); P.markSection(c, BANK, 3, 'passed'); g.files.set('dup', JSON.stringify(c));
  await sync({ drive: g.drive, store: a.store }); assert.equal(P.sectionStatus(await a.store.read(), BANK, 3), 'passed');
  await removeCloud(g.drive); assert.equal(g.files.size, 0);
});
test('雲端檔案壞掉或版本較新時不覆蓋；授權過期說得出來', async () => {
  for (const [text, re] of [['{bad', /刪除雲端進度/], ['{"x":1}', /刪除雲端進度/], ['{"app":"zephyr-tutor","v":9}', /較新版本/]]) {
    const g = fakeDrive(), s = newStore(); g.files.set('f0', text);
    await assert.rejects(sync({ drive: g.drive, store: s.store }), re); assert.equal(g.files.get('f0'), text);
  }
  const g = fakeDrive(); g.fail(401); await assert.rejects(g.drive.list(), /授權已經過期/);
  g.fail(403); await assert.rejects(g.drive.list(), /403：nope/);
});
test('清除這台裝置：雲端不受影響，再同步會拿回來', async () => {
  const g = fakeDrive(), a = newStore();
  await a.store.update(d => P.markSection(d, BANK, 1, 'passed')); a.ls.setItem('cs-theme', 'dark'); a.ls.setItem('zt-gemini-key', KEY); a.ls.setItem(`tutor:${BANK}`, '{"s1-probe":1}');
  await sync({ drive: g.drive, store: a.store }); assert.ok(![...g.files.values()].join('').includes(KEY));
  await a.store.wipe(); assert.equal(P.summary(await a.store.read()).size, 0); assert.equal(a.ls.length, 1);
  await sync({ drive: g.drive, store: a.store }); assert.equal(P.sectionStatus(await a.store.read(), BANK, 1), 'passed');
});

/* ---- 圖解頁 ---- */
test('圖解頁的分段按鈕都有名稱；沒有分段名稱的入門頁不畫按鈕', () => {
  const root = path.join(__dirname, '../../codeviz'), pages = fs.readdirSync(root, { recursive: true }).filter(f => f.endsWith('.html'));
  assert.ok(pages.length);
  for (const f of pages) {
    const html = fs.readFileSync(path.join(root, f), 'utf8'), { steps } = JSON.parse(html.match(/^const D = (\{.*\});$/m)[1]);
    const phases = new Function('S', `${html.match(/^const phases = .*$/m)[0]}\nreturn phases;`)(steps);
    assert.ok(phases.every(p => p.trim()), f);
    assert.deepEqual(phases, [...new Set(steps.map(s => s.ph))].filter(p => p !== ''), f); // 有名稱的一個都不能少
  }
});

/* ---- dist ---- */
test('dist 只有白名單的檔案，每頁都有 CSP，不清掉別人的資料夾', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'site-')), out = path.join(root, 'dist');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  build(out); const files = [...build(out).keys()]; // 重做一次也可以
  const disk = fs.readdirSync(out, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(out, path.join(e.parentPath, e.name)));
  assert.deepEqual(disk.filter(f => !['.assetsignore', '.zephyr-tutor-dist'].includes(f)).sort(), files.sort());
  for (const f of files) assert.match(f, /^(_headers|[\w-]+\.(html|css)|LICENSE\.txt|favicon\.ico|LICENSES\/[\w.-]+\.txt|(codestory|codeviz)\/[\w-]+\/[\w-]+\.html|tutor\/bank\/[\w-]+\/[\w-]+\.json|tutor\/web\/[\w-]+\.(js|mjs|css)|skins\/[\w-]+\/[\w-]+\.(css|svg|woff2))$/);
  assert.match(fs.readFileSync(path.join(out, '_headers'), 'utf8'), /^\/\*\n(?: {2}.+\n)* {2}Strict-Transport-Security: max-age=31536000\n/); // 套用到每一頁
  // tutor/web 可以暫存，所以每一處引用都要帶同一個版本；連結不寫 .html，免得主機多轉一次
  const text = f => fs.readFileSync(path.join(out, f), 'utf8'), code = files.filter(f => /\.(html|m?js)$/.test(f)), v = new Set();
  assert.match(text('_headers'), /\n\n\/tutor\/web\/\*\n {2}Cache-Control: public, max-age=600, stale-while-revalidate=3600\n\n\/skins\/\*\n {2}Cache-Control: public, max-age=600, stale-while-revalidate=3600\n$/); assert.equal(text('_headers').match(/Cache-Control/g).length, 2, 'HTML 要每次驗證');
  for (const f of code) {
    for (const [ref, q] of text(f).matchAll(/["'](?:\.\/|[./]*tutor\/web\/|\/skins\/[\w-]+\/)[\w-]+\.(?:m?js|css)(\?v=\w{12})?["']/g)) { assert.ok(q, `${f}：${ref} 沒有版本`); v.add(q); }
    assert.doesNotMatch(text(f), /(?:href|data-first)(?:=\\?"|":")(?![a-z]+:)[^"\\#?]*\.html/, `${f}：連結有 .html`);
  }
  assert.equal(v.size, 1); assert.ok(text('tutor/web/quiz.js').includes(`'tutor/web/' + file + '${[...v][0]}'`));
  assert.equal(files.filter(f => f.startsWith('tutor/bank/')).length, listBanks().length);
  for (const f of files.filter(f => f.endsWith('.html'))) {
    const csp = fs.readFileSync(path.join(out, f), 'utf8').match(/Content-Security-Policy" content="([^"]*)"/)[1];
    const script = csp.match(/script-src ([^;]*)/)[1]; assert.doesNotMatch(script, /unsafe/);
    assert.equal(/accounts\.google/.test(csp), f === 'settings.html', f); assert.equal(/generativelanguage/.test(csp), f.startsWith('codestory/'), f);
  }
  for (const f of files.filter(f => f.endsWith('.html'))) assert.equal(fs.readFileSync(path.join(out, f), 'utf8').includes('stats-site.mjs'), /^(index|settings)\.html$/.test(f) || listBanks().some(id => f === `codestory/${id}.html`), `人數和排名：${f}`);
  assert.ok(!fs.readFileSync(path.join(__dirname, '../../codestory', `${BANK}.html`), 'utf8').includes('stats'), 'GitHub Pages 用的原檔沒有');
  assert.equal(fs.readFileSync(path.join(out, 'index.html'), 'utf8').match(/<li data-bank=/g).length, listBanks().length);
  const license = fs.readFileSync(path.join(out, 'LICENSE.txt'), 'utf8');
  for (const [f] of license.matchAll(/LICENSES\/[\w.-]+/g)) assert.ok(files.includes(f), f);
  for (const f of files.filter(f => f.endsWith('.txt'))) assert.equal(fs.readFileSync(path.join(out, f)).subarray(0, 3).toString('hex'), 'efbbbf', `${f} 沒有 UTF-8 記號，中文會變亂碼`);
  for (const f of files.filter(f => f.endsWith('.html'))) assert.match(fs.readFileSync(path.join(out, f), 'utf8'), /Apache-2\.0[\s\S]*href="\/LICENSE\.txt"/, f);
  const mine = path.join(root, 'mine'); fs.mkdirSync(mine); fs.writeFileSync(path.join(mine, 'x'), '1');
  assert.throws(() => build(mine), /沒有動它/); assert.ok(fs.existsSync(path.join(mine, 'x')));
});
