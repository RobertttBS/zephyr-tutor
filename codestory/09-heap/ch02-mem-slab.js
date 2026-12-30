// 第 2 回：大小固定，就沒有碎片
const { P, F, r, T, TL, B } = require('./common.js');

const FL = {
  type: 'anim', id: 'fl', title: '空格子自己記著下一個空格子，借和還都只動最前面',
  alt: '四個空格子串成一條；借走時 free_list 改指下一格，歸還時插回最前面，所以最後還的最先被借走',
  width: 390, height: 262,
  legend: '借出的格子往下移只是示意，位址沒有變。+32 是離 buffer 開頭 32 B。程式碼前 2 行是借，後 2 行是還。',
  code: { cite: 'zephyr/kernel/mem_slab.c', lines: ['*mem = slab->free_list;', 'slab->free_list = *(char **)(slab->free_list);', '*(char **) mem = slab->free_list;', 'slab->free_list = (char *) mem;'] },
  items: {
    h: B(195, 28, 120, 44, 'free_list', { sub: '+0', tone: 'accent' }),
    lf: TL(8, 84, '空著'), lu: TL(8, 192, '借出去了'),
    b0: B(45, 128, 76, 48, '+0', { sub: '寫著 +32', tone: 'ok' }), b1: B(145, 128, 76, 48, '+32', { sub: '寫著 +64', tone: 'ok' }),
    b2: B(245, 128, 76, 48, '+64', { sub: '寫著 +96', tone: 'ok' }), b3: B(345, 128, 76, 48, '+96', { sub: '寫著 NULL', tone: 'ok' }),
  },
  edges: { h0: { from: 'h', to: 'b0' }, h1: { from: 'h', to: 'b1' }, h3: { from: 'h', to: 'b3' }, n01: { from: 'b0', to: 'b1' }, n12: { from: 'b1', to: 'b2' }, n23: { from: 'b2', to: 'b3' }, n31: { from: 'b3', to: 'b1' } },
  hidden: ['h1', 'h3', 'n31'],
  steps: [
    { say: '開機後四塊都空著。每塊的前 4 B 寫著下一個空格子的位址，最後一塊寫 NULL。', hot: ['n01', 'n12', 'n23'] },
    { say: '借一塊：交出 free_list 指的第 1 塊，再把 free_list 改成那塊裡寫的 +32。', line: 1, hide: ['h0', 'n01'], show: ['h1'], hot: ['b0', 'h1'],
      set: { b0: { y: 230, sub: '使用者用', tone: 'plain' }, h: { sub: '+32' } } },
    { say: '再借三塊就借光了，free_list 是 NULL。第五次借不等待，回傳 -12（-ENOMEM）。', line: 1, hide: ['h1', 'n12', 'n23'], hot: ['h'],
      set: { b1: { y: 230, sub: '使用者用', tone: 'plain' }, b2: { y: 230, sub: '使用者用', tone: 'plain' }, b3: { y: 230, sub: '使用者用', tone: 'plain' }, h: { sub: 'NULL' } } },
    { say: '歸還第 2 塊：把 free_list 的舊值 NULL 寫進它的前 4 B，再讓 free_list 指向它。', line: 3, show: ['h1'], hot: ['b1', 'h1'],
      set: { b1: { y: 128, sub: '寫著 NULL', tone: 'ok' }, h: { sub: '+32' } } },
    { say: '再歸還第 4 塊，先做第一步：把 free_list 的舊值 +32 寫進它的前 4 B。', line: 2, show: ['n31'], hot: ['b3', 'n31'],
      set: { b3: { y: 128, sub: '寫著 +32', tone: 'ok' } } },
    { say: '第二步：free_list 改指第 4 塊。它成為排頭，第 2 塊排在它後面。', line: 3, hide: ['h1'], show: ['h3'], hot: ['h', 'h3'], set: { h: { sub: '+96' } } },
    { say: '再借一次，拿到排頭的 +96，也就是最後還的那一塊。free_list 又回到 +32。', line: 1, hide: ['h3', 'n31'], show: ['h1'], hot: ['b3', 'h1'],
      set: { b3: { y: 230, sub: '使用者用', tone: 'plain' }, h: { sub: '+32' } } },
  ],
};
const HAND = {
  type: 'timeline', id: 'hand', title: '歸還的那一刻，區塊直接換到等待者手上',
  alt: '時間軸：slab_wait 睡在 wait_q，main 歸還 blk[0] 時區塊立刻換成 slab_wait 持有，中間沒有回到 free_list',
  width: 390, height: 224,
  legend: '時間由左到右，長度不按比例。順序依原始碼，沒有量時間。整段時間 free_list 都是 NULL，借出數量都是 4。',
  items: {
    lm: TL(8, 54, 'main'), lw: TL(8, 104, 'slab_wait'), lb: TL(8, 170, 'blk[0]'), lb2: TL(8, 188, '在誰手上', { size: 13 }),
    m1: { shape: 'bar', x: 86, y: 54, w: 34, h: 28, tone: 'accent', label: '執行' }, m2: { shape: 'bar', x: 168, y: 54, w: 82, h: 28, tone: 'accent', label: '執行' }, m3: { shape: 'bar', x: 330, y: 54, w: 52, h: 28, tone: 'accent', label: '執行' },
    w1: { shape: 'bar', x: 120, y: 104, w: 48, h: 28, tone: 'accent', label: '執行' }, w2: { shape: 'bar', x: 168, y: 104, w: 82, h: 28, tone: 'warn', label: '等待' }, w3: { shape: 'bar', x: 250, y: 104, w: 80, h: 28, tone: 'accent', label: '執行' },
    b1: { shape: 'bar', x: 86, y: 178, w: 164, h: 28, label: 'main' }, b2: { shape: 'bar', x: 250, y: 178, w: 132, h: 28, label: 'slab_wait' },
    v: { shape: 'vline', x: 250, y: 116, h: 180 }, free: T(250, 14, 'main 歸還 blk[0]'),
    s: T(168, 136, '借不到，睡著', { size: 13 }),
  },
  edges: {}, hot: ['b2'],
};

