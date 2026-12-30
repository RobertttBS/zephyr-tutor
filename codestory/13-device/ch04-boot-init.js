// 第 4 回：開機時照清單初始化
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const H = 'zephyr/include/zephyr/device.h';
const K = 'zephyr/kernel/init.c';
const DC = 'zephyr/kernel/device.c';
const SOC = 'zephyr/soc/ti/lm3s6965/soc_config.c';
const C = 'zephyr/drivers/console/uart_console.c';
const LD = 'zephyr/include/zephyr/linker/linker-defs.h';

// 補圖：座標圖的資料（two、cmp、walk）
const T = (x, y, label, o = {}) => ({ shape: 'text', x, y, size: 15, label, ...o });
const B = (x, y, w, h, label, sub, o = {}) => ({ shape: 'box', x, y, w, h, ...(label ? { label } : {}), ...(sub ? { sub } : {}), ...o });
const FR = (x1, y1, x2, y2) => ({ shape: 'box', x: (x1 + x2) / 2, y: (y1 + y2) / 2, w: x2 - x1, h: y2 - y1 });   // 外框
const L = { anchor: 'start' }, SM = { size: 14 };
const TWO = { type: 'tree', id: 'two', title: '同樣格式的兩筆，看 dev 是不是空的',
  alt: '第 1 筆的 dev 是 0x2124，交給 do_device_init，它再呼叫 driver 的 init。第 4 筆的 dev 是 NULL，直接呼叫 init_fn', width: 390, height: 262,
  legend: '第 1 筆和第 4 筆的值由 GDB 在 B1 讀出，0x0 就是 NULL。灰色是沒用到的那一格。第 4 筆的函式在第 3 節說明。',
  items: {
    ta: T(98, 18, '第 1 筆：裝置'), tb: T(292, 18, '第 4 筆：一般函式'),
    fa: FR(5, 34, 191, 96), a1: B(52, 65, 84, 48, 'init_fn', '0x0', { tone: 'mute' }), a2: B(144, 65, 84, 48, 'dev', '0x2124', { tone: 'accent' }),
    fb: FR(199, 34, 385, 96), b1: B(246, 65, 84, 48, 'init_fn', '0x901', { tone: 'accent' }), b2: B(338, 65, 84, 48, 'dev', '0x0', { tone: 'mute' }),
    a3: B(98, 152, 186, 46, 'do_device_init(dev)', '核心的函式'), a4: B(98, 232, 186, 46, 'dev->ops.init(dev)', 'driver 的初始化'),
    b3: B(292, 152, 186, 46, 'entry->init_fn()', '一個普通函式'), b4: T(292, 208, '沒有 dev 可以傳', SM),
  }, edges: { 'a2-a3': { from: 'a2', to: 'a3' }, 'a3-a4': { from: 'a3', to: 'a4' }, 'b1-b3': { from: 'b1', to: 'b3' } }, hot: [] };
const CMP = { type: 'tree', id: 'cmp', title: '第二個字元就分出先後，不會比到 18',
  alt: '兩個名稱前半相同，接著一個是 00018_，一個是 0_。第一個字元都是 0。第二個字元是 0 和底線，字碼 0x30 比 0x5F 小，所以 00018 在前', width: 390, height: 196,
  legend: '只畫 _SUB_ 後面的部分，前面都是 .z_init_PRE_KERNEL_1_P_50_SUB_，完全相同。0x30 和 0x5F 是字元在 ASCII 表裡的字碼。',
  items: {
    t1: T(8, 40, 'UART0', L), t2: T(8, 92, 'SoC 時脈', L),
    a1: B(112, 40, 36, 38, '0'), a2: B(152, 40, 36, 38, '0', null, { tone: 'accent' }), a3: B(192, 40, 36, 38, '0', null, { tone: 'mute' }), a4: B(232, 40, 36, 38, '1', null, { tone: 'mute' }), a5: B(272, 40, 36, 38, '8', null, { tone: 'mute' }), a6: B(312, 40, 36, 38, '_', null, { tone: 'mute' }),
    b1: B(112, 92, 36, 38, '0'), b2: B(152, 92, 36, 38, '_', null, { tone: 'accent' }),
    ord1: T(340, 40, '在前', { ...L, tone: 'ok' }), ord2: T(340, 92, '在後', { ...L, tone: 'warn' }),
    c1: T(112, 134, '一樣', SM), c2: T(136, 134, '0x30 < 0x5F，分出先後', { ...L, ...SM, tone: 'accent' }), c3: T(136, 158, '灰色的字元不會再比', { ...L, ...SM }),
  }, edges: {}, hot: [] };
