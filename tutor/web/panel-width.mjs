// 右側家教面板的寬度規則。只有計算，不碰畫面，voice.mjs 和測試共用。
export const BASE = 400, MIN = 320, MAX = 720;
const ARTICLE = 480; // 正文至少留這麼寬
export const STEP = 20;

/** 這個視窗寬度下，面板可以有多寬 */
export const limits = view => ({ min: MIN, max: Math.max(MIN, Math.min(MAX, Math.floor(view) - ARTICLE)) });
/** want 是 null 或讀不懂時用預設值 */
export const fit = (want, view) => { const { min, max } = limits(view); return Math.round(Math.min(max, Math.max(min, Number(want) > 0 && Number.isFinite(Number(want)) ? Number(want) : BASE))); };
/** 鍵盤：分隔線往左移，面板變寬。不是調整寬度的鍵回傳 null */
export function byKey(key, now, view) {
  const { min, max } = limits(view), to = { ArrowLeft: now + STEP, ArrowRight: now - STEP, Home: min, End: max }[key];
  return to == null ? null : fit(to, view);
}
/** 面板旁邊剩下的寬度，還放不放得下目錄、圖要不要改成左右捲 */
export const room = (view, width) => ({ toc: view - width >= 960, figure: view - width >= 712 });
