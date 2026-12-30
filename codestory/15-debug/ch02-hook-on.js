const { project, r, T, L, R, B, APP, SEM, TM, TH, UH, UC, HOOKS } = require('./common.js');
const P = project('build-debug-trace');

const LINK = { type: 'anim', id: 'link', title: '同名的兩個函式，連結器選你寫的那個',
  alt: '追蹤點呼叫 tracing_user.c 的函式，它再呼叫 _user 版本。沒有人寫時接到空的弱函式；main.c 寫了同名函式後，連結器改接 main.c 的版本，執行時計數器加 1',
  width: 390, height: 330,
  legend: '左右兩個下排函式的全名都是 sys_trace_k_sem_give_enter_user。前 4 步發生在 build 時，第 5 步才是執行時。離開點另有一組相同的路，圖中省略。',
  items: {
    st: T(8, 18, 'build：連結時', { ...L, size: 16, tone: 'accent' }),
    sem: B(195, 62, 230, 48, 'z_impl_k_sem_give', { sub: 'sem.c' }),
    fwd: B(195, 150, 256, 48, 'sys_trace_k_sem_give_enter', { sub: 'tracing_user.c' }),
    weak: B(98, 254, 180, 52, '…_enter_user', { sub: '弱的，內容是空的' }),
    mine: B(292, 254, 180, 52, '…_enter_user', { sub: '你在 main.c 寫的', tone: 'ok' }),
    cnt: T(292, 304, 'dbg_trace_give = 0', { size: 16 }),
    w: T(98, 304, 'tracing_user.c'),
  },
  edges: { c1: { from: 'sem', to: 'fwd' }, c2: { from: 'fwd', to: 'weak' }, c3: { from: 'fwd', to: 'mine' } },
  hidden: ['weak', 'w', 'mine', 'cnt', 'c2', 'c3'],
  steps: [
    { say: '追蹤巨集已經換成一個普通呼叫，走到 tracing_user.c。這個函式只會再呼叫名字多了 _user 的版本。', hot: ['c1', 'fwd'] },
    { say: '核心自己備了一個 _user 版本，內容是空的，還標成「弱」。你什麼都沒寫時，就接到它，連結不會失敗。', set: { st: { label: 'build：你沒寫的時候' } }, show: ['weak', 'w', 'c2'], hot: ['weak'] },
    { say: '現在你在 main.c 寫了名字完全相同的函式。它沒有標成弱，是一般的函式。', set: { st: { label: 'build：你也寫了一個' } }, show: ['mine', 'cnt'], hot: ['mine'] },
    { say: '連結器看到兩個同名的，選一般的那個，丟掉弱的。呼叫因此接到你的函式。你不必註冊。', hide: ['c2'], show: ['c3'], set: { st: { label: 'build：連結器選一個' }, weak: { tone: 'mute', sub: '被丟掉' } }, hot: ['c3', 'mine'] },
    { say: '執行時，main 呼叫 k_sem_give(&dbg_sem)。上鎖之後，一路走進你的函式，計數器加 1。', set: { st: { label: '執行時' }, cnt: { label: 'dbg_trace_give = 1', tone: 'ok' } }, hot: ['c1', 'c3', 'cnt'] },
  ] };
const items = { nm: T(4, 32, 'main', L), nw: T(4, 88, 'worker', L), k: T(4, 178, '計數', L) };
[110, 222, 334].forEach((c, i) => {
  const n = i + 1;
  items['g' + n] = { shape: 'bar', x: c - 50, y: 32, w: 44, h: 30, tone: 'accent', label: 'give' };
  items['w' + n] = { shape: 'bar', x: c - 6, y: 88, w: 40, h: 30, tone: 'ok', label: '跑' };
  items['a' + n] = T(c, 122, ['take 第 1、2 次', 'take 第 3 次', '拿到第 3 個'][i]);
  items['b' + n] = T(c, 142, ['第 2 次要等', '也要等', '不再 take'][i]);
  items['k' + n] = T(c, 178, ['give 1、take 2', 'give 2、take 3', 'give 3、take 3'][i], n === 3 ? { tone: 'ok' } : {});
});
items.p = { shape: 'bar', x: 368, y: 32, w: 20, h: 30, tone: 'accent' };
items.pt = T(388, 62, '印出計數', R);
const ROUNDS = { type: 'timeline', id: 'rounds', title: 'main 一睡，worker 就跑；兩邊各呼叫 3 次',
  alt: '三輪。main 每輪 give 一次就睡，worker 接著跑。worker 第一輪呼叫第 1、2 次 take，第二輪呼叫第 3 次，第三輪拿到就不再 take。最後 main 印出 give 3、take 3',
  width: 390, height: 198,
  legend: '從左到右是時間，長度不按比例。順序依原始碼，沒有量時間；實際量到的是最後的 3 和 3。',
  items, edges: {}, hot: ['p'] };

