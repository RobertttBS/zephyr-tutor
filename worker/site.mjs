// 這個網站自己的設定。其他程式每個 tutor 共用
import { GOOGLE_CLIENT_ID } from '../tutor/web/site-config.mjs';

export const SITE = 'zephyr';
/** Google 登入的憑證只收發給這個 client ID 的 */
export const CLIENT_ID = GOOGLE_CLIENT_ID;
/** 這個 Cloudflare 帳號有幾個網站用這個功能（zephyr、linux、algorithm）。免費額度大家合用，每天的上限會除以它。改了就三個 repo 一起改、一起部署 */
export const SITES = 3;
export { default as LESSONS } from './lessons.mjs';
