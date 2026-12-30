// 第 1 回：一個硬體，一張固定的表
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const H = 'zephyr/include/zephyr/device.h';
const D = 'zephyr/drivers/serial/uart_stellaris.c';
const DTS = 'build/zephyr/zephyr.dts';

// 補圖：座標圖的資料（dev、who、reg）
const T = (x, y, label, o = {}) => ({ shape: 'text', x, y, size: 15, label, ...o });
const B = (x, y, w, h, label, sub, o = {}) => ({ shape: 'box', x, y, w, h, ...(label ? { label } : {}), ...(sub ? { sub } : {}), ...o });
const FR = (x1, y1, x2, y2) => ({ shape: 'box', x: (x1 + x2) / 2, y: (y1 + y2) / 2, w: x2 - x1, h: y2 - y1 });   // 外框
const L = { anchor: 'start' }, R = { anchor: 'end' }, SM = { size: 14 };
const DEV = { type: 'tree', id: 'dev', title: 'UART0 的卡上只寫位址，東西放在別處',
  alt: '左邊是 UART0 的 struct device，七個欄位。name、config、api、state、data、ops.init 各有一支箭頭指向右邊的東西。flags 是 0，沒有箭頭', width: 390, height: 384,
  legend: '數值由 GDB 在 B1 讀出。位址小的是 Flash（唯讀記憶體），0x2000 開頭的是 RAM（可讀寫）。第 3 回再細看。',
  items: {
    card: FR(4, 34, 180, 378), h: T(8, 18, 'struct device（28 B）', L),
    name: B(92, 64, 164, 40, 'name', '0x2791'), config: B(92, 112, 164, 40, 'config', '0x22c0'), api: B(92, 160, 164, 40, 'api', '0x2298'),
    state: B(92, 208, 164, 40, 'state', '0x2000003c'), data: B(92, 256, 164, 40, 'data', '0x20000024'), init: B(92, 304, 164, 40, 'ops.init', '0x1d9f'),
    flags: B(92, 352, 164, 40, 'flags', '0'),
    nameV: B(308, 64, 156, 40, '名字', '"uart@4000c000"'), configV: B(308, 112, 156, 40, '設定', '在 Flash'), apiV: B(308, 160, 156, 40, '函式表', '在 Flash'),
    stateV: B(308, 208, 156, 40, '初始化結果', '在 RAM'), dataV: B(308, 256, 156, 40, '工作資料', '在 RAM'), initV: B(308, 304, 156, 40, '初始化函式', 'uart_stellaris_init'),
    flagsV: T(232, 352, '直接存值，不是位址', { ...L, ...SM }),
  },
  edges: { e1: { from: 'name', to: 'nameV' }, e2: { from: 'config', to: 'configV' }, e3: { from: 'api', to: 'apiV' }, e4: { from: 'state', to: 'stateV' }, e5: { from: 'data', to: 'dataV' }, e6: { from: 'init', to: 'initV' } }, hot: [] };
