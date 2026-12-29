// 這個網站自己的設定。其他程式和 linux-tutor 共用
import { GOOGLE_CLIENT_ID } from '../tutor/web/site-config.mjs';

export const SITE = 'zephyr';
/** Google 登入的憑證只收發給這個 client ID 的 */
export const CLIENT_ID = GOOGLE_CLIENT_ID;
export { default as LESSONS } from './lessons.mjs';