const row = (y, no, tail, sub) => ({ [`e${no}`]: B(136, y, 144, 42, tail, sub) });
const WALK = { type: 'anim', id: 'walk', title: '核心照清單往下走，走到哪一筆，哪個東西才能用',
  alt: 'entry 由上往下走五筆。前三筆把 UART0、UART1、UART2 的 initialized 變成 true，第 4 筆打開時脈，第 5 筆確認 UART0 就緒後掛上 console，然後停在下一階段的開頭', width: 390, height: 344,
  legend: '順序、UART0、UART2 的 true 和 RCGC1 的值由 GDB 在 B1 實測，其餘依原始碼。清單的字是分區名稱結尾，由上到下是位址由低到高。',
  code: { cite: 'zephyr/kernel/init.c', lines: ['for (entry = levels[level]; entry < levels[level+1]; entry++) {', 'result = do_device_init(dev);', 'result = entry->init_fn();'] },
  items: {
    tl: T(136, 16, 'PRE_KERNEL_1 清單', SM), tr: T(304, 16, '這時的狀態', SM),
    ...row(54, 1, '50_SUB_00018_', 'UART0'), ...row(106, 2, '50_SUB_00019_', 'UART1'), ...row(158, 3, '50_SUB_00022_', 'UART2'), ...row(210, 4, '50_SUB_0_', '打開 UART 時脈'), ...row(262, 5, '60_SUB_0_', '掛上 console'),
    end: B(136, 316, 144, 42, '下一階段的開頭', null, { tone: 'mute' }),
    p: T(4, 54, 'entry ▸', { ...L, ...SM, tone: 'accent' }),
    s1: B(304, 54, 160, 42, 'initialized', 'false', { tone: 'warn' }), s2: B(304, 106, 160, 42, 'initialized', 'false', { tone: 'warn' }), s3: B(304, 158, 160, 42, 'initialized', 'false', { tone: 'warn' }),
    s4: B(304, 210, 160, 42, '時脈暫存器 RCGC1', '0x0', { tone: 'warn' }), s5: B(304, 262, 160, 42, 'printk 的字', '沒有地方去', { tone: 'warn' }),
  }, edges: {},
  steps: [
    { say: '清單在 build 時就排好了。右邊每一樣都還不能用。', line: 0, hot: ['e1'] },
    { say: '第 1 筆是裝置 UART0。它的初始化函式成功，initialized 變成 true。', line: 1, set: { s1: { sub: 'true', tone: 'ok' } }, hot: ['e1', 's1'] },
    { say: '往下一格，輪到 UART1。', line: 1, set: { p: { y: 106 }, s2: { sub: 'true', tone: 'ok' } }, hot: ['e2', 's2'] },
    { say: '再往下，UART2 也好了。', line: 1, set: { p: { y: 158 }, s3: { sub: 'true', tone: 'ok' } }, hot: ['e3', 's3'] },
    { say: '第 4 筆是一般函式，現在才打開三個 UART 的時脈。它比 UART 的初始化還晚。', line: 2, set: { p: { y: 210 }, s4: { sub: '0x7', tone: 'ok' } }, hot: ['e4', 's4'] },
    { say: '第 5 筆的優先級是 60。它先確認 UART0 的 initialized 是 true，再把 printk 的字接到 UART0。', line: 2, set: { p: { y: 262 }, s5: { sub: '送到 UART0', tone: 'ok' } }, hot: ['e5', 's1', 's5'] },
    { say: '再往下是下一階段的開頭，迴圈停止。UART 先好，console 才接得上。', line: 0, set: { p: { y: 316 } }, hot: ['end'] },
  ] };

