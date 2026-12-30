// 第 8 回：message queue
const { chapter, r, tbl, APP, H, MQ } = require('./lib.js');

// 補圖：座標式的圖，資料格式見 tools/code-story/references/api.md
const T = (x, y, label, o) => ({ shape: 'text', size: 15, x, y, label, ...o }), L = { anchor: 'start' };
const S = [80, 195, 310], slot = (i, y, label, sub, o) => ({ shape: 'box', x: S[i], y, w: 104, h: 52, label, sub, ...o });
const RING = { type: 'anim', id: 'ring', title: '兩個指標繞著 3 格走，讀過的格子再拿來寫', width: 390, height: 236,
  alt: '放三筆後 write 繞回格 0，和 read 相同但緩衝區是滿的。取一筆後 read 到格 1，再放 0x44 蓋掉格 0，讀的順序是 22、33、44',
  legend: '右邊的虛線是緩衝區尾端（buffer_end）。灰色是可以寫的格子。放和取都是先移動指標，再抄資料。程式碼節錄自 2 個函式。',
  code: { cite: 'zephyr/kernel/msg_q.c', lines: ['slot = msgq->write_ptr;', 'if (next == msgq->buffer_end) {', '\tnext = msgq->buffer_start;', 'msgq->write_ptr = next;', 'msgq->used_msgs++;', '(void)memcpy(slot, data, msg_size);', 'result = -ENOMSG;', 'msgq->read_ptr = next;'] },
  items: {
    rd: { shape: 'box', x: S[0], y: 24, w: 76, h: 32, label: 'read' }, wr: { shape: 'box', x: S[0], y: 172, w: 76, h: 32, label: 'write', tone: 'accent' },
    s0: slot(0, 98, '空', '格 0', { tone: 'mute' }), s1: slot(1, 98, '空', '格 1', { tone: 'mute' }), s2: slot(2, 98, '空', '格 2', { tone: 'mute' }),
    end: { shape: 'vline', x: 374, y: 98, h: 80 },
    u: T(8, 218, 'used_msgs = 0，全空', { ...L, size: 16 }),
  }, edges: { r: { from: 'rd', to: 's0' }, r1: { from: 'rd', to: 's1' }, w0: { from: 'wr', to: 's0' }, w1: { from: 'wr', to: 's1' }, w2: { from: 'wr', to: 's2' } }, hidden: ['r1', 'w1', 'w2'],
  steps: [
    { say: '一開始是空的。read 是下一筆要讀的格子，write 是下一筆要寫的格子，都在格 0。', hot: ['rd', 'wr'] },
    { say: '放 0x11：抄進 write 指的格 0，write 往後走一格。', line: 5, hide: ['w0'], show: ['w1'], set: { s0: { label: '0x11', tone: 'ok' }, wr: { x: S[1] }, u: { label: 'used_msgs = 1' } }, hot: ['s0'] },
    { say: '放 0x22：抄進格 1，write 再往後走一格。', line: 3, hide: ['w1'], show: ['w2'], set: { s1: { label: '0x22', tone: 'ok' }, wr: { x: S[2] }, u: { label: 'used_msgs = 2' } }, hot: ['s1'] },
    { say: '放 0x33：抄進最後一格。再往後就到尾端了，所以 write 跳回格 0。', line: 2, hide: ['w2'], show: ['w0'], set: { s2: { label: '0x33', tone: 'ok' }, wr: { x: S[0] }, u: { label: 'used_msgs = 3，全滿' } }, hot: ['wr'] },
    { say: '兩個指標又在同一格，和第 1 步一樣，但筆數是 3：滿了。範例不等，再放 0x44 就被拒絕。', line: 6, hot: ['u'] },
    { say: '取一筆：read 往後走，把原本那格的 0x11 抄出來。格 0 的舊內容還在，但已經可以蓋掉。', line: 7, hide: ['r'], show: ['r1'], set: { s0: { tone: 'mute', sub: '格 0（讀過了）' }, rd: { x: S[1] }, u: { label: 'used_msgs = 2' } }, hot: ['rd'] },
    { say: '再放 0x44：write 正好在格 0，直接蓋掉舊的 0x11。資料一筆都不用搬。', line: 5, hide: ['w0'], show: ['w1'], set: { s0: { label: '0x44', tone: 'ok', sub: '格 0' }, wr: { x: S[1] }, u: { label: 'used_msgs = 3，全滿' } }, hot: ['s0'] },
    { say: '讀的順序從 read 開始繞一圈：0x22、0x33、0x44。最新的 0x44 在格 0，仍然最後才讀到。', set: { s1: { sub: '格 1，第 1 讀' }, s2: { sub: '格 2，第 2 讀' }, s0: { sub: '格 0，第 3 讀' } }, hot: ['rd'] },
  ] };
