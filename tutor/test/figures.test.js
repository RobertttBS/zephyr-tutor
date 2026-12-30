// 圖轉文字和圖上可標示的部分：家教看不到圖，只能靠這些文字講解，所以全書每一張都要檢查
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ANIM, ANIM_PAGE } = require('./fixture');
const { REPO, loadPage, sectionText, norm, strip, figParts, stepsShowing, pointTarget, evidencePoints } = require('../lib/page');
const { validate } = require('../../tools/code-story/scripts/anim-lib');

// ★ 全書至少要有幾張。新的圖補齊之後，把數字調成實際的張數，之後不小心少掉才會發現
const LEAST = { anim: 84, tree: 48, timeline: 48, svg: 0 }; // 驗收區的 1 張 timeline（Ch10 第 2 回）不在小節裡，不算

const root = path.join(REPO, 'codestory');
const figsOf = (at, sections) => sections.flatMap((s, i) => s.blocks.flatMap((b, k) => (b.type === 'fig' ? [{ at: `${at} 第 ${i + 1} 節 #${b.fig.id}`, f: b.fig, s, k: k + 1 }] : [])));
/** 全書的圖，加上測試用的那一頁：{ at, f, s, k }，k 是教材編號 */
const book = fs.readdirSync(root).filter(d => /^\d+-/.test(d)).flatMap(d => fs.readdirSync(path.join(root, d)).filter(f => /^\d+-.*\.html$/.test(f)).flatMap(f => figsOf(`${d}/${f}`, loadPage(`codestory/${d}/${f}`).sections)));
const figs = [...book, ...figsOf('測試頁', ANIM_PAGE.sections)];
const ofType = (...types) => figs.filter(x => types.includes(x.f.type));
const textOf = f => sectionText({ title: 'x', blocks: [{ type: 'fig', fig: f }] });
/** 轉文字時漏掉的值。教材自己寫到 undefined（例如 undefined reference）不算 */
const broken = (text, source) => { const count = (s, w) => s.split(w).length - 1, raw = JSON.stringify(source); return ['undefined', 'NaN', '[object '].filter(w => count(text, w) > count(raw, w)); };

test('全書的 anim、tree、timeline、svg 都有文字，圖上的字一個不漏', t => {
  const n = Object.fromEntries(Object.keys(LEAST).map(type => [type, book.filter(x => x.f.type === type).length]));
  t.diagnostic(`全書的新圖：${JSON.stringify(n)}`);
  for (const [type, least] of Object.entries(LEAST)) assert.ok(n[type] >= least, `${type} 只看到 ${n[type]} 張`);
  for (const { at, f } of ofType('anim', 'tree', 'timeline')) {
    const t = norm(textOf(f));
    for (const x of [f.title, f.alt, f.legend]) if (x) assert.ok(t.includes(norm(x)), `${at} 少了「${x}」`);
    // 一步一步走過去：每一刻看得到的字都要在
    const hidden = new Set(f.hidden || []), now = structuredClone(f.items);
    for (const st of [{}, ...(f.steps || [])]) {
      for (const [id, p] of Object.entries(st.set || {})) if (now[id]) Object.assign(now[id], p);
      for (const id of st.show || []) hidden.delete(id);
      for (const id of st.hide || []) hidden.add(id);
      for (const [id, it] of Object.entries(now)) if (it.shape !== 'vline' && !hidden.has(id)) for (const x of [it.label, it.sub]) if (x) assert.ok(t.includes(norm(x)), `${at} 少了「${x}」`);
    }
    for (const e of Object.values(f.edges || {})) if (f.type !== 'anim' && e.label) assert.ok(t.includes(norm(e.label)), `${at} 少了箭頭「${e.label}」`);
  }
  for (const { at, f } of ofType('svg')) {
    const t = norm(textOf(f));
    for (const m of f.svg.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)) assert.ok(t.includes(norm(strip(m[1]))), `${at} 少了「${m[1]}」`);
  }
});

test('全書每張圖的文字都沒有 undefined、NaN、[object，也沒有空的箭頭', () => {
  assert.ok(book.length >= 413, `只看到 ${book.length} 張`);
  for (const { at, f } of figs) {
    const t = textOf(f);
    assert.deepEqual(broken(t, f), [], at);
    assert.doesNotMatch(t, /^ → | → (：|；|$)/m, `${at} 有箭頭沒有起點或終點`);
  }
});

