// 網頁版首頁：標出每一回的語音課和選擇題進度，並把主要按鈕指到下一步
import { openStore } from './site-store.mjs';
import { quizStatus, quizSummary, summary } from './site-progress.mjs';

const store = await openStore();
const items = [...document.querySelectorAll('li[data-bank]')].map(li => ({ li, bank: li.dataset.bank, total: +li.dataset.total, key: li.dataset.key.split(' '), a: li.querySelector('a') }));
const go = document.getElementById('go');
/** 建議的閱讀順序：Ch2（建置與組態）最後再讀，和首頁那句說明一致 */
const isLast = x => x.bank.startsWith('02-'), route = [...items.filter(x => !isLast(x)), ...items.filter(isLast)];

/** 一種進度寫成一行。states 是每一節的狀態 */
function line(name, states, total) {
  const count = s => states.filter(v => v === s).length, passed = count('passed'), review = count('review');
  const el = document.createElement('span');
  el.className = passed >= total ? 'ok' : review ? 're' : '';
  el.textContent = passed >= total ? `${name}已完成` : `${name} ${passed}/${total} 節${review ? `，${review} 節待複習` : ''}`;
  return { el, done: passed >= total };
}

/** first：剛打開頁面。之後重畫時，不動讀者自己開關過的章 */
async function render(first) {
  const doc = await store.read(), voice = summary(doc), quiz = quizSummary(doc), done = new Set();
  for (const { li, bank, total, key } of items) {
    const v = voice.get(bank), q = quiz.get(bank), lines = [];
    if (v) lines.push(line('語音課', [...v.sections.values()], total));
    if (q) lines.push(line('選擇題', key.map((k, i) => quizStatus(q.picks, i + 1, k)), total));
    if (lines.some(x => x.done)) done.add(bank);
    li.querySelector('.st').replaceChildren(...lines.map(x => x.el));
  }
  for (const d of document.querySelectorAll('.ch')) {
    const n = [...d.querySelectorAll('li[data-bank]')].filter(li => done.has(li.dataset.bank)).length;
    d.querySelector('summary .st').textContent = n ? `完成 ${n}/${d.dataset.count}` : `${d.dataset.count} 回`;
  }
  const total = document.getElementById('total');
  total.textContent = `已完成 ${done.size} / ${items.length} 回`; total.hidden = !done.size;
  // 最近學的那一回（語音課或選擇題）還沒完成就繼續，不然是它後面第一個沒完成的回
  const at = b => Math.max(voice.get(b)?.at || 0, quiz.get(b)?.at || 0);
  const i = route.reduce((best, x, k) => (at(x.bank) > (best < 0 ? 0 : at(route[best].bank)) ? k : best), -1);
  if (i < 0) return void window.TutorTour?.auto(); // 語音課的進度在 IndexedDB，讀過才知道是不是第一次來
  const last = route[i], next = !done.has(last.bank) ? last : route.slice(i + 1).find(x => !done.has(x.bank)) || route.find(x => !done.has(x.bank));
  go.hidden = !next;
  if (!next) return;
  go.textContent = `${next === last ? '繼續' : '接著學'}：${next.a.textContent}`;
  go.href = next.a.getAttribute('href') + (voice.has(last.bank) ? '?tutor' : ''); // 只做選擇題的人，不要自動打開家教
  if (first) for (const d of document.querySelectorAll('.ch')) d.open = d.contains(next.li);
}
await render(true);
addEventListener('pageshow', ev => { if (ev.persisted) render(); }); // 從教材頁按上一頁回來
