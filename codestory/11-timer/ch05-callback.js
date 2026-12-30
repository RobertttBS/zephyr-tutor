// 第 5 回：到期之後：回呼、週期與等待
const { P, r, APP, TO, TM, CLK, T, L, axis } = require('./common.js');
const K = 'zephyr/include/zephyr/kernel.h';

// 補圖
const Z = axis(18, 25, 50, 28), F = axis(18, 25, 156, 28), s14 = { size: 14 };
const cb = (ax, t, y, h) => ({ shape: 'bar', x: ax.at(t) + 1, y, w: 11, h, tone: 'warn' });
const DRIFT = { type: 'timeline', id: 'drift', title: '先排下一次，回呼花的時間不會累加',
  alt: '上排在第 4、7、10 格到期，下一次排在第 13 格，間隔都是 3。下排假設回呼做完才排，變成第 4、8、12 格到期，一次比一次晚', width: 390, height: 208,
  legend: '橘色是回呼在跑，半格長是舉例。虛線是排好、還沒到的下一次。第一段是 4，因為啟動時多加 1 格。到期只能落在格線上，所以下排等滿 3 格（7.5）要到第 8 格才到期。上排的 4、7、10 是 GDB 量的，下排是假設，不是 Zephyr 的做法。',
  items: {
    t1: L(18, 20, 'Zephyr：先排下一次，再跑回呼'),
    a1: Z.seg(0, 4, '4', { tone: 'ok' }), a2: Z.seg(4, 7, '3', { tone: 'ok' }), a3: Z.seg(7, 10, '3', { tone: 'ok' }), a4: Z.seg(10, 13, '3', { tone: 'mute' }),
    k1: cb(Z, 4, 74, 12), k2: cb(Z, 7, 74, 12), k3: cb(Z, 10, 74, 12),
    p1: T(Z.at(4), 94, '4', s14), p2: T(Z.at(7), 94, '7', s14), p3: T(Z.at(10), 94, '10', s14), p4: T(Z.at(13), 94, '13', s14),
    t2: L(18, 126, '假設：回呼做完，才從那時起算'),
    b1: F.seg(0, 4, '4'), c1: cb(F, 4, 156, 28), b2: F.seg(4.5, 8, '等滿 3 格'), c2: cb(F, 8, 156, 28), b3: F.seg(8.5, 12, '等滿 3 格'), c3: cb(F, 12, 156, 28),
    q1: T(F.at(4), 188, '4', s14), q2: T(F.at(8), 188, '8（慢 1）', { size: 14, tone: 'red' }), q3: T(F.at(12), 188, '12（慢 2）', { size: 14, tone: 'red' }),
  }, edges: {}, hot: [] };

const room = x => ({ shape: 'box', x, y: 142, w: 116, h: 64 });
const SYN = { type: 'anim', id: 'syn', title: '計時器到期，順手叫醒在等它的執行緒',
  alt: 'main 呼叫 k_timer_status_sync 後掛到 tm_sync 的 wait_q 睡著。到期函式把次數加 1，取出 main 放回 ready queue。中斷結束後 main 繼續跑', width: 390, height: 236,
  legend: 'thread_state 和 status 是 GDB 量的，最後歸零依原始碼。程式碼節錄自 2 個函式。',
  code: { cite: TM, lines: ['if (result == 0U) {', '    if (timer_armed(timer)) {', '        (void)z_pend_curr(&timer_lock, key, &timer->wait_q, K_FOREVER);', 'timer_disarm(timer);', 'timer_count_inc(timer);', 'z_sched_ready_locked(thread);', 'result = timer_count(timer);'] },
  items: {
    tm: { shape: 'box', x: 100, y: 34, w: 184, h: 48, label: 'tm_sync', sub: '計時中，次數 0' },
    hd: { shape: 'box', x: 295, y: 34, w: 170, h: 48, label: '到期函式', sub: '在 SysTick 中斷裡跑', tone: 'accent' },
    rC: room(70), rW: room(195), rR: room(320),
    tC: T(70, 98, 'CPU', s14), tW: T(195, 98, 'tm_sync 的 wait_q', s14), tR: T(320, 98, 'ready queue', s14),
    idle: { shape: 'box', x: 70, y: 142, w: 92, h: 44, label: 'idle' },
    main: { shape: 'box', x: 70, y: 142, w: 92, h: 44, label: 'main', sub: '執行中', tone: 'accent' },
    st: L(12, 198, 'tm_sync 的 status = 0x80000000', s14), ts: L(12, 220, 'main 的 thread_state = 0x02', s14),
  }, edges: {}, hidden: ['hd', 'idle', 'ts'],
  steps: [
    { say: 'main 啟動 20 ms 的 tm_sync，再呼叫 k_timer_status_sync。次數是 0，表示還沒到期過。', line: 0, hot: ['tm', 'main'] },
    { say: 'main 掛到 tm_sync 的 wait_q 上睡著，CPU 換 idle 跑。', line: 2, show: ['idle', 'ts'], set: { main: { x: 195, sub: 'PENDING', tone: 'warn' } }, hot: ['main'] },
    { say: '到期了，中斷打斷 idle，CPU 去跑到期函式。tm_sync 只響一次，所以不再計時，次數加 1。', line: 4, show: ['hd'], set: { idle: { sub: '被打斷', tone: 'mute' }, tm: { sub: '不再計時，次數 1' }, st: { label: 'tm_sync 的 status = 0x1' } }, hot: ['hd', 'idle', 'tm', 'st'] },
    { say: '到期函式取出 wait_q 的排頭 main，放回 ready queue。main 可以跑了，但還沒輪到它。', line: 5, set: { main: { x: 320, sub: 'QUEUED', tone: 'ok' }, ts: { label: 'main 的 thread_state = 0x80' } }, hot: ['main', 'ts'] },
    { say: '中斷結束，排程器換 main 跑。它從睡著的那一行往下走，讀到次數 1，再把次數歸零。', line: 6, hide: ['hd', 'idle', 'ts'], set: { main: { x: 70, sub: '執行中', tone: 'accent' }, tm: { sub: '不再計時，次數 0' }, st: { label: 'tm_sync 的 status = 0x0' } }, hot: ['main', 'tm', 'st'] } ] };

