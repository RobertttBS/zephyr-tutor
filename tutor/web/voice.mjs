// 語音家教面板。本機服務在跑時由 quiz.js 載入；網頁版由 site-boot.mjs 載入。
import { LiveClient } from './live-client.mjs';
import { Mic, Speaker } from './audio.mjs';
import { fit, limits, byKey, room } from './panel-width.mjs';

const { status, bank, sections, fmt, record } = window.TUTOR_LOCAL;
const cloud = window.TUTOR_LOCAL.cloud || null; // 網頁版才有
const isClaude = !cloud && new URLSearchParams(location.search).get('tutor') === 'claude';
const api = window.TUTOR_LOCAL.api || (async (name, body) => {
  const r = await fetch(`/api/tutor/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `本機服務回應 ${r.status}`);
  return j;
});
const silent = { allow() {}, start() {}, stop() {}, release() {}, headphones: async () => false };

document.body.insertAdjacentHTML('beforeend', `
<button type="button" class="tv-open">語音家教</button>
<button type="button" class="tq-btn tv-back" hidden></button>
<section class="tv" id="tv-panel" hidden aria-label="語音家教">
  <div class="tv-rz" role="separator" tabindex="0" aria-orientation="vertical" aria-label="調整家教面板寬度" aria-controls="tv-panel" title="左右拖曳調整寬度，按兩下還原"></div>
  <div class="tv-hd"><b>語音家教</b><span class="tv-st" role="status"></span><span class="tv-mic" hidden aria-hidden="true"><i></i></span><button type="button" class="tv-x" aria-label="收起面板">×</button></div>
  <div class="tv-body" tabindex="0" role="group" aria-label="對話內容"></div>
  <div class="tv-new" hidden><button type="button" class="tq-btn">↓ 回到最新</button></div>
  <form class="tv-ft tv-say" hidden><input type="text" aria-label="用打字的回答" placeholder="也可以打字" autocomplete="off"><button class="tq-btn">送出</button></form>
  <div class="tv-menu" id="tv-menu" role="group" aria-label="更多" hidden>
    <button type="button" class="tq-btn" data-do="skip" hidden>跳過本節</button>
    <button type="button" class="tq-btn" data-do="stop" hidden>結束並存筆記</button>
    <label class="tv-barge" data-do="barge" hidden><input type="checkbox">允許直接插話</label></div>
  <div class="tv-ft"><select aria-label="從哪一節開始">${sections.map(s => `<option value="${s.n}">從第 ${s.n} 節開始：${fmt(s.title)}</option>`).join('')}</select>
    <button type="button" class="tq-btn main" data-do="start">開始</button>
    <button type="button" class="tq-btn" data-do="type" aria-expanded="false" hidden>打字</button>
    <button type="button" class="tq-btn" data-do="next" hidden>進入下一節</button>
    <button type="button" class="tq-btn" data-do="hush" hidden>我要插話</button>
    <button type="button" class="tq-btn" data-do="resume" hidden>繼續</button>
    <button type="button" class="tq-btn" data-do="pause" hidden>暫停</button>
    <button type="button" class="tq-btn" data-do="key" hidden>API key</button>
    <button type="button" class="tq-btn" data-do="more" aria-label="更多" aria-expanded="false" aria-controls="tv-menu" hidden>⋯</button></div>
</section>`);
const $ = s => document.querySelector(s);
const panel = $('.tv'), opener = $('.tv-open'), body = $('.tv-body'), back = $('.tv-back'), pick = $('.tv select'), say = $('.tv-say'), menu = $('.tv-menu');
const btn = Object.fromEntries([...panel.querySelectorAll('[data-do]')].map(b => [b.dataset.do, b]));

let card = null; // 正在等作答的題目
// 對話區的自動捲動都走這裡。讀者往上捲離底部超過 24px 就不再跟，捲回底部、按「回到最新」或自己送出東西才恢復
const NEAR = 24, latest = $('.tv-new');
let followBottom = true, placed = null; // placed：程式上次捲到的位置。停在那裡不算讀者捲走
let bodyWidth = 0, bodyHeight = 0, lastTop = 0, upAt = 0; // upAt：讀者最近一次往上捲的時間
const nearEnd = () => body.scrollHeight - body.scrollTop - body.clientHeight <= NEAR;
const setFollow = on => { followBottom = on; if (on) latest.hidden = true; };
const scrollBody = top => { if (body.clientHeight) { body.scrollTop = top; placed = lastTop = body.scrollTop; } }; // 面板收起時捲不動，打開時由 ResizeObserver 補
const held = () => placed != null && Math.abs(body.scrollTop - placed) < 1;
/** 有新內容：跟隨中就捲過去，不然只給按鈕 */
const added = go => {
  if (followBottom && Date.now() - upAt < 250) { if (nearEnd()) return; setFollow(false); } // 正在慢慢往上捲，還沒超過 24px，也不要拉回去
  if (followBottom) go(); else latest.hidden = false;
};
/** 讀者自己的動作（開課、作答、送出、換節）：恢復跟隨，接下來的內容會捲到底 */
const follow = () => { setFollow(true); upAt = 0; placed = lastTop = body.scrollTop; };
/** 讀者越過題目下面的字幕到最底，表示要看最新的。題目下面還沒有東西時，仍然停在題目上 */
const passCard = () => { if (card?.el.nextElementSibling) card.talked = true; };
const toCard = el => scrollBody(body.scrollTop + el.getBoundingClientRect().top - body.getBoundingClientRect().top - 8); // 從題目開頭看起
const toLast = () => added(() => scrollBody(body.scrollHeight));
// 家教唸題目時停在題目上，不讓字幕把它推走。使用者開口，或自己捲過題目到最底之後，才跟著對話捲
const toEnd = () => added(() => { if (!card || card.talked) scrollBody(body.scrollHeight); });
const line = (cls, html) => { const p = document.createElement('p'); p.className = cls; p.innerHTML = html; body.append(p); toEnd(); return p; };
const note = (text, cls = 'sys') => { const p = line(cls, ''); p.textContent = text; toLast(); };
body.addEventListener('scroll', () => {
  if (body.clientWidth !== bodyWidth || body.clientHeight !== bodyHeight || held()) return; // 重新折行、面板收起或程式自己捲的，不是讀者捲的
  const gap = body.scrollHeight - body.scrollTop - body.clientHeight;
  upAt = body.scrollTop < lastTop && gap >= 1 ? Date.now() : 0; // 內容變短時瀏覽器也會往上移，但會貼著底
  placed = null; lastTop = body.scrollTop; setFollow(nearEnd());
  if (followBottom && !upAt) passCard();
}, { passive: true });
latest.firstElementChild.addEventListener('click', () => { follow(); passCard(); scrollBody(body.scrollHeight); body.focus({ preventScroll: true }); }); // 按鈕會消失，焦點留在對話區
// 底部的按鈕變成兩行時，對話區會變矮，跟隨中要繼續停在最底。手機轉向時文字會重新折行，正在等作答的題目要回到原位
new ResizeObserver(() => {
  const turned = body.clientWidth !== bodyWidth; bodyWidth = body.clientWidth; bodyHeight = body.clientHeight;
  if (!bodyHeight) return;
  if (card && !card.talked && (turned || followBottom)) toCard(card.el);
  else if (followBottom && !body.querySelector('.tk')) toEnd(); // 貼 key 的表單要從輸入框看起
  if (nearEnd()) setFollow(true); // 對話區變高後已經看得到最底
}).observe(body);
let talk = null; // 字幕是一小段一小段來的，同一個人說的接在同一行
const caption = (who, text) => {
  if (who === 'me' && card) card.talked = true;
  if (!talk || talk.who !== who) talk = { who, p: line(who === 'me' ? 'me' : 'ai', '') };
  talk.p.textContent = (talk.p.textContent + text).replace(/<\/?[a-z_]+>/gi, ''); // 模型偶爾漏出內部標記。<zephyr/kernel.h>、a<b 要留著
  toEnd();
};

// 版面重排時，讓讀者正在看的那一段留在原位：重排前呼叫 keepPlace()，重排後呼叫它回傳的函式
function keepPlace() {
  const at = [...document.querySelectorAll('article h2, article p, article pre, article figure')].find(e => !e.closest('.tq') && e.getBoundingClientRect().top >= 56);
  const y = at && at.getBoundingClientRect().top;
  return () => { if (at) window.scrollBy({ top: at.getBoundingClientRect().top - y, behavior: 'instant' }); };
}
function reflow(cls, on) {
  if (document.body.classList.contains(cls) === on) return;
  const back = keepPlace();
  document.body.classList.toggle(cls, on);
  back();
}

// 拖曳面板左緣調整寬度。只有桌面的右側面板有；手機的版面由 quiz.css 決定，不看這個值
const WIDTH = 'zt-panel-w', grip = $('.tv-rz');
let wanted = null; // 使用者選的寬度。視窗變窄時先縮小，變寬後恢復
try { wanted = localStorage.getItem(WIDTH); } catch { /* 不准存 */ }
function applyWidth() {
  const now = fit(wanted, innerWidth), { min, max } = limits(innerWidth);
  document.body.style.setProperty('--tv-user', `${now}px`);
  for (const [k, v] of Object.entries({ valuemin: min, valuemax: max, valuenow: now, valuetext: `${now} 像素` })) grip.setAttribute(`aria-${k}`, v);
  if (panel.hidden) return; // 收起時量不到，打開時會再算一次
  const left = room(innerWidth, panel.offsetWidth);
  document.body.classList.toggle('tv-notoc', !left.toc); document.body.classList.toggle('tv-tight', !left.figure);
}
function setWidth(want, back = keepPlace()) {
  if (want != null && fit(want, innerWidth) === panel.offsetWidth) return; // 已經到底，不要蓋掉在大視窗選的寬度
  wanted = want == null ? null : fit(want, innerWidth);
  applyWidth(); back(); scheduleBack();
}
const saveWidth = () => { try { if (wanted == null) localStorage.removeItem(WIDTH); else localStorage.setItem(WIDTH, wanted); } catch { /* 不准存 */ } };
let drag = null;
grip.addEventListener('pointerdown', ev => {
  if (ev.button || !ev.isPrimary) return;
  ev.preventDefault(); // 不要選到文字
  grip.focus({ preventScroll: true }); grip.setPointerCapture(ev.pointerId);
  drag = { id: ev.pointerId, x: ev.clientX, w: panel.offsetWidth, back: keepPlace() };
  document.body.classList.add('tv-drag');
});
// 掛在 window，也不看 lostpointercapture：瀏覽器可能在還按著時就收回 capture，這時要繼續拖得動、放得開
const endDrag = ev => { if (drag?.id !== ev.pointerId) return; drag = null; document.body.classList.remove('tv-drag'); saveWidth(); };
addEventListener('pointermove', ev => { if (drag?.id !== ev.pointerId) return; if (ev.buttons) setWidth(drag.w + drag.x - ev.clientX, drag.back); else endDrag(ev); }); // 在視窗外放開，回來時按鍵已經不在按
addEventListener('pointerup', endDrag); addEventListener('pointercancel', endDrag);
grip.addEventListener('dblclick', () => { setWidth(null); saveWidth(); });
grip.addEventListener('keydown', ev => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const to = byKey(ev.key, panel.offsetWidth, innerWidth);
  if (to == null) return;
  ev.preventDefault(); setWidth(to); saveWidth();
});
addEventListener('resize', applyWidth, { passive: true });

// 講解同步標示：找出目前這一段或那幾行，必要時捲到可見範圍內
const norm = s => String(s).replace(/`/g, '').replace(/\s+/g, ' ').trim();
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const viewBounds = () => ({ top: 64, bottom: !panel.hidden && panel.getBoundingClientRect().top > 0 ? panel.getBoundingClientRect().top : innerHeight }); // 面板在側邊時，正文用整個高度
/** 只標圖的一部分，或標的是會換步的圖時，要露出的範圍：整張圖；放不下時，動畫至少要看得到步數和畫面。其他情況是 null */
function frameOf(el) {
  const fig = el.closest('figure.fig'), stage = fig?.querySelector('.af-stage');
  if (!fig || (el === fig && !stage)) return null;
  const { top, bottom } = viewBounds(), room = bottom - top - 40; // 外框和編號要的空間
  const span = (a, b) => { const y = a.getBoundingClientRect().top, h = b.getBoundingClientRect().bottom - y; return { h, room, from: y - top - 20 }; }; // from：離可見範圍上緣多遠
  const whole = span(fig, fig);
  return whole.h <= room ? whole : stage ? span(fig.querySelector('.tv-step, .tv-hold') || stage, stage) : span(el, el);
}
/** 窄螢幕的圖可以左右捲：外層可捲的框，沒有就是 undefined */
function sideBox(el) {
  const fig = el.closest('figure.fig');
  for (let p = fig && el !== fig ? el.parentElement : null; p && p !== fig; p = p.parentElement) if (p.scrollWidth > p.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(p).overflowX)) return p;
}
/** 標的東西捲到左右外面時，要捲多少才會在中間；看得到就是 0 */
const sideOut = el => { const b = sideBox(el); if (!b) return 0; const r = el.getBoundingClientRect(), o = b.getBoundingClientRect(); return r.width <= o.width && (r.left < o.left || r.right > o.right) ? r.left + r.width / 2 - (o.left + o.width / 2) : 0; };
const inView = el => { if (Math.abs(sideOut(el)) > 1) return false; const f = frameOf(el); if (f) return f.from >= -20 && (f.h <= f.room ? f.from + f.h <= f.room + 20 : f.from <= f.room / 4); const r = el.getBoundingClientRect(), { top, bottom } = viewBounds(); return Math.min(r.bottom, bottom) - Math.max(r.top, top) >= Math.min(r.height, 120); };
const scrollToEl = el => { moving(); const side = sideOut(el); if (side) sideBox(el).scrollLeft += side; const f = frameOf(el), { top, bottom } = viewBounds(); window.scrollBy({ top: f ? f.from - Math.max(0, f.room - f.h) / 4 : el.getBoundingClientRect().top - (top + Math.max(0, bottom - top) / 4), behavior: reduced() ? 'instant' : 'smooth' }); };
let nowEl = null, focus = null, userScrollAt = 0, backRaf = 0;
/** 標示的地方。動畫每一格都重畫，原本標的元素會不在頁面上，所以每次用的時候再查 */
const focusNow = () => { const e = focus?.(); return e?.isConnected ? e : nowEl; };
/** 上課的位置：有標示就是標示的地方，沒有就是正在上的那一節 */
const homeEl = () => focusNow() || (where && document.getElementById('s' + where));
/** 那一節佔住畫面中間，或整節都看得到，就算在畫面上 */
const secInView = el => { const { top, bottom } = viewBounds(), r = el.getBoundingClientRect(), mid = (top + bottom) / 2; return (r.top <= mid && r.bottom >= mid) || (r.top >= top && r.bottom <= bottom); };
function updateBack() {
  backRaf = 0;
  const el = homeEl();
  back.hidden = !el || Date.now() < movingUntil || (nowEl ? inView(el) : secInView(el));
  if (!back.hidden) back.textContent = `回到目前上課位置（第 ${where} 節）`;
}
let movingUntil = 0; // 頁面自己平滑捲動的途中，按鈕不要閃一下
const moving = () => { movingUntil = Date.now() + 800; setTimeout(scheduleBack, 850); };
const browsing = () => Date.now() - userScrollAt < 6000; // 讀者剛自己捲動過，不搶畫面
/** 換到新的一節。讀者正在看別的地方時只給按鈕 */
function showSection(n, { instant, first }) {
  if (first || !browsing()) { moving(); document.getElementById('s' + n)?.scrollIntoView({ behavior: instant || reduced() ? 'instant' : 'smooth' }); }
  scheduleBack();
}
function scheduleBack() { if (!backRaf) backRaf = requestAnimationFrame(updateBack); }
const CIRCLED = ['①', '②', '③'];
const POINT_TYPE_LABEL = { p: '段落', code: '程式碼', fig: '圖表', aside: '補充', conclude: '結果' };
const pointLabel = (t, i) => {
  const mark = CIRCLED[i] || `#${i + 1}`;
  if (t.type === 'code' && t.lines) {
    const span = t.lines[0] === t.lines[1] ? `第 ${t.lines[0]} 行` : `第 ${t.lines[0]}–${t.lines[1]} 行`;
    return `${mark} ${span}`;
  }
  if (t.step) return `${mark} 動畫第 ${t.step} 步`;
  if (t.parts) return `${mark} ${t.parts[0].label.slice(0, 16)}`;
  return `${mark} ${POINT_TYPE_LABEL[t.type] || '區塊'}`;
};
// 動畫：家教換步用 afApi，不會發出 af-user。讀者自己操作過，就不搶畫面，改給一個按鈕
const HOLD_MS = 10000;
let stepRun = 0, partWatch = null, badges = []; // stepRun：換號就停掉正在自動往後走的動畫；badges：重放編號的函式
const readerAt = new WeakMap(); // 動畫 → 讀者最後一次操作的時間
const lessonId = () => (isClaude ? claudeLessonId : client?.id);
const report = (host, step, more) => { const fig = host.closest('figure.fig'); if (lessonId() && fig?.closest('section')?.id === 's' + where) api('viewing', { id: lessonId(), fig: fig.id.slice(4), step, ...more }).catch(() => {}); };
document.addEventListener('af-user', ev => {
  const host = ev.target, { step, playing } = ev.detail, hold = host.parentElement.querySelector('.tv-hold');
  readerAt.set(host, Date.now()); stepRun++;
  if (hold && +hold.dataset.step === step) hold.replaceWith(stepLabel(step)); // 讀者自己走到了
  report(host, step, { playing: playing && step < host.afApi.steps }); // 播到最後一步就停了，不會再有事件，所以這時不算播放中
});
const stepLabel = steps => { const p = document.createElement('p'); p.className = 'tv-step'; p.textContent = `家教正在講第 ${steps} 步`; return p; };
/** 停在第 step 步；有 until 時依說話的速度往後走 */
function showStep(host, t) {
  const af = host?.afApi, run = ++stepRun;
  if (!af) return;
  const walk = n => {
    af.go(n);
    if (n < (t.until || n)) setTimeout(() => { if (run === stepRun) walk(n + 1); }, Math.max(3000, 220 * af.say(n).length));
  };
  const followed = () => report(host, t.until || t.step, { follow: true });
  const label = stepLabel(t.until > t.step ? `${t.step}–${t.until}` : t.step), same = af.at() === t.step && !af.playing();
  if (same || (!af.playing() && Date.now() - (readerAt.get(host) || 0) >= HOLD_MS)) { host.before(label); if (t.held) followed(); return walk(t.step); } // held：標示等聲音播完才到，這時已經可以換步
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'tq-btn tv-hold'; b.dataset.step = t.step; b.textContent = `跳到家教講的第 ${t.step} 步`;
  b.addEventListener('click', () => { b.replaceWith(label); readerAt.delete(host); stepRun = run; walk(t.step); followed(); if (nowEl && !inView(focusNow())) scrollToEl(focusNow()); });
  host.before(b);
}
/** 把編號放在標示的旁邊，避開圖上的字和其他編號 */
function placeBadge(badge, fig, part) {
  const box = part.matches('.af-shape-vline') ? part.querySelector('text') || part : part; // 直線很長，以它的字為準
  const r = box.getBoundingClientRect(), o = fig.getBoundingClientRect(), S = 22, b = sideBox(part)?.getBoundingClientRect();
  if (b && (r.right <= b.left || r.left >= b.right)) { badge.hidden = true; return; } // 捲到外面了
  const taken = [...fig.querySelectorAll('.tv-num')].filter(e => e !== badge && !e.hidden && e.style.left).map(e => e.getBoundingClientRect());
  const walk = document.createTreeWalker(fig, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let n; (n = walk.nextNode());) if (n.data.trim() && !n.parentElement.closest('.tv-num, defs')) { range.selectNodeContents(n); taken.push(...range.getClientRects()); }
  const mid = r.top + r.height / 2 - S / 2, L = r.left - S / 2, T = r.top - S / 2, B = r.bottom - S / 2;
  const along = y => Array.from({ length: Math.max(0, Math.floor((r.width - S) / 6)) }, (_, i) => [r.left + 2 + i * 6, y]);
  // 只有字的放在字旁邊。表格的列放在自己那一列裡；有外框的貼在自己的框線上，不放右上角，那裡也是右邊那一格的左上角
  const framed = box.tagName !== 'text' && (!(box instanceof SVGElement) || box.querySelector('rect, circle, path, polygon'));
  const spots = (box.tagName === 'TR' ? [[L, mid], ...along(mid)] : framed ? [[L, T], ...along(T), [L, B], ...along(B), [L, mid], [r.left - S - 2, mid]] : [[r.left - S - 4, mid], [r.right + 4, mid], [r.left + r.width / 2 - S / 2, r.top - S - 2], [r.left + r.width / 2 - S / 2, r.bottom + 2]])
    .map(([x, y]) => [Math.min(Math.max(x, o.left - 10, 2), innerWidth - S - 2), y]);
  const hit = ([x, y]) => taken.reduce((a, t) => a + Math.max(0, Math.min(x + S, t.right) - Math.max(x, t.left)) * Math.max(0, Math.min(y + S, t.bottom) - Math.max(y, t.top)), 0);
  const [x, y] = spots.reduce((a, c) => (hit(c) < hit(a) - 1 ? c : a));
  badge.style.left = `${x - o.left}px`; badge.style.top = `${y - o.top}px`;
}
const placeBadges = () => badges.forEach(f => f());
const figSize = new ResizeObserver(placeBadges); // 開關面板、拖寬度、轉向之後，圖的大小會變
document.addEventListener('scroll', ev => { if (ev.target.closest?.('figure.fig')) placeBadges(); }, { passive: true, capture: true }); // 圖在窄螢幕可以左右捲
/** 標出圖上的某個部分，回傳查第一個標示的函式。num 是同時標好幾處時的編號 */
function showParts(el, parts, num) {
  let badge = null, first = null;
  if (num) { badge = document.createElement('span'); badge.className = 'tv-num'; badge.textContent = num; el.classList.add('tv-nums'); el.append(badge); }
  const mark = () => {
    const hit = [...el.querySelectorAll('.body [data-ref], .body tbody tr, .body svg text')].filter(e => parts.some(p => (p.ref ? e.dataset.ref?.split(/\s+/).includes(p.ref) : p.row != null ? e.tagName === 'TR' && e.sectionRowIndex === p.row : e.tagName === 'text' && norm(e.textContent) === p.text)));
    hit.forEach(e => e.classList.add('tv-part')); first = hit[0];
    if (!badge) return;
    badge.hidden = !first; // 這一步圖上沒有它
    if (first) placeBadge(badge, el, first);
  };
  mark();
  // 圖有好幾個狀態（切之前、切完）時，先切到看得到它的那一個
  const tabs = [...el.querySelectorAll('.tabs button')], on = tabs.find(b => b.classList.contains('on'));
  if (!first && on && !tabs.some(b => { b.click(); mark(); return first; })) { on.click(); mark(); }
  if (badge) { badges.push(mark); figSize.observe(el); }
  const redrawn = el.querySelector('.af-scene') || (on && el.querySelector('.body')); // 換步、換狀態會重畫，要再標一次
  if (redrawn) { partWatch ||= Object.assign(new MutationObserver(() => partWatch?.marks.forEach(f => f())), { marks: [] }); partWatch.marks.push(mark); partWatch.observe(redrawn, { childList: true }); }
  return () => first || el;
}
function clearPoint() {
  stepRun++; partWatch?.disconnect(); partWatch = null; figSize.disconnect(); badges = [];
  document.querySelectorAll('.tv-num, .tv-step, .tv-hold').forEach(e => e.remove());
  document.querySelectorAll('.tv-nums, .tv-part').forEach(e => e.classList.remove('tv-nums', 'tv-part'));
  document.querySelectorAll('.tv-now').forEach(e => e.classList.remove('tv-now'));
  document.querySelectorAll('.tv-line').forEach(e => e.classList.remove('tv-line'));
  document.querySelectorAll('[data-tv-mark]').forEach(e => delete e.dataset.tvMark);
  const jumps = body.querySelectorAll('.tv-jumps'), keep = card && !card.talked && followBottom && held();
  jumps.forEach(e => e.remove());
  if (jumps.length && keep) toCard(card.el); // 上面少了一排按鈕，題目要留在原位
  if (jumps.length && nearEnd()) setFollow(true);
  nowEl = focus = null; scheduleBack();
}
function findTarget(sec, t) {
  if (!t) return null;
  if (t.type === 'code') return sec.querySelectorAll(':scope > .code')[t.nth] || null;
  if (t.type === 'fig') return sec.querySelectorAll(':scope > figure, :scope > .fig')[t.nth] || null;
  if (t.type === 'aside') return sec.querySelectorAll(':scope > .aside')[t.nth] || null;
  if (t.type === 'conclude') return sec.querySelectorAll(':scope > .conclude')[t.nth] || null;
  if (t.type === 'p') return [...sec.querySelectorAll(':scope > p:not(.lead)')].find(p => norm(p.textContent).startsWith(t.text)) || null;
  return null;
}
function pointAt(targetOrList) {
  clearPoint();
  const list = Array.isArray(targetOrList) ? targetOrList : (targetOrList ? [targetOrList] : []);
  if (!list.length) return;
  const sec = where && document.getElementById('s' + where);
  if (!sec) return;
  const multi = list.length >= 2;
  const resolved = [];
  for (let i = 0; i < list.length; i++) {
    const target = list[i];
    const el = findTarget(sec, target);
    if (!el) continue;
    el.classList.add('tv-now');
    if (el.tagName === 'DETAILS' && !el.open) el.open = true;
    let at = () => el;
    let markEl = target.type === 'code' ? (el.querySelector('.hd') || el) : el;
    if (target.lines && target.type === 'code') {
      const [lo, hi] = target.lines;
      const hit = [...el.querySelectorAll('.ln')].filter(ln => {
        const n = parseInt(ln.querySelector('span.no')?.textContent, 10);
        return n >= lo && n <= hi;
      });
      hit.forEach(ln => ln.classList.add('tv-line'));
      if (hit.length) { at = () => hit[0]; markEl = hit[0]; }
    }
    const numbered = multi && target.parts; // 編號直接放在那個部分旁邊
    if (target.step) showStep(el.querySelector('.af-fig'), target); // 先換步，才標得到那一步的東西
    if (target.parts) at = showParts(el, target.parts, numbered && String(i + 1));
    if (multi && !numbered) {
      const mark = String(i + 1); // 圓底由 CSS 畫，① 縮在圓底裡會看不清楚
      markEl.dataset.tvMark = markEl.dataset.tvMark ? `${markEl.dataset.tvMark} ${mark}` : mark;
    }
    resolved.push({ target, el, at, i });
  }
  if (!resolved.length) return;
  if (multi) {
    const bar = document.createElement('div');
    bar.className = 'tv-jumps';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', '標示位置');
    for (const item of resolved) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tq-btn tv-jump';
      b.textContent = pointLabel(item.target, item.i);
      b.addEventListener('click', () => {
        nowEl = item.el; focus = item.at;
        scrollToEl(focusNow());
        back.hidden = true;
      });
      bar.append(b);
    }
    body.append(bar); toLast();
  }
  nowEl = resolved[0].el; focus = resolved[0].at;
  if (!browsing() && !inView(focusNow())) scrollToEl(focusNow());
  scheduleBack();
}
const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Home', 'End']);
const markScroll = ev => {
  if (ev.target?.closest?.('.tv')) return; // 捲面板不算捲走正文
  if (Date.now() - userScrollAt > 1000) client?.log('讀者捲動頁面'); userScrollAt = Date.now();
};
addEventListener('wheel', markScroll, { passive: true });
addEventListener('touchmove', markScroll, { passive: true });
addEventListener('keydown', ev => { if (ev.target?.tagName !== 'INPUT' && SCROLL_KEYS.has(ev.key) && !(ev.key === ' ' && ev.target?.closest?.('button, summary'))) markScroll(ev); });
addEventListener('click', ev => { if (ev.target?.closest?.('a[href^="#"]')) markScroll(ev); }); // 從目錄跳到別節
addEventListener('scroll', scheduleBack, { passive: true });
addEventListener('resize', scheduleBack, { passive: true });
back.addEventListener('click', () => { const el = homeEl(); userScrollAt = 0; if (el) scrollToEl(el); back.hidden = true; }); // 按了就恢復跟著家教

