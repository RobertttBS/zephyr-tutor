// 家教控制動畫和標示圖上的部分：服務端的規則、CLI 的寫法，以及網頁版
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { rig, makeRepo, makeBank, ANIM, ANIM_PAGE } = require('./fixture');
const { startMock } = require('../mock/live');
const { LIVE } = require('../web/site-config.mjs');

const ID = '01-fixture/01-list', PAGES = { [ID]: ANIM_PAGE }; // 第 1 節〔3〕是流程圖，第 2 節〔4〕是 5 步的動畫
const start = async (t, section = 2) => {
  const r = await rig(t, [ID], PAGES);
  const id = (await r.post('start', { bank: ID, section, remote: true })).body.id;
  const tool = async (name, args = {}) => (await r.post('tool', { id, name, args })).body.result;
  return { ...r, id, tool, point: args => tool('point_at', { block: 4, ...args }), viewing: b => r.post('viewing', { id, fig: ANIM.id, ...b }), view: async () => (await r.post('view', { id })).body.reader_view };
};
const ok = r => { assert.equal(r.code, 0, r.stderr); return r.stdout; };

test('step、until、move：停在哪一步、走到頭和尾時說明原因', async t => {
  const r = await start(t);
  assert.deepEqual((await r.point({})).target, { type: 'fig', nth: 0, text: '', lines: null }); // 沒指定步數就不換步
  assert.equal((await r.point({ step: 3 })).target.step, 3);
  assert.equal((await r.point({ move: 'next' })).target.step, 4);
  assert.equal((await r.point({ move: 'next' })).target.step, 5);
  assert.match((await r.point({ move: 'next' })).error, /已經在最後一步（第 5 步）/);
  assert.equal((await r.point({ move: 'prev' })).target.step, 4, '失敗的那次不能改變目前的步數');
  assert.deepEqual([(await r.point({ step: 2, until: 3 })).target.until, (await r.point({ move: 'next' })).target.step], [3, 4], '範圍播完後從最後一步接下去');
  assert.equal((await r.point({ step: 1 })).target.step, 1);
  assert.match((await r.point({ move: 'prev' })).error, /已經在第 1 步/);
  assert.match((await r.point({ move: 'up' })).error, /next 或 prev/);
  for (const step of [0, 6, -1, 1.5, '2']) assert.match((await r.point({ step })).error, /只有第 1 到 5 步/, String(step));
  // CLI 的 4:2-4 用 from、to 送來，意思和 step、until 一樣
  const { target } = await r.point({ from: 2, to: 4 });
  assert.deepEqual([target.step, target.until, target.steps, target.lines], [2, 4, 5, null]);
});

test('還沒動過的動畫在第 1 步：往後是第 2 步', async t => {
  const r = await start(t);
  assert.match((await r.point({ move: 'prev' })).error, /已經在第 1 步/);
  assert.equal((await r.point({ move: 'next' })).target.step, 2);
});

test('對不是動畫的區塊指定步數，或找不到圖上的字，都說明原因', async t => {
  const r = await start(t, 1);
  for (const a of [{ step: 1 }, { move: 'next' }]) {
    assert.match((await r.point({ block: 3, ...a })).error, /〔3〕不是動畫，沒有步數/);
    assert.match((await r.point({ block: 1, ...a })).error, /〔1〕不是圖/);
  }
  assert.match((await r.point({ block: 1, part: 'next' })).error, /〔1〕不是圖/);
  assert.match((await r.point({ block: 3, part: '沒有這個字' })).error, /找不到「沒有這個字」。圖上的字：.*節點甲/);
  assert.match((await r.tool('point_at', { points: [{ block: 1 }, { block: 3, step: 1 }] })).error, /第 2 處〔3〕不是動畫/);
  assert.match((await r.tool('point_at', { points: [{ block: 3, from: 65, to: 70 }] })).error, /找不到「65-70」/, '數字範圍要整個拿去找');
  assert.deepEqual((await r.point({ block: 3, from: 65 })).target, { type: 'fig', nth: 0, text: '', lines: null }, '模型多帶了行號，照樣標整張圖');
  const { target } = await r.point({ block: 3, part: 'head' });
  assert.deepEqual([target.parts, target.step], [[{ label: 'head', ref: 'r-h' }], undefined]);
});