const FULL = { type: 'tree', id: 'full', title: '收的人空出一格，馬上替睡著的人補進去', width: 390, height: 352,
  alt: '緩衝區是 0x44、0x22、0x33。main 先取走格 1 的 0x22，再把睡著的 t_mid 手上的 0x55 抄進同一格，最後叫醒 t_mid',
  legend: '三個動作都是 main 做的，而且在同一次上鎖裡。程式其實是先移動 write 再抄資料；上鎖期間別人看不到中間狀態。', items: {
    main: { shape: 'box', x: 195, y: 34, w: 220, h: 52, label: 'main（收的人）', sub: '拿到 0x22', tone: 'accent' },
    s0: slot(0, 154, '0x44', '格 0'), s1: slot(1, 154, '0x55', '格 1，原本 0x22', { w: 114, tone: 'ok' }), s2: slot(2, 154, '0x33', '格 2'),
    t1: T(208, 94, '① 取走 0x22', L), t2: T(208, 224, '② main 代抄 0x55', L),
    p: T(8, 94, 'read：格 1 → 2', L), p2: T(8, 224, 'write：格 1 → 2', L),
    mid: { shape: 'box', x: 195, y: 292, w: 220, h: 52, label: 't_mid（送的人）', sub: '睡著，手上是 0x55', tone: 'warn' },
    t3: T(195, 338, '③ 叫醒 t_mid，他的 put 回傳 0'),
  }, edges: { out: { from: 's1', to: 'main' }, 'in': { from: 'mid', to: 's1' } }, hot: ['s1'] };
const DIR = { type: 'tree', id: 'dir', title: '有人在等，訊息不經過緩衝區', width: 390, height: 290,
  alt: 'main 把 v 裡的 0x66 直接抄進 t_mid 堆疊上的 v。緩衝區三格都沒有用到，used_msgs 是 0',
  legend: '灰色虛線框表示這次沒有用到。格子裡其實留著讀過的舊內容，只是不算資料。', items: {
    mc: { shape: 'box', x: 72, y: 96, w: 128, h: 136 }, mT: T(72, 46, 'main（送）', { size: 16 }), v: { shape: 'box', x: 72, y: 118, w: 104, h: 48, label: '0x66', sub: '自己的 v', tone: 'accent' },
    rc: { shape: 'box', x: 304, y: 96, w: 156, h: 136 }, rT: T(304, 46, 't_mid（等著收）', { size: 16 }),
    d: { shape: 'box', x: 304, y: 118, w: 132, h: 48, label: '0x66', sub: '堆疊上的 v', tone: 'ok' }, sw: T(304, 80, 'swap_data 指向 v'),
    c1: T(181, 96, '① 抄'), c2: T(304, 180, '② 叫醒'),
    s0: slot(0, 238, '空', '格 0', { tone: 'mute' }), s1: slot(1, 238, '空', '格 1', { tone: 'mute' }), s2: slot(2, 238, '空', '格 2', { tone: 'mute' }),
    u: T(8, 200, 'used_msgs 一直是 0', L),
  }, edges: { cp: { from: 'v', to: 'd' } }, hot: ['d'] };