P.chapter({ series: __dirname + '/series.json', n: 5 })
  .recall('上回說到，SysTick 中斷把到期的節點摘下來，呼叫節點裡的 <code>fn</code>。<code>k_timer</code> 的節點，<code>fn</code> 指向 <code>z_timer_expiration_handler</code>。')

  .section('從節點找回是哪一個計時器，執行你的函式', {
    goal: '看懂回呼是怎麼被呼叫的，以及它在什麼地方執行。',
    problem: '到期函式拿到的只有節點的位址。要找回整個 <code>k_timer</code>，才知道你給的回呼是哪一個。' })
  .code({
    file: K, fn: 'struct k_timer {', title: 'struct k_timer（節錄）', from: 'struct _timeout timeout;', to: 'uint32_t status;', end: 'void *user_data;',
    skip: [['/* wait queue', '*/'], ['/* runs in ISR', '*/'], ['/* runs in the context', '*/'], ['/* timer period', '*/'], ['/* timer status', '*/']],
    focus: {
      to: { has: 'struct _timeout timeout;', refs: ['f-to'] },
      wq: { has: '_wait_q_t wait_q;', refs: ['f-wq'] },
      fn: { has: 'void (*expiry_fn)(struct k_timer *timer);', refs: ['f-fn'] },
      st: { has: 'uint32_t status;', refs: ['f-st'] },
    },
  })
  .p(`節點 ${r('f-to', '<code>timeout</code> 就嵌在 <code>k_timer</code> 開頭')}。到期函式用 <code>CONTAINER_OF</code>（由成員的位址倒推出外層結構位址的巨集）找回整個物件。`, { cite: [TM, 'struct k_timer *timer = CONTAINER_OF(t, struct k_timer, timeout);'] })
  .fig({
    type: 'struct', id: 'kt', name: 'struct k_timer（56 B）', fields: [
      { id: 'f-to', name: 'timeout', type: 'struct _timeout', note: '串列節點：前後指標、dticks、fn，24 B' },
      { id: 'f-wq', name: 'wait_q', note: '在等這個計時器的執行緒' },
      { id: 'f-fn', name: 'expiry_fn', note: '到期時呼叫你的函式' },
      { id: 'f-stop', name: 'stop_fn', note: '停掉時呼叫' },
      { id: 'f-per', name: 'period', note: '週期；K_NO_WAIT 表示一次' },
      { id: 'f-st', name: 'status', note: '最高位元＝還在計時，其餘＝到期次數' },
      { id: 'f-ud', name: 'user_data', note: '你自己的資料' },
    ],
  })
  .code({
    file: TM, fn: 'void z_timer_expiration_handler(struct _timeout *t)',
    from: '/* invoke timer expiry function */', to: 'key = k_spin_lock(&timer_lock);', toNear: 176,
    title: '呼叫你的回呼（節錄）',
    focus: {
      u: { has: 'k_spin_unlock(&timer_lock, key);', near: 168, refs: ['f-fn'] },
      c: { has: 'expiry_fn(timer);', refs: ['f-fn'] },
    },
  })
  .p('在呼叫你的函式前先解鎖，之後再上鎖。這裡的 <code>expiry_fn</code> 就是 <code>K_TIMER_DEFINE</code> 給的第二個參數。')
  .p('它執行在<b>中斷裡</b>，不屬於任何執行緒。CPU 的 <code>IPSR</code> 暫存器記著目前在處理哪一種例外（0 表示一般執行緒），讀到 15 就是 SysTick 中斷。所以回呼必須很短，而且<b>不能睡覺或等待</b>：沒有自己的執行緒可以睡。')
  .conclude('到期函式用 CONTAINER_OF 找回 k_timer，解鎖後呼叫 expiry_fn；它在 SysTick 中斷裡執行。',
    { proof: 'GDB：<code>on_expiry B ipsr=15</code>，<code>A</code>、<code>C</code> 相同（<code>verify/ch11-expire.gdb</code>）；輸出 <code>three: order=BAC at=3,5,10 ipsr=15</code>' })

  .section('週期計時器不越跑越晚', {
    goal: '看懂週期計時器在呼叫回呼之前，就先排好下一次。',
    problem: '如果回呼做完才排下一次，回呼花的時間會累加在週期上，越跑越晚。' })
  .code({
    file: TM, fn: 'void z_timer_expiration_handler(struct _timeout *t)',
    from: 'if (!K_TIMEOUT_EQ(timer->period, K_NO_WAIT) &&', to: 'timer_count_inc(timer);',
    skip: [['/* Exploit', '*/']],
    title: '重新排隊（在回呼之前）',
    focus: {
      abs: { has: 'next = K_TIMEOUT_ABS_TICKS(k_uptime_ticks() + next.ticks);', refs: ['g-1', 'g-2', 'g-3'] },
      add: { has: 'z_add_timeout(&timer->timeout, z_timer_expiration_handler,' },
      one: { has: 'timer_disarm(timer);' },
      cnt: { has: 'timer_count_inc(timer);' },
    },
  })
  .p('週期性時，用「<b>現在的 tick 加週期</b>」算出絕對時刻再排隊。在到期處理迴圈裡，<code>k_uptime_ticks()</code> 回傳的是這個節點<b>應該</b>到期的那一格，不是實際執行到這行的時刻，所以即使中斷晚了一點，下一次仍落在原本的格線上。非週期時只把「還在計時」的位元清掉。', { cite: [TO, 'if (this_cpu_announcing()) {'] })
  .code({
    file: APP, fn: '__noinline void lab_periodic(void)', from: 'reset_log();', to: 'uint32_t status = k_timer_status_get(&tm_period);',
    title: '30 ms 的週期計時器',
    focus: { st: { has: 'k_timer_start(&tm_period, K_MSEC(30), K_MSEC(30));', refs: ['g-1'] } },
  })
  .p('下圖比較兩種做法，看到期的格數有沒有越差越多：')
  .fig(DRIFT)
  .p('下排的回呼在第 4.5 格做完，從那時起要等滿 3 格，得等到第 8 格的格線。每次都多出來的 1 格會累積。上排從「應該到期的那一格」加 3，回呼多久都不影響。')
  .fig({
    type: 'table', id: 'per', title: '回呼執行時看到的狀態（GDB，B12）',
    cols: ['第幾次', '第幾個 tick', 'status', 'tm_period 重排後自己的 dticks'],
    rows: [
      { id: 'g-1', cells: ['1', '4', '0x80000001', '3'] },
      { id: 'g-2', cells: ['2', '7', '0x80000002', '3'] },
      { id: 'g-3', cells: ['3', '10', '0x80000003', '1'] },
    ],
    caption: '第 1 次是 4 而不是 3（啟動時多加的 1），之後每次剛好隔 3。第 3 次的下一次到期是第 13 個 tick，但 main 在第 12 個 tick 到期、排在它前面，所以它只記和 main 差的 1。',
  })
  .p('<code>k_timer_status_get</code> 回傳到期次數並歸零，所以輸出是 <code>periodic: status=3</code>。')
  .conclude('週期計時器在回呼之前就用絕對時刻排好下一次，之後每隔 3 個 tick 到期一次，不累積誤差。',
    { proof: 'GDB：回呼裡節點已經在串列上（<code>linked=1</code>），相對開始的 tick 是 4、7、10（<code>verify/ch11-period.gdb</code>）' })

  .section('讓執行緒睡到計時器到期', {
    goal: '看懂 k_timer_status_sync 和到期函式怎麼一起讓執行緒醒來。',
    problem: '回呼在中斷裡執行，不適合做耗時的事。想讓一個執行緒在到期時接手，它要能先睡著，到期時被叫醒。' })
  .code({
    file: TM, fn: 'uint32_t z_impl_k_timer_status_sync(struct k_timer *timer)',
    from: 'k_spinlock_key_t key = k_spin_lock(&timer_lock);', to: 'key = k_spin_lock(&timer_lock);', toNear: 448,
    end: 'SYS_PORT_TRACING_OBJ_FUNC_EXIT(k_timer, status_sync, timer, result);',
    title: '等待的一方（節錄）',
    focus: {
      r0: { has: 'if (result == 0U) {', refs: ['syn-main'] },
      pd: { has: '(void)z_pend_curr(&timer_lock, key, &timer->wait_q, K_FOREVER);', refs: ['syn-main'] },
    },
  })
  .p(`次數是 0（啟動或上次讀取之後還沒到期過），而且還在計時，就用 Ch7 第 5 回的 <code>z_pend_curr</code> 睡到 <code>wait_q</code> 上，${r('syn-main', '狀態變成 PENDING')}。叫醒的一方在到期函式的後半：`, { cite: [TM, '/* Arm the timer and reset its expiry count. */'] })
  .code({
    file: TM, fn: 'void z_timer_expiration_handler(struct _timeout *t)',
    from: 'LOCK_SCHED_SPINLOCK {', to: 'z_sched_ready_locked(thread);',
    title: '叫醒的一方（節錄）',
    focus: {
      h: { has: 'thread = z_waitq_head_locked(&timer->wait_q);', refs: ['syn-main'] },
      u: { has: 'unpend_thread_no_timeout(thread);', refs: ['syn-main'] },
      rd: { has: 'z_sched_ready_locked(thread);', refs: ['syn-main'] },
    },
  })
  .p(`${r('syn-main', '取 wait queue 排頭、移出、放回 ready queue')}。中斷結束時排程器再決定換不換人。main 等的是 20 ms 的計時器，看它在三個地方之間怎麼移動：`)
  .fig(SYN)
  .p('叫醒 main 的不是你的回呼，而是到期函式本身。所以 <code>tm_sync</code> 沒有設回呼（給的是 <code>NULL</code>），main 照樣會醒。')
  .conclude('status_sync 讓執行緒睡在計時器的 wait_q 上，到期函式取出它、放回 ready queue。',
    { proof: 'GDB：<code>main state=0x2 waiter is main=1</code>，到期後 <code>main state=0x80 status=0x1</code>（<code>verify/ch11-period.gdb</code>）；輸出 <code>sync: count=1 at=3</code>' })

  .verify('<p><a href="../../codeviz/11-timer/overview.html">用總覽頁一步一步走一遍</a>。整條路：啟動時換算成 dticks 排進串列，硬體定到排頭，中斷算出經過格數，摘下到期節點，呼叫到期函式，函式重排、執行回呼、叫醒等待者。</p>', { fig: {
    type: 'flow', id: 'all', nodes: [
      { id: 'n1', label: 'k_timer_start', sub: 'dticks=5', kind: 'code', col: 0, row: 0 },
      { id: 'n2', label: 'timeout_list', sub: '只記差值', kind: 'mem', col: 1, row: 0 },
      { id: 'n3', label: 'SysTick', sub: '定到排頭', kind: 'hw', col: 0, row: 1 },
      { id: 'n4', label: 'announce', sub: '扣時間、取出', kind: 'code', col: 1, row: 1 },
      { id: 'n5', label: '到期函式', sub: '重排 · 回呼', kind: 'code', col: 1, row: 2 },
      { id: 'n6', label: '等待的執行緒', sub: '回 ready queue', kind: 'ok', col: 0, row: 2 },
    ],
    edges: [ { from: 'n1', to: 'n2', kind: 'data' }, { from: 'n2', to: 'n3', kind: 'call' }, { from: 'n3', to: 'n4', kind: 'call' }, { from: 'n4', to: 'n5', kind: 'call' }, { from: 'n5', to: 'n6', kind: 'data' } ],
  } })
  .emit();
