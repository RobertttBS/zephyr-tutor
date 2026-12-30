// 第 3 回：下一次中斷定在什麼時候
const { P, r, APP, TO, ST, CORE, CLK, T, L, axis } = require('./common.js');
const SYS = 'zephyr/include/zephyr/drivers/timer/system_timer.h';

// 補圖
const Q = axis(18, 34, 58, 32), H = axis(18, 34, 138, 32), dn = { size: 14 };
const ARM = { type: 'anim', id: 'arm', title: '排頭換人，才改硬體的倒數',
  alt: '啟動 A，排頭是 A，倒數設成 5 格。啟動 B，B 變成排頭，倒數改成 3 格。啟動 C，C 排在後面，倒數不動', width: 390, height: 206,
  legend: '一格是一個 tick，長度按比例；啟動三個計時器之間只過了不到 1 格，圖中省略。第 1 步的 100 格是依原始碼推算，沒有量。',
  items: {
    tQ: L(18, 24, 'timeout_list（左邊是排頭）'), none: L(18, 58, '空的', { tone: 'mute' }),
    A: Q.seg(0, 5, 'A=5'), B: Q.seg(0, 3, 'B=3'), C: Q.seg(5, 10, 'C=5'),
    tH: L(18, 104, 'SysTick 的倒數'), H: H.seg(0, 10.5, '最多 100 格（畫不下）', { tone: 'accent' }),
    x0: L(18, 172, '現在', dn), xH: T(H.at(3), 172, '3', dn), n: L(18, 194, '重設次數：0', { size: 15 }),
  }, edges: {}, hidden: ['A', 'B', 'C', 'xH'],
  steps: [
    { say: '一開始沒有人在等。硬體先定在很遠的地方，沒有要趕的事。', hot: ['H'] },
    { say: '啟動 A。串列原本是空的，所以 A 就是排頭。', hide: ['none'], show: ['A'], hot: ['A'] },
    { say: '排頭是新來的，硬體要改。倒數從很遠改成 5 格，對準 A 到期的時刻。', show: ['xH'], set: { H: { ...H.span(0, 5), label: '5 格' }, xH: { x: H.at(5), label: '5' }, n: { label: '重設次數：1' } }, hot: ['H', 'n'] },
    { say: '啟動 B。它比 A 早，插到最前面，排頭換成 B。硬體還定在第 5 格，太晚了。', show: ['B'], set: { A: { ...Q.span(3, 5), label: 'A=2' }, H: { tone: 'warn' } }, hot: ['B', 'H'] },
    { say: '再改一次，倒數縮成 3 格，對準 B 到期的時刻。', set: { H: { ...H.span(0, 3), label: '3 格', tone: 'accent' }, xH: { x: H.at(3), label: '3' }, n: { label: '重設次數：2' } }, hot: ['H', 'n'] },
    { say: '啟動 C。它排到最後面，排頭還是 B。最早到期的時刻沒有變，硬體不用動，重設次數還是 2。', show: ['C'], hot: ['C'] } ] };

const s14 = { size: 14 };
const WD = { type: 'timeline', id: 'wd', title: '倒數只要數「還剩下的」那一段（啟動 B 時）',
  alt: 'want 從上次中斷量到 B 到期，是 360000 個 cycle。其中 done 約 1000 已經走掉，剩下的 rel 約 359000 才是要倒數的量', width: 390, height: 190,
  legend: '長度不按比例：done 只有約 1,000，圖上特別畫大。rel 來自 GDB 讀到的 LOAD，done 是用 want 減 rel 反推的。',
  items: {
    v0: { shape: 'vline', x: 20, y: 96, h: 116 }, v1: { shape: 'vline', x: 86, y: 96, h: 116, tone: 'accent' }, v2: { shape: 'vline', x: 370, y: 96, h: 116 },
    want: { shape: 'bar', x: 21, y: 66, w: 348, h: 34, label: 'want = 3 × 120,000 = 360,000' },
    done: { shape: 'bar', x: 21, y: 122, w: 64, h: 34, label: 'done', tone: 'mute' },
    rel: { shape: 'bar', x: 87, y: 122, w: 282, h: 34, label: 'rel ≈ 359,000：要倒數的量', tone: 'accent' },
    t0: L(8, 24, '上次中斷', s14), t1: T(96, 24, '現在', { size: 14, tone: 'accent' }), t2: L(382, 24, 'B 到期', { size: 14, anchor: 'end' }),
    td: L(20, 172, '約 1,000，已經走掉', s14),
  }, edges: {}, hot: ['rel'] };

