// 使用者自己的 Gemini API key。只放在這個瀏覽器，只會送往 Google。
// 預設放 sessionStorage（關掉分頁就沒了）；勾選「記住」才放 localStorage。
const NAME = 'zt-gemini-key';
let memory = ''; // 瀏覽器不准存東西時，至少這一頁還能用

const attempt = (f, d = null) => { try { return f(); } catch { return d; } };

export function getKey() {
  return attempt(() => sessionStorage.getItem(NAME)) || attempt(() => localStorage.getItem(NAME)) || memory;
}
export const isRemembered = () => !!attempt(() => localStorage.getItem(NAME));

function forget() {
  memory = '';
  attempt(() => sessionStorage.removeItem(NAME));
  attempt(() => localStorage.removeItem(NAME));
}
// 其他分頁各有自己的 sessionStorage，要通知它們一起清
const tabs = attempt(() => new BroadcastChannel(NAME));
if (tabs) tabs.onmessage = forget;
export function clearKey() { forget(); tabs?.postMessage('clear'); }

/** 回傳錯誤訊息；沒問題就回傳空字串 */
export function setKey(text, remember = false) {
  const key = String(text ?? '').trim();
  if (!key) return '請貼上 API key。';
  if (/\.apps\.googleusercontent\.com$/.test(key)) return '這是 OAuth client ID，不是 Gemini API key。';
  if (!/^[\x21-\x7e]{20,300}$/.test(key)) return '這看起來不是 API key。請整串複製，中間不能有空白或中文。';
  forget();
  if (!attempt(() => { (remember ? localStorage : sessionStorage).setItem(NAME, key); return true; })) memory = key;
  return '';
}
