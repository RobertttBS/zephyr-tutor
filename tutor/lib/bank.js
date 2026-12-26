// 題庫：載入、列出。編號和檢查在 web/core-bank.mjs，和網頁版共用
'use strict';
const fs = require('fs');
const path = require('path');
const { REPO, loadPage } = require('./page');
const { checkBank, lessonNo, lessonCode, lessonName } = require('../web/core-bank.mjs');

function listBanks(repo = REPO) {
  const root = path.join(repo, 'tutor', 'bank');
  const ids = [];
  for (const dir of fs.readdirSync(root).sort()) {
    const d = path.join(root, dir);
    if (!fs.statSync(d).isDirectory()) continue;
    for (const f of fs.readdirSync(d).sort()) if (f.endsWith('.json')) ids.push(`${dir}/${f.slice(0, -5)}`);
  }
  return ids;
}

function loadBank(id, repo = REPO) {
  if (!listBanks(repo).includes(id)) throw new Error(`沒有這份題庫：${id}`);
  const bank = JSON.parse(fs.readFileSync(path.join(repo, 'tutor', 'bank', `${id}.json`), 'utf8'));
  return { id, ...bank };
}

/** 有題庫的回，依章、回順序 */
function listLessons(repo = REPO) {
  const titles = new Map();
  const chapterTitle = dir => {
    if (!titles.has(dir)) titles.set(dir, JSON.parse(fs.readFileSync(path.join(repo, 'codestory', dir, 'series.json'), 'utf8')).title);
    return titles.get(dir);
  };
  return listBanks(repo).filter(lessonNo).map(id => {
    const { title, page } = loadBank(id, repo);
    return { id, ...lessonNo(id), title, chapter: chapterTitle(id.split('/')[0]), page };
  }).sort((a, b) => a.ch - b.ch || a.no - b.no);
}

/** codestory 裡所有的回，不管有沒有題庫 */
function pageIds(repo) {
  const root = path.join(repo, 'codestory');
  return fs.readdirSync(root).filter(d => /^\d+-/.test(d)).flatMap(d =>
    fs.readdirSync(path.join(root, d)).filter(f => /^\d+-.*\.html$/.test(f)).map(f => `${d}/${f.slice(0, -5)}`));
}

/** 把 5-5、ch5-5、第5章第5回、NN-章名/5 這類寫法轉成 { id }；只給章是 { chapter }；對不上是 { error } */
function resolveLesson(text, repo = REPO) {
  const t = String(text ?? '').normalize('NFKC').trim().toLowerCase();
  const byNo = t.match(/^(?:ch)?(\d+)(?:[-/.](\d+))?$/) || t.match(/^第\s*(\d+)\s*章(?:\s*第\s*(\d+)\s*回)?$/);
  const bySlug = !byNo && t.match(/^((\d+)-[a-z][^/]*)(?:\/((\d+)(?:-[^/]+)?))?$/);
  if (!byNo && !bySlug) return { error: `看不懂「${text}」，請寫成 章-回，例如 5-5` };
  const ch = Number(byNo ? byNo[1] : bySlug[2]);
  const rawNo = byNo ? byNo[2] : bySlug[4];
  const inChapter = pageIds(repo).filter(id => lessonNo(id).ch === ch);
  // 寫了名稱就要完全對上，不能只看數字
  if (!inChapter.length || (bySlug && !inChapter[0].startsWith(`${bySlug[1]}/`))) return { error: bySlug ? `沒有「${bySlug[1]}」這一章` : `沒有第 ${ch} 章` };
  if (rawNo == null) return { chapter: ch };
  const no = Number(rawNo);
  const id = inChapter.find(x => lessonNo(x).no === no);
  if (!id) return { error: `沒有第 ${ch} 章第 ${no} 回` };
  if (bySlug && bySlug[3] !== bySlug[4] && id !== t) return { error: `沒有「${t}」這一回` };
  return listBanks(repo).includes(id) ? { id } : { error: `第 ${ch} 章第 ${no} 回還沒有題庫` };
}

/** 下一個有題庫的回，可以跨章；最後一回是 null */
function nextLesson(id, repo = REPO) {
  const all = listLessons(repo), i = all.findIndex(l => l.id === id);
  return (i >= 0 && all[i + 1]) || null;
}

const checkById = (id, repo = REPO) => { const b = loadBank(id, repo); return checkBank(b, loadPage(b.page, repo)); };

module.exports = { listBanks, loadBank, checkBank, checkById, lessonNo, listLessons, resolveLesson, nextLesson, lessonCode, lessonName };
