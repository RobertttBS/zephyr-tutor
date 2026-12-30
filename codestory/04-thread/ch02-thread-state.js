// 第 2 回：用一個位元組說出執行緒能不能跑
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;
const st = (s, h) => `<span data-state="${s}">${h}</span>`;

const KS = 'zephyr/include/zephyr/kernel_structs.h';
const KT = 'zephyr/kernel/include/kthread.h';
const RQ = 'zephyr/kernel/include/run_q.h';
const SCH = 'zephyr/kernel/sched.c';
const TH = 'zephyr/kernel/thread.c';
const INIT = 'zephyr/kernel/init.c';

// thread_state 的 8 個位元，左邊是 bit 7
const NAMES = ['QUEUED', 'SUSPENDING', 'ABORTING', 'SUSPENDED', 'DEAD', 'SLEEPING', 'PENDING', 'DUMMY'];
const bits = (set) => NAMES.map((n, i) => {
  const b = 7 - i;
  return { id: 'x-' + b, label: n, sub: 'bit ' + b, w: 3, cls: set.includes(b) ? 'hot' : 'dim' };
});

// 補圖用的小工具：座標是中心，anchor: 'start' 的文字和 BAR 的 x 是左端
const T = (x, y, label, o = {}) => ({ shape: 'text', x, y, label, size: 14, ...o });
const L = { anchor: 'start' };
const B = (x, y, w, h, label, o = {}) => ({ shape: 'box', x, y, w, h, ...(label ? { label } : {}), ...o });
const BAR = (x, y, w, label, tone, h = 28) => ({ shape: 'bar', x, y, w, h, ...(label ? { label } : {}), ...(tone ? { tone } : {}) });
const V = (x, y, h, tone) => ({ shape: 'vline', x, y, h, ...(tone ? { tone } : {}) });

const NM=['DUMMY','PENDING','SLEEPING','DEAD','SUSPENDED','ABORTING','SUSPENDING','QUEUED'];
const xs={0:320,1:255,2:128,3:192,4:64};
const TWO = {type:'anim',id:'two',title:'兩個阻擋位元都清掉，才會排進隊伍',
 alt:'執行緒同時有 SLEEPING 和 SUSPENDED。睡覺時間到只清掉 SLEEPING，仍不能跑。解除暫停清掉 SUSPENDED 後，阻擋位元全是 0，才設 QUEUED 進隊伍',
 width:390,height:276,
 legend:'依原始碼推得，B1 沒有發生，也沒有量時間。程式碼節錄自 4 個函式，第 2、4 步改位元的那兩行沒有列出。thread_state 的其他位元一直是 0，圖中省略。',
 code:{cite:'zephyr/kernel/include/kthread.h',lines:['thread->base.thread_state |= _THREAD_SLEEPING;','thread->base.thread_state &= ~_THREAD_SLEEPING;','thread->base.thread_state &= ~_THREAD_SUSPENDED;','thread->base.thread_state |= _THREAD_QUEUED;']},
 items:{
  g1:B(134,84,252,112),g2:B(327,84,110,112),
  t1:T(18,42,'阻擋位元：有一個 1 就不能跑',L),t2:T(327,42,'只是記錄'),
  sl:B(72,92,112,56,'SLEEPING',{sub:'0'}),su:B(196,92,116,56,'SUSPENDED',{sub:'0'}),q:B(327,92,94,56,'QUEUED',{sub:'1',tone:'ok'}),
  v:T(18,166,'thread_state = 0x80',{...L,size:16}),
  r:B(134,220,252,56,'能跑',{sub:'兩個阻擋位元都是 0',tone:'ok'}),
  rq:B(327,220,110,56,'在隊伍裡',{sub:'ready queue',tone:'ok'}),
 },edges:{},hidden:[],
 steps:[
  {say:'一個執行緒正在跑。阻擋位元都是 0，QUEUED 是 1，表示它在 ready queue 裡。',hot:['v']},
  {say:'它呼叫 k_sleep。核心先把它移出隊伍，QUEUED 變成 0。',set:{q:{sub:'0',tone:'plain'},v:{label:'thread_state = 0x00'},rq:{label:'不在隊伍裡',tone:'mute'}},hot:['q','rq']},
  {say:'接著把 SLEEPING 設成 1。它被擋住了，不能跑。',line:0,set:{sl:{sub:'1',tone:'warn'},v:{label:'thread_state = 0x04'},r:{label:'不能跑',sub:'被 SLEEPING 擋住',tone:'warn'}},hot:['sl','r']},
  {say:'睡到一半，別的執行緒又把它暫停。多設一個 SUSPENDED，SLEEPING 沒有被蓋掉。',set:{su:{sub:'1',tone:'warn'},v:{label:'thread_state = 0x14'},r:{sub:'被兩個位元擋住'}},hot:['su']},
  {say:'睡覺時間到，核心只清掉 SLEEPING。SUSPENDED 還在，所以還是不能跑，也不進隊伍。',line:1,set:{sl:{sub:'0',tone:'plain'},v:{label:'thread_state = 0x10'},r:{sub:'被 SUSPENDED 擋住'}},hot:['sl']},
  {say:'有人呼叫 k_thread_resume，清掉 SUSPENDED。阻擋位元全是 0，現在能跑了。',line:2,set:{su:{sub:'0',tone:'plain'},v:{label:'thread_state = 0x00'},r:{label:'能跑',sub:'兩個阻擋位元都是 0',tone:'ok'}},hot:['su','r']},
  {say:'能跑，而且還不在隊伍裡，兩個條件都成立，所以排進去，並把 QUEUED 設成 1。',line:3,set:{q:{sub:'1',tone:'ok'},v:{label:'thread_state = 0x80'},rq:{label:'在隊伍裡',tone:'ok'}},hot:['q','rq']},
 ]};