chapter(8)
  .recall('上回的 fifo 只傳指標，資料要一直活著。')
  .section('用一塊固定大小的陣列繞圈放', {
    goal: '知道 k_msgq 記了哪些指標。',
    problem: '要傳固定大小的小訊息，並且抄一份，讓送的人立刻能改自己的變數。緩衝區大小固定。取走前面的格子之後，怎麼讓那些空間再被使用，又不用搬資料？' })
  .code({ file: H, fn: 'struct k_msgq {', to: 'uint32_t used_msgs;', focus: { s: { has: 'size_t msg_size;', refs: ['q-s'] }, r: { has: 'char *read_ptr;', refs: ['q-r'] }, w: { has: 'char *write_ptr;', refs: ['q-w'] }, u: { has: 'uint32_t used_msgs;', refs: ['q-u'] } } })
  .p(`<b>環形緩衝區</b>（ring buffer）就是把陣列的頭尾想成接在一起。${r('q-w', '<code>write_ptr</code>')} 指向下一筆要寫的格子，${r('q-r', '<code>read_ptr</code>')} 指向下一筆要讀的格子，走到尾端就跳回開頭。光看兩個指標相等，分不出是全空還是全滿，所以另外用 ${r('q-u', '<code>used_msgs</code>')} 記筆數。`)
  .code({ file: APP, fn: 'void ipc_msgq_demo(void)', from: 'for (v = 0x11; v <= 0x33; v += 0x11) {', to: 'k_msgq_put(&ipc_msgq, &v, K_NO_WAIT); /* 繞回第 0 格 */', title: '範例：3 格、每格 4 B' })
  .fig({ type: 'struct', id: 'mq', name: 'ipc_msgq（B11）', fields: [
    { id: 'q-s', name: 'msg_size', val: '4', note: '每筆 4 B' }, { id: 'q-m', name: 'max_msgs', val: '3' },
    { id: 'q-r', name: 'read_ptr', val: '第 0 格' }, { id: 'q-w', name: 'write_ptr', val: '第 0 格' }, { id: 'q-u', name: 'used_msgs', val: '0', cls: 'hot' },
  ] })
  .p('緩衝區由 <code>K_MSGQ_DEFINE(ipc_msgq, sizeof(uint32_t), 3, 4)</code> 在編譯時配好：每筆 4 B、最多 3 筆、以 4 B 對齊。執行期不配置任何記憶體，所以用量在建置時就知道。', { cite: ['apps/ipc/src/main.c', 'K_MSGQ_DEFINE(ipc_msgq, sizeof(uint32_t), 3, 4);', 270] })
  .aside('像旋轉壽司的圓形軌道，固定幾個盤位，放的人和拿的人各沿著同一個方向往前走。', { kind: 'analogy', limit: '壽司軌道會自己轉、盤子沒拿會繼續繞；這裡什麼都不動，只有讀寫指標前進，滿了就不能再放。' })
  .p('每筆大小固定是關鍵限制：格子的位置只要用指標加減就能算出來，不需要記每筆多長，也不會產生碎片。想傳長度不定的資料，要改用第 9 回的 pipe，或把指標當訊息傳。')
  .conclude('k_msgq 是一塊 3×4 B 的緩衝區，加上讀、寫指標和筆數。', { proof: 'GDB：<code>msg_size=4 max=3 buf=12</code>；起始 <code>R=0 W=0 used=0</code>（<code>verify/ch08-msgq.gdb</code>）' })

  .section('放進去：抄一份，寫指標前進', {
    goal: '看懂 put 在緩衝區沒滿時做什麼。',
    problem: '緩衝區有空格。要寫到哪一格？寫完指標要怎麼走？走到陣列尾端呢？' })
  .code({ file: MQ, fn: 'static inline int put_msg_in_queue(struct k_msgq *msgq, const void *data,', from: 'slot = msgq->write_ptr;', to: '(void)memcpy(slot, data, msg_size);',
    skip: [['} else {', 'msgq->read_ptr = slot;', 218]],
    focus: { s: { has: 'slot = msgq->write_ptr;', refs: ['ring-wr'] }, wrap: { has: 'if (next == msgq->buffer_end) {', refs: ['ring-end'] }, adv: { has: 'msgq->write_ptr = next;', refs: ['ring-wr'] }, cp: { has: '(void)memcpy(slot, data, msg_size);', refs: ['ring-s0'] } } })
  .p(`記下${r('ring-s0', '要寫的格子')}，${r('ring-wr', '把寫指標往後一格')}，${r('ring-end', '到尾端就跳回開頭')}，增加筆數，最後用 <code>memcpy</code> 把資料抄進去。中斷此時關著，沒有人能看到只寫一半的狀態。`)
  .p('把範例走一遍。比較第 1 步和第 5 步：兩個指標的位置一樣，一次是全空，一次是全滿。')
  .fig(RING)
  .p('0x11 讀走之後，它的格子就變成 0x44 的位置。資料固定不動，動的只有兩個指標。')
  .p('滿了又不願意等的 put 直接回傳 <code>-ENOMSG</code>，不會覆蓋舊資料。', { cite: [MQ, 'result = -ENOMSG;', 239] })
  .p('和 fifo 最大的不同是<b>抄內容</b>。put 返回後，送方的變數可以立刻改掉或離開作用域，佇列裡是獨立的副本。代價是每筆要抄一到兩次，訊息越大越貴；大資料通常改傳指標。')
  .p('另有 <code>k_msgq_put_front</code>，插到最前面：它把<b>讀指標往回退一格</b>再寫，原始碼中被略過的 else 分支就是在做這件事。')
  .p('取出的一方做鏡像的事：記下 <code>read_ptr</code> 那一格，指標前進、筆數減 1，再把那一格抄出來。取走只移動指標，舊內容留在原地，直到下一次寫入蓋掉。')
  .conclude('put 把訊息抄進 write_ptr 那一格再前進，到尾端繞回開頭。', { proof: '輸出 <code>msgq: full_put=-35 first=0x11 used=3</code>；GDB：<code>wrap: R=1 W=1 used=3 slots=44,22,33</code>' })

  .section('滿了就睡，收的人代他放進去', {
    goal: '看到取走一筆時，等待的送方資料被補進空格。',
    problem: '緩衝區滿了，送的人願意等。等有空位時叫醒他、讓他自己再寫一次？這中間別人可能又把空位占走。' })
  .code({ file: MQ, fn: 'int z_impl_k_msgq_get(struct k_msgq *msgq, void *data, k_timeout_t timeout)', from: 'pending_thread = z_unpend_first_thread_locked(&msgq->wait_q);', to: 'z_sched_ready_locked(pending_thread);',
    skip: [['SYS_PORT_TRACING_OBJ_FUNC_BLOCKING(k_msgq, get, msgq, timeout);', 'SYS_PORT_TRACING_OBJ_FUNC_BLOCKING(k_msgq, get, msgq, timeout);']],
    focus: { t: { has: 'pending_thread = z_unpend_first_thread_locked(&msgq->wait_q);', refs: ['full-mid'] }, cp: { has: '(void)memcpy(slot, pending_thread->base.swap_data, msg_size);', refs: ['full-in'] }, rd: { has: 'z_sched_ready_locked(pending_thread);', refs: ['full-t3'] } } })
  .p(`送方睡之前把<b>訊息的位址</b>放在自己的 <code>swap_data</code>。收方取走一筆後，${r('full-mid', '取出等待的送方')}，${r('full-in', '親自把他的訊息抄進緩衝區')}，再${r('full-t3', '叫醒他')}。送方醒來時事情已經做完，回傳 0。`, { cite: [MQ, '_current->base.swap_data = (void *) data;', 248] })
  .p('接著上一節的狀態：緩衝區是滿的，t_mid 想放 0x55，正在睡。main 這時取走一筆，看格 1 的內容怎麼換：')
  .fig(FULL)
  .p('0x22 一離開，0x55 就補進同一格。別人沒有機會在中間搶走這個空位。')
  .p('送方和收方共用同一條 <code>wait_q</code>。這不會混淆：佇列滿的時候只可能有送方在等，空的時候只可能有收方在等。所以核心取出排頭時，不需要另外記他是哪一種。')
  .p('代放還保住了順序：新訊息接在既有訊息的後面，而不是插隊到最前面。')
  .p('送方也可以帶逾時。時間到了還沒有人取走，<code>k_msgq_put</code> 回傳 <code>-EAGAIN</code>，訊息沒有進佇列，呼叫端要自己決定丟掉還是重試。在中斷處理函式裡只能用 <code>K_NO_WAIT</code>，滿了就是拿到 <code>-ENOMSG</code>。')
  .conclude('收方在同一段鎖裡把等待送方的訊息補進空格，送方醒來時已經送達。', { proof: 'GDB：<code>sender-waiting: R=1 W=1</code> → <code>after-refill: R=2 W=2 used=3 slots=44,55,33</code>' })

  .section('空的時候有人在等，直接抄到他手上', {
    goal: '看到訊息完全不經過緩衝區。',
    problem: '收方在空的佇列上睡著。送方來了，訊息要先放進緩衝區，再讓收方抄出來嗎？' })
  .code({ file: MQ, fn: 'static inline int put_msg_in_queue(struct k_msgq *msgq, const void *data,', from: 'pending_thread = z_unpend_first_thread_locked(&msgq->wait_q);', to: 'z_sched_ready_locked(pending_thread);',
    focus: { cp: { has: '(void)memcpy(pending_thread->base.swap_data, data,', refs: ['dir-cp', 'dir-d'] }, rd: { has: 'z_sched_ready_locked(pending_thread);', refs: ['dir-c2'] } } })
  .p(`收方睡之前把<b>接收位置</b>放在 <code>swap_data</code>。送方找到他，就${r('dir-cp', '直接抄過去')}再${r('dir-c2', '叫醒')}。指標和 <code>used_msgs</code> 都沒動。兩邊的 <code>swap_data</code> 用途相反：送方存來源，收方存目的地。`)
  .p('下圖是 t_mid 在等時，main 放入 0x66。看箭頭有沒有經過下面的 3 格：')
  .fig(DIR)
  .p('沒有經過。資料從 main 的變數，一次就抄到 t_mid 的變數。')
  .p('直接抄的動作放在排程器的鎖裡。原始碼註解說明：要避免收方的逾時處理同時把他叫醒，讓他在資料抄完之前就跑起來。', { cite: [MQ, 'directly to the longest-waiting receiver, atomically', 174] })
  .p('想查看最舊的一筆但不取走，可以用 <code>k_msgq_peek</code>：它只做抄出，不移動 <code>read_ptr</code>，也不改筆數。')
  .p('回頭看這一回的四種情況：有空格且沒人等，抄進緩衝區；有收方在等，直接抄給他；滿了，送方睡著；取走一筆時有送方在等，代他放進去。四種都在同一把 <code>msgq-&gt;lock</code> 裡完成。')
  .conclude('有收方在等時只抄一次，緩衝區和指標都不變。', { proof: '輸出 <code>msgq_empty: used_after_put=0 receiver=0x66</code>；GDB：<code>dest on its stack=1 used=0</code>' })

  .verify('<p>三行輸出對應三種狀況：</p>', { fig: tbl('v', '序列埠輸出', ['輸出', '說明'], [
    ['v1', ['<code>msgq: full_put=-35 first=0x11 used=3</code>', '滿了拒收；繞回第 0 格']],
    ['v2', ['<code>msgq_full: got=0x22 sender=0 used=3 rest=0x33,0x44,0x55</code>', '代放']],
    ['v3', ['<code>msgq_empty: used_after_put=0 receiver=0x66</code>', '直接抄']],
  ]) })
  .next('msgq 一次一筆、大小固定。如果資料是長度不定的<b>位元組流</b>呢？')
  .emit();
