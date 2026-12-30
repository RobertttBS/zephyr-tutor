// 第 1 回：讓一段程式不被中斷插隊
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-lab/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const APP = 'apps/lab/src/main.c';
const SEM = 'zephyr/kernel/sem.c';
const ASM = 'zephyr/include/zephyr/arch/arm/asm_inline_gcc.h';
const IRQ = 'zephyr/include/zephyr/irq.h';

// 圖：座標畫的圖，規則在 tools/figure-brief.md
const T = (x, y, label, o = {}) => ({ shape: 'text', x, y, label, ...o });
const SM = { size: 14 }, L = { anchor: 'start' }, LS = { anchor: 'start', size: 14 }, RS = { anchor: 'end', size: 14 };
const RACE = { type: 'anim', id: 'race', title: '兩次 give，計數卻只有 1（假設沒有保護）',
  alt: '執行緒讀到 0 之後被 ISR 打斷。ISR 把 count 改成 1。執行緒用舊的 0 加 1，寫回 1，蓋掉 ISR 的結果。count 應該是 2',
  width: 390, height: 206,
  legend: '依上表的三個動作推演，不是實測。進 ISR 之前，硬體會先保存執行緒的 r3，返回時還原，所以兩邊畫成兩格。',
  items: {
    tT: T(66, 22, '執行緒'), tM: T(195, 22, '記憶體'), tI: T(324, 22, 'ISR'),
    reg: { shape: 'box', x: 66, y: 82, w: 104, h: 56, label: '還沒讀', sub: '手上的 r3', tone: 'accent' },
    cnt: { shape: 'box', x: 195, y: 82, w: 90, h: 56, label: '0', sub: 'count' },
    isr: { shape: 'box', x: 324, y: 82, w: 104, h: 56, label: '還沒來', sub: '手上的 r3', tone: 'mute' },
    st: T(66, 134, '準備 give', SM), sh: T(195, 134, '應該是 0', SM),
    big: T(195, 180, '執行緒和 ISR 各 give 一次'),
  },
  edges: { rd: { from: 'cnt', to: 'reg' }, wi: { from: 'isr', to: 'cnt' }, wr: { from: 'reg', to: 'cnt' } },
  hidden: ['rd', 'wi', 'wr'],
  steps: [
    { say: 'count 是 0。執行緒要 give 一次，ISR 等一下也要 give 一次，所以最後應該是 2。', hot: ['cnt'] },
    { say: '執行緒先讀 count，r3 拿到 0。', set: { reg: { label: '0' }, st: { label: '讀完了' } }, show: ['rd'], hot: ['reg'] },
    { say: '就在這時 ISR 插進來，自己做完整的一次：讀 0、加 1、寫回 1。', set: { reg: { tone: 'warn' }, st: { label: '被打斷' }, isr: { label: '1', tone: 'accent' }, cnt: { label: '1' }, sh: { label: '應該是 1' } }, hide: ['rd'], show: ['wi'], hot: ['cnt'] },
    { say: 'ISR 返回。執行緒不知道 count 變過，r3 還是舊的 0。', set: { reg: { tone: 'accent' }, st: { label: '手上是舊值' }, isr: { label: '已返回', tone: 'mute' } }, hide: ['wi'], hot: ['reg'] },
    { say: '執行緒把 r3 加 1，得到 1。', set: { reg: { label: '1' }, st: { label: '改完了' } }, hot: ['reg'] },
    { say: '執行緒寫回 1，蓋掉 ISR 的結果。give 了兩次，count 只有 1。', set: { cnt: { tone: 'red' }, st: { label: '寫完了' }, sh: { label: '應該是 2' }, big: { label: 'ISR 的那次 give 不見了', tone: 'red' } }, show: ['wr'], hot: ['cnt'] },
  ] };