test('同一次可以換步又標出圖上的部分；多處時有一處錯就都不換步', async t => {
  const r = await start(t);
  const { target } = await r.point({ step: 3, part: '新節點' });
  assert.deepEqual([target.step, target.parts.map(p => p.ref)], [3, ['ins-new']]);
  assert.match((await r.tool('point_at', { points: [{ block: 4, step: 5 }, { block: 99 }] })).error, /第 2 處/);
  assert.equal((await r.point({ move: 'next' })).target.step, 4);
});

test('標動畫裡這一步還看不到的東西：說出它在第幾步，換到那一步就能標', async t => {
  const r = await start(t);
  assert.match((await r.point({ part: '新節點' })).error, /第 1 步看不到「新節點」，它出現在第 2、3、4、5 步/);
  assert.equal((await r.point({ part: '完成', step: 1, until: 5 })).target.until, 5, '範圍內看得到就可以');
  await r.point({ step: 1 }); await r.point({ step: 2 });
  assert.equal((await r.point({ part: '新節點' })).target.parts.length, 1);
});

test('讀者自己操作後 10 秒內不搶：帶 held，不換步；10 秒後照常', async t => {
  const r = await start(t);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  await r.point({ step: 4 });
  assert.equal(await r.view(), null, '家教換的步不算讀者的');
  assert.equal((await r.viewing({ step: 2 })).status, 200);
  assert.deepEqual(await r.view(), [{ block: 4, step: 2 }]);
  let { target } = await r.point({ step: 5 });
  assert.deepEqual([target.step, target.held], [5, 2]);
  t.mock.timers.tick(9999);
  ({ target } = await r.point({ move: 'next' }));
  assert.deepEqual([target.step, target.held], [3, 2], '從讀者停的那一步算');
  assert.deepEqual(await r.view(), [{ block: 4, step: 2 }]);
  assert.equal((await r.point({ part: '新節點' })).target.held, undefined, '只標部分不換步，不用等');
  t.mock.timers.tick(1);
  ({ target } = await r.point({ step: 5 }));
  assert.deepEqual([target.step, target.held], [5, undefined]);
  assert.equal(await r.view(), null);
});

test('讀者正在播放時，超過 10 秒也不搶；停下來才重新算；頁面不見了就不再等', async t => {
  const r = await start(t);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  await r.viewing({ step: 2, playing: true });
  t.mock.timers.tick(30000);
  assert.equal((await r.point({ step: 5 })).target.held, 2);
  await r.viewing({ step: 3, playing: false });
  t.mock.timers.tick(5000);
  assert.equal((await r.point({ step: 5 })).target.held, 3);
  t.mock.timers.tick(5000);
  assert.equal((await r.point({ step: 5 })).target.held, undefined);
  await r.viewing({ step: 1, playing: true });
  t.mock.timers.tick(60000); // 播放中每一步都會回報，這麼久沒有就是頁面關了
  assert.equal((await r.point({ step: 5 })).target.held, undefined);
});

test('讀者按「跳到家教講的第 n 步」之後，從那一步接著往下，也不再算讀者停的', async t => {
  const r = await start(t);
  await r.viewing({ step: 2 });
  assert.equal((await r.point({ step: 4 })).target.held, 2);
  await r.viewing({ step: 4, follow: true });
  assert.equal(await r.view(), null);
  const { target } = await r.point({ move: 'next' });
  assert.deepEqual([target.step, target.held], [5, undefined]);
});

test('viewing 只收這一節真的有的動畫和步數', async t => {
  const r = await start(t);
  for (const b of [{ step: 0 }, { step: 6 }, { step: '2' }, {}, { step: 1, fig: 'ring' }]) assert.equal((await r.viewing(b)).status, 400, JSON.stringify(b));
  assert.equal(await r.view(), null);
  assert.equal((await r.post('viewing', { id: 'x', fig: ANIM.id, step: 1 })).status, 404);
});

