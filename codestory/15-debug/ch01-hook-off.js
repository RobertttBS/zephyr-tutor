const { project, r, T, L, R, B, APP, SEM, TM, TH, THR } = require('./common.js');
const P = project('build-debug');

const GONE = { type: 'anim', id: 'gone', title: '原始碼到晶片：追蹤點在第一步就被換掉',
  alt: 'k_sem_give 前後各有一個追蹤點。前置處理把兩個都換成空迴圈，編譯時空迴圈不產生指令，最後的機器碼只剩原本的工作，共 100 byte',
  width: 390, height: 292,
  legend: '這是 B6（沒開 CONFIG_TRACING）。ENTER、EXIT 是縮寫，全名是 SYS_PORT_TRACING_OBJ_FUNC_ENTER 和 …_EXIT。格子高度不代表大小。',
  items: {
    s1: B(66, 28, 104, 36, '前置處理'), s2: B(195, 28, 104, 36, '編譯'), s3: B(324, 28, 104, 36, '連結'),
    now: T(14, 78, 'sem.c 原本的樣子', { ...L, size: 16 }),
    fr: B(195, 188, 362, 192),
    in: B(195, 126, 326, 44, 'ENTER(k_sem, give, sem);', { tone: 'accent' }),
    mid: B(195, 188, 326, 52, '原本的工作', { sub: '叫醒人，或 count + 1' }),
    out: B(195, 250, 326, 44, 'EXIT(k_sem, give, sem);', { tone: 'accent' }),
  },
  edges: { a: { from: 's1', to: 's2' }, b: { from: 's2', to: 's3' } }, hidden: [],
  steps: [
    { say: '這是 k_sem_give 的原始碼。原本的工作前後各有一個追蹤點。每個版本的原始碼都長這樣。', hot: ['in', 'out'] },
    { say: '第一步是前置處理。CONFIG_TRACING 沒開，所以進入點整行換成空迴圈，括號裡的 sem 也不見了。', set: { s1: { tone: 'black' }, now: { label: '前置處理之後' }, in: { label: 'do { } while (false);', tone: 'plain' } }, hot: ['in'] },
    { say: '離開點也一樣換掉。現在這個函式裡，已經找不到任何和追蹤有關的字。', set: { out: { label: 'do { } while (false);', tone: 'plain' } }, hot: ['out'] },
    { say: '第二步才輪到編譯器。它看到的是執行 0 件事的迴圈，所以不產生任何指令。', set: { s1: { tone: 'plain' }, s2: { tone: 'black' }, now: { label: '編譯之後的機器碼' }, in: { label: '沒有指令', tone: 'mute' }, out: { label: '沒有指令', tone: 'mute' } }, hot: ['in', 'out'] },
    { say: '連結成 zephyr.elf。k_sem_give 只有原本的工作，共 100 byte。執行時沒有開關要檢查。', set: { s2: { tone: 'plain' }, s3: { tone: 'black' }, now: { label: '晶片上的 k_sem_give：100 byte' }, mid: { tone: 'ok' } }, hide: ['in', 'out'], hot: ['now', 'mid'] },
  ] };
const c = (x, y, l, o) => B(x, y, 180, 44, l, o);
const ASM = { type: 'tree', id: 'asm', title: '打開 tracing，才在頭尾各多一個呼叫',
  alt: '兩欄並排的 k_sem_give 機器碼。B6 是上鎖、做事、解鎖、返回，共 100 byte。B18 在上鎖之後多一個呼叫，解鎖之後改成跳到另一個追蹤函式，共 112 byte',
  width: 390, height: 372,
  legend: '由上到下是執行順序，格子高度不代表大小。虛線是這個版本沒有的東西。',
  items: {
    h1: T(98, 18, 'B6：沒開 tracing', { size: 16 }), h2: T(292, 18, 'B18：打開 tracing', { size: 16 }),
    a1: c(98, 60, '上鎖'), b1: c(292, 60, '上鎖'),
    a2: c(98, 116, '沒有指令', { tone: 'mute' }), b2: c(292, 116, 'bl …give_enter', { sub: '呼叫追蹤函式', tone: 'accent' }),
    a3: c(98, 172, '讀 wait queue', { sub: '有人在等嗎？再做事' }), b3: c(292, 172, '讀 wait queue', { sub: '有人在等嗎？再做事' }),
    a4: c(98, 228, '解鎖'), b4: c(292, 228, '解鎖'),
    a5: c(98, 284, 'pop', { sub: '直接返回' }), b5: c(292, 284, '跳到 …give_exit', { sub: '追蹤完才返回', tone: 'accent' }),
    z1: T(98, 340, '100 byte', { size: 20, tone: 'ok' }), z2: T(292, 340, '112 byte', { size: 20, tone: 'accent' }),
  }, edges: {}, hot: ['b2', 'b5'] };

