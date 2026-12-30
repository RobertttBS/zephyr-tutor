// 這個網站自己的設定。其他程式和 linux-tutor 共用
import { GOOGLE_CLIENT_ID } from '../tutor/web/site-config.mjs';

export const SITE = 'zephyr';
/** 同一個 Cloudflare 帳號有幾個網站用這個功能（zephyr、linux、algorithm）。免費的寫入額度合起來算，多一個網站時，每個 repo 都要改 */
export const SITES = 3;
/** Google 登入的憑證只收發給這個 client ID 的 */
export const CLIENT_ID = GOOGLE_CLIENT_ID;
export { default as LESSONS } from './lessons.mjs';
