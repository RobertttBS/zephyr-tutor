// 第 2 回：三個鬧鐘排成一條串列
const { P, r, APP, TO, LS, TM, CLK, T, L, axis } = require('./common.js');
const K = 'zephyr/include/zephyr/kernel.h';

// 補圖
const Q = axis(18, 22, 126), N = axis(18, 22, 54), dn = { size: 14 };
const SEG = { type: 'anim', id: 'seg', title: '每個數字，都是時間軸上的一段',
  walk: { href: '../../codeviz/11-timer/delta.html', label: '逐步看插入怎麼改每個數字' },
  alt: '時間軸從現在開始。A 佔 0 到 5。B 插進來佔 0 到 3，A 剩 3 到 5。C 要等 10，扣掉 B 的 3 和 A 的 2，剩 5 到 10。main 要等 16，剩 10 到 16', width: 390, height: 190,
  legend: '一格是一個 tick，長度按比例。程式碼裡 to 是新來的，t 是正在和它比的那一個。',
  code: { cite: LS, lines: ['if (t->dticks > to->dticks) {', '    t->dticks -= to->dticks;', '    sys_dlist_insert(&t->node, &to->node);', '    return z_timeout_q_first() == to;', '}', 'to->dticks -= t->dticks;', 'sys_dlist_append(&timeout_list, &to->node);'] },
  items: {
    tN: L(18, 22, '新來的'), tQ: L(18, 94, 'timeout_list（左邊是排頭）'),
    A: Q.seg(0, 5, 'A=5'), B: Q.seg(0, 3, 'B=3'), C: Q.seg(5, 10, 'C=5'), m: Q.seg(10, 16, 'main=6'),
    n: N.seg(0, 3, 'B=3', { tone: 'accent' }),
    now: T(Q.at(0), 156, '0', dn), eB: T(Q.at(3), 156, '3', dn), eA: T(Q.at(5), 156, '5', dn), eC: T(Q.at(10), 156, '10', dn), eM: T(Q.at(16) - 4, 156, '16', dn),
    ax: T(195, 178, '從現在起第幾格到期', dn),
  }, edges: {}, hidden: ['B', 'C', 'm', 'n', 'tN', 'eB', 'eC', 'eM'],
  steps: [
    { say: '串列裡只有 A。它要等 5 格，前面沒有人，所以記 5。', line: 6, hot: ['A'] },
    { say: 'B 來了，只等 3 格。A 的 5 比 3 大，所以 B 要排在 A 前面。', line: 0, show: ['n', 'tN'], hot: ['n'] },
    { say: '前 3 格改由 B 代表，A 只留下剩的 2。A 的右端仍然在第 5 格，到期時間沒變。', line: 1, hide: ['n', 'tN'], show: ['B', 'eB'], set: { A: { ...Q.span(3, 5), label: 'A=2' } }, hot: ['A', 'B'] },
    { say: 'C 來了，要等 10 格，比前面兩個都晚。', show: ['n', 'tN'], set: { n: { ...N.span(0, 10), label: 'C=10' } }, hot: ['n'] },
    { say: 'C 走過 B：前 3 格已經由 B 代表，C 扣掉 3，剩 7。', line: 5, set: { n: { ...N.span(3, 10), label: 'C=7' } }, hot: ['n', 'B'] },
    { say: 'C 走過 A：再扣掉 A 的 2，剩 5。', line: 5, set: { n: { ...N.span(5, 10), label: 'C=5' } }, hot: ['n', 'A'] },
    { say: '後面沒有人了，C 接在尾端，記 5。三段加起來 3+2+5，正好是 C 要等的 10 格。', line: 6, hide: ['n', 'tN'], show: ['C', 'eC'], hot: ['C'] },
    { say: 'main 呼叫 k_msleep(150)，要等 16 格。同樣扣掉前面三段，剩 6，接在尾端。', line: 6, show: ['m', 'eM'], hot: ['m'] } ] };

const R1 = axis(18, 35, 54, 32), R2 = axis(18, 35, 134, 32), rt = { size: 14 };
const RM = { type: 'timeline', id: 'rm', title: 'A 走了，它那一段交給 C',
  alt: '停掉 A 之前是 B 3 格、A 2 格、C 5 格。停掉之後 A 的 2 格併進 C，C 變成 7 格，右端仍然在第 10 格', width: 390, height: 190,
  legend: '一格是一個 tick，長度按比例。',
  items: {
    t1: L(18, 22, '停掉 A 之前'), b1: R1.seg(0, 3, 'B=3'), a: R1.seg(3, 5, 'A=2', { tone: 'warn' }), c1: R1.seg(5, 10, 'C=5'),
    t2: L(18, 102, '停掉 A 之後'), b2: R2.seg(0, 3, 'B=3'), c: R2.seg(3, 10, 'C=2+5=7', { tone: 'accent' }),
    x0: L(R1.at(0), 168, '現在', rt), x3: T(R1.at(3), 168, '3', rt), x10: L(R1.at(10) - 72, 168, '第 10 格', { size: 14, anchor: 'end', x: R1.at(10) }),
  }, edges: {}, hot: ['c'] };

