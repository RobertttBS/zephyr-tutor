// Google Identity Services 的 token model：在瀏覽器裡拿短期 access token，沒有 client secret，也沒有 refresh token。
// token 只放在這個變數裡，離開頁面就沒了。
import { SCOPE } from './site-drive.mjs';

const GIS = 'https://accounts.google.com/gsi/client';
const REASON = { popup_failed_to_open: '瀏覽器擋住了 Google 的登入視窗。請允許彈出視窗，再按一次。', popup_closed: '登入視窗關掉了，沒有同步。' };
let token = null, client = null, pending = null;

/** 先載入，使用者按下按鈕時才能馬上開視窗，不會被當成廣告擋掉 */
export async function loadGoogle(clientId) {
  await new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = GIS; s.async = true;
    s.onload = ok; s.onerror = () => { s.remove(); no(new Error('載入不了 Google 登入。請檢查網路或擋廣告的外掛，再重新整理。')); };
    document.head.append(s);
  });
  const settle = (how, v) => { const p = pending; pending = null; p?.[how](v); };
  client = google.accounts.oauth2.initTokenClient({
    client_id: clientId, scope: SCOPE, include_granted_scopes: false,
    callback(r) {
      if (r.error) return settle('no', new Error(r.error === 'access_denied' ? '你沒有同意授權，所以沒有同步。' : `Google 登入失敗：${r.error}`));
      if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return settle('no', new Error('沒有勾選存放進度的權限，所以不能同步。請再按一次，並勾選該項。'));
      token = { value: r.access_token, until: Date.now() + (Number(r.expires_in) - 60) * 1000 };
      settle('ok', token.value);
    },
    error_callback(e) { settle('no', new Error(REASON[e.type] || 'Google 登入沒有完成，請再試一次。')); },
  });
}

/** 一定要在使用者按按鈕時呼叫。pick 為 true 時讓使用者重新選帳號 */
export function getToken({ pick = false } = {}) {
  if (token && token.until > Date.now() && !pick) return Promise.resolve(token.value);
  pending?.no(new Error('已經重新開始登入。'));
  return new Promise((ok, no) => { pending = { ok, no }; client.requestAccessToken({ prompt: pick ? 'select_account' : '' }); });
}
export const forgetToken = () => { token = null; };
/** 收回授權。要有還沒過期的 token */
export async function revoke() {
  const t = await getToken();
  const r = await new Promise(ok => google.accounts.oauth2.revoke(t, ok));
  if (r && r.successful === false) throw new Error(`Google 沒有收回授權：${r.error_description || r.error}`);
  token = null;
}
