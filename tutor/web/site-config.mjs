// 網頁版（Cloudflare）的設定。這裡的值都會公開，不能放金鑰或 client secret。

/** Google OAuth 的「網頁應用程式」client ID，格式是 xxxx.apps.googleusercontent.com。留空時不顯示登入，其他功能照常 */
export const GOOGLE_CLIENT_ID = '1015977317314-tdr4qv1qbs9d3kfor21vuujvttdqjm85.apps.googleusercontent.com';

/** Gemini Live 的連線設定，和 lib/config.js 的預設值相同 */
export const LIVE = {
  model: 'gemini-live-1',
  lang: 'zh-Hant',
  voice: '',
  apiVersion: 'v1beta',
  httpBase: 'https://generativelanguage.googleapis.com',
  wsBase: 'wss://generativelanguage.googleapis.com',
};
