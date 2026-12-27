// 學習進度的資料格式與合併規則。只有純函式，不碰儲存，也不碰網路。
//
// doc = { app, v, progress, quiz, notes }，匯出檔和 Drive 上的檔案都是這個格式。
//   progress  '章/回#節' → { grade: [passed|review, 時間]|null, other: [open|skipped, 時間]|null, del: 時間 }
//   quiz      '章/回' → { 題目 id → { i: 選項|null, at: 時間 } }，i 是 null 代表清掉了
//   notes     筆記 id → { at, bank, title, name, text }，刪掉之後是 { at, del: true }
//
// 每個欄位都取時間最新的，所以不管哪台裝置先同步、同步幾次，結果都一樣。
// 刪除也要留下時間，不然另一台裝置會把刪掉的東西又帶回來。

export const APP = 'zephyr-tutor', VERSION = 1;
const GRADE = new Set(['passed', 'review']), OTHER = new Set(['open', 'skipped']);
const BANK = /^\d+-[\w-]+\/\d+-[\w-]+$/, SECTION = /^(\d+-[\w-]+\/\d+-[\w-]+)#(\d{1,3})$/, QUESTION = /^s\d+-(probe|c\d+)$/, NOTE = /^[0-9a-f-]{8,40}$/;

export const emptyDoc = () => ({ app: APP, v: VERSION, progress: {}, quiz: {}, notes: {} });
export const sectionKey = (bank, n) => `${bank}#${n}`;

/** 時間相同時用內容比大小，兩邊合併的結果才會一樣 */
const later = (a, b, at) => {
  if (!a || !b) return a || b || null;
  if (at(a) !== at(b)) return at(a) > at(b) ? a : b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
};
const pair = (a, b) => later(a, b, x => x[1]);
const byAt = (a, b) => later(a, b, x => x.at);
const mergeSection = (a, b) => ({ grade: pair(a.grade, b.grade), other: pair(a.other, b.other), del: Math.max(a.del, b.del) });
function mergeMap(a, b, one) {
  const out = {};
  for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    const x = Object.hasOwn(a, k) ? a[k] : null, y = Object.hasOwn(b, k) ? b[k] : null;
    out[k] = x && y ? one(x, y) : x || y;
  }
  return out;
}

export function merge(a, b) {
  return { app: APP, v: VERSION,
    progress: mergeMap(a.progress, b.progress, mergeSection),
    quiz: mergeMap(a.quiz, b.quiz, (x, y) => mergeMap(x, y, byAt)),
    notes: mergeMap(a.notes, b.notes, byAt) };
}
/** 欄位順序不影響結果 */
export const same = (a, b) => { const c = d => JSON.stringify(merge(emptyDoc(), d), (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1))) : v)); return c(a) === c(b); };

/** 下載筆記用的檔名：只留文字、數字和常見標點，結尾一定是 .md，匯入的檔案才不能指定別的副檔名 */
const noteFile = s => `${[...String(s ?? '').replace(/\.md$/i, '').replace(/[^\p{L}\p{M}\p{N} ._()（）「」，、：？！-]/gu, '-').replace(/^[. ]+/, '')].slice(0, 197).join('') || '筆記'}.md`;

/** 檔案來自別的裝置或使用者匯入，所以每個欄位都要檢查。看不懂的項目略過 */
export function parseDoc(input) {
  if (!input || typeof input !== 'object' || input.app !== APP) throw new Error('這不是 Zephyr 家教的進度檔');
  if (input.v > VERSION) throw Object.assign(new Error('這份進度是較新版本存的。請重新整理網頁，再試一次'), { code: 'newer' });
  if (input.v !== VERSION) throw new Error('這份進度檔的版本不對');
  const time = t => Number.isSafeInteger(t) && t >= 0 && t < 4102444800000; // 2100 年以後的當成壞資料
  const entries = o => (o && typeof o === 'object' && !Array.isArray(o) ? Object.entries(o) : []);
  const status = (x, set) => (Array.isArray(x) && set.has(x[0]) && time(x[1]) ? [x[0], x[1]] : null);
  const text = (s, max) => String(s ?? '').slice(0, max);
  const out = emptyDoc();
  for (const [k, r] of entries(input.progress)) {
    if (!SECTION.test(k) || !r) continue;
    const x = { grade: status(r.grade, GRADE), other: status(r.other, OTHER), del: time(r.del) ? r.del : 0 };
    if (x.grade || x.other || x.del) out.progress[k] = x;
  }
  for (const [bank, qs] of entries(input.quiz)) {
    if (!BANK.test(bank)) continue;
    const m = {};
    for (const [id, a] of entries(qs)) if (QUESTION.test(id) && a && time(a.at) && (a.i === null || (Number.isInteger(a.i) && a.i >= 0 && a.i < 4))) m[id] = { i: a.i, at: a.at };
    if (Object.keys(m).length) out.quiz[bank] = m;
  }
  for (const [id, n] of entries(input.notes)) {
    if (!NOTE.test(id) || !n || !time(n.at)) continue;
    if (n.del) out.notes[id] = { at: n.at, del: true };
    else if (BANK.test(n.bank)) out.notes[id] = { at: n.at, bank: n.bank, title: text(n.title, 200), name: noteFile(n.name), text: text(n.text, 200000) };
  }
  return out;
}

