// 第 6 回：event
const { chapter, r, tbl, APP, H, EV } = require('./lib.js');

// 補圖：座標式的圖，資料格式見 tools/code-story/references/api.md
const T = (x, y, label, o) => ({ shape: 'text', size: 15, x, y, label, ...o }), L = { anchor: 'start' };
const cell = (x, y, label, o) => ({ shape: 'box', x, y, w: 40, h: 34, label, ...o });
const COND = { type: 'tree', id: 'cond', title: '先找出兩邊都是 1 的位元，再照各自的規則判斷', width: 390, height: 272,
  alt: 'events 是 0001，想要的是 0011，兩邊都是 1 的只有位元 0，match 是 0001。任一個的等法成立，全部的等法不成立',
  legend: '只畫低 4 個位元，其餘 28 個都是 0。', items: {
    h3: T(196, 18, '3'), h2: T(244, 18, '2'), h1: T(292, 18, '1'), h0: T(340, 18, '0'), h: T(8, 18, '位元', L),
    n1: T(8, 52, '目前有的（events）', L), a3: cell(196, 52, '0'), a2: cell(244, 52, '0'), a1: cell(292, 52, '0'), a0: cell(340, 52, '1', { tone: 'accent' }),
    n2: T(8, 98, '想要的（desired）', L), b3: cell(196, 98, '0'), b2: cell(244, 98, '0'), b1: cell(292, 98, '1', { tone: 'accent' }), b0: cell(340, 98, '1', { tone: 'accent' }),
    n3: T(8, 158, '都是 1 的（match）', L), m3: cell(196, 158, '0'), m2: cell(244, 158, '0'), m1: cell(292, 158, '0', { tone: 'warn' }), m0: cell(340, 158, '1', { tone: 'accent' }),
    any: { shape: 'box', x: 98, y: 230, w: 180, h: 60, label: '任一個（any）', sub: 'match 不是 0：成立', tone: 'ok' },
    all: { shape: 'box', x: 292, y: 230, w: 180, h: 60, label: '全部（all）', sub: '還缺位元 1：不成立', tone: 'warn' },
  }, edges: { 'b0-m0': { from: 'b0', to: 'm0' } }, hot: ['m0'] };
const POST = { type: 'anim', id: 'post', title: '每個等的人都問一遍，條件成立的才叫醒', width: 390, height: 336,
  alt: 't_mid 要任一個，t_low 要全部。第一次 post 0x1 只叫醒 t_mid，第二次 post 0x2 才叫醒 t_low。兩個位元到最後都還亮著',
  legend: '只畫位元 1 和 0。圖中畫的是算好的新位元；每次 post 都要問完整條隊伍，才存回 event->events。程式碼節錄自 2 個函式。',
  code: { cite: 'zephyr/kernel/events.c', lines: ['events = (event->events & ~events_mask) |', '\t (events & events_mask);', 'if (match != 0) {', '\tthread->events = match;', '\tz_sched_wake_thread_locked(thread);', 'event->events = data.events & …;'],
    src: [null, null, null, null, null, 'event->events = data.events & ~data.clear_events;'] },
  items: {
    main: { shape: 'box', x: 64, y: 58, w: 112, h: 50, label: 'main', sub: '還沒發事件' },
    ev: { shape: 'box', x: 268, y: 58, w: 228, h: 72 }, evT: T(268, 10, '事件的位元（events）'),
    b1: { shape: 'box', x: 212, y: 58, w: 100, h: 50, label: '0', sub: '位元1 感測器' }, b0: { shape: 'box', x: 324, y: 58, w: 100, h: 50, label: '0', sub: '位元0 網路' },
    rq: { shape: 'box', x: 195, y: 290, w: 374, h: 72 }, rT: T(12, 242, '被叫醒的人', L),
    q: { shape: 'box', x: 195, y: 172, w: 374, h: 72 }, qT: T(12, 124, '睡著的人', L),
    mid: { shape: 'box', x: 102, y: 172, w: 172, h: 52, label: 't_mid', sub: '任一個就好', tone: 'warn' },
    low: { shape: 'box', x: 288, y: 172, w: 172, h: 52, label: 't_low', sub: '兩個都要', tone: 'warn' },
  }, edges: { 'ev-mid': { from: 'ev', to: 'mid' }, 'ev-low': { from: 'ev', to: 'low' } }, hidden: ['ev-mid', 'ev-low'],
  steps: [
    { say: '兩個人都在等網路和感測器。t_mid 任一個發生就好，t_low 要兩個都到。現在位元都是 0。', hot: ['mid', 'low'] },
    { say: 'main 發出 0x1：網路好了。先算出新的位元，位元 0 是 1。再拿它從排頭 t_mid 開始，一個一個問。', line: 0, show: ['ev-mid'], set: { main: { sub: 'post 0x1' }, b0: { label: '1', tone: 'accent' } }, hot: ['b0'] },
    { say: '先問 t_mid。他任一個就好，條件成立：把 0x1 寫給他，叫醒。', line: 3, hide: ['ev-mid'], set: { mid: { y: 290, tone: 'ok', sub: '拿到 0x1' } }, hot: ['mid'] },
    { say: '不停在這裡，繼續問 t_low。他還缺位元 1，條件不成立，留在原位繼續睡。', line: 2, show: ['ev-low'], hot: ['low'] },
    { say: '10 ms 後 main 發出 0x2：感測器也好了。之前的位元 0 沒有消失，兩個都是 1。', line: 0, hide: ['ev-low'], set: { main: { sub: 'post 0x2' }, b1: { label: '1', tone: 'accent' } }, hot: ['b1'] },
    { say: '這次隊伍裡只剩 t_low。兩個都到齊，條件成立：他拿到 0x3，醒來。', line: 3, set: { low: { y: 290, tone: 'ok', sub: '拿到 0x3' } }, hot: ['low'] },
    { say: '隊伍問完，才把新的位元存回 event，兩個都還是 1。下一個來等的人，一來就看得到。', line: 5, set: { main: { sub: 'post 完成' } }, hot: ['b1', 'b0'] },
  ] };