let where = null, claudeLessonId = null;
let finishClaudeLesson = null;
let autoPointed = false; // 這一題作答後，服務已經標好接下來要講的地方
const receivedText = () => (autoPointed ? '已收到，看標示的地方聽講解' : '已收到，等家教接話');
// 確認題會和講解一起出現，先請使用者聽完
const askText = () => (card?.q.kind === 'confirm' ? '先聽講解，再作答' : '等你作答');
function dismissCard() {
  if (!card) return;
  const { el } = card;
  el.dataset.done = '1';
  delete el.dataset.qid; // 之後跳回這一節時，同一題可以再出一次
  el.querySelectorAll('.tq-opt').forEach(b => { b.disabled = true; });
  const out = el.querySelector('.tq-out');
  if (out && !out.textContent.trim()) {
    const p = document.createElement('p');
    p.className = 'tq-note';
    p.textContent = '這題沒有作答，已經收掉。';
    out.replaceChildren(p);
  }
  card = null;
}
function showQuestion(q) {
  if ((card && card.q.question_id === q.question_id) || body.querySelector(`[data-qid="${q.question_id}"]`)) return;
  if (card) dismissCard();
  talk = null; autoPointed = false;
  const el = document.createElement('div'); el.className = 'tq'; el.dataset.qid = q.question_id; el.setAttribute('role', 'group');
  el.innerHTML = `<div class="tq-h"><b>${q.kind === 'probe' ? '先想一想' : '確認一下'}</b><span class="tq-now">目前作答</span><span>${isClaude ? '點選後家教會接著講' : '點選，或直接說出答案'}</span></div><p class="tq-q">${fmt(q.question)}</p>
    <div class="tq-opts">${q.options.map(o => `<button type="button" class="tq-opt" data-k="${o.key}"><span class="k">${o.key}</span><span>${fmt(o.text)}</span></button>`).join('')}</div><div class="tq-out"></div>`;
  el.querySelectorAll('.tq-opt').forEach(b => b.addEventListener('click', async () => {
    follow();
    el.querySelectorAll('.tq-opt').forEach(x => { x.disabled = true; });
    try {
      if (isClaude) {
        const res = await api('answer', { id: claudeLessonId, question_id: q.question_id, choice: b.dataset.k });
        showGrade(res.result);
        $('.tv-st').textContent = receivedText();
      } else {
        await client.pick(q.question_id, b.dataset.k);
      }
    }
    catch (e) { note(e.message, 'err'); if (!el.dataset.done) el.querySelectorAll('.tq-opt').forEach(x => { x.disabled = false; }); }
  }));
  body.append(el); added(() => toCard(el));
  card = { q, el };
}
/** replay：Claude Code 版重新連線後重播的舊紀錄 */
function showGrade(r, replay = false) {
  if (!replay && !r.already_answered) record(r.question_id, r.choice); // 頁面上的同一題也要記下來，不管面板裡有沒有這張題目卡
  if (!card || card.q.question_id !== r.question_id) return;
  const { el } = card; el.dataset.done = '1';
  el.querySelectorAll('.tq-opt').forEach(b => {
    b.disabled = true;
    if (b.dataset.k === r.choice) b.classList.add(r.kind === 'probe' ? 'pick' : r.correct ? 'ok' : 'no');
    if (r.answer && b.dataset.k === r.answer.key) b.classList.add('ok');
  });
  const out = el.querySelector('.tq-out');
  if (r.kind === 'probe' && isClaude) {
    const msg = r.source === 'voice'
      ? (r.choice ? `已記錄你說的答案：${r.choice}` : '已記錄為：不確定')
      : '已收到你的選擇';
    out.innerHTML = `<p class="tq-note"></p>${r.reply ? `<div class="tq-fb"><p>${fmt(r.reply)}</p></div>` : ''}`;
    out.querySelector('.tq-note').textContent = msg;
  } else if (r.kind === 'confirm') {
    const prefix = isClaude && r.source === 'voice'
      ? (r.choice ? `已記錄你說的答案：${r.choice}` : '已記錄為：不確定')
      : '';
    out.innerHTML = `${prefix ? '<p class="tq-note"></p>' : ''}<div class="tq-fb ${r.correct ? 'ok' : 'no'}"><p><b>${r.correct ? '答對了。' : '還差一點。'}</b>${fmt(r.why)}</p></div>`;
    if (prefix) out.querySelector('.tq-note').textContent = prefix;
  }
  talk = null; card = null; toLast();
}