P.chapter({ series: __dirname + '/series.json', n: 1 })

  // 1
  .section('先找到一個追蹤點', {
    goal: '認出核心原始碼裡的追蹤點長什麼樣子。',
    problem: '想知道「誰在什麼時候呼叫了 <code>k_sem_give</code>」，就得在核心函式裡插一段程式。但大部分產品不需要這種紀錄，多出來的程式會佔 flash、拖慢速度。核心要怎麼插，才能讓不需要的人一點都不用付？' })
  .p('範例程式做的事很簡單：<code>main</code> 呼叫 3 次 <code>k_sem_give</code>，一個叫 <code>worker</code> 的執行緒每次拿走一個。<b>執行緒</b>（thread）是一段可以被暫停、之後再繼續的程式；semaphore 是一個「名額計數器」，give 是放回一個名額（Ch8）。')
  .code({ file: SEM, fn: 'void z_impl_k_sem_give(struct k_sem *sem)',
    focus: {
      a: { has: 'SYS_PORT_TRACING_OBJ_FUNC_ENTER(k_sem, give, sem);', refs: ['f-in'] },
      b: { has: 'SYS_PORT_TRACING_OBJ_FUNC_EXIT(k_sem, give, sem);', refs: ['f-out'] },
    } })
  .p(`函式開頭有 ${r('f-in', '進入點')}，結尾有 ${r('f-out', '離開點')}。這兩行全大寫的名字是<b>巨集</b>（macro）：編譯器真正編譯之前，前置處理器會先把它換成另一段文字。換成什麼，看設定而定。`)
  .fig({ type: 'flow', id: 'pts', title: 'k_sem_give 裡的兩個追蹤點',
    nodes: [
      { id: 'f-in', label: '進入點', sub: 'ENTER(k_sem, give, sem)', kind: 'code', col: 0, row: 0 },
      { id: 'f-mid', label: '原本的工作', sub: '叫醒人或 count+1', kind: 'code', col: 0, row: 1 },
      { id: 'f-out', label: '離開點', sub: 'EXIT(k_sem, give, sem)', kind: 'code', col: 0, row: 2 },
    ],
    edges: [{ from: 'f-in', to: 'f-mid', kind: 'call' }, { from: 'f-mid', to: 'f-out', kind: 'call' }] })
  .p('名字怎麼讀：<code>SYS_PORT_TRACING_</code> 是固定開頭；<code>OBJ_FUNC</code> 表示「某個核心物件的某個函式」；<code>ENTER</code> 是進入點。括號裡依序是物件種類、動作、物件本身。')
  .p('先猜一下最直覺的做法：放一個全域開關，每次寫成 <code>if (tracing_on) { 記錄(); }</code>。這樣即使開關是關的，晶片每次都得讀一次變數、做一次判斷，記錄函式也還是佔著 flash（存放程式的記憶體）。下一節的做法讓這三項成本都是零。')
  .fig({ type: 'table', id: 'ways', title: '兩種做法的比較',
    cols: ['做法', '關掉時，晶片執行什麼', '能不能開著電源時切換'],
    rows: [
      { cells: ['執行時的 <code>if</code>', '讀開關、判斷、跳過', '能'] },
      { cells: ['編譯前換掉巨集', '什麼都沒有', '不能，要重新 build'], cls: 'hot' },
    ] })
  .conclude('追蹤點是寫在核心函式裡的全大寫巨集，名字裡帶著物件種類（k_sem）和動作（give）。',
    { proof: '原始碼 <code>sem.c</code> 的 <code>z_impl_k_sem_give</code> 有 ENTER 和 EXIT 兩個巨集；同一個檔案的 take 也有這兩個，init 和 reset 用的是不分進出的 <code>SYS_PORT_TRACING_OBJ_FUNC</code>。', cite: [[SEM, 'SYS_PORT_TRACING_OBJ_FUNC_ENTER(k_sem, take, sem, timeout);'], [SEM, 'SYS_PORT_TRACING_OBJ_FUNC(k_sem, reset, sem);']] })

  // 2
  .section('讓它換成一段什麼都不做的文字', {
    goal: '看懂 CONFIG_TRACING 沒開時，巨集被換成什麼。',
    problem: '追蹤點寫死在原始碼裡，每個版本都看得到。要讓它「不存在」，只能靠前置處理器在編譯前換掉。換成什麼文字，才不會讓周圍的 C 語法壞掉，也不會多出任何指令？' })
  .p('一個 <code>.c</code> 檔要經過三步才變成晶片上的程式。巨集在<b>第一步</b>就處理完，後面的步驟根本看不到它原本的名字。')
  .p('這三步是：<b>前置處理</b>換掉巨集，也刪掉 <code>#if</code> 不成立的段落；<b>編譯</b>把 C 換成機器指令；<b>連結</b>把所有檔案接成一個 <code>zephyr.elf</code>。')
  .p('Zephyr 用 <code>.config</code> 裡的設定開關功能。<code>B6</code> 沒有開 <code>CONFIG_TRACING</code>，前置處理器因此只看得到下面這一段。')
  .code({ file: TM, title: 'tracing_macros.h：tracing 關閉時的定義（節錄）', fn: '#if !defined(CONFIG_TRACING) && !defined(__DOXYGEN__)', end: '#else',
    focus: {
      e: { has: '#define SYS_PORT_TRACING_OBJ_FUNC_ENTER(obj_type, func, obj, ...) do { } while (false)', refs: ['gone-in'] },
      x: { has: '#define SYS_PORT_TRACING_OBJ_FUNC_EXIT(obj_type, func, obj, ...) do { } while (false)', refs: ['gone-out'] },
    } })
  .p('<code>do { } while (false)</code> 是一個執行 0 件事的迴圈。它的用途是讓 <code>XXX(a, b);</code> 換完之後仍然是一個完整的 C 敘述，放在 <code>if</code> 底下也不會出錯。編譯器看到它，不會產生任何指令。')
  .p('注意參數 <code>obj</code> 和 <code>...</code> 在右邊完全沒有出現。所以傳進去的式子<b>不會被計算</b>，不是「算了但沒用到」。')
  .p('下圖跟著 <code>k_sem_give</code> 走完這三步。看上下兩個追蹤點在哪一步不見。')
  .fig(GONE)
  .p('追蹤點在前置處理就沒了。編譯器根本看不到它，自然不會為它產生指令。')
  .aside('<code>k_thread</code> 的切換追蹤是另一條路：<code>z_thread_mark_switched_in</code> 這類函式裡，用 <code>#ifdef CONFIG_TRACING</code> 直接把呼叫包起來。效果相同。', { kind: 'deep', title: '進階（可跳過）：另一種寫法' })
  .conclude('CONFIG_TRACING 沒開時，追蹤巨集整個換成 do { } while (false)，連參數都不計算。',
    { proof: '<code>build-debug/zephyr/.config</code> 寫著 <code># CONFIG_TRACING is not set</code>' })

  // 3
  .section('到機器碼裡確認', {
    goal: '用實際產出的機器碼證明追蹤點不佔任何指令。',
    problem: '巨集的定義只說明「應該」沒有成本。要確認的是最後燒進晶片的內容：函式裡有沒有多出呼叫、大小有沒有變。' })
  .p('<b>反組譯</b>是把編譯好的機器碼翻回組合語言。下圖把兩個版本的 <code>z_impl_k_sem_give</code> 並排：<code>B6</code> 沒開 tracing，<code>B18</code> 開了（下一回說明）。<code>bl</code> 是「呼叫函式」的指令。看右邊比左邊多了哪兩格。')
  .fig(ASM)
  .p('上鎖之後，<code>B6</code> 直接讀 wait queue（<code>ldr r4, [r0]</code>）。<code>B18</code> 先執行 <code>bl sys_trace_k_sem_give_enter</code>，才讀 wait queue。解鎖之後，<code>B6</code> 用 <code>pop</code> 返回，<code>B18</code> 則跳到 <code>sys_trace_k_sem_give_exit</code>。')
  .p('這 12 byte 不只是兩個呼叫指令。打開後，函式要在呼叫前後保住 <code>sem</code> 這個參數，所以多用了暫存器（CPU 裡的高速儲存格）。')
  .p('想自己看，執行下面的指令。<code>objdump -d</code> 印反組譯；<code>nm</code> 列出程式裡每個函式和變數的名字（稱為<b>符號</b>）。')
  .p('<pre style="white-space:pre-wrap;overflow-wrap:anywhere">cd ~/zephyrproject\nBIN=~/zephyr-sdk-1.0.1/gnu/arm-zephyr-eabi/bin\n$BIN/arm-zephyr-eabi-objdump -d \\\n  build-debug/zephyr/zephyr.elf |\n  grep -A40 \'&lt;z_impl_k_sem_give&gt;:\'</pre>')
  .conclude('在 B6，k_sem_give 是 100 byte，裡面沒有任何追蹤呼叫；打開 tracing 才變成 112 byte。',
    { proof: 'GDB：<code>sizeof give=100</code>（B6）和 <code>sizeof give=112</code>（B18），見 <code>verify/ch15-hook-off.gdb</code>、<code>ch15-hook-on.gdb</code>' })

  .verify('<p>用 <code>verify/run.sh ch15-hook-off</code> 量 B6。<code>B6</code> 的 ELF 裡也找不到任何 <code>sys_trace_</code> 開頭的符號：</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">arm-zephyr-eabi-nm build-debug/zephyr/zephyr.elf | grep sys_trace_   # 沒有輸出</pre>', { fig: {
    type: 'table', id: 'vt', title: '結果',
    cols: ['檢查', 'B6', 'B18'],
    rows: [
      { id: 'v1', cells: ['k_sem_give 大小', '100', '112'] },
      { id: 'v2', cells: ['<code>sys_trace_</code> 符號', '沒有', '有'] },
    ] } })
  .next('追蹤點關掉時什麼都不剩。下一回把它打開，看看一個全大寫的巨集怎麼一路走到你自己寫的函式。')
  .emit();
