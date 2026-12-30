// 第 3 回：大小可變時，怎麼記帳
const { P, F, r, strip, T, TL, B } = require('./common.js');
const SAMPLE = 'zephyr/samples/basic/sys_heap/src/main.c';

const H = ['h', 6, 1, '管理資料'];

const K = {
  type: 'tree', id: 'k', title: '空 chunk 的資料區沒人用，拿來放串列編號',
  alt: '兩排格子上下對齊：使用中的 chunk 是左鄰大小、自己大小加旗標、使用者資料；空的 chunk 在同一個資料位置放前後兩個 chunk 的編號',
  width: 390, height: 250,
  legend: '上排是借出 A（40 B）之後的 chunk 6，數字是實測值，0x000d 是 6×2+1。右下虛線是其餘的空位。寬度不按比例，+4 是離 chunk 起點 4 B。',
  items: {
    p: T(204, 14, 'pa 指在這裡（+4）', { tone: 'accent' }), v: { shape: 'vline', x: 204, y: 128, h: 204, tone: 'accent' },
    n1: TL(8, 44, '使用中（A）'), hd: T(106, 116, '表頭 4 B', { size: 13 }),
    left: B(48, 80, 80, 46, '6', { sub: 'LEFT_SIZE' }), size: B(146, 80, 114, 46, '0x000d', { sub: 'SIZE_AND_USED' }), data: B(294, 80, 178, 46, '使用者資料', { sub: '44 B' }),
    n2: TL(8, 150, '空的 chunk'),
    l2: B(48, 186, 80, 46, '左鄰大小', { sub: 'LEFT_SIZE', tone: 'ok' }), s2: B(146, 186, 114, 46, '大小×2+0', { sub: 'SIZE_AND_USED', tone: 'ok' }),
    pr: B(245, 186, 80, 46, '編號', { sub: 'FREE_PREV', tone: 'ok' }), nx: B(326, 186, 80, 46, '編號', { sub: 'FREE_NEXT', tone: 'ok' }), rest: B(375, 186, 16, 46, '', { tone: 'mute' }),
    o0: T(18, 224, '+0', { size: 13 }), o2: T(100, 224, '+2', { size: 13 }), o4: T(218, 224, '+4', { size: 13 }), o6: T(297, 224, '+6', { size: 13 }), o8: T(376, 224, '+8', { size: 13 }),
  },
  edges: {}, hot: ['pr', 'nx'],
};
const NB = {
  type: 'anim', id: 'nb', title: '只有一個指標，也能算出自己和左右鄰居',
  alt: '從 pb 往回 4 B 到 chunk 12 的表頭，加自己的大小到 chunk 18，減左鄰大小到 chunk 6',
  width: 390, height: 240,
  legend: '「左」是左鄰的大小，不是編號。表頭數字是 A～D 都借出時的實測值；在這時歸還 B 是舉例。寬度不按比例，chunk 24 以後省略。',
  code: { cite: 'zephyr/lib/heap/heap.h', lines: ['return c + chunk_size(h, c);', 'return c - chunk_field(h, c, LEFT_SIZE);', 'return chunk_field(h, c, SIZE_AND_USED) & 1U;'] },
  items: {
    c6: B(71, 120, 122, 88, ''), c12: B(195, 120, 122, 88, ''), c18: B(319, 120, 122, 88, ''),
    h6: B(40, 120, 56, 80, ''), h12: B(164, 120, 56, 80, ''), h18: B(288, 120, 56, 80, ''),
    l6: T(40, 96, '左 6'), s6: T(40, 120, '大小 6'), u6: T(40, 144, '旗標 1'), l12: T(164, 96, '左 6'), s12: T(164, 120, '大小 6'), u12: T(164, 144, '旗標 1'), l18: T(288, 96, '左 6'), s18: T(288, 120, '大小 6'), u18: T(288, 144, '旗標 1'),
    dA: T(100, 120, 'A', { size: 16 }), dB: T(224, 120, 'B', { size: 16 }), dC: T(348, 120, 'C', { size: 16 }),
    n6: T(71, 178, 'chunk 6'), n12: T(195, 178, 'chunk 12'), n18: T(319, 178, 'chunk 18'),
    v: { shape: 'vline', x: 194, y: 56, h: 40, tone: 'accent' }, vt: T(194, 24, 'pb', { size: 16, tone: 'accent' }),
    f: T(195, 218, '離 heap_mem 開頭 100 B', { size: 16, tone: 'accent' }),
  },
  edges: {}, hidden: ['n6', 'n12', 'n18'],
  steps: [
    { say: 'sys_heap_free(pb) 只收到一個位址，沒有收到大小。pb 離 heap_mem 開頭 100 B。', hot: ['vt', 'f'] },
    { say: '往回 4 B 就是表頭。(100 − 4) ÷ 8 = 12，所以這是 chunk 12。', show: ['n12'], hot: ['h12', 'n12'],
      set: { v: { x: 137 }, vt: { x: 137, label: '表頭' }, f: { label: '(100 − 4) ÷ 8 = 12' } } },
    { say: '表頭寫著自己的大小是 6。往右 6 個單位，右邊鄰居是 chunk 18。', line: 0, show: ['n18'], hot: ['s12', 'n18'],
      set: { v: { x: 261 }, vt: { x: 261, label: '右鄰' }, f: { label: '12 + 6 = 18' } } },
    { say: '表頭也寫著左鄰的大小是 6。往左 6 個單位，左邊鄰居是 chunk 6。', line: 1, show: ['n6'], hot: ['l12', 'n6'],
      set: { v: { x: 13 }, vt: { x: 20, label: '左鄰' }, f: { label: '12 − 6 = 6' } } },
    { say: '到了鄰居的表頭，再看一個位元就知道它有沒有人用。這裡 A 和 C 都還在用。', line: 2, hide: ['v', 'vt'], hot: ['u6', 'u18'],
      set: { f: { label: '兩邊的旗標都是 1' } } },
  ],
};

