// 第 5 回：condition variable
const { chapter, r, tbl, APP, CV, MUT } = require('./lib.js');

// 圖：座標畫的圖，規則在 tools/figure-brief.md
const T = (x, y, label, o = {}) => ({ shape: 'text', x, y, label, ...o });
const SM = { size: 14 }, LS = { anchor: 'start', size: 14 };
const LIFE = { type: 'anim', id: 'life', title: '睡著時把鎖讓出來，別人才改得了旗標',
  alt: 't_mid 拿著 cv_mutex 檢查 cv_ready，是 0。它放開鎖，睡進 cv 的隊伍。main 拿到鎖，把旗標改成 1，叫醒 t_mid，再解鎖。t_mid 重新拿到鎖，再檢查一次，是 1，往下走',
  width: 390, height: 318,
  legend: '範例有兩個等待者，圖中只畫 t_mid。先後依範例和原始碼，沒有量時間。',
  items: {
    m: { shape: 'box', x: 110, y: 38, w: 150, h: 50, label: 't_mid', sub: 'cv_mutex 的主人', tone: 'accent' }, f: { shape: 'box', x: 290, y: 38, w: 150, h: 50, label: '0', sub: 'cv_ready' },
    q: { shape: 'box', x: 110, y: 266, w: 184, h: 84 }, qt: T(18, 212, 'cv 的隊伍', LS), none: T(110, 266, '沒有人', SM),
    mid: { shape: 'box', x: 110, y: 148, w: 130, h: 50, label: 't_mid', sub: '檢查旗標' }, main: { shape: 'box', x: 290, y: 148, w: 130, h: 50, label: 'main', sub: '還沒來' },
  }, edges: { h1: { from: 'mid', to: 'm', label: '拿著鎖' }, h2: { from: 'main', to: 'm', label: '拿著鎖' }, w: { from: 'main', to: 'f', label: '改成 1' }, r: { from: 'mid', to: 'f', label: '看' } },
  hidden: ['h2', 'w', 'r'],
  steps: [
    { say: 't_mid 拿著鎖，看到 cv_ready 是 0，條件還沒成立。', hot: ['f'] },
    { say: '它呼叫 k_condvar_wait：放開鎖，同時睡進 cv 的隊伍。鎖現在沒有主人。', hide: ['h1', 'none'], set: { mid: { y: 266, sub: '睡著', tone: 'warn' }, m: { label: '沒有人', tone: 'plain' } }, hot: ['mid', 'm'] },
    { say: '因為鎖是空的，main 才拿得到。', show: ['h2'], set: { main: { sub: '要通知' }, m: { label: 'main', tone: 'accent' } }, hot: ['m'] },
    { say: 'main 拿著鎖，把 cv_ready 改成 1。', show: ['w'], set: { f: { label: '1', tone: 'ok' } }, hot: ['f'] },
    { say: 'main 通知 cv，t_mid 被叫醒。但鎖還在 main 手上，t_mid 還不能往下走。', hide: ['w'], show: ['none'], set: { mid: { y: 148, sub: '醒了，沒有鎖', tone: 'plain' } }, hot: ['mid'] },
    { say: 'main 解鎖。鎖又空了。', hide: ['h2'], set: { m: { label: '沒有人', tone: 'plain' }, main: { sub: '通知完了' } }, hot: ['m'] },
    { say: 't_mid 還在 wait 裡面。它先重新拿到鎖，wait 才會返回。', show: ['h1'], set: { m: { label: 't_mid', tone: 'accent' }, mid: { sub: '重新上鎖' } }, hot: ['m'] },
    { say: '回到 while，再看一次旗標。這次是 1，才往下做。', show: ['r'], set: { mid: { sub: '再檢查一次' } }, hot: ['f'] },
  ] };
