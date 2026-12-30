// 第 4 回：中斷來了，扣時間、取出到期的
const { P, r, APP, TO, LS, ST, CORE, T, L, axis } = require('./common.js');

// 補圖
const s14 = { size: 14 }, one = (i, label) => ({ shape: 'bar', x: 21 + i * 100, y: 72, w: 98, h: 34, label, tone: 'accent' });
const REM = { type: 'timeline', id: 'rem', title: '只通報滿格的部分，零頭留到下一次',
  alt: '從基準點起累積的 cycle 切成三個 120000，剩下一點零頭。通報 3 個 tick，基準點往前挪 3 格，零頭從新的基準點算起', width: 390, height: 196,
  legend: '零頭的長度沒有量，圖上特別畫大。',
  items: {
    v0: { shape: 'vline', x: 20, y: 92, h: 92 }, v3: { shape: 'vline', x: 320, y: 92, h: 92, tone: 'accent' }, 
    a: one(0, '120,000'), b: one(1, '120,000'), c: one(2, '120,000'), r: { shape: 'bar', x: 321, y: 72, w: 40, h: 34, label: '零頭', tone: 'warn' },
    t0: L(8, 24, '舊的基準點', s14), t3: T(320, 24, '現在', { size: 14, x: 361 }),
    n: { shape: 'bar', x: 21, y: 118, w: 298, h: 30, label: '滿 3 格 → 通報核心 3 個 tick' },
    b0: T(320, 156, '新的基準點', { size: 14, tone: 'accent' }), b1: T(195, 182, '下次中斷從新的基準點開始量，零頭不會丟', s14),
  }, edges: {}, hot: ['n'] };

const Q = axis(18, 22, 100, 30), dn = { size: 14 };
const LAP = { type: 'anim', id: 'lap', title: '中斷晚到，也一個到期點一個到期點地走',
  alt: '一次通報 5 格。第一圈走 3 格到 106，摘下 B 並執行它的函式。第二圈走 2 格到 108，摘下 A 並執行它的函式。迴圈結束，排頭是 C', width: 390, height: 214,
  walk: { href: '../../codeviz/11-timer/delta.html', label: '逐步看四次中斷' },
  legend: '藍色虛線是 curr_tick 的位置，「還沒處理」是程式裡的 announce_remaining。「一次通報 5」是舉例；B12 量到的是分兩次通報，先 3 再 2。長度按比例，順序依原始碼。',
  code: { cite: TO, lines: ['while (announce_remaining > 0) {', '    z_timeout_q_advance(dt);', '    curr_tick += dt;', '    announce_remaining -= dt;', '    while ((t = z_timeout_q_pop_due()) != NULL) {', '        handler(t);', 'reprogram_next(0);'] },
  items: {
    cur: { shape: 'box', x: 94, y: 26, w: 152, h: 34, label: 'curr_tick = 103', tone: 'accent' },
    left: { shape: 'box', x: 290, y: 26, w: 152, h: 34, label: '還沒處理：5 格' },
    tQ: L(18, 64, 'timeout_list', dn),
    B: Q.seg(0, 3, 'B=3'), A: Q.seg(3, 5, 'A=2'), C: Q.seg(5, 10, 'C=5'), m: Q.seg(10, 16, 'main=6'),
    v: { shape: 'vline', x: Q.at(0), y: 100, h: 48, tone: 'accent' },
    d3: T(Q.at(3), 132, '106', dn), d5: T(Q.at(5), 132, '108', dn), d10: T(Q.at(10), 132, '113', dn), d16: T(Q.at(16), 132, '119', { size: 14, x: 368 }),
    real: L(Q.at(5) - 5, 152, '↑ 實際時間已經到這裡', { size: 14, tone: 'warn' }),
    fn: { shape: 'box', x: 195, y: 188, w: 330, h: 36, label: 'B 的 fn', tone: 'ok' },
  }, edges: {}, hidden: ['fn'],
  steps: [
    { say: '假設中斷晚到 2 格，一次通報 5。核心記的 curr_tick 還停在 103，落後實際時間 5 格。', line: 0, hot: ['cur', 'left', 'real'] },
    { say: '排頭 B 差 3 格，只把 B 扣成 0。後面的人都不用動。', line: 1, set: { B: { label: 'B=0', tone: 'mute' } }, hot: ['B'] },
    { say: 'curr_tick 往前走 3 格，到 106。5 格裡還有 2 格沒處理。', line: 2, set: { v: { x: Q.at(3) }, cur: { label: 'curr_tick = 106' }, left: { label: '還沒處理：2 格' } }, hot: ['cur', 'left'] },
    { say: 'B 是 0，摘下來執行它的 fn。這時核心說的「現在」是 106，正是 B 該到期的那一格。', line: 5, hide: ['B'], show: ['fn'], set: { fn: { label: '執行 B 的 fn，現在是 106' } }, hot: ['fn'] },
    { say: '還剩 2 格，再走一圈。排頭換成 A，差 2 格：A 扣成 0，curr_tick 走到 108。', line: 2, hide: ['fn'], set: { A: { label: 'A=0', tone: 'mute' }, v: { x: Q.at(5) }, cur: { label: 'curr_tick = 108' }, left: { label: '還沒處理：0 格' } }, hot: ['A', 'cur', 'left'] },
    { say: '摘下 A，執行它的 fn。A 看到的「現在」是 108，也是自己該到期的那一格。', line: 5, hide: ['A'], show: ['fn'], set: { fn: { label: '執行 A 的 fn，現在是 108' } }, hot: ['fn'] },
    { say: '5 格走完，離開迴圈。排頭是 C，還差 5 格，拿去定下一次中斷。', line: 6, hide: ['fn'], hot: ['C'] } ] };

