// 第 10 回：mailbox 與總整理
const { chapter, r, tbl, APP, H, MB } = require('./lib.js');

// 補圖：座標式的圖，資料格式見 tools/code-story/references/api.md
const T = (x, y, label, o) => ({ shape: 'text', size: 15, x, y, label, ...o }), L = { anchor: 'start' };
const F = (x, y, label, sub, o) => ({ shape: 'box', x, y, w: 140, h: 44, label, sub, ...o });
const MATCH = { type: 'anim', id: 'match', title: '配對時只改兩張描述子，資料留在原地', width: 390, height: 350,
  alt: '兩張描述子並排。配對後 info 互換，收方的 size 從 8 變 6，收方的 tx_data 指向送方的 hello。最後 t_mid 被叫醒，main 睡著',
  legend: '每張描述子只畫三個欄位。各欄位的先後依原始碼，沒有量。程式碼節錄自 3 個函式。',
  code: { cite: 'zephyr/kernel/mailbox.c', lines: ['rx_msg->info = tx_msg->info;', 'tx_msg->info = temp_info;', 'if (rx_msg->size > tx_msg->size) {', '\trx_msg->size = tx_msg->size;', 'rx_msg->tx_data = tx_msg->tx_data;', 'z_sched_ready_locked(thread);', 'int ret = z_pend_curr(…, NULL, K_FOREVER);'],
    src: [null, null, null, null, null, null, 'int ret = z_pend_curr(&mbox->lock, key, NULL, K_FOREVER);'] },
  items: {
    A: { shape: 'box', x: 90, y: 152, w: 164, h: 184 }, B: { shape: 'box', x: 300, y: 152, w: 164, h: 184 },
    a: T(90, 14, 'main（送）', { size: 16 }), as: T(90, 38, '執行中', { tone: 'accent' }), b: T(300, 14, 't_mid（收）', { size: 16 }), bs: T(300, 38, '睡著，等人送', { tone: 'warn' }),
    ai: F(90, 90, '7', 'info'), az: F(90, 150, '6 B', 'size'), ad: F(90, 210, '&text', 'tx_data'),
    bi: F(300, 90, '99', 'info'), bz: F(300, 150, '8 B', 'size：最多收多少'), bd: F(300, 210, '（還沒有）', 'tx_data', { tone: 'mute' }),
    t: { shape: 'box', x: 90, y: 306, w: 164, h: 52, label: 'text：hello', sub: '資料本體，6 B' },
    o: { shape: 'box', x: 300, y: 306, w: 164, h: 52, label: 'mbox_out', sub: '收方的緩衝區，空的', tone: 'mute' },
  }, edges: { at: { from: 'ad', to: 't' }, bt: { from: 'bd', to: 't' } }, hidden: ['bt'],
  steps: [
    { say: '左邊是送的描述子，右邊是收的描述子。t_mid 先來等，main 現在來送。兩邊都不挑對象，配得上。', hot: ['A', 'B'] },
    { say: '先互換 info。t_mid 收到 7，main 收到 99。', line: 0, set: { ai: { label: '99', tone: 'ok' }, bi: { label: '7', tone: 'ok' } }, hot: ['ai', 'bi'] },
    { say: '再看大小。t_mid 最多收 8 B，main 只有 6 B，所以收的描述子改成較小的 6。', line: 3, set: { bz: { label: '6 B', sub: 'size', tone: 'ok' } }, hot: ['bz'] },
    { say: '把資料的位址抄給 t_mid。兩張描述子指著同一份 hello，沒有搬任何資料。', line: 4, show: ['bt'], set: { bd: { label: '&text', tone: 'ok' } }, hot: ['bd'] },
    { say: '叫醒 t_mid。他離開等待隊伍，描述子已經填好了。', line: 5, set: { bs: { label: '醒了，等 CPU', tone: 'ok' } }, hot: ['bs'] },
    { say: 'main 自己睡下去，不排在任何隊伍。hello 還沒被抄走，main 還不能返回去改它。', line: 6, set: { as: { label: '睡著，等資料被收走', tone: 'warn' }, bs: { label: '執行中', tone: 'accent' }, o: { sub: '還是空的' } }, hot: ['as', 'o'] },
  ] };
