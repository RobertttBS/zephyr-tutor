// 第 4 回：放鎖後退回多少
const { chapter, r, tbl, APP, MUT } = require('./lib.js');

// 圖：座標畫的圖，規則在 tools/figure-brief.md
const T = (x, y, label, o = {}) => ({ shape: 'text', x, y, label, ...o });
const SM = { size: 14 }, LS = { anchor: 'start', size: 14 };
const REC = { type: 'tree', id: 'rec', title: '一個數字記原本多重要，一條串列記手上有哪些鎖',
  alt: 't_low 裡有兩筆紀錄。orig_prio 是 8。held_mutexes 指向 mutex_a，mutex_a 的 held_node 指向 mutex_b，後面沒有了',
  width: 390, height: 238,
  legend: '這時還沒有人來等。串列順序就是上鎖的順序，8 和串列頭尾是 GDB 讀到的值。',
  items: {
    t: { shape: 'box', x: 195, y: 70, w: 374, h: 88 }, tt: T(10, 14, 't_low（執行緒的紀錄）', LS),
    held: { shape: 'box', x: 96, y: 70, w: 150, h: 50, label: 'held_mutexes', sub: '手上的鎖，從這開始' },
    orig: { shape: 'box', x: 294, y: 70, w: 150, h: 50, label: '8', sub: 'orig_prio', tone: 'accent' },
    a: { shape: 'box', x: 96, y: 196, w: 116, h: 50, label: 'mutex_a', sub: '先拿到' }, b: { shape: 'box', x: 312, y: 196, w: 116, h: 50, label: 'mutex_b', sub: '後拿到' },
  }, edges: { h: { from: 'held', to: 'a' }, n: { from: 'a', to: 'b', label: 'held_node' } }, hot: ['orig'] };
const CALC = { type: 'anim', id: 'calc', title: '每放一把鎖，就從 8 開始重新算一次',
  alt: 'low 拿著 a 和 b，high 在等 a，mid 在等 b，low 是 4。放掉 a 後，從 8 算起，b 的排頭是 6，所以退到 6。放掉 b 後沒有排頭可看，退回 8',
  width: 390, height: 312,
  legend: '4、6、8 是範例的輸出，每次計算裡的先後依原始碼。數字越小越重要。',
  items: {
    h: { shape: 'box', x: 195, y: 100, w: 374, h: 148 }, ht: T(10, 14, 'low 手上的鎖，和正在等的人', LS),
    a: { shape: 'box', x: 105, y: 58, w: 140, h: 40, label: 'mutex_a' }, b: { shape: 'box', x: 285, y: 58, w: 140, h: 40, label: 'mutex_b' },
    wa: { shape: 'box', x: 105, y: 142, w: 140, h: 48, label: 'high（4）', sub: 'a 的排頭', tone: 'warn' }, wb: { shape: 'box', x: 285, y: 142, w: 140, h: 48, label: 'mid（6）', sub: 'b 的排頭', tone: 'warn' },
    ct: T(10, 206, '重新算：底值和排頭比，數字小的贏', LS),
    base: { shape: 'box', x: 68, y: 262, w: 112, h: 54, label: '8', sub: '底值 orig_prio' }, scan: { shape: 'box', x: 195, y: 262, w: 112, h: 54, label: '？', sub: '剩下的排頭' }, res: { shape: 'box', x: 322, y: 262, w: 112, h: 54, label: '4', sub: 'low 現在', tone: 'accent' },
  }, edges: { ea: { from: 'wa', to: 'a', label: '等' }, eb: { from: 'wb', to: 'b', label: '等' } }, hidden: ['base', 'scan', 'ct'],
  steps: [
    { say: 'low 手上有兩把鎖。因為 high 在等 a，low 現在借到 4。', hot: ['res'] },
    { say: 'low 要放掉 a。先把 a 從串列拿掉，high 就不再列入計算。', hide: ['ea'], set: { a: { tone: 'mute' }, wa: { tone: 'mute', sub: '不算了' } }, hot: ['a'] },
    { say: '從原本的 8 算起，先假設 low 回到原本的重要程度。', show: ['base', 'ct'], hot: ['base'] },
    { say: '再看剩下的鎖：b 的排頭是 mid，它是 6。', show: ['scan'], set: { scan: { label: '6' } }, hot: ['wb', 'scan'] },
    { say: '6 比 8 重要，所以 low 是 6。只退一半，因為 mid 還在等 b。', set: { res: { label: '6' } }, hot: ['res'] },
    { say: 'a 交給 high，high 先跑完、離開。輪回 low 時，它手上只剩 b。', hide: ['a', 'wa'], hot: ['b'] },
    { say: 'low 接著放掉 b。b 也從串列拿掉，手上沒有鎖了。', hide: ['eb'], set: { b: { tone: 'mute' }, wb: { tone: 'mute', sub: '不算了' }, scan: { label: '？' } }, hot: ['b'] },
    { say: '沒有剩下的鎖，也就沒有排頭可比。只剩底值，low 回到 8。', set: { scan: { label: '沒有' }, res: { label: '8' } }, hot: ['base', 'res'] },
  ] };
