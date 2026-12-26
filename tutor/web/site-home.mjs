// 網頁版首頁：標出每一回上到哪裡，並把主要按鈕指到下一步
import { openStore } from './site-store.mjs';
import { summary } from './site-progress.mjs';

const store = await openStore();
const items = [...document.querySelectorAll('li[data-bank]')].map(li => ({ li, bank: li.dataset.bank, total: +li.dataset.total, a: li.querySelector('a') }));
const go = document.getElementById('go');

async function render() {
  const seen = summary(await store.read()), active = new Set(await store.activeBanks());
  const done = new Set();
  for (const { li, bank, total } of items) {
    const x = seen.get(bank), st = li.querySelector('.st');
    const count = s => [...(x?.sections.values() || [])].filter(v => v === s).length, passed = count('passed'), review = count('review');
    if (passed >= total) done.add(bank);
    st.className = `st ${passed >= total ? 'ok' : review ? 're' : ''}`;
    st.textContent = !x ? '' : passed >= total ? '語音課已完成' : `語音課 ${passed}/${total} 節${review ? `，${review} 節待複習` : ''}`;
  }
  for (const d of document.querySelectorAll('.ch')) {
    const n = [...d.querySelectorAll('li[data-bank]')].filter(li => done.has(li.dataset.bank)).length;
    d.querySelector('summary .st').textContent = n ? `完成 ${n}/${d.dataset.count}` : `${d.dataset.count} 回`;
  }
  // 沒下課的先接，其次是最近那一回還沒過的節，再來是它後面第一個沒完成的回
  const last = [...seen.keys()].find(b => active.has(b)) || [...seen.keys()][0];
  if (!last) return;
  const i = items.findIndex(x => x.bank === last);
  const next = items[i] && !done.has(last) ? items[i] : items.slice(i + 1).find(x => !done.has(x.bank)) || items.find(x => !done.has(x.bank));
  if (!next) { go.hidden = true; return; }
  go.textContent = `${next.bank === last ? '繼續' : '接著上'}：${next.a.textContent}`;
  go.href = `${next.a.getAttribute('href')}?tutor`;
  next.li.closest('details').open = true;
}
await render();
addEventListener('pageshow', ev => { if (ev.persisted) render(); }); // 從教材頁按上一頁回來
