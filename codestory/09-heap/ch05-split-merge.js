// 第 5 回：要的時候切開，還的時候合併
const { P, F, r, strip, T, TL, B } = require('./common.js');
const WALK = { href: '../../codeviz/09-heap/split-merge.html', label: '逐步看切開與合併' };

const H = ['h', 6, 1, '管理資料'];
const TAIL = ['t', 1, 0, '空'];
const g = (id, name, chunks, note) => ({ name, note, regions: strip(id, chunks) });

const WR = {
  type: 'tree', id: 'wr', title: '切開只改四個數字，資料沒有搬動',
  alt: '切之前 chunk 6 大小 25、結尾記著左鄰 25；切之後 chunk 6 大小 6、chunk 12 左鄰 6 大小 19、結尾左鄰 19',
  width: 390, height: 318,
  legend: '「左」是左鄰的大小。單位是 8 B，寬度不按比例。亮起來的四格是 split_chunks 寫的。切之前的結尾記號依原始碼，其餘是實測值。',
  items: {
    t0: TL(8, 14, '切之前', { size: 16 }), c0: B(147, 86, 278, 112, '', { tone: 'ok' }), n0: TL(20, 46, 'chunk 6（空）'), e0: B(340, 86, 92, 112, ''), ne0: T(340, 46, '結尾記號'),
    x1: B(56, 78, 80, 28, '左 6'), x2: B(56, 114, 80, 28, '大小 25'), x3: B(340, 78, 80, 28, '左 25'), x4: B(340, 114, 80, 28, '大小 0'),
    t1: TL(8, 176, '切之後', { size: 16 }), c6: B(72, 252, 128, 112, ''), n6: TL(20, 212, 'chunk 6（A）'), c12: B(213, 252, 146, 112, '', { tone: 'ok' }), n12: TL(150, 212, 'chunk 12（空）'), end: B(340, 252, 92, 112, ''), ne: T(340, 212, '結尾記號'),
    l6: B(56, 244, 80, 28, '左 6'), s6: B(56, 280, 80, 28, '大小 6'), l12: B(188, 244, 80, 28, '左 6'), s12: B(188, 280, 80, 28, '大小 19'), lend: B(340, 244, 80, 28, '左 19'), send: B(340, 280, 80, 28, '大小 0'),
  },
  edges: {}, hot: ['s6', 'l12', 's12', 'lend'],
};
const OV = {
  type: 'anim', id: 'ov', title: '多寫 1 個位元組，走過去就走不回來',
  alt: '借 40 B 寫 44 B 沒有碰到別人；寫 45 B 蓋掉右鄰記的左鄰大小，歸還時往右再往左走不回自己',
  width: 390, height: 236,
  legend: '兩次的結果（寫 44 B 正常、寫 45 B 停住）是實測值；寫進去的 1 是舉例，剛好寫成 6 就抓不到。寬度不按比例，chunk 6 的左鄰欄省略；程式碼省略 LOG_ERR。',
  code: { cite: 'zephyr/lib/heap/heap.c', lines: ['if (SYS_HEAP_HARDENING_BASIC &&', '    left_chunk(h, right_chunk(h, c)) != c) {', '\tk_panic();'] },
  items: {
    n6: TL(8, 14, 'chunk 6（借 40 B）'), n12: TL(262, 14, 'chunk 12'),
    s6: B(39, 56, 62, 46, '6', { sub: '大小' }), d1: B(134, 56, 124, 46, '要的 40 B'), d2: B(226, 56, 56, 46, '4 B', { sub: '湊整' }),
    l12: B(293, 56, 62, 46, '6', { sub: '左鄰' }), s12: B(357, 56, 62, 46, '6', { sub: '大小' }),
    v: { shape: 'vline', x: 258, y: 62, h: 110 },
    w: { shape: 'bar', x: 72, y: 100, w: 4, h: 20, tone: 'accent' }, wt: TL(72, 128, '寫了 0 B', { tone: 'accent' }),
    f1: TL(20, 172, '往右：6 + 6 = 12', { size: 16 }), f2: TL(20, 204, '往左：12 − 6 = 6', { size: 16 }), ok: T(300, 188, '回到自己', { size: 16, tone: 'ok' }),
  },
  edges: {}, hidden: ['w', 'wt', 'f1', 'f2', 'ok'],
  steps: [
    { say: '借 40 B 拿到的 chunk 湊成整數單位，實際有 44 B 可寫。右邊緊接著 chunk 12 的表頭。', hot: ['d1', 'd2'] },
    { say: '寫滿 44 B。還在自己的範圍內，沒有碰到別人。', show: ['w', 'wt'], hot: ['w'], set: { w: { w: 182 }, wt: { label: '寫了 44 B' } } },
    { say: '歸還時檢查：往右走一步到 12，再往左走一步，回到 6。通過。', line: 1, show: ['f1', 'f2', 'ok'], hot: ['f2', 'ok'] },
    { say: '換成寫 45 B。第 45 個落在 chunk 12 記的「左鄰大小」上，6 變成 1。當下沒有人發現。', hide: ['f1', 'f2', 'ok'], hot: ['l12'], set: { w: { w: 204 }, wt: { label: '寫了 45 B' }, l12: { label: '1', tone: 'red' } } },
    { say: '歸還了。往右還是到 12，往左卻變成 12 − 1 = 11，不是 6。', line: 1, show: ['f1', 'f2'], hot: ['f2'], set: { f2: { label: '往左：12 − 1 = 11', tone: 'red' } } },
    { say: '走不回自己，表示表頭被蓋掉了。核心呼叫 k_panic() 停住。', line: 2, show: ['ok'], hot: ['ok'], set: { ok: { label: 'k_panic()', tone: 'red' } } },
  ],
};