const GAP = { type: 'timeline', id: 'gap', title: 'mutex 先放開了，但通知的人要等你排好隊才進得來',
  alt: 't_mid 依序拿 condvar_lock、解開 mutex、排進隊伍、換人。condvar_lock 從頭拿到換人為止，所以 mutex 放開之後，通知的人還是進不來，直到換人',
  width: 390, height: 262,
  legend: '橫軸是時間，不按比例。先後依原始碼，沒有量時間。單核上「拿著 condvar_lock」就是中斷關著。',
  items: {
    v: { shape: 'vline', x: 304, y: 136, h: 236, tone: 'mute' },
    t0: T(10, 14, 't_mid 做的事', LS), a1: { shape: 'bar', x: 10, y: 42, w: 110, h: 28, label: '拿 spinlock' }, a2: { shape: 'bar', x: 120, y: 42, w: 92, h: 28, label: '解 mutex' }, a3: { shape: 'bar', x: 212, y: 42, w: 92, h: 28, label: '排進隊伍' }, a4: { shape: 'bar', x: 304, y: 42, w: 76, h: 28, label: '換人' },
    t1: T(10, 76, 'cv_mutex', LS), m1: { shape: 'bar', x: 10, y: 102, w: 202, h: 28, tone: 'accent', label: 't_mid 拿著' }, m2: { shape: 'bar', x: 212, y: 102, w: 168, h: 28, label: '沒有主人' },
    t2: T(10, 136, 'condvar_lock（spinlock）', LS), s1: { shape: 'bar', x: 120, y: 162, w: 184, h: 28, tone: 'accent', label: 't_mid 拿著' }, s2: { shape: 'bar', x: 304, y: 162, w: 76, h: 28, label: '放開' },
    t3: T(10, 196, '通知的人', LS), n1: { shape: 'bar', x: 120, y: 222, w: 184, h: 28, tone: 'warn', label: '進不來' }, n2: { shape: 'bar', x: 304, y: 222, w: 76, h: 28, tone: 'ok', label: '找得到你' },
  }, edges: {}, hot: ['s1'] };
const EARLY = { type: 'timeline', id: 'early', title: '太早通知：semaphore 記得住，condvar 記不住',
  alt: '上半：先 give，count 變 1，之後 take 立刻成功。下半：先 signal，隊伍是空的，什麼都沒留下，之後 main 等滿 20 毫秒，拿到 -11',
  width: 390, height: 270,
  legend: '橫軸是時間，不按比例。上半是第 1 回的規則，下半是範例的輸出。',
  items: {
    v1: { shape: 'vline', x: 90, y: 140, h: 220, tone: 'mute' }, v2: { shape: 'vline', x: 210, y: 140, h: 220, tone: 'mute' },
    t1: T(90, 16, '先通知', SM), t2: T(210, 16, '後來才等', SM),
    h1: T(8, 48, 'semaphore', LS), g: { shape: 'bar', x: 90, y: 78, w: 120, h: 30, tone: 'ok', label: 'count = 1' }, k: { shape: 'bar', x: 210, y: 78, w: 100, h: 30, tone: 'ok', label: '立刻拿到' }, l1: T(8, 78, 'give', LS),
    h2: T(8, 146, 'condvar', LS), sg: { shape: 'bar', x: 90, y: 176, w: 120, h: 30, tone: 'mute', label: '什麼都沒留' }, l2: T(8, 176, 'signal', LS),
    wt: { shape: 'bar', x: 210, y: 176, w: 110, h: 30, tone: 'warn', label: '等滿 20 ms' }, ret: { shape: 'bar', x: 320, y: 176, w: 60, h: 30, tone: 'red', label: '-11' },
    n: T(220, 226, '返回前，鎖會重新拿到', LS),
  }, edges: {}, hot: ['sg'] };

