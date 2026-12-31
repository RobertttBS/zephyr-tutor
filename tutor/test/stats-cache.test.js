// 人數和排名的暫存（只有這個網站用）：請求變少，但自己的紀錄、登出和清除要馬上有效。不連網。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createStats, RANK, COUNT } = require('../web/stats.mjs');
const { cachedFetch, CACHE, COUNTS_TTL, RANK_TTL } = require('../web/stats-cache.mjs');

function rig(cached = true) {
  const m = new Map(), s = { t: 1e12, sent: [], lessons: { a: [5, 1], b: [2, 0] }, me: { nickname: '小明', finished: 1, rank: 2, total: 3 }, status: 200, hold: null };
  s.ls = { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } }; s.m = m; s.done = [];
  const net = async (path, init) => {
    s.sent.push(`${init.method} ${path}`); const body = JSON.stringify(s.lessons); await s.hold;
    if (s.status !== 200) return Response.json({ error: 'x', code: s.status === 401 ? 'session' : 'down' }, { status: s.status });
    if (/logout|leave|forget/.test(path)) return Response.json({});
    if (path !== '/api/stats') return Response.json({ me: s.me, top: [] });
    if (init.method === 'GET') return new Response(`{"lessons":${body}}`);
    const { lessons } = JSON.parse(init.body); for (const [l, v] of Object.entries(lessons)) s.lessons[l] = [s.lessons[l][0] + (v === 's'), s.lessons[l][1] + (v === 'f')];
    return Response.json({ lessons: Object.fromEntries(Object.keys(lessons).map(l => [l, s.lessons[l]])) });
  };
  /** 打開一頁。讀者已經同意算進人數 */
  s.page = () => { const p = createStats({ ls: s.ls, now: () => s.t, finished: async () => s.done, fetchImpl: cached ? cachedFetch({ ls: s.ls, now: () => s.t, fetchImpl: net }) : net }); p.agree(); return p; };
  s.take = () => s.sent.splice(0);
  return s;
}

const kept = s => !!JSON.parse(s.m.get(CACHE) || '{}').rank;