P.chapter({ series: __dirname + '/series.json', n: 3 })
  .recall('上回說到，timeout_list 只記差值：啟動 A、B、C 之後是 B=3、A=2、C=5。排頭就是最早到期的人。')

  .section('只有排頭改變了才去動硬體', {
    goal: '看懂三次插入裡，哪幾次需要重新設定硬體計時器。',
    problem: '硬體只需要知道「最早的那一個」。新節點排在後面時，硬體原本定的時間仍然正確，改它是白做工。' })
  .code({
    file: TO, fn: 'k_ticks_t z_add_timeout(struct _timeout *to, _timeout_func_t fn, k_timeout_t timeout)',
    from: 'if (z_timeout_q_insert(to, dticks) && !any_cpu_announcing()) {', to: 'sys_clock_set_timeout(next_timeout(ticks_elapsed), false);',
    title: 'z_add_timeout 的結尾（節錄）',
    focus: {
      cond: { has: 'if (z_timeout_q_insert(to, dticks) && !any_cpu_announcing()) {', refs: ['arm-A', 'arm-B', 'arm-C'] },
      set: { has: 'sys_clock_set_timeout(next_timeout(ticks_elapsed), false);', refs: ['arm-H'] },
    },
  })
  .p('<code>z_timeout_q_insert</code> 回傳 true 表示「新節點現在是排頭」。只有這時才往下呼叫。第二個條件 <code>!any_cpu_announcing()</code> 是說：如果核心正在處理到期（第 4 回），處理完會一起重設，這裡不用搶著做。')
  .p('依序啟動 A（40 ms）、B（20 ms）、C（90 ms）。看下面那條倒數，什麼時候才跟著變：')
  .fig(ARM)
  .p('倒數永遠對準排頭的右端。A 和 B 進來時各換了一次排頭，傳入 <code>sys_clock_set_timeout</code> 的是 5 和 3；C 沒有換排頭，這個函式沒有被呼叫。')
  .conclude('只有新節點成為排頭時才重設硬體；插入 A、B 各重設一次，插入 C 不重設。',
    { proof: 'GDB：<code>sys_clock_set_timeout(5)</code>、<code>(3)</code>，啟動 C 之後沒有呼叫（<code>verify/ch11-list.gdb</code>）' })

  .section('算出硬體還要等幾個 tick', {
    goal: '知道傳給硬體的數字怎麼算，以及串列是空的時候怎麼辦。',
    problem: '排頭的 dticks 是從 curr_tick 起算的。從那時到現在，硬體可能又走了幾格，要扣掉。另外，沒有任何人在等時，核心仍要偶爾醒來，否則時間紀錄會爆掉。' })
  .code({
    file: TO, fn: 'static uint32_t next_timeout(uint32_t ticks_elapsed)',
    skip: [['/*', '*/', 131], ['/*', '*/', 142], ['/* Otherwise', '/* Otherwise']],
    focus: {
      first: { has: 'k_ticks_t next = z_timeout_q_next_expiry();', refs: ['n-1'] },
      cap: { has: 'if (next == K_TICKS_FOREVER || next >= SYS_CLOCK_MAX_WAIT) {', refs: ['n-3'] },
      sub: { has: 'return (dticks > ticks_elapsed) ? (dticks - ticks_elapsed) : 0;', refs: ['n-1'] },
    },
  })
  .p(`${r('n-1', '讀排頭的 dticks')}，一般情況${r('n-1', '扣掉已經過的格數')}，已經過期就${r('n-2', '回 0')}。${r('n-3', '串列是空的、或排頭太遠')}時，回一個很大的上限值 <code>SYS_CLOCK_MAX_WAIT</code>（約 21 億格）。`, { cite: [SYS, '#define SYS_CLOCK_MAX_WAIT'] })
  .fig({
    type: 'table', id: 'nx', title: '三種情況',
    cols: ['情況', '回傳', 'B12 的例子'],
    rows: [
      { id: 'n-1', cells: ['排頭還沒到期', 'dticks − 已過格數', 'B：3 − 0 = 3'] },
      { id: 'n-2', cells: ['排頭已過期', '0', '沒有遇到'] },
      { id: 'n-3', cells: ['沒人在等', 'SYS_CLOCK_MAX_WAIT − 已過格數', '所有節點處理完時：2147483647'], cls: 'hot' },
    ],
  })
  .conclude('next_timeout 回傳「排頭的 dticks 減掉已經過的格數」，串列空的時候回傳上限值。',
    { proof: 'GDB：B 排頭時傳 3；最後一個節點到期後傳 <code>2147483647</code>（<code>verify/ch11-expire.gdb</code>）' })

  .section('把 tick 換成倒數值寫進硬體', {
    goal: '看懂「3 個 tick」最後變成 SysTick 的 LOAD。',
    problem: 'SysTick 只認 cycle，而且上次中斷之後已經走掉一些 cycle。要定的不是「3 × 120000」，而是「到目標時刻還剩多少」。' })
  .code({
    file: CORE, fn: 'static void timer_core_arm(uint32_t ticks)',
    from: 'timer_core_ticks_t span = TIMER_CORE_MAX_SPAN_TICKS;', to: 'timer_driver_set_reload(rel);', toNear: 741,
    skip: [['/* Deadline already', '/* Deadline already'], ['/* Only needed', '*/'], ['if (rel < TIMER_CORE_ALARM_MIN_CYCLES) {', '}', undefined, 714]],
    title: 'timer_core_arm（節錄）',
    focus: {
      want: { has: 'timer_core_cycles_t want = timer_core_span_cycles(span);', refs: ['wd-want'] },
      done: { has: 'timer_core_cycles_t done = timer_core_cycles_since(timer_core_last_cycle);', refs: ['wd-done'] },
      rel: { has: 'timer_core_cycles_t rel = (want > done) ? (want - done) : 0;', refs: ['wd-rel'] },
      cap: { has: 'rel = TIMER_CORE_MAX_ARM_CYCLES;' },
      set: { has: 'timer_driver_set_reload(rel);', refs: ['wd-rel'] },
    },
  })
  .p(`${r('wd-want', '<code>want</code> 是「從上次中斷到目標時刻」的 cycle 數')}，${r('wd-done', '<code>done</code> 是上次中斷到現在已經走掉的')}，${r('wd-rel', '相減才是還要倒數的量')}。超過硬體或模擬器的上限就截短（B12 在 QEMU 上是 1 秒），分好幾次走完。以啟動 B 為例：`)
  .fig(WD)
  .p('如果直接倒數 want，中斷會晚 done 那麼久。這一次 rel 沒有超過上限，不用截短。最後由驅動程式把 rel − 1 寫進 <code>LOAD</code>：')
  .code({
    file: ST, fn: 'static void timer_driver_set_reload(uint32_t cycles)',
    from: 'last_load = cycles;', to: 'SysTick->VAL = 0U;',
    focus: {
      load: { has: 'SysTick->LOAD = cycles - 1U;', refs: ['wd-rel'] },
      val: { has: 'SysTick->VAL = 0U;', refs: ['wd-rel'] },
    },
  })
  .p('<code>LOAD</code> 寫新的長度，<code>VAL</code> 寫 0 讓倒數立刻從新值開始。')
  .fig({
    type: 'table', id: 'ld', title: 'B12 實際寫進 LOAD 的值',
    cols: ['時刻', 'LOAD（cycle）', '約幾個 tick', '對應的量'],
    rows: [
      { cells: ['啟動 A 之後', '599,284', '5', 'want = 5 × 120000'] },
      { cells: ['啟動 B 之後', '359,027', '3', 'want = 3 × 120000'] },
      { cells: ['啟動 C 之後', '359,027', '3', '沒有重設'] },
      { cells: ['main 睡 1 秒（第 1 回）', '約 1,200 萬', '100', '101 tick 被 1 秒上限截短'] },
    ],
    caption: '599,284 比 600,000 少一點：少掉的是 done，再加上寫入時減的 1。',
  })
  .aside('<code>timer_core_arm</code> 開頭還有一個捷徑：如果這次算出的目標 tick 和硬體裡的一樣，就不重寫。重寫會讓倒數歸零重來，太頻繁時中斷可能永遠到不了。另外，剩餘量小到硬體抓不住時，會改用一個最小值。', { kind: 'deep', title: '進階（可跳過）：兩個保護' })
  .conclude('硬體倒數值是「目標時刻減掉已經走掉的 cycle」，超過上限就分段；插入 B 後 LOAD 約等於 3 個 tick。',
    { proof: 'GDB 讀 app 記下的 <code>LOAD</code>：<code>A=599284 B=359027 C=359027</code>（<code>verify/ch11-load.gdb</code>）' })

  .verify('<p>三次啟動之後，硬體只記得一件事：大約 3 格（B）之後叫我。其他人的等待都在串列裡，硬體不知道。</p>', { fig: {
    type: 'table', id: 'vt', title: '啟動三個計時器之後',
    cols: ['位置', '內容'],
    rows: [
      { cells: ['timeout_list', 'B=3, A=2, C=5'] },
      { cells: ['SysTick LOAD', '約 3 個 tick（到 B 到期為止）'], cls: 'ok' },
    ],
  } })
  .next('倒數數完，SysTick 中斷進來。CPU 要怎麼知道過了多久、誰到期了？')
  .emit();
