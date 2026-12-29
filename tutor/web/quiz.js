// 公開頁的選擇題。沒有 AI、沒有金鑰，也不送出任何資料。
// 語音家教有兩種：網頁版（建置 dist/ 時加了 tutor-mode 標記）直接載入；
// 其他情況只有網址是 localhost 時，才會去問本機服務。GitHub Pages 兩者都不是，所以只有選擇題。
(function () {
'use strict';
const bank = window.TUTOR_BANK;
if (!bank) return;
const ROOT = (document.currentScript && document.currentScript.dataset.root) || '../../';
const KEYS = ['A', 'B', 'C', 'D'];
const STORE = 'tutor:' + bank.id, TIMES = 'tutor-at:' + bank.id; // TIMES：每一題最後改動的時間，跨裝置合併時用

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
const node = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

const load = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } };
let saved = load(STORE), stored = true; // stored：瀏覽器存得進去
/** i 是選項，null 代表清掉。每次都先讀最新的，才不會蓋掉另一個分頁或同步帶來的作答 */
function save(ids, i) {
  const picks = stored ? load(STORE) : saved, times = load(TIMES);
  for (const id of ids) {
    if (i == null) delete picks[id]; else picks[id] = i;
    times[id] = Math.max(Date.now(), (times[id] || 0) + 1);
  }
  saved = picks;
  try { localStorage.setItem(STORE, JSON.stringify(picks)); localStorage.setItem(TIMES, JSON.stringify(times)); } catch (e) { stored = false; /* 無痕模式存不了，照常作答 */ }
}
// 題目改過之後，舊的選擇不一定對得上，忽略不合理的值
const pickOf = q => { const i = saved[q.id]; return Number.isInteger(i) && i >= 0 && i < q.options.length ? i : null; };

function questionBox(q, { cls, head, note, onPick }) {
  const box = node(`<div class="tq ${cls}" id="q-${esc(q.id)}" role="group" aria-labelledby="t-${esc(q.id)}">
    <div class="tq-h"><b>${esc(head)}</b><span>${esc(note)}</span></div>
    <p class="tq-q" id="t-${esc(q.id)}">${fmt(q.q)}</p>
    <div class="tq-opts">${q.options.map((o, i) => `<button type="button" class="tq-opt" data-i="${i}"><span class="k">${KEYS[i]}</span><span>${fmt(o.text)}</span></button>`).join('')}</div>
    <div class="tq-out" aria-live="polite"></div></div>`);
  box.querySelectorAll('.tq-opt').forEach(b => b.addEventListener('click', () => onPick(+b.dataset.i)));
  return box;
}
const lock = (box, i, cls) => box.querySelectorAll('.tq-opt').forEach((b, k) => { b.disabled = true; if (k === i) { b.classList.add(cls); b.setAttribute('aria-pressed', 'true'); } });
const out = box => box.querySelector('.tq-out');
/* 每一題作答後都能重答，不管對錯。只清這一題（第一題會連帶收掉換題） */
const REDO = '<button type="button" class="tq-btn" data-redo>重新作答</button>';
const onRedo = (box, again) => out(box).querySelector('[data-redo]').addEventListener('click', () => { again(); summary(); toBox(box); });
function unlock(box) {
  box.querySelectorAll('.tq-opt').forEach(b => { b.disabled = false; b.classList.remove('pick', 'ok', 'no'); b.removeAttribute('aria-pressed'); });
  out(box).replaceChildren();
}
function toBox(box) { box.querySelector('.tq-opt').focus({ preventScroll: true }); box.scrollIntoView({ block: 'nearest' }); }

function statusOf(s) {
  const [a, b] = s.confirm;
  const right = q => { const i = pickOf(q); return i == null ? null : !!q.options[i].correct; };
  if (right(a) === null) return 'open';
  if (right(a) || right(b)) return 'pass';
  return right(b) === null ? 'open' : 'review';
}

