// 第 5 回：放開鎖，同時睡著
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-lab/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const APP = 'apps/lab/src/main.c';
const SCH = 'zephyr/kernel/sched.c';
const SEM = 'zephyr/kernel/sem.c';
const TC = 'zephyr/kernel/thread.c';
const AF = 'zephyr/arch/arm/include/cortex_m/kernel_arch_func.h';

// 圖：座標畫的圖，規則在 tools/figure-brief.md
const T = (x, y, label, o = {}) => ({ shape: 'text', x, y, label, ...o });
const SM = { size: 14 }, L = { anchor: 'start' }, LS = { anchor: 'start', size: 14 }, RS = { anchor: 'end', size: 14 };
// x = 60 + ms * 4
const GAP = { type: 'timeline', id: 'gap', title: '叫醒來得太早，main 還沒睡著，所以落空',
  alt: 'main 在 0 毫秒檢查旗標，是 0。10 到 20 毫秒之間 ISR 設旗標並叫醒 main，但 main 還在空檔裡，沒有睡著。main 接著把 50 毫秒睡滿，70 到 80 毫秒之間才醒',
  width: 390, height: 262,
  legend: '長度按比例。ISR 畫在 15 ms、睡醒畫在 75 ms，實際是 10～20 ms 和 70～80 ms 之間（一格 10 ms，第 3 回），沒有量。',
  items: {
    c: T(8, 20, '檢查：旗標是 0，決定去睡', LS),
    vc: { shape: 'vline', x: 60, y: 49, h: 34, tone: 'mute' },
    m: T(8, 82, 'main', LS), g: { shape: 'bar', x: 60, y: 82, w: 80, h: 30, tone: 'warn', label: '空檔' }, slp: { shape: 'bar', x: 140, y: 82, w: 220, h: 30, label: '照原計畫睡 50 ms' },
    i: T(8, 150, 'ISR', LS), isr: { shape: 'bar', x: 115, y: 150, w: 10, h: 30, tone: 'red' }, it: T(136, 150, '叫醒 main，但它還沒睡：落空', { ...LS, tone: 'red' }),
    f: T(8, 196, '旗標', LS), f0: { shape: 'bar', x: 60, y: 196, w: 60, h: 26, label: '0' }, f1: { shape: 'bar', x: 120, y: 196, w: 240, h: 26, label: '1：早就設好了，main 沒再檢查' },
    x0: T(60, 240, '0', SM), x1: T(140, 240, '20', SM), x2: T(350, 240, '70～80 ms', SM),
  }, edges: { w: { from: 'isr', to: 'g', dashed: true } }, hot: ['isr'] };
const HAND = { type: 'timeline', id: 'hand', title: '自己先解鎖會露出空檔，把鎖交出去就不會',
  alt: '上半：檢查後自己解鎖再去排隊，中間中斷是開的，give 會落空。下半：把鎖和 key 交給 z_pend_curr，中斷從檢查一直關到排好隊，換人時才打開',
  width: 390, height: 292,
  legend: '橫軸是時間，不按比例。上半是假設的錯誤寫法，下半是原始碼的做法；順序依原始碼，沒有量時間。',
  items: {
    h1: T(8, 18, '如果 k_sem_take 自己先解鎖（錯）', LS),
    a: T(8, 54, 'high', LS), a1: { shape: 'bar', x: 60, y: 54, w: 82, h: 28, label: '檢查' }, a2: { shape: 'bar', x: 142, y: 54, w: 82, h: 28, label: '解鎖' }, a3: { shape: 'bar', x: 224, y: 54, w: 82, h: 28, label: '排隊' }, a4: { shape: 'bar', x: 306, y: 54, w: 76, h: 28, label: '換人' },
    b: T(8, 94, '中斷', LS), b1: { shape: 'bar', x: 60, y: 94, w: 82, h: 28, tone: 'ok', label: '關' }, b2: { shape: 'bar', x: 142, y: 94, w: 82, h: 28, tone: 'red', label: '開' }, b3: { shape: 'bar', x: 224, y: 94, w: 82, h: 28, tone: 'ok', label: '關' }, b4: { shape: 'bar', x: 306, y: 94, w: 76, h: 28, label: '開' },
    bad: T(183, 128, '這時 give，隊伍裡找不到 high', { ...SM, tone: 'red' }),
    h2: T(8, 174, '把鎖交給 z_pend_curr（原始碼）', LS),
    c: T(8, 210, 'high', LS), c1: { shape: 'bar', x: 60, y: 210, w: 82, h: 28, label: '檢查' }, c2: { shape: 'bar', x: 142, y: 210, w: 82, h: 28, label: '交出鎖' }, c3: { shape: 'bar', x: 224, y: 210, w: 82, h: 28, label: '排隊' }, c4: { shape: 'bar', x: 306, y: 210, w: 76, h: 28, label: '換人' },
    d: T(8, 250, '中斷', LS), d1: { shape: 'bar', x: 60, y: 250, w: 246, h: 28, tone: 'ok', label: '一直關著（BASEPRI = 0x20）' }, d4: { shape: 'bar', x: 306, y: 250, w: 76, h: 28, label: '開' },
  }, edges: {}, hot: ['b2', 'd1'] };