test('動畫每一步的旁白和步數都在文字裡，順序相同', () => {
  for (const { at, f } of ofType('anim')) {
    const t = textOf(f);
    assert.ok(t.includes(`【動畫】${f.title}（共 ${f.steps.length} 步）`), at);
    let from = 0;
    f.steps.forEach((st, i) => {
      const pos = t.indexOf(`第 ${i + 1} 步：${st.say}`, from);
      assert.ok(pos >= from, `${at} 第 ${i + 1} 步`); from = pos + 1;
    });
  }
});

test('動畫的文字會說出每一步畫面上變了什麼，箭頭說得出是誰的欄位', () => {
  const f = { id: 'a', type: 'anim', title: 't', hidden: ['e2', 'new'], code: { cite: 'a.c', lines: ['  x = 1;'] },
    items: { box: { shape: 'box', x: 50, y: 50, w: 100, h: 80 }, name: { x: 50, y: 20, label: '甲' }, next: { x: 50, y: 60, label: 'next' }, b: { shape: 'box', x: 300, y: 50, w: 60, h: 40, label: '乙', sub: '3' }, new: { x: 200, y: 200, label: '丙' } },
    edges: { e1: { from: 'next', to: 'b' }, e2: { from: 'b', to: 'new', label: '新的' } },
    steps: [{ say: '開始' }, { say: '改', line: 0, set: { b: { sub: '4' } }, show: ['new', 'e2'], hide: ['e1'] }] };
  const t = textOf(f);
  assert.match(t, /箭頭：\n甲 的 next → 乙（3）\n/);
  assert.match(t, /第 1 步：開始\n第 2 步：改\n {2}程式碼：x = 1;\n {2}畫面：乙（3） 變成 乙（4）；箭頭消失 甲 的 next → 乙（4）；出現 丙；出現箭頭 乙（4） → 丙：新的/);
  assert.ok(!t.split('第 1 步')[0].includes('丙'), '一開始看不到的東西不能先說');
  assert.equal(f.items.b.sub, '3', '不能改到原本的資料');
});

test('svg 轉成文字時有說明和圖上的字；可以標其中一個字', () => {
  const s = { title: 'x', blocks: [{ type: 'fig', fig: { type: 'svg', id: 'g', title: '圖', svg: '<svg aria-label="兩格"><text>甲 &lt;1&gt;</text><text x="1">乙</text></svg>' } }] };
  assert.match(sectionText(s), /【圖表】圖\n兩格\n圖上的文字：甲 <1>、乙/);
  assert.deepEqual(pointTarget(s, 1, null, null, { part: '乙' }).parts, [{ label: '乙', text: '乙' }]);
});

test('每張圖的每個 figParts 都能用自己的字被 pointTarget 找到', () => {
  let n = 0;
  for (const { at, f, s, k } of figs) {
    const parts = figParts(f);
    assert.ok(parts.length > 0, `${at} 沒有可以標的部分`);
    for (const p of parts) {
      n++;
      assert.ok(p.label && (p.ref || p.text || Number.isInteger(p.row)), `${at} ${JSON.stringify(p)}`);
      const got = pointTarget(s, k, null, null, { part: p.label });
      assert.ok(got, `${at} 找不到「${p.label}」`);
      // 同樣的字超過 6 個時只標前 6 個
      assert.ok(got.parts.length === 6 || got.parts.some(x => (x.ref ?? x.row ?? x.text) === (p.ref ?? p.row ?? p.text)), `${at} 「${p.label}」標到別的`);
    }
  }
  assert.ok(n > 1000, String(n));
});