P.chapter({ series: __dirname + '/series.json', n: 2 })
  .recall('上回看到，<code>CONFIG_TRACING</code> 沒開時，追蹤巨集換成 <code>do { } while (false)</code>，<code>k_sem_give</code> 裡不剩任何東西。這一回換成 <code>B18</code>：同一份程式加上 <code>trace.conf</code> 的兩行，打開 tracing，並選「使用者自訂函式」這個格式。')

  // 1
  .section('先把巨集拼成一個函式名稱', {
    goal: '知道 k_sem 和 give 這兩個字最後拼出哪個名字。',
    problem: '巨集拿到的是 <code>k_sem</code>、<code>give</code>、<code>sem</code> 三段文字。核心有幾百個追蹤點，不可能每個都單獨寫一套替換規則。怎麼用一條規則拼出不同的名字？' })
  .p('兩個 build 的差別只有 <code>trace.conf</code>：')
  .p('<pre style="white-space:pre-wrap;overflow-wrap:anywhere">CONFIG_TRACING=y\nCONFIG_TRACING_USER=y</pre>')
  .p('第一行讓追蹤巨集不再是空的。第二行選「格式」：追蹤到的事件交給誰處理。Zephyr 另有給分析工具用的格式（例如 SystemView、CTF）；本章用 <code>USER</code>，因為它直接呼叫一般的 C 函式，最容易看清楚。', { cite: [TH, '#elif defined CONFIG_TRACING_CTF'] })
  .fig({ type: 'table', id: 'fmt', title: 'tracing.h 依設定挑一份標頭檔', cols: ['設定', '用哪個檔', '事件去哪'],
    rows: [
      { cells: ['<code>CONFIG_SEGGER_SYSTEMVIEW</code>', '<code>tracing_sysview.h</code>', 'SystemView 工具'] },
      { cells: ['<code>CONFIG_TRACING_CTF</code>', '<code>tracing_ctf.h</code>', '二進位事件串流'] },
      { cells: ['<code>CONFIG_TRACING_USER</code>', '<code>tracing_user.h</code>', '你寫的 C 函式'], cls: 'hot' },
    ] })
  .p('前置處理器有一個接字運算子 <code>##</code>：<code>a ## b</code> 會黏成 <code>ab</code>。下面這條就用它拼名字。')
  .code({ file: TM, fn: '#define _SYS_PORT_TRACING_OBJ_FUNC_ENTER(name, func)', end: 'sys_port_trace_ ## name ## _ ## func ## _enter',
    focus: { p: { has: 'sys_port_trace_ ## name ## _ ## func ## _enter', refs: ['n-2'] } } })
  .code({ file: TM, fn: '#define SYS_PORT_TRACING_OBJ_FUNC_ENTER(obj_type, func, obj, ...) \\', end: '} while (false)', near: 300,
    focus: {
      m: { has: 'SYS_PORT_TRACING_TYPE_MASK(obj_type,', refs: ['n-1'] },
      f: { has: '_SYS_PORT_TRACING_OBJ_FUNC_ENTER(obj_type, func)(obj, ##__VA_ARGS__));', refs: ['n-2'] },
    } })
  .p(`外層 ${r('n-1', '型別遮罩')}（下一節）包住內層 ${r('n-2', '拼好的名字')}。拼出來的是 <code>sys_port_trace_k_sem_give_enter(sem)</code>。`)
  .fig({ type: 'chain', id: 'name', items: [
    { id: 'n-0', fn: 'SYS_PORT_TRACING_OBJ_FUNC_ENTER(k_sem, give, sem)', depth: 0, note: '寫在 sem.c' },
    { id: 'n-1', fn: 'SYS_PORT_TRACING_TYPE_MASK(k_sem, …)', depth: 1, note: '要不要追這種物件' },
    { id: 'n-2', fn: 'sys_port_trace_k_sem_give_enter(sem)', depth: 2, note: '拼出來的名字', cls: 'hot' },
  ] })
  .p('其他參數怎麼傳：<code>__VA_ARGS__</code> 代表巨集裡 <code>...</code> 收到的其餘參數；前面的 <code>##</code> 讓它在沒有其餘參數時連逗號一起刪掉。所以 give 只傳 <code>sem</code>，take 則傳 <code>sem, timeout</code>。')
  .fig({ type: 'table', id: 'ex', title: '同一條規則拼出的其他名字', cols: ['sem.c 寫的', '拼出的函式名'],
    rows: [
      { cells: ['<code>…ENTER(k_sem, take, sem, timeout)</code>', '<code>sys_port_trace_k_sem_take_enter</code>'] },
      { cells: ['<code>…BLOCKING(k_sem, take, sem, timeout)</code>', '<code>sys_port_trace_k_sem_take_blocking</code>'] },
      { cells: ['<code>…EXIT(k_sem, take, sem, timeout, ret)</code>', '<code>sys_port_trace_k_sem_take_exit</code>'] },
    ] })
  .p('take 多一個 <code>blocking</code> 點：沒有名額、執行緒要睡著之前。用它可以分辨「馬上拿到」和「等過才拿到」。', { cite: [SEM, 'SYS_PORT_TRACING_OBJ_FUNC_BLOCKING(k_sem, take, sem, timeout);'] })
  .conclude('k_sem 和 give 被 ## 拼成 sys_port_trace_k_sem_give_enter，一條規則就能服務所有追蹤點。',
    { proof: '原始碼 <code>tracing_macros.h</code>；B18 的 <code>nm</code> 列出 <code>sys_trace_k_sem_give_enter</code>（下一節的目標名字）' })

  // 2
  .section('可以只追某幾種物件', {
    goal: '看懂為什麼能只追 semaphore、不追 mutex。',
    problem: '全部追蹤會產生大量紀錄。你可能只關心 semaphore。要讓其他種類的追蹤點，即使 tracing 開著也照樣消失。' })
  .code({ file: TM, fn: '#if defined(CONFIG_TRACING_SEMAPHORE)', end: '#if defined(CONFIG_TRACING_MUTEX)', to: '#endif', toNear: 95,
    focus: {
      y: { has: '#define sys_port_trace_type_mask_k_sem(trace_call) trace_call', refs: ['k-y'] },
    } })
  .p(`同一個名字有兩種定義。有開 <code>CONFIG_TRACING_SEMAPHORE</code> 時，${r('k-y', '原樣放回')}傳進來的呼叫；沒開時，${r('k-n', '右邊是空的')}（灰色那行，B18 沒有編譯它），呼叫就不見了。B18 有開（預設值），其他種類各自有一個開關。`)
  .fig({ type: 'table', id: 'mask', cols: ['CONFIG_TRACING_SEMAPHORE', 'type_mask_k_sem(呼叫) 換成'],
    rows: [
      { id: 'k-y', cells: ['y（B18）', '呼叫本身'], cls: 'hot' },
      { id: 'k-n', cells: ['n', '什麼都沒有'] },
    ] })
  .p('沒有被你的格式定義到的追蹤點也不會編譯失敗：<code>tracing_hooks.h</code> 為每一個名字準備了「<code>#ifndef</code> 沒定義過就定義成空白」的備胎。', { cite: [HOOKS, '#ifndef sys_port_trace_k_sem_give_enter'] })
  .code({ file: HOOKS, fn: '#ifndef sys_port_trace_k_sem_give_enter', end: '#endif', to: '#endif', toNear: 919 })
  .p('因此一個格式只要定義它在乎的追蹤點，其餘自動消失。')
  .conclude('每一種核心物件有自己的遮罩巨集；沒開的種類，追蹤呼叫換成空白。',
    { proof: '<code>build-debug-trace/zephyr/.config</code>：<code>CONFIG_TRACING_SEMAPHORE=y</code>' })

  // 3
  .section('接到你自己寫的函式', {
    goal: '讓 sys_port_trace_k_sem_give_enter(sem) 呼叫 main.c 裡的函式。',
    problem: '核心不知道你想做什麼。它需要一個固定的接口：你有寫就呼叫你的，沒寫也要能連結成功。' })
  .p('<code>tracing.h</code> 依設定挑一份標頭檔。B18 選 <code>CONFIG_TRACING_USER</code>，所以用 <code>tracing_user.h</code>。')
  .code({ file: UH, fn: '#define sys_port_trace_k_sem_give_enter(sem)', end: 'sys_trace_k_sem_give_enter(sem)',
    focus: { h: { has: 'sys_trace_k_sem_give_enter(sem)', refs: ['link-fwd'] } } })
  .p('它再轉給一個真正的函式。這個函式只做一件事：呼叫名字多了 <code>_user</code> 的版本。')
  .code({ file: UC, fn: 'void sys_trace_k_sem_give_enter(struct k_sem *sem)', focus: { u: { has: 'sys_trace_k_sem_give_enter_user(sem);', refs: ['link-fwd'] } } })
  .code({ file: UC, fn: 'void __weak sys_trace_k_sem_give_enter_user(struct k_sem *sem) {}', end: 'void __weak sys_trace_k_sem_give_enter_user(struct k_sem *sem) {}',
    focus: { w: { has: 'void __weak sys_trace_k_sem_give_enter_user(struct k_sem *sem) {}', refs: ['link-weak'] } } })
  .p('所以 give 的進入點經過兩個函式呼叫：<code>sys_trace_k_sem_give_enter</code>，再到你的 <code>_user</code> 版本。離開點也有自己的兩個，所以一次 give 一共多出 4 個呼叫。', { cite: [UC, 'sys_trace_k_sem_give_exit_user(sem);'] })
  .p('<code>__weak</code> 表示<b>弱符號</b>：這個空函式只是備用品。連結器（把各個檔案接成一支程式的工具）如果找到同名的一般函式，就用那一個，丟掉弱的。範例 app 就這樣寫：')
  .code({ file: APP, fn: 'void sys_trace_k_sem_give_enter_user(struct k_sem *sem)',
    focus: { c: { has: 'dbg_trace_give++;', refs: ['link-mine', 'link-cnt'] } } })
  .p('下圖看「呼叫 _user」這個箭頭，在你寫了同名函式之後改接到哪裡。')
  .fig(LINK)
  .p('箭頭在 build 時就換好了。執行時沒有查表，也沒有判斷「有沒有人註冊」，就是一般的函式呼叫。')
  .p('<code>take</code> 的追蹤函式多一個 <code>timeout</code> 參數，也就是「最多等多久」。範例同樣覆寫它，只數 <code>dbg_sem</code>。兩個計數器宣告成 <code>volatile</code>，告訴編譯器每次都要真的讀寫記憶體，GDB 才看得到即時的值。')
  .p('呼叫的位置在上鎖之後。<b>上鎖</b>在單核心上就是暫時擋住中斷（Ch7），所以你的函式執行時，一般中斷進不來。函式要短。')
  .p('範例只在物件是 <code>dbg_sem</code> 時才加 1。原因是追蹤點對<b>每一個</b> semaphore 都會呼叫，核心或驅動程式自己的 semaphore 也算。想追某一個物件，就像這樣比較指標。')
  .aside('在追蹤函式裡呼叫 <code>printk</code> 看起來很方便，但它很慢，而且這時中斷被擋住；如果追的是執行緒切換這類很頻繁的事件，系統行為會明顯改變。範例的做法是只改一個計數器，事後再印。', { kind: 'warn', title: '追蹤函式要短' })
  .conclude('追蹤點依序走到 tracing_user.c，再到你的函式；你沒寫時，弱的空函式補位。',
    { proof: 'GDB 停在 <code>sys_trace_k_sem_give_enter_user</code>：<code>basepri=0x20 sem is dbg_sem=1</code>（<code>0x20</code> 表示中斷被擋住）' })

  .section('確認每次 give 和 take 都經過', {
    goal: '用計數器對上範例的行為，證明沒有漏掉。',
    problem: '函式被呼叫到一次，不代表每次都會。範例 give 3 次、worker take 3 次，計數器要剛好是 3 和 3。' })
  .code({ file: APP, title: 'main()（節錄）', fn: 'int main(void)', to: 'thread_analyzer_print(0);',
    focus: { g: { has: 'k_sem_give(&dbg_sem);', refs: ['rounds-g1', 'rounds-g2', 'rounds-g3'] }, p: { has: 'printk("trace: give=%u take=%u\\n", dbg_trace_give, dbg_trace_take);', refs: ['rounds-p'] } } })
  .p('<code>main</code> 每 give 一次就睡 1 毫秒，讓優先級較低的 <code>worker</code> 有機會執行。迴圈結束後才印計數器，所以三輪都已完成。')
  .p('每呼叫一次 <code>k_sem_give</code>，give 計數就加 1；每呼叫一次 <code>k_sem_take</code>，take 計數就加 1。下圖是三輪的順序，看每一輪結束時兩個計數各是多少。')
  .fig(ROUNDS)
  .p('中途 take 會比 give 多 1：追蹤點在函式開頭，<code>worker</code> 的 take 還在等，就已經先數了。三輪都做完，兩邊才一樣是 3。', { cite: [SEM, 'SYS_PORT_TRACING_OBJ_FUNC_ENTER(k_sem, take, sem, timeout);'] })
  .conclude('3 輪之後兩個計數器都是 3，追蹤點沒有漏掉任何一次。',
    { proof: '序列埠：<code>trace: give=3 take=3</code>；GDB：<code>give=3 take=3</code>' })

  .verify('<p><code>west build -d build-debug-trace -t run</code> 的輸出多了一行，表示兩個自訂函式各被呼叫 3 次：</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">trace: give=3 take=3</pre><p>GDB 量到的值相同（<code>verify/ch15-hook-on.gdb</code>）。</p>')
  .next('追蹤說的是「發生了什麼」。下一回看另一類問題：某個執行緒的堆疊寫爆了，沒有硬體幫忙，核心怎麼發現？')
  .emit();
