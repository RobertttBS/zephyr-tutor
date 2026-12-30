// 第 9 回：pipe
const { chapter, r, tbl, APP, H, PIPE } = require('./lib.js');

// 補圖：座標式的圖，資料格式見 tools/code-story/references/api.md
const T = (x, y, label, o) => ({ shape: 'text', size: 15, x, y, label, ...o }), L = { anchor: 'start' };
const cx = i => 27 + i * 48, cell = (i, y, label, o) => ({ shape: 'box', x: cx(i), y, w: 40, h: 42, label, ...o });
const E8 = [0, 1, 2, 3, 4, 5, 6, 7], cells = Object.fromEntries(E8.map(i => ['c' + i, cell(i, 148, '', { tone: 'mute' })]));
const put = (s, from, tone) => Object.fromEntries([...s].map((ch, k) => ['c' + (from + k), { label: ch === '.' ? '' : ch, tone }]));
const WR = { type: 'anim', id: 'wr', title: '12 B 分兩批，通過只有 8 格的緩衝區', width: 390, height: 262,
  alt: 'writer 先放 8 個位元組就滿了，睡著等。main 讀走 5 個，writer 醒來把剩下 4 個放進空出來的格子，main 再依序讀到剩下 7 個',
  legend: '每格 1 B，灰色虛線是可以寫的格子。格子的位置依原始碼，沒有量。程式碼節錄自 2 個函式。',
  code: { cite: 'zephyr/kernel/pipe.c', lines: ['added = ring_buf_put(&pipe->buf, …);', 'rc = wait_for(&pipe->space, …);', 'need_resched = z_sched_wake_all(…);', 'buf.used += ring_buf_get(&pipe->buf, …);'],
    src: ['added = ring_buf_put(&pipe->buf, &data[written], len - written);', 'rc = wait_for(&pipe->space, pipe, &key, end, &need_resched, NULL);', 'need_resched = z_sched_wake_all(&pipe->space, 0, NULL);', 'buf.used += ring_buf_get(&pipe->buf, &data[buf.used], len - buf.used);'] },
  items: {
    w: { shape: 'box', x: 66, y: 40, w: 116, h: 52, label: 'writer', sub: '要寫 12 B', tone: 'accent' }, wt: T(136, 28, '還沒放：ABCDEFGHIJKL', L), wn: T(136, 54, 'written = 0', L),
    bt: T(8, 104, 'pipe 的緩衝區，8 格', L), ...cells,
    m: { shape: 'box', x: 66, y: 224, w: 116, h: 52, label: 'main', sub: '還沒讀' }, mt: T(136, 224, '讀到：（還沒有）', L),
  }, edges: {},
  steps: [
    { say: 'writer 要寫 12 B，但緩衝區只有 8 格，不可能一次放完。', hot: ['w'] },
    { say: '能放多少先放多少：A 到 H 放進去，8 格全滿。', line: 0, set: { ...put('ABCDEFGH', 0, 'ok'), wt: { label: '還沒放：IJKL' }, wn: { label: 'written = 8' } }, hot: E8.map(i => 'c' + i) },
    { say: '還剩 IJKL 沒地方放。writer 睡著，等有空格。這時 write 還沒有返回。', line: 1, set: { w: { sub: '睡著，等空格', tone: 'warn' } }, hot: ['w'] },
    { say: 'main 要讀 5 B。看到緩衝區是滿的，就先叫醒 writer。main 比較優先，writer 還不能跑。', line: 2, set: { m: { sub: 'read 5 B', tone: 'accent' }, w: { sub: '醒了，等 CPU', tone: 'plain' } }, hot: ['w'] },
    { say: 'main 接著搬走 ABCDE，前 5 格空了出來。', line: 3, set: { ...put('.....', 0, 'mute'), mt: { label: '讀到：ABCDE' } }, hot: [0, 1, 2, 3, 4].map(i => 'c' + i) },
    { say: 'main 去睡，輪到 writer。它再試一次，從 I 接著放，繞回最前面的格子。12 B 全部放完，回傳 12。', line: 0, set: { ...put('IJKL', 0, 'ok'), m: { sub: '等 writer 結束', tone: 'warn' }, w: { sub: '回傳 12', tone: 'accent' }, wt: { label: '全部放完' }, wn: { label: 'written = 12' } }, hot: ['c0', 'c1', 'c2', 'c3'] },
    { say: 'main 再讀 7 B，從 F 開始往後繞一圈，讀到 FGHIJKL。分了兩批，順序沒有變。', line: 3, set: { ...put('........', 0, 'mute'), w: { sub: '已結束', tone: 'plain' }, m: { sub: 'read 7 B', tone: 'accent' }, mt: { label: '讀到：ABCDE、FGHIJKL' } }, hot: ['m'] },
  ] };