P.chapter({ series: __dirname + '/series.json', n: 4 })
  .recall('上回說到，SysTick 定在排頭 B 到期的時刻。串列是 B=3、A=2、C=5、main=6，硬體只知道「大約 3 格後叫我」。')

  .section('先算出到底過了幾個 tick', {
    goal: '看懂中斷一進來，核心怎麼把硬體的 cycle 換回 tick。',
    problem: 'tickless 之下，一次中斷代表的不一定是 1 格。可能是 3 格，也可能是 100 格。中斷裡的第一件事是量出到底過了多久。' })
  .code({
    file: ST, fn: '__attribute__((interrupt("IRQ"))) void sys_clock_isr(void)',
    from: 'k_spinlock_key_t key = sys_clock_lock();', to: 'timer_core_announce_from(key);',
    skip: [['/* Commit', '*/'], ['#if defined(CONFIG_SYSTEM_TIMER_LPM_COMPANION_COUNTER)', '#endif /* CONFIG_SYSTEM_TIMER_LPM_COMPANION_COUNTER */']],
    title: 'sys_clock_isr（節錄）',
    focus: {
      lk: { has: 'k_spinlock_key_t key = sys_clock_lock();' },
      cy: { has: 'cycle_count += overflow_cyc;', refs: ['rem-a', 'rem-b', 'rem-c', 'rem-r'] },
      an: { has: 'timer_core_announce_from(key);', refs: ['rem-n'] },
    },
  })
  .p(`這個函式由 SysTick 中斷直接呼叫。它先上鎖（單核時就是關中斷，Ch7 第 2 回），再把這次倒數完的 cycle 記進軟體帳本，然後交給通用計時器程式換算。這段叫 <b>announce</b>：向核心「通報」時間過了多少。`)
  .code({
    file: CORE, fn: 'static void timer_core_announce_from(k_spinlock_key_t key)',
    from: 'timer_core_ticks_t dticks = timer_core_delta_ticks();', to: 'sys_clock_announce_locked(timer_core_ticks_clamp(dticks), key);',
    skip: [['#if defined(TIMER_CORE_BACKEND_RELOAD)', '#endif'], ['#if !defined(TIMER_CORE_BACKEND_RELOAD)', '#endif'], ['/* The baseline', '*/']],
    focus: {
      d: { has: 'timer_core_ticks_t dticks = timer_core_delta_ticks();', refs: ['rem-n'] },
      b: { has: 'timer_core_advance_baseline(dticks);', refs: ['rem-b0'] },
      a: { has: 'sys_clock_announce_locked(timer_core_ticks_clamp(dticks), key);', refs: ['rem-n'] },
    },
  })
  .p(`${r('rem-n', '<code>delta_ticks</code>：上次通報後的 cycle 數除以 120000')}，只取整數格。${r('rem-b0', '基準點往前挪這麼多格')}，不滿一格的零頭留到下一次。最後${r('rem-n', '把格數交給核心')}。第一次到期中斷時，累積的 cycle 比 3 × 120000 多一點：`)
  .fig(REM)
  .p('所以這次呼叫的是 <code>sys_clock_announce_locked(3)</code>。')
  .conclude('中斷裡先把經過的 cycle 換成整數個 tick，再通報核心；第一次到期中斷通報 3。',
    { proof: 'GDB 停在 <code>sys_clock_announce_locked</code>：<code>ticks=3</code>，此時 <code>ipsr=15</code>（SysTick）（<code>verify/ch11-expire.gdb</code>）' })

  .section('一次走一段，到期的取下來', {
    goal: '看懂迴圈怎麼消化通報的格數，讓到期的節點離開串列。',
    problem: '通報的格數可能橫跨好幾個到期點。要按順序處理，而且每個回呼執行時，「現在幾點」必須是它自己到期的那一格。' })
  .code({
    file: TO, fn: 'void sys_clock_announce_locked(uint32_t ticks, k_spinlock_key_t key)',
    from: 'while (announce_remaining > 0) {', to: 'inflight_timeout = NULL;',
    skip: [['/* Next event', '*/'], ['/* Advance curr_tick', '*/']],
    title: '通報迴圈（節錄）',
    focus: {
      gap: { has: 'int32_t dt = z_timeout_q_next_gap();', refs: ['lap-B', 'lap-A'] },
      adv: { has: 'z_timeout_q_advance(dt);', refs: ['lap-B', 'lap-A'] },
      cur: { has: 'curr_tick += dt;', refs: ['lap-cur'] },
      pop: { has: 'while ((t = z_timeout_q_pop_due()) != NULL) {', refs: ['lap-B', 'lap-A'] },
      call: { has: 'handler(t);', refs: ['lap-fn'] },
    },
  })
  .p(`迴圈每一圈走到下一個到期點：${r('lap-B', '讀排頭還差幾格')}（超過剩餘量就只走剩下的），${r('lap-B', '排頭扣掉')}，${r('lap-cur', '<code>curr_tick</code> 前進')}，然後${r('lap-B', '把 dticks 變成 0 的節點摘下來')}，${r('lap-fn', '呼叫它的 <code>fn</code>')}。`)
  .code({
    file: LS, fn: 'static inline void z_timeout_q_advance(int32_t dt)', title: '只扣排頭',
    focus: { a: { has: 't->dticks -= dt;', refs: ['lap-B', 'lap-A'] } },
  })
  .code({
    file: LS, fn: 'static inline struct _timeout *z_timeout_q_pop_due(void)', title: '排頭是 0 就摘下',
    focus: { p: { has: 'sys_dlist_remove(&t->node);', refs: ['lap-B', 'lap-A'] } },
  })
  .p('B12 的第一次中斷通報 3，剛好只走一圈：B 從 3 扣成 0，<code>curr_tick</code> 從 103 走到 106，摘下 B。迴圈的用處要到中斷晚到時才看得出來。下圖假設它晚了 2 格，看 <code>curr_tick</code> 停在哪幾格：')
  .fig(LAP)
  .p('<code>curr_tick</code> 沒有一口氣跳到 108，而是在 106 停一下，讓 B 在自己的那一格執行。A 的 2 本來就從 B 算起，B 走了之後不用改。')
  .p('注意<b>呼叫 handler 之前先解鎖</b>（程式碼中的 <code>k_spin_unlock</code>），做完再上鎖。這樣回呼裡可以安全地啟動或停掉其他計時器。')
  .aside('<code>inflight_timeout</code> 記著「現在正在執行哪一個」。到期函式執行時鎖是放開的，別人可能在這時取消它（例如更高優先級的中斷）。核心會在這個指標上做記號，讓到期函式查得出「我已經被取消了」，例如喚醒睡眠執行緒的 <code>z_thread_timeout</code> 查到記號就不叫醒。多核上，另一個 CPU 的取消者還會收到 <code>-EAGAIN</code>，表示函式還在跑。', { kind: 'deep', title: '進階（可跳過）：執行中的節點' })
  .conclude('每一圈只扣排頭、讓 curr_tick 走到下一個到期點，摘下 dticks 為 0 的節點並呼叫它的函式。',
    { proof: 'GDB 在第一次到期時：呼叫前串列 <code>B=3 A=2 C=5 main=6</code>（curr_tick=103），handler 裡是 <code>A=2 C=5 main=6</code>（curr_tick=106）（<code>verify/ch11-expire.gdb</code>）' })

  .section('處理完，排下一次', {
    goal: '看到四次中斷接力把四個節點全部處理完。',
    problem: '剛才的硬體倒數已經用完。不重新設定，SysTick 會照舊值一直重來，下一個到期點可能偏掉。' })
  .code({
    file: TO, fn: 'static void reprogram_next(uint32_t ticks_elapsed)',
    focus: { s: { has: 'sys_clock_set_timeout(next_timeout(ticks_elapsed), false);', refs: ['q-1', 'q-2', 'q-3', 'q-4'] } },
  })
  .p('迴圈結束後呼叫 <code>reprogram_next(0)</code>，沿用第 3 回的 <code>next_timeout</code>。已過格數填 0，是因為排頭的 <code>dticks</code> 就從這次通報的時刻算起。通報之後，回呼可能又花掉一些時間。這些時間在寫硬體時，由第 3 回的 <code>done</code> 扣掉。', { cite: [TO, 'reprogram_next(0);'] })
  .fig({
    type: 'table', id: 'four', title: '四次中斷（GDB，B12）',
    cols: ['中斷', '通報', 'curr_tick', '取下', '取下後的串列', '下一次'],
    rows: [
      { id: 'q-1', cells: ['①', '3', '106', 'B', 'A=2, C=5, main=6', '2'] },
      { id: 'q-2', cells: ['②', '2', '108', 'A', 'C=5, main=6', '5'] },
      { id: 'q-3', cells: ['③', '5', '113', 'C', 'main=6', '6'] },
      { id: 'q-4', cells: ['④', '6', '119', 'main', '（空）', '2147483647'] },
    ],
    caption: '第 ④ 次的到期函式是 z_thread_timeout，它把睡著的 main 放回 ready queue。',
  })
  .p('第 ④ 個節點取出後呼叫的是另一種函式，它屬於睡著的執行緒：', { cite: ['zephyr/kernel/sched.c', 'z_sched_wake_thread_locked(thread);', 342] })
  .aside('<code>sys_clock_announce_locked</code> 的最後，若開了時間片（<code>CONFIG_TIMESLICING</code>）還會呼叫 <code>z_time_slice</code> 決定要不要換人。B12 關掉了時間片，串列裡才只有本章的節點。', { kind: 'deep', title: '進階（可跳過）：時間片' })
  .conclude('每次到期處理完都依新的排頭重定硬體；四次中斷通報 3、2、5、6，串列清空後定到上限。',
    { proof: 'GDB：<code>announce ticks=3, 2, 5, 6</code>，之後 <code>set_timeout(2)、(5)、(6)、(2147483647)</code>（<code>verify/ch11-expire.gdb</code>）' })

  .verify('<p>四個節點按到期順序離開串列，<code>curr_tick</code> 從 103 走到 119，剛好是各段 dticks 的總和（3+2+5+6 = 16）。</p>', { fig: {
    type: 'memory', id: 'line', title: '時間線（寬度依格數）',
    regions: [
      { id: 'l-b', label: '到 B', sub: '3 格', w: 3, cls: 'data' }, { id: 'l-a', label: '到 A', sub: '2 格', w: 2, cls: 'meta' },
      { id: 'l-c', label: '到 C', sub: '5 格', w: 5, cls: 'data' }, { id: 'l-m', label: '到 main', sub: '6 格', w: 6, cls: 'meta' },
    ],
    ptrs: [ { id: 'l-0', label: '103', at: 'l-b' }, { id: 'l-1', label: '106', at: 'l-a' }, { id: 'l-2', label: '108', at: 'l-c' }, { id: 'l-3', label: '113', at: 'l-m' }, { id: 'l-4', label: '119', at: 'l-m:end' } ],
  } })
  .next('節點離開串列後呼叫了它的 fn。計時器的 fn 是什麼？它怎麼執行你的回呼、怎麼讓週期計時器重新排隊？')
  .emit();
