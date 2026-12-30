// 第 1 回：沒事做的時候，先算能睡多久
const { P, T, LEFT, S14, bar, series, r, IDLE, PM, TO, APP } = require('./common.js');

const BUD = { type: 'timeline', id: 'bud', title: '睡 10 ms，要等到第 2 條 tick 線', alt: '呼叫時這個 tick 已經過了 4 毫秒。第 1 條 tick 線只睡到 6 毫秒，不夠；第 2 條線睡到 16 毫秒，滿 10 毫秒', width: 390, height: 226,
  legend: '長度按比例。呼叫時這個 tick 已經過了 4 ms，這是舉例；算到 2 個 tick 是實測。',
  items: {
    e0: { shape: 'vline', x: 60, y: 122, h: 156, tone: 'mute' }, e1: { shape: 'vline', x: 180, y: 122, h: 156, tone: 'warn' }, e2: { shape: 'vline', x: 300, y: 122, h: 156, tone: 'ok' },
    h0: T(60, 30, '上一個 tick', { size: 14 }), h1: T(180, 30, '第 1 個 tick', { size: 14 }), h2: T(300, 30, '第 2 個 tick', { size: 14 }),
    now: T(108, 64, '現在', { size: 14 }),
    want: bar(108, 92, 120, 'k_msleep(10)', 'accent'),
    s1: bar(108, 134, 72, '6 ms', 'warn'), t1: T(190, 134, '太早，沒睡滿', LEFT),
    s2: bar(108, 176, 192, '16 ms，睡滿了', 'ok'), t2: T(310, 176, '2 個 tick', S14),
    foot: T(180, 212, '相鄰兩條線隔 1 個 tick，也就是 10 ms', { size: 14 }),
  }, edges: {} };

const PATHS = { type: 'timeline', id: 'paths', title: '兩條路差在中斷什麼時候打開', alt: '回傳 false 時，k_cpu_idle 停住 CPU，叫醒後馬上打開中斷，接著執行 ISR。回傳 true 時，pm_state_set 停住 CPU，叫醒後先由 PM 收尾，idle 才打開中斷，ISR 晚一點執行', width: 390, height: 300,
  legend: '時間由左往右，長度不按比例。灰色虛線框是 CPU 停住。順序依原始碼，沒有量時間。',
  items: {
    wake: { shape: 'vline', x: 216, y: 162, h: 236, tone: 'accent' }, wt: T(216, 24, 'SysTick 叫醒 CPU', { tone: 'accent' }),
    fh: T(8, 60, '回傳 false', LEFT),
    f1: T(8, 92, 'CPU', S14), f2: bar(56, 92, 50, 'idle', 'plain'), 'p-false': bar(108, 92, 108, 'k_cpu_idle', 'mute'), f3: bar(218, 92, 44, 'ISR', 'ok'), f4: bar(264, 92, 56, 'main', 'plain'),
    g1: T(8, 124, '中斷', S14), g2: bar(56, 124, 160, '擋住', 'warn'), g3: bar(218, 124, 164, '打開', 'ok'),
    th: T(8, 184, '回傳 true', LEFT),
    t1: T(8, 216, 'CPU', S14), t2: bar(56, 216, 50, 'idle', 'plain'), t3: bar(108, 216, 108, 'pm_state_set', 'mute'), t4: bar(218, 216, 60, 'PM 收尾', 'accent'), t5: bar(280, 216, 44, 'ISR', 'ok'), t6: bar(326, 216, 56, 'main', 'plain'),
    u1: T(8, 248, '中斷', S14), u2: bar(56, 248, 222, '擋住', 'warn'), 'p-true': bar(280, 248, 102, '打開', 'ok'),
    u3: T(280, 276, '由 idle 打開', S14), g4: T(224, 152, 'k_cpu_idle 自己打開', S14),
  }, edges: {} };