const RD = { type: 'timeline', id: 'rd', title: '被叫醒，不等於馬上執行', width: 390, height: 262,
  alt: 'main 呼叫 read 5 時先叫醒 writer 再搬資料。writer 要等 main 睡著才執行，放入 IJKL。writer 結束後 main 再讀 7 個位元組',
  legend: '括號裡是優先級，數字小的先跑。長度不按比例，順序依原始碼，沒有量時間。', items: {
    k: { shape: 'vline', x: 96, y: 118, h: 160, tone: 'ok' }, kt: T(96, 24, '叫醒 writer', { tone: 'ok' }),
    s: { shape: 'vline', x: 196, y: 118, h: 160 }, st: T(236, 24, 'main 去睡，換人'),
    n1: T(8, 62, 'main（0）', L), a0: { shape: 'bar', x: 8, y: 90, w: 72, h: 32, tone: 'warn', label: '睡著' }, a: { shape: 'bar', x: 80, y: 90, w: 116, h: 32, tone: 'accent', label: 'read 5 B' }, b: { shape: 'bar', x: 196, y: 90, w: 104, h: 32, tone: 'warn', label: '等 writer 結束' }, c: { shape: 'bar', x: 300, y: 90, w: 82, h: 32, tone: 'accent', label: 'read 7 B' },
    n2: T(8, 136, 'writer（5）', L), d: { shape: 'bar', x: 8, y: 164, w: 88, h: 32, tone: 'warn', label: '睡，等空格' }, e: { shape: 'bar', x: 96, y: 164, w: 100, h: 32, label: '醒了，等 CPU' }, f: { shape: 'bar', x: 196, y: 164, w: 104, h: 32, tone: 'accent', label: '放 IJKL，返回' },
    n3: T(8, 214, '緩衝區裡的資料', L), q1: T(52, 240, '8 B'), q2: T(146, 240, '搬完剩 3 B'), q3: T(248, 240, '放完是 7 B'), q4: T(343, 240, '0 B'),
  }, edges: {}, hot: ['e'] };
const RX = i => 50 + i * 58, r6 = (i, label) => ({ shape: 'box', x: RX(i), y: 178, w: 50, h: 46, label, tone: 'ok' });
const DR = { type: 'tree', id: 'dr', title: '兩次寫入，直接湊滿同一個讀取', width: 390, height: 326,
  alt: 'reader 要 6 個位元組。第一次寫入 xyz 直接抄進 reader 的前 3 格，used 是 3，繼續睡。第二次寫入 uvw 抄進後 3 格，used 是 6，叫醒。pipe 緩衝區一直是空的',
  legend: '灰色虛線框是 pipe 自己的緩衝區，這次沒有用到。單子上的 used 依原始碼，沒有量。', items: {
    w1: { shape: 'box', x: 108, y: 34, w: 150, h: 52, label: '① write "xyz"', sub: 'main 送 3 B', tone: 'accent' }, w2: { shape: 'box', x: 282, y: 34, w: 150, h: 52, label: '② write "uvw"', sub: 'main 再送 3 B', tone: 'accent' },
    rd: { shape: 'box', x: 195, y: 178, w: 374, h: 128 }, rT: T(195, 130, 'reader 的接收位置'),
    c0: r6(0, 'x'), c1: r6(1, 'y'), c2: r6(2, 'z'), c3: r6(3, 'u'), c4: r6(4, 'v'), c5: r6(5, 'w'),
    u1: T(108, 222, '單子：used = 3', { tone: 'warn' }), u2: T(282, 222, '單子：used = 6', { tone: 'ok' }),
    s1: T(108, 262, '不到 6，繼續睡', { tone: 'warn' }), s2: T(282, 262, '湊滿 6，叫醒', { tone: 'ok' }),
    pb: { shape: 'box', x: 195, y: 300, w: 374, h: 36, label: 'pipe 的緩衝區：一直是空的', tone: 'mute' },
  }, edges: { 'w1-c1': { from: 'w1', to: 'c1' }, 'w2-c4': { from: 'w2', to: 'c4' } }, hot: ['u1', 'u2'] };