const TEXT = { idle: '準備好就按開始', connecting: '連線中', live: '換你說，我在聽', paused: '已暫停', ended: '已結束', error: '出了問題' };
/** 每個狀態最多一顆實心按鈕。次要的動作收在「⋯」裡，裡面沒有東西時連「⋯」也不出現 */
function syncMain() {
  const last = btn.stop.parentElement !== menu, form = !!body.querySelector('.tk'); // 貼 key 的表單有自己的主要按鈕
  const main = [!form && btn.start, btn.resume, btn.next, last && btn.stop, btn.hush].find(b => b && !b.hidden);
  for (const b of Object.values(btn)) b.classList.toggle('main', b === main);
  btn.more.hidden = ![...menu.children].some(e => !e.hidden);
  if (btn.more.hidden) openMenu(false);
}
function openMenu(on) { menu.hidden = !on; btn.more.setAttribute('aria-expanded', on); }
function openTyping(on) { panel.classList.toggle('typing', on); btn.type.setAttribute('aria-expanded', on); }
/** 換節的按鈕只出現一個：上完了是「進入下一節」，還沒上完是「⋯」裡的「跳過本節」。最後一節上完時，把「結束並存筆記」拿到外面 */
function syncMove(state = client?.state) {
  const on = ['live', 'paused'].includes(state), l = client?.lesson;
  btn.next.hidden = !client?.offered || !on;
  btn.skip.hidden = !(on || state === 'connecting') || !btn.next.hidden || !client?.canMove({ skip: true });
  btn.skip.disabled = !on;
  const over = !!l && l.section.n === l.records.at(-1).n && l.records.at(-1).status !== 'open', home = over ? btn.next.parentElement : menu;
  if (btn.stop.parentElement !== home) home.insertBefore(btn.stop, over ? btn.hush : btn.barge);
  syncMain();
}
function render({ state, detail }) {
  $('.tv-st').textContent = detail && state !== 'error' ? `${TEXT[state]}：${detail}` : TEXT[state];
  const active = ['connecting', 'live', 'paused'].includes(state), retry = state === 'error' && client && client.id;
  pick.hidden = active || !!retry;
  btn.key.hidden = !cloud || active;
  if (cloud) btn.start.disabled = !status.hasKey;
  btn.start.hidden = active || !!retry; btn.pause.hidden = !['connecting', 'live'].includes(state);
  btn.resume.hidden = state !== 'paused' && !retry; btn.stop.hidden = !active && !retry;
  say.hidden = btn.type.hidden = state !== 'live'; if (say.hidden) openTyping(false);
  $('.tv-mic').hidden = state !== 'live' || !!status.mock;
  btn.barge.hidden = !active || auto; btn.hush.hidden = true; turnState = null;
  syncMove(state);
  reflow('tv-live', active || !!retry);
  // 面板收起時課還在進行，按鈕要看得出麥克風有沒有開
  opener.textContent = { live: '● 上課中，打開面板', connecting: '家教連線中', paused: '家教已暫停，打開面板', error: '家教出了問題，打開面板' }[state] || '語音家教';
  if (state === 'error') { clearPoint(); note(detail, 'err'); }
  if (state === 'paused' || state === 'error') mic.release(); // 暫停時不佔用麥克風
}