const WHO = {type:'timeline',id:'who',title:'thread_state 不會告訴你誰正在跑',
 alt:'開機時 current 指向 _thread_dummy，之後是 main，最後是 idle。main 的狀態是 0x04、0x00、0x80、0x08，它在 0x08 時還跑了一小段。idle 的狀態是 0x04 然後一直是 0x00，正在跑時也沒有變',
 width:390,height:276,
 legend:'綠色是能跑，橘色是被擋住，藍色是正在用 CPU。長度不按比例，先後順序依原始碼。值是實測；idle 開始跑之後沒有再量，依原始碼不會變。',
 items:{
  s1:V(220,118,164),s2:V(330,118,164),
  t1:T(220,20,'main 開始跑'),t2:T(330,20,'換人'),
  n0:T(8,62,'正在跑',L),
  c0:BAR(84,62,136,'開機程式','mute'),c1:BAR(220,62,110,'main','accent'),c2:BAR(330,62,52,'idle','accent'),
  n1:T(8,122,'main',L),
  m0:BAR(84,122,42,'0x04','warn'),m1:BAR(126,122,42,'0x00','ok'),m2:BAR(168,122,122,'0x80：在隊伍裡','ok'),m3:BAR(290,122,92,'0x08：DEAD','warn'),
  n2:T(8,182,'idle',L),
  i0:BAR(168,182,42,'0x04','warn'),i1:BAR(210,182,172,'0x00：能跑，不在隊伍裡','ok'),
  k:T(8,226,'main 標成 DEAD 後還跑了一小段，才換人。',L),
  k2:T(8,250,'idle 開始跑時，它的狀態一個位元都沒變。',L),
 },edges:{},hot:['c2']};