const EXC = { type: 'anim', id: 'exc', title: '門打開時，high 已經站在等待的隊伍裡',
  alt: 'high 關著中斷檢查 count，SysTick 只能在門外掛號。high 先搬進 lab_sem 的隊伍，再掛起 PendSV，最後才開門。第一個進來的 SysTick 看到排頭就是 high，之後 PendSV 才換人',
  width: 390, height: 300,
  legend: 'SysTick 是用 GDB 手動掛起的，這次沒有 give，第 6 步的虛線是「如果」。low 也在隊伍裡，排在 high 後面，圖中省略。第 3、4 步的先後依原始碼。',
  items: {
    o: T(66, 22, '在門外等的'), q: T(292, 22, 'high 站在哪裡'),
    tick: { shape: 'box', x: 66, y: 72, w: 104, h: 52, label: 'SysTick', sub: '掛號', tone: 'warn' },
    psv: { shape: 'box', x: 66, y: 148, w: 104, h: 52, label: 'PendSV', sub: '掛號', tone: 'warn' },
    rq: { shape: 'box', x: 292, y: 80, w: 180, h: 88 }, rqt: T(374, 50, 'ready queue', RS),
    wq: { shape: 'box', x: 292, y: 182, w: 180, h: 88 }, wqt: T(374, 152, 'lab_sem.wait_q', RS),
    high: { shape: 'box', x: 292, y: 90, w: 128, h: 50, label: 'high', sub: '狀態 0x80', tone: 'accent' },
    door: { shape: 'bar', x: 146, y: 118, w: 20, h: 200, tone: 'black' },
    dt: T(8, 254, '門（BASEPRI）= 0x20，關著', L),
    cpu: T(8, 282, 'CPU 在跑：high', L),
  },
  edges: { see: { from: 'tick', to: 'high', dashed: true } },
  hidden: ['tick', 'psv', 'see'],
  steps: [
    { say: 'high 上鎖後檢查 count，是 0，決定要等。門已經關上，它還在 ready queue。', hot: ['high'] },
    { say: 'high 走進 z_pend_curr，這時 SysTick 來了。門關著，它只能掛號等。', show: ['tick'], hot: ['tick'] },
    { say: 'high 把自己搬到 lab_sem 的隊伍，狀態變成 0x02。門還是關著。', set: { high: { y: 192, sub: '狀態 0x02' } }, hot: ['high'] },
    { say: 'arch_swap 掛起 PendSV，準備換人。現在兩個例外都在門外等。', show: ['psv'], hot: ['psv'] },
    { say: 'irq_unlock(0) 打開門。SysTick 比 PendSV 優先，所以它先進來。', hide: ['door'], set: { dt: { label: '門（BASEPRI）= 0，打開' }, o: { label: '進來的順序' }, psv: { sub: '② 掛號' }, tick: { sub: '① 執行中', tone: 'accent' }, high: { tone: 'plain' }, cpu: { label: 'CPU 在跑：SysTick 的 ISR' } }, hot: ['dt'] },
    { say: 'ISR 看到的排頭就是 high。如果它現在 give，一定找得到人。', show: ['see'], hot: ['high'] },
    { say: 'SysTick 做完才輪到 PendSV，它把 CPU 換給 idle。high 留在隊伍裡等。', hide: ['see', 'tick'], set: { psv: { sub: '② 執行中', tone: 'accent' }, cpu: { label: 'CPU：從 high 換成 idle' } }, hot: ['psv'] },
  ] };