test('作答結果附上讀者停在哪一步；這一節上完、換節後不帶；重複送達也不帶', async t => {
  const r = await start(t);
  await r.tool('show_question', { kind: 'probe' });
  await r.viewing({ step: 3 });
  await r.post('answer', { id: r.id, question_id: 's2-probe', choice: 'A' });
  const wait = async q => (await r.post('wait', { id: r.id, question_id: q, timeout_ms: 100 })).body;
  assert.deepEqual((await wait('s2-probe')).reader_view, [{ block: 4, step: 3 }]);
  const again = await wait('s2-probe');
  assert.equal(again.already_delivered, true); assert.equal(again.reader_view, undefined);
  await r.tool('show_question', { kind: 'confirm' });
  const right = await r.tool('submit_answer', { question_id: 's2-c1', choice: 'A' }); // (節 + 題) % 3 是正確選項
  assert.deepEqual([right.correct, right.reader_view], [true, undefined]);
  await r.tool('goto_section', { section: 3 });
  assert.equal(await r.view(), null);
  await r.tool('show_question', { kind: 'probe' });
  assert.equal((await r.tool('submit_answer', { question_id: 's3-probe', choice: 'A' })).reader_view, undefined);
});

/** 第 2 節第一題確認題的依據改成動畫第 4 步的旁白 */
const animBank = repo => { const bank = makeBank(ID, repo); bank.sections[1].confirm[0].evidence = [ANIM.steps[3].say]; return bank; };

test('依據是動畫旁白時，作答後自動停在那一步；讀者剛操作過就帶 held', async t => {
  const r = await rig(t, [ID], PAGES);
  r.writeBank(ID, animBank(r.repo));
  const run = async view => {
    const id = (await r.post('start', { bank: ID, section: 2, remote: true })).body.id;
    if (view) await r.post('viewing', { id, fig: ANIM.id, step: view });
    await r.post('tool', { id, name: 'show_question', args: { kind: 'probe' } });
    const { result } = (await r.post('tool', { id, name: 'submit_answer', args: { question_id: 's2-probe', choice: 'A' } })).body;
    assert.deepEqual(result.pointed, [{ block: 4, step: 4, ...(view && { held: view }) }]);
    const point = (await r.replay()).find(e => e.name === 'point_at').result;
    assert.deepEqual([Object.keys(point), point.auto], [['target', 'targets', 'auto'], true]);
    return { result, point };
  };
  const a = await run();
  assert.deepEqual([a.point.target.step, a.point.target.held, a.result.reader_view], [4, undefined, undefined]);
  const b = await run(2);
  assert.deepEqual([b.point.target.step, b.point.target.held, b.result.reader_view], [4, 2, [{ block: 4, step: 2 }]]);
});

test('CLI：point 的每種寫法、錯誤說明，以及讀者自己操作時的提醒', async t => {
  const r = await rig(t, [ID], PAGES);
  const id = ok(await r.cli('start', '1-1', '2')).match(/課堂 ID：(\S+)/)[1];
  const point = async (...a) => ok(await r.cli('point', ...a)).trim(), bad = async (...a) => { const x = await r.cli('point', ...a); assert.equal(x.code, 1, x.stdout); return x.stderr; };
  assert.equal(await point('4:3'), '已標示〔4〕（第 3 步）');
  assert.equal(await point('4:+'), '已標示〔4〕（第 4 步）');
  assert.equal(await point('4:-'), '已標示〔4〕（第 3 步）');
  assert.match(await point('4:2-4'), /^已標示〔4〕（第 2–4 步）\n動畫會依講解的速度，從第 2 步自動走到第 4 步/);
  assert.match(await point('4:新節點'), /^已標示〔4〕（「新節點/);
  assert.match(await point('2:20-21', '4:2'), /^已標示：① 〔2〕程式碼（第 20–21 行）、② 〔4〕圖表（第 2 步）$/);
  assert.match(await bad('4:9'), /只有第 1 到 5 步[\s\S]*用法：/);
  assert.match(await bad('2:+'), /〔2〕不是圖/); assert.match(await bad('4:沒有這個字'), /找不到「沒有這個字」/); assert.match(await bad('x'), /格式不正確：x/);
  assert.match(await bad('2:9999'), /行號不在這個區塊/);
  await point('4:5'); assert.match(await bad('4:+'), /最後一步/);
  await point('4:1'); assert.match(await bad('4:-'), /第 1 步/);
  assert.match(await bad('4:2', '4:4'), /同一張動畫一次只能停在一步/);
  // 讀者剛好停在要講的那一步：不算搶畫面，之後的「下一步」從那裡接著走
  await r.post('viewing', { id, fig: ANIM.id, step: 2 });
  assert.match(await point('4:2-4'), /^已標示〔4〕（第 2–4 步）/); assert.match(await point('4:+'), /第 5 步/);
  await r.post('viewing', { id, fig: ANIM.id, step: 2 });
  assert.match(await point('4:5'), /^讀者正在自己操作〔4〕的動畫（停在第 2 步），畫面沒有跳。.*「跳到家教講的第 5 步」/);
  assert.match(ok(await r.cli('status')), /讀者自己把〔4〕的動畫停在第 2 步/);
  ok(await r.cli('ask', 'probe'));
  assert.match(JSON.parse(ok(await r.cli('answer', 'unsure'))).reader_view, /〔4〕的動畫停在第 2 步。先從他看的那一步講起/);
});