/** 放上這一節的題目，回傳「依存好的作答重畫這一節」的函式 */
function build(s, sec, next) {
  // 1. 探底：放在標題後面、「目標／問題」前面
  const p = s.probe;
  const probe = questionBox(p, { cls: 'probe', head: '先想一想', note: '不計分，選最接近你想法的', onPick: i => { save([p.id], i); showProbe(i); } });
  function showProbe(i) {
    const o = p.options[i];
    lock(probe, i, 'pick');
    out(probe).innerHTML = `<div class="tq-fb"><p>${fmt(o.reply)}</p></div>${o.level === 'solid' ? `<a class="tq-btn" href="#q-${esc(s.confirm[0].id)}">已經懂了，直接做確認題</a> ` : ''}${REDO}`;
    onRedo(probe, () => { save([p.id], null); unlock(probe); });
  }
  sec.querySelector('h2').after(probe);

  // 2. 確認：放在小節最後
  const [q1, q2] = s.confirm;
  const more = `<details class="tq-more"><summary>再想深一點：${fmt(s.deeper.q)}</summary><p>${fmt(s.deeper.a)}</p></details>`;
  const go = next ? `<a class="tq-btn main" href="#s${next.n}">下一節：${esc(next.title)}</a>` : `<a class="tq-btn main" href="#recap">看本回小結</a>`;
  const good = o => `<div class="tq-fb ok"><p><b>答對了。</b>${fmt(o.why)}</p></div>${more}${go} ${REDO}`;
  const wrong = o => `<p><b>還差一點。</b>這個選項常見的想法是：${fmt(o.misconception)}。</p><p>${fmt(o.why)}</p>`;

  const box1 = questionBox(q1, { cls: 'confirm', head: '確認一下', note: '學到這裡，試試看', onPick: i => { save([q1.id], i); show1(i); summary(); } });
  sec.append(box1);
  let box2 = null;
  function second(focus) {
    if (box2) return;
    box2 = questionBox(q2, { cls: 'confirm', head: '換一題', note: '同一個觀念，不同情境', onPick: i => { save([q2.id], i); show2(i); summary(); } });
    box1.after(box2);
    if (focus) { box2.scrollIntoView({ behavior: 'smooth', block: 'center' }); box2.querySelector('.tq-opt').focus({ preventScroll: true }); }
  }
  const redo1 = () => { save([q1.id, q2.id], null); box2?.remove(); box2 = null; unlock(box1); };
  const redo2 = () => { save([q2.id], null); unlock(box2); };
  function show1(i) {
    const o = q1.options[i];
    lock(box1, i, o.correct ? 'ok' : 'no');
    if (o.correct) { out(box1).innerHTML = good(o); onRedo(box1, redo1); return; }
    out(box1).innerHTML = `<div class="tq-fb no">${wrong(o)}</div><div class="tq-fb"><p><b>換個角度看：</b>${fmt(s.reteach)}</p></div><button type="button" class="tq-btn main">換一題再試</button> ${REDO}`;
    onRedo(box1, redo1);
    out(box1).querySelector('button').addEventListener('click', ev => { ev.currentTarget.hidden = true; second(true); });
  }
  function show2(i) {
    const o = q2.options[i], r = q2.options.findIndex(x => x.correct);
    lock(box2, i, o.correct ? 'ok' : 'no');
    if (o.correct) { out(box2).innerHTML = good(o); onRedo(box2, redo2); return; }
    box2.querySelectorAll('.tq-opt')[r].classList.add('ok');
    out(box2).innerHTML = `<div class="tq-fb no">${wrong(o)}</div><div class="tq-fb"><p><b>答案是 ${KEYS[r]}。</b>${fmt(q2.options[r].why)}</p></div><a class="tq-btn" href="#s${s.n}">回到本節開頭再看一次</a> ${go} ${REDO}`;
    onRedo(box2, redo2);
  }
  function draw() {
    unlock(probe); box2?.remove(); box2 = null; unlock(box1);
    if (pickOf(p) != null) showProbe(pickOf(p));
    if (pickOf(q1) == null) return;
    show1(pickOf(q1));
    if (pickOf(q2) != null && !q1.options[pickOf(q1)].correct) { second(false); out(box1).querySelector('button').hidden = true; show2(pickOf(q2)); }
  }
  draw();
  return draw;
}