P.chapter({ series: __dirname + '/series.json', n: 2 })
  .recall('上回說到，核心用 tick 量時間，硬體計時器 SysTick 可以定任意長度的倒數。現在有三個人要等不同的時間，硬體卻只有一個。')

  .section('把毫秒換成還要幾個 tick', {
    goal: '看懂一個 k_timer 啟動時，核心算出的到期距離。',
    problem: '程式給的是毫秒，串列用的是 tick。而且「現在」通常落在某一格中間：如果只數 4 個格線，實際可能不到 40 毫秒。' })
  .code({
    file: APP, fn: '__noinline void lab_start_three(void)',
    title: '三個計時器，由長短交錯的順序啟動',
    focus: {
      a: { has: 'k_timer_start(&tm_a, K_MSEC(40), K_NO_WAIT);', refs: ['d-a'] },
      b: { has: 'k_timer_start(&tm_b, K_MSEC(20), K_NO_WAIT);', refs: ['d-b'] },
      c: { has: 'k_timer_start(&tm_c, K_MSEC(90), K_NO_WAIT);', refs: ['d-c'] },
    },
  })
  .p('<code>k_timer</code> 是核心提供的計時器物件。<code>k_timer_start</code> 的第二個參數是多久後到期，第三個是週期（<code>K_NO_WAIT</code> 表示只響一次）。<code>load_after</code> 那幾行是第 3 回要用的記錄，先略過。<code>K_MSEC(40)</code> 把毫秒換成 tick，不滿一格時進位，所以是 4。', { cite: [CLK, 'k_ms_to_ticks_ceil64', 127] })
  .p('<code>k_timer_start</code> 先把舊的排程取消，再呼叫 <code>z_add_timeout</code> 排隊。排隊的單位叫 <b>timeout</b>：一個「幾個 tick 後，呼叫哪個函式」的小節點，藏在 <code>k_timer</code> 裡面。', { cite: [TM, 'z_add_timeout(&timer->timeout, z_timer_expiration_handler, duration);'] })
  .code({
    file: TO, fn: 'k_ticks_t z_add_timeout(struct _timeout *to, _timeout_func_t fn, k_timeout_t timeout)',
    from: 'if (Z_IS_TIMEOUT_RELATIVE(timeout)) {', to: 'ticks = curr_tick + dticks;',
    skip: [['/*', '*/', 199]],
    title: 'z_add_timeout：算相對時間（節錄）',
    focus: {
      el: { has: 'ticks_elapsed = elapsed();' },
      d:  { has: 'dticks = timeout.ticks + ticks_elapsed +', refs: ['d-a', 'd-b', 'd-c'] },
      up: { has: '(this_cpu_announcing() ? 0 : 1);' },
    },
  })
  .p('<code>dticks</code> 是「從 <code>curr_tick</code> 起算還要幾格」。<code>curr_tick</code> 是核心最後一次記帳的 tick。三個項相加：要等的格數、記帳之後硬體又走過的格數（<code>elapsed()</code>）、再加 1。加 1 是因為「現在」可能在某一格中間，多一格才保證<b>至少</b>等滿。')
  .fig({
    type: 'table', id: 'conv', title: '三個計時器的換算（B12，啟動時 elapsed = 0）',
    cols: ['計時器', 'K_MSEC', 'tick', '+1 後的 dticks'],
    rows: [
      { id: 'd-a', cells: ['A', '40', '4', '<b>5</b>'] },
      { id: 'd-b', cells: ['B', '20', '2', '<b>3</b>'] },
      { id: 'd-c', cells: ['C', '90', '9', '<b>10</b>'] },
    ],
  })
  .aside('在到期處理的迴圈裡重新排隊時（<code>this_cpu_announcing()</code> 成立），本來就站在格線上，所以不加 1。週期計時器靠這點避免每次多一格，第 5 回會看到。同一個函式的 <code>else</code> 分支（上面沒有列出）處理「指定絕對 tick」的寫法。', { kind: 'deep', title: '進階（可跳過）：不加 1 的情況' })
  .conclude('相對時間換成 tick 後再加 1：A、B、C 分別是 5、3、10 個 tick 後到期。',
    { proof: 'GDB 停在 <code>sys_clock_set_timeout</code>：啟動 A 時傳入 5，啟動 B 時傳入 3（<code>verify/ch11-list.gdb</code>）' })

  .section('每一格只記和前一格差多少', {
    goal: '看懂三個節點插進串列後，各自存的數字。',
    problem: '如果每個節點存「還要幾格」，每過一格就要把<b>所有</b>節點減 1，人越多越慢。如果改成存「比前一個多幾格」，過一格只要動排頭。' })
  .p('串列本身是 <code>timeout_list</code>，一條<b>雙向串列</b>（每個節點記得前一個和後一個是誰）。每個節點是 <code>struct _timeout</code>：<code>node</code> 是串起來用的前後指標，<code>dticks</code> 是差值，<code>fn</code> 是到期要呼叫的函式。插入時從排頭往後走：')
  .code({
    file: LS, fn: 'static inline bool z_timeout_q_insert(struct _timeout *to, k_ticks_t dticks)',
    focus: {
      set: { has: 'to->dticks = dticks;', refs: ['seg-n'] },
      bef: { has: 't->dticks -= to->dticks;', refs: ['seg-A'] },
      sub: { has: 'to->dticks -= t->dticks;', refs: ['seg-n'] },
      app: { has: 'sys_dlist_append(&timeout_list, &to->node);', refs: ['seg-A'] },
      ret: { has: 'return z_timeout_q_first() == to;' },
    },
  })
  .p('沿路遇到比自己早的節點，就把自己的數字<b>減掉它的差值</b>：那段時間已經由它代表了。遇到比自己晚的節點，插在它前面，再把<b>它</b>的數字減掉我的，因為它和前面的距離變短了。走到尾端就接上去。回傳值說明「我是不是新的排頭」，第 3 回用得到。')
  .p('把每個節點畫成時間軸上的一段，左端是前一個到期的時刻，右端是自己到期的時刻。依序啟動 A、B、C，再讓 main 睡下，看每一段的右端有沒有移動：')
  .fig(SEG)
  .p('插隊只會改變一段的長短，不會移動任何人的右端。把某一段和它前面每一段的數字加起來，就是它還要等多久：C = 3+2+5 = 10。')
  .p('最後一步值得注意：<b>執行緒睡覺</b>（<code>k_msleep</code>）和計時器用的是同一條串列、同一種節點。差別只在 <code>fn</code> 指向哪個函式。')
  .conclude('timeout_list 依到期順序排列，每個 dticks 只記和前一個的差；A、B、C 依序插入後是 B=3、A=2、C=5。',
    { proof: 'GDB 走訪串列：<code>B=3 A=2 C=5</code>；main 睡著後 <code>B=3 A=2 C=5 main=6</code>（<code>verify/ch11-list.gdb</code>）' })

  .section('取消一個時，差值交給後面', {
    goal: '取消排在中間的 A，後面的人到期時間不能跟著提早。',
    problem: 'C 的 5 是「比 A 晚 5 格」。如果把 A 直接拿掉，C 就變成「比 B 晚 5 格」，提早了 2 格。' })
  .code({
    file: APP, fn: '__noinline void lab_cancel(void)', title: '啟動三個之後立刻停掉 A',
    from: 'lab_start_three();', to: 'k_timer_stop(&tm_a);',
    focus: { stop: { has: 'k_timer_stop(&tm_a);' } },
  })
  .p('<code>k_timer_stop</code> 會走到 <code>z_try_abort_timeout</code>，最後呼叫串列的移除函式：', { cite: [TM, '(void)z_try_abort_timeout(&timer->timeout);', 354] })
  .code({
    file: LS, fn: 'static inline bool z_timeout_q_remove(struct _timeout *to)',
    focus: {
      add: { has: 'n->dticks += to->dticks;', refs: ['rm-c'] },
      rm: { has: 'sys_dlist_remove(&to->node);', refs: ['rm-a'] },
    },
  })
  .p(`先把自己的差值${r('rm-c', '加到下一個節點')}，再${r('rm-a', '把自己摘掉')}。排在前面的 B 完全不受影響。比較上下兩排，看 C 的右端：`)
  .fig(RM)
  .p('C 的左端往前接到 B，右端沒有動：3 + 7 還是 10 格。')
  .conclude('取消節點時，把它的 dticks 加給下一個，其他節點的到期時間不變。',
    { proof: 'GDB：停掉 A 前 <code>B=3 A=2 C=5</code>，停掉後 <code>B=3 C=7</code>（<code>verify/ch11-cancel.gdb</code>）；輸出 <code>cancel: order=BC at=3,10</code>' })

  .verify('<p>把三次插入和一次取消串起來，任何時刻「從排頭加到某個節點」都等於它還要等的格數：</p>', { fig: {
    type: 'table', id: 'vt', title: '累加起來看',
    cols: ['時刻', '串列', 'C 還要等'],
    rows: [
      { cells: ['啟動 A、B、C 之後', 'B=3, A=2, C=5', '3+2+5 = 10'] },
      { cells: ['停掉 A 之後', 'B=3, C=7', '3+7 = 10'], cls: 'ok' },
    ],
  } })
  .next('串列排好了，排頭 B 在 3 格後到期。這個 3 要怎麼變成 SysTick 的倒數值？')
  .emit();