const RS = { type: 'timeline', id: 'rs', title: '清除的那一刻之前，發生過的都不算', width: 390, height: 236,
  alt: '呼叫 wait 之前 events 是 0x3。wait 一開始就把它清成 0x0，再檢查，條件不成立，等 10 ms 後逾時，回傳 0',
  legend: '長度不按比例。清除、檢查、等待的順序依原始碼，沒有量時間。', items: {
    c: { shape: 'vline', x: 150, y: 116, h: 128, tone: 'red' }, ct: T(150, 36, '先清除', { tone: 'red' }), call: T(150, 14, '呼叫 wait(0x1, reset=true)'),
    e: { shape: 'vline', x: 336, y: 116, h: 128 }, et: T(336, 36, '逾時'),
    n1: T(8, 84, 'events', L), old: { shape: 'bar', x: 72, y: 84, w: 78, h: 32, tone: 'ok', label: '0x3' }, gone: { shape: 'bar', x: 150, y: 84, w: 186, h: 32, tone: 'mute', label: '0x0' },
    n2: T(8, 144, 'main', L), wait: { shape: 'bar', x: 150, y: 144, w: 186, h: 32, tone: 'warn', label: '檢查不成立，等 10 ms' },
    r: T(382, 200, '回傳 0', { anchor: 'end' }), o: T(8, 200, '之前發生的', L), o2: T(8, 222, '全部丟掉', L), k: T(158, 200, '這段時間發生的', L), k2: T(158, 222, '才會算數', L),
  }, edges: {}, hot: ['gone'] };