P.chapter({ series: __dirname + '/series.json', n: 2 })
  .recall('上回說到，<code>B1</code> 的 <code>struct k_thread</code> 是 128 B：<code>base</code> 給排程器，<code>callee_saved</code> 留給 r4–r11 和 PSP，<code>arch</code> 存 BASEPRI 和換人的回傳值。' +
          '其中 <code>base.thread_state</code> 只有一個位元組，我們只說了它是 bitmask。這一回把它拆開。')

  // ── 1 ────────────────────────────────────────────────
  .section('讓一個執行緒能同時處在好幾種狀態', {
    goal: '一個位元組可以同時表示「在睡覺」和「被暫停」兩種可以並存的狀態。',
    problem: '如果狀態只用一個數字（1 = 睡覺、2 = 暫停），那一個在睡覺的執行緒又被別人暫停時，就只能記一個，另一個會被蓋掉。' +
      '這兩件事彼此獨立：睡覺時間到了，它還是被暫停；解除暫停了，它還是在睡覺。所以每一種狀態需要<b>各自一個開關</b>。' })
  .p('先看一個巨集：<code>BIT(n)</code> 就是 <code>1 &lt;&lt; n</code>，只有第 n 個位元是 1 的數。Zephyr 用它給每一種狀態一個位元：')
  .code({
    file: KS, fn: '/* states: common uses low bits, arch-specific use high bits */', end: '/* end - states */',
    focus: {
      dummy: { has: '#define _THREAD_DUMMY (BIT(0))', refs: ['x-0'] },
      pend:  { has: '#define _THREAD_PENDING (BIT(1))', refs: ['x-1'] },
      sleep: { has: '#define _THREAD_SLEEPING (BIT(2))', refs: ['x-2'] },
      dead:  { has: '#define _THREAD_DEAD (BIT(3))', refs: ['x-3'] },
      susp:  { has: '#define _THREAD_SUSPENDED (BIT(4))', refs: ['x-4'] },
      abrt:  { has: '#define _THREAD_ABORTING (BIT(5))', refs: ['x-5'] },
      sing:  { has: '#define _THREAD_SUSPENDING (BIT(6))', refs: ['x-6'] },
      q:     { has: '#define _THREAD_QUEUED (BIT(7))', refs: ['x-7'] },
    },
  })
  .p(`8 個位元剛好用完一個位元組（例如 ${r('x-2', 'bit 2 是 SLEEPING')}、${r('x-4', 'bit 4 是 SUSPENDED')}、${r('x-7', 'bit 7 是 QUEUED')}）。設定一個狀態用 <code>|=</code>，清掉用 <code>&amp;= ~</code>，互不干擾。例如 <code>kthread.h</code> 裡標成睡覺、解除睡覺的兩個函式，各只有一行：`,
     { cite: [[KT, 'thread->base.thread_state |= _THREAD_SLEEPING;'], [KT, 'thread->base.thread_state &= ~_THREAD_SLEEPING;']] })
  .fig({
    type: 'memory', id: 'bits', title: 'thread_state 的 8 個位元（左邊是 bit 7）',
    regions: bits([]),
    caption: '每一格是一個獨立的開關。下面幾節會看到 main 的這個位元組怎麼一格一格變化。',
  })
  .aside('原始碼註解寫「common uses low bits, arch-specific use high bits」，意思是低位元給通用狀態、高位元留給架構。在這個版本裡 8 個位元都由通用程式定義，Cortex-M 沒有另外使用。', { kind: 'deep' })
  .conclude('thread_state 用 8 個各自獨立的位元表示狀態，所以睡覺和暫停兩種狀態可以同時成立，互不覆蓋。',
    { proof: '<code>_THREAD_DUMMY</code> 是 <code>BIT(0)</code>，<code>_THREAD_QUEUED</code> 是 <code>BIT(7)</code>；Ch3 量到 <code>_thread_dummy.base.thread_state</code> = <code>0x1</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('用一次判斷回答能不能跑', {
    goal: '排程器用一個運算，就知道一個執行緒現在能不能被選上。',
    problem: '排程器常常要問「這個執行緒能跑嗎」。8 個位元裡，有些表示「被擋住」（在等東西、在睡覺、已經死了），有些只是記錄（在不在佇列上）。' +
      '你可能會以為還有一個 READY 位元，但上一節的清單裡沒有。那「能跑」要怎麼判斷？' })
  .p('答案是反過來問：<b>有沒有任何一個阻擋位元被設起來</b>。')
  .code({
    file: KT, fn: 'static inline bool z_is_thread_prevented_from_running(',
    focus: {
      mask: { has: 'return (state & (_THREAD_PENDING | _THREAD_SLEEPING | _THREAD_DEAD |', refs: ['x-1', 'x-2', 'x-3'] },
      mask2: { has: '_THREAD_DUMMY | _THREAD_SUSPENDED)) != 0U;', refs: ['x-0', 'x-4'] },
    },
  })
  .p(`5 個位元被 OR 成一個遮罩：${r('x-1', 'PENDING')}、${r('x-2', 'SLEEPING')}、${r('x-3', 'DEAD')}、${r('x-0', 'DUMMY')}、${r('x-4', 'SUSPENDED')}。` +
     '和 <code>state</code> 做一次 AND，結果不是 0 就表示被擋住。')
  .p('而「能跑」就只是把這個結果反過來：',
     { cite: [KT, 'return !z_is_thread_prevented_from_running(thread);'] })
  .fig({
    type: 'memory', id: 'bits2', title: '阻擋遮罩：5 個位元',
    regions: bits([0, 1, 2, 3, 4]),
    caption: '亮起的 5 格是阻擋位元。剩下的 QUEUED、SUSPENDING、ABORTING 不會讓執行緒「不能跑」，它們只是記錄。',
  })
  .p('8 個位元裡，DUMMY、ABORTING、SUSPENDING 在 <code>B1</code> 用得很少，各用一句話交代：',
     { cite: [[TH, 'z_current_thread_set(dummy_thread);'], ['zephyr/kernel/smp/sched_smp.c', ': _THREAD_SUSPENDING);']] })
  .fig({
    type: 'table', id: 'rare', title: '不在主線上的 3 個位元',
    cols: ['位元', '意思', '在 B1'],
    rows: [
      { id: 'rare-0', cells: ['DUMMY（bit 0）', '不是真的執行緒。開機時多執行緒還沒開始，<code>z_dummy_thread_init</code> 讓 <code>current</code> 先指向佔位用的 <code>_thread_dummy</code>。', '有：<code>_thread_dummy</code> = <code>0x1</code>（Ch3）'] },
      { id: 'rare-5', cells: ['ABORTING（bit 5）', '「正在停止」：要停的執行緒正在<b>另一顆 CPU</b> 上跑，得等它自己停下。完成後設成 DEAD。', '單核，不會出現'] },
      { id: 'rare-6', cells: ['SUSPENDING（bit 6）', '「正在暫停」：同上，只是目標是 SUSPENDED。', '單核，不會出現'] },
    ],
    caption: '「正在」和「已經」各用一個位元：另一顆 CPU 在等它停下時，看的是正在的那一格。',
  })
  .aside('一般資料常把執行緒畫成 Ready、Running、Pending 幾個狀態的狀態機，彷彿各有一個值。原始碼不是這樣：沒有 READY 位元，也沒有 RUNNING 位元。' +
     '「正在跑」是由 <code>_kernel.cpus[0].current</code> 指向誰決定的，不記在 <code>thread_state</code> 裡。', { kind: 'warn', title: '和一般說法不同' })
  .conclude('Zephyr 沒有 READY 位元；能跑就是 5 個阻擋位元一個都沒設，一次 AND 就能判斷。',
    { proof: '停在 <code>main</code>：<code>p/x z_main_thread.base.thread_state</code> → <code>0x80</code>，<code>0x80 &amp; 0x1f</code> = 0，所以 main 算能跑' })

  // ── 3 ────────────────────────────────────────────────
  .section('記住執行緒在不在 ready queue 上', {
    goal: '核心不必走訪 ready queue，就知道某個執行緒在不在上面。',
    problem: '能跑的執行緒要放進 ready queue，排程器才選得到它。但同一個執行緒被放進去兩次，串列就壞了。' +
      '每次放之前都去佇列裡找一遍太慢。所以需要一個位元，記住「我已經在佇列上了」。' })
  .p('這就是 bit 7 <code>_THREAD_QUEUED</code>。把執行緒變成 ready 的函式，先檢查兩件事：')
  .code({
    file: SCH, fn: 'static inline void ready_thread(struct k_thread *thread)',
    focus: {
      chk:  { has: 'if (!z_is_thread_queued(thread) && z_is_thread_ready(thread)) {', refs: ['two-q', 'two-sl', 'two-su'] },
      q:    { has: 'queue_thread(thread);', refs: ['two-q'] },
      cache: { has: 'update_cache(0);' },
    },
  })
  .p(`條件有兩半：${r('two-q', '還沒在佇列上')}，而且能跑（上一節的判斷；開頭的 <code>CONFIG_KERNEL_COHERENCE</code> 未列在 <code>B1</code> 的 <code>.config</code>，<code>B1</code> 不編譯那行檢查）。兩者都成立，才呼叫 <code>queue_thread</code>。`)
  .code({
    file: RQ, fn: 'static ALWAYS_INLINE void queue_thread(struct k_thread *thread)', to: 'runq_add(thread);', title: 'queue_thread（節錄）',
    focus: {
      mark: { has: 'z_mark_thread_as_queued(thread);', refs: ['two-q'] },
      add:  { has: 'runq_add(thread);' },
    },
  })
  .p('<code>queue_thread</code> 先把 QUEUED 位元設起來，再真正加進佇列。<code>dequeue_thread</code> 正好相反：清掉 QUEUED，再從佇列移除。最後的 <code>update_cache</code> 重新算出下一個該跑的執行緒，第 4 回再看。',
     { cite: [RQ, 'z_mark_thread_as_not_queued(thread);'] })
  .p(`把前三節串起來，看第 1 節的例子：執行緒睡到一半又被 <code>k_thread_suspend</code> 暫停。注意 ${r('two-sl', 'SLEEPING')} 清掉之後，它為什麼還不能排隊：`,
     { cite: [[SCH, 'z_mark_thread_as_not_sleeping(thread);'], [TH, 'z_mark_thread_as_not_suspended(thread);'], ['zephyr/kernel/sleep.c', 'z_mark_thread_as_sleeping(_current);']] })
  .fig(TWO)
  .p('睡覺時間到和解除暫停各清各的位元，最後清完的那一個才讓它排隊。第 1 步和最後一步的 <code>0x80</code> 只有 QUEUED，也就是 main 正在跑時的值：main 正在跑，仍然在 ready queue 上。')
  .aside('為什麼正在跑的 main 還在 ready queue 上？<code>run_q.h</code> 的 <code>should_queue_thread</code> 在單核時一律回傳 true；<code>sched.c</code> 的註解說明，單核時目前執行緒要留在佇列裡，否則每個架構的換人組語都得負責把它放回去。',
     { kind: 'deep' })
  .conclude('QUEUED 位元記住執行緒已在 ready queue 上，ready_thread 靠它避免重複加入；正在跑的 main 也帶著這個位元。',
    { proof: '<code>z_ready_thread(&amp;z_main_thread)</code> 前後：<code>thread_state</code> <code>0x00</code> → <code>0x80</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('跟著 main 走完它的一生', {
    goal: '看到 main 的 thread_state 從建立到結束，每一步改了哪一個位元。',
    problem: '前三節各講一個位元。但一個執行緒的狀態是一連串的變化：建立、開始能跑、進佇列、結束。' +
      '把每一步改的位元串起來，才知道 main 被換下 CPU 的那一刻，它的狀態長什麼樣子。' })
  .p('第一步在建立時。<code>z_setup_new_thread</code> 把每個新執行緒的初始狀態設成 SLEEPING，讓它在被明確叫醒前不會被選上：',
     { cite: [TH, 'z_init_thread_base(&new_thread->base, prio, _THREAD_SLEEPING, options);'] })
  .p(`第二、三步在 Ch3 看過的 <code>prepare_multithreading</code>：先 ${st('life:wake', '清掉 SLEEPING')}，再 ${st('life:ready', '<code>z_ready_thread</code> 設 QUEUED')}。`,
     { cite: [[INIT, 'z_mark_thread_as_not_sleeping(&z_main_thread);'], [INIT, 'z_ready_thread(&z_main_thread);']] })
  .p('最後一步在 <code>main()</code> 返回之後。main 執行緒呼叫 <code>k_thread_abort</code> 結束自己，一路走到 <code>halt_thread</code>：')
  .code({
    file: SCH, fn: 'static void halt_thread(struct k_thread *thread, uint8_t new_state, k_spinlock_key_t *key)', near: 606,
    to: 'dequeue_thread(thread);',
    title: 'halt_thread（節錄）',
    focus: {
      set: { has: 'thread->base.thread_state |= new_state;', refs: ['x-3'], state: 'life:dead' },
      deq: { has: 'dequeue_thread(thread);', refs: ['x-7'], state: 'life:dead' },
    },
  })
  .p(`<code>new_state</code> 是 <code>_THREAD_DEAD</code>。第一行把 ${r('x-3', 'DEAD')} 設起來；因為 main 還在佇列上，<code>dequeue_thread</code> 把它移出佇列，同時清掉 ${r('x-7', 'QUEUED')}。`)
  .fig({
    type: 'memory', id: 'life', title: 'z_main_thread.base.thread_state 的一生',
    states: [
      { name: 'create', note: '建立後：0x04（SLEEPING）', regions: bits([2]) },
      { name: 'wake', note: '清掉 SLEEPING：0x00', regions: bits([]) },
      { name: 'ready', note: '進 ready queue：0x80（QUEUED）。main 一直到結束前都是這個值', regions: bits([7]) },
      { name: 'dead', note: 'abort 之後：0x08（DEAD）', regions: bits([3]) },
    ],
    caption: '按上面的按鈕切換。四個值都是在 QEMU 上用 GDB 量到的。',
  })
  .conclude('main 的 thread_state 依序是 0x04、0x00、0x80，結束時變成 0x08；它被換下 CPU 時是 DEAD、而且已不在 ready queue 上。',
    { proof: '<code>z_setup_new_thread</code> 返回後 <code>0x4</code>；<code>z_ready_thread</code> 前 <code>0x0</code>；<code>z_init_cpu</code> 時 <code>0x80</code>；<code>arch_swap</code> 寫 ICSR 前 <code>0x8</code>' })

  // ── 5 ────────────────────────────────────────────────
  .section('讓 idle 不排隊也一定有得跑', {
    goal: '沒有任何執行緒能跑時，CPU 還是有一個執行緒可以交出去。',
    problem: 'main 結束後，ready queue 就空了。排程器總得選一個執行緒給 CPU。' +
      '如果把 idle 也放進 ready queue，它會跟一般執行緒一起排隊、一起比優先級。有沒有更簡單的辦法，讓它只在「沒人能跑」時才被選上？' })
  .p('看 idle 是怎麼建立的：')
  .code({
    file: INIT, fn: 'static void init_idle_thread(int i)',
    skip: [['#ifdef CONFIG_THREAD_NAME', '#endif /* CONFIG_THREAD_NAME */']],
    focus: {
      setup: { has: 'z_setup_new_thread(thread, stack,' },
      prio:  { has: 'NULL, NULL, K_IDLE_PRIO, K_ESSENTIAL,' },
      wake:  { has: 'z_mark_thread_as_not_sleeping(thread);', refs: ['who-i1'] },
    },
  })
  .p(`和 main 一樣，建立後是 SLEEPING，接著 ${r('who-i1', '清掉 SLEEPING')}。差別在於：這裡<b>沒有呼叫 <code>z_ready_thread</code></b>，所以 idle 永遠不會有 QUEUED 位元，從這裡開始，它的 <code>thread_state</code> 一直是 0。`)
  .p('那 idle 怎麼被選上？<code>z_init_cpu</code> 把它記在 <code>_kernel.cpus[0].idle_thread</code>；選下一個執行緒的 <code>next_up</code> 最後一行是：佇列裡有就用佇列的，沒有就回傳 <code>idle_thread</code>。',
     { cite: [[INIT, '_kernel.cpus[id].idle_thread = &z_idle_threads[id];'], [SCH, 'return (thread != NULL) ? thread : _current_cpu->idle_thread;']] })
  .p(`優先級也不同：main 是 0，idle 是 15（<code>K_IDLE_PRIO</code>）。把兩者的狀態和「誰正在跑」對齊來看，注意${r('who-s2', '換人')}前後：`)
  .fig(WHO)
  .p('main 在 <code>0x80</code>、idle 在 <code>0x00</code> 時，兩者都「能跑」（阻擋位元都是 0），差別只在 QUEUED。誰正在跑，要看 <code>_kernel.cpus[0].current</code>，<code>thread_state</code> 不會說。')
  .conclude('idle 能跑但永遠不進 ready queue，清掉 SLEEPING 之後 thread_state 就一直是 0x00；佇列空時 next_up 直接回傳它。',
    { proof: '<code>init_idle_thread</code> 清 SLEEPING 前 <code>0x4</code>；停在 <code>main</code> 時 <code>p/x z_idle_threads[0].base.thread_state</code> → <code>0x0</code>，<code>p z_idle_threads[0].base.prio</code> → <code>15</code>' })

  .verify('<p>在 QEMU 用 GDB 依序停在 5 個位置，讀 <code>thread_state</code>：</p>' +
    '<ol><li><code>prepare_multithreading</code> 裡 <code>z_setup_new_thread</code> 返回後（<code>0xebc</code>）→ <code>0x4</code>（SLEEPING）。</li>' +
    '<li><code>z_ready_thread(&amp;z_main_thread)</code> 前 → <code>0x0</code>。</li>' +
    '<li><code>z_init_cpu</code> 第一行 → <code>0x80</code>（QUEUED）。這時 idle 還沒初始化，是 <code>.bss</code> 的 <code>0x0</code>。</li>' +
    '<li>進入 <code>init_idle_thread</code>：<code>z_setup_new_thread</code> 返回後讀 <code>z_idle_threads[0].base.thread_state</code> → <code>0x4</code>，<code>z_mark_thread_as_not_sleeping</code> 之後 → <code>0x0</code>。</li>' +
    '<li><code>arch_swap</code> 寫 ICSR 前（<code>0xfc6</code>）→ <code>0x8</code>（DEAD），<code>_kernel.ready_q.cache</code> → <code>0x20000050</code>（idle）。</li></ol>' +
    '<p>（第 4 項量的是 idle，其餘量的是 main。）對照完成狀態：沒有 READY 位元；main 走過 SLEEPING → QUEUED → DEAD；idle 從 SLEEPING 變成 <code>0x00</code>，之後不再改變。<b>一個位元組就說清楚了執行緒能不能跑。</b></p>')
  .next('main 和 idle 都有了身分和狀態，但它們的暫存器真正要存到哪裡？上一回說另一半暫存器會被推進「執行緒自己的堆疊」。' +
        '下一回看這兩塊堆疊怎麼配置、頂端放了什麼，以及 <code>B1</code> 在堆疊溢位時有沒有任何保護。')
  .emit();