P.chapter({ series, n: 1 })
  // ── 1 ──
  .section('認識沒事做時執行的那個執行緒', {
    goal: '知道 CPU 閒下來時跑的是哪一段程式，以及它第一件事是什麼。',
    problem: 'CPU 不會自己停下來。所有執行緒都在等的時候，它還是得執行某段指令。核心為此準備一個優先級最低的執行緒，叫 <b>idle thread</b>（閒置執行緒）。要省電，就得從它下手。' })
  .p('範例的 <code>main</code> 用 <code>k_msleep</code> 睡覺。它一睡，就沒有別的執行緒要跑，於是輪到 idle thread。先看範例怎麼記錄「這次睡覺，核心做了什麼」：')
  .code({ file: APP, fn: 'static void nap(const char *tag, int32_t ms)', title: '範例：睡一次，印出選到什麼',
    focus: { s: { has: 'k_msleep(ms);' }, p: { has: 'pm_entries == before ? "k_cpu_idle"' } } })
  .p('<code>pm_entries</code> 是範例自己的計數器，只有進入某個電源狀態時才加 1（第 4 回）。沒有變，就代表只做了最普通的待命。接著看 idle thread 的迴圈開頭：')
  .code({ file: IDLE, fn: 'void idle(void *unused1, void *unused2, void *unused3)', from: 'while (true) {', to: 'unsigned int key = arch_irq_lock();',
    skip: [['/* SMP systems', '*/'], ['/* Note weird API', '*/']], title: 'idle（迴圈開頭）',
    focus: { lk: { has: 'unsigned int key = arch_irq_lock();', refs: ['i-lock'] } } })
  .p(`它是一個永遠不結束的迴圈。第一件事是${r('i-lock', '關中斷')}：接下來要看「離下一件事還有多久」，如果中途有中斷進來加了新的計時器，算出來的數字就舊了。<code>SMP</code> 那一段是多核心用的，這裡是單核。`)
  .p('idle thread 是核心開機時建立的一般執行緒，有自己的堆疊。特別的是它的優先級排在所有執行緒之後，而且永遠不會去等任何東西，所以排程器任何時候都找得到一個能跑的執行緒。省電的決定放在這裡很自然：只要 CPU 跑到這一段，就代表現在沒有別的工作。')
  .fig({ type: 'chain', id: 'loop', title: 'idle 迴圈一圈', items: [
    { id: 'i-lock', fn: '關中斷：arch_irq_lock', depth: 0 },
    { id: 'i-calc', fn: '算還能睡多久：_kernel.idle', depth: 0 },
    { id: 'i-ask', fn: '問 PM：pm_system_suspend', depth: 0 },
    { id: 'i-wfi', fn: '回傳 false 才走：k_cpu_idle', depth: 1 } ] })
  .aside('<p><b>中斷</b>是硬體打斷 CPU、叫它先去執行另一段程式的機制，那段程式叫 ISR（interrupt service routine）。「關中斷」不是讓硬體不發出訊號，而是讓 CPU 暫時不理；訊號會掛著等。<code>arch_irq_lock</code> 回傳的 <code>key</code> 記著上鎖前的狀態，之後交給 <code>arch_irq_unlock</code> 還原。</p>', { kind: 'note', title: '先補兩個詞：中斷和關中斷' })
  .conclude('沒有其他執行緒要跑時，CPU 執行 idle thread；它每一圈先關中斷，再做後面的判斷。',
    { proof: 'GDB 停在 <code>pm_system_suspend</code>：目前執行緒是 idle thread、<code>BASEPRI=0x20</code>（<code>verify/ch12-idle.gdb</code>）' })

  // ── 2 ──
  .section('算出離下一件事還有多久', {
    goal: '得到一個以 tick 為單位的數字：最多可以睡這麼久。',
    problem: '睡得越深，醒來越慢。要決定睡多深，先得知道「最晚什麼時候非醒不可」。核心裡有一條依到期時間排序的 timeout 串列（Ch11），下一個到期的時間就是答案。' })
  .code({ file: IDLE, fn: 'void idle(void *unused1, void *unused2, void *unused3)', from: '#ifdef CONFIG_PM', to: 'system_suspended = pm_system_suspend(_kernel.idle);',
    skip: [['/* Value preserving', '*/'], ['* Call the suspend hook', '*/']], title: 'idle（CONFIG_PM=y 時）（節錄）',
    focus: { n: { has: '_kernel.idle = (int32_t)z_get_next_timeout_expiry();', refs: ['t-b'] },
             a: { has: 'system_suspended = pm_system_suspend(_kernel.idle);' } } })
  .p('<code>z_get_next_timeout_expiry</code> 回傳的是 <b>tick</b> 數。tick 是核心計時的最小單位，這個 build 每秒 100 個 tick，1 個 tick 是 10 ms。結果存在 <code>_kernel.idle</code>，也當參數傳給 <code>pm_system_suspend</code>。<code>CONFIG_PM</code> 是 System PM（整個系統的電源管理）的開關。',
     { cite: [TO, 'uint32_t z_get_next_timeout_expiry(void)'] })
  .p('範例的前幾次睡眠，idle 算到的數字比要求的多 1。原因是登記相對時間的 timeout 時，核心多加 1 個 tick：現在可能正在某個 tick 的中間，不加就會睡不滿。下圖以 10 ms 為例，看哪一條 tick 線才真的睡滿：',
     { cite: [TO, '* the current tick. Rounding up by one tick guarantees'] })
  .fig(BUD)
  .p('執行緒呼叫時，核心不知道離下一條線多近，所以多等一條。這就是 Ch11 第 2 回的「再加 1」；只有在到期處理的迴圈裡重新排隊才不加。範例每次實際量到的數字：')
  .fig({ type: 'table', id: 'ticks', title: '要求的時間和 idle 算到的數字（GDB，B15）',
    cols: ['main 呼叫', '換算', 'idle 算到'],
    rows: [ { id: 't-a', cells: ['<code>k_msleep(10)</code>', '1 tick', '<b>2</b>'] },
            { id: 't-b', cells: ['<code>k_msleep(50)</code>', '5 tick', '<b>6</b>'] },
            { id: 't-c', cells: ['<code>k_msleep(300)</code>', '30 tick', '<b>31</b>'] },
            { id: 't-d', cells: ['<code>k_msleep(800)</code>', '80 tick', '<b>81</b>'] },
            { id: 't-f', cells: ['<code>k_sleep(K_FOREVER)</code>', '沒有期限', '<b>2147483647</b>'], cls: 'hot' } ] })
  .p('換算很直接：每秒 100 個 tick，毫秒數除以 10 就是 tick 數。除不盡時無條件進位：15 ms 算 2 個 tick，1 ms 也算 1 個。',
     { cite: ['zephyr/include/zephyr/sys/clock.h', '#define Z_TIMEOUT_MS(t)       Z_TIMEOUT_TICKS((k_ticks_t)k_ms_to_ticks_ceil64(MAX(t, 0)))'] })
  .p('最後一列值得注意。沒有任何 timeout 在排隊時，這個 build 回傳的不是「永遠」，而是一個很大的上限 <code>0x7fffffff</code>，讓計時器偶爾仍叫醒 CPU，系統時間才不會走掉。只有打開 <code>CONFIG_SYSTEM_CLOCK_SLOPPY_IDLE</code>（容許系統時間失準）才回傳 <code>K_TICKS_FOREVER</code>，這個 build 沒有打開。',
     { cite: [[TO, 'if (IS_ENABLED(CONFIG_SYSTEM_CLOCK_SLOPPY_IDLE) &&', 349], [TO, 'return SYS_CLOCK_MAX_WAIT - ticks_elapsed;']] })
  .aside('<p>可以把 timeout 串列想成手機裡排好的鬧鐘，睡前只看最近的那一個。</p>', { kind: 'analogy', title: '像睡前看鬧鐘', limit: '鬧鐘只叫醒你一次；核心裡任何中斷（例如某個周邊收到資料）都能提早叫醒 CPU，所以這個數字是「最多」，不是「一定」。' })
  .conclude('idle 用下一個 timeout 算出最多能睡幾個 tick；睡 10 ms 得到 2，沒有期限得到 0x7fffffff。',
    { proof: 'GDB：<code>ticks=2</code>、<code>6</code>、<code>31</code>、<code>81</code>；<code>forever: ticks=2147483647</code>（<code>verify/ch12-policy.gdb</code>、<code>verify/ch12-idle.gdb</code>）' })

  // ── 3 ──
  .section('PM 不接手時照常待命', {
    goal: '看懂 pm_system_suspend 回傳 true 和 false 各走哪條路。',
    problem: '不是每次閒下來都值得進電源狀態。只剩 10 ms 時，進出深度睡眠的時間可能比睡到的還長。idle 要能知道「PM 有沒有處理掉這次睡眠」。' })
  .code({ file: IDLE, fn: 'void idle(void *unused1, void *unused2, void *unused3)', from: 'if (system_suspended) {', to: '}', toNear: 75,
    title: 'idle（分成兩條路）（節錄）',
    focus: { y: { has: 'arch_irq_unlock(key);', refs: ['paths-p-true'] }, n: { has: 'k_cpu_idle();', refs: ['paths-p-false'] } } })
  .p(`<code>true</code> 代表 PM 已經睡過一次、也醒來了，idle 只要${r('paths-p-true', '打開中斷')}。<code>false</code> 代表 PM 什麼都沒做，idle ${r('paths-p-false', '呼叫 <code>k_cpu_idle</code>')}。它在 Cortex-M 上執行 <code>WFI</code> 指令（wait for interrupt，停住 CPU 直到有中斷），返回時中斷是打開的。把兩條路上下對齊，看 CPU 醒來之後、ISR 執行之前多了什麼：`,
     { cite: ['zephyr/arch/arm/core/cortex_m/cpu_idle.c', 'SLEEP_IF_ALLOWED(__WFI);'] })
  .fig(PATHS)
  .p('<code>false</code> 那條路醒來就打開中斷。<code>true</code> 那條路由 <code>pm_state_set</code>（第 4 回）讓 CPU 睡，醒來後 PM 先收尾，idle 才打開中斷。')
  .aside('<p>走 <code>false</code> 這條路時，<code>_kernel.idle</code> 仍然不是 0。叫醒 CPU 的是 SysTick；它的 ISR <code>sys_clock_isr</code>（<code>zephyr/drivers/timer/cortex_m_systick.c</code>）處理完到期的 timeout 後，會呼叫 <code>_arch_isr_direct_pm</code>，它看到非 0 就清掉，再呼叫 <code>pm_system_resume</code>。因為沒有進過任何電源狀態，<code>pm_system_resume</code> 檢查旗標後什麼都不做。GDB 實測：進入時 <code>_kernel.idle=2</code>，旗標是 0。</p>',
     { kind: 'deep', title: '進階（可跳過）：沒睡深時，ISR 也會呼叫一次 resume' })
  .conclude('pm_system_suspend 回傳 false 時，idle 改用 k_cpu_idle 做最普通的待命；回傳 true 時 idle 只負責打開中斷。',
    { proof: 'GDB：剩 2 個 tick 那次停在 <code>arch_cpu_idle</code>；序列埠 <code>A sleep 10 ms -&gt; k_cpu_idle</code>（<code>verify/ch12-idle.gdb</code>）' })

  .verify('<p>在 <code>B15</code> 上停在 idle 的兩個點，驗收本回目標：它先算出 tick 數，再問 PM，PM 不接手時走一般待命。</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">ch12 A: ticks=2 idle=2 basepri=0x20 cur_is_idle=1\nch12 A: not suspended, arch_cpu_idle, _kernel.idle=2\nch12 B: ticks=6</pre><p>重跑：<code>verify/run.sh ch12-idle</code>。</p>')
  .next('idle 把「還能睡幾個 tick」交出去了。PM 手上有好幾個電源狀態，深淺不同。它用什麼規則挑一個？')
  .emit();
