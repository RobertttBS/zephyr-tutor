// 第 5 回：CPU0 自己換人（大完結）
const { P, T, L, R, r, APP, SCHED, SSMP, IPI, ASMP, ISR, SW, KSMP, KTH } = require('./lib');

const WHEN = { type: 'timeline', id: 'when', title: '換人發生在處理函式之後、回到 low 之前',
  alt: 'CPU1 上的 waker 放 high 進清單並送出中斷。CPU0 停下 low，跑處理函式，之後在返回前挑人，挑到 high，換成 high 跑。low 沒有再跑',
  width: 390, height: 226,
  legend: '先後順序是 GDB 量到的（verify/ch14-wake.expected），長度不按比例。省略 CPU0 回敲 CPU1 的那次中斷。',
  items: {
    ipi: { shape: 'vline', x: 140, y: 112, h: 160, tone: 'accent' }, ipit: T(140, 18, 'SGI 0 送到 CPU0', { tone: 'accent' }),
    l1: T(8, 62, 'CPU1', L), l0: T(8, 126, 'CPU0', L),
    g: { shape: 'bar', x: 54, y: 62, w: 86, h: 32, label: '叫醒 high' },
    w: { shape: 'bar', x: 140, y: 62, w: 244, h: 32, label: 'waker 繼續跑，不讓出 CPU1' },
    low: { shape: 'bar', x: 54, y: 126, w: 86, h: 32, label: 'low 空轉' },
    isr: { shape: 'bar', x: 140, y: 126, w: 76, h: 32, label: '處理函式' },
    pick: { shape: 'bar', x: 216, y: 126, w: 82, h: 32, label: '挑人、換人', tone: 'accent' },
    high: { shape: 'bar', x: 298, y: 126, w: 86, h: 32, label: 'high', tone: 'ok' },
    n1: T(178, 162, '不挑人'), n2: T(257, 162, '返回前'),
    irq: { shape: 'bar', x: 140, y: 194, w: 158, h: 26, label: 'CPU0 在中斷裡' },
  }, edges: {}, hot: ['pick'] };

const SWITCH = { type: 'anim', id: 'sw', title: 'low 進了清單，還要等「存好了」才能上場',
  alt: 'low 已經在清單裡，但暫存器還在 CPU0 上沒存完，switch_handle 是 NULL。CPU1 挑到 low，看到 NULL 就原地等。CPU0 存完再寫 switch_handle，CPU1 看到後改回 NULL，才開始跑 low',
  width: 390, height: 326,
  legend: '這是假想情況：B17 的 low 固定在 CPU0，CPU1 不會挑到它。先存的暫存器在 low 的堆疊，剩下的存進 struct k_thread，圖中合成一格。順序依原始碼，沒有量時間。',
  items: {
    m: { shape: 'box', x: 195, y: 78, w: 330, h: 124 }, mt: T(195, 34, 'low 的資料（共用記憶體）'),
    rg: { shape: 'box', x: 113, y: 92, w: 148, h: 60, label: '只有一部分', sub: '存起來的暫存器', tone: 'warn' },
    sh: { shape: 'box', x: 277, y: 92, w: 148, h: 60, label: 'NULL', sub: 'switch_handle', tone: 'warn' },
    c0: { shape: 'box', x: 100, y: 262, w: 180, h: 72, label: 'CPU0', sub: '準備換下 low' },
    c1: { shape: 'box', x: 290, y: 262, w: 180, h: 72, label: 'CPU1', sub: '沒事做，來挑人' },
  },
  edges: { sv: { from: 'c0', to: 'rg', label: '存' }, pub: { from: 'c0', to: 'sh', label: '寫' }, rd: { from: 'c1', to: 'sh', label: '重讀' }, clr: { from: 'c1', to: 'sh', label: '寫' }, ld: { from: 'rg', to: 'c1', label: '載入' } },
  hidden: ['sv', 'pub', 'rd', 'clr', 'ld'],
  steps: [
    { say: 'CPU0 已經把 low 放回清單，可是 low 的暫存器只存了一部分，剩下的還在 CPU0 上。', hot: ['rg'] },
    { say: 'CPU1 從清單挑到 low。現在就跑的話，會用到舊的暫存器值。', set: { c1: { sub: '挑到 low' } }, hot: ['c1'] },
    { say: '所以它先看 switch_handle。是 NULL，表示還沒存好，CPU1 就在原地一直重讀。', show: ['rd'], set: { c1: { sub: '原地等', tone: 'warn' } }, hot: ['sh'] },
    { say: 'CPU0 把剩下的暫存器也存進記憶體。', hide: ['rd'], show: ['sv'], set: { rg: { label: '全部', tone: 'ok' }, c0: { sub: '存 low 的暫存器' } }, hot: ['rg'] },
    { say: '全部存完，CPU0 最後才把 switch_handle 寫成非零，公開「存好了」。', hide: ['sv'], show: ['pub'], set: { sh: { label: '非零', tone: 'ok' }, c0: { sub: '寫「存好了」' } }, hot: ['sh'] },
    { say: 'CPU1 讀到非零，離開迴圈。low 又要開始跑了，所以 CPU1 先把旗標改回 NULL，給下一次換人用。', hide: ['pub'], show: ['clr'], set: { sh: { label: 'NULL', tone: 'plain' }, c1: { sub: '改回 NULL', tone: 'plain' }, c0: { sub: '跑 high', tone: 'ok' } }, hot: ['sh'] },
    { say: 'CPU1 載入完整的暫存器，low 從被打斷的地方接著跑。', hide: ['clr'], show: ['ld'], set: { c1: { sub: '跑 low', tone: 'ok' } }, hot: ['c1'] } ] };

