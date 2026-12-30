const { project, r, T, L, R, B, APP, FAULT, FS, AFAT, FAT } = require('./common.js');
const P = project('build-debug');

const TRAP = { type: 'anim', id: 'trap', title: '現場留在 crasher 的堆疊，處理程式用另一塊',
  alt: 'crasher 執行除法，除數是 0。硬體把 8 個暫存器推進 crasher 的堆疊，CPU 改用中斷堆疊執行 z_arm_fault。z_arm_fault 用 PSP 找到剛才那疊暫存器',
  width: 390, height: 342,
  legend: 'r0、r1、例外編號 6 和 PSP 指到現場，都是 GDB 量到的。圖中只列 8 個暫存器裡的 3 個。格子大小不按比例。',
  items: {
    cpu: B(195, 48, 366, 68, '正在跑：crasher', { sub: 'return total / count;', tone: 'accent' }),
    r: T(195, 102, '暫存器：r0 = 0xcafe，r1 = 0', { size: 16 }),
    n1: T(98, 140, 'crasher 的堆疊'), n2: T(292, 140, '中斷堆疊'),
    f1: B(98, 240, 180, 176), f2: B(292, 240, 180, 176),
    u: B(98, 180, 160, 40, '函式用掉的'),
    fr: B(98, 258, 160, 92, '', { tone: 'warn' }), 
    a: T(98, 224, 'r0 = 0xcafe'), b: T(98, 246, 'r1 = 0'), c: T(98, 268, 'pc = 除法那一行'), d: T(98, 290, '…另外 5 個'),
    h: B(292, 180, 160, 40, 'z_arm_fault 在用', { tone: 'accent' }),
    p: B(292, 258, 160, 48, '參數 PSP', { sub: '現場在哪裡' }),
  },
  edges: { push: { from: 'r', to: 'fr' }, look: { from: 'p', to: 'fr' } },
  hidden: ['fr', 'a', 'b', 'c', 'd', 'h', 'p', 'push', 'look'],
  steps: [
    { say: 'crasher 執行到除法。total 在 r0，count 在 r1，值是 0。', hot: ['r'] },
    { say: '開機時已經打開除以 0 的陷阱。這條除法不給答案，CPU 放下 crasher，進入 usage fault。', set: { cpu: { label: 'CPU：usage fault', sub: '例外編號 6', tone: 'red' } }, hot: ['cpu'] },
    { say: '跳走之前，硬體自動把 8 個暫存器推進 crasher 自己的堆疊。這就是現場。', show: ['fr', 'a', 'b', 'c', 'd'], hot: ['fr'] },
    { say: '接著 CPU 改用中斷堆疊，執行處理程式 z_arm_fault。crasher 的堆疊不會再被動到。', set: { cpu: { label: '正在跑：z_arm_fault', sub: '改用中斷堆疊', tone: 'accent' }, r: { label: '暫存器：已經換成別的值' } }, show: ['h'], hot: ['cpu', 'h'] },
    { say: '組合語言把 PSP 當參數傳進來。z_arm_fault 順著它，就讀得到出事當下的 r1 = 0。', show: ['p', 'look'], hot: ['look', 'b'] },
  ] };
const b = (x, w, label, tone, y) => ({ shape: 'bar', x, y, w, h: 30, tone, label });
const SPAN = { type: 'timeline', id: 'span', title: '先記錄再停機，因為停機之後不會回來',
  alt: '由左到右：crasher 出事，核心擋住中斷，印出原因，做 coredump，處理函式印一行後進入空迴圈，不再結束。擋住中斷的狀態從頭蓋到尾，其他執行緒不再執行',
  width: 390, height: 222,
  legend: 'B6 的預設處理函式。順序依原始碼，沒有量時間，長度不按比例。crasher 和擋住中斷之間，還有 ARM 層翻代號、印暫存器，圖中省略。',
  items: {
    h1: T(8, 18, 'CPU 在做什麼', L),
    x: b(8, 62, 'crasher', 'red', 48), p: b(84, 66, '印原因', 'plain', 48), c: b(152, 90, 'coredump', 'accent', 48), k: b(244, 138, '停機：空迴圈 …', 'red', 48),
    h2: T(8, 92, '中斷', L), i: b(84, 298, '從這裡起一直擋住 …', 'warn', 122),
    h3: T(8, 166, 'main、worker、idle', L), o: b(84, 298, '不會再輪到', 'mute', 196),
    v: { shape: 'vline', x: 244, y: 52, h: 56 }, vt: T(244, 92, '過了這條線，什麼都做不了'),
  }, edges: {}, hot: ['c'] };