const TL = { type: 'timeline', id: 'tl', title: '資料被抄走之前，送的人一直睡著', width: 390, height: 242,
  alt: 'main 呼叫 put 後就睡著。t_mid 拿到描述，睡 30 毫秒，再把資料抄走並叫醒 main。main 這時才返回',
  legend: '長度不按比例。30 ms 是範例寫的，main 實測等了約 40 ms（tick 是 10 ms）。', items: {
    p: { shape: 'vline', x: 104, y: 122, h: 156 }, pt: T(104, 26, 'put：配對'), g: { shape: 'vline', x: 310, y: 122, h: 156, tone: 'ok' }, gt: T(310, 26, '抄完，叫醒 main', { tone: 'ok' }),
    n1: T(8, 62, 'main（送）', L), a0: { shape: 'bar', x: 24, y: 90, w: 80, h: 32, tone: 'accent', label: '執行' }, a: { shape: 'bar', x: 104, y: 90, w: 206, h: 32, tone: 'warn', label: '睡著，text 不能動' }, a2: { shape: 'bar', x: 310, y: 90, w: 72, h: 32, tone: 'accent', label: '回傳 0' },
    n2: T(8, 134, 't_mid（收）', L), b0: { shape: 'bar', x: 24, y: 162, w: 80, h: 32, tone: 'warn', label: '睡著' }, b1: { shape: 'bar', x: 104, y: 162, w: 54, h: 32, tone: 'accent', label: '看描述' }, b2: { shape: 'bar', x: 158, y: 162, w: 76, h: 32, tone: 'warn', label: '睡 30 ms' }, b3: { shape: 'bar', x: 234, y: 162, w: 76, h: 32, tone: 'accent', label: 'data_get' },
    d: T(8, 222, 'hello', L), d1: T(207, 222, '只有 main 那一份'), d2: T(350, 222, '兩邊都有'),
  }, edges: {}, hot: ['a'] };