const TO = { type: 'timeline', id: 'to', title: 'high 走了，low 還多借用了一小段',
  alt: 'high 等鎖時 low 借到 4。20 毫秒到，計時器把 high 叫醒，但 high 還沒跑，low 還是 4。輪到 high 跑，它做收尾，low 才退回 8',
  width: 390, height: 246,
  legend: '橫軸是時間，不按比例。4 和 8 是 GDB 讀到的值，先後依原始碼；② 到 ③ 有多長沒有量。main 省略。',
  items: {
    v1: { shape: 'vline', x: 96, y: 114, h: 166, tone: 'mute' }, v2: { shape: 'vline', x: 220, y: 114, h: 166, tone: 'mute' }, v3: { shape: 'vline', x: 302, y: 114, h: 166, tone: 'mute' },
    t1: T(96, 18, '① 睡著', SM), t2: T(206, 18, '② 時間到', SM), t3: T(314, 18, '③ 輪到 high', SM),
    a: T(8, 58, 'high', LS), hw: { shape: 'bar', x: 96, y: 58, w: 124, h: 30, tone: 'warn', label: '等鎖 20 ms' }, hr: { shape: 'bar', x: 220, y: 58, w: 82, h: 30, label: '沒輪到' }, hc: { shape: 'bar', x: 302, y: 58, w: 46, h: 30, tone: 'accent', label: '收尾' },
    b: T(8, 110, 'low', LS), l1: { shape: 'bar', x: 96, y: 110, w: 206, h: 30, tone: 'accent', label: '跑，還拿著鎖' }, l2: { shape: 'bar', x: 348, y: 110, w: 34, h: 30, tone: 'accent', label: '跑' },
    c: T(8, 188, 'low 優先級', LS), p1: { shape: 'bar', x: 96, y: 188, w: 124, h: 30, label: '4：high 在等' }, p2: { shape: 'bar', x: 220, y: 188, w: 104, h: 30, tone: 'red', label: '4：沒人等了' }, p3: { shape: 'bar', x: 324, y: 188, w: 58, h: 30, tone: 'ok', label: '8' },
    n: T(272, 226, '多借用的一段', { size: 14, tone: 'red' }),
  }, edges: {}, hot: ['p2'] };