/** 裝置的時鐘可能不準：自己剛做的動作一定要比已經看過的紀錄新 */
const stamp = (now, ...seen) => Math.max(now, ...seen.map(t => (t || 0) + 1));

/** 記下一節的結果。會直接改 doc */
export function markSection(doc, bank, n, status, now = Date.now()) {
  const k = sectionKey(bank, n), r = doc.progress[k] || { grade: null, other: null, del: 0 };
  const at = stamp(now, r.grade?.[1], r.other?.[1], r.del);
  doc.progress[k] = GRADE.has(status) ? { ...r, grade: [status, at] } : { ...r, other: [status, at] };
}

/** 目前的狀態：passed、review、skipped、open，或 null（沒上過）。通過之後不會因為後來跳過或沒上完就退回 */
export function sectionStatus(doc, bank, n) {
  const r = doc.progress[sectionKey(bank, n)];
  if (!r) return null;
  const live = x => (x && x[1] > r.del ? x : null), g = live(r.grade), o = live(r.other);
  return g?.[0] === 'passed' ? 'passed' : pair(g, o)?.[0] || null;
}

/** 每一回的摘要：Map(題庫 id → { at, sections: Map(節 → 狀態) })，最近上的排最前面 */
export function summary(doc) {
  const out = new Map();
  for (const k of Object.keys(doc.progress)) {
    const [, bank, n] = k.match(SECTION), r = doc.progress[k], s = sectionStatus(doc, bank, n);
    if (!s) continue;
    const x = out.get(bank) || { at: 0, sections: new Map() };
    x.sections.set(+n, s); x.at = Math.max(x.at, r.grade?.[1] || 0, r.other?.[1] || 0);
    out.set(bank, x);
  }
  return new Map([...out].sort((a, b) => b[1].at - a[1].at));
}

/** 選擇題的摘要：Map(題庫 id → { at, picks: { 題目 id: 選項 } })。清掉的不算，全部清掉的回不列 */
export function quizSummary(doc) {
  const out = new Map();
  for (const [bank, qs] of Object.entries(doc.quiz)) {
    const on = Object.entries(qs).filter(([, a]) => a.i != null);
    if (on.length) out.set(bank, { at: Math.max(...on.map(([, a]) => a.at)), picks: Object.fromEntries(on.map(([id, a]) => [id, a.i])) });
  }
  return out;
}
/** 第 n 節的確認題結果，規則和 quiz.js 的 statusOf 相同。key 是兩題的正確選項，例如 '20' */
export function quizStatus(picks, n, key) {
  const right = k => { const i = picks[`s${n}-c${k}`]; return i == null ? null : i === Number(key[k - 1]); };
  if (right(1) === null) return 'open';
  if (right(1) || right(2)) return 'passed';
  return right(2) === null ? 'open' : 'review';
}

export function putNote(doc, id, note, now = Date.now()) { doc.notes[id] = { at: stamp(now, doc.notes[id]?.at), ...note }; }
export function removeNote(doc, id, now = Date.now()) { doc.notes[id] = { at: stamp(now, doc.notes[id]?.at), del: true }; }
export const listNotes = doc => Object.entries(doc.notes).filter(([, n]) => !n.del).map(([id, n]) => ({ id, ...n })).sort((a, b) => b.at - a.at);

/** 重設學習進度：語音課和選擇題都清掉，筆記留著 */
export function resetProgress(doc, now = Date.now()) {
  for (const r of Object.values(doc.progress)) r.del = stamp(now, r.grade?.[1], r.other?.[1], r.del);
  for (const qs of Object.values(doc.quiz)) for (const id of Object.keys(qs)) qs[id] = { i: null, at: stamp(now, qs[id].at) };
}
