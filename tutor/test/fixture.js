// 測試用的暫存 repo：真的教材 + 自動產生的題庫，不受 tutor/bank 有幾份影響。
// codestory 是 symlink，所以服務不會給出教材頁（serveFile 擋掉 repo 外的檔案）。
// 傳 pages（{ 回的 id: 頁面資料 }）時不用真的教材，只有這幾頁。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { REPO, loadPage } = require('../lib/page');

const COPY = ['claude.js', 'server.js', 'inject.js', 'check.js', 'lib', 'mock', 'web'];

function makeBank(id, repo = REPO) {
  const page = `codestory/${id}.html`;
  const { title, sections } = loadPage(page, repo);
  const confirm = (s, n, k) => ({
    id: `s${n}-c${k}`, q: `第 ${n} 節確認題 ${k}`, evidence: [s.title],
    options: ['甲選項', '乙選項', '丙選項'].map((text, i) => (i === (n + k) % 3 ? { text, correct: true, why: '對的理由' } : { text, why: '錯的理由', misconception: '常見誤解' })),
  });
  return { page, title, sections: sections.map((s, i) => ({
    n: i + 1, title: s.title, reteach: '換個角度', deeper: { q: '再想想', a: '答案' },
    probe: { id: `s${i + 1}-probe`, q: `第 ${i + 1} 節探底題`, evidence: [s.title], options: ['solid', 'partial', 'unsure'].map(level => ({ text: `${level} 選項`, level, reply: '回覆' })) },
    confirm: [confirm(s, i + 1, 1), confirm(s, i + 1, 2)],
  })) };
}

/** 建立暫存 repo；ids 是要有題庫的回 */
function makeRepo(t, ids, pages) {
  const repo = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'tutor-repo-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  for (const f of COPY) fs.cpSync(path.join(REPO, 'tutor', f), path.join(repo, 'tutor', f), { recursive: true });
  if (!pages) fs.symlinkSync(path.join(REPO, 'codestory'), path.join(repo, 'codestory'));
  else for (const [id, data] of Object.entries(pages)) {
    const file = path.join(repo, 'codestory', `${id}.html`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `<script>\nconst D = ${JSON.stringify(data)};\n</script>`);
    fs.writeFileSync(path.join(path.dirname(file), 'series.json'), JSON.stringify({ title: '測試用的章' }));
  }
  const writeBank = (id, bank) => {
    const file = path.join(repo, 'tutor', 'bank', `${id}.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(bank));
  };
  for (const id of ids) writeBank(id, makeBank(id, pages && repo));
  return { repo, writeBank };
}

/** 暫存 repo 加上跑起來的服務和 CLI */
async function rig(t, ids, pages) {
  const { repo, writeBank } = makeRepo(t, ids, pages);
  const notesDir = path.join(repo, 'notes-out');
  fs.mkdirSync(notesDir);
  const { createServer } = require(path.join(repo, 'tutor', 'server.js'));
  const server = createServer({ key: '', model: 'm', lang: 'zh-Hant', voice: '', notesDir, apiVersion: 'v1beta', httpBase: 'http://127.0.0.1:0', wsBase: 'ws://127.0.0.1:0' });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const { port } = server.address(), base = `http://127.0.0.1:${port}`;
  const cli = (...args) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(repo, 'tutor', 'claude.js'), ...args], { env: { ...process.env, TUTOR_PORT: String(port), NOTES_DIR: notesDir }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.setEncoding('utf8').on('data', d => { stdout += d; });
    child.stderr.setEncoding('utf8').on('data', d => { stderr += d; });
    child.on('error', reject);
    child.on('close', code => resolve({ code, stdout, stderr }));
  });
  const post = async (name, body) => {
    const r = await fetch(`${base}/api/tutor/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  /** 現在連上 events 會收到的重播；沒有課堂時是空陣列 */
  const replay = async () => {
    const res = await fetch(`${base}/api/tutor/events`), reader = res.body.getReader(), dec = new TextDecoder();
    setTimeout(() => reader.cancel().catch(() => {}), 80);
    let buf = '';
    for (;;) { const { value, done } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true }); }
    return [...buf.matchAll(/^data: (.*)$/gm)].map(m => JSON.parse(m[1]));
  };
  const notes = () => fs.readdirSync(notesDir).filter(f => f.endsWith('.md'));
  /** 下一次有人呼叫這個 API 時完成 */
  const called = name => new Promise(r => { server.on('request', function f(req) { if (req.url === `/api/tutor/${name}`) { server.off('request', f); r(); } }); });
  return { repo, writeBank, called, notesDir, notes, port, base, cli, post, replay };
}

/** 一張 5 步的動畫和放它的頁面：第 1 節〔3〕是流程圖，第 2 節〔4〕是動畫，第 3 節沒有圖 */
const ANIM = { type: 'anim', id: 'ins', title: '插入一個節點', alt: '在 head 後面插入新節點', width: 390, height: 200, legend: '只畫 next', hidden: ['new', 'tag', 'n-a', 'h-n'],
  code: { cite: 'list.h', lines: ['new->next = head->next;', 'head->next = new;'] },
  items: { head: { shape: 'box', x: 70, y: 40, label: 'head' }, a: { shape: 'box', x: 320, y: 40, label: '節點甲' }, new: { shape: 'box', x: 200, y: 140, label: '新節點', sub: '還沒接上' }, tag: { shape: 'text', x: 70, y: 180, label: '完成' } },
  edges: { 'h-a': { from: 'head', to: 'a', label: 'next' }, 'n-a': { from: 'new', to: 'a' }, 'h-n': { from: 'head', to: 'new' } },
  steps: [{ say: '一開始 head 指向節點甲。' }, { say: '準備好新節點，還沒有人指向它。', show: ['new'], hot: ['new'] }, { say: '新節點先指向節點甲。', line: 0, show: ['n-a'] }, { say: 'head 改成指向新節點。', line: 1, set: { new: { sub: '接上了' } }, show: ['h-n'], hide: ['h-a'] }, { say: '插入完成。', show: ['tag'] }] };
const END = { type: 'conclude', html: '記住這個順序。' };
const ANIM_PAGE = { title: '動畫測試', sections: [
  { title: '認識串列', blocks: [{ type: 'p', html: '每個節點都有 <code>next</code>。' }, { type: 'code', file: 'list.h', lines: [{ n: 10, t: 'struct node *next;' }] }, { type: 'fig', fig: { type: 'flow', id: 'ring', title: '一圈', nodes: [{ id: 'r-h', label: 'head', col: 0, row: 0 }, { id: 'r-a', label: '節點甲', col: 1, row: 0 }], edges: [{ from: 'r-h', to: 'r-a' }] } }, END] },
  { title: '插入節點', blocks: [{ type: 'p', html: '插入只要改兩個指標。' }, { type: 'code', file: 'list.h', lines: [{ n: 20, t: 'new->next = head->next;' }, { n: 21, t: 'head->next = new;' }] }, { type: 'p', html: '看下面的動畫。' }, { type: 'fig', fig: ANIM }, END] },
  { title: '走訪', blocks: [{ type: 'p', html: '一路跟著 <code>next</code> 走。' }, END] },
] };

module.exports = { makeBank, makeRepo, rig, ANIM, ANIM_PAGE };
