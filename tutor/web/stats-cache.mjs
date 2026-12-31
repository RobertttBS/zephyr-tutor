// 人數和排名的暫存：少送重複的 /api 請求。只有這個網站用，從 createStats 的 fetchImpl 接上去，所以共用的 stats.mjs 不用改。
import { RANK } from './stats.mjs';

/** { counts: { at, lessons }, rank: { at, who: 通行碼前 8 碼, view } }。不能用 zt- 開頭，tour.js 會以為不是第一次來。由 site-store.mjs 的 wipe 清掉 */
export const CACHE = 'study-cache';
/** 別人的人數最多晚 30 分鐘看到，名次最多晚 5 分鐘。自己的紀錄送出後馬上更新 */
export const COUNTS_TTL = 30 * 60000, RANK_TTL = 5 * 60000;

const VIEWS = ['GET /api/rank', 'POST /api/rank/finished', 'POST /api/rank/nickname']; // 回應是自己的名次和前幾名
const SHARE = ['GET /api/stats', 'POST /api/stats', 'GET /api/rank', 'POST /api/rank/finished']; // 重送也只算一次的，才能共用
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

export function cachedFetch({ ls, fetchImpl = (...a) => fetch(...a), now = () => Date.now() }) {
  const read = k => { try { const v = JSON.parse(ls.getItem(k)); return isObj(v) ? v : {}; } catch { return {}; } };
  /** v 是 null 就刪掉那一項。存不了就每次都問 */
  const save = (part, v) => { try { const c = read(CACHE); if (v) c[part] = v; else if (c[part]) delete c[part]; else return; ls.setItem(CACHE, JSON.stringify(c)); } catch { /* 不准存 */ } };
  const fresh = (v, ttl) => isObj(v) && now() >= v.at && now() - v.at < ttl; // 時間在未來的是時鐘調錯過
  const body = async r => { const j = r.ok && await r.clone().json().catch(() => null); return isObj(j) ? j : {}; };
  const flying = new Map(), mine = {}; // mine：這一頁送出後的新數字，較早問的 GET 晚回來時不能蓋掉

  async function counts(path, init) {
    const c = read(CACHE).counts;
    if (fresh(c, COUNTS_TTL) && isObj(c.lessons)) return Response.json({ lessons: c.lessons });
    const r = await fetchImpl(path, init), { lessons } = await body(r);
    if (isObj(lessons)) save('counts', { at: now(), lessons: { ...lessons, ...mine } });
    return r;
  }
  async function record(path, init) {
    const r = await fetchImpl(path, init), { lessons } = await body(r), c = read(CACHE).counts;
    if (isObj(lessons)) { Object.assign(mine, lessons); if (isObj(c?.lessons)) save('counts', { ...c, lessons: { ...c.lessons, ...lessons } }); } // 只有這幾回的數字，不能自己當成全部
    return r;
  }
  async function rank(path, init, name) {
    const token = init.headers?.authorization?.slice(7), who = token?.slice(0, 8), c = read(CACHE).rank;
    if (name === VIEWS[0] && c?.who === who && fresh(c, RANK_TTL) && isObj(c.view?.me)) return Response.json(c.view);
    save('rank', null); // 過期、換人、登出、退出、改名、送新紀錄：舊的都不能再用
    const r = await fetchImpl(path, init), view = await body(r);
    // 等的時候可能已經登出或清除，那就不留
    if (VIEWS.includes(name) && isObj(view.me) && token && read(RANK).token === token) save('rank', { at: now(), who, view: { me: view.me, top: view.top } });
    return r;
  }

  return async (path, init) => {
    if (path === '/api/stats/forget') return fetchImpl(path, init); // 刪掉編號，和暫存的人數、名次無關
    const name = `${init.method} ${path}`, send = () => (name === 'GET /api/stats' ? counts(path, init) : name === 'POST /api/stats' ? record(path, init) : rank(path, init, name));
    if (!SHARE.includes(name)) return send();
    const key = JSON.stringify([name, init.headers?.authorization, init.body]);
    if (!flying.has(key)) flying.set(key, send().finally(() => flying.delete(key)));
    return (await flying.get(key)).clone(); // 一樣的請求還沒回來時，共用同一個
  };
}
