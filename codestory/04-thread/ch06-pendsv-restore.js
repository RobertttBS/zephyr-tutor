// 第 6 回：換上下一個執行緒並回到它（大完結）
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;
const st = (s, h) => `<span data-state="${s}">${h}</span>`;

const SWH = 'zephyr/arch/arm/core/cortex_m/swap_helper.S';
const KAF = 'zephyr/arch/arm/include/cortex_m/kernel_arch_func.h';
const SCH = 'zephyr/kernel/sched.c';
const ATH = 'zephyr/arch/arm/core/cortex_m/thread.c';
const CPU = 'zephyr/include/zephyr/arch/arm/cortex_m/cpu.h';
const INIT = 'zephyr/kernel/init.c';
const KS = 'zephyr/include/zephyr/kernel_structs.h';
const EXIT = 'zephyr/arch/arm/core/cortex_m/exc_exit.c';
const PEND = { file: SWH, fn: 'SECTION_FUNC(TEXT, z_arm_pendsv)', end: 'bx lr' };

// idle 堆疊頂端（低位址在左）
const IFR = [
  ['i-r0', 'r0', '0x1e0b'], ['i-r1', 'r1', '0x2000021c'], ['i-r2', 'r2', '0'], ['i-r3', 'r3', '0'],
  ['i-r12', 'r12', '0'], ['i-lr', 'lr', '0'], ['i-pc', 'pc', '0x15c'], ['i-psr', 'xPSR', '0x01000000'],
];
const idleRegions = (popped) => [
  { id: 'i-free', label: '⋯', sub: '空的', w: 2, cls: 'free' },
  ...IFR.map(([id, l, v]) => ({ id, label: l, sub: v, w: 3, cls: popped ? 'dim' : (id === 'i-pc' || id === 'i-r0' ? 'hot' : 'meta') })),
  { id: 'i-tls', label: 'TLS', sub: '16 B', w: 3, cls: 'info' },
];

// 補圖用的小工具：座標是中心，anchor: 'start' 的文字和 BAR 的 x 是左端
const T = (x, y, label, o = {}) => ({ shape: 'text', x, y, label, size: 14, ...o });
const L = { anchor: 'start' };
const B = (x, y, w, h, label, o = {}) => ({ shape: 'box', x, y, w, h, ...(label ? { label } : {}), ...o });
const BAR = (x, y, w, label, tone, h = 28) => ({ shape: 'bar', x, y, w, h, ...(label ? { label } : {}), ...(tone ? { tone } : {}) });
const V = (x, y, h, tone) => ({ shape: 'vline', x, y, h, ...(tone ? { tone } : {}) });

const CLR = {type:'timeline',id:'clr',title:'同樣是插隊的掛號，前面的擦掉、後面的留下',
 alt:'PendSV 執行中，擋住中斷前插隊的掛號是根據舊的 current，寫 PENDSVCLR 時擦掉。放開中斷後插隊的掛號是根據新的 current，會保留，讓 PendSV 再跑一次',
 width:390,height:306,
 legend:'灰色是會被擦掉的掛號，橘色是會留下的。兩次插隊是原始碼註解描述的情況，B1 沒有發生。順序依原始碼，沒有量時間，長度不按比例。',
 items:{
  v1:V(208,138,178),t1:T(208,34,'寫 PENDSVCLR'),v2:V(326,138,178),t2:T(326,34,'bx lr'),
  n1:T(8,76,'PendSV',L),p1:BAR(76,76,250,'這一次','accent'),p2:BAR(326,76,56,'再一次','warn'),
  n2:T(8,122,'中斷',L),i1:BAR(98,122,42,'①','mute'),m:BAR(156,122,94,'擋住中斷'),i2:BAR(264,122,42,'②','warn'),
  n3:T(8,168,'current',L),c1:BAR(76,168,108,'main'),c2:BAR(184,168,198,'idle','ok'),
  n4:T(8,214,'掛號位元',L),g0:BAR(76,214,54,'0'),g1:BAR(130,214,78,'1：多餘','mute'),g2:BAR(208,214,88,'0'),g3:BAR(296,214,30,'1','warn'),g4:BAR(326,214,56,'0'),
  k1:T(8,260,'① 看到舊的 current（main）才掛號，這次已經在換了。',L),
  k2:T(8,284,'② 看到新的 current（idle）還是要換，所以不能擦掉。',L),
 },edges:{},hot:['g1']};