chapter(4)
  .recall('上回 high 睡著前把 low 從 8 提高到 4。這個提高是借來的，要知道什麼時候還。')
  .section('記下原本的優先級和手上所有的鎖', {
    goal: '知道 low 上鎖時留下了哪兩筆紀錄。',
    problem: '要退回原本的值，得先記住原本是多少。而且 low 可能同時拿好幾把鎖，每一把都可能有人在等。只記一個數字夠嗎？' })
  .code({ file: MUT, fn: 'int z_impl_k_mutex_lock(struct k_mutex *mutex, k_timeout_t timeout)',
    from: 'if (mutex->lock_count == 1U) {', to: 'sys_slist_append(&_current->held_mutexes, &mutex->held_node);',
    focus: { o: { has: '_current->orig_prio = _current->base.prio;', refs: ['rec-orig'] }, a: { has: 'sys_slist_append(&_current->held_mutexes, &mutex->held_node);', refs: ['rec-a', 'rec-b'] } } })
  .p(`${r('rec-orig', '<code>orig_prio</code>')} 只在手上<b>沒有任何鎖</b>時記一次，所以拿第二把鎖時不會把借來的高優先級誤當成原本的值。每拿一把鎖，就把它的 <code>held_node</code> 掛到執行緒的 <code>held_mutexes</code> 串列上。`)
  .code({ file: APP, fn: 'static void two_low_entry(void *p1, void *p2, void *p3)', title: '範例：low 拿兩把鎖，分兩次放' })
  .p('low 拿到 a、再拿到 b 之後，身上的紀錄長這樣：')
  .fig(REC)
  .p('核心從 <code>held_mutexes</code> 出發，就能找到 low 手上每一把鎖。下一節重新計算時會用到。')
  .p('接著 mid（6）來等 b，之後 high（4）來等 a。照上一回的規則，low 先被提高到 6，再提高到 4。')
  .p('為什麼不在每把鎖上記「我借了多少」，放開時扣回去？因為借出的值會互相重疊：先借到 6，又借到 4，中間任何一個等待者都可能逾時離開。扣來扣去很容易算錯，不如每次<b>從原本的值重新算一次</b>，結果永遠只由「現在誰還在等」決定。')
  .aside('像值班表：你本來是一般人員，手上每多一件別人在等的急件，就暫時用那件急件的緊急程度做事。交掉一件之後，看手上剩下的件裡最急的是哪一件。', { kind: 'analogy', limit: '人可以自己決定先做哪件；low 只能照著執行到各個 unlock 那一行，順序由程式寫死。' })

  .conclude('每個執行緒記住原本的優先級，以及一串目前拿著的鎖。', { proof: 'GDB：<code>prio=4 orig=8 held a,b=1,1 head a is high=1 head b is mid=1</code>（<code>verify/ch08-restore.gdb</code>）' })

  .section('放掉一把鎖後重新算一次', {
    goal: '看到 low 放掉 a 後退到 6，放掉 b 後退到 8。',
    problem: 'low 放掉 a 時，不能直接退回 8，因為 mid 還在等 b。要怎麼算出「現在應該是多少」？' })
  .code({ file: MUT, fn: 'int z_impl_k_mutex_unlock(struct k_mutex *mutex)', from: 'sys_slist_find_and_remove(&_current->held_mutexes, &mutex->held_node);', to: 'adjust_owner_prio(mutex, new_prio);', skip: [['/*', '*/', 458]],
    focus: {
      rm: { has: 'sys_slist_find_and_remove(&_current->held_mutexes, &mutex->held_node);', refs: ['calc-a'] },
      diff: { has: 'if (_current->base.prio != _current->orig_prio) {' },
      calc: { has: 'int32_t new_prio = held_mutexes_highest_waiter_prio(', refs: ['calc-base', 'calc-scan'] },
      set: { has: 'adjust_owner_prio(mutex, new_prio);', refs: ['calc-res'] },
    } })
  .p(`順序是：${r('calc-a', '先把放掉的鎖從串列拿掉')}，再${r('calc-wb', '掃剩下的鎖')}，最後${r('calc-res', '套用結果')}。優先級沒被借過（等於 <code>orig_prio</code>）就什麼都不用算。`)
  .code({ file: MUT, fn: 'static int32_t held_mutexes_highest_waiter_prio(struct k_thread *thread,',
    focus: {
      st: { has: 'int32_t prio = floor_prio;', refs: ['calc-base'] },
      hd: { has: 'struct k_thread *waiter = z_waitq_head_locked(&m->wait_q);', refs: ['calc-wb', 'calc-scan'] },
      best: { has: 'prio = wprio;', refs: ['calc-scan'] },
    } })
  .p(`從 ${r('calc-base', '原本的值')} 當底，走訪每一把還拿著的鎖，看${r('calc-wb', '排頭等待者')}。wait queue 依優先級排序，排頭就是那把鎖最重要的等待者。取${r('calc-res', '全部之中最重要的')}。`)
  .p('範例裡 low 先放 a，再放 b。看最下面三格，同一個算法做兩次：')
  .fig(CALC)
  .p('算出新值後，<code>adjust_owner_prio</code> 和提高時是同一個函式：它把 low 從 ready queue 拿出來、改值、放回。名字裡的 owner 指的是「這把鎖目前記錄的主人」，此時 <code>mutex->owner</code> 還是 low，要到下一步才換人。這一回的兩次解鎖，第一次退到 6、第二次退到 8，都走這段程式。')
  .p('順序還有一個細節：優先級是在<b>交出鎖之前</b>調整的。因為中斷此時關著，即使 low 變得比別人不重要，也要等整個 unlock 做完，最後的 <code>z_reschedule</code> 才會換人。')
  .conclude('解鎖時以原本的優先級為底，取剩下每把鎖排頭中最重要的值。', { proof: '輸出 <code>pi_two: both=4 after_a=6 after_b=8</code>' })

  .section('等的人放棄時，也要收回借出的優先級', {
    goal: '看到 high 逾時之後，low 從 4 退回 8。',
    problem: 'high 只肯等 20 ms。時間到了 low 還沒放鎖，high 走了。low 身上借來的 4 已經沒有理由存在，誰負責收回？' })
  .code({ file: MUT, fn: 'int z_impl_k_mutex_lock(struct k_mutex *mutex, k_timeout_t timeout)',
    from: 'LOG_DBG("%p timeout on mutex %p", _current, mutex);', to: 'return -EAGAIN;', skip: [['/*', '*/', 361], ['/*', '*/', 367], ['/*', '*/', 372]],
    toNear: 393,
    focus: {
      clr: { has: '_current->mutex_pended_on = NULL;', refs: ['to-hc'], near: 365 },
      calc: { has: 'int32_t new_prio = held_mutexes_highest_waiter_prio(', refs: ['to-hc'] },
      adj: { has: 'resched = adjust_owner_prio(mutex, new_prio) || resched;', refs: ['to-p3'] },
    } })
  .p(`這段在 <code>z_pend_curr</code> 回傳非 0 之後執行，也就是<b>由逾時的那個執行緒自己</b>收尾。它${r('to-hc', '清掉自己的等待紀錄')}，用同一個函式${r('to-hc', '重新計算主人的值')}，再${r('to-p3', '套用')}，最後回傳 <code>-EAGAIN</code>。`)
  .p('時間到的那一刻，low 的優先級還沒有變。找一找，要等到哪一刻它才退回 8：')
  .fig(TO)
  .p('② 到 ③ 之間，high 已經醒了，但 low 正在跑，而且現在和它一樣是 4。一樣重要的人不能搶，high 要等 low 的時間片用完（Ch5 第 6 回）才輪得到。', { cite: ['zephyr/kernel/timeslicing.c', 'move_current_to_end_of_prio_q();', 199] })
  .aside('因為收尾在 high 被叫醒、真正跑起來之後才做，low 會多借用一小段時間。原始碼開頭的「Known limitations」還列了另一點：多層等待鏈逾時時，只調整直接的主人，更深層的主人要等它放鎖才退回。', { title: '已知限制' })
  .p('寫程式時也要注意：帶逾時的 <code>k_mutex_lock</code> 一定要檢查回傳值。回傳 <code>-EAGAIN</code> 代表你沒有拿到鎖，不能碰受保護的資料，也不能呼叫 unlock。')
  .code({ file: APP, fn: 'static void to_high_entry(void *p1, void *p2, void *p3)', title: '範例：只等 20 ms' })
  .conclude('等待者逾時後，自己重新計算主人的優先級。', { proof: '輸出 <code>pi_timeout: ret=-11 low_prio=4 then 8</code>；GDB：<code>timeout woke: low prio=4</code> → <code>timeout returned: low prio=8</code>' })

  .section('認識兩個收不乾淨的情況', {
    goal: '知道優先級繼承在哪些情況下會暫時不準。',
    problem: '前面兩條路徑（解鎖、逾時）都會重新計算。但逾時的收尾要等被叫醒的人實際跑起來，而且只處理一層。這會造成什麼現象？' })
  .p('核心原始碼的檔頭把它列為已知限制。第一，<b>逾時後的降級是延後的</b>：計時器中斷只把等待者叫醒，主人的優先級要等那個執行緒跑到收尾程式才改。第二，<b>降級不沿著鏈傳遞</b>：A 等 B 手上的鎖、B 又在等 C 手上的鎖時，A 逾時只重新計算 B，C 會維持偏高，直到它自己放鎖。', { cite: [MUT, 'Deferred priority drop on timeout', 32] })
  .fig(tbl('lim', '兩個限制的影響', ['情況', '暫時的現象', '何時恢復'], [
    ['q-1', ['逾時降級延後', '主人多借用一小段時間', '逾時的執行緒跑起來後']],
    ['q-2', ['多層鏈逾時', '更深層的主人維持偏高', '它解鎖時']],
  ], '兩者都只是「偏高太久」，不會讓主人被降得太低。'))
  .p('原始碼註解說明為什麼不在計時器中斷裡處理：單核時中斷處理函式去拿 <code>mutex_lock</code> 並不安全。', { cite: [MUT, 'level. The owner may run at a slightly higher priority than it should for', 35] })
  .conclude('逾時的降級由等待者自己延後完成，而且只調整直接的主人。', { proof: 'GDB：<code>timeout woke: low prio=4 head is empty=1</code>，等待者已經離開隊伍，low 仍是 4。多層鏈的情況未確認：可仿照範例加第三個執行緒和第二把鎖來量' })

  .verify('<p>兩個情節的結果：</p>', { fig: tbl('v', 'B11 的輸出', ['情節', 'low 的優先級變化'], [
    ['v1', ['兩把鎖依序解開', '4 → 6 → 8']],
    ['v2', ['唯一的等待者逾時', '4 → 8']],
  ]) })
  .next('鎖講完了。接下來換一個問題：拿著鎖時發現<b>條件還不成立</b>，要怎麼放開鎖去睡，又不漏掉通知？')
  .emit();