/* 網頁版：key 表單、接續上次、下課後下載 */
function showKeyForm() {
  body.querySelector('.tk')?.remove();
  const f = cloud.keyForm({ root: cloud.root, onChange() {
    if (!status.hasKey) { render({ state: 'idle' }); $('.tv-st').textContent = '先貼上 API key'; return; }
    f.remove(); note('API key 已存好。'); render({ state: client?.id && client.state === 'error' ? 'paused' : 'idle' });
    (btn.start.hidden ? btn.resume : btn.start).focus();
  } });
  if (!status.hasKey && window.TutorTour) f.insertAdjacentHTML('beforeend', '<p class="tk-help"><a class="tq-btn" href="#tour=get-key" data-tour="get-key">不知道怎麼弄？一步一步帶我設定</a></p>');
  body.append(f); syncMain(); follow(); toCard(f); f.querySelector('input').focus({ preventScroll: true });
}
async function cloudChoices() {
  const [at, next] = await Promise.all([cloud.resumeAt(), cloud.nextSection()]);
  pick.querySelector('[value=resume]')?.remove();
  if (at) pick.insertAdjacentHTML('afterbegin', `<option value="resume">接續上次，從第 ${at} 節</option>`);
  pick.value = at ? 'resume' : String(next);
}
function cloudEnded(e) {
  note(e.unsaved_note ? '下課了。筆記沒有存進瀏覽器，請先下載。' : `筆記已存在這個瀏覽器${e.wip ? '（還沒走完，下次可以接著上）' : ''}。`, e.unsaved_note ? 'err' : 'sys');
  const row = document.createElement('div'); row.className = 'tk-b';
  for (const f of api.files(client.id)) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tq-btn'; b.textContent = `下載${f.kind}`;
    b.addEventListener('click', () => cloud.download(f.name, f.text)); row.append(b);
  }
  row.insertAdjacentHTML('beforeend', `<a class="tq-btn" href="${cloud.root}settings.html">筆記與同步</a>`);
  body.append(row);
  if (e.transcript) note('逐字稿不會保留，需要的話請在離開這一頁之前下載。');
  toLast();
  mic.release();
  cloudChoices().catch(() => {});
}