P.chapter({ series: __dirname + '/series.json', n: 5 })
  .recall('上回說到，等待中的執行緒從 ready queue 移到 semaphore 自己的 wait queue，依優先級排好。但從「看到條件不成立」到「排進隊伍」之間還有好幾條指令，這段空檔會不會出事？')

  // ── 1 ────────────────────────────────────────────────
  .section('重現一次遺失的喚醒', {
    goal: '用一個故意寫錯的等待，看到執行緒錯過叫醒、一路睡到逾時。',
    problem: '最直覺的等待寫法是：「檢查旗標，還沒設好就去睡；ISR 設好旗標後把我叫醒。」每一句都合理，問題出在兩句之間。如果 ISR 剛好在<b>檢查之後、睡著之前</b>執行，會怎樣？' })
  .code({
    file: APP, fn: 'void flag_timer_isr(struct k_timer *timer)',
    title: '叫醒的一方：計時器 ISR',
    focus: { set: { has: 'flag_set = 1;', refs: ['gap-f1'] }, wk: { has: 'k_wakeup(flag_waiter);', refs: ['gap-isr'] } },
  })
  .code({
    file: APP, fn: 'void lab_lost_wakeup(void)', title: '等待的一方：故意寫錯',
    focus: {
      chk: { has: 'if (!flag_set) {', refs: ['gap-c'] },
      gap: { has: 'k_busy_wait(20000);', refs: ['gap-g'] },
      slp: { has: 'left = k_msleep(50);', refs: ['gap-slp'] },
    },
  })
  .p('真實程式的空檔只有幾條指令，很難剛好撞上。這裡用 <code>k_busy_wait</code> 把它放大到 20 ms，讓 10 ms 的計時器一定落在裡面。<code>k_msleep</code> 回傳「還剩多少毫秒沒睡」，提早被叫醒時會大於 0。看 ISR 執行的那一刻，main 睡著了沒有：')
  .fig(GAP)
  .p('ISR 落在空檔裡，這時 main 還在跑。輸出是 <code>lost_wakeup: flag=1 left=0</code>：旗標早就是 1，main 還是把 50 ms 睡完。')
  .p('<code>k_wakeup</code> 沒有出錯。它只叫醒正在睡的執行緒，對一個還在跑的執行緒，它什麼都不做，也不會留下記錄。這種情況叫<b>遺失的喚醒</b>（lost wakeup）。這裡睡 50 ms 還會醒；如果是 <code>K_FOREVER</code>，就再也醒不過來。',
     { cite: [TC, 'if (z_is_thread_sleeping(thread)) {', 1754] })
  .conclude('ISR 在「檢查」和「睡著」之間執行時，叫醒會落空：旗標已經是 1，main 仍然把 50 ms 睡滿。',
    { proof: '<code>verify/serial.sh</code>：<code>lost_wakeup: flag=1 left=0</code>；GDB 停在 ISR：<code>main state=0x80 flag=0</code>，main 還在 ready queue、不在睡（<code>verify/ch07-lock.gdb</code>）' })

  // ── 2 ────────────────────────────────────────────────
  .section('帶著鎖走進等待', {
    goal: '從檢查計數開始，鎖一路不放，直到執行緒已經排進隊伍。',
    problem: '要補上空檔，檢查和排隊必須在同一次上鎖裡完成。但鎖最後總要放開，由誰放？' +
      '如果 <code>k_sem_take</code> 自己先解鎖再去睡，空檔又出現了；如果帶著鎖睡著，中斷就一直關著。' })
  .code({
    file: SEM, fn: 'int z_impl_k_sem_take(struct k_sem *sem, k_timeout_t timeout)',
    from: 'k_spinlock_key_t key = k_spin_lock(lock);', to: 'ret = z_pend_curr(lock, key, &sem->wait_q, timeout);', end: 'return ret;',
    skip: [['SYS_PORT_TRACING_OBJ_FUNC_ENTER(k_sem, take, sem, timeout);', 'SYS_PORT_TRACING_OBJ_FUNC_ENTER(k_sem, take, sem, timeout);']],
    title: 'z_impl_k_sem_take（節錄）',
    focus: {
      lk: { has: 'k_spinlock_key_t key = k_spin_lock(lock);', refs: ['hand-d1'] },
      ck: { has: 'if (likely(sem->count > 0U)) {', refs: ['hand-c1'] },
      pd: { has: 'ret = z_pend_curr(lock, key, &sem->wait_q, timeout);', refs: ['hand-c2'] },
    },
  })
  .p(`前兩條路（有名額、不願意等）都自己解鎖後離開。只有要等的這條路<b>沒有解鎖</b>，而是把${r('hand-c2', '鎖和 key 一起交給 <code>z_pend_curr</code>')}，由它在適當的時機放開。兩種寫法的步驟一樣多，差別在「中斷」那一列：`)
  .fig(HAND)
  .p(`${r('hand-b2', '紅色那一格')}就是第 1 節的空檔。下半沒有這一格：GDB 停在 <code>z_pend_curr</code> 開頭時，BASEPRI 是 <code>0x20</code>，high 還在 ready queue（狀態 <code>0x80</code>），想 give 的 ISR 進不來。`)
  .conclude('k_sem_take 要等待時不自己解鎖，而是把鎖和 key 交給 z_pend_curr；進入時 BASEPRI 仍是 0x20，count 不可能在這段期間被改。',
    { proof: 'GDB 停在 <code>z_pend_curr</code>：<code>basepri=0x20 state=0x80 sem count=0</code>（<code>verify/ch07-wait.gdb</code>）' })

  // ── 3 ────────────────────────────────────────────────
  .section('把自己排進隊伍，再換一把鎖', {
    goal: '看懂 z_pend_curr 的四個步驟，以及為什麼要先拿新鎖、再放舊鎖。',
    problem: '<code>z_pend_curr</code> 要改 ready queue，這歸排程器的鎖 <code>_sched_spinlock</code> 管；手上拿著的卻是 semaphore 的鎖。兩把鎖要怎麼交接，中間才沒有空檔？' })
  .code({
    file: SCH, fn: 'int z_pend_curr(struct k_spinlock *lock, k_spinlock_key_t key,',
    skip: [['/* A blocking pend from ISR context', '*/'], ['/* We do a "lock swap" prior', '*/']],
    focus: {
      isr: { has: 'if (arch_is_in_isr()) {' },
      l:   { has: '(void) z_sched_spinlock_lock();', refs: ['s-1'] },
      p:   { has: 'pend_locked(_current, wait_q, timeout);', refs: ['s-2'] },
      u:   { has: 'k_spin_release(lock);', refs: ['s-3'] },
      s:   { has: 'return z_swap_locked(key);', refs: ['s-4'] },
    },
  })
  .p(`先${r('s-1', '拿排程器的鎖')}，再${r('s-2', '排進隊伍')}（上一回的 <code>add_to_waitq_locked</code>，加上登記逾時），然後才${r('s-3', '放開 semaphore 的鎖')}，最後${r('s-4', '換人')}。原始碼的註解把這個手法叫做 lock swap。兩把鎖有一小段時間同時拿著，所以沒有空檔。`)
  .fig({
    type: 'table', id: 'steps', title: '四個步驟在單核和多核各做什麼',
    cols: ['步驟', '單核（B10）', '多核才需要的理由'],
    rows: [
      { id: 's-1', cells: ['① 拿排程器的鎖', '再關一次中斷，仍是 <code>0x20</code>', '別的 CPU 也可能在改 ready queue'] },
      { id: 's-2', cells: ['② 排進隊伍', '狀態 <code>0x80</code> → <code>0x02</code>', '（兩者都需要）'], cls: 'hot' },
      { id: 's-3', cells: ['③ 放開 semaphore 的鎖', '沒有動作（第 2 回）', '讓別的 CPU 可以 give'] },
      { id: 's-4', cells: ['④ 換人', '到這裡才打開中斷', '（兩者都需要）'], cls: 'ok' },
    ],
    caption: '單核時兩把鎖都只是「中斷關著」，所以保護沒有中斷過。',
  })
  .aside('函式一開頭先檢查是不是在 ISR 裡，是的話直接 <code>k_panic()</code>。ISR 沒有自己的執行緒，如果讓它「睡著」，睡的會是剛好被打斷的那個執行緒。所以 ISR 裡只能用 <code>K_NO_WAIT</code> 呼叫 <code>k_sem_take</code>。', { title: 'ISR 不能等待' })
  .conclude('z_pend_curr 先拿排程器的鎖、把自己排進 wait queue，才放開呼叫者的鎖；單核時，中斷一直關到換人那一步才打開。',
    { proof: 'GDB：進入時 <code>state=0x80</code>，到 <code>arch_swap</code> 時 <code>state=0x2</code>，兩處 <code>basepri</code> 都是 <code>0x20</code>（<code>verify/ch07-wait.gdb</code>）' })

  // ── 4 ────────────────────────────────────────────────
  .section('換人的那一刻才打開中斷', {
    goal: '證明第一個能進來的中斷，看到的 high 已經在隊伍裡。',
    problem: '現在 high 已經排好隊，但 CPU 還在執行它的程式，中斷也還關著。要換人必須靠 PendSV，而 PendSV 也是例外，BASEPRI 擋著它就進不來。所以中斷一定要在這裡打開。' })
  .code({
    file: AF, fn: 'static ALWAYS_INLINE int arch_swap(unsigned int key)',
    skip: [['/* Set the pending bit', '*/'], ['/* The ISB guarantees', '*/']],
    focus: {
      ret: { has: '_current->arch.swap_return_value = -EAGAIN;' },
      psv: { has: 'SCB->ICSR = SCB_ICSR_PENDSVSET_Msk;', refs: ['exc-psv'] },
      ul:  { has: 'irq_unlock(0);', refs: ['exc-dt'] },
    },
  })
  .p('這是 Ch4 第 4 回逐行看過的 <code>arch_swap</code>：先掛起 PendSV，再 <code>irq_unlock(0)</code>。當時只有 PendSV 在等。這裡多想一步：如果剛好也有一個計時器中斷在等，會怎樣？它的中斷優先級比 PendSV 高，會<b>搶在換人之前</b>執行。')
  .p('我們用 GDB 製造這個情況：high 一進入 <code>z_pend_curr</code>，就手動掛起一次 SysTick，然後看它什麼時候進來、進來時 high 站在哪一條隊伍裡：')
  .fig(EXC)
  .p('第 6 步是關鍵：就算這個 ISR 呼叫 <code>k_sem_give</code>，它也找得到 high。GDB 停在 SysTick 時讀到的正是這樣：high 的狀態是 <code>0x02</code>，排頭是 high。圖中的 BASEPRI = 0 是依 <code>irq_unlock(0)</code> 推得。')
  .p('和第 1 節的錯誤版本對照：那裡的 ISR 進來時，main 還沒睡，叫醒就落空了。這裡的 give 只剩兩種時機。在上鎖<b>之前</b>來：如果沒有別人在等，<code>count</code> 加成 1，high 檢查時直接拿走，不用睡。在打開中斷<b>之後</b>來：high 已經在隊伍裡，找得到人。中間沒有第三種。',
     { cite: [SEM, 'sem->count += (sem->count != sem->limit) ? 1U : 0U;'] })
  .fig({
    type: 'table', id: 'when', title: 'ISR 在每個時機 give，會怎樣（單核）',
    cols: ['ISR 想 give 的時機', 'BASEPRI', 'high 在哪裡', '結果'],
    rows: [
      { id: 'g-1', cells: ['上鎖之前', '<code>0x0</code>', '在跑，還沒檢查 count', '沒有別人在等時，count 變成 1，high 檢查時直接拿走，不睡'], cls: 'ok' },
      { id: 'g-2', cells: ['上鎖到 <code>irq_unlock(0)</code> 之間', '<code>0x20</code>', '檢查 → 排隊', 'ISR 進不來，先掛號，等到下一列'] },
      { id: 'g-3', cells: ['<code>irq_unlock(0)</code> 之後、PendSV 之前', '<code>0x0</code>', '已在隊伍裡，但還沒被換下', '找得到 high'], cls: 'hot' },
      { id: 'g-4', cells: ['換成 idle 之後', '<code>0x0</code>', '已在隊伍裡，睡著了', '找得到 high'], cls: 'ok' },
    ],
    caption: '第三列最違反直覺：high 還沒被換下，就已經可以被叫醒。這一列的狀態就是上一張圖的第 6 步（實測），其他列依原始碼的順序寫出。',
  })
  .aside('不會。<code>arch_swap</code> 的第一行把 key（high 上鎖前的 BASEPRI，也就是 0）存進 high 自己的 <code>arch.basepri</code>。PendSV 換人時，寫進 BASEPRI 的是<b>下一個</b>執行緒自己存的值（Ch4 第 6 回）。所以中斷的開關跟著執行緒走，high 的關中斷不會留給 idle。', { kind: 'note', title: 'high 關了中斷去睡，idle 也會關著中斷嗎？' })
  .conclude('中斷直到 arch_swap 的 irq_unlock(0) 才打開；最早進來的 ISR 看到 high 已經是 PENDING、排在隊伍裡，叫醒不會落空。',
    { proof: 'GDB：<code>arch_swap: basepri=0x20 … SysTick pending=1</code>；<code>first exception after unlock: ipsr=15 high state=0x2 head is high=1</code>；<code>second exception: ipsr=14</code>（<code>verify/ch07-wait.gdb</code>）' })

  .verify('<p>同一個問題的兩種寫法，結果相反：</p>', { fig: {
    type: 'table', id: 'vt', title: '第一個 ISR 進來時',
    cols: ['寫法', '等待者的狀態', '叫醒的結果'],
    rows: [
      { id: 'v-bad', cells: ['先檢查，再去睡（中斷開著）', '<code>0x80</code>：還在跑', '落空，<code>left=0</code>'], cls: 'bad' },
      { id: 'v-ok', cells: ['<code>z_pend_curr</code>（鎖一路拿到換人）', '<code>0x02</code>：已在隊伍', '找得到人'], cls: 'ok' },
    ],
    caption: '第一列來自 verify/ch07-lock.gdb 和序列埠輸出，第二列來自 verify/ch07-wait.gdb。',
  } })
  .next('執行緒安全地睡著了。<code>arch_swap</code> 睡前先把回傳值寫成 <code>-EAGAIN</code>（Ch4 第 6 回）。在一次真正的等待裡，這個值由誰改掉？沒有人改時又會怎樣？下一回從叫醒的一方來看。')
  .emit();