P.chapter({ series: __dirname + '/series.json', n: 4 })
  .recall('上回看到，裝置表和開機清單都在 Flash，state 和 data 在 RAM。清單項目已經依階段和優先級排好。現在核心要照著走一遍。')
  .section('照清單一筆一筆叫', {
    goal: '知道核心用一個迴圈叫起所有初始化函式。',
    problem: '清單是一段陣列。每一筆可能是一般函式（<code>init_fn</code>），也可能是一個裝置（<code>dev</code>）。核心要分辨這兩種，並且只跑目前這一階段的部分。' })
  .p('核心開機時在固定的幾個地方呼叫 <code>z_sys_init_run_level(階段)</code>。這個函式這樣走：')
  .code({
    file: K, fn: 'static void z_sys_init_run_level(enum init_level level)',
    focus: {
      loop: { has: 'for (entry = levels[level]; entry < levels[level+1]; entry++) {', refs: ['two-fa', 'two-fb'] },
      isd: { has: 'if (dev != NULL) {', refs: ['two-a2', 'two-b2'] },
      call: { has: 'result = do_device_init(dev);', refs: ['two-a3'] },
      fn: { has: 'result = entry->init_fn();', refs: ['two-b3'] },
    },
  })
  .p(`迴圈的起點是這一階段的開頭符號，終點是下一階段的開頭。${r('two-a2', '裝置項目')}交給 <code>do_device_init</code>，${r('two-b1', '一般項目')}直接呼叫 <code>init_fn</code>。<code>DEVICE_FLAG_INIT_DEFERRED</code> 的裝置先跳過，本 build 的 UART 沒有這個旗標。`)
  .p('下圖是清單裡的兩筆。格式相同，看核心靠哪一格分辨：')
  .fig(TWO)
  .p('核心每一筆都先看 <code>dev</code>。迴圈往後走一格，再看下一筆，走到下一階段的開頭就停。')
  .conclude('z_sys_init_run_level 走完一個階段的清單：裝置項目交給 do_device_init，其他項目直接呼叫函式。',
    { proof: 'GDB 中斷點依序停在三次 <code>uart_stellaris_init(dev)</code>，<code>dev->name</code> 是 <code>4000c000</code>、<code>4000d000</code>、<code>4000e000</code>（<code>verify/ch13-init.gdb</code>）' })

  .section('把成功或失敗記下來', {
    goal: '知道初始化的結果寫在 <code>state</code>，之後可以查。',
    problem: '初始化可能失敗，例如硬體沒接好。呼叫者之後需要知道能不能用。這個結果要存在可寫的 RAM，就是 state。' })
  .code({
    file: DC, fn: 'int do_device_init(const struct device *dev)',
    skip: [['/* device\'s init function should return:', '*/'], ['/* handle error value overflow', '*/'], ['/* Always record the result', '*/'], ['/* A failed init leaves', '*/']],
    focus: {
      call: { has: 'rc = dev->ops.init(dev);', refs: ['s-r'] },
      res: { has: 'dev->state->init_res = rc;', refs: ['s-r'] },
      ok: { has: 'dev->state->initialized = true;', refs: ['s-o'] },
    },
  })
  .p(`<code>ops.init</code> 是第 1 回 <code>struct device</code> 表裡的那個函式。回傳 0 表示成功，負數是錯誤碼。<code>init_res</code> 存<b>正</b>的錯誤碼，只有成功時 ${r('s-o', 'initialized')} 才設成 <code>true</code>。`)
  .p('要查結果就呼叫 <code>device_is_ready</code>，它只讀這個布林值：')
  .code({
    file: H, fn: 'static inline bool z_impl_device_is_ready(const struct device *dev)',
    focus: { n: { has: 'if (dev == NULL) {', refs: ['s-o'] }, i: { has: 'return dev->state->initialized;', refs: ['s-o'] } },
  })
  .fig({
    type: 'struct', id: 's', title: 'UART0 的 state 前後',
    structs: [
      { name: '初始化前', fields: [
        { id: 's-r0', name: 'init_res', val: '0' },
        { id: 's-o0', name: 'initialized', val: 'false' },
      ] },
      { name: '初始化後', fields: [
        { id: 's-r', name: 'init_res', val: '0', note: '沒有錯誤' },
        { id: 's-o', name: 'initialized', val: 'true', cls: 'hot' },
      ] },
    ],
  })
  .conclude('do_device_init 把錯誤碼存進 state->init_res，成功才把 initialized 設成 true；device_is_ready 只讀它。',
    { proof: 'GDB：開機時 <code>initialized=0</code>，第二個 UART 進 init 前 UART0 已經是 1，console init 時 <code>init_res=0</code>（<code>verify/ch13-init.gdb</code>）' })

  .section('看清楚實際跑出來的順序', {
    goal: '知道 PRE_KERNEL_1 裡與 UART 有關的 5 筆實際順序。',
    problem: '驅動彼此有相依。console 要用 UART，所以 UART 要先好。順序靠清單排序，但排序依據的是字串，不是人想的意義。要實際看一次。' })
  .p('SoC（晶片本身）的程式裡還有一個一般清單項目，負責打開三個 UART 的<b>時脈</b>（給硬體的節拍訊號，沒打開硬體就不運作）：')
  .code({
    file: SOC, fn: 'static int uart_stellaris_init(void)', title: 'SoC 的時脈開啟函式（和 driver 的函式同名）',
    focus: { a: { has: 'RCGC1 |= RCGC1_UART0_EN;', refs: ['walk-e4'] } },
  })
  .code({
    file: SOC, fn: 'SYS_INIT(uart_stellaris_init, PRE_KERNEL_1, CONFIG_KERNEL_INIT_PRIORITY_DEVICE);', end: 'SYS_INIT(uart_stellaris_init,',
    focus: { p: { has: 'SYS_INIT(uart_stellaris_init, PRE_KERNEL_1, CONFIG_KERNEL_INIT_PRIORITY_DEVICE);', refs: ['walk-e4'] } },
  })
  .p('它的優先級是 <code>CONFIG_KERNEL_INIT_PRIORITY_DEVICE</code>，也是 50。<code>SYS_INIT</code> 是把一個普通函式登記到開機清單的巨集，它的子順序固定是 <code>0</code>，裝置的子順序是 <code>00018</code> 這種 5 位數。linker script 先放優先級是 1 位數的項目，再放 2 位數，最後放 3 位數，所以 9 在 10 前面。位數相同的項目之間，linker 比的是字串。下圖只比 UART0 和時脈這兩筆的子順序：',
     { cite: [['build/zephyr/.config', 'CONFIG_KERNEL_INIT_PRIORITY_DEVICE=50'], [LD, 'KEEP(*(SORT(.z_##object##_##level##_P_?_*)));'], [LD, 'KEEP(*(SORT(.z_##object##_##level##_P_??_*)));']] })
  .fig(CMP)
  .p('字串比較逐字進行，一分出先後就停。「00…」和「0_」第二個字元是 0 和底線，0 的字碼比底線小，所以 00018 排在 0 前面。5 位數的 <code>00018</code> 反而比 <code>0</code> 早。')
  .p('照這個順序走一遍。看左邊走到第幾筆時，右邊的哪一樣變成能用：')
  .fig(WALK)
  .p(`結果是：${r('walk-e4', '時脈')}在三個 UART 初始化<b>之後</b>才打開。QEMU 照樣能印字。`)
  .aside('<p>實體的 LM3S6965 板子上，在時脈關著時寫 UART 暫存器會發生什麼事，未確認。確認方法：查晶片 datasheet 的 RCGC1 段落，或在實體板上用除錯器停在 <code>uart_stellaris_init</code> 觀察是否出現 fault。</p>', { kind: 'warn', title: '模擬器和實體板不一定相同' })
  .conclude('實際順序是三個 UART 先初始化，SoC 的時脈開啟排第 4，console 第 5；順序由分區名稱的字串決定。',
    { proof: 'GDB：三次 driver init 之後，SoC 函式進入時 <code>RCGC1=0x0</code>，返回後 <code>0x7</code>（<code>verify/ch13-init.gdb</code>）' })

  .section('讓 printf 有地方送字', {
    goal: '知道 console 掛上之前，字元沒有地方去；掛上之後送到 UART0。',
    problem: '<code>printk</code> 只負責把文字組好，然後一個字元一個字元交給一個「函式指標」。開機時它指向一個什麼都不做的函式，要有人換掉。' })
  .code({
    file: C, fn: 'static int uart_console_init(void)',
    focus: { r: { has: 'if (!device_is_ready(uart_console_dev)) {', refs: ['h-b'] }, h: { has: 'uart_console_hook_install();', refs: ['h-c'] } },
  })
  .p(`先${r('h-b', '檢查 UART 是否就緒')}，不就緒就回傳 <code>-ENODEV</code>，否則${r('h-c', '安裝 hook')}（hook 是預先留好、讓別人填函式指標的位置）：`)
  .code({
    file: C, fn: 'static void uart_console_hook_install(void)',
    focus: { p: { has: '__printk_hook_install(console_out);', refs: ['h-c'] }, o: { has: '__stdout_hook_install(console_out);', refs: ['h-c'] } },
  })
  .p('<code>printk</code> 和標準函式庫的 <code>printf</code> 各有一個指標，兩個都指向 <code>console_out</code>。註冊在清單上的優先級是 60，所以排在 UART 後面。',
     { cite: [C, 'SYS_INIT(uart_console_init, PRE_KERNEL_1, CONFIG_CONSOLE_INIT_PRIORITY);'] })
  .fig({
    type: 'table', id: 'h', title: 'printk 的輸出指標',
    cols: ['時間點', '指向'],
    rows: [
      { id: 'h-a', cells: ['剛進 <code>z_cstart</code>', '<code>arch_printk_char_out</code>（什麼都不做）'] },
      { id: 'h-b', cells: ['檢查 UART 就緒', '沒改'] },
      { id: 'h-c', cells: ['<code>main</code> 開始時', '<code>console_out</code>'], cls: 'hot' },
    ],
  })
  .conclude('console 在優先級 60 確認 UART 就緒後，把 console_out 掛成 printk 和 printf 的輸出函式。',
    { proof: 'GDB：<code>z_cstart</code> 時 <code>_char_out is weak=1</code>，<code>main</code> 時 <code>_char_out is console_out=1</code>（<code>verify/ch13-init.gdb</code>）' })

  .verify('<p><code>verify/run.sh ch13-init</code> 在 <code>B1</code> 依序停在每一步：</p>',
    { fig: {
      type: 'table', id: 'v', cols: ['步驟', 'initialized(UART0)', 'RCGC1'],
      rows: [
        { cells: ['進入 z_cstart', '0', '—'] },
        { cells: ['UART1、UART2 init', '1', '—'] },
        { cells: ['SoC 開時脈', '1', '0x0 → 0x7'], cls: 'hot' },
        { cells: ['console init', '1', '—'] },
      ],
    } })
  .next('裝置都好了。最後一回看呼叫 <code>uart_poll_out</code> 時，程式怎麼在不認識 driver 的情況下找到正確的函式。')
  .emit();