const micError = e => ({
  NotAllowedError: '瀏覽器沒有麥克風權限。請在網址列旁允許麥克風，再按一次。',
  NotFoundError: '找不到麥克風。請接上麥克風，再按一次。',
  NotReadableError: '麥克風打不開，可能正被別的程式使用。請關掉它，再按一次。',
}[e.name] || e.message);
let client = null, turnState = null;
// 讓使用者隨時知道現在輪到誰說話
setInterval(() => {
  if (client?.state !== 'live') return;
  const talking = speaker.playing(), s = `${talking}${client.duplex}`;
  if (s === turnState) return;
  turnState = s;
  $('.tv-st').textContent = !talking ? TEXT.live : client.duplex ? '家教正在講，可以直接插話' : '家教正在講';
  btn.hush.hidden = !talking || client.duplex; syncMain(); $('.tv-mic').classList.toggle('off', talking && !client.duplex);
}, 150);
// 耳機自動允許直接插話。認不出耳機時，使用者可以自己打開；這個選擇記在這個瀏覽器
const BARGE = 'zt-barge', barge = btn.barge.querySelector('input');
let auto = false;
try { barge.checked = localStorage.getItem(BARGE) === '1'; } catch { /* 不准存 */ }
const setDuplex = async () => {
  if (!client) return;
  auto = await mic.headphones();
  client.forced = !auto && barge.checked; client.duplex = auto || client.forced;
  btn.barge.hidden = auto || !['connecting', 'live', 'paused'].includes(client.state); syncMain();
  client.log(auto ? '耳機：可直接插話' : client.forced ? '喇叭：使用者允許直接插話' : '喇叭：講話時不收音');
};
const echoNote = () => note('已允許直接插話。用喇叭時，麥克風可能收到家教的聲音，讓它自己停下來。遇到時請改戴耳機，或在「⋯」裡取消勾選。');
barge.addEventListener('change', () => {
  try { if (barge.checked) localStorage.setItem(BARGE, '1'); else localStorage.removeItem(BARGE); } catch { /* 不准存 */ }
  setDuplex().then(() => { if (client?.forced) echoNote(); });
});
const mic = isClaude || status.mock ? silent : new Mic(), speaker = isClaude ? null : new Speaker();
// 音量條：看得出麥克風有沒有收到聲音。8 秒完全無聲就直接說是哪一支麥克風
let quiet = 0, top = 0, frames = 0;
mic.onLevel = v => {
  $('.tv-mic i').style.transform = `scaleX(${Math.min(1, v * 6)})`;
  top = Math.max(top, v); quiet = v > 0.001 ? 0 : quiet + 1;
  if (quiet === 200) note(`沒有收到麥克風的聲音。目前用的是「${mic.label}」，請到 Chrome 網址列旁的麥克風設定換一支，或檢查是否靜音。`, 'err');
  if (++frames % 125 === 0) { client?.log(`麥克風 ${mic.label} 5 秒內最大音量 ${top.toFixed(4)}`); top = 0; }
};
const handlers = {
  state: render,
  lesson(l) {
    syncMove();
    if (where === l.section.n) return;
    const first = where == null;
    where = l.section.n; talk = null; clearPoint();
    note(`第 ${l.section.n} 節：${l.section.title}`);
    showSection(l.section.n, { first });
  },
  question: showQuestion, graded: showGrade,
  offer(on) {
    syncMove();
    if (on) { talk = null; note('這一節上完了。還有問題可以繼續問；沒問題的話，按「進入下一節」，或直接說「進下一節」。'); }
  },
  section() { dismissCard(); }, point: pointAt,
  me: t => caption('me', t), tutor: t => caption('ai', t), turn() { talk = null; },
  ended(e) { where = null; clearPoint(); dismissCard(); if (cloud) { cloudEnded(e); return; } note(`${e.transcript ? '筆記和逐字稿已存' : '筆記已存'}：${e.file}${e.wip ? '（還沒走完，標成 wip）' : ''}`); if (e.unsaved) note('逐字稿少了最後幾句，沒有存到。', 'err'); mic.release(); },
};