test('找圖上的字：先找完全相同的，再找包含的；大小寫和反引號不影響；最多 6 個', () => {
  const s = { blocks: [{ type: 'fig', fig: { id: 'q', type: 'flow', nodes: [{ id: 'a', label: 'ring' }, { id: 'b', label: 'ring_tail' }, { id: 'c', label: 'Head', sub: 'x' }] } }, { type: 'fig', fig: { id: 'w', type: 'table', cols: ['c'], rows: Array.from({ length: 9 }, (_, i) => ({ cells: [`列 ${i}`] })) } }] };
  const find = (part, k = 1) => pointTarget(s, k, null, null, { part })?.parts.map(p => p.ref ?? p.row);
  assert.deepEqual(find('ring'), ['a']); assert.deepEqual(find('RIN'), ['a', 'b']); assert.deepEqual(find('`head`'), ['c']);
  assert.deepEqual(find('列', 2), [0, 1, 2, 3, 4, 5]); assert.deepEqual(find('列 7', 2), [7]);
  for (const bad of ['沒有', '', '  ']) assert.equal(find(bad), undefined);
});

test('pointTarget 的步數：每一步都行，越界是 null，until 超過就到最後一步，非動畫不帶步數', () => {
  for (const { at, s, k, f } of ofType('anim')) {
    const n = f.steps.length, at1 = fig => pointTarget(s, k, null, null, fig);
    for (let i = 1; i <= n; i++) assert.deepEqual([at1({ step: i }).step, at1({ step: i }).steps], [i, n], at);
    assert.equal(at1({ step: 0 }), null); assert.equal(at1({ step: n + 1 }), null); assert.equal(at1({}).step, undefined);
    assert.equal(at1({ step: 1, until: n }).until, n); assert.equal(at1({ step: 1, until: 99 }).until, n); assert.equal(at1({ step: 2, until: 1 }).until, undefined);
  }
  for (const { s, k } of ofType('tree', 'timeline', 'svg', 'table')) assert.equal(pointTarget(s, k, null, null, { step: 1 }).step, undefined);
});

test('依據是動畫旁白時，evidencePoints 附上那一步；依據是圖上的字就只標區塊', () => {
  for (const { at, f, s, k } of ofType('anim')) for (const [i, st] of f.steps.entries()) {
    const [p, ...rest] = evidencePoints(s, [st.say]);
    assert.equal(rest.length, 0);
    if (p.block !== k) continue; // 前面的段落剛好也有這句話
    assert.equal(p.step, f.steps.findIndex(x => norm(x.say).includes(norm(st.say))) + 1, `${at} 第 ${i + 1} 步`);
  }
  const s = ANIM_PAGE.sections[1];
  assert.deepEqual(evidencePoints(s, [ANIM.steps[3].say]), [{ block: 4, step: 4 }]);
  assert.deepEqual(evidencePoints(s, [ANIM.title]), [{ block: 4 }]);
  // 兩句都在同一張動畫時，停在先列出的那一步
  assert.deepEqual(evidencePoints(s, [ANIM.steps[2].say, ANIM.steps[1].say]), [{ block: 4, step: 3 }]);
});

test('動畫的每個部分至少有一步看得到；stepsShowing 依 show、hide 累計，和播放器相同', () => {
  const f = { id: 'a', hidden: ['x'], steps: [{}, { show: ['x'] }, { hide: ['y'] }, { hide: ['x'] }] };
  assert.deepEqual([stepsShowing(f, [{ ref: 'a-x' }]), stepsShowing(f, [{ ref: 'a-y' }]), stepsShowing(f, [{ ref: 'a-x' }, { ref: 'a-y' }])], [[2, 3], [1, 2], [1, 2, 3]]);
  const { stateAt } = require('../../tools/code-story/assets/anim-player.js');
  for (const { at, f: g } of ofType('anim')) for (const p of figParts(g)) {
    const on = stepsShowing(g, [p]);
    assert.ok(on.length, `${at}「${p.label}」每一步都看不到`);
    assert.deepEqual(on, g.steps.flatMap((_, i) => (stateAt(g, i).items[p.ref.slice(g.id.length + 1)].visible ? [i + 1] : [])), `${at}「${p.label}」`);
  }
});

test('上標轉成「的 N 次方」，不會和前面的數字黏在一起；標段落時用的字和頁面上的相同', () => {
  assert.equal(strip('2<sup>21</sup> 頁'), '2 的 21 次方 頁');
  assert.equal(pointTarget({ blocks: [{ type: 'p', html: '共 2<sup>21</sup> 頁' }] }, 1).text, '共 221 頁');
});

test('測試用的動畫符合產生器的規則', () => assert.deepEqual(validate(ANIM), []));
