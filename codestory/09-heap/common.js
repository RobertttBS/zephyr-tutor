// Ch9 各回共用的設定和圖
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-heap-app/zephyr/.config' });
const APP = 'apps/heap/src/main.c';
const F = {
  app: APP,
  heapc: 'zephyr/lib/heap/heap.c',
  heaph: 'zephyr/lib/heap/heap.h',
  sysh: 'zephyr/include/zephyr/sys/sys_heap.h',
  kheap: 'zephyr/kernel/kheap.c',
  slab: 'zephyr/kernel/mem_slab.c',
  kh: 'zephyr/include/zephyr/kernel.h',
  sched: 'zephyr/kernel/sched.c',
  ksched: 'zephyr/kernel/include/ksched.h',
};
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

// heap_mem 的一條：[id 尾碼, 單位數, 使用中, 名稱]。寬度是示意，1 單位 = 8 B。
function strip(prefix, chunks) {
  let at = 0;
  return chunks.map(([key, size, used, label]) => {
    const c = at; at += size;
    return { id: `${prefix}-${key}`, label, sub: `c${c}·${size}`, w: Math.max(size, 3),
      cls: key === 'h' ? 'info' : used ? 'data' : 'free' };
  });
}
// 圖（anim、tree、timeline）的縮寫。同一章顏色固定：ok = 空的、可以借；plain = 使用中；red = 放不下或出錯；accent = 主角。
const T = (x, y, label, o) => ({ shape: 'text', x, y, label, size: 14, ...o });
const TL = (x, y, label, o) => T(x, y, label, { anchor: 'start', ...o });
const B = (x, y, w, h, label, o) => ({ shape: 'box', x, y, w, h, ...(label ? { label } : {}), ...o });
module.exports = { P, F, r, strip, T, TL, B };