btn.start.addEventListener('click', async () => {
  btn.start.disabled = true;
  body.replaceChildren(); follow(); clearPoint(); where = null; card = null; talk = null; client = null;
  try {
    await speaker.unlock();
    await mic.allow(); // 先拿到麥克風授權再連線
    reflow('tv-live', true); // 先收起頁面上的題目，再捲到要上的那一節
    client = new LiveClient({ api, speaker, mic, on: (t, d) => handlers[t](d) });
    await setDuplex();
    if (client.forced) echoNote();
    await client.start(pick.value === 'resume' ? { bank, resume: true } : { bank, section: +pick.value });
  } catch (e) {
    note(micError(e), 'err');
    if (!client || !client.id) { mic.release(); render({ state: 'idle' }); }
  } finally { btn.start.disabled = !!cloud && !status.hasKey; }
});
btn.key.addEventListener('click', showKeyForm);
btn.hush.addEventListener('click', () => client.hush());
btn.next.addEventListener('click', () => { userScrollAt = 0; follow(); client.advance()?.catch(e => note(e.message, 'err')); }); // 自己按的，畫面就跟過去
btn.skip.addEventListener('click', () => { userScrollAt = 0; follow(); client.skip()?.catch(e => note(e.message, 'err')); });
btn.more.addEventListener('click', () => { openMenu(menu.hidden); if (!menu.hidden) menu.querySelector('button:not([hidden]):not(:disabled), label:not([hidden]) input')?.focus(); });
menu.addEventListener('click', ev => { if (ev.target.closest('button')) openMenu(false); });
document.addEventListener('pointerdown', ev => { if (!ev.target.closest?.('.tv-menu, [data-do=more]')) openMenu(false); });
panel.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !menu.hidden) { openMenu(false); btn.more.focus(); } });
btn.type.addEventListener('click', () => { openTyping(!panel.classList.contains('typing')); if (panel.classList.contains('typing')) say.querySelector('input').focus(); });
btn.pause.addEventListener('click', () => client.pause());
btn.resume.addEventListener('click', async () => { try { await mic.allow(); await client.resume(); } catch (e) { note(micError(e), 'err'); } });
btn.stop.addEventListener('click', () => {
  follow();
  if (isClaude) {
    if (!claudeLessonId) return;
    btn.stop.disabled = true;
    api('end', { id: claudeLessonId })
      .then(res => { if (res?.lesson?.ended && finishClaudeLesson) finishClaudeLesson(res.lesson.ended); })
      .catch(e => { note(e.message, 'err'); btn.stop.disabled = false; });
    return;
  }
  client.stop().catch(e => note(e.message, 'err'));
});
say.addEventListener('submit', ev => { ev.preventDefault(); const i = say.querySelector('input'); const t = i.value.trim(); if (!t) return; follow(); client.type(t); i.value = ''; openTyping(false); if (btn.type.offsetParent) btn.type.focus(); }); // 手機上送出後收起輸入框，讓位給對話
opener.addEventListener('click', () => { panel.hidden = false; opener.hidden = true; applyWidth(); reflow('tv-on', true); scheduleBack(); ([...panel.querySelectorAll('.tv-ft button')].find(b => b.offsetParent) || $('.tv-x')).focus(); });
$('.tv-x').addEventListener('click', () => { panel.hidden = true; opener.hidden = false; reflow('tv-on', false); scheduleBack(); opener.focus(); });