const changed = () => document.dispatchEvent(new Event('tutor:progress')); // 網頁版的人數和排名會聽（stats-site.mjs）
/** 小結只有一個主要動作：先複習，全過就往下走。還沒做完時不放，免得擋住只想讀的人 */
function nextStep(st) {
  const k = st.indexOf('review'), a = document.querySelector('.pn a.r');
  if (k >= 0) return `<p><a class="tq-btn main" href="#q-${esc(active[k].s.confirm[0].id)}">複習第 ${active[k].s.n} 節：${esc(active[k].s.title)}</a></p>`;
  if (!a || st.some(x => x !== 'pass')) return '';
  const [head, title] = [a.querySelector('small').textContent.replace(' →', ''), a.lastChild.textContent.replace(/^第\S+回 /, '')]; // 本章最後一回的「下一個」是下一章
  return `<p><a class="tq-btn main" href="${esc(a.getAttribute('href'))}">${esc(head)}：${esc(title)}</a></p>`;
}
function summary() {
  changed();
  const st = active.map(({ s }) => statusOf(s));
  active.forEach(({ s }, k) => document.querySelectorAll(`nav.toc a[data-s="${s.n}"]`).forEach(a => {
    a.querySelector('.tq-mark')?.remove();
    if (st[k] !== 'open') a.append(node(`<span class="tq-mark ${st[k] === 'pass' ? 'ok' : 're'}">${st[k] === 'pass' ? '已確認' : '待複習'}</span>`));
  }));
  const recap = document.querySelector('#recap');
  if (!recap) return;
  recap.querySelector('.tq-sum')?.remove();
  const pass = st.filter(x => x === 'pass').length;
  const list = k => active.filter((_, i) => st[i] === k).map(({ s }) => `<a href="#q-${esc(s.confirm[0].id)}">${s.n}. ${esc(s.title)}</a>`).join('、');
  const el = node(`<div class="tq-sum"><p><b>確認題：${pass} / ${st.length} 節通過</b></p>${st.includes('review') ? `<p>待複習：${list('review')}</p>` : ''}${st.includes('open') ? `<p>還沒做完：${list('open')}</p>` : ''}${nextStep(st)}${Object.keys(saved).length ? '<button type="button" class="tq-btn tq-clear">清除這一回的作答</button>' : ''}</div>`);
  el.querySelector('button')?.addEventListener('click', () => {
    if (!confirm('清除這一回所有選擇題的作答？語音課進度和筆記會留著。')) return;
    save(Object.keys({ ...saved, ...(stored && load(STORE)) }), null); // 包含別的分頁剛作答的
    active.forEach(x => x.draw()); summary(); toBox(active[0].sec.querySelector('.tq'));
  });
  // 上課中頁面上的題目是收起來的（quiz.css 的 tv-live），改帶到那一節
  el.addEventListener('click', e => {
    const x = document.body.classList.contains('tv-live') && active.find(({ s }) => e.target.closest('a')?.getAttribute('href') === `#q-${s.confirm[0].id}`);
    if (x) { e.preventDefault(); history.replaceState(null, '', location.pathname + location.search); /* 網址已是同一節時也要捲 */ location.hash = `s${x.s.n}`; }
  });
  recap.append(el);
}

// 標題對不上，代表頁面重建後題庫沒跟上。那一節就不放題目，避免問錯。
const active = [];
for (const s of bank.sections) {
  const sec = document.getElementById('s' + s.n);
  const title = sec && sec.querySelector('h2 span:last-child');
  if (!title || title.textContent !== s.title) { console.warn(`題庫和頁面對不上，略過第 ${s.n} 節`); continue; }
  active.push({ s, sec });
}
active.forEach((x, i) => { x.draw = build(x.s, x.sec, active[i + 1] && active[i + 1].s); });
if (active.length) summary();

/** 語音課判定之後，把作答記到頁面上的同一題並重畫，以最近一次為準。choice 是 'A'–'D'，null 是「不確定」 */
function record(id, choice) {
  changed(); // 下面不寫回頁面的作答，也可能讓這一節通過
  const x = active.find(({ s }) => [s.probe, ...s.confirm].some(q => q.id === id));
  if (!x) return;
  const [q1, q2] = x.s.confirm, q = [x.s.probe, q1, q2].find(q => q.id === id);
  const i = choice ? KEYS.indexOf(choice) : q.options.findIndex(o => o.level === 'unsure'); // 確認題沒有「不確定」，不寫
  if (!q.options[i]) return;
  // 第二題只在第一題答錯時才看得到。第一題沒寫進來（說了不確定）時，寫了會變成看不見的作答
  if (q === q2 && (pickOf(q1) == null || q1.options[pickOf(q1)].correct)) return;
  if (q === q1) save([q2.id], null); // 重上這一節，舊的第二題不算了
  save([id], i); x.draw(); summary();
}

const local = { record, bank: bank.id, sections: bank.sections.map(s => ({ n: s.n, title: s.title })), fmt, KEYS, root: ROOT };
const loadVoice = file => { const m = document.createElement('script'); m.type = 'module'; m.src = ROOT + 'tutor/web/' + file; document.body.append(m); };
if (document.querySelector('meta[name="tutor-mode"][content="site"]')) {
  window.TUTOR_LOCAL = local;
  loadVoice('site-boot.mjs');
} else if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  fetch('/api/tutor/status').then(r => (r.ok ? r.json() : null)).then(st => {
    if (!st || !st.tutor) return;
    window.TUTOR_LOCAL = { ...local, status: st };
    loadVoice('voice.mjs');
  }).catch(() => {});
}
})();