const NEST = { type: 'timeline', id: 'nest', title: '內層解鎖只還原自己看到的門檻，門還是關著',
  alt: '外層上鎖拿到 key 0x0，內層上鎖拿到 key 0x20。內層解鎖寫回 0x20，中斷仍然關著，外層解鎖寫回 0x0 才打開。如果內層解鎖一律寫 0，中斷會提早打開，外層還沒做完',
  width: 390, height: 292,
  legend: '橫軸是時間，不按比例。key 的值是 B10 的輸出；最下面一列是假設的錯誤寫法。',
  items: {
    v1: { shape: 'vline', x: 86, y: 102, h: 136, tone: 'mute' }, v2: { shape: 'vline', x: 156, y: 102, h: 136, tone: 'mute' },
    v3: { shape: 'vline', x: 300, y: 146, h: 222, tone: 'mute' }, v4: { shape: 'vline', x: 376, y: 146, h: 222, tone: 'mute' },
    t1: T(86, 18, '外層上鎖', SM), t2: T(160, 18, '內層上鎖', SM), t3: T(288, 18, '內層解鎖', SM), t4: T(382, 18, '外層解鎖', RS),
    lo: T(8, 58, '外層', L), n1: { shape: 'bar', x: 86, y: 58, w: 290, h: 28, label: '記住 key = 0x0' },
    li: T(8, 98, '內層', L), n2: { shape: 'bar', x: 156, y: 98, w: 144, h: 28, label: '記住 key = 0x20' },
    lb: T(8, 148, 'BASEPRI', LS), bp: { shape: 'bar', x: 86, y: 148, w: 290, h: 28, tone: 'ok', label: '0x20，中斷一直關著' },
    w0: T(8, 198, '如果內層解鎖一律寫 0：', { ...LS }),
    lw: T(8, 232, 'BASEPRI', LS), w1: { shape: 'bar', x: 86, y: 232, w: 214, h: 28, tone: 'ok', label: '0x20，關著' },
    w2: { shape: 'bar', x: 300, y: 232, w: 76, h: 28, tone: 'red', label: '開了' },
    w3: T(382, 272, '外層還沒做完，中斷就進得來', { ...RS, tone: 'red' }),
  }, edges: {}, hot: ['bp'] };