const RV = {type:'anim',id:'rv',title:'函式停在一半，回傳值由別人改好',
 alt:'wait_high 在 arch_swap 先寫 -11，停在 __ISB。main 呼叫 k_sem_give，把那一格改成 0。wait_high 換回來後從 __ISB 接著做，讀到 0 並回傳',
 width:390,height:318,
 legend:'例子是 B10（apps/lab）。-11 和 0 是實測值，其餘順序依原始碼，沒有量時間。程式碼節錄自 2 個函式。',
 code:{cite:'zephyr/arch/arm/include/cortex_m/kernel_arch_func.h',lines:['_current->arch.swap_return_value = -EAGAIN;','SCB->ICSR = SCB_ICSR_PENDSVSET_Msk;','irq_unlock(0);','__ISB();','return _current->arch.swap_return_value;','thread->arch.swap_return_value = value;']},
 items:{
  t1:T(78,18,'wait_high 做的事'),t2:T(326,18,'main 做的事'),
  a1:B(78,60,132,48,'放預設值',{tone:'mute'}),a2:B(78,148,132,48,'停在 __ISB()',{tone:'mute'}),a3:B(78,236,132,48,'讀出並回傳',{tone:'mute'}),
  v:B(208,148,76,52,'？',{sub:'回傳值'}),
  g:B(328,148,112,48,'k_sem_give',{tone:'mute'}),
  who:T(12,296,'正在跑：wait_high',{...L,size:16,tone:'accent'}),
 },
 edges:{'a1-v':{from:'a1',to:'v'},'g-v':{from:'g',to:'v'},'v-a3':{from:'v',to:'a3'},'a1-a2':{from:'a1',to:'a2'},'a2-a3':{from:'a2',to:'a3'}},
 hidden:['a1-v','g-v','v-a3','a1-a2','a2-a3'],
 steps:[
  {say:'wait_high 等不到 semaphore，走進 arch_swap。它先放一個預設的回傳值 -11，意思是沒等到。',line:0,set:{a1:{tone:'accent'},v:{label:'-11',tone:'warn'}},show:['a1-v'],hot:['v']},
  {say:'它掛號 PendSV，在 __ISB() 被換下。函式還沒做完，最後一行 return 還沒執行。',line:3,set:{a1:{tone:'plain'},a2:{tone:'warn'},who:{label:'正在跑：別的執行緒'}},hide:['a1-v'],show:['a1-a2'],hot:['a2']},
  {say:'輪到 main 跑，它呼叫 k_sem_give。核心把 wait_high 的這一格改成 0，再把它排進隊伍。',line:5,set:{g:{tone:'accent'},v:{label:'0',tone:'ok'},who:{label:'正在跑：main'}},show:['g-v'],hot:['g','v']},
  {say:'main 去睡覺，PendSV 換回 wait_high。它的 pc 還是當初的 __ISB()，就從那裡接著跑。',line:3,set:{g:{tone:'plain'},a2:{tone:'accent'},who:{label:'正在跑：wait_high'}},hide:['g-v'],hot:['a2']},
  {say:'它執行最後一行，讀到的是 0，不是自己當初放的 -11。k_sem_take 因此回傳 0。',line:4,set:{a2:{tone:'plain'},a3:{tone:'accent'}},show:['a2-a3','v-a3'],hot:['a3','v']},
 ]};