P.chapter({ series: __dirname + '/series.json', n: 5 })
  .recall('上回量完堆疊，<code>main</code> 接著啟動 <code>crasher</code> 執行緒。它呼叫 <code>handle_packet</code>，裡面算平均值時 <code>count</code> 是 0。')

  // 1
  .section('讓 CPU 自己抓到除以 0', {
    goal: '知道除以 0 是怎麼變成一次跳轉的。',
    problem: 'C 語言沒有規定除以 0 要怎麼辦。如果 CPU 默默給出 0，錯誤會一路帶到很遠的地方。需要硬體在<b>當下</b>停住。' })
  .p('先看整條路。這一回走前三步，下一回走最後一步。')
  .fig({ type: 'chain', id: 'road', items: [
    { id: 'rd1', fn: 'CPU：usage fault', depth: 0, note: '硬體' },
    { id: 'rd2', fn: 'z_arm_fault()', depth: 1, note: 'ARM 架構層：翻成代號' },
    { id: 'rd3', fn: 'z_fatal_error()', depth: 2, note: '通用核心：印、存、決定' },
    { id: 'rd4', fn: 'coredump()', depth: 3, note: '下一回' },
  ] })
  .code({ file: APP, fn: '__noinline uint32_t average(uint32_t total, uint32_t count)', focus: { d: { has: 'return total / count;', refs: ['trap-cpu'] } } })
  .p('<code>volatile</code> 讓範例裡的 <code>samples</code> 每次都真的從記憶體讀。少了它，編譯器在編譯時就看得出除數是 0，可能產生別的程式碼。')
  .code({ file: APP, fn: '__noinline void handle_packet(uint32_t length)', focus: { z: { has: 'volatile uint32_t samples = 0;', refs: ['trap-r'] } } })
  .p('<code>__noinline</code> 要求編譯器保留獨立的函式，不要把內容搬進呼叫端。這樣 GDB 的呼叫堆疊才看得到兩層。')
  .p('Cortex-M3 有一個開關控制除以 0 要不要報錯。Zephyr 開機時把它打開：')
  .code({ file: FAULT, title: 'z_arm_fault_init()（節錄）', fn: 'void z_arm_fault_init(void)', to: 'SCB->CCR |= SCB_CCR_DIV_0_TRP_Msk;',
    focus: { t: { has: 'SCB->CCR |= SCB_CCR_DIV_0_TRP_Msk;', refs: ['trap-cpu'] } } })
  .p('之後一執行除法指令就觸發 <b>usage fault</b>，一種<b>例外</b>（exception）：CPU 放下手上的工作，跳到事先登記的處理程式。跳之前，硬體自動把 8 個暫存器推進目前的堆疊，其中 <code>pc</code> 是出事指令的位址、<code>lr</code> 是返回位址。這疊資料叫 <b>exception stack frame</b>。')
  .p('這裡有兩塊堆疊。執行緒用自己的，位置記在 <code>PSP</code>；例外和中斷用中斷堆疊，位置記在 <code>MSP</code>（Ch3）。下圖看出事當下的 <code>r0</code> 和 <code>r1</code> 被放到哪一塊，處理程式又怎麼找到它們。')
  .fig(TRAP)
  .p('處理程式不用 <code>crasher</code> 的堆疊，所以那疊暫存器不會被它蓋掉。後面印訊息和做 coredump，用的都是這份現場。')
  .p('序列埠的完整輸出裡，<code>r12</code> 是 <code>0xaaaaaaaa</code>，不用緊張。新執行緒第一次執行時，暫存器的初值是從堆疊取回的；核心沒有填 <code>r12</code> 那一格，格子裡還是上一回的塗料。', { cite: ['zephyr/kernel/thread.c', 'memset(buf_start, 0xaa, buf_size);'] })
  .conclude('除法指令在 count 為 0 時讓 CPU 進入 usage fault（例外編號 6），現場的暫存器已經存在 crasher 的堆疊上。',
    { proof: 'GDB 停在 <code>z_arm_fault</code>：<code>ipsr=6 cfsr=0x2000000</code>；堆疊上 <code>r0=0xcafe r1=0x0</code>，存下的 pc 就是 <code>average</code>' })

  // 2
  .section('把硬體訊號翻成原因代號', {
    goal: '讓後面的程式只需要看一個數字就知道出了什麼事。',
    problem: '各種 CPU 的錯誤暫存器長得不同。通用的核心程式不該認得它們。需要在架構層翻成統一的代號，並把現場整理成一份結構。' })
  .p('跳到哪裡由<b>向量表</b>決定：一張放在固定位置的函式位址表，每種例外一格（Ch3）。usage fault 那一格指向 <code>z_arm_usage_fault</code>。它和 hard fault、bus fault 共用同一段組合語言。', { cite: [FS, 'SECTION_SUBSEC_FUNC(TEXT,__fault,z_arm_usage_fault)'] })
  .p('例外入口用組合語言寫，先把 MSP、PSP 和 <code>EXC_RETURN</code>（記錄剛才用哪個堆疊的特殊值）傳給 C 函式 <code>z_arm_fault</code>。')
  .code({ file: FS, title: '例外入口（節錄）', fn: 'mrs r0, MSP', end: 'bl z_arm_fault',
    focus: { m: { has: 'mrs r1, PSP', refs: ['rg-p'] }, e: { has: 'mov r2, lr /* EXC_RETURN */', refs: ['rg-e'] }, c: { has: 'push {r4-r11}', refs: ['rg-c'] } } })
  .p('<code>mrs</code> 把特殊暫存器讀進一般暫存器，<code>mov</code> 在暫存器之間搬資料，<code>bl</code> 呼叫函式。硬體沒有自動存的 <code>r4</code>–<code>r11</code>，在這裡手動推進堆疊（<code>CONFIG_EXTRA_EXCEPTION_INFO</code> 有開）。')
  .fig({ type: 'table', id: 'regs', title: '交給 z_arm_fault 的 4 個參數', cols: ['暫存器', '內容'],
    rows: [
      { id: 'rg-m', cells: ['<code>r0</code>', 'MSP'] },
      { id: 'rg-p', cells: ['<code>r1</code>', 'PSP：出事的是執行緒，現場在這個堆疊'] },
      { id: 'rg-e', cells: ['<code>r2</code>', 'EXC_RETURN'] },
      { id: 'rg-c', cells: ['<code>r3</code>', '存著 r4–r11 的位置'] },
    ] })
  .code({ file: FAULT, title: 'usage_fault()（節錄）', fn: 'static uint32_t usage_fault(const struct arch_esf *esf)',
    from: 'uint32_t reason = K_ERR_ARM_USAGE_GENERIC;', to: 'PR_FAULT_INFO("  Division by zero");',
    focus: { c: { has: 'if ((SCB->CFSR & SCB_CFSR_DIVBYZERO_Msk) != 0) {', refs: ['q-bit'] }, v: { has: 'reason = K_ERR_ARM_USAGE_DIV_0;', refs: ['q-num'] } } })
  .p(`<code>CFSR</code> 是硬體的錯誤狀態暫存器，${r('q-bit', '其中一個位元')}代表除以 0。查到後設成 ${r('q-num', 'K_ERR_ARM_USAGE_DIV_0')}。架構專屬的代號從 16 開始，這個是 30。`, { cite: ['zephyr/include/zephyr/fatal_types.h', 'K_ERR_ARCH_START = 16'] })
  .fig({ type: 'table', id: 'codes', title: '原因代號', cols: ['代號', '名稱', '誰定義'],
    rows: [
      { id: 'q-gen', cells: ['0～4', 'CPU exception、stack check fail、oops、panic 等', '通用核心'] },
      { id: 'q-num', cells: ['30', '<code>K_ERR_ARM_USAGE_DIV_0</code>', 'ARM 架構'], cls: 'hot' },
      { id: 'q-bit', cells: ['（輸入）', '<code>CFSR = 0x02000000</code>', '硬體'] },
    ] })
  .p('通用核心只認得 0～4 的名字，所以下面印出的文字是 <code>Unknown error</code>。看到代號大於等於 16，就要去架構的標頭檔查。', { cite: [FAT, 'return "Unknown error";'] })
  .conclude('usage_fault 讀 CFSR，把除以 0 翻成代號 30，再交給 z_arm_fatal_error。',
    { proof: 'GDB 停在 <code>z_fatal_error</code>：<code>reason=30 current is crasher=1 r0=0xcafe r1=0x0</code>' })

  // 3
  .section('決定要停機還是只丟掉執行緒', {
    goal: '看懂通用處理程式做的 3 件事和順序。',
    problem: '現在有原因代號和現場。要印出來讓人看、留存記憶體，最後決定系統的命運。順序不能亂：停機之後什麼都做不了。' })
  .code({ file: FAT, title: 'z_fatal_error()（節錄）', fn: 'void z_fatal_error(unsigned int reason, const struct arch_esf *esf)',
    from: 'unsigned int key = arch_irq_lock();', to: 'k_sys_fatal_error_handler(reason, esf);',
    skip: [['/* The printk lock is not', '*/'], ['/* twister looks for', '*/'], ['/* FIXME: This doesn', '#endif /* CONFIG_ARCH_HAS_NESTED_EXCEPTION_DETECTION */'], ['/*', '#else', 141, 153], ['#endif', '#endif', 155, 155]],
    focus: {
      l: { has: 'unsigned int key = arch_irq_lock();', refs: ['span-i'] },
      p: { has: 'EXCEPTION_DUMP(">>> ZEPHYR FATAL ERROR %d: %s on CPU %d"', refs: ['span-p'] },
      c: { has: 'coredump(reason, esf, thread);', near: 154, refs: ['span-c'] },
      h: { has: 'k_sys_fatal_error_handler(reason, esf);', refs: ['span-k'] },
    } })
  .p('下圖把這幾行攤在時間上。看 <code>coredump</code> 排在哪條線的前面。')
  .fig(SPAN)
  .p('預設的處理函式印出 <code>Halting system</code>，呼叫 <code>arch_system_halt</code>：關中斷，然後空迴圈。<code>B6</code> 沒有覆寫它，也沒有開 <code>CONFIG_RESET_ON_FATAL_ERROR</code>。', { cite: [FAT, 'for (;;) {'] })
  .p('<b>為什麼要先關中斷</b>：印訊息和倒記憶體要花很多時間，這段期間如果讓其他執行緒繼續跑，它們會改掉正在記錄的資料。原始碼註解也寫明這段程式不能被搶走。', { cite: [FAT, "We can't allow this code to be preempted"] })
  .p('<code>EXCEPTION_DUMP</code> 是核心在出事時用的印訊息巨集，本章的 build 會印出 <code>E:</code> 開頭的行。在它之前，核心先呼叫 <code>printk_panic()</code>，意思是放棄輸出用的鎖：出事的程式可能正好拿著它，等它只會卡死。<code>B6</code> 沒開 <code>CONFIG_PRINTK_SYNC</code>，本來就沒有這把鎖，所以這個呼叫在本章是空的。', { cite: [FAT, 'printk_panic();'] })
  .conclude('z_fatal_error 依序關中斷、印訊息、做 coredump、交給處理函式；B6 的結局是停機。',
    { proof: '序列埠最後一行 <code>E: Halting system</code>；GDB 在 <code>arch_system_halt</code> 看到 <code>reason=30</code>' })

  .verify('<p><code>west build -d build-debug -t run</code> 的錯誤段落（節錄）：</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">E: ***** USAGE FAULT *****\nE:   Division by zero\nE: r0/a1:  0x0000cafe  r1/a2:  0x00000000  r2/a3:  0x00000000\nE: Faulting instruction address (r15/pc): 0x00003c12\nE: >>> ZEPHYR FATAL ERROR 30: Unknown error on CPU 0\nE: Current thread: 0x20000068 (crasher)\n…（coredump）\nE: Halting system</pre><p><code>r0</code> 是 <code>total</code>（0xCAFE），<code>r1</code> 是 <code>count</code>（0）。位址在重新 build 後可能不同。</p>')
  .next('印出的暫存器只是一瞬間。下一回看 <code>…（coredump）</code> 那一大段，怎麼讓你在電腦上像沒停機一樣查變數。')
  .emit();