P.chapter({ series: __dirname + '/series.json', n: 5 })
  .recall('上回說到，<code>waker</code> 在 CPU1 上把 <code>high</code> 放進共用的 ready queue，然後對 CPU0 送出 0 號 SGI。CPU0 此刻正在跑 <code>low</code> 的空迴圈。')

  // ── 1 ────────────────────────────────────────────────
  .section('讓 CPU0 停下手上的工作收中斷', {
    goal: 'CPU0 進入中斷處理，而且知道這是排程 IPI。',
    problem: '<code>low</code> 的迴圈裡沒有任何一行在問「有沒有人找我」。要讓它停下來，只能靠硬體強制跳到中斷入口，再查出是哪一號中斷。' })
  .p('中斷進來後走共用入口 <code>_isr_wrapper</code>（組語）。它先把這個 CPU 的 <code>nested</code> 加 1，換到中斷堆疊，向 GIC 問中斷編號，再查表呼叫對應的函式。下面只看查表呼叫那段：')
  .code({
    file: ISR, fn: 'SECTION_FUNC(TEXT, _isr_wrapper)', from: '/* Retrieve the interrupt service routine */', to: 'blr	x3', end: 'b	z_arm64_exit_exc',
    title: '_isr_wrapper：查表呼叫（節錄）',
    focus: { tbl: { has: 'ldr	x1, =_sw_isr_table', refs: ['i-tbl'] }, call: { has: 'blr	x3', refs: ['i-h'] } },
    note: '<code>ldp</code> 一次讀兩個值：函式的參數和位址；<code>blr</code> 呼叫 x3 指到的函式。',
  })
  .p('開機時 CPU0 已經把 0 號中斷接到排程 IPI 的處理函式：')
  .code({
    file: ASMP, fn: 'int arch_smp_init(void)', from: 'cpu_map[0] = MPIDR_TO_CORE(GET_MPIDR());', to: 'irq_enable(SGI_SCHED_IPI);',
    focus: { c: { has: 'IRQ_CONNECT(SGI_SCHED_IPI, IRQ_DEFAULT_PRIORITY, z_arm64_sched_ipi_handler, NULL, 0);', refs: ['i-tbl'] } },
    title: 'arch_smp_init（節錄）',
  })
  .fig({
    type: 'chain', id: 'isr', items: [
      { id: 'i-hw', fn: 'GIC 通知 CPU0', depth: 0, note: 'SGI 0' },
      { id: 'i-w', fn: '_isr_wrapper', depth: 0, note: 'nested 0 → 1，換中斷堆疊' },
      { id: 'i-tbl', fn: '_sw_isr_table[0]', depth: 1, note: '查到處理函式' },
      { id: 'i-h', fn: 'z_arm64_sched_ipi_handler()', depth: 1, note: '只呼叫 z_sched_ipi()', cls: 'hot' },
    ],
  })
  .conclude('IPI 就是一個普通中斷：查表後呼叫 z_arm64_sched_ipi_handler，它轉呼叫 z_sched_ipi。',
    { proof: 'GDB 停在 <code>z_sched_ipi</code>：<code>cpu=0 current=low nested=1 high_state=0x80</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('看清處理函式其實沒有換人', {
    goal: '知道 IPI 的處理函式做了什麼，沒做什麼。',
    problem: '直覺的設計是：IPI 帶著「請換到 high」的訊息，處理函式照做。但 IPI 只是一個編號，沒有附帶任何資料。' })
  .code({
    file: IPI, fn: 'void z_sched_ipi(void)',
    skip: [['/* NOTE: When adding code', '*/'], ['#ifdef CONFIG_ARCH_IPI_LAZY_COPROCESSORS_SAVE', '#endif']],
    focus: {
      f: { has: 'z_fatal_ipi();', refs: ['h-1'] },
      t: { has: 'z_time_slice();', refs: ['h-2'] },
      w: { has: 'ipi_work_process(&_kernel.cpus[cpu_id].ipi_workq, cpu_id);', refs: ['h-3'] },
    },
  })
  .fig({
    type: 'table', id: 'hd', title: 'z_sched_ipi 做的三件事',
    cols: ['呼叫', '做什麼', '和叫醒 high 有關嗎'],
    rows: [
      { id: 'h-1', cells: ['<code>z_fatal_ipi</code>', '別的 CPU 正在處理致命錯誤時，停下自己', '無'] },
      { id: 'h-2', cells: ['<code>z_time_slice</code>', '檢查目前執行緒的時間切片', '無'] },
      { id: 'h-3', cells: ['<code>ipi_work_process</code>', '跑別人排給這個 CPU 的工作（<code>k_ipi_work_add</code>）', '無（清單是空的）'] },
    ],
  })
  .p('<b>沒有一行在挑執行緒。</b> IPI 的作用只是「讓 CPU0 進一次中斷」，因為每個中斷結束前都會重新挑人。')
  .conclude('z_sched_ipi 不挑也不換執行緒；IPI 的價值在於它讓 CPU0 走一次中斷返回的流程。',
    { proof: '原始碼：<code>z_sched_ipi</code> 裡沒有呼叫 <code>next_up</code> 或 <code>arch_switch</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('在中斷結束前重新挑人', {
    goal: '知道中斷返回前，是哪一個呼叫問出「要不要換人」。',
    problem: '處理函式返回了。如果直接回到被打斷的地方，<code>low</code> 會繼續轉。回去之前要有一個固定的檢查點。' })
  .code({
    file: ISR, fn: 'GTEXT(z_arm64_irq_done)', from: 'bne	exit', to: 'bl	z_arm64_context_switch', end: 'b	z_arm64_exit_exc',
    title: '_isr_wrapper 的結尾（節錄）',
    focus: {
      cur: { has: 'ldr	x1, [x0, #___cpu_t_current_OFFSET]', refs: ['d-old'] },
      get: { has: 'bl	z_get_next_switch_handle', refs: ['d-get'] },
      cbz: { has: 'cbz	x0, exit', refs: ['d-no'] },
      sw: { has: 'bl	z_arm64_context_switch', refs: ['d-sw'] },
    },
  })
  .p('先把 <code>nested</code> 減回 0（巢狀的中斷不挑人），取出目前執行緒 <code>low</code>，呼叫 <code>z_get_next_switch_handle</code>。回傳 0 就直接返回，不是 0 就呼叫組語做切換。')
  .fig({
    type: 'flow', id: 'dec', nodes: [
      { id: 'd-old', label: 'x1 = current', sub: 'low', kind: 'mem', col: 1, row: 0 },
      { id: 'd-get', label: 'z_get_next_switch_handle', kind: 'code', col: 1, row: 1 },
      { id: 'd-no', label: '返回原本的執行緒', sub: 'x0 = 0', kind: 'note', col: 0, row: 2 },
      { id: 'd-sw', label: 'z_arm64_context_switch', sub: 'x0 = 新, x1 = 舊', kind: 'code', col: 2, row: 2 },
    ],
    edges: [{ from: 'd-old', to: 'd-get', kind: 'call' }, { from: 'd-get', to: 'd-no', kind: 'pass', label: '不換' }, { from: 'd-get', to: 'd-sw', kind: 'redirect', label: '換' }],
  })
  .p('把前三節放到同一條時間軸上。看 CPU0 在哪一段決定換人：')
  .fig(WHEN)
  .p(`${r('when-isr', '處理函式')}跑完時，還沒有人決定要換誰。${r('when-pick', '返回前的檢查')}才挑到 <code>high</code>，所以 <code>low</code> 沒有再跑，中斷直接「回到」<code>high</code>。`)
  .conclude('不論是哪種中斷，最外層返回前都呼叫 z_get_next_switch_handle 決定要不要換人。',
    { proof: '原始碼：<code>z_arm64_irq_done</code> 在 <code>nested</code> 回到 0 時 <code>bl z_get_next_switch_handle</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('挑出 high，把 low 放回清單', {
    goal: 'CPU0 的 current 從 low 變成 high，low 回到 ready queue 等下一次機會。',
    problem: '挑人時要比較清單裡最好的那個和正在跑的 <code>low</code>。<code>high</code> 比較重要，但「能不能搶走 low」還要看 low 本身可不可以被搶占。換走之後，low 仍然想跑，不能弄丟。' })
  .p('<code>next_up</code> 是兩個 CPU 共用的挑人函式，這裡看決定換不換的部分：')
  .code({
    file: SSMP, fn: 'static ALWAYS_INLINE struct k_thread *next_up(void)',
    from: 'struct k_thread *thread = runq_best();', to: 'thread = _current;', toNear: 112,
    skip: [['thread = metairq_preempt_recover', 'thread = metairq_preempt_recover'], ['/* Under SMP, the "cache"', '*/']],
    title: 'next_up（前半節錄）',
    focus: {
      best: { has: 'struct k_thread *thread = runq_best();', refs: ['n-h'] },
      act: { has: 'bool active = z_is_thread_ready(_current);', refs: ['n-l'] },
      cmp: { has: 'int32_t cmp = z_sched_prio_cmp(_current, thread);', refs: ['n-h', 'n-l'] },
      pre: { has: 'if (!should_preempt(thread, _current_cpu->swap_ok)) {', refs: ['n-p'] },
    },
  })
  .fig({
    type: 'table', id: 'pick', title: 'CPU0 上的判斷',
    cols: ['條件', '值', '結果'],
    rows: [
      { id: 'n-h', cells: ['清單最好的', '<code>high</code>（5）', ''] },
      { id: 'n-l', cells: ['目前的', '<code>low</code>（10），還能跑', '<code>cmp &lt; 0</code>：high 較重要'] },
      { id: 'n-p', cells: ['<code>should_preempt</code>', '<code>low</code> 是可搶占優先級（≥ 0）', '可以換'], cls: 'ok' },
    ],
  })
  .p('<code>z_get_next_switch_handle</code> 在排程器的鎖裡呼叫它，然後記帳：')
  .code({
    file: SSMP, fn: 'void *z_get_next_switch_handle(void *interrupted)', from: 'new_thread = next_up();', to: 'signal_pending_ipi();',
    skip: [['z_sched_usage_switch(new_thread);', 'z_sched_usage_switch(new_thread);'], ['#ifdef CONFIG_TIMESLICING', '#endif /* CONFIG_TIMESLICING */'], ['/* Changed _current!', '*/'], ['/* A queued (runnable)', '*/'], ['#ifdef CONFIG_SCHED_IPI_CASCADE', '#endif'], ['/* Check for IPIs under the lock', '*/']],
    title: 'z_get_next_switch_handle（節錄）',
    focus: {
      spin: { has: 'z_sched_switch_spin(new_thread);', refs: ['g-spin'] },
      cpu: { has: 'new_thread->base.cpu = cpu_id;', refs: ['g-cur'] },
      cur: { has: 'z_sched_set_current(new_thread);', refs: ['g-cur'] },
      add: { has: 'runq_add(old_thread);', refs: ['g-q'] },
      sig: { has: 'signal_pending_ipi();', refs: ['g-ipi'] },
    },
  })
  .fig({
    type: 'struct', id: 'after', structs: [
      { name: '_kernel', fields: [{ id: 'g-cur', name: 'cpus[0].current', val: 'low → high', cls: 'hot' }, { id: 'g-c1', name: 'cpus[1].current', val: 'waker' }, { id: 'g-ipi', name: 'pending_ipi', val: '2 → 0（回敲 CPU1）' }] },
      { name: 'ready_q.runq', fields: [{ id: 'g-q', name: '排頭', val: 'low', cls: 'hot' }] },
      { name: 'low', fields: [{ id: 'g-spin', name: 'switch_handle', val: 'NULL（暫存器還沒存完）' }] },
    ],
  })
  .p('最後一行還有一個小插曲：<code>pending_ipi</code> 裡留著 CPU1 自己的位元（上一回）。CPU0 這次清掉它時，回頭送一個 IPI 給 CPU1。CPU1 進中斷、重新挑人，挑到的仍是 <code>waker</code>，沒有害處。這是沒開 <code>IPI_OPTIMIZE</code>、一律敲全部的代價。')
  .conclude('CPU0 的 current 變成 high，low 回到共用清單；清掉 CPU1 的位元時，順手回敲一次 IPI。',
    { proof: 'GDB：<code>cpus[0].current=high</code>、ready queue 排頭是 <code>low</code>；CPU0 上 <code>gic_raise_sgi target_list=0x2</code>、<code>pending_ipi=0</code>' })

  // ── 5 ────────────────────────────────────────────────
  .section('不讓別的 CPU 拿到存到一半的執行緒', {
    goal: '知道 switch_handle 這個欄位保護什麼。',
    problem: '上一節把 <code>low</code> 放回清單的時候，CPU0 還踩在 <code>low</code> 上面：它的暫存器只存了一部分。進中斷時存了 <code>x0</code>–<code>x18</code> 和返回位址，<code>x19</code>–<code>x29</code> 和堆疊指標還沒存。如果 CPU1 立刻從清單挑走 <code>low</code>，就會用舊的暫存器值開始跑。' })
  .p('解法是一個「存好了」的旗標，就是 <code>switch_handle</code>：放回清單前它是 <code>NULL</code>，組語把暫存器存完，才把它寫成非零。中間的 <code>dmb sy</code> 確保上面的寫入先被看到：')
  .code({
    file: SW, fn: 'SECTION_FUNC(TEXT, z_arm64_context_switch)', from: 'stp	x19, x20, [x1, #_thread_offset_to_callee_saved_x19_x20]', to: 'str	x1, [x1, #___thread_t_switch_handle_OFFSET]', end: 'ldp	x19, x20, [x0, #_thread_offset_to_callee_saved_x19_x20]',
    skip: [['/* save current thread', '#endif', 55, 87]],
    title: 'z_arm64_context_switch：存舊執行緒（節錄）',
    focus: {
      save: { has: 'stp	x19, x20, [x1, #_thread_offset_to_callee_saved_x19_x20]', refs: ['sw-rg'] },
      dmb: { has: 'dmb sy', refs: ['sw-rg'] },
      pub: { has: 'str	x1, [x1, #___thread_t_switch_handle_OFFSET]', refs: ['sw-sh'] },
    },
  })
  .p('另一邊，要換上某個執行緒的 CPU 先在這裡等旗標：')
  .code({
    file: KSMP, fn: 'static inline void z_sched_switch_spin(struct k_thread *thread)', near: 157,
    focus: { loop: { has: 'while (*shp == NULL) {', refs: ['sw-c1', 'sw-sh'] } },
  })
  .p('下圖假設 CPU1 剛好在這時挑到 <code>low</code>。看它憑什麼知道可以開始跑：')
  .fig(SWITCH)
  .p('等的時間很短：存幾個暫存器就結束。這次執行中 <code>low</code> 固定在 CPU0，CPU1 沒有挑它，所以迴圈沒有真的轉。')
  .aside('原始碼註解說明，<code>z_swap</code> 走的路會等到快要切換時才把舊執行緒放回清單（<code>z_smp_switch_requeue</code>），避免幾個 CPU 互相等對方的旗標而卡成一圈。', { kind: 'deep', title: '進階（可跳過）：兩條換人路徑放回清單的時機' })
  .conclude('放回清單的執行緒在 switch_handle 變成非零之前，任何 CPU 都不能開始跑它。',
    { proof: 'GDB 停在 <code>z_arm64_context_switch</code> 第一行：<code>low</code> 已在清單排頭，<code>low.switch_handle</code> 仍是 <code>0</code>', cite: [KSMP, '* This exists to treat an unavoidable SMP race when threads swap --'] })

  .verify('<p>整條路跑完，停在 <code>high</code> 醒來後的第一個寫入（<code>verify/ch14-wake.gdb64</code>、<code>ch14-app</code>）：</p>' +
    '<ol><li><code>high</code> 在 <code>cpu=0</code> 執行，寫下 <code>high_cpu=0</code>；此時 <code>low_finished=0</code>，<code>low</code> 是被中途換下的。</li>' +
    '<li><code>cpus[0].current=high</code>、<code>cpus[1].current=waker</code>，<code>low</code> 在 ready queue（<code>QUEUED</code>）。</li>' +
    '<li>序列埠 <code>wake: waker_cpu=1 high_cpu=0 low_finished_first=0</code>、<code>latency_under_5ms=1</code>：遠早於 <code>low</code> 的 200 ms。</li></ol><p>重跑方法：<code>west build -b qemu_cortex_a53/qemu_cortex_a53/smp &lt;repo&gt;/apps/smp -d build-smp-app</code>（在 <code>~/zephyrproject</code>），再於 repo 根目錄執行 <code>verify/ch14-run.sh ch14-wake ch14-app</code>。</p>' +
    '<p><b>回答本章的問題：</b>CPU1 把 <code>high</code> 放進共用清單、在 <code>pending_ipi</code> 記下要通知誰、寫 <code>ICC_SGI1R</code> 發中斷；CPU0 進中斷，在返回前自己挑到 <code>high</code> 並切換。</p>')
  .emit();