P.chapter({ series: __dirname + '/series.json', n: 6 })
  .recall('上回說到，硬體把 main 的 r0–r3、r12、lr、pc、xPSR 推進 main 的堆疊，PendSV 再用一條 <code>stmia</code> 把 r4–r11 和 PSP 存進 <code>z_main_thread.callee_saved</code>。' +
          'main 的狀態已經完整離開 CPU。現在 PendSV 要做反過來的事：把 idle 放上去。')

  // ── 1 ────────────────────────────────────────────────
  .section('選出下一個執行緒並把它記成目前執行緒', {
    goal: '_kernel.cpus[0].current 改成 idle，並取消換人期間可能又被掛上的 PendSV 請求。',
    problem: '第 4 回 C 程式已經把下一個執行緒寫在 <code>ready_q.cache</code>。PendSV 只要讀它、寫進 <code>current</code>。' +
      '但讀寫 <code>_kernel</code> 時不能被中斷打斷，否則中斷看到的會是一半新、一半舊的狀態。另外，這次的掛號位元在進入 PendSV 時已經由硬體清掉；但在 <code>current</code> 改好之前，中斷可能根據舊狀態又掛號一次，那次請求是多餘的。' })
  .code({
    ...PEND, from: '/* Protect the kernel state while we play with the thread lists */', to: 'str r6, [r7, #0]',
    skip: [['* Prepare to clear PendSV with interrupts unlocked, but', "* state and this is what we're handling currently."],
           ['* Clear PendSV so that if another interrupt comes in and', '* has been handled.']],
    focus: {
      lock:  { has: 'msr BASEPRI_MAX, r0', refs: ['n-bp'] },
      prio:  { has: 'movs.n r0, #_EXC_IRQ_DEFAULT_PRIO', refs: ['n-bp'] },
      cache: { has: 'ldr r2, [r1, #_kernel_offset_to_ready_q_cache]', refs: ['n-cache'] },
      cur:   { has: 'str r2, [r1, #_kernel_offset_to_current]', refs: ['n-cur'] },
      unp:   { has: 'ldr r6, =_SCS_ICSR_UNPENDSV', refs: ['n-icsr'] },
      clr:   { has: 'str r6, [r7, #0]', refs: ['n-icsr'] },
    },
  })
  .p(`第一，${r('n-bp', '<code>msr BASEPRI_MAX, r0</code>')} 把 BASEPRI 設成 <code>0x20</code>，擋住一般中斷。<code>BASEPRI_MAX</code> 的意思是「只有新值更嚴格時才寫入」，所以不會意外放寬。這和 <code>irq_lock()</code> 用的是同一個值。`)
  .p(`第二，r2 = ${r('n-cache', '<code>_kernel.ready_q.cache</code>')}（idle），寫進 ${r('n-cur', '<code>_kernel.cpus[0].current</code>')}。從這一刻起，核心認為目前執行緒是 idle。`)
  .p(`第三，寫 ${r('n-icsr', 'ICSR 的 PENDSVCLR 位元')}（<code>_SCS_ICSR_UNPENDSV</code>，bit 27）。這次的掛號位元在進入 PendSV 時已經由硬體清掉（第 4 回量到 ICSR=<code>0x80e</code>），所以這一行針對的是之後的請求。被略過的註解說明了時機：清掉之後，如果有中斷根據<b>新的</b>狀態又掛號 PendSV，那次請求會生效；而在這之前根據舊狀態的請求，這次已經處理了。`,
     { cite: [CPU, '#define _SCS_ICSR_UNPENDSV  (1 << 27)'] })
  .p(`同樣是中斷插隊時掛的號，為什麼一筆要擦掉、一筆要留下？看下圖兩次插隊時 ${r('clr-c1', '<code>current</code>')} 是誰：`)
  .fig(CLR)
  .p('寫 PENDSVCLR 的時候，<code>current</code> 已經是 idle，① 要的換人這次已經在做，所以擦掉。② 的中斷看到新的 <code>current</code>（idle）而掛號，這筆會保留，PendSV 結束後再跑一次，換成新選出的執行緒。' +
     '<code>B1</code> 這次換人沒有中斷插隊：停在 <code>bx lr</code> 時 ICSR=<code>0x80e</code>，PENDSVSET=0。')
  .fig({
    type: 'struct', id: 'sel', name: '前 3 步之後的狀態',
    fields: [
      { id: 'n-cache', name: '_kernel.ready_q.cache', val: 'idle', note: '第 4 回寫的' },
      { id: 'n-cur', name: '_kernel.cpus[0].current', val: 'main → idle', note: 'str r2 寫的', cls: 'hot' },
      { id: 'n-icsr', name: 'ICSR', val: '0x80e', note: 'PENDSVSET（bit 28）是 0：進入時硬體已清；仍在處理 PendSV（14）' },
      { id: 'n-bp', name: 'BASEPRI', val: '0x20（暫時）', note: '這時的值；下一節換成 idle 自己的 0，所以停在 bx lr 時讀到的是 0x0' },
    ],
    caption: 'objdump：0x826 ldr r2, [r1, #20]、0x828 str r2, [r1, #8]，和第 4 回 _kernel 的兩個 offset 一致。',
  })
  .conclude('PendSV 在 BASEPRI=0x20 的保護下讀 ready_q.cache、寫進 current，再寫 PENDSVCLR 取消根據舊狀態的掛號；current 從 main 變成 idle。',
    { proof: '停在 <code>bx lr</code>：<code>p/x _kernel.cpus[0].current</code> → <code>0x20000050</code>（原本是 main 的 <code>0x200000d0</code>）；<code>p/x *(unsigned int*)0xE000ED04</code> → <code>0x80e</code>（bit 28 為 0）' })

  // ── 2 ────────────────────────────────────────────────
  .section('換上新執行緒的 TLS 與中斷遮罩', {
    goal: 'z_arm_tls_ptr 指向 idle 的 TLS，r0 拿到 idle 存的 BASEPRI，idle 的 arch.basepri 清成 0。',
    problem: '第 3 回說過，編譯器讀 TLS 時從全域變數 <code>z_arm_tls_ptr</code> 拿位址。換了執行緒，這個變數也要跟著換，否則 idle 會讀到 main 的 TLS。' +
      '第 4 回 <code>arch_swap</code> 把「換下前的中斷遮罩」存進 <code>arch.basepri</code>；換上時要把它拿回來。' })
  .code({
    ...PEND, from: '#if defined(CONFIG_THREAD_LOCAL_STORAGE)', to: '#endif', toNear: 210,
    focus: {
      tls:  { has: 'ldr r0, [r2, #_thread_offset_to_tls]', refs: ['t-tls'] },
      ptr:  { has: 'ldr r4, =z_arm_tls_ptr', refs: ['t-ptr'] },
      st:   { has: 'str r0, [r4]', near: 184, refs: ['t-ptr'] },
      bp:   { has: 'ldr r0, [r2, #_thread_offset_to_basepri]', refs: ['t-bp'] },
      clr:  { has: 'str r3, [r2, #_thread_offset_to_basepri]', refs: ['t-bp'] },
    },
  })
  .p(`前三條（<code>B1</code> 開啟 <code>CONFIG_THREAD_LOCAL_STORAGE=y</code>，走 <code>#else</code> 的 ARMv7-M 分支，灰掉的是 ARMv6-M 用的，<code>B1</code> 不編譯）：讀 idle 的 ${r('t-tls', '<code>tls</code>')} 欄位，寫進 ${r('t-ptr', '<code>z_arm_tls_ptr</code>')}。註解說明了原因：Cortex-M 沒有可以存執行緒指標的暫存器，所以用一個全域變數代替。`)
  .p(`後三條：把 ${r('t-bp', 'idle 的 <code>arch.basepri</code>')} 讀進 r0，然後把那一格清成 0。r0 現在還只是暫存器裡的值，下一節才寫進 BASEPRI。`)
  .fig({
    type: 'struct', id: 'tb', name: 'idle 的兩格與 z_arm_tls_ptr（GDB）',
    fields: [
      { id: 't-tls', name: 'z_idle_threads[0].tls', val: 'idle 的 TLS 位址', note: '第 3 回在 idle 堆疊頂端算好的' },
      { id: 't-ptr', name: 'z_arm_tls_ptr', val: 'main 的 TLS → idle 的 TLS', note: '前三條指令寫的', cls: 'hot' },
      { id: 't-bp', name: 'z_idle_threads[0].arch.basepri', val: '0x0', note: 'idle 從沒被換下過，本來就是 0' },
    ],
    caption: 'z_arm_tls_ptr 換掉之後，任何讀 TLS 變數（例如 z_tls_current）的程式，讀到的都是 idle 那一份。',
  })
  .conclude('PendSV 把 idle 的 tls 寫進 z_arm_tls_ptr，並取出 idle 存的 BASEPRI（0）放在 r0，同時把那一格清成 0。',
    { proof: '停在 <code>bx lr</code>：<code>p/x z_arm_tls_ptr</code> → <code>0x20000c4c</code>（= <code>z_idle_threads[0].tls</code>，換人前是 main 的 <code>0x2000104c</code>；變數本身在 <code>0x200001f0</code>）；<code>p/x z_idle_threads[0].arch.basepri</code> → <code>0x0</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('載回 r4–r11 和堆疊指標', {
    goal: 'CPU 的 r4–r11 和 PSP 變成 idle 存的值，BASEPRI 變成 idle 的中斷遮罩。',
    problem: '這是上一回 <code>stmia</code> 的反向動作。idle 的 <code>callee_saved</code> 是第 1 回看過的那 9 格：r4–r11 全 0、<code>psp</code> 指向它堆疊上的初始 frame。把這 9 格載回暫存器，PSP 就指到 idle 的堆疊了。' })
  .code({
    ...PEND, from: '/* restore BASEPRI for the incoming thread */', to: 'msr PSP, ip', title: 'z_arm_pendsv（節錄）',
    skip: [['#ifdef CONFIG_FPU_SHARING', '/* load callee-saved + psp from thread */', 272],
           ['#else', '#endif /* CONFIG_ARMV6_M_ARMV8_M_BASELINE */', 346]],
    focus: {
      bp:  { has: 'msr BASEPRI, r0', refs: ['l-bp'] },
      add: { has: 'add r0, r2, #_thread_offset_to_callee_saved', refs: ['l-r', 'l-psp'] },
      ldm: { has: 'ldmia r0, {r4-r11, ip}', refs: ['l-r', 'l-psp'] },
      psp: { has: 'msr PSP, ip', refs: ['l-psp'] },
    },
  })
  .p(`${r('l-bp', '<code>msr BASEPRI, r0</code>')}：把上一節取出的 0 寫進 BASEPRI。注意這裡用的是 <code>BASEPRI</code> 不是 <code>BASEPRI_MAX</code>，所以可以放寬。放寬之後中斷可以再進來，但這時 <code>current</code> 和 <code>z_arm_tls_ptr</code> 都已經改好了。`)
  .aside('這時 PSP 還是 main 的值，r4–r11 也還沒換成 idle 的值（其中 r4、r6、r7 已被 PendSV 拿來暫存）。被中斷打斷會不會出事？不會，原因有三。' +
     '第一，PendSV 跑在 handler 模式，巢狀中斷的 frame 推在 MSP 上，不碰 PSP。' +
     '第二，中斷處理函式是一般 C 函式，依呼叫慣例，它用到 r4–r11 前會先存、返回前還原。' +
     '第三，PendSV 正在執行時不會再進一次；中斷若又掛號 PendSV，要等這次結束才進來。' +
     '以上是依 ARMv7-M 的例外規則和呼叫慣例推論，<code>swap_helper.S</code> 沒有註解說明這一點。', { kind: 'deep', title: '為什麼可以在 ldmia 之前放寬' })
  .p(`<code>ldmia</code> 是 <code>stmia</code> 的相反：從 r0 指的位址連續<b>載入</b>多個暫存器。r0 = idle + 48，載入 ${r('l-r', 'r4–r11')} 和 ip。最後 ${r('l-psp', '<code>msr PSP, ip</code>')} 把 ip 寫進 PSP。`)
  .aside('被略過的 70 多行全是 <code>B1</code> 沒開的功能：<code>CONFIG_FPU_SHARING</code>（換浮點暫存器 s16–s31）、<code>CONFIG_MPU_STACK_GUARD</code> 或 <code>CONFIG_USERSPACE</code>（重新設定 MPU、恢復決定特權／非特權模式的 <code>CONTROL.nPRIV</code> 位元）、<code>CONFIG_ARM_PAC_PER_THREAD</code>（換指標簽章保護 PAC 金鑰）。所以 <code>B1</code> 的 PendSV 只有 24 條指令（objdump <code>0x808</code>–<code>0x848</code>）。',
     { kind: 'deep' })
  .fig({
    type: 'struct', id: 'ld', name: 'ldmia 之後的 CPU 暫存器（GDB：停在 bx lr）',
    fields: [
      { id: 'l-r', name: 'r4 … r11', val: '全部 0x0', note: '= z_idle_threads[0].callee_saved.v1…v8' },
      { id: 'l-psp', name: 'PSP（= ip）', val: '0x20000c28', note: '= idle 的 callee_saved.psp：初始 frame 的位址', cls: 'hot' },
      { id: 'l-bp', name: 'BASEPRI', val: '0x0', note: 'idle 的中斷遮罩' },
      { id: 'l-lr', name: 'lr', val: '0xfffffffd', note: '沒動過：還是進入 PendSV 時硬體給的 EXC_RETURN' },
    ],
    caption: '此刻 CPU 上已經沒有 main 的任何值。PSP 指向 idle 堆疊上那塊從沒被用過的初始 frame。',
  })
  .conclude('ldmia 把 idle 的 r4–r11 和 PSP 載回 CPU，PSP 指到 idle 的初始 frame，BASEPRI 恢復成 0。',
    { proof: '停在 <code>0x848</code>（<code>bx lr</code>）：<code>r4</code>–<code>r11</code> 全 <code>0x0</code>、<code>psp 0x20000c28</code>、<code>r12 0x20000c28</code>、<code>basepri 0x0</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('用例外返回跳進新執行緒', {
    goal: 'CPU 離開 PendSV，回到執行緒模式，從 idle 的 frame 裡的 pc 開始執行。',
    problem: '剩下的 r0–r3、r12、lr、pc、xPSR 在 idle 的堆疊上，PSP 已經指著它們。進入例外時是硬體推的，那離開時能不能也讓硬體彈出來？' +
      '可以，只要用「例外返回」的方式離開 PendSV：把 EXC_RETURN 載入 pc。' })
  .code({
    ...PEND, from: 'msr PSP, ip', to: 'bx lr', title: 'z_arm_pendsv 的最後兩條指令（節錄）',
    skip: [['#ifdef CONFIG_BUILTIN_STACK_GUARD', '#endif /* CONFIG_INSTRUMENT_THREAD_SWITCHING */']],
    focus: {
      ret: { has: 'bx lr', refs: ['i-pc', 'i-r0'], state: 'pop:bx lr 之後' },
    },
  })
  .aside('<code>bx lr</code> 前面略過的是 <code>CONFIG_BUILTIN_STACK_GUARD</code>（設定 PSPLIM 暫存器）和 <code>CONFIG_INSTRUMENT_THREAD_SWITCHING</code> 兩段，<code>B1</code> 都沒開，objdump 裡 <code>msr PSP, ip</code> 的下一條就是 <code>bx lr</code>。', { kind: 'deep' })
  .p(`<code>bx lr</code> 平常是「跳到 lr 指的位址」。但此刻 lr 是 <code>0xfffffffd</code>，這不是一個真正的位址，而是 EXC_RETURN。CPU 看到 pc 被設成這種值，就執行<b>例外返回</b>：` +
     `依 bit 2 選 PSP，從 PSP 彈出 8 個字到 r0–r3、r12、lr、pc、xPSR，PSP 加 32，回到執行緒模式。按下圖按鈕看 ${st('pop:bx lr 之前', 'bx lr 之前')} 和 ${st('pop:bx lr 之後', 'bx lr 之後')}。`)
  .fig({
    type: 'memory', id: 'pop', title: 'idle 堆疊頂端（低位址在左）',
    states: [
      { name: 'bx lr 之前', note: 'PSP = 0x20000c28，指著初始 frame', regions: idleRegions(false),
        ptrs: [ { id: 'p-psp', label: 'PSP 0x20000c28', at: 'i-r0' } ] },
      { name: 'bx lr 之後', note: '硬體彈出 8 格：PSP = 0x20000c48，pc = 0x15c', regions: idleRegions(true),
        ptrs: [ { id: 'p-psp', label: 'PSP 0x20000c48', at: 'i-tls' } ] },
    ],
    caption: '這塊 frame 是 Ch3 第 4 回 arch_new_thread 偽造的：pc 是 z_thread_entry，r0 是真正的入口 idle（0x1e0b，最低位元 1 表示 Thumb），r1 是 &_kernel。',
  })
  .p(`彈出之後，pc = ${r('i-pc', '<code>0x15c</code>')}（<code>z_thread_entry</code>），r0 = ${r('i-r0', '<code>0x1e0b</code>')}。依照函式呼叫慣例，r0–r3 是前 4 個參數，所以 CPU 就像執行了 <code>z_thread_entry(idle, &amp;_kernel, NULL, NULL)</code>。` +
     '<code>z_thread_entry</code> 再呼叫 <code>idle(&amp;_kernel, NULL, NULL)</code>，和 <code>init_idle_thread</code> 建立 idle 時給的參數一致（建立時寫的是 <code>&amp;_kernel.cpus[0]</code>；<code>cpus</code> 是 <code>_kernel</code> 的第一個成員，所以是同一個位址，GDB 顯示成 <code>_kernel</code>）。',
     { cite: [[ATH, 'iframe->a1 = (uint32_t)entry;'], [INIT, 'stack_size, idle, &_kernel.cpus[i],'], [KS, 'struct _cpu cpus[CONFIG_MP_MAX_NUM_CPUS];']] })
  .p('把 Ch3 第 4 回的「建立新執行緒」和上一回的「存下舊執行緒」放進同一張表，就會發現 PendSV 的精妙之處——<b>同一條 <code>bx lr</code> 同時處理「第一次啟動」與「自己讓出後被叫醒」兩種執行緒，組語一行都不用分分支</b>：')
  .fig({
    type: 'table', id: 'twokinds', title: '同一條 bx lr：首次啟動 vs 被叫醒的堆疊 frame 對照',
    cols: ['比較項目', '首次被換上的執行緒（如本回的 idle）', '自己讓出、再被叫醒的執行緒（如呼叫 k_sleep 後醒來）'],
    rows: [
      { cells: ['堆疊上的 32 B frame 是誰寫的', '建立時 <code>arch_new_thread</code> <b>軟體事先偽造</b>（Ch3 第 4 回）', '上次被換下進入 PendSV 時 <b>硬體自動推入</b>（本章第 5 回）'] },
      { cells: ['frame 裡的 <code>pc</code> 指哪裡', '共用入口 <code>z_thread_entry</code>（<code>0x15c</code>）', '當初被打斷的位置（<code>arch_swap</code> 裡的 <code>isb</code> <code>0xfce</code>）'], cls: 'hot' },
      { cells: ['frame 裡的 <code>r0–r3</code> 是什麼', '真正的入口函式與 3 個參數（<code>idle, &amp;_kernel, 0, 0</code>）', '當初被打斷瞬間的暫存器值'] },
      { cells: ['<code>bx lr</code> 彈出後發生的事', '像剛呼叫 <code>z_thread_entry(idle, …)</code>，從頭開始執行', '繼續執行 <code>arch_swap</code> 最後一行：讀出並回傳 <code>swap_return_value</code>'], cls: 'ok' },
    ],
    caption: '因為 arch_new_thread 偽造的格式和硬體推入的格式一模一樣，PendSV 不必知道新執行緒是不是第一次跑。',
  })
  .p('如果執行緒是<b>被中斷搶走</b>的（第 4 回第 5 節），存和載的動作完全一樣，只是 frame 的 pc 是當時被打斷的位置，換回來就從那裡接著跑。它沒有呼叫 <code>arch_swap</code>，所以不會讀 <code>swap_return_value</code>；它的 <code>arch.basepri</code> 也沒有人寫，保持換上時清成的 0。這是依原始碼推得，<code>B1</code> 沒有發生。',
     { cite: [EXIT, 'if (_kernel.ready_q.cache != _kernel.cpus->current) {'] })
  .conclude('bx lr 以 EXC_RETURN 觸發例外返回，硬體從 idle 堆疊彈出偽造的 frame，CPU 進入 z_thread_entry(idle)。',
    { proof: '停在 <code>z_thread_entry</code>（第二次）：<code>r0 0x1e0b</code>、<code>r1 0x2000021c</code>、<code>pc 0x15c</code>、<code>psp 0x20000c48</code>、<code>control 0x2</code>（執行緒模式、用 PSP）' })

  // ── 5 ────────────────────────────────────────────────
  .section('讓被換回來的執行緒知道結果', {
    goal: '一個之後被換回來的執行緒，能從 arch_swap 的回傳值知道它為什麼被叫醒。',
    problem: '一個等 semaphore 的執行緒被換下，可能是因為等到了，也可能是逾時。它被換回來時，<code>arch_swap</code> 回傳的值要能區分這兩種情況。' +
      '第 4 回 <code>arch_swap</code> 先放了 <code>-EAGAIN</code>；叫醒它的一方要能改掉這個值。' })
  .code({
    file: KAF, fn: 'static ALWAYS_INLINE void arch_thread_return_value_set(struct k_thread *thread, unsigned int value)',
    focus: { set: { has: 'thread->arch.swap_return_value = value;', refs: ['rv-v'] } },
  })
  .p(`就一行：改寫 ${r('rv-v', '<code>arch.swap_return_value</code>')}。例如 <code>sched.c</code> 的 <code>unpend_all</code> 叫醒等待佇列上的每個執行緒時，先把它設成 0，再放進 ready queue。`,
     { cite: [SCH, 'arch_thread_return_value_set(thread, 0);', 586] })
  .p('被叫醒的執行緒換回來時，從 <code>arch_swap</code> 的最後一行繼續：<code>return _current-&gt;arch.swap_return_value;</code>。沒人改過，就是 <code>-EAGAIN</code>。這也是第 4 回 <code>__ISB()</code> 要防的事：PendSV 必須在讀這一格<b>之前</b>發生。')
  .p(`下圖是範例 <code>B10</code> 裡的 wait_high 等 semaphore 的過程。看 ${r('rv-v', '回傳值那一格')} 被誰寫了兩次，又在什麼時候才被讀：`,
     { cite: ['zephyr/kernel/include/ksched.h', 'z_thread_return_value_set_with_data(thread,'] })
  .fig(RV)
  .p('對 wait_high 來說，它只是呼叫了一個函式、拿到回傳值，不知道中間 CPU 去過別的地方。回傳值不放在堆疊 frame 的 r0，因為 <code>thread.h</code> 的註解說那一格不能可靠地寫入（第 1 回第 4 節）。')
  .conclude('叫醒一個執行緒的一方用 arch_thread_return_value_set 改寫 swap_return_value，它換回來時 arch_swap 就回傳這個值；沒人改就是 -EAGAIN。',
    { proof: '<code>B1</code> 沒有執行緒被換回來，改用本教材的範例 <code>B10</code>（<code>apps/lab</code>）：wait_high 在 <code>k_sem_take</code> 裡睡著時 <code>swap_return_value</code>=-11（<code>-EAGAIN</code>），main 呼叫 <code>k_sem_give</code> 之後變成 0；它醒來後 <code>k_sem_take</code> 回傳 0' })

  // ── 6 ────────────────────────────────────────────────
  .section('把一次換人從頭到尾串起來', {
    goal: '能用一張圖說出 B1 那一次換人的每一步，以及每一項狀態最後在哪裡。',
    problem: '六回下來，我們看了結構、狀態位元、堆疊，以及換人的 C 程式和 PendSV。這一章的問題是：「一個執行緒被換下 CPU 時，它的狀態存在哪裡？」現在把整條路徑接起來，一次回答。' })
  .fig({
    type: 'flow', id: 'all', title: 'B1 唯一的一次換人（main → idle）',
    nodes: [
      { id: 'a-ret', label: 'main() 返回', sub: 'z_thread_entry', kind: 'code', col: 0, row: 0 },
      { id: 'a-halt', label: 'halt_thread', sub: 'DEAD · cache = idle', kind: 'code', col: 1, row: 0 },
      { id: 'a-swap', label: 'arch_swap', sub: '存 key · 掛號 PendSV', kind: 'code', col: 2, row: 0 },
      { id: 'a-hw1', label: '硬體推 8 格', sub: '到 main 堆疊', kind: 'hw', col: 2, row: 1 },
      { id: 'a-save', label: 'PendSV：存', sub: 'stmia → main.callee_saved', kind: 'mem', col: 1, row: 1 },
      { id: 'a-load', label: 'PendSV：載', sub: 'current · TLS · ldmia', kind: 'mem', col: 0, row: 1 },
      { id: 'a-hw2', label: '硬體彈 8 格', sub: 'bx lr · 從 idle 堆疊', kind: 'hw', col: 0, row: 2 },
      { id: 'a-idle', label: 'z_thread_entry(idle)', sub: 'idle 開始執行', kind: 'ok', col: 1, row: 2 },
    ],
    edges: [
      { from: 'a-ret', to: 'a-halt', kind: 'call' },
      { from: 'a-halt', to: 'a-swap', kind: 'call' },
      { from: 'a-swap', to: 'a-hw1', kind: 'pass', label: 'BASEPRI=0' },
      { from: 'a-hw1', to: 'a-save', kind: 'call' },
      { from: 'a-save', to: 'a-load', kind: 'data' },
      { from: 'a-load', to: 'a-hw2', kind: 'call' },
      { from: 'a-hw2', to: 'a-idle', kind: 'pass' },
    ],
    caption: '第一排是 C 程式（第 2、4 回）；第二排從右到左是硬體推 frame 和 PendSV（第 5、6 回）；第三排是硬體彈出 frame、進入 idle。',
  })
  .p(`回答本章的問題：第 5 回的三處，加上第 2 回的 <code>thread_state</code>，被換下的執行緒狀態共分成四處：${r('w-cs', '三處在它的 <code>struct k_thread</code>')}，${r('w-fr', '一處在它自己的堆疊')}。`)
  .fig({
    type: 'table', id: 'where', title: '一個被換下的執行緒，狀態存在哪裡（B1）',
    cols: ['狀態', '存在哪裡', '誰寫入', '誰讀回'],
    rows: [
      { id: 'w-cs', cells: ['r4–r11、PSP', '<code>k_thread.callee_saved</code>（offset 48）', 'PendSV <code>stmia</code>', 'PendSV <code>ldmia</code>'], cls: 'hot' },
      { id: 'w-fr', cells: ['r0–r3、r12、lr、pc、xPSR', '執行緒堆疊上的 32 B frame', '硬體（進入例外）', '硬體（<code>bx lr</code> 例外返回）'], cls: 'hot' },
      { id: 'w-bp', cells: ['中斷遮罩、回傳值', '<code>k_thread.arch</code>（offset 120、124）', '<code>arch_swap</code>（自己讓出時）', 'PendSV、<code>arch_swap</code>'] },
      { id: 'w-st', cells: ['能不能跑、在不在佇列', '<code>k_thread.base.thread_state</code>', '排程器 C 程式', '排程器 C 程式'] },
    ],
    caption: 'TLS 不算「被存下」：它本來就在執行緒自己的堆疊頂端，換人時只換 z_arm_tls_ptr 這個指標。',
  })
  .conclude('B1 的一次換人由 C 程式選人、掛號 PendSV，再由 PendSV 存舊載新、用例外返回進入新執行緒；被換下的執行緒狀態全在它的 k_thread 和它自己的堆疊上。',
    { proof: '同一次執行：<code>z_main_thread.callee_saved.psp</code> = <code>0x20000ff8</code>，該位址起 8 字是 main 的 frame；<code>current</code> = <code>0x20000050</code>；idle 從 <code>z_thread_entry</code> 進入 <code>idle()</code>（<code>pc 0x1e0a</code>）' })

  .verify('<p>在 QEMU 用 GDB 停在 <code>bx lr</code>（<code>0x848</code>）、<code>z_thread_entry</code>（第二次）、<code>idle</code>，對照本回的完成狀態：</p>' +
    '<ol><li><code>p/x _kernel.cpus[0].current</code> → <code>0x20000050</code>（idle）；ICSR=<code>0x80e</code>：PendSV 沒有再被掛號（bit 28 在進入時已由硬體清掉）。</li>' +
    '<li><code>p/x z_arm_tls_ptr</code> → <code>0x20000c4c</code>（idle 的 TLS）。</li>' +
    '<li><code>bx lr</code> 前 <code>r4</code>–<code>r11</code> 全 0、<code>psp 0x20000c28</code>（idle 的 <code>callee_saved</code>）。</li>' +
    '<li><code>bx lr</code> 之後停在 <code>z_thread_entry (entry=0x1e0b &lt;idle&gt;, p1=0x2000021c &lt;_kernel&gt;)</code>，<code>psp 0x20000c48</code>，<code>control 0x2</code>。</li>' +
    '<li>再停在 <code>idle</code> 第一行：<code>pc 0x1e0a</code>；<code>z_main_thread.base.thread_state</code> 仍是 <code>0x8</code>。</li></ol>' +
    '<p><b>idle 從自己的堆疊上接著跑，B1 唯一的一次換人完成。</b></p>')
  .emit();