P.chapter({ series: __dirname + '/series.json', n: 2 })
  .recall('上回說到，heap 空著 92 B 卻借不出 60 B，因為借出的記憶體必須連續，配置器又不能搬動已借出的區塊。第一條路是限制大小。')

  // ── 1 ────────────────────────────────────────────────
  .section('先把一大塊切成同樣大小的格子', {
    goal: '準備 4 塊 32 B 的區塊，任何一塊空著都能滿足下一個要求。',
    problem: '如果每次要的大小都相同，任何一個空位都剛好放得下。我們需要：一塊 4 × 32 B 的記憶體，加上一個記錄「哪些格子空著」的方法。' })
  .p('Zephyr 把這種固定大小的區塊池叫做 <b>memory slab</b>。範例用一行巨集宣告：')
  .code({
    file: F.app, fn: 'K_MEM_SLAB_DEFINE(lab_slab, 32, 4, 4);', end: 'K_MEM_SLAB_DEFINE(lab_slab, 32, 4, 4);',
    note: '四個參數：名字、每塊大小、塊數、對齊（位址要是 4 的倍數）。',
  })
  .p('這個巨集宣告兩樣東西：一塊 128 B 的陣列當格子，和一個 <code>struct k_mem_slab</code> 當管理資料。', { cite: [F.kh, '_k_mem_slab_buf_##name[(slab_num_blocks) * WB_UP(slab_block_size)]', 6308] })
  .code({
    file: F.kh, fn: 'struct k_mem_slab {', end: 'struct k_obj_core  obj_core;', title: 'struct k_mem_slab（節錄）',
    focus: {
      w: { has: '_wait_q_t wait_q;', refs: ['s-w'] },
      b: { has: 'char *buffer;', refs: ['s-b'] },
      f: { has: 'char *free_list;', refs: ['s-f'] },
      i: { has: 'struct k_mem_slab_info info;', refs: ['s-i'] },
    },
  })
  .p(`${r('s-b', '<code>buffer</code>')} 指向格子陣列；${r('s-f', '<code>free_list</code>')} 是本回主角；${r('s-i', '<code>info</code>')} 記塊數、大小和借出幾塊；${r('s-w', '<code>wait_q</code>')} 是 Ch7 看過的等待隊伍，第 3 節用到。`)
  .fig({
    type: 'struct', id: 'sl', name: 'lab_slab（B13，開機後）',
    fields: [
      { id: 's-w', name: 'wait_q', type: '_wait_q_t', val: '空', note: '沒有人在等' },
      { id: 's-b', name: 'buffer', type: 'char *', val: '0x20001e10', note: '128 B 的格子' },
      { id: 's-f', name: 'free_list', type: 'char *', val: '0x20001e10', note: '指向第 1 塊', cls: 'hot' },
      { id: 's-i', name: 'info', type: '…', val: '4 塊、32 B、借出 0', note: '' },
    ],
    caption: '整個結構 28 B，不管池子裡有幾塊都一樣。',
  })
  .conclude('k_mem_slab 由一塊切成固定大小的陣列，加上一個 28 B 的管理結構組成。',
    { proof: 'GDB：<code>sizeof(struct k_mem_slab)=28</code>、<code>block_size=32</code>、<code>num_blocks=4</code>（<code>verify/ch09-slab.gdb</code>）' })

  // ── 2 ────────────────────────────────────────────────
  .section('用空格子自己串成一條隊伍', {
    goal: '不另外花記憶體，就能立刻找到一個空格子。',
    problem: '要知道哪些格子空著，可以另外放一個陣列記錄，但借的時候就得一格一格找。空著的格子反正沒有人用，能不能把資訊直接寫在格子裡？' })
  .p('開機時，<code>create_free_list</code> 把每一塊的<b>前 4 個位元組</b>寫成「下一個空格子的位址」。這種藏在空區塊裡的串列叫做 <b>free list</b>。')
  .code({
    file: F.slab, fn: 'static int create_free_list(struct k_mem_slab *slab)', title: 'create_free_list（節錄）', from: 'slab->free_list = NULL;', to: 'return 0;',
    focus: {
      n: { has: '*(char **)p = slab->free_list;', refs: ['fl-n01'] },
      h: { has: 'slab->free_list = p;', refs: ['fl-h'] },
    },
  })
  .p(`<code>*(char **)p = …</code> 的意思是「把 <code>p</code> 指的前 4 B 當成一個指標來寫」。迴圈從最後一塊往前做，每次把新的一塊插到隊伍最前面，所以做完之後 ${r('fl-h', '<code>free_list</code>')} 指向第 1 塊。第二行的 <code>total_size</code> 名字像大小，但前面幾行已經把 <code>buffer</code> 加進去，它是陣列結尾的位址，所以 <code>p</code> 一開始指向最後一塊。`)
  .p('有了這條串列，借和還都只改串列頭：')
  .code({
    file: F.slab, fn: 'int k_mem_slab_alloc(struct k_mem_slab *slab, void **mem, k_timeout_t timeout)', title: 'k_mem_slab_alloc（節錄：拿得到的路）',
    from: 'if (slab->free_list != NULL) {', to: 'slab->info.num_used++;',
    focus: {
      t: { has: '*mem = slab->free_list;', refs: ['fl-h'] },
      n: { has: 'slab->free_list = *(char **)(slab->free_list);' },
    },
  })
  .code({
    file: F.slab, fn: 'void k_mem_slab_free(struct k_mem_slab *slab, void *mem)', title: 'k_mem_slab_free（節錄：沒有人在等的路）',
    from: '*(char **) mem = slab->free_list;', to: 'slab->info.num_used--;',
    focus: {
      w: { has: '*(char **) mem = slab->free_list;', refs: ['fl-n31'] },
      h: { has: 'slab->free_list = (char *) mem;', refs: ['fl-h3'] },
    },
  })
  .p('兩個函式都沒有迴圈。不管池子有 4 塊還是 4000 塊，借一塊和還一塊都是同樣的幾個指令。')
  .p(`下圖是範例的過程。看 ${r('fl-h','<code>free_list</code>')} 每次指到誰，還有歸還時先寫格子、再改 <code>free_list</code> 的順序：`)
  .fig(FL)
  .p('開機後全部空著。串列：+0 → +32 → +64 → +96 → NULL。之後每次只動最前面一格，後面的格子有幾個都沒有影響。每一塊沒有額外的表頭，32 B 全部給使用者。')
  .conclude('空格子的前 4 B 串成 free list；借是取下第一個，還是插回最前面，兩者都不用走訪。',
    { proof: '序列埠 <code>fifth=-12</code>、<code>slab_reuse: got=0x20001e70</code>（+96）；GDB step 16 的串列是 <code>+96 +32</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('池子空了，還回來的直接交給等的人', {
    goal: '知道有人在等時，歸還的區塊不會先回到 free list。',
    problem: '四塊都借出去了，另一個執行緒又想要一塊，而且願意等。之後有人歸還時，如果只是插回串列，等的人怎麼知道？而且別人可能搶先拿走。' })
  .p('呼叫端給了等待時間（不是 <code>K_NO_WAIT</code>）時，<code>k_mem_slab_alloc</code> 走 Ch7 的老路：把目前執行緒排進 <code>wait_q</code> 睡覺。醒來後的指標放在 <code>_current-&gt;base.swap_data</code>。', { cite: [F.slab, '*mem = _current->base.swap_data;'] })
  .code({
    file: F.slab, fn: 'void k_mem_slab_free(struct k_mem_slab *slab, void *mem)', title: 'k_mem_slab_free（節錄：有人在等的路）', from: 'if (unlikely(slab->free_list == NULL) && IS_ENABLED(CONFIG_MULTITHREADING)) {', to: 'return;', toNear: 286,
    focus: {
      e: { has: 'if (unlikely(slab->free_list == NULL) && IS_ENABLED(CONFIG_MULTITHREADING)) {' },
      w: { has: 'if (z_sched_wake(&slab->wait_q, 0, mem)) {', refs: ['hand-b2'] },
      s: { has: 'z_reschedule(&slab->lock, key);' },
    },
  })
  .p(`${r('hand-b2', '<code>z_sched_wake</code>')} 在 Ch7 用過：叫醒排頭，寫好回傳值 0。這次第三個參數 <code>mem</code> 不是 <code>NULL</code>，就是把區塊的位址一起交給他。成功的話直接返回，<code>free_list</code> 和 <code>num_used</code> 都沒有改。`)
  .p('範例裡等的人是 <code>slab_wait</code>，優先級 -1，比 <code>main</code>（0）優先，所以一啟動、一被叫醒就先跑。下圖最下面一列是「這一塊在誰手上」。看換手的時候有沒有空檔：')
  .fig(HAND)
  .p('沒有空檔。區塊從 <code>main</code> 手上直接到 <code>slab_wait</code> 手上，中間沒有「公開可拿」的時刻，別人搶不到。')
  .conclude('池子空而有人在等時，歸還的區塊直接交給排頭，借出數量維持 4。',
    { proof: '序列埠 <code>slab_wait: freed=0x20001e10 waiter_got=0x20001e10 used=4</code>' })

  .verify('<p><code>verify/ch09-slab.gdb</code> 在每一步之後走訪串列，摘要：</p><ol><li>開機：<code>+0 +32 +64 +96</code>。</li><li>借光：串列空，<code>used=4</code>。</li><li>還第 2、第 4 塊：<code>+96 +32</code>。</li><li>有人在等時歸還：串列仍空，<code>used=4</code>。</li></ol>')
  .next('固定大小很快，可是只要 8 B 也得佔一整格，要 33 B 就完全放不下。下一回回到大小可變的 heap，看它怎麼在一塊普通的陣列裡記帳。')
  .emit();