test('人數：30 分鐘內換頁不再問；自己剛上過的馬上看得到；時間到、存的東西壞掉或時鐘往回調就重問', async () => {
  const s = rig(); assert.deepEqual((await s.page().counts()).a, [5, 1]); assert.deepEqual(s.take(), ['GET /api/stats']);
  await s.page().mark('a', 's'); assert.deepEqual(s.take(), ['POST /api/stats']);
  assert.deepEqual((await s.page().counts()).a, [6, 1], '換頁後還在，不用重抓'); assert.deepEqual(s.take(), []);
  s.t += COUNTS_TTL; s.lessons.b = [9, 9]; assert.deepEqual((await s.page().counts()).b, [9, 9]); assert.equal(s.take().length, 1);
  for (const bad of ['{', '{"counts":{"at":1e12}}', JSON.stringify({ counts: { at: s.t + 1e6, lessons: {} } }), JSON.stringify({ counts: { at: s.t, lessons: 3 } })]) { s.m.set(CACHE, bad); assert.deepEqual((await s.page().counts()).b, [9, 9]); assert.equal(s.take().length, 1, bad); }
});
test('人數：連不上不會被記住；不准存資料時照常問；較早問的晚回來不蓋掉自己的', async () => {
  const s = rig(); s.status = 503; assert.equal(await s.page().counts(), null); s.status = 200; assert.ok(await s.page().counts()); assert.equal(s.take().length, 2);
  const f = cachedFetch({ ls: null, now: () => s.t, fetchImpl: async () => Response.json({ lessons: { a: [1, 0] } }) }); assert.deepEqual(await (await f('/api/stats', { method: 'GET' })).json(), { lessons: { a: [1, 0] } });
  s.m.clear(); let go; s.hold = new Promise(r => { go = r; }); const p = s.page(), slow = p.counts(); s.hold = null; await p.mark('a', 's'); go(); await slow;
  assert.deepEqual((await s.page().counts()).a, [6, 1]);
});
test('人數：沒有快照時，送出的回應不會變成快照；上過和上完是兩筆，都要送', async () => {
  const s = rig(); await s.page().mark('a', 's'); assert.ok(!s.m.has(CACHE)); s.take(); assert.deepEqual((await s.page().counts()).b, [2, 0]); s.take();
  let go; s.hold = new Promise(r => { go = r; }); const p = s.page(), one = p.mark('b', 's'); while (!s.sent.length) await new Promise(r => setImmediate(r)); // 上過的還在路上就上完了
  const two = p.mark('b', 'f'); while (s.sent.length < 2) await new Promise(r => setImmediate(r)); go(); await Promise.all([one, two]); assert.deepEqual(s.take(), ['POST /api/stats', 'POST /api/stats']); assert.equal(JSON.parse(s.m.get(COUNT)).sent.b, 'f');
});
test('存的東西沒有完整通行碼；清除裝置資料會清掉；有快照但連不上時，加入會說原因', async () => {
  const { createStore, memoryBackend } = await import('../web/site-store.mjs'), token = 'abcdefghSECRETSECRET', s = rig(); s.ls.setItem(RANK, JSON.stringify({ token }));
  await s.page().counts(); await s.page().rank(); assert.ok(kept(s)); assert.ok(!s.m.get(CACHE).includes('SECRET'));
  assert.doesNotMatch(CACHE, /^zt-|^tutor/, '使用導覽看到這種 key 會以為不是第一次來');
  s.ls.key = i => [...s.m.keys()][i]; Object.defineProperty(s.ls, 'length', { get: () => s.m.size }); await createStore({ backend: memoryBackend(), ls: s.ls }).wipe(); assert.ok(!s.m.has(CACHE));
  await s.page().counts(); s.status = 503; const p = s.page(); assert.ok(await p.counts()); await assert.rejects(p.join('cred', '小明'), e => e.message === 'x');
});
test('同一筆紀錄還沒回來時不重送', async () => {
  const s = rig(); let go; s.hold = new Promise(r => { go = r; }); const p = s.page(), two = [p.mark('a', 's'), p.mark('a', 's')]; go(); await Promise.all(two);
  assert.deepEqual(s.take(), ['POST /api/stats']); assert.deepEqual(s.lessons.a, [6, 1]); assert.equal(JSON.parse(s.m.get(COUNT)).sent.a, 's');
});
test('排名：5 分鐘內不重問；上完、改名馬上更新；換人登入不會看到上一個人的', async () => {
  const s = rig(), login = token => s.ls.setItem(RANK, JSON.stringify({ token, nickname: '小明', sent: s.done })); login('t1');
  await s.page().rank(); await s.page().rank(); assert.deepEqual(s.take(), ['GET /api/rank']);
  s.done = ['a']; s.me = { ...s.me, finished: 2 }; assert.equal((await s.page().rank()).me.finished, 2); assert.equal((await s.page().rank()).me.finished, 2); assert.deepEqual(s.take(), ['POST /api/rank/finished']);
  s.me = { ...s.me, nickname: '小華' }; await s.page().rename('小華'); assert.equal((await s.page().rank()).me.nickname, '小華'); assert.deepEqual(s.take(), ['POST /api/rank/nickname']);
  s.t += RANK_TTL; await s.page().rank(); assert.equal(s.take().length, 1);
  login('t2'); await s.page().rank(); assert.deepEqual(s.take(), ['GET /api/rank']);
});
test('排名：登出、退出、過期都不留暫存；等的時候登出或清除也不會寫回來', async () => {
  for (const act of ['logout', 'leave']) { const s = rig(); s.ls.setItem(RANK, '{"token":"t"}'); await s.page().rank(); assert.ok(kept(s)); await s.page()[act](); assert.ok(!kept(s), act); }
  const s = rig(); s.ls.setItem(RANK, '{"token":"t"}'); await s.page().rank(); s.t += RANK_TTL; s.status = 403; await assert.rejects(s.page().rank()); assert.ok(!kept(s)); s.status = 401; await assert.rejects(s.page().rank()); assert.ok(!kept(s));
  s.status = 200; s.ls.setItem(RANK, '{"token":"t"}'); let go; s.hold = new Promise(r => { go = r; }); const w = s.page().rank(); await new Promise(r => setTimeout(r, 5)); s.m.clear(); go(); await w; assert.ok(!kept(s));
});
test('取消算進人數：刪掉編號的請求照常送出，人數和名次的暫存都留著', async () => {
  const s = rig(); s.ls.setItem(RANK, '{"token":"t"}'); const p = s.page(); await p.counts(); await p.rank(); await p.mark('a', 's'); s.take();
  assert.equal(await p.refuse(), true); assert.deepEqual(s.take(), ['POST /api/stats/forget']); assert.ok(kept(s)); assert.equal(s.m.get(COUNT), '{"consent":"no"}');
});
test('請求數：每回 15 分鐘、上完 4 回、每回之間回首頁，已加入排名', async () => {
  const run = async cached => { const s = rig(cached); s.lessons = Object.fromEntries('abcd'.split('').map(l => [l, [0, 0]])); s.ls.setItem(RANK, '{"token":"t","sent":[]}');
    for (const l of 'abcd') { let p = s.page(); await p.catchUp(); await p.counts(); await p.rank(); p = s.page(); await p.counts(); await p.mark(l, 's'); s.t += 15 * 60000; s.done = [...s.done, l]; await p.mark(l, 'f'); await p.rank(); }
    return { n: s.sent.length, lessons: s.lessons }; };
  const before = await run(false), after = await run(true); console.log(`# /api 請求 ${before.n} → ${after.n}（before 沒算瀏覽器自己的 5 分鐘快取）`);
  assert.deepEqual(after.lessons, before.lessons); assert.ok(after.n < before.n);
});
