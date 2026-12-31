// 網頁版的設定頁：API key、Google 同步、筆記、備份
import { GOOGLE_CLIENT_ID } from './site-config.mjs';
import { openStore } from './site-store.mjs';
import { listNotes, merge, parseDoc, removeNote, resetProgress } from './site-progress.mjs';
import { createDrive, removeCloud, sync } from './site-drive.mjs';
import { forgetToken, getToken, loadGoogle, revoke } from './site-google.mjs';
import { clearKey } from './site-key.mjs';
import { download, keyForm } from './site-ui.mjs';

const $ = id => document.getElementById(id);
// ACCOUNT 是上次同步的帳號代號，中斷連線後仍留著，換人登入時才問得出來
const ACCOUNT = 'zt-drive-account', LINKED = 'zt-drive-linked', LAST = 'zt-drive-last';
const pref = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* 不准存 */ } } };
const store = await openStore();

function say(text, bad = false) { const m = $('msg'); m.textContent = text; m.classList.toggle('err', bad); if (text) m.scrollIntoView({ block: 'nearest' }); }
/** 按下去到做完之前不能再按；錯誤一律顯示在最上面 */
async function run(button, waiting, job) {
  const all = [...document.querySelectorAll('main .card button')].filter(b => !b.disabled), label = button.textContent;
  say(''); all.forEach(b => { b.disabled = true; }); if (waiting) button.textContent = waiting;
  try { const done = await job(); if (done) say(done); } catch (e) { if (e.code === 'auth') forgetToken(); say(e.message || String(e), true); } finally { all.forEach(b => { b.disabled = false; }); if (waiting && button.textContent === waiting) button.textContent = label; }
}

/* API key */
$('key').append(keyForm({ root: '/', onChange: () => say('') }));
if (!store.persistent) say('這個瀏覽器現在不能存資料（可能是無痕模式），關掉頁面後進度就會消失。', true);

/* 筆記 */
async function showNotes() {
  const notes = listNotes(await store.read());
  $('no-notes').hidden = !!notes.length;
  $('notes').replaceChildren(...notes.map(n => {
    const li = document.createElement('li'), name = document.createElement('span'), get = document.createElement('button'), del = document.createElement('button');
    name.textContent = n.name.replace(/\.md$/, '');
    for (const [b, t, c] of [[get, '下載', 'tq-btn'], [del, '刪除', 'tq-btn danger']]) { b.type = 'button'; b.textContent = t; b.className = c; b.setAttribute('aria-label', `${t} ${name.textContent}`); }
    get.addEventListener('click', () => download(n.name, n.text));
    del.addEventListener('click', () => { if (confirm(`刪除筆記「${name.textContent}」？下次同步時，其他裝置也會刪掉。`)) run(del, '', async () => { await store.update(d => removeNote(d, n.id)); await showNotes(); return '筆記已刪除。'; }); });
    li.append(name, get, del);
    return li;
  }));
}