P.chapter({ series: __dirname + '/series.json', n: 5 })
  .recall('上回說到，空 chunk 依大小掛在 bucket 上，<code>avail_buckets</code> 記哪組非空。歸還 A、C 之後，借 60 B 需要 8 單位，卻只有 6 單位和 1 單位的空 chunk。')

  // ── 1 ────────────────────────────────────────────────
  .section('拿到太大的塊，就把多的切下來', {
    goal: '只交出需要的單位數，剩下的馬上可以再借給別人。',
    problem: '<code>alloc_chunk</code> 給的 chunk 常常比需要的大，例如借 40 B（6 單位）卻拿到 25 單位。整塊交出去就浪費了 19 單位。' })
  .code({
    file: F.heapc, fn: 'void *sys_heap_alloc(struct sys_heap *heap, size_t bytes)', from: 'chunksz_t chunk_sz = bytes_to_chunksz(h, bytes, 0);', to: 'set_chunk_used(h, c, true);',
    focus: {
      sz: { has: 'chunksz_t chunk_sz = bytes_to_chunksz(h, bytes, 0);', refs: ['wr-s6'] },
      sp: { has: 'split_chunks(h, c, c + chunk_sz);', refs: ['wr-c6', 'wr-c12'] },
      add: { has: 'free_list_add(h, c + chunk_sz);', refs: ['wr-c12'] },
      used: { has: 'set_chunk_used(h, c, true);', refs: ['wr-c6'] },
    },
  })
  .p('<code>bytes_to_chunksz</code> 把位元組數加上 4 B 表頭，再往上湊成單位數：40 B 是 6 單位，60 B 是 8 單位。', { cite: [F.heaph, 'static ALWAYS_INLINE chunksz_t bytes_to_chunksz'] })
  .p('切開只是改表頭的四個數字，資料完全沒有搬動：')
  .code({
    file: F.heapc, fn: 'static void split_chunks(struct z_heap *h, chunkid_t lc, chunkid_t rc)', title: 'split_chunks（節錄）', from: 'chunksz_t sz0 = chunk_size(h, lc);',
    focus: {
      a: { has: 'set_chunk_size(h, lc, lsz);', refs: ['wr-s6'] },
      b: { has: 'set_chunk_size(h, rc, rsz);', refs: ['wr-s12'] },
      c: { has: 'set_left_chunk_size(h, rc, lsz);', refs: ['wr-l12'] },
      d: { has: 'set_left_chunk_size(h, right_chunk(h, rc), rsz);', refs: ['wr-lend'] },
    },
  })
  .p('下圖是第一次借 40 B。比較上下兩排，找出四個改過的數字：')
  .fig(WR)
  .p('改了兩段各自的大小，和它們右邊鄰居記的左鄰大小。切完之後 chunk 6 標成使用中，交給使用者；chunk 12（19 單位）加回 bucket 4。')
  .conclude('sys_heap_alloc 把多出來的尾端切成新的空 chunk，掛回它大小對應的 bucket。',
    { proof: 'GDB step 1：<code>[c6 size=6 used=1] [c12 size=19 used=0 left=6]</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('歸還時馬上和鄰居合併', {
    goal: '相鄰的空 chunk 永遠不會並存。',
    problem: 'A、C 已經空著，中間夾著使用中的 B。現在 B 也要還。如果只把 B 標成空的，三段 6 單位並排，仍然放不下 8 單位。' })
  .code({
    file: F.heapc, fn: 'static void free_chunk(struct z_heap *h, chunkid_t c)', title: 'free_chunk（節錄）', from: 'chunkid_t rc = right_chunk(h, c);',
    skip: [['} else if (SYS_HEAP_HARDENING_FULL) {', 'verify_chunk_canary(h, lc, chunk_mem(h, lc));'], ['if (SYS_HEAP_HARDENING_FULL) {', 'poison_chunk_canary(h, c);', 214]],
    focus: {
      r: { has: 'if (!chunk_used(h, rc)) {', state: 'mg:併右邊' },
      rm: { has: 'free_list_remove(h, rc);' },
      l: { has: 'if (!chunk_used(h, lc)) {', state: 'mg:併左邊' },
      ml: { has: 'merge_chunks(h, lc, c);', state: 'mg:併左邊' },
      add: { has: 'free_list_add(h, c);', state: 'mg:併左邊' },
    },
    note: '<code>free_chunk_check</code> 和 <code>FULL</code> 等級的檢查在本章的設定下不起作用。',
  })
  .p('順序是：先看右邊、再看左邊。鄰居是空的，就<b>先從它的 bucket 拿掉</b>（大小要變了，原本那組不再適用），再合併。最後把合併好的結果放進新大小的 bucket，只放一次。')
  .code({
    file: F.heapc, fn: 'static void merge_chunks(struct z_heap *h, chunkid_t lc, chunkid_t rc)',
    focus: {
      s: { has: 'set_chunk_size(h, lc, newsz);' },
      l: { has: 'set_left_chunk_size(h, right_chunk(h, rc), newsz);' },
    },
  })
  .p('合併更簡單：左邊那塊的大小改成兩者之和，再讓右邊的鄰居知道新的 <code>LEFT_SIZE</code>。被併掉的表頭變成普通的資料，正常使用時沒有人會再讀它。')
  .fig({
    type: 'memory', id: 'mg', title: '歸還 B（chunk 12）',
    states: [
      g('mg', '歸還前', [H, ['a', 6, 0, '空'], ['b', 6, 1, 'B'], ['c', 6, 0, '空'], ['d', 6, 1, 'D'], TAIL], '歸還前。avail = 0x05。'),
      g('mg', '併右邊', [H, ['a', 6, 0, '空'], ['b', 12, 0, 'B + C'], ['d', 6, 1, 'D'], TAIL], '右邊的 C 是空的：併進來，chunk 12 變 12 單位。'),
      g('mg', '併左邊', [H, ['a', 18, 0, 'A + B + C'], ['d', 6, 1, 'D'], TAIL], '左邊的 A 是空的：整段併到 chunk 6，18 單位，掛到 bucket 4。avail = 0x11。'),
    ],
    caption: 'D 的 LEFT_SIZE 由 6 改成 18。兩次合併都只改表頭。',
    walk: WALK,
  })
  .conclude('free_chunk 先併右邊、再併左邊，併完才掛回一個 bucket，所以不會有兩個相鄰的空 chunk。',
    { proof: 'GDB step 6：<code>[c6 size=18 used=0] [c24 size=6 used=1 left=18]</code>，<code>free=144</code>、<code>avail=0x11</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('歸還前先檢查是不是弄壞了', {
    goal: '知道預設開著的兩項檢查能抓到哪兩種錯誤。',
    problem: '表頭和使用者資料緊緊相鄰。程式多寫幾個位元組，就會蓋掉右邊 chunk 的表頭；同一塊還兩次，會讓它被掛進串列兩次。這些錯誤如果不當場抓到，之後會在完全無關的地方爆炸。' })
  .code({
    file: F.heapc, fn: 'void sys_heap_free(struct sys_heap *heap, void *mem)', title: 'sys_heap_free（節錄：BASIC 等級會執行的檢查）',
    from: 'if (SYS_HEAP_HARDENING_BASIC && !chunk_used(h, c)) {', to: '}', toNear: 336,
    focus: { d: { has: 'if (SYS_HEAP_HARDENING_BASIC && !chunk_used(h, c)) {', refs: ['ck-d'] } },
    skip: [['IF_ENABLED(CONFIG_SYS_HEAP_RELEASE_HOOK,', '*/']],
  })
  .p('第二項檢查是 <code>left_chunk(h, right_chunk(h, c)) != c</code>：往右走一步、再往左走回來，應該回到自己。右邊那塊的 <code>LEFT_SIZE</code> 正好緊接在自己 chunk 的後面，寫超出 chunk 就先蓋到它。注意 chunk 會湊成 8 B 的倍數：借 40 B 實際有 44 B 可寫，第 41～44 個位元組蓋不到任何表頭，這項檢查不會有反應；第 45 個才會蓋到。檢查也只在歸還時做，不是寫壞的當下。', { cite: [F.heapc, 'left_chunk(h, right_chunk(h, c)) != c) {', 333] })
  .p('下圖比較寫 44 B 和寫 45 B。看第 45 個位元組落在哪一格：')
  .fig(OV)
  .p('兩項檢查各抓一種錯誤，整理如下：')
  .fig({
    type: 'table', id: 'ck', title: 'CONFIG_SYS_HEAP_HARDENING_BASIC（本章的設定）',
    cols: ['錯誤', '怎麼發現', '結果'],
    rows: [
      { id: 'ck-d', cells: ['同一塊還兩次', '使用中旗標已經是 0', '<code>k_panic()</code>'] },
      { id: 'ck-o', cells: ['寫超出 chunk 的結尾（借 40 B：第 45 個位元組起）', '歸還時，右鄰的 <code>LEFT_SIZE</code> 對不上', '<code>k_panic()</code>'] },
    ],
    caption: '不是所有錯誤都抓得到，例如寫壞的值剛好沒有改到大小。',
  })
  .aside('如果 B 已經被合併到左邊的 chunk，再歸還一次時，舊表頭的位置仍留著舊資料，旗標是 0 才抓得到；若那段記憶體已經重新借出並覆寫，檢查結果就不可預期。未確認：在 GDB 重複呼叫 <code>sys_heap_free</code> 可以觀察。', { kind: 'deep', title: '進階（可跳過）：重複歸還不保證抓得到' })
  .conclude('歸還時檢查使用中旗標和右鄰的 LEFT_SIZE，分別抓重複歸還和寫超出 chunk 結尾。',
    { proof: '<code>.config</code> 的 <code>CONFIG_SYS_HEAP_HARDENING_LEVEL=1</code>。在 QEMU 實測：借 40 B 後寫 44 B 再歸還，正常；寫 45 B 再歸還，序列埠出現 <code>ZEPHYR FATAL ERROR 4: Kernel panic</code>。', cite: [F.heaph, '#define SYS_HEAP_HARDENING_BASIC'] })

  .verify('<p>合併之後再借 60 B（<code>verify/ch09-frag.gdb</code> step 7）：</p><ol><li><code>[c6 size=8 used=1] [c14 size=10 used=0 left=8]</code>：18 單位切成 8 和 10。</li><li><code>buckets=30,0,0,14,0</code>、<code>avail=0x9</code>。</li><li>回傳的位址在 <code>heap_mem + 52</code>，就是原本 A 的位置。</li></ol>')
  .next('到這裡的 <code>sys_heap</code> 沒有鎖，要不到就只回傳 NULL。下一回看核心的 <code>k_heap</code> 在外面加了什麼。')
  .emit();
