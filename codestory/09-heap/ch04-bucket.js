// 第 4 回：不走訪整個 heap，也找得到
const { P, F, r, T, TL, B } = require('./common.js');

const RING = {
  type: 'tree', id: 'ring', title: 'bucket 只存一個編號，其餘的編號寫在空 chunk 裡',
  alt: 'heap_mem 裡 chunk 6 和 18 空著，bucket 2 指向 chunk 6，chunk 6 和 18 互相指著；bucket 0 指向 chunk 30',
  width: 390, height: 268,
  legend: 'A、C 歸還後的實測值。上排是同一個 heap_mem，寬度按比例；空的 chunk 往下移只是示意。chunk 18 指回 6 的箭頭、chunk 30（next 是自己）和 FREE_PREV 都省略。',
  items: {
    m: TL(8, 12, 'heap_mem（管理資料省略）', { size: 13 }),
    b: B(146, 44, 84, 40, 'B'), d: B(314, 44, 84, 40, 'D'),
    c6: B(62, 112, 84, 46, 'chunk 6', { sub: 'next 18', tone: 'ok' }), c18: B(230, 112, 84, 46, 'chunk 18', { sub: 'next 6', tone: 'ok' }), c30: B(363, 112, 14, 46, '', { tone: 'ok' }),
    t30: T(350, 76, 'chunk 30', { size: 13 }),
    k4: B(43, 222, 70, 46, '空', { sub: 'bucket 4', tone: 'mute' }), k3: B(119, 222, 70, 46, '空', { sub: 'bucket 3', tone: 'mute' }),
    k2: B(195, 222, 70, 46, '6', { sub: 'bucket 2', tone: 'accent' }), k1: B(271, 222, 70, 46, '空', { sub: 'bucket 1', tone: 'mute' }), k0: B(347, 222, 70, 46, '30', { sub: 'bucket 0', tone: 'accent' }),
    kt: TL(8, 180, '5 個 bucket', { size: 13 }),
  },
  edges: { 'e2': { from: 'k2', to: 'c6' }, 'e0': { from: 'k0', to: 'c30' }, 'n': { from: 'c6', to: 'c18', label: 'next' } },
  hot: ['n'],
};
const X = [100, 164, 228, 292, 356];   // bit 4 … bit 0
const SRCH = {
  type: 'anim', id: 'srch', title: '看一組、算一次，就知道借不借得到',
  alt: '第一次借 60 B：bucket 3 空，清掉 bit 0 到 3 後沒有剩；B 歸還後 bit 4 變成 1，第二次直接拿到 chunk 6',
  width: 390, height: 262,
  legend: 'avail 和 chunk 是實測值，c6 是 chunk 6。bucket 3 裡有 chunk 時會先試最多 3 個，圖和程式碼都省略。程式碼也省略了檢查和取下 chunk 的幾行。',
  code: { cite: 'zephyr/lib/heap/heap.c', lines: ['int bi = bucket_idx(h, sz);', 'struct z_heap_bucket *b = &h->buckets[bi];', 'uint32_t bmask = h->avail_buckets & ~BIT_MASK(bi + 1);', 'if (bmask != 0U) {', '\tint minbucket = __builtin_ctz(bmask);', '\tchunkid_t c = h->buckets[minbucket].next;', '\treturn c;', '}', 'return 0;'] },
  items: {
    l0: TL(4, 20, 'bucket'), l1: TL(4, 42, '單位數', { size: 13 }), l2: TL(4, 76, 'avail'), l3: TL(4, 118, 'bmask'), l4: TL(4, 176, '空 chunk', { size: 13 }),
    ...Object.fromEntries(X.flatMap((x, i) => [[`g${4 - i}`, T(x, 20, String(4 - i), { size: 16 })], [`r${4 - i}`, T(x, 42, ['16～31', '8～15', '4～7', '2～3', '1'][i], { size: 13 })],
      [`a${4 - i}`, B(x, 76, 40, 30, '00101'[i], { tone: '00101'[i] === '1' ? 'accent' : 'plain' })], [`m${4 - i}`, B(x, 118, 40, 30, '0', { tone: i ? 'mute' : 'plain' })]])),
    c6: B(228, 176, 60, 46, 'c6', { sub: '6 單位', tone: 'ok' }), c18: B(228, 228, 60, 46, 'c18', { sub: '6 單位', tone: 'ok' }), c30: B(356, 176, 60, 46, 'c30', { sub: '1 單位', tone: 'ok' }),
  },
  edges: {}, hidden: ['l3', 'm4', 'm3', 'm2', 'm1', 'm0'],
  steps: [
    { say: 'B 還在用。借 60 B 需要 8 單位，屬於 bucket 3。', line: 0, hot: ['g3', 'r3'] },
    { say: '先看 bucket 3 這一組：空的，沒有 chunk 可以試。', line: 1, hot: ['a3'] },
    { say: '接著只想知道更大的組有沒有貨，所以把 bit 0～3 清成 0（虛線），結果叫 bmask。', line: 2, show: ['l3', 'm4', 'm3', 'm2', 'm1', 'm0'], hot: ['m3', 'm2', 'm1', 'm0'] },
    { say: 'bmask 是 0，表示更大的組都沒有貨，直接回傳 0。c6 和 c18 連看都沒看。', line: 8, set: { m4: { tone: 'red' } }, hot: ['m4'] },
    { say: '後來 B 也歸還，三塊併成 18 單位的 c6，換到 bucket 4。avail 跟著改。', hide: ['l3', 'm4', 'm3', 'm2', 'm1', 'm0', 'c18'], hot: ['c6', 'a4', 'a2'],
      set: { c6: { x: 100, sub: '18 單位' }, a4: { label: '1', tone: 'accent' }, a2: { label: '0', tone: 'plain' }, m4: { label: '1', tone: 'accent' } } },
    { say: '再借一次 60 B。bucket 3 還是空的，一樣清掉 bit 0～3。這次 bit 4 留了下來。', line: 2, show: ['l3', 'm4', 'm3', 'm2', 'm1', 'm0'], hot: ['m4'] },
    { say: '最右邊的 1 在 bit 4，直接拿 bucket 4 的第一個 chunk，就是 c6。', line: 4, hot: ['g4', 'c6'] },
  ],
};