test('CLI：標的不是動畫、但這一節有動畫時，提醒可以改標動畫', async t => {
  const r = await rig(t, [ID], PAGES), bank = makeBank(ID, r.repo);
  bank.sections[1].confirm[0].evidence = ['head->next = new;']; r.writeBank(ID, bank);
  ok(await r.cli('start', '1-1', '2')); ok(await r.cli('ask', 'probe'));
  assert.match(JSON.parse(ok(await r.cli('answer', 'unsure'))).next_step, /已經標好 〔2〕第 21 行.*改跑一次 node tutor\/claude\.js point 4:<步>/);
});

test('網頁版：家教講動畫那一節時停在第 2 步；讀者自己操作過，作答結果會告訴家教', async t => {
  const { createSiteApi } = require('../web/site-api.mjs'), { createStore, memoryBackend } = require('../web/site-store.mjs'), { LiveClient } = require('../web/live-client.mjs');
  const { repo } = makeRepo(t, [ID], PAGES), mock = await startMock(), ev = [];
  const load = async () => ({ bank: { id: ID, ...animBank(repo) }, page: ANIM_PAGE }), ls = { length: 0, key: () => null, getItem: () => null, setItem() {}, removeItem() {} };
  const api = createSiteApi({ cfg: { ...LIVE, key: 'k'.repeat(20), httpBase: mock.httpBase, wsBase: mock.wsBase }, store: createStore({ backend: memoryBackend(), ls }), load });
  const speaker = { play() {}, clear() {}, drained: async () => {}, playing: () => false }, mic = { start() {}, stop() {} };
  const client = new LiveClient({ api, speaker, mic, on: (type, data) => ev.push({ type, data }), retryMs: 5 });
  t.after(() => { client.drop(); mock.close(); });
  const until = async (what, f) => { for (let i = 0; i < 200; i++) { const x = ev.find(f); if (x) return x.data; await new Promise(r => setTimeout(r, 20)); } throw new Error(`等不到${what}：${JSON.stringify(ev.slice(-3))}`); };
  await client.start({ bank: ID, section: 2 });
  const q = await until('探底題', e => e.type === 'question');
  await api('viewing', { id: client.id, fig: ANIM.id, step: 5 });
  await assert.rejects(api('viewing', { id: client.id, fig: ANIM.id, step: 9 }), /沒有這一步/);
  await client.pick(q.question_id, 'A');
  // 程式先標依據（動畫第 4 步），家教接著自己標第 2 步；讀者停在第 5 步，兩次都不換步
  const auto = await until('程式的標示', e => e.type === 'point' && Array.isArray(e.data)), own = await until('家教的標示', e => e.type === 'point' && !Array.isArray(e.data));
  assert.deepEqual([auto[0].step, auto[0].held, own.step, own.held], [4, 5, 2, 5]);
  const told = JSON.stringify(mock.log.conns[0].received);
  assert.match(told, /pointed\\":\[{\\"block\\":4,\\"step\\":4,\\"held\\":5}\],\\"reader_view\\":\[{\\"block\\":4,\\"step\\":5}\]/);
  assert.match(mock.log.mints[0].body.bidiGenerateContentSetup.systemInstruction.parts[0].text, /〔4〕\n【動畫】插入一個節點（共 5 步）/);
});