chapter(10)
  .recall('pipe 在讀方等待時直接抄到他的緩衝區，沒人等時才用緩衝區。')
  .section('用一張描述單說明要送什麼', {
    goal: '知道 mailbox 傳的是「描述」，資料先不動。',
    problem: '要送的資料可能很大。收的人想先知道大小和類型，再決定收到哪裡。而且可能只想收特定人寄的。需要先交換哪些資訊？' })
  .code({ file: H, fn: 'struct k_mbox_msg {', to: 'k_tid_t tx_target_thread;', focus: { sz: { has: 'size_t size;', refs: ['d-s'] }, inf: { has: 'uint32_t info;', refs: ['d-i'] }, dat: { has: 'void *tx_data;', refs: ['d-d'] }, src: { has: 'k_tid_t rx_source_thread;', refs: ['d-t'] } } })
  .code({ file: APP, fn: 'void ipc_mbox_demo(void)', from: 'struct k_mbox_msg tx = {.info = 7,', to: 'int ret = k_mbox_put(&ipc_mbox, &tx, K_FOREVER);', title: '送的一方' })
  .p(`<b>mailbox</b> 的訊息是一個<b>描述子</b>：${r('d-s', '多大')}、${r('d-i', '一個自訂整數')}、${r('d-d', '資料在哪')}、${r('d-t', '給誰或要誰的')}。<code>K_ANY</code> 表示不挑。mailbox 本身只有兩條等待隊伍：等著送的、等著收的。`, { cite: [H, 'struct k_mbox {', 5955] })
  .fig({ type: 'struct', id: 'msg', name: 'main 的 tx 描述子', fields: [
    { id: 'd-s', name: 'size', val: '6', note: '"hello" 加結尾 0' }, { id: 'd-i', name: 'info', val: '7' },
    { id: 'd-d', name: 'tx_data', val: '&text', note: '資料仍在送方', cls: 'hot' }, { id: 'd-t', name: 'tx_target_thread', val: 'K_ANY' },
  ] })
  .p('和前面幾種相比，mailbox 能指定<b>對象</b>。semaphore 或 msgq 只要有人等就給排頭，mbox 會走訪隊伍，找第一個雙方條件都吻合的人。指定對象時，排頭不符合就跳過。', { cite: [MB, 'status = z_sched_waitq_walk(&mbox->rx_msg_queue,', 280] })
  .conclude('mailbox 沒有資料緩衝區，只有送、收兩條隊伍和雙方的描述子。', { proof: 'GDB：<code>sizeof(k_mbox)=16 sizeof(k_mbox_msg)=28</code>（<code>verify/ch08-mbox.gdb</code>）' })

  .section('送的人找到合適的收件者後仍要等', {
    goal: '看懂配對成功之後，送的人為什麼不能返回。',
    problem: '收方正在等。配對成功後，資料還在送方手上，收方也還沒抄。送方可以直接返回嗎？' })
  .code({ file: MB, fn: 'static int mbox_message_match(struct k_mbox_msg *tx_msg,', focus: { c: { has: 'if (((tx_msg->tx_target_thread == (k_tid_t)K_ANY) ||', refs: ['match-A', 'match-B'] }, sw: { has: 'rx_msg->info = tx_msg->info;', refs: ['match-ai', 'match-bi'] }, sz: { has: 'if (rx_msg->size > tx_msg->size) {', refs: ['match-bz'] }, p: { has: 'rx_msg->tx_data = tx_msg->tx_data;', refs: ['match-bd'] } } })
  .p(`配對檢查${r('match-A', '雙方指定的對象')}，通過後${r('match-ai', '互換 <code>info</code>')}，${r('match-bz', '大小取較小的')}，並${r('match-bd', '把資料位址抄給收方')}。到這裡還沒有搬任何資料。`)
  .code({ file: MB, fn: 'static int mbox_message_put(struct k_mbox *mbox, struct k_mbox_msg *tx_msg,', from: 'if (status == SYNCHRONOUS_MATCH_FOUND) {', to: 'int ret = z_pend_curr(&mbox->lock, key, NULL, K_FOREVER);', skip: [['/*', '*/', 308]],
    focus: { pd: { has: 'int ret = z_pend_curr(&mbox->lock, key, NULL, K_FOREVER);', refs: ['match-as'] } } })
  .p(`配對成功後，送方${r('match-as', '睡下去，而且不排在任何隊伍')}（wait_q 是 <code>NULL</code>）。收方知道他是誰，之後直接叫醒。此時逾時參數不再有作用，寫死 <code>K_FOREVER</code>。`)
  .p('把兩張描述子並排看。每一步改了哪一格，最後 hello 又在哪裡：')
  .fig(MATCH)
  .p('收方的 <code>size</code> 變成 min(8, 6) = 6，其餘欄位也填好了。但是收方的緩衝區還是空的，hello 只有送方那一份，所以 main 睡著等，不能先走。')
  .p('沒有人在等收時，送方改排進 <code>tx_msg_queue</code>；收方來時用同一個配對函式在隊伍裡找。', { cite: [MB, 'int ret = z_pend_curr(&mbox->lock, key, &mbox->tx_msg_queue, timeout);', 342] })
  .p('配對函式兩個方向都用：送方來時掃收方隊伍，收方來時掃送方隊伍。兩種情況傳進去的參數順序一樣，第一個永遠是送的描述子、第二個是收的描述子。')
  .aside('像面交：兩邊先傳訊息確認身分和東西大小，約好之後，東西到對方手上才算完成，賣家在那之前不能走。', { kind: 'analogy', limit: '面交是雙方同時在場才搬；mbox 收方可以先拿描述、過一陣子才搬，這段時間賣家只是睡著。' })
  .conclude('配對只交換描述，資料還沒搬，所以送方要繼續等。', { proof: 'GDB：<code>rx queue empty=1 tx queue empty=1 out=0</code>：收方已離開隊伍、緩衝區還沒有資料' })

  .section('收的人開口時才搬資料、放送的人走', {
    goal: '看到資料在收方呼叫 data_get 時才抄，送方這時才醒。',
    problem: '收方拿到描述子，知道大小是 6。接著他要怎麼取資料，送方又怎麼知道可以重用自己的緩衝區了？' })
  .code({ file: APP, fn: 'static void mbox_receiver(void *p1, void *p2, void *p3)', title: '收的一方：先看描述，30 ms 後才取',
    focus: { g: { has: 'k_mbox_get(&ipc_mbox, &rx, NULL, K_FOREVER);', refs: ['tl-b1'] }, d: { has: 'k_mbox_data_get(&rx, mbox_out);', refs: ['tl-b3'] } } })
  .code({ file: MB, fn: 'void k_mbox_data_get(struct k_mbox_msg *rx_msg, void *buffer)', focus: { cp: { has: '(void)memcpy(buffer, rx_msg->tx_data, rx_msg->size);', refs: ['tl-b3'] }, dp: { has: 'mbox_message_dispose(rx_msg);', refs: ['tl-g'], near: 402 } } })
  .p(`<code>k_mbox_get</code> 的緩衝區參數給 <code>NULL</code>，表示${r('tl-b1', '只拿描述')}。決定好之後呼叫 <code>k_mbox_data_get</code>：${r('tl-b3', '直接從送方的緩衝區抄過來')}，然後${r('tl-g', '<code>dispose</code>')}：把實際收到的大小寫回送方的描述子，叫醒送方。`, { cite: [MB, 'tx_msg->size = rx_msg->size;', 178] })
  .p('範例的 t_mid 拿到描述後，故意先睡 30 ms 才取資料。看這段時間 main 在做什麼：')
  .fig(TL)
  .p('main 要睡多久，完全由收方決定。收方抄完 6 B，main 才醒來，拿到回傳值 0。')
  .p('資料只抄一次。緩衝區給非 NULL 時，<code>k_mbox_get</code> 會當場做完抄和 dispose。丟棄訊息則呼叫 <code>k_mbox_data_get(&amp;rx, NULL)</code>，送方看到的 size 是 0。')
  .aside('<code>k_mbox_async_put</code> 讓送方不必等。核心用一個「假執行緒」結構代替送方去排隊，收完後可以 give 一個 semaphore 通知。假執行緒的數量由 <code>CONFIG_NUM_MBOX_ASYNC_MSGS</code> 決定，B11 是 10。', { kind: 'deep' })
  .p('送方成功返回（回傳 0）時有兩個保證：對方已經把資料取走（或丟棄），而且 <code>tx.info</code> 和 <code>tx.size</code> 已經換成對方的資訊。所以 mbox 也能當一次「問答」：送出請求，返回時從 <code>info</code> 讀到對方的簡短回應。範例裡 main 讀到的 99，就是收方事先寫在自己描述子裡的值。')
  .p('注意收方在 get 和 data_get 之間<b>不要拖太久</b>。這段時間送方一直睡著，它的緩衝區也不能動。')
  .conclude('k_mbox_data_get 抄資料並叫醒送方，送方返回代表對方已經收完。', { proof: '輸出 <code>mbox: ret=0 waited=40ms rx_info=7 tx_info=99 tx_size=6 data=hello</code>：收方睡 30 ms，送方就等了約 40 ms（10 ms tick）' })

  .section('回頭看：同一套等待機制', {
    goal: '用一張表收齊八種物件。',
    problem: '八種 API 看起來很不同。它們各自在 wait queue 之外多放了什麼？' })
  .p('每個物件都是「等待隊伍」加上一點自己的狀態。睡下去幾乎都走 <code>z_pend_curr</code>，叫醒則是取出隊伍中的人、寫好回傳值、放回 ready queue。')
  .fig(tbl('all', 'Ch8 的八種物件', ['物件', '隊伍', '自己的狀態', '有人等時'], [
    ['z-s', ['k_sem', '1 條', 'count、limit', '名額直接給他']],
    ['z-m', ['k_mutex', '1 條', 'owner、lock_count', '換他當主人']],
    ['z-c', ['k_condvar', '1 條', '無', '叫醒']],
    ['z-e', ['k_event', '1 條', '32 位元', '逐一判斷']],
    ['z-f', ['k_fifo / lifo', '1 條', '串列', '指標交給他']],
    ['z-q', ['k_msgq', '1 條（送或收）', '環形緩衝區', '直接抄']],
    ['z-p', ['k_pipe', '2 條', '位元組環', '直接抄']],
    ['z-b', ['k_mbox', '2 條', '無', '配對，稍後抄']],
  ]))
  .p('選用時可以照這個順序想：只要通知用 semaphore 或 event；要保護資料用 mutex；等條件用 condvar；傳指標用 fifo；抄固定大小用 msgq；傳位元組流用 pipe；要指定對象、或資料大到不想抄兩次，用 mailbox。')
  .conclude('八種物件共用 wait queue，差別只在「自己記什麼」和「叫醒時順手做什麼」。', { proof: '第 1–10 回的每一項都有 <code>verify/ch08-*.gdb</code> 的量測' })

  .verify('<p>整章的範例一次跑完：</p>', { fig: tbl('v', 'B11 序列埠的最後兩行', ['輸出', '說明'], [
    ['v1', ['<code>mbox: ret=0 waited=40ms rx_info=7 tx_info=99 tx_size=6 data=hello</code>', '配對、延後抄、放行']],
    ['v2', ['<code>ipc done</code>', '各段範例都返回']],
  ]) })
  .emit();