if (isClaude) {
  const st = $('.tv-st');
  const ft = panel.querySelector('.tv-ft:not(.tv-say)');
  panel.setAttribute('aria-label', '語音上課');
  $('.tv-hd b').textContent = '語音上課';
  opener.textContent = '語音上課';
  pick.hidden = true; say.hidden = true; $('.tv-mic').hidden = true;
  Object.values(btn).forEach(b => { b.hidden = true; });
  ft.hidden = true; ft.append(btn.stop); // 這個模式只有這一顆，不用收進「⋯」
  st.textContent = '等待連線';
  let lastSection = null, claudeEnded = false, movedText = '';
  const syncClaudeControls = () => {
    const active = !!claudeLessonId && !claudeEnded && !movedText;
    ft.hidden = !active;
    btn.stop.hidden = !active;
    btn.stop.disabled = false;
  };
  finishClaudeLesson = info => {
    if (claudeEnded) return;
    claudeEnded = true; where = null;
    clearPoint();
    dismissCard();
    st.textContent = '已結束';
    syncClaudeControls();
    note(info?.file ? `筆記已存：${info.file}` : '已結束。');
  };
  const setClaudeSection = (sec, instant) => {
    if (!sec) return;
    where = claudeEnded ? null : sec.n; // 下課後重連會重播，不要又出現按鈕
    if (lastSection === sec.n) return;
    const first = lastSection == null;
    lastSection = sec.n; clearPoint(); dismissCard();
    note(`第 ${sec.n} 節：${sec.title}`);
    showSection(sec.n, { instant, first });
  };
  // 課堂在另一回：給連結，不自動跳頁。只留最新的一行
  const showElsewhere = ev => {
    const live = claudeLessonId && !claudeEnded;
    if (ev.lesson?.ended && !live) return; // 那一回也下課了，不用過去
    if (!claudeEnded) {
      movedText = live ? '課堂已移到另一回' : '課堂在另一回';
      st.textContent = movedText; where = null;
      clearPoint(); dismissCard(); syncClaudeControls();
    }
    const href = `/${ev.page}?tutor=claude`, old = body.querySelector('.tv-else');
    if (old?.querySelector('a').getAttribute('href') === href) return;
    old?.remove();
    const p = line('tv-else', '課堂在另一回：<a></a>'), a = p.querySelector('a');
    a.href = href; a.textContent = ev.title || ev.page;
    toLast();
  };
  const es = new EventSource('/api/tutor/events');
  es.addEventListener('open', () => {
    if (claudeEnded) st.textContent = '已結束';
    else if (movedText) st.textContent = movedText;
    else if (card) st.textContent = askText();
    else if (!claudeLessonId) st.textContent = '等待上課';
    else if (!st.textContent || st.textContent.startsWith('連線中斷') || st.textContent.startsWith('等待')) st.textContent = '上課中';
  });
  es.addEventListener('error', () => { st.textContent = '連線中斷，請確認 node tutor/server.js 還在跑'; });
  es.addEventListener('message', e => {
    let ev;
    try { ev = JSON.parse(e.data); } catch { return; }
    if (ev.bank && ev.bank !== bank) { if (ev.type === 'start') showElsewhere(ev); return; }
    if (ev.page && !location.pathname.endsWith('/' + ev.page)) return;
    const l = ev.lesson;
    if (movedText) { movedText = ''; body.querySelector('.tv-else')?.remove(); syncClaudeControls(); }
    if (l?.id && l.id !== claudeLessonId) {
      body.replaceChildren(); follow(); clearPoint(); card = null; talk = null; lastSection = null; where = null;
      claudeLessonId = l.id; claudeEnded = false;
      syncClaudeControls();
    }
    if (claudeLessonId) reflow('tv-live', true);
    if (ev.type === 'start') {
      setClaudeSection(l?.section, !!ev.replay);
      if (l?.ended) finishClaudeLesson(l.ended);
      else { st.textContent = '上課中'; syncClaudeControls(); }
    } else if (ev.type === 'tool') {
      if (l?.section) setClaudeSection(l.section, !!ev.replay);
      if (ev.name === 'point_at') {
        const targets = ev.result?.targets?.length ? ev.result.targets : ev.result?.target;
        pointAt(targets);
        autoPointed = !!ev.result?.auto && !ev.replay;
        if (!claudeEnded) st.textContent = card ? askText() : autoPointed ? receivedText() : '上課中';
      } else if (ev.name === 'show_question') {
        if (!claudeEnded) { showQuestion(ev.result); st.textContent = askText(); }
      } else if (ev.name === 'submit_answer') {
        showGrade(ev.result, !!ev.replay);
        if (!claudeEnded) st.textContent = receivedText();
      } else if (ev.name === 'next_section' || ev.name === 'goto_section') {
        if (ev.result?.moved) { dismissCard(); if (!claudeEnded) st.textContent = '上課中'; }
        else if (ev.result?.finished) note('這是最後一節。');
      } else if (ev.name === 'end_session') {
        finishClaudeLesson(ev.result);
      }
    } else if (ev.type === 'answer') {
      if (l?.section) setClaudeSection(l.section, !!ev.replay);
      showGrade(ev.result, !!ev.replay);
      if (!claudeEnded) st.textContent = receivedText();
    }
  });
  opener.click();
} else {
  navigator.mediaDevices?.addEventListener('devicechange', setDuplex);
  addEventListener('beforeunload', ev => { if (client && ['connecting', 'live', 'paused'].includes(client.state)) ev.preventDefault(); }); // 離開會丟掉還沒存的筆記
  render({ state: 'idle' });
  if (cloud) {
    cloud.onWarn = m => note(m, 'err');
    await cloudChoices().catch(() => {});
    if (!cloud.persistent) note('這個瀏覽器現在不能存資料（可能是無痕模式）。課可以上，但關掉頁面後進度就沒了，下課後請下載筆記。', 'err');
    if (!status.hasKey) { $('.tv-st').textContent = '先貼上 API key'; showKeyForm(); }
  } else if (status.mock) note('示範模式：假的模型，只有字幕，沒有聲音。用來試出題和作答的流程。');
  else if (!status.hasKey) { btn.start.disabled = true; $('.tv-st').textContent = '還不能開始'; note('還沒有金鑰。請把 tutor/.env.example 複製成 tutor/.env，填好後重新啟動服務。', 'err'); }
  if (new URLSearchParams(location.search).has('tutor')) opener.click();
}