P.chapter({ series: __dirname + '/series.json', n: 4 })
  .recall('上回說到，<code>sys_heap</code> 把陣列切成一個個帶表頭的 chunk，從任何一個 chunk 都能找到左右鄰居。現在的問題是：要借空間時，怎麼找到夠大的空 chunk。')

  // ── 1 ────────────────────────────────────────────────
  .section('把空 chunk 依大小分組', {
    goal: '要找某個大小時，只看可能裝得下的那幾組。',
    problem: '空 chunk 有大有小，散在陣列各處。如果全部串成一條，找一塊夠大的可能要走完整條，花的時間跟碎片數量成正比。即時系統需要能說出「最慢要多久」。' })
  .p('<code>sys_heap</code> 準備好幾條串列，每條只收某個大小範圍的空 chunk。一條叫一個 <b>bucket</b>（桶子），範圍是 2 的次方：')
  .code({
    file: F.heaph, fn: 'static inline int bucket_idx(struct z_heap *h, chunksz_t sz)',
    focus: {
      u: { has: 'unsigned int usable_sz = sz - min_chunk_size(h) + 1;' },
      c: { has: 'return 31 - __builtin_clz(usable_sz);', refs: ['t-2'] },
    },
  })
  .p('<code>__builtin_clz</code> 是編譯器提供的功能：數一個 32 位元整數從最高位起有幾個 0。<code>31 − clz</code> 就是「最高那個 1 在第幾位」。本章的 heap 最小 chunk 是 1 單位，所以 <code>usable_sz</code> 就等於 <code>sz</code>。')
  .fig({
    type: 'table', id: 't', title: '256 B heap 的 5 個 bucket（單位 = 8 B）',
    cols: ['bucket', '收幾單位的 chunk', '例子'],
    rows: [
      { id: 't-0', cells: ['0', '1', '最後剩下的 8 B'] },
      { id: 't-1', cells: ['1', '2～3', ''] },
      { id: 't-2', cells: ['2', '4～7', '借 40 B 需要 6 單位'], cls: 'hot' },
      { id: 't-3', cells: ['3', '8～15', '借 60 B 需要 8 單位'] },
      { id: 't-4', cells: ['4', '16～31', '一開始的 25 單位大塊'] },
    ],
    caption: '整個 heap 只有 31 單位，所以 5 組就夠了。',
  })
  .p('每個 bucket 只存一個編號：這條串列的第一個 chunk。串列本身是雙向的環，指標就放在上一回看到的 <code>FREE_PREV</code>、<code>FREE_NEXT</code> 兩格。新的 chunk 插在 <code>next</code> 的前面，也就是環的尾端。', { cite: [F.heapc, '/* Insert before (!) the "next" pointer */'] })
  .p('下圖是範例還掉 A、C 之後的樣子。從 bucket 2 出發，順著箭頭走：')
  .fig(RING)
  .p('bucket 只給了第一個編號 6。chunk 6 裡寫著下一個是 18，chunk 18 又寫回 6，繞成一圈。chunk 本身都還在原來的位址。')
  .conclude('空 chunk 依大小的 2 次方分到不同 bucket，每個 bucket 是一條由空 chunk 自己組成的環。',
    { proof: 'GDB：初始化後 <code>buckets=0,0,0,0,6</code>；還掉 A、C 後是 <code>30,0,6,0,0</code>，chunk 6 的 <code>next=18</code>（<code>verify/ch09-frag.gdb</code> step 0、4）' })

  // ── 2 ────────────────────────────────────────────────
  .section('用一個整數記住哪組有貨', {
    goal: '不必逐一打開 bucket，就知道哪些非空。',
    problem: '大的 heap 有十幾個 bucket。要找「第一個有東西、而且夠大的組」，一組一組檢查雖然有上限，但每次都要讀記憶體。' })
  .p('<code>struct z_heap</code> 裡的 <code>avail_buckets</code> 是一個 <b>bitmask</b>：把整數的每個位元當成一個開關。第 <code>i</code> 位是 1，代表 bucket <code>i</code> 至少有一個 chunk。加入和移除串列時順手維護：')
  .code({
    file: F.heapc, fn: 'static void free_list_add_bidx(struct z_heap *h, chunkid_t c, int bidx)', title: 'free_list_add_bidx（節錄：串列原本是空的）',
    from: 'if (b->next == 0U) {', to: 'set_next_free_chunk(h, c, c);',
    focus: {
      s: { has: 'h->avail_buckets |= BIT(bidx);', refs: ['m-2'] },
      n: { has: 'b->next = c;' },
    },
  })
  .code({
    file: F.heapc, fn: 'static void free_list_remove_bidx(struct z_heap *h, chunkid_t c, int bidx)', title: 'free_list_remove_bidx（節錄：拿走最後一個）',
    from: 'if (next_free_chunk(h, c) == c) {', to: 'b->next = 0;',
    focus: { c: { has: 'h->avail_buckets &= ~BIT(bidx);' } },
  })
  .p('<code>BIT(i)</code> 是「只有第 i 位是 1 的整數」。<code>|=</code> 把那一位打開，<code>&amp;= ~</code> 把它關掉。')
  .fig({
    type: 'table', id: 'm', title: '範例中 avail_buckets 的值',
    cols: ['時刻', 'avail_buckets', '二進位（bit4…bit0）', '非空的 bucket'],
    rows: [
      { id: 'm-0', cells: ['初始化', '<code>0x10</code>', '<code>10000</code>', '4（大塊）'] },
      { id: 'm-1', cells: ['借了 A～D', '<code>0x01</code>', '<code>00001</code>', '0（剩 1 單位）'] },
      { id: 'm-2', cells: ['還掉 A、C', '<code>0x05</code>', '<code>00101</code>', '0、2'], cls: 'hot' },
      { id: 'm-3', cells: ['再還掉 B', '<code>0x11</code>', '<code>10001</code>', '0、4'] },
    ],
  })
  .conclude('avail_buckets 的第 i 位代表 bucket i 非空，加入第一個時打開，拿走最後一個時關掉。',
    { proof: 'GDB 四個時刻：<code>0x10</code>、<code>0x1</code>、<code>0x5</code>、<code>0x11</code>（step 0、2、4、6）' })

  // ── 3 ────────────────────────────────────────────────
  .section('在固定步數內回答有或沒有', {
    goal: '看懂 alloc_chunk 的兩段搜尋，以及為什麼借 60 B 失敗。',
    problem: '需要 <code>sz</code> 單位。同一組的 chunk 不一定夠大（6 和 4 都在 bucket 2）；更大的組一定夠大，但直接拿大塊來切會讓大塊越來越少。要怎麼兼顧又不走完整條串列？' })
  .code({
    file: F.heapc, fn: 'static chunkid_t alloc_chunk(struct z_heap *h, chunksz_t sz)', title: 'alloc_chunk（節錄）',
    from: 'int bi = bucket_idx(h, sz);', to: 'return 0;',
    skip: [['/* First try a bounded count', '*/'], ['/* Otherwise pick the smallest', '*/']],
    focus: {
      first: { has: 'int i = CONFIG_SYS_HEAP_ALLOC_LOOPS;', refs: ['srch-a3'] },
      rot: { has: 'b->next = next_free_chunk(h, c);', refs: ['srch-a3'] },
      mask: { has: 'uint32_t bmask = h->avail_buckets & ~BIT_MASK(bi + 1);', refs: ['srch-m3', 'srch-m2', 'srch-m1', 'srch-m0'] },
      ctz: { has: 'int minbucket = __builtin_ctz(bmask);', refs: ['srch-m4'] },
      fail: { has: 'return 0;', refs: ['srch-m4'] },
    },
  })
  .p(`第一段：在大小剛好的那組裡最多試 <code>CONFIG_SYS_HEAP_ALLOC_LOOPS</code> 次（本章是 3）。不合的就把 <code>next</code> 往後移一格，下次從別的開始。第二段：${r('srch-m3', '用 <code>~BIT_MASK(bi + 1)</code> 把第 bi 位和以下全部清掉')}，剩下的位元都是「保證夠大」的組；${r('srch-m4', '<code>__builtin_ctz</code> 數尾端的 0')}，得到其中最小的一組。`)
  .p('兩段都有固定上限：最多 3 次比較，加上一次位元運算。這就是「有限時間」的意思，跟碎片有多少無關。', { cite: [F.sysh, 'All operations'] })
  .p('下圖是範例的兩次借 60 B。第一次 A、C 已經歸還、B 還在用；第二次 B 也歸還了。看它每次動了幾格：')
  .fig(SRCH)
  .p('第一次的計算是 <code>0x05 &amp; ~0x0F = 0</code>，所以 <code>sys_heap_alloc</code> 回傳 NULL。第二次是 <code>0x11 &amp; ~0x0F = 0x10</code>，<code>ctz</code> 得 4。兩次都沒有走訪 chunk。')
  .p('對照第一次借 40 B：<code>avail = 0x10</code>、<code>sz = 6</code>、<code>bi = 2</code>。bucket 2 空著，清掉 bit0～bit2 後剩 <code>0x10</code>，<code>ctz</code> 得 4，拿走那個大塊。大塊比需要的大，剩下的部分下一回處理。')
  .aside('第一段只試幾個，有可能漏掉同一組裡其實夠大的 chunk，改拿更大的塊；如果沒有更大的組，即使那個夠大的 chunk 存在也會回報失敗。把 <code>CONFIG_SYS_HEAP_ALLOC_LOOPS</code> 調大可以減少這種情況，代價是最壞時間變長。', { kind: 'deep', title: '進階（可跳過）：只試 3 次的代價' })
  .conclude('alloc_chunk 先在剛好的 bucket 有限次試找，再用 bitmask 直接跳到最小的「保證夠大」組；都沒有就失敗。',
    { proof: 'GDB：停在 <code>alloc_chunk</code>，<code>sz=8 avail=0x5 b3.next=0</code>，回傳 <code>0</code>；第一次借 40 B 是 <code>sz=6 avail=0x10</code>（<code>verify/ch09-bucket.gdb</code>）' })

  .verify('<p><code>verify/ch09-bucket.gdb</code> 停在 <code>alloc_chunk</code> 三次：</p><ol><li>第一次借 40 B：<code>sz=6 avail=0x10</code>。</li><li>借 60 B 失敗那次：<code>sz=8 avail=0x5</code>，回傳 0。</li><li>還掉 B 之後再借：<code>sz=8 avail=0x11 b4.next=6</code>，回傳 6。</li></ol>')
  .next('第 3 次之所以成功，是因為還掉 B 時，三塊相鄰的空間併成了一塊 18 單位的 chunk。下一回看切開和合併怎麼改表頭。')
  .emit();