chapter(6)
  .recall('condvar 只能通知「有事發生」，發生什麼事要自己記。')
  .section('用 32 個位元記住發生過哪些事', {
    goal: '知道 k_event 裡存了什麼。',
    problem: '一個執行緒要等「網路好了」和「感測器好了」兩件事。每件事只需要記「發生了沒」，而且要記得住：先發生、後來才去等，也要看得到。' })
  .code({ file: H, fn: 'struct k_event {', to: 'struct k_spinlock lock;',
    focus: { w: { has: '_wait_q_t         wait_q;' }, e: { has: 'uint32_t          events;', refs: ['e-e'] } } })
  .p(`<b>event</b> 物件有一個 ${r('e-e', '32 位元的 <code>events</code>')}，每個位元代表一件事，由你定義。例如位元 0 是網路（值 <code>0x1</code>）、位元 1 是感測器（值 <code>0x2</code>），等的人用 <code>0x3</code> 表示兩件都有興趣。`)
  .fig(tbl('bits', 'events 的低 4 個位元（post 0x1 之後）', ['位元', '3', '2', '1', '0'], [
    ['e-e', ['值', '0', '0', '0', '<b>1</b>'], 'hot'],
  ]))
  .p('<b>位元運算</b>只需要記兩個：<code>a | b</code> 把兩邊的 1 合起來，<code>a &amp; b</code> 只留下兩邊都是 1 的位元。')
  .p('和 semaphore 的差別：semaphore 記「次數」，give 兩次可以 take 兩次。event 只記「有或沒有」，同一個位元 post 兩次和一次沒有差別。需要數次數時不能用 event。')
  .aside('像一排指示燈：每盞代表一件事，亮了就一直亮，路過的人看一眼就知道。', { kind: 'analogy', limit: '指示燈只能用眼睛看；event 還能讓人睡著等某些燈亮，亮的那一刻核心主動叫醒他。' })
  .conclude('k_event 是一條等待隊伍加上一個記錄事件的 32 位元整數。', { proof: 'GDB：第一次 post 前 <code>events=0x0</code>（<code>verify/ch08-cvev.gdb</code>）' })

  .section('讓每個等的人說清楚要什麼', {
    goal: '看懂 wait 怎麼判斷要不要睡。',
    problem: '兩個執行緒都關心 <code>0x3</code>：一個「任一個發生就好」，一個「兩個都要」。事件發生時，核心要替睡著的人判斷，所以睡之前要留下什麼？' })
  .code({ file: EV, fn: 'static uint32_t are_wait_conditions_met(uint32_t desired, uint32_t current,',
    focus: { m: { has: 'uint32_t match = current & desired;', refs: ['cond-m0', 'cond-any'] }, all: { has: 'if ((wait_condition == K_EVENT_WAIT_ALL) && (match != desired)) {', refs: ['cond-all'] } } })
  .p('接著上一節的例子：網路已經好了，感測器還沒。由上往下看，哪些位元兩邊都是 1：')
  .fig(COND)
  .p('同樣是缺感測器，只要任一個的人可以走，兩個都要的人得繼續等。')
  .code({ file: EV, fn: 'static uint32_t k_event_wait_internal(struct k_event *event, uint32_t events,', from: 'thread->events = events;', to: 'if (z_pend_curr(&event->lock, key, &event->wait_q, timeout) == 0) {',
    skip: [['SYS_PORT_TRACING_OBJ_FUNC_BLOCKING(k_event, wait, event, events,', 'options, timeout);']],
    focus: { sv: { has: 'thread->events = events;', refs: ['c-s'] }, op: { has: 'thread->event_options = options;', refs: ['c-s'] } } })
  .p(`條件已經成立就直接回傳。不成立且願意等，就把「想要的位元」和「任一或全部」${r('c-s', '寫在自己的執行緒結構上')}，再睡。`)
  .fig(tbl('store', '兩個睡著的人（GDB）', ['執行緒', 'events', 'event_options'], [
    ['c-s', ['t_mid（any）', '0x3', '0x0']],
    ['c-s2', ['t_low（all）', '0x3', '0x1']],
  ]))
  .p('判斷用的 <code>match</code> 是「我想要的」和「目前有的」交集。any 只要交集不是 0；all 要求交集等於我想要的全部。回傳的就是這個交集，所以呼叫者能知道到底是哪幾件事讓他醒來。回傳 0 代表逾時或沒有等到。')
  .conclude('睡之前把想要的位元和條件種類寫在自己的 thread 上，讓發事件的人代為判斷。', { proof: 'GDB：<code>mid wants=0x3 opt=0x0 low wants=0x3 opt=0x1</code>' })

  .section('發事件時逐一檢查每個等的人', {
    goal: '看到一次 post 只叫醒條件成立的人。',
    problem: '前面的物件叫醒人只看排頭。event 不行：排頭的條件不成立，後面的人可能成立。' })
  .code({ file: EV, fn: 'static uint32_t k_event_post_internal(struct k_event *event, uint32_t events,', from: 'previous_events = event->events & events_mask;', to: 'z_reschedule(&event->lock, key);',
    skip: [['/*', '*/', 195], ['#ifdef CONFIG_WAITQ_SCALABLE', '#endif /* CONFIG_WAITQ_SCALABLE */']],
    focus: {
      or: { has: 'events = (event->events & ~events_mask) |', refs: ['post-b1', 'post-b0'] },
      wk: { has: 'z_sched_waitq_walk(&event->wait_q, event_walk_op, EVENT_POST_WALK_OP_FN, &data);', refs: ['post-q'] },
      kp: { has: 'event->events = data.events & ~data.clear_events;', refs: ['post-ev'] },
    } })
  .code({ file: EV, fn: 'static int event_walk_op(struct k_thread *thread, void *data)', from: 'match = are_wait_conditions_met(thread->events, event_data->events,', to: 'z_sched_wake_thread_locked(thread);',
    skip: [['/*', '*/', 150], ['/*', '*/', 163]],
    focus: { st: { has: 'thread->events = match;', refs: ['post-mid', 'post-low'] } } })
  .p(`post 先${r('post-b0', '把新位元併進舊的')}，再${r('post-q', '走完整條隊伍')}。每個條件成立的人，${r('post-mid', '收到的位元寫回他的 <code>thread-&gt;events</code>')}並叫醒。事件本身${r('post-ev', '保留下來')}，除非某人要求取走。`)
  .p('範例裡 main 發兩次事件。注意每一次都把隊伍問到底，不會叫醒第一個人就停：')
  .fig(POST)
  .p('一次 post 會叫醒幾個人，由每個人自己的條件決定。第一次只有 t_mid 醒，t_low 等到第二次。')
  .p('因為走訪時持有排程器的鎖，所有符合條件的人在同一時刻變成 ready，不會出現「先醒的人已經跑起來、後面的還沒檢查」。之後誰先執行，由優先級決定。走訪時間和等待人數成正比，這是「一次叫多個人」必須付的代價。')
  .p('post 可以從中斷處理函式呼叫。另外還有 <code>k_event_set</code>（整個覆蓋）和 <code>k_event_clear</code>（清掉指定位元），三者都走同一個內部函式，差別在傳入的 <code>events</code> 和 <code>events_mask</code>。')
  .p('範例的順序值得注意：main 建立兩個等待者後先睡 10 ms，讓它們真的排進隊伍。如果 main 一建立完就 post，位元會先記在 <code>events</code>，等待者後來執行 wait 時發現條件已成立，根本不會睡。兩種時序都能拿到事件，這是 event 和 condvar 最大的不同。')
  .conclude('post 走訪所有等待者，只叫醒條件成立的人，事件位元留著。', { proof: '輸出 <code>event: after_1 any=0x1 all=0x0 after_2 all=0x3 left=0x3</code>' })

  .section('小心 reset 參數清掉舊事件', {
    goal: '看到帶 reset 的 wait 會先把記錄歸零。',
    problem: '事件留著不清，下一輪 wait 會立刻成立。那用 <code>reset = true</code> 清掉如何？它清的時機在哪裡？' })
  .code({ file: EV, fn: 'static uint32_t k_event_wait_internal(struct k_event *event, uint32_t events,', from: 'if (options & K_EVENT_OPTION_RESET) {', to: 'event->events = 0;',
    focus: { z: { has: 'event->events = 0;', refs: ['rs-c', 'rs-gone'] } } })
  .p(`清除發生在${r('rs-c', '檢查條件之前')}。所以呼叫前已經發生、還沒處理的事件也會一起丟掉。需要「取走收到的那幾個位元」時，API 另有 <code>k_event_wait_safe</code>，它只清掉符合的位元。`, { cite: [H, '__syscall uint32_t k_event_wait_safe(struct k_event *event, uint32_t events,', 3057] })
  .p('範例在 <code>events</code> 是 <code>0x3</code> 時呼叫 <code>wait(0x1, reset=true)</code>，只等 10 ms。看紅線的左邊和右邊：')
  .fig(RS)
  .p('原本的 <code>0x3</code> 裡明明有想要的 <code>0x1</code>，結果還是等到逾時，回傳 0。因為它在檢查之前就被清掉了。')
  .p('一個常見寫法是：醒來處理完之後，用 <code>k_event_clear</code> 清掉自己處理過的位元。如果清除和下一次 post 中間沒有保護，仍可能清掉一個還沒看到的新事件，這也是 <code>_safe</code> 版本存在的理由：在同一次上鎖裡回傳並清除。')
  .conclude('reset=true 是「先丟掉舊的，只等之後新的」。', { proof: '輸出 <code>event_reset: got=0x0 left=0x0</code>' })

  .verify('<p>B11 的兩行輸出：</p>', { fig: tbl('v', '序列埠輸出', ['輸出', '說明'], [
    ['v1', ['<code>event: after_1 any=0x1 all=0x0 after_2 all=0x3 left=0x3</code>', '各自判斷；事件保留']],
    ['v2', ['<code>event_reset: got=0x0 left=0x0</code>', 'reset 丟掉舊事件']],
  ]) })
  .next('通知和保護講完了。接下來要<b>傳資料</b>。第一個問題：不配置記憶體，怎麼排一串資料？')
  .emit();