chapter(5)
  .recall('前四回的 semaphore 和 mutex 都是「拿到就能走」。有時候拿到鎖之後，才發現要等的<b>條件</b>還沒成立。')
  .section('拿著鎖發現條件不成立', {
    goal: '看懂等待條件的固定寫法。',
    problem: '兩個執行緒要等旗標 <code>cv_ready</code> 變成 1。旗標由 mutex 保護。如果拿著鎖睡覺，改旗標的人拿不到鎖，永遠改不了。要怎麼等？' })
  .code({ file: APP, fn: 'static void cv_waiter(void *p1, void *p2, void *p3)', title: '等待的一方',
    focus: { lk: { has: 'k_mutex_lock(&cv_mutex, K_FOREVER);', refs: ['life-m'] }, wh: { has: 'while (!cv_ready) {', refs: ['life-f'] }, wt: { has: 'k_condvar_wait(&cv, &cv_mutex, K_FOREVER);', refs: ['life-mid', 'life-q'] } } })
  .p('<b>condition variable</b>（簡稱 condvar）是一個「等通知」的地方。它自己不記任何條件，條件是你的變數。<code>k_condvar_wait</code> 的約定是：呼叫時你拿著鎖；睡覺期間鎖是放開的；回來時鎖又是你的。這個約定的前提是你只鎖了一層。<code>k_condvar_wait</code> 只呼叫一次 <code>k_mutex_unlock</code>；重複上鎖時只會讓層數減 1，你會拿著鎖睡著，通知的人拿不到鎖。')
  .p('跟著 t_mid 走一趟。每一步都先看左上角：現在鎖在誰手上？')
  .fig(LIFE)
  .p('如果第 2 步沒有放開鎖，第 3 步的 main 就進不來，旗標永遠是 0。')
  .p('用 <code>while</code> 而不是 <code>if</code>：醒來只代表「有人通知過」，不代表條件現在成立。可能有另一個人比你先拿到鎖，又把條件改掉了。')
  .aside('像在餐廳櫃台領號後坐下：你把櫃台前的位置讓出來，叫號時回到櫃台，再確認餐點是不是真的好了。', { kind: 'analogy', limit: '餐廳叫號會記在螢幕上，晚到也看得到；condvar 不記錄通知，沒在等的人就是錯過。' })
  .p('為什麼不乾脆輪詢，一直「上鎖、看一眼、解鎖」？那樣等的人一直佔著 CPU，比它不重要的通知方可能永遠排不到，旗標永遠不會變。睡在 condvar 上的執行緒不在 ready queue，不花任何 CPU 時間。')
  .p('通知方的寫法是對稱的：先上同一把 mutex，改旗標，再 signal 或 broadcast，最後解鎖。改旗標一定要在鎖裡做，否則等待方可能正好在「檢查完、還沒睡」時看漏了這次修改。')
  .p('範例裡有兩個這樣的等待者，優先級 5 和 6。它們依序上鎖、看到旗標是 0、呼叫 wait。第一個 wait 會放開鎖，第二個才進得去。所以同一把 mutex 可以同時有好幾個「睡在 condvar 上」的人，而鎖本身是空的。')
  .conclude('等條件的寫法是：上鎖、while 檢查、wait、解鎖。', { proof: 'GDB 停在 broadcast 時，兩個等待者都在 <code>cv</code> 的隊伍裡：<code>head is mid=1 next is low=1</code>（<code>verify/ch08-cvev.gdb</code>）' })

  .section('放鎖和睡覺之間不能有空檔', {
    goal: '看懂 k_condvar_wait 怎麼做到「放鎖」和「睡著」連在一起。',
    problem: '如果先解鎖、再睡覺，通知的人可能剛好在中間拿到鎖、改旗標、發出通知。那時你還沒睡，通知就落空了。' })
  .code({ file: CV, fn: 'int z_impl_k_condvar_wait(struct k_condvar *condvar, struct k_mutex *mutex,', from: 'key = k_spin_lock(&condvar_lock);', to: 'k_mutex_lock(mutex, K_FOREVER);',
    skip: [['/*', '*/', 128]],
    focus: {
      lk: { has: 'key = k_spin_lock(&condvar_lock);', refs: ['gap-s1'] },
      ul: { has: 'k_mutex_unlock(mutex);', refs: ['gap-a2', 'gap-m2'] },
      pd: { has: 'ret = z_pend_curr(&condvar_lock, key, &condvar->wait_q, timeout);', refs: ['gap-a3', 'gap-a4'] },
      re: { has: 'k_mutex_lock(mutex, K_FOREVER);' },
    } })
  .p(`${r('gap-s1', '先拿 condvar 自己的 spinlock')}（中斷關掉），${r('gap-a2', '再解開你的 mutex')}，${r('gap-a3', '帶著 spinlock 睡著')}。通知的一方也要先拿同一把 spinlock 才能叫人，所以它最早也要等你排進隊伍。這就是上一章 <code>z_pend_curr</code> 的交接手法。`)
  .p('解開 mutex 時如果有更重要的人在等，不是會換人嗎？不會在這裡換：<code>k_mutex_unlock</code> 內部的 <code>z_reschedule</code> 看到中斷本來就關著，就不切換。', { cite: [MUT, 'z_reschedule(&mutex_lock, key);', 503] })
  .p('mutex 比較早放開，spinlock 比較晚放開。看最下面一列，通知的人是被哪一把擋住的：')
  .fig(GAP)
  .p('擋住他的是 spinlock。等他進得來的時候，你已經在隊伍裡了。')
  .p('回來時一定持有 mutex，逾時也一樣。原始碼在 <code>z_pend_curr</code> 之後無條件呼叫 <code>k_mutex_lock(mutex, K_FOREVER)</code>，所以呼叫端的解鎖程式不必分兩種寫法。代價是：就算 timeout 很短，重新拿鎖仍可能等更久。')
  .conclude('spinlock 蓋住「解 mutex」到「排進隊伍」，通知不會落在兩者之間。', { proof: '輸出 <code>condvar: unlocked_while_waiting=1 …</code>：等待期間 mutex 沒有主人' })

  .section('叫醒一個，或叫醒全部', {
    goal: '分清楚 signal 和 broadcast。',
    problem: '有兩個人在等。條件成立時，可能只夠一個人用，也可能大家都能走。' })
  .code({ file: CV, fn: 'int z_impl_k_condvar_signal(struct k_condvar *condvar)', focus: { w: { has: 'if (z_sched_wake(&condvar->wait_q, 0, NULL)) {', refs: ['b-1'] }, z: { has: 'return 0;', refs: ['b-1'] } } })
  .code({ file: CV, fn: 'int z_impl_k_condvar_broadcast(struct k_condvar *condvar)', focus: { w: { has: 'while (z_sched_wake(&condvar->wait_q, 0, NULL)) {', refs: ['b-2'] }, n: { has: 'return woken;', refs: ['b-2'] } } })
  .fig(tbl('sig', '兩個函式的差別', ['函式', '叫醒', '回傳值'], [
    ['b-1', ['<code>k_condvar_signal</code>', '排頭 1 個', '固定 0'], 'hot'],
    ['b-2', ['<code>k_condvar_broadcast</code>', '全部', '叫醒的人數'], 'ok'],
  ]))
  .p('被叫醒的人還要回去搶 mutex。broadcast 叫醒 2 人時，它們一個一個拿到鎖、檢查條件。')
  .p('選哪一個？如果任何一個等待者都能處理這次的條件，例如佇列多了一件工作，用 signal。如果條件改變後可能有好幾個人能走，或每個人等的條件不同，用 broadcast，讓大家自己檢查。多叫醒只是浪費時間，少叫醒則可能有人永遠睡著。')
  .conclude('signal 叫醒一個並回傳 0；broadcast 全部叫醒並回傳人數。', { proof: '輸出 <code>woken=2 done=2</code>' })

  .section('沒人在等的通知不會留下來', {
    goal: '看到太早的 signal 直接消失。',
    problem: '如果通知方先發通知，等待方後來才去等，會怎樣？' })
  .code({ file: APP, fn: 'void ipc_condvar_demo(void)', from: 'k_condvar_signal(&cv);', to: 'bool mine = cv_mutex.owner == k_current_get();', title: '範例：先通知，再等 20 ms',
    focus: { sg: { has: 'k_condvar_signal(&cv);', refs: ['early-sg'] }, wt: { has: 'int ret = k_condvar_wait(&cv, &cv_mutex, K_MSEC(20));', refs: ['early-wt'] } } })
  .p(`${r('early-sg', 'signal 時隊伍是空的')}，<code>z_sched_wake</code> 找不到人，什麼都沒記。semaphore 會把它記在 <code>count</code>，condvar 沒有這種欄位。所以${r('early-wt', '後面的 wait 只能等到逾時')}。真正的狀態要記在你自己的變數裡，也就是前面的 <code>cv_ready</code>。`)
  .p('把同樣的順序用在 semaphore 上，差別就很明顯：')
  .fig(EARLY)
  .p('逾時回來時 mutex 一樣會重新拿到。另外，如果 timeout 是 <code>K_NO_WAIT</code>，函式一開頭就回傳 <code>-EAGAIN</code>，完全不碰 mutex。', { cite: [CV, 'if (unlikely(K_TIMEOUT_EQ(timeout, K_NO_WAIT))) {', 113] })
  .p('和 semaphore 對照最清楚：<code>k_sem_give</code> 沒人等時把名額存進 <code>count</code>，之後的 take 立刻成功；<code>k_condvar_signal</code> 沒人等時什麼都不留。要「先通知、後等待也有效」，就得自己用變數記下來，或改用 semaphore 或 event。')
  .conclude('condvar 沒有記憶：沒人在等時的通知消失，wait 逾時後仍持有 mutex。', { proof: '輸出 <code>condvar_early_signal: ret=-11 owner_is_me=1</code>' })

  .verify('<p>B11 的兩行輸出對應本回的四件事：</p>', { fig: tbl('v', '序列埠輸出', ['輸出', '說明'], [
    ['v1', ['<code>unlocked_while_waiting=1 woken=2 done=2</code>', '睡覺時不佔鎖；broadcast 叫醒全部']],
    ['v2', ['<code>ret=-11 owner_is_me=1</code>', '通知不保留；回來時鎖仍是自己的']],
  ]) })
  .next('condvar 一次只等「一件事」。如果一個執行緒要等好幾件事，其中任一件或全部發生，怎麼辦？')
  .emit();