chapter(9)
  .recall('msgq 一次搬一筆固定大小的訊息。')
  .section('放得下多少就放多少，剩下的等', {
    goal: '看到 12 B 怎麼通過 8 B 的緩衝區。',
    problem: '要傳一段長度不固定的位元組，例如序列埠資料。它可能比緩衝區大。整段放不下時，要拒絕、還是分批？' })
  .code({ file: APP, fn: 'static void pipe_writer(void *p1, void *p2, void *p3)', title: '寫的一方：一次 12 B' })
  .code({ file: PIPE, fn: 'int z_impl_k_pipe_write(struct k_pipe *pipe, const uint8_t *data, size_t len, k_timeout_t timeout)', from: 'added = ring_buf_put(&pipe->buf, &data[written], len - written);', to: 'rc = wait_for(&pipe->space, pipe, &key, end, &need_resched, NULL);',
    skip: [['#ifdef CONFIG_POLL', '#endif /* CONFIG_POLL */']],
    focus: { put: { has: 'added = ring_buf_put(&pipe->buf, &data[written], len - written);', refs: ['wr-c0', 'wr-c1', 'wr-c2', 'wr-c3'] }, done: { has: 'if (likely(written == len)) {', refs: ['wr-wn'] }, wt: { has: 'rc = wait_for(&pipe->space, pipe, &key, end, &need_resched, NULL);', refs: ['wr-w'] } } })
  .p(`<b>pipe</b> 是一條位元組流：沒有「一筆」的界線。這段在迴圈裡：${r('wr-c0', '能放多少放多少')}；還沒寫完就${r('wr-w', '到 <code>space</code> 隊伍睡覺')}；醒來${r('wr-wt', '接著放剩下的')}；${r('wr-wn', '全部寫完')}才回傳。`)
  .p('範例要寫 A 到 L 共 12 B。看 writer 在哪裡停下來，後來又從哪裡接著放：')
  .fig(WR)
  .p('writer 只呼叫了一次 write，中間睡了一覺。讀的一方拿到的順序，仍然是 A 到 L。')
  .p('如果 timeout 到了只寫了一部分，回傳<b>已寫的位元組數</b>，一個都沒寫才回傳 <code>-EAGAIN</code>。所以呼叫端要看回傳值，不能假設整段都寫進去了。', { cite: [PIPE, 'rc = written ? written : -EAGAIN;', 220] })
  .p('pipe 的緩衝區由 <code>K_PIPE_DEFINE(ipc_pipe, 8, 4)</code> 配好，大小 8 B。裡面用的是核心通用的 <code>ring_buf</code>，和上一回自己管讀寫指標的作法是同一個想法，只是單位是位元組。')
  .p('msgq 和 pipe 的差別在<b>有沒有界線</b>。msgq 送 2 筆就收 2 筆，每筆完整；pipe 只保證位元組順序，寫兩次 3 B 可能被一次 6 B 讀走。需要知道每段在哪結束時，要自己在資料裡放長度或分隔符號。')
  .aside('像一條水管接一個小水槽：水槽只能裝 8 杯，倒 12 杯的人倒到滿就停手等，下游舀走一些才繼續倒。', { kind: 'analogy', limit: '水混在一起分不出先後；pipe 嚴格保持位元組順序。水槽會溢出，pipe 不會，多的部分讓寫的人睡著。' })
  .p('<code>k_pipe_write</code> 也能在中斷處理函式裡用 <code>K_NO_WAIT</code> 呼叫：放得下多少就放多少，回傳實際數量，剩下的由呼叫端決定要丟掉還是稍後再送。')
  .conclude('write 放得下多少放多少，剩下的睡在 space 隊伍，全部寫完才返回。', { proof: 'GDB：<code>used=8 waiting=1 writer state=0x2</code>（<code>verify/ch08-pipe.gdb</code>）' })

  .section('讀的人騰出空間，叫醒寫的人', {
    goal: '知道寫的人什麼時候被叫醒。',
    problem: '寫方在等空間。誰知道空間什麼時候出現？只有正在讀的人。他要在什麼時候叫人？' })
  .code({ file: PIPE, fn: 'int z_impl_k_pipe_read(struct k_pipe *pipe, uint8_t *data, size_t len, k_timeout_t timeout)', from: 'if (pipe_full(pipe)) {', to: 'rc = wait_for(&pipe->data, pipe, &key, end, &need_resched, &buf);',
    focus: { full: { has: 'need_resched = z_sched_wake_all(&pipe->space, 0, NULL);', refs: ['rd-k', 'rd-e'] }, get: { has: 'buf.used += ring_buf_get(&pipe->buf, &data[buf.used], len - buf.used);', refs: ['rd-a'] }, wt: 'rc = wait_for(&pipe->data, pipe, &key, end, &need_resched, &buf);' } })
  .p(`讀方看到緩衝區是<b>滿的</b>，就${r('rd-k', '先叫醒所有寫方')}（滿了才可能有人在等），再${r('rd-a', '搬走資料')}。叫醒的人只是變成 ready，他比目前的讀方不重要時，要等讀方返回並睡覺後才執行。`)
  .p('把範例的同一段時間攤開來看。藍色是正在執行的人，注意 writer 醒來之後，隔了多久才變成藍色：')
  .fig(RD)
  .p('叫醒和搬資料在同一次上鎖裡，搬完才可能換人。所以 writer 真的執行時，空格已經在那裡了。')
  .p('<code>z_sched_wake_all</code> 叫醒全部寫方，因為騰出的空間可能夠好幾個人用。沒搶到空間的人在迴圈裡再睡一次。')
  .p('讀的一方規則相同：要讀 <code>len</code> 個位元組，讀滿才回傳；逾時回傳已讀到的數量，一個都沒有才是 <code>-EAGAIN</code>。')
  .p('<code>wait_for</code> 是兩邊共用的小函式：timeout 是 <code>K_NO_WAIT</code> 就回傳 <code>-EAGAIN</code>；否則把 <code>waiting</code> 加 1、呼叫 <code>z_pend_curr</code>，醒來後重新拿鎖。timeout 是整個呼叫共用的一個期限，重睡幾次都不會重新計時。', { cite: [PIPE, 'k_timeout_t timeout = sys_timepoint_timeout(time_limit);', 49] })
  .p('和前面幾種物件不同，這裡叫醒的人<b>沒有拿到保證</b>。被叫醒只代表「可能有空間了」，要自己再試一次，這和 condvar 的 <code>while</code> 是同一個道理。')
  .conclude('read 在緩衝區滿時先叫醒寫方，再搬資料。', { proof: '輸出 <code>pipe: writer_before=0 read=5:ABCDE writer=12 read=7:FGHIJKL</code>；<code>writer_before=0</code> 表示讀之前 write 還沒返回' })

  .section('讀的人在等時，直接抄進他的緩衝區', {
    goal: '看到分兩次寫入怎麼湊滿一個讀取。',
    problem: '讀方要 6 B，pipe 是空的，他睡著。寫方只送 3 B。要叫醒他嗎？資料放哪？' })
  .code({ file: PIPE, fn: 'static size_t copy_to_pending_readers(struct k_pipe *pipe, bool *need_resched,', from: 'reader_buf = reader->base.swap_data;', to: 'z_sched_ready_locked(reader);', skip: [['/*', '*/', 133]],
    focus: { cp: { has: 'memcpy(&reader_buf->data[reader_buf->used],', refs: ['dr-w1-c1', 'dr-w2-c4'] }, more: { has: 'if (reader_buf->used < reader_buf->len) {', refs: ['dr-u1', 'dr-s1'] }, rd: { has: 'z_sched_ready_locked(reader);', refs: ['dr-s2'] } } })
  .p(`讀方睡之前在<b>自己的堆疊</b>上放一張小單子（<code>pipe_buf_spec</code>：目的地、要多少、已經收多少），位址存在 <code>swap_data</code>。寫方照單直接抄。${r('dr-s1', '還不夠就讓他繼續睡')}，${r('dr-s2', '湊滿才叫醒')}。`)
  .p('範例的 reader 要 6 B，main 分兩次各送 3 B。看單子上的 <code>used</code>，它決定要不要叫醒人：')
  .fig(DR)
  .p('資料只抄一次，完全不經過 pipe 的緩衝區。沒有讀方在等，或直接抄完還有剩，剩下的才放進緩衝區。', { cite: [PIPE, 'written += copy_to_pending_readers(pipe, &need_resched,', 192] })
  .p('為什麼要用小單子而不是只傳一個指標？因為一次寫入可能只填一部分，核心必須記得填到哪裡。單子放在讀方的堆疊上，只要他還睡著就一直有效；這整段在排程器的鎖裡做，避免他的逾時處理中途把他叫醒。', { cite: [PIPE, 'The copy has to be done under the scheduler lock to ensure all the', 107] })
  .p('讀的方向有一個對稱的情況沒有直接抄：寫方睡著時，讀方不會從寫方的緩衝區抄，只叫醒他，由他自己放進緩衝區。')
  .p('範例刻意把 6 B 拆成兩次 3 B。第一次寫完時，讀方的單子上 <code>used</code> 是 3、<code>len</code> 是 6，他仍在 <code>data</code> 隊伍裡睡著，<code>pipe_r_ret</code> 還是初始值 0。第二次寫完才湊滿。')
  .conclude('有讀方在等時，寫入直接抄到他的緩衝區，湊滿要求的量才叫醒。', { proof: '輸出 <code>pipe_direct: reader_after_3=0 reader=6:xyzuvw</code>；GDB：寫完 xyz 時 <code>used=0 waiting=1 rbuf=xyz</code>（這個 <code>used</code> 是 pipe 緩衝區裡的位元組數，不是單子上的 <code>used</code>）' })

  .section('不再傳了：讓兩邊都離開', {
    goal: '知道關閉 pipe 時，睡著的人怎麼辦。',
    problem: '寫方不會再有資料了。讀方若還在等滿 <code>len</code> 個位元組，就永遠等不到。要怎麼告訴兩邊結束了？' })
  .code({ file: PIPE, fn: 'void z_impl_k_pipe_close(struct k_pipe *pipe)', from: 'pipe->flags = 0;', to: 'need_resched |= z_sched_wake_all(&pipe->space, 0, NULL);',
    focus: { f: { has: 'pipe->flags = 0;', refs: ['c-1'] }, rd: { has: 'need_resched = z_sched_wake_all(&pipe->data, 0, NULL);', refs: ['c-2'] }, wr: { has: 'need_resched |= z_sched_wake_all(&pipe->space, 0, NULL);', refs: ['c-3'] } } })
  .p(`${r('c-1', '清掉開啟旗標')}，再把 ${r('c-2', '等資料的')}和 ${r('c-3', '等空間的')}全部叫醒。他們回到迴圈，看到已經關閉就離開。之後寫入回傳 <code>-EPIPE</code>。寫到一半睡著的寫方被 close 叫醒時也一樣，即使已經寫進一部分，拿到的仍是 <code>-EPIPE</code>。讀取仍可拿走緩衝區剩下的資料，拿完才回傳 <code>-EPIPE</code>。`, { cite: [PIPE, 'rc = buf.used ? buf.used : -EPIPE;', 268] })
  .fig(tbl('cl', '關閉之後', ['呼叫', '結果'], [
    ['c-1', ['任何 write', '<code>-EPIPE</code>']],
    ['c-2', ['read，緩衝區還有資料', '回傳讀到的數量']],
    ['c-3', ['read，緩衝區空了', '<code>-EPIPE</code>']],
    ['c-4', ['睡著的 read，被 close 叫醒前已收到一部分', '回傳已收到的數量']],
  ]))
  .p('另有 <code>k_pipe_reset</code>：丟掉緩衝區內容，讓正在等的人回傳 <code>-ECANCELED</code>，pipe 本身保持開啟，可以繼續用。')
  .conclude('close 叫醒所有人並禁止再寫，剩下的資料仍可讀完。', { proof: '在範例的暫存副本尾端放 3 B、呼叫 <code>k_pipe_close</code>，再 write 1 次、read 2 次，輸出 <code>close: write=-32 read=3 read=-32</code>（<code>-EPIPE</code> 是 -32）' })

  .verify('<p>兩行輸出：</p>', { fig: tbl('v', '序列埠輸出', ['輸出', '說明'], [
    ['v1', ['<code>pipe: … read=5:ABCDE writer=12 read=7:FGHIJKL</code>', '分批寫、分批讀，順序不變']],
    ['v2', ['<code>pipe_direct: reader_after_3=0 reader=6:xyzuvw</code>', '兩次寫湊成一次讀']],
  ]) })
  .next('最後一種物件 mailbox 把這個想法推到底：<b>完全沒有中間緩衝區</b>，先配對送收雙方，收的人開口才搬。')
  .emit();