P.chapter({ series: __dirname + '/series.json', n: 3 })
  .recall('上回說到，<code>k_mem_slab</code> 把記憶體切成同樣大小的格子，借和還都只改串列頭，但大小不能選。現在回到可以借任意大小的 <code>sys_heap</code>。')

  // ── 1 ────────────────────────────────────────────────
  .section('把一個普通陣列變成 heap', {
    goal: '知道 sys_heap 自己的資料放在哪裡。',
    problem: '使用者只給一塊位元組陣列和它的大小。「哪裡空著、哪裡借出去了」這些資料要存在某個地方，但 heap 不能再跟別人借記憶體。' })
  .p('Zephyr 的現成範例 <code>samples/basic/sys_heap</code>（<code>B2</code>）是最短的用法：')
  .code({
    file: SAMPLE, fn: 'int main(void)', from: 'sys_heap_init(&heap, heap_mem, HEAP_SIZE);', to: 'sys_heap_free(&heap, p);',
    skip: [28, 31, 34].map(n => ['print_sys_memory_stats(&heap);', 'print_sys_memory_stats(&heap);', n, n]),
    note: '<code>HEAP_SIZE</code> 是 256。<code>realloc</code> 是「把借到的這塊改成別的大小」。',
  })
  .p('<code>struct sys_heap</code> 本身幾乎是空的：真正有用的只有一個指向陣列內部的指標。整個 heap 的管理資料（<code>struct z_heap</code>）就<b>放在陣列的最前面</b>。每塊空間自己的大小和「有沒有借出去」不在這裡，而是寫在那塊空間的開頭（本回第 3 節）。', { cite: [F.heaph, 'SIZE_AND_USED: the total size (including header) of the chunk in'] })
  .code({
    file: F.sysh, fn: 'struct sys_heap {',
    focus: { h: { has: 'struct z_heap *heap;', refs: ['z-h'] } },
    note: '<code>init_mem</code>、<code>init_bytes</code> 只給靜態宣告暫存參數用（第 6 回）。',
  })
  .code({
    file: F.heaph, fn: 'struct z_heap {',
    focus: {
      e: { has: 'chunkid_t end_chunk;', refs: ['z-e'] },
      a: { has: 'uint32_t avail_buckets;', refs: ['z-a'] },
      s: { has: '#ifdef CONFIG_SYS_HEAP_RUNTIME_STATS', refs: ['z-s'] },
      b: { has: 'struct z_heap_bucket buckets[];', refs: ['z-b'] },
    },
  })
  .fig({
    type: 'struct', id: 'z', name: 'heap_mem 開頭的 struct z_heap（heap 大小 256 B）',
    fields: [
      { id: 'z-h', name: 'chunk0_hdr[2]', type: '8 B', val: '表頭', note: '讓管理資料本身看起來像一個 chunk' },
      { id: 'z-e', name: 'end_chunk', type: '4 B', val: '31', note: '陣列共 31 單位', cls: 'hot' },
      { id: 'z-a', name: 'avail_buckets', type: '4 B', val: '0x10', note: '第 4 回' },
      { id: 'z-s', name: 'free / allocated / max', type: '12 B', val: '196 / 0 / 0', note: '統計，開了 RUNTIME_STATS 才有' },
      { id: 'z-b', name: 'buckets[5]', type: '20 B', val: '…', note: '第 4 回' },
    ],
    caption: '共 48 B。buckets 的個數由 heap 大小決定，所以 <code>sizeof(struct z_heap)</code> 不含它：28 B，再加 5 個 bucket 的 20 B。',
  })
  .conclude('sys_heap 把管理用的 struct z_heap 放在使用者陣列的最前面，外面的 struct sys_heap 只留一個指標指過去。',
    { proof: 'GDB：<code>&heap_mem</code> 和 <code>lab_sys_heap.heap</code> 同為 <code>0x20000250</code>，<code>sizeof(struct z_heap)=28</code>（<code>verify/ch09-frag.gdb</code>）' })

  // ── 2 ────────────────────────────────────────────────
  .section('用 8 個位元組當一格', {
    goal: '知道 chunk 是什麼，以及初始化後陣列裡有哪三段。',
    problem: '如果用位元組記每段的位置和長度，要用比較大的整數，也會出現歪掉的位址。需要一個固定的小單位，並且讓整個陣列從頭到尾都分得清楚誰是誰。' })
  .p('<code>sys_heap</code> 把陣列切成 8 B 的<b>單位</b>（<code>CHUNK_UNIT</code>）。連續幾個單位組成一段，叫做 <b>chunk</b>。chunk 用它起點的單位編號當名字（<code>chunkid_t</code>），所以第 6 號 chunk 從陣列的第 48 個位元組開始。', { cite: [F.heaph, '#define CHUNK_UNIT 8U'] })
  .code({
    file: F.heapc, fn: 'void sys_heap_init(struct sys_heap *heap, void *mem, size_t bytes)', title: 'sys_heap_init（節錄）', from: 'int nb_buckets = bucket_idx(h, heap_sz) + 1;', to: 'free_list_add(h, chunk0_size);',
    skip: [['if (chunk0_size + min_chunk_size(h) > heap_sz) {', 'h->avail_buckets = 0;'], ['#ifdef CONFIG_SYS_HEAP_RUNTIME_STATS', '/* chunk containing our struct z_heap */'], ['if (SYS_HEAP_HARDENING_FULL) {', '}']],
    focus: {
      c0: { has: 'set_chunk_size(h, 0, chunk0_size);', refs: ['i-h'] },
      fr: { has: 'set_chunk_size(h, chunk0_size, heap_sz - chunk0_size);', refs: ['i-big'] },
      end: { has: 'set_chunk_size(h, heap_sz, 0);', refs: ['i-end'] },
      add: { has: 'free_list_add(h, chunk0_size);', refs: ['i-big'] },
    },
  })
  .p(`初始化做出三段：${r('i-h', '第 0 號')}裝管理資料，標成使用中；${r('i-big', '一塊大的空 chunk')}；陣列尾端一個大小為 0、標成使用中的${r('i-end', '結尾記號')}。頭尾兩個「使用中」的好處在第 5 回：合併時往左右看，永遠不會看到陣列外面。`)
  .fig({
    type: 'memory', id: 'i', title: '256 B 的 heap，初始化後',
    regions: [
      { id: 'i-h', label: 'chunk 0', sub: '6 單位 · 48 B', w: 6, cls: 'info' },
      { id: 'i-big', label: 'chunk 6（空）', sub: '25 單位 · 200 B', w: 25, cls: 'free' },
      { id: 'i-end', label: '結尾', sub: '4 B', w: 3, cls: 'info' },
      { id: 'i-x', label: '用不到', sub: '4 B', w: 3, cls: 'dim' },
    ],
    caption: '48 + 200 + 4 = 252 B。剩下 4 B 湊不成一個單位。空 chunk 扣掉 4 B 表頭，能給使用者 196 B。',
  })
  .aside('結尾記號只需要表頭，所以先扣掉 4 B 再把長度往下捨入到 8 的倍數：(256 − 4) 捨入成 248 B，也就是 31 單位。', { kind: 'deep', title: '進階（可跳過）：31 是怎麼來的' })
  .conclude('初始化後是三段：48 B 的管理 chunk、200 B 的空 chunk、結尾記號，使用者最多能拿 196 B。',
    { proof: '<code>B2</code> 序列埠 <code>allocated 0, free 196</code>；GDB <code>end_chunk=31</code>、<code>[c0 size=6 used=1] [c6 size=25 used=0]</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('讓每一段都能自我介紹', {
    goal: '只拿到一個使用者指標，就能知道這段多大、左鄰右舍在哪。',
    problem: '<code>sys_heap_free(p)</code> 只給指標，沒有給大小。合併時還要知道左右兩邊是誰。這些資訊必須能從 <code>p</code> 直接算出來。' })
  .p('每個 chunk 的開頭有<b>表頭</b>（header）。本章的設定只支援小型 heap（<code>CONFIG_SYS_HEAP_SMALL_ONLY=y</code>），表頭是兩個 16 位元的數字，共 4 B：左邊鄰居的大小，以及自己的大小和「使用中」旗標。空的 chunk 另外用緊接著的 4 B 存串列指標。', { cite: [F.heaph, 'SIZE_AND_USED: the total size (including header) of the chunk in'] })
  .code({
    file: F.heaph, fn: 'static inline bool chunk_used(struct z_heap *h, chunkid_t c)',
    focus: { u: { has: 'return chunk_field(h, c, SIZE_AND_USED) & 1U;', refs: ['k-size'] } },
  })
  .code({
    file: F.heaph, fn: 'static inline chunkid_t left_chunk(struct z_heap *h, chunkid_t c)', end: 'return c + chunk_size(h, c);',
    title: '找左右鄰居（節錄）',
    focus: {
      l: { has: 'return c - chunk_field(h, c, LEFT_SIZE);', refs: ['k-left'] },
      rr: { has: 'return c + chunk_size(h, c);', refs: ['k-size'] },
    },
  })
  .p(`大小和旗標擠在同一個數字裡：<b>最低位元</b>是使用中旗標，其餘位元是大小（所以寫入時左移一位）。${r('k-size', '往右')}是自己的編號加自己的大小；${r('k-left', '往左')}是減掉左鄰居的大小。兩個方向都只要一次加減。`)
  .p('下圖把使用中和空的 chunk 上下對齊。看虛線右邊，同一個位置放的東西不一樣：')
  .fig(K)
  .p('借出時，左邊的 chunk 0 佔 6 單位，所以 <code>LEFT_SIZE</code> 是 6；<code>0x000d</code> 是大小 6、旗標 1（6×2+1）。串列編號佔的是空 chunk 裡沒人用的位置，借出去之後就變成使用者的資料。和上一回的 free list 是同一招，下一回會用到。')
  .p(`所以使用者拿到的指標是 chunk 起點再往後 4 B。範例的 <code>a</code> 在 <code>heap_mem + 52</code>，也就是 6 × 8 + 4。反過來，<code>sys_heap_free</code> 把指標減 4 再除以 8，就得到編號 6。`, { cite: [F.heapc, 'return (mem - chunk_header_bytes(h) - base) / CHUNK_UNIT;'] })
  .p('換成歸還 B 走一遍。看最下面的算式，每一步都只做簡單的加減和除法：')
  .fig(NB)
  .p('找到左右鄰居只用了一個指標和 B 的表頭，沒有從頭走訪。所以 chunk 再多，找鄰居也一樣快。')
  .aside('使用者指標因此只保證 4 B 對齊，不保證 8 B。需要更大的對齊要用 <code>sys_heap_aligned_alloc</code>。把設定改成 <code>CONFIG_SYS_HEAP_AUTO</code>，超過 32767 單位（約 256 KB）的 heap 才會改用 32 位元的欄位，表頭 8 B。', { kind: 'deep', title: '進階（可跳過）：對齊與大型 heap' })
  .conclude('每個 chunk 表頭記著左鄰大小、自己大小和使用中旗標，所以從一個指標可以用減法和加法找到它和左右鄰居。',
    { proof: 'GDB：<code>a</code> 的表頭 <code>left=6 size_and_used=0xd</code>，位移 <code>a − heap_mem = 52</code>（<code>verify/ch09-frag.gdb</code>）' })

  .verify('<p>執行 <code>verify/ch09-frag.gdb</code>，step 0 和 step 1 應該是：</p><ol><li><code>end=31 free=196</code>，<code>[c0 size=6 used=1 left=0] [c6 size=25 used=0 left=6]</code>。</li><li>借出 A 後：<code>[c6 size=6 used=1] [c12 size=19 used=0]</code>，原本的大塊被切開了。</li></ol>')
  .next('借的時候要找一塊夠大的空 chunk。最笨的方法是從頭走到尾，但那樣 chunk 越多就越慢。下一回看 sys_heap 怎麼分組。')
  .emit();