const WHO = { type: 'anim', id: 'who', title: '函式只有一份，傳哪個 dev 就寫哪個硬體',
  alt: '傳入 UART0 的 dev，函式沿著 config 走到 0x4000c000，字元 H 寫進 UART0。改傳 UART1 的 dev，同一個函式走到 0x4000d000，寫進 UART1', width: 390, height: 338,
  legend: 'UART0 那次是 B1 實測。UART1 那次是假想的呼叫：config 的位址是實測，暫存器位址取自 devicetree。',
  code: { cite: 'zephyr/drivers/serial/uart_stellaris.c', lines: ['const struct uart_stellaris_config *config = dev->config;', 'while (!poll_tx_ready(dev)) {', 'config->uart->dr = (uint32_t)c;'] },
  items: {
    fn: B(195, 30, 236, 46, 'uart_stellaris_poll_out', 'dev = ？'),
    d0: B(99, 122, 170, 46, 'UART0 的 dev', '0x2124'), d1: B(291, 122, 170, 46, 'UART1 的 dev', '0x2108'),
    c0: B(99, 208, 170, 46, 'config（0x22c0）', 'uart = 0x4000c000'), c1: B(291, 208, 170, 46, 'config（0x22b8）', 'uart = 0x4000d000'),
    u0: B(99, 298, 170, 52, 'UART0 的 dr', '0x4000c000'), u1: B(291, 298, 170, 52, 'UART1 的 dr', '0x4000d000'),
  },
  edges: { p0: { from: 'fn', to: 'd0' }, p1: { from: 'fn', to: 'd1' }, a0: { from: 'd0', to: 'c0', label: 'dev->config' }, a1: { from: 'd1', to: 'c1', label: 'dev->config' }, b0: { from: 'c0', to: 'u0', label: 'config->uart' }, b1: { from: 'c1', to: 'u1', label: 'config->uart' } },
  hidden: ['p0', 'p1', 'a0', 'a1', 'b0', 'b1'],
  steps: [
    { say: '函式只有一份。它不知道要寫哪個 UART，只等呼叫者給一個 dev。', hot: ['fn'] },
    { say: '第一次呼叫，傳入 UART0 的 dev。', set: { fn: { sub: 'dev = 0x2124', tone: 'accent' } }, show: ['p0'], hot: ['p0'] },
    { say: '函式讀 dev 的 config 欄位，找到 UART0 的設定。', line: 0, show: ['a0'], hot: ['a0'] },
    { say: '設定裡的 uart 是 0x4000c000，也就是 UART0 的暫存器。先看硬體有沒有空。', line: 1, show: ['b0'], hot: ['b0'] },
    { say: '硬體有空，把字元 H 寫進 dr。這個字從 UART0 送出去。', line: 2, set: { u0: { label: 'UART0 送出 H', tone: 'ok' } }, hot: ['u0'] },
    { say: '第二次呼叫，只換一件事：傳入 UART1 的 dev。函式還是同一份。', set: { fn: { sub: 'dev = 0x2108' } }, hide: ['p0', 'a0', 'b0'], show: ['p1'], hot: ['p1'] },
    { say: '同一行程式，這次讀到 UART1 的設定，走到 0x4000d000。', line: 0, show: ['a1', 'b1'], hot: ['a1', 'b1'] },
    { say: '同一行寫入，這次寫進 UART1。程式裡沒有任何「如果是 UART1」。', line: 2, set: { u1: { label: 'UART1 送出 H', tone: 'ok' } }, hot: ['u1'] },
  ] };
// reg：y = 40 + 偏移 * 6
const REG = { type: 'tree', id: 'reg', title: '欄位疊起來的高度，就是暫存器的偏移',
  alt: 'struct _uart 由上到下是 dr 4 B、u1 4 B、_res1 16 B、fr 4 B、中間的欄位 20 B、ctl 4 B。dr 在起點，fr 前面有 24 B，所以偏移是 0x18', width: 390, height: 362,
  legend: '起點是 UART0 的 0x4000c000。高度按大小比例畫，由上到下是位址由低到高。ctl 後面還有其他欄位，沒有畫。',
  items: {
    h1: T(80, 18, '偏移', { ...R, ...SM }), h2: T(172, 18, '欄位', SM), h3: T(272, 18, '用途', { ...L, ...SM }),
    dr: B(172, 52, 150, 24, 'dr', null, { tone: 'accent' }), sr: B(172, 76, 150, 24, 'u1'), res: B(172, 136, 150, 96, '_res1', '16 B 的空位', { tone: 'mute' }),
    fr: B(172, 196, 150, 24, 'fr', null, { tone: 'accent' }), mid: B(172, 268, 150, 120, '…', '其他欄位 20 B'), ctl: B(172, 340, 150, 24, 'ctl'),
    o0: T(80, 52, '+0x00', { ...R, ...SM }), o1: T(80, 76, '+0x04', { ...R, ...SM }), o2: T(80, 100, '+0x08', { ...R, ...SM }), o3: T(80, 196, '+0x18', { ...R, ...SM }), o4: T(80, 340, '+0x30', { ...R, ...SM }),
    n0: T(272, 52, '資料', { ...L, ...SM }), n1: T(272, 76, 'sr / cr', { ...L, ...SM }), n3: T(272, 196, '狀態旗標', { ...L, ...SM }), n4: T(272, 340, '開關', { ...L, ...SM }),
    sp: { shape: 'vline', x: 262, y: 112, h: 144 }, sp0: T(272, 112, 'fr 前面有', { ...L, ...SM }), sp1: T(272, 134, '4 + 4 + 16 B', { ...L, ...SM }), sp2: T(272, 156, '= 24 = 0x18', { ...L, ...SM }),
  }, edges: {}, hot: [] };