P.chapter({ series: __dirname + '/series.json', n: 1 })

  // ── 1 ────────────────────────────────────────────────
  .section('找出一行 C 可能在哪裡被打斷', {
    goal: '知道「把計數加 1」不是一個動作，中斷可以插在中間，讓其中一次加法消失。',
    problem: '這一章要講執行緒怎麼等待別人。最常見的等待對象是 <b>semaphore</b>（號誌）：它裡面有一個計數，give 加 1，take 減 1，減不下去就等。' +
      'give 可以由執行緒呼叫，也可以由 ISR（中斷服務函式）呼叫。所以同一個計數，隨時可能有兩個人要改。' })
  .p('先看 semaphore 的 give 在沒有人等待時做的事。這裡只看最內層的一行，外面那些 lock 和 wake 是後面幾回的主題：')
  .code({
    file: SEM, fn: 'void z_impl_k_sem_give(struct k_sem *sem)', title: 'z_impl_k_sem_give（節錄）',
    from: 'if (z_sched_wake(&sem->wait_q, 0, NULL)) {', to: 'resched = sem_handle_poll_events(sem);',
    focus: { add: { has: 'sem->count += (sem->count != sem->limit) ? 1U : 0U;', refs: ['t-l', 't-a', 't-s'] } },
  })
  .p('C 只有一行，但 Cortex-M3 沒有「直接把記憶體加 1」的指令。編譯器把它拆成三個動作：')
  .fig({
    type: 'table', id: 'rmw', title: '這一行編譯後的樣子（objdump，B10）',
    cols: ['動作', '指令', '做什麼'],
    rows: [
      { id: 't-l', cells: ['讀', '<code>ldrd r3, r2, [r0, #8]</code>', '把 <code>count</code> 讀進 r3，<code>limit</code> 讀進 r2'] },
      { id: 't-a', cells: ['改', '<code>cmp</code>、<code>addne r3, #1</code>', '在暫存器裡加 1，記憶體還是舊值'], cls: 'hot' },
      { id: 't-s', cells: ['寫', '<code>str r3, [r0, #8]</code>', '把 r3 寫回 <code>count</code>'] },
    ],
    caption: '中斷可以發生在任何兩條指令之間。最危險的位置是「讀」之後、「寫」之前。',
  })
  .p(`假設沒有任何保護。執行緒剛${r('t-l', '讀到')} 0，ISR 就插進來，也做了一次 give。ISR 返回後，執行緒的 r3 還是舊的 0，${r('t-a', '加 1')} 再${r('t-s', '寫回')}。看下圖時，比較 count 和「應該是」哪一步開始不同：`)
  .fig(RACE)
  .p('ISR 明明把 count 改成 1 了，執行緒卻不知道，照舊值算完就寫回 1，蓋掉 ISR 的結果。這種錯誤叫 <b>race condition</b>（競態）：結果取決於誰在哪個瞬間插進來。')
  .p('所以我們需要一種方法，讓「讀、改、寫」這一小段從頭到尾不被插隊。這種不能被插隊的程式段叫 <b>critical section</b>（臨界區）。')
  .conclude('count += 1 在 Cortex-M3 上是讀、改、寫三個動作；中斷如果插在讀和寫之間，其中一次加法會被蓋掉。',
    { proof: '<code>objdump -d --disassemble=z_impl_k_sem_give build-lab/zephyr/zephyr.elf</code>：<code>ldrd r3, r2, [r0, #8]</code>、<code>cmp r2, r3</code>、<code>it ne</code>、<code>addne r3, #1</code>、<code>str r3, [r0, #8]</code>。上圖的步驟是依這些指令推演的，真正的 <code>k_sem_give</code> 有上鎖，不會發生' })

  // ── 2 ────────────────────────────────────────────────
  .section('把中斷擋在門外', {
    goal: '進入臨界區時把中斷門檻升高，一般中斷進不來。',
    problem: '在只有一個 CPU 的機器上，能插隊的只有中斷。就連「換成別的執行緒」也是靠一個例外（PendSV，Ch4）完成的。所以只要擋住中斷，這段程式就不會被任何人打斷。' +
      '開關已經看過：Ch3 第 1 回用 <code>BASEPRI</code> 設門檻，數值大於或等於門檻的中斷都進不來；Ch3 第 2 回把所有一般中斷的優先級預設成 <code>0x20</code>。驅動用 <code>IRQ_CONNECT</code> 指定的優先級，核心會先加 1（Ch6 第 2 回），所以最重要也只到 <code>0x20</code>，一定被門檻擋住。' })
  .p('應用程式用的名字是 <code>irq_lock()</code>。在單核的 <code>B10</code> 上，它就是 <code>arch_irq_lock()</code>：', { cite: [IRQ, '#define irq_lock() arch_irq_lock()'] })
  .code({
    file: ASM, fn: 'static ALWAYS_INLINE unsigned int arch_irq_lock(void)',
    from: 'unsigned int key;', to: '#endif', toNear: 64,
    skip: [['#if defined(CONFIG_ARMV6_M_ARMV8_M_BASELINE)', '#endif'], ['/* Arm erratum 440977 (formerly 837070)', '*/']],
    focus: {
      get: { has: 'key = __get_BASEPRI();', refs: ['l-key'] },
      set: { has: '__set_BASEPRI_MAX(_EXC_IRQ_DEFAULT_PRIO);', refs: ['l-bp'] },
    },
    title: 'arch_irq_lock（節錄）',
  })
  .p(`兩個動作。第一，${r('l-key', '讀出目前的門檻')}，放進 <code>key</code>，這個值會當成回傳值。第二，${r('l-bp', '把門檻設成')} <code>0x20</code>。寫的是 <code>BASEPRI_MAX</code>，它和 <code>BASEPRI</code> 是同一個暫存器，差別是「新值更嚴格才寫入」。`)
  .fig({
    type: 'struct', id: 'lock', title: 'main 呼叫 irq_lock() 前後',
    structs: [
      { name: '呼叫前', fields: [
        { id: 'l-old', name: 'BASEPRI', val: '0x0', note: '全部放行' },
        { id: 'l-isr0', name: '一般中斷（優先級 ≥ 0x20）', val: '進得來', cls: 'ok' },
      ] },
      { name: '呼叫後', fields: [
        { id: 'l-bp', name: 'BASEPRI', val: '0x20', note: '數值 ≥ 0x20 的都擋住', cls: 'hot' },
        { id: 'l-isr1', name: '一般中斷（優先級 ≥ 0x20）', val: '進不來', cls: 'bad' },
        { id: 'l-key', name: 'key（回傳值）', val: '0x0', note: '上鎖前的 BASEPRI', cls: 'meta' },
      ] },
    ],
    caption: 'PendSV 的優先級最低（0xe0），也被擋住，所以上鎖期間不會換執行緒。NMI 和 fault 不受影響，它們不是一般中斷。',
  })
  .aside('原始碼註解列出仍然能打斷 CPU 的例外：NMI、fault、SVC，以及有開啟時的 zero latency IRQ。<code>B10</code> 沒有開 zero latency IRQ。<code>BASEPRI</code> 只擋數值大於或等於它的例外，這些例外的數值都比 <code>0x20</code> 小。', { kind: 'deep', title: '進階（可跳過）：哪些例外擋不住' })
  .conclude('irq_lock 把 BASEPRI 從 0 升到 0x20，擋住所有一般中斷和 PendSV，並回傳上鎖前的值 0 當作 key。',
    { proof: 'GDB 停在 <code>lab_irq_lock</code> 裡 <code>irq_lock()</code> 之後的 <code>k_busy_wait</code>：<code>p/x $basepri</code> → <code>0x20</code>（<code>verify/ch07-lock.gdb</code>）；<code>irq_nested: outer=0x0</code> 是第一次上鎖拿到的 key' })

  // ── 3 ────────────────────────────────────────────────
  .section('讓內層解鎖不會提早打開中斷', {
    goal: '上鎖的函式可以呼叫另一個也會上鎖的函式，直到最外層解鎖，中斷才打開。',
    problem: '核心函式常常一層呼叫一層，而且各自上鎖。假設解鎖的做法是「一律把 BASEPRI 寫成 0」：內層函式一解鎖，中斷就打開了，但外層的臨界區還沒做完。' +
      '所以解鎖時不能寫死 0，要恢復成「我進來之前的樣子」。上一節的 key 就是為了這件事。' })
  .code({
    file: ASM, fn: 'static ALWAYS_INLINE void arch_irq_unlock(unsigned int key)', title: 'arch_irq_unlock（節錄）',
    from: '#elif defined(CONFIG_ARMV7_M_ARMV8_M_MAINLINE)', to: '__set_BASEPRI(key);',
    focus: { set: { has: '__set_BASEPRI(key);', refs: ['nest-n1', 'nest-n2'] } },
  })
  .p('只有一行：把 key 寫回去。範例 <code>B10</code> 故意上鎖兩次，並把每一步看到的值印出來：')
  .code({
    file: APP, fn: 'void lab_irq_nested(void)',
    focus: {
      o:  { has: 'unsigned int outer = irq_lock();', refs: ['nest-n1'] },
      i:  { has: 'unsigned int inner = irq_lock();', refs: ['nest-n2'] },
      ui: { has: 'irq_unlock(inner);', refs: ['nest-bp', 'nest-t3'] },
      uo: { has: 'irq_unlock(outer);', refs: ['nest-t4'] },
    },
  })
  .p('把這四步依時間排開。上半是真實的做法，最下面一列是「一律寫 0」的假設，比較內層解鎖之後的差別：')
  .fig(NEST)
  .p(`關鍵在第二次上鎖：內層上鎖時門檻已經是 <code>0x20</code>，所以它拿到的 key 就是 ${r('nest-n2', '<code>0x20</code>')}。${r('nest-t3', '內層解鎖')}只是把 <code>0x20</code> 再寫一次，什麼都沒打開；外層解鎖寫回 <code>0x0</code>，門檻才真的降下來。`)
  .p('每一層只負責恢復自己看到的舊值，不需要知道外面還有幾層。所以 key 必須依相反順序還回去。')
  .conclude('irq_unlock 把 key 寫回 BASEPRI；內層拿到的 key 是 0x20，解鎖後門檻不變，要到最外層寫回 0 才打開中斷。',
    { proof: '<code>verify/serial.sh</code>：<code>irq_nested: outer=0x0 inner=0x20 after_inner=0x20 after_outer=0x0</code>', cite: [IRQ, 'passing each of the keys to irq_unlock() in the reverse order they were'] })

  // ── 4 ────────────────────────────────────────────────
  .section('讓被擋住的中斷晚到，而不是消失', {
    goal: '關中斷期間發生的事件，解鎖後還是會處理。',
    problem: '關中斷只有在「事件不會遺失」時才是安全的做法。如果計時器在臨界區裡到期，ISR 進不來，這次到期會不會就不見了？' })
  .p('範例讓一個 10 ms 的計時器在 <code>irq_lock</code> 期間到期。main 上鎖後空轉 40 ms（<code>k_busy_wait</code> 是原地空轉，不會讓出 CPU），再檢查 ISR 跑過幾次：')
  .code({
    file: APP, fn: 'void lab_irq_lock(void)', title: 'lab_irq_lock（節錄：後半段）',
    from: 'lock_isr_ran = 0;', to: 'k_busy_wait(1000);',
    focus: {
      start: { has: 'k_timer_start(&lock_timer, K_MSEC(10), K_NO_WAIT);', near: 135, refs: ['q-1'] },
      lk:    { has: 'unsigned int key = irq_lock();', refs: ['q-1'] },
      rd:    { has: 'uint32_t in_irq_lock = lock_isr_ran;', refs: ['q-3'] },
      ul:    { has: 'irq_unlock(key);', refs: ['q-4'] },
    },
  })
  .fig({
    type: 'table', id: 'pend', title: '計時器在 irq_lock 期間到期（GDB，B10）',
    cols: ['時刻', 'BASEPRI', 'SysTick 掛號', 'ISR 執行次數'],
    rows: [
      { id: 'q-1', cells: ['剛上鎖', '<code>0x20</code>', '—', '0'] },
      { id: 'q-2', cells: ['SysTick 時間到', '<code>0x20</code>', '0 → 1', '0'], cls: 'hot' },
      { id: 'q-3', cells: ['空轉 40 ms 之後', '<code>0x20</code>', '1', '0'] },
      { id: 'q-4', cells: ['<code>irq_unlock</code> 之後', '<code>0x0</code>', '1 → 0', '1'], cls: 'ok' },
    ],
    caption: 'SysTick 是 Cortex-M 內建的系統計時器中斷，核心的計時器都由它驅動。掛號就是 pending 位元（Ch4 第 4 回的 PENDSV 也是這種位元）。',
  })
  .p(`事件發生時，硬體先${r('q-2', '把 pending 位元設成 1')}，然後才檢查門檻。門檻擋住的是「執行」，不是「登記」。${r('q-4', '解鎖')}的那一刻，門檻降回 0，掛著的中斷立刻進來。`)
  .aside('pending 位元只有一個，所以同一個中斷在上鎖期間來兩次，也只記得一次。這是臨界區要短的一個理由；另一個理由是，關中斷多久，<b>所有</b>中斷就可能晚多久。核心計算時間不靠數 SysTick 進來幾次，而是讀計數器，留到 Ch11。', { kind: 'warn', title: '晚到也有代價' })
  .conclude('關中斷期間到期的計時器會留下 pending 位元，irq_unlock 之後 ISR 立刻執行；中斷晚到，但沒有消失。',
    { proof: 'GDB 在上鎖後的 <code>k_busy_wait</code> 執行 <code>finish</code>：<code>basepri=0x20 SysTick pending=1 lock_isr_ran=0</code>，接著停在 <code>lock_timer_isr</code>：<code>ipsr=15 basepri=0x0</code>。不接 GDB 時印出 <code>in_irq_lock=0 after=1</code>' })

  .verify('<p>不接 GDB 執行 <code>verify/serial.sh</code>，再用 <code>verify/run.sh ch07-lock</code> 對照：</p>' +
    '<ol><li>上鎖把 BASEPRI 從 0 設成 <code>0x20</code>，回傳舊值：<code>outer=0x0 inner=0x20</code>。</li>' +
    '<li>內層解鎖沒有打開中斷：<code>after_inner=0x20</code>；外層才打開：<code>after_outer=0x0</code>。</li>' +
    '<li>到期的計時器沒有遺失：上鎖期間 <code>in_irq_lock=0</code>，解鎖後 <code>after=1</code>。</li></ol>')
  .next('<code>irq_lock</code> 很好用，但打開 <code>sem.c</code> 會發現核心幾乎都不直接用它，而是寫 <code>k_spin_lock(&amp;lock)</code>，還要指定是哪一把鎖。只有一個 CPU 時，那把鎖到底記了什麼？下一回來量它有多大。')
  .emit();