/* Google 同步 */
let email = '';
function showSync() {
  const last = Number(pref.get(LAST)), linked = !!GOOGLE_CLIENT_ID && !!pref.get(LINKED);
  $('sync').textContent = linked ? '立即同步' : '用 Google 帳號登入並同步';
  for (const id of ['switch', 'revoke', 'cloud-del']) $(id).hidden = !linked;
  $('sync-state').textContent = [email && `目前帳號：${email}`, last && `上次同步：${new Date(last).toLocaleString('zh-TW')}`, linked && '上完課後回到這裡按一次同步。'].filter(Boolean).join('　');
}
/** 要有授權，而且是上次那個帳號；換了帳號就先問，免得把別人的進度混在一起 */
async function openDrive({ pick = false, sameOnly = false } = {}) {
  const drive = createDrive({ token: await getToken({ pick }) }), who = await drive.account(), before = pref.get(ACCOUNT);
  if (before && who.id !== before && sameOnly) { forgetToken(); throw new Error(`登入的是另一個 Google 帳號（${who.email}），所以什麼都沒做。請選上次同步的帳號，再試一次。`); }
  if (before && who.id !== before && !confirm(`這次登入的是另一個 Google 帳號（${who.email}）。\n\n繼續的話，這台裝置上的進度和筆記會合併到這個帳號。如果是別人的帳號，請按取消，並先「清除這台裝置的資料」。`)) {
    forgetToken(); throw new Error('已取消，沒有同步。');
  }
  return { drive, who };
}
const link = who => { email = who.email; pref.set(ACCOUNT, who.id); pref.set(LINKED, '1'); showSync(); };
async function doSync(pick) {
  const { drive, who } = await openDrive({ pick });
  link(who); // 同步失敗時，也要看得到「刪除雲端進度」和「換帳號」
  await sync({ drive, store });
  pref.set(LAST, String(Date.now()));
  showSync(); await showNotes();
  return '同步完成。';
}
$('sync').addEventListener('click', ev => run(ev.currentTarget, '同步中…', () => doSync(false)));
$('switch').addEventListener('click', ev => run(ev.currentTarget, '', () => doSync(true)));
$('revoke').addEventListener('click', ev => { if (confirm('中斷和 Google 的連線？這台裝置的進度會留著。雲端的進度可能還在，要刪除請先按「刪除雲端進度」。')) run(ev.currentTarget, '', async () => { await openDrive({ sameOnly: true }); await revoke(); email = ''; pref.set(LINKED); pref.set(LAST); showSync(); return '已中斷連線。'; }); });
$('cloud-del').addEventListener('click', ev => { if (confirm('刪除你 Google Drive 裡的進度和筆記？這台裝置的資料會留著，下次同步會再上傳。')) run(ev.currentTarget, '', async () => { const { drive, who } = await openDrive({ sameOnly: true }); await removeCloud(drive); link(who); pref.set(LAST); showSync(); return '雲端進度已刪除。'; }); });

/* 備份與清除 */
$('export').addEventListener('click', ev => run(ev.currentTarget, '', async () => { download(`zephyr-tutor-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await store.read(), null, 1), 'application/json'); return '備份已下載。裡面有進度、作答和筆記，沒有 API key。'; }));
$('import').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', ev => {
  const [f] = ev.target.files; ev.target.value = '';
  if (f) run($('import'), '匯入中…', async () => {
    if (f.size > 50e6) throw new Error('檔案太大，不像是備份檔。');
    let raw; try { raw = JSON.parse(await f.text()); } catch { throw new Error('讀不懂這個檔案。請選「匯出備份」存下來的 .json。'); }
    const doc = parseDoc(raw);
    await store.updateAll(d => merge(d, doc)); await showNotes();
    return '備份已匯入，和現有進度合併。';
  });
});
$('reset').addEventListener('click', ev => { if (confirm('重設所有語音課進度和選擇題作答？筆記會留著。下次同步時，其他裝置也會重設。')) run(ev.currentTarget, '', async () => { await store.dropActive(); await store.updateAll(d => { resetProgress(d); }); return '學習進度已重設。'; }); });
$('wipe').addEventListener('click', ev => { if (confirm('清除這台裝置上的進度、作答、筆記和 API key？這不能復原。已經同步到 Google Drive 的資料會留著。伺服器上算人數用的編號紀錄會一起刪掉；排名會留著，要刪掉請先按「退出排名」。')) run(ev.currentTarget, '', async () => {
  clearKey(); forgetToken(); email = ''; await store.wipe();
  $('key').replaceChildren(keyForm({ root: '/' })); showSync(); await showNotes();
  document.dispatchEvent(new Event('tutor:wiped')); // 排名那一塊也要回到沒登入的樣子
  return '這台裝置的資料已清除。';
}); });

showSync(); await showNotes();
if (!GOOGLE_CLIENT_ID) { $('sync').hidden = true; $('sync-state').textContent = '這個網站還沒開放 Google 登入。進度仍會存在這個瀏覽器，也可以用下面的「匯出備份」搬到別台裝置。'; } else try { await loadGoogle(GOOGLE_CLIENT_ID); for (const id of ['sync', 'switch', 'revoke', 'cloud-del']) $(id).disabled = false; } catch (e) { $('sync-state').textContent = e.message; }