P.chapter({ series: __dirname + '/series.json', n: 1 })
  .section('同一份程式，服務三個硬體', {
    goal: '知道 <code>B1</code> 的板子上有三個 UART，它們用同一份 driver 程式。',
    problem: 'UART 是序列埠，把字元一個一個送出去的硬體。控制它的程式叫 <b>driver</b>（驅動程式）。' +
      '這塊板子有三個 UART，做法完全一樣，只有暫存器的位址不同。' +
      '如果每個 UART 各寫一份函式，程式會重複三次。所以函式只寫一份，再用一個參數告訴它「這次是哪一個」。' })
  .p('板子上有哪些硬體，寫在 <b>devicetree</b>（描述硬體的文字檔）。build 會把它合併成一個檔案，下面是 UART0 那一段：')
  .code({
    file: DTS, fn: 'uart0: uart@4000c000 {', end: 'current-speed = < 0x1c200 >;', title: 'zephyr.dts（build 產生）',
    focus: {
      c: { has: 'compatible = "ti,stellaris-uart";' },
      a: { has: 'reg = < 0x4000c000 0x4c >;', refs: ['t-a0'] },
      s: { has: 'current-speed = < 0x1c200 >;', refs: ['t-a0'] },
    },
  })
  .p('<code>compatible</code> 說明用哪一份 driver。<code>reg</code> 是暫存器的起始位址。' +
     '<b>暫存器</b>是硬體提供的幾個特殊位址，讀寫它們就是在操作硬體。' +
     '<code>current-speed</code> 是傳輸速度，<code>0x1c200</code> 等於 115200。這三個節點都有 <code>status = "okay"</code>，表示啟用。另外兩個 UART 在 <code>0x4000d000</code> 和 <code>0x4000e000</code>。')
  .fig({
    type: 'table', id: 't', title: '三個啟用的 UART',
    cols: ['節點', '暫存器位址', '速度', 'driver'],
    rows: [
      { id: 't-a0', cells: ['uart0', '<code>0x4000c000</code>', '115200', 'uart_stellaris.c'], cls: 'hot' },
      { id: 't-a1', cells: ['uart1', '<code>0x4000d000</code>', '115200', 'uart_stellaris.c'] },
      { id: 't-a2', cells: ['uart2', '<code>0x4000e000</code>', '115200', 'uart_stellaris.c'] },
    ],
  })
  .conclude('三個 UART 共用 uart_stellaris.c 這一份程式，差別只在資料：位址各不相同。',
    { proof: '<code>.config</code>：<code>CONFIG_UART_STELLARIS_PORT_0</code>、<code>PORT_1</code>、<code>PORT_2</code> 都是 <code>y</code>；GDB 讀到三筆名字 <code>uart@4000c000</code>、<code>uart@4000d000</code>、<code>uart@4000e000</code>（<code>verify/ch13-init.gdb</code>）', cite: ['build/zephyr/.config', 'CONFIG_UART_STELLARIS_PORT_2=y'] })

  .section('用一筆資料代表一個硬體', {
    goal: '看懂 <code>struct device</code> 的每個欄位指向什麼。',
    problem: '要告訴函式「這次是哪一個」，可以傳位址、速度、編號一堆參數。但每個硬體需要的資料種類不同。' +
      '比較好的做法是：每個硬體準備一筆固定格式的資料，函式只收它的指標。' })
  .p('這個格式是 <code>struct device</code>。<code>const void *</code> 表示「指向某個不會改的東西，型別由 driver 自己決定」。')
  .code({
    file: H, fn: 'struct device {', title: 'struct device（略過本 build 沒開的欄位）',
    skip: [['#if defined(CONFIG_DEVICE_DEPS)', '#endif /* CONFIG_DEVICE_DT_METADATA */']],
    focus: {
      n:  { has: 'const char *name;', refs: ['dev-name'] },
      c:  { has: 'const void *config;', refs: ['dev-config'] },
      a:  { has: 'const void *api;', refs: ['dev-api'] },
      s:  { has: 'struct device_state *state;', refs: ['dev-state'] },
      d:  { has: 'void *data;', refs: ['dev-data'] },
      o:  { has: 'struct device_ops ops;', refs: ['dev-init'] },
      f:  { has: 'device_flags_t flags;', refs: ['dev-flags'] },
    },
  })
  .p(`${r('dev-name', '名字')}、${r('dev-config', 'config')}（設定）、${r('dev-api', 'api')}（函式表）、${r('dev-state', 'state')}（初始化結果）、${r('dev-data', 'data')}（driver 的工作資料）是五個指標。` +
     `<code>ops</code> 裡放${r('dev-init', '初始化函式')}的位址。${r('dev-flags', 'flags')} 是幾個開關位元。下圖是 UART0 的這一筆，看哪些欄位只是指到別處：`)
  .fig(DEV)
  .p('每個硬體有一張這樣的卡。格式固定，所以大小不變；每個硬體不同的部分，都放在箭頭那一端。')
  .conclude('struct device 是一張固定格式的索引卡：五個指標、一個初始化函式、一個旗標，本 build 共 28 B。',
    { proof: 'GDB：<code>sizeof(struct device)=28</code>、<code>name=uart@4000c000 config=0x22c0 api=0x2298 state=0x2000003c data=0x20000024</code>（<code>verify/ch13-struct.gdb</code>）' })

  .section('把不會變和會變的分開', {
    goal: '知道 <code>config</code> 和 <code>data</code> 各放什麼。',
    problem: '一個 UART 的資料有兩種。暫存器位址開機後永遠不變。另一種是 driver 在執行中可以改寫的資料，例如中斷要呼叫哪一個 callback。' +
      '如果混在一起，整包都得放 RAM。分成兩個指標，不變的那一包就能留在 Flash。' })
  .p('每個 driver 自己定義這兩種結構。Stellaris 的定義如下：')
  .code({
    file: D, fn: 'struct uart_stellaris_config {', title: '設定：不會改',
    focus: { u: { has: 'volatile struct _uart *uart;', refs: ['m-cu'] }, k: { has: 'uint32_t sys_clk_freq;', refs: ['m-ck'] } },
  })
  .code({
    file: D, fn: 'struct uart_stellaris_dev_data_t {', title: '資料：driver 可以改寫',
    focus: { b: { has: 'uint32_t baud_rate;', refs: ['m-b'] } },
  })
  .p(`<code>uart</code> 是指向暫存器區的指標。<code>volatile</code> 告訴編譯器：每次都要真的去讀寫，因為硬體會自己改值。` +
     `灰掉的行是中斷模式才有的欄位，本 build 沒有開。所以 data 只剩 <code>baud_rate</code>。這個 driver 只在初始化時讀它，之後沒有改（第 3 回）。`,
     { cite: [[D, 'baudrate_set(dev, data->baud_rate,'], [D, 'dev_data->cb = cb;']] })
  .fig({
    type: 'struct', id: 'two', title: 'UART0 的兩包資料（GDB，B1）',
    structs: [
      { name: 'config（Flash，0x22c0）', fields: [
        { id: 'm-cu', name: 'uart', val: '0x4000c000', note: '暫存器起始位址', cls: 'hot' },
        { id: 'm-ck', name: 'sys_clk_freq', val: '12000000', note: '12 MHz' },
      ] },
      { name: 'data（RAM，0x20000024）', fields: [
        { id: 'm-b', name: 'baud_rate', val: '115200', note: '傳輸速度', cls: 'meta' },
      ] },
    ],
  })
  .conclude('不變的放 config（暫存器位址、時脈），driver 可以改寫的放 data（baud_rate）。UART0 的 config 8 B，data 4 B。',
    { proof: 'GDB：<code>cfg0: uart=0x4000c000 sys_clk_freq=12000000 data0: baud_rate=115200</code>、<code>config=8 data=4</code>' })

  .section('讓函式從一個指標拿到全部', {
    goal: '看懂 driver 函式怎麼從 <code>dev</code> 找到自己這個 UART。',
    problem: '函式寫一份，呼叫者傳進 <code>dev</code>。函式要從 <code>dev</code> 依序找到設定，再找到暫存器位址。' })
  .p('送一個字元的函式很短：')
  .code({
    file: D, fn: 'static void uart_stellaris_poll_out(const struct device *dev,',
    focus: {
      c: { has: 'const struct uart_stellaris_config *config = dev->config;', refs: ['who-c0', 'who-c1'] },
      w: { has: 'while (!poll_tx_ready(dev)) {', refs: ['who-u0', 'who-u1'] },
      d: { has: 'config->uart->dr = (uint32_t)c;', refs: ['who-u0', 'who-u1'] },
    },
  })
  .p(`第一行是整件事的關鍵：<code>config</code> 來自 ${r('who-c0', 'dev->config')}，所以同一段機器碼，傳 UART0 就寫 ${r('who-u0', '0x4000c000')}，傳 UART1 就寫 <code>0x4000d000</code>。` +
     '<code>while</code> 那一圈在等硬體把上一個字元送完，<code>dr</code> 是資料暫存器。')
  .p('下圖呼叫同一個函式兩次。看第二次只換了什麼，最後寫到哪裡：')
  .fig(WHO)
  .p('兩次執行的程式一模一樣，差別只在 <code>dev</code>。')
  .conclude('driver 函式只收 dev 指標；位址從 dev->config->uart 取得，同一份程式就能服務三個 UART。',
    { proof: 'GDB 停在 <code>uart_stellaris_poll_out</code>：<code>r0->config=0x22c0 uart=0x4000c000</code>（<code>verify/ch13-poll.gdb</code>）' })

  .section('認得暫存器區的版面', {
    goal: '知道 <code>config->uart->dr</code> 和 <code>config->uart->fr</code> 落在哪個位址。',
    problem: '<code>config->uart</code> 是一個位址。程式寫的是 <code>->dr</code> 這種欄位名，硬體認的是位址。兩者要有對照。' })
  .p('driver 把暫存器區描述成一個 C 結構。<code>struct</code> 的欄位依宣告順序排在記憶體裡，所以欄位名就代表「從起點往後幾個位元組」。<code>uint32_t</code> 是 4 B；<code>_res</code> 開頭的陣列只用來佔位。')
  .code({
    file: D, fn: 'struct _uart {', to: 'uint32_t ctl;', title: 'struct _uart（前半）',
    focus: {
      dr: { has: 'uint32_t dr;', refs: ['reg-dr'] },
      res: { has: 'uint8_t _res1[0x010];', refs: ['reg-res'] },
      fr: { has: 'uint32_t fr;', refs: ['reg-fr'] },
      ctl: { has: 'uint32_t ctl;', refs: ['reg-ctl'] },
    },
  })
  .p(`${r('reg-dr', 'dr')} 在最前面，偏移 0。接著 4 B 的 union，再加 ${r('reg-res', '16 B 的空位')}，所以 ${r('reg-fr', 'fr')} 偏移是 4 + 4 + 16 = 24，也就是 <code>0x18</code>。下圖把欄位照大小疊起來：`)
  .fig(REG)
  .p('所以程式寫 <code>config->uart->fr</code>，讀的就是起點加 <code>0x18</code>，也就是 <code>0x4000c018</code>。')
  .aside('<p><code>fr</code> 的 bit 7（<code>0x80</code>）是 <code>UARTFR_TXFE</code>，表示可以送下一個字元。<code>poll_tx_ready</code> 就是讀 <code>fr</code> 再取這一個位元。</p>', { kind: 'deep' })
  .conclude('struct 的欄位順序就是暫存器的位址順序：dr 在起點，fr 在起點 + 0x18。',
    { proof: '反組譯 <code>uart_stellaris_poll_out</code>：<code>ldr r2, [r3, #24]</code>（讀 fr）、<code>str r1, [r3, #0]</code>（寫 dr）；GDB 讀 <code>0x4000c018</code> 得 <code>0x90</code>', cite: [D, 'struct _uart {'] })

  .verify('<p><code>verify/run.sh ch13-struct</code> 在 <code>B1</code> 讀出三個裝置的表：</p>',
    { fig: {
      type: 'table', id: 'v', cols: ['', 'UART0', 'UART1'],
      rows: [
        { cells: ['config', '<code>0x22c0</code>', '<code>0x22b8</code>'] },
        { cells: ['api', '<code>0x2298</code>', '<code>0x2298</code>（同一張）'], cls: 'hot' },
        { cells: ['data', '<code>0x20000024</code>', '<code>0x20000020</code>'] },
        { cells: ['state', '<code>0x2000003c</code>', '<code>0x2000003a</code>'] },
      ],
      caption: '每個 UART 有自己的 config、data、state，只有函式表 api 共用。',
    } })
  .next('這些表不是手寫的。下一回看一行巨集怎麼在編譯時生出它們。')
  .emit();
