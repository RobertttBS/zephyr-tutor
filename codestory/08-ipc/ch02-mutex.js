// 第 2 回：mutex 的主人
const { chapter, r, tbl, APP, H, MUT } = require('./lib.js');

// 圖：座標畫的圖，規則在 tools/figure-brief.md
const T = (x, y, label, o = {}) => ({ shape: 'text', x, y, label, ...o });
const SM = { size: 14 }, LS = { anchor: 'start', size: 14 };
const LV = { type: 'timeline', id: 'lv', title: '內層解開，外層還鎖著；兩層都解，鎖才換人',
  alt: 'main 鎖兩次，lock_count 從 1 變 2。第一次 unlock 回到 1，鎖還是 main 的，t_mid 繼續等。第二次 unlock 才把鎖交給 t_mid，lock_count 是 1',
  width: 390, height: 262,
  legend: '橫軸是時間，不按比例。owner 和 lock_count 是 GDB 讀到的值，只有第一格的 1 是依原始碼。',
  items: {
    v1: { shape: 'vline', x: 98, y: 144, h: 220, tone: 'mute' }, v2: { shape: 'vline', x: 160, y: 144, h: 220, tone: 'mute' }, v3: { shape: 'vline', x: 236, y: 144, h: 220, tone: 'mute' }, v4: { shape: 'vline', x: 312, y: 144, h: 220, tone: 'mute' },
    t1: T(98, 16, 'lock', SM), t2: T(160, 16, 'lock', SM), t3: T(236, 16, 'unlock', SM), t4: T(312, 16, 'unlock', SM),
    a: T(8, 56, '外層', LS), out: { shape: 'bar', x: 98, y: 56, w: 214, h: 28, tone: 'accent', label: 'main 的第 1 層' },
    b: T(8, 96, '內層', LS), inn: { shape: 'bar', x: 160, y: 96, w: 76, h: 28, tone: 'accent', label: '第 2 層' },
    c: T(8, 142, 'lock_count', LS), c1: { shape: 'bar', x: 98, y: 142, w: 62, h: 28, label: '1' }, c2: { shape: 'bar', x: 160, y: 142, w: 76, h: 28, label: '2' }, c3: { shape: 'bar', x: 236, y: 142, w: 76, h: 28, label: '1' }, c4: { shape: 'bar', x: 312, y: 142, w: 70, h: 28, label: '1' },
    d: T(8, 188, 'owner', LS), o1: { shape: 'bar', x: 98, y: 188, w: 214, h: 28, tone: 'accent', label: 'main' }, o2: { shape: 'bar', x: 312, y: 188, w: 70, h: 28, tone: 'ok', label: 't_mid' },
    e: T(8, 234, 't_mid', LS), w: { shape: 'bar', x: 198, y: 234, w: 114, h: 28, tone: 'warn', label: '睡著等' }, got: { shape: 'bar', x: 312, y: 234, w: 70, h: 28, tone: 'ok', label: '拿到鎖' },
  }, edges: {}, hot: ['c3'] };
const HAND = { type: 'anim', id: 'hand', title: '人還沒醒，鎖已經是他的',
  alt: 'main 解開最後一層：先把 t_mid 從 wait_q 取出，再把 owner 改成 t_mid，然後才放進 ready queue。假設 X 這時來搶，看到有主人，只能排隊',
  width: 390, height: 330,
  legend: '第 5、6 步的 X 是假設的，範例裡沒有。先後依原始碼，沒有量時間。main 沒有畫進 ready queue。',
  items: {
    mx: { shape: 'box', x: 195, y: 72, w: 374, h: 88 }, mxt: T(10, 16, 'own_mutex', LS),
    own: { shape: 'box', x: 110, y: 72, w: 150, h: 50, label: 'main', sub: 'owner', tone: 'accent' }, cnt: { shape: 'box', x: 290, y: 72, w: 130, h: 50, label: '1', sub: 'lock_count' },
    wq: { shape: 'box', x: 97, y: 194, w: 178, h: 80 }, wqt: T(10, 142, 'wait_q', LS),
    rq: { shape: 'box', x: 293, y: 194, w: 178, h: 80 }, rqt: T(206, 142, 'ready queue', LS),
    mid: { shape: 'box', x: 97, y: 194, w: 120, h: 50, label: 't_mid', sub: '睡著', tone: 'warn' },
    X: { shape: 'box', x: 97, y: 292, w: 120, h: 50, label: 'X', sub: '也要這把鎖', tone: 'plain' },
  }, edges: { e: { from: 'X', to: 'wq' } }, hidden: ['X', 'e'],
  steps: [
    { say: 'main 只剩最後一層，準備解開。t_mid 在 wait_q 裡睡著。', hot: ['own'] },
    { say: '先取出排頭 t_mid。中斷關著，現在沒有別人能插進來。', set: { mid: { x: 195, y: 292, sub: '還沒醒' } }, hot: ['mid'] },
    { say: '接著把主人換成 t_mid。它還沒醒，鎖已經是它的。lock_count 維持 1。', set: { own: { label: 't_mid' } }, hot: ['own'] },
    { say: '最後才把 t_mid 放進 ready queue，等著輪到它跑。', set: { mid: { x: 293, y: 194, sub: '能跑，還沒跑', tone: 'ok' } }, hot: ['mid'] },
    { say: '假設 X 搶在 t_mid 之前跑來上鎖。它看到鎖有主人，只能去排隊。', show: ['X', 'e'], hot: ['X'] },
    { say: 'X 睡進 wait_q。主人還是 t_mid，沒有被搶走。', hide: ['e'], set: { X: { y: 194, sub: '睡著', tone: 'warn' } }, hot: ['X'] },
    { say: '輪到 t_mid 跑。k_mutex_lock 回傳 0，鎖早就是它的，直接往下做。', set: { mid: { sub: '正在跑' } }, hot: ['mid'] },
  ] };

chapter(2)
  .recall('上回的 semaphore 只記數量：誰都可以 give，不管他有沒有拿過。')
  .section('記住現在是誰拿著', {
    goal: '知道 mutex 比 semaphore 多了哪兩個欄位。',
    problem: '要保護一段「一次只能一個人做」的程式。如果別人也能幫你解鎖，保護就沒意義了。要檢查「是不是本人」，鎖得記住什麼？' })
  .code({ file: H, fn: 'struct k_mutex {', to: 'sys_snode_t held_node;',
    focus: { w: { has: '_wait_q_t wait_q;', refs: ['m-w'] }, o: { has: 'struct k_thread *owner;', refs: ['m-o'] }, c: { has: 'uint32_t lock_count;', refs: ['m-c'] }, h: { has: 'sys_snode_t held_node;', refs: ['m-h'] } } })
  .p(`<b>mutex</b>（mutual exclusion，互斥）是一把有主人的鎖。${r('m-o', '<code>owner</code>')} 記主人，${r('m-c', '<code>lock_count</code>')} 記主人鎖了幾層。${r('m-h', '<code>held_node</code>')} 是第 4 回才會用到的串列節點。`)
  .fig({ type: 'struct', id: 'mx', name: 'struct k_mutex（B11：20 B）', fields: [
    { id: 'm-w', name: 'wait_q', type: '_wait_q_t', note: '等這把鎖的人' },
    { id: 'm-o', name: 'owner', type: 'struct k_thread *', note: 'NULL 表示沒人拿', cls: 'hot' },
    { id: 'm-c', name: 'lock_count', type: 'uint32_t', note: '重複上鎖的層數' },
    { id: 'm-h', name: 'held_node', type: 'sys_snode_t', note: '掛在主人的「我拿著哪些鎖」串列上', cls: 'dim' },
  ] })
  .p('所有 mutex 共用一把核心內部的 spinlock，名字就叫 <code>mutex_lock</code>。原始碼註解說明理由：處理優先級時要讀寫別的 mutex 的欄位。', { cite: [MUT, 'static struct k_spinlock mutex_lock;', 75] })
  .aside('像只有一把的廁所鑰匙：拿到鑰匙的人進去，出來後交給下一位。', { kind: 'analogy', limit: '真的鑰匙可以被別人撿走歸還；mutex 只接受主人本人解鎖。鑰匙也不會讓拿著它的人走得更快，mutex 會（第 3 回）。' })
  .p('和 semaphore 比一比：兩者都有一條等待隊伍，差別在「自己的資料」。semaphore 記的是「還剩幾個」，mutex 記的是「在誰手上」。有了後者，核心才能檢查解鎖的人、讓同一人重複上鎖，以及知道等待者其實是在等哪一個執行緒。')
  .p('因此 mutex 只能在執行緒裡用。中斷處理函式不是任何執行緒，沒有辦法當主人，原始碼在上鎖和解鎖開頭都用 assert 檢查這件事。assert 是除錯用的檢查，B11 沒有開啟，所以這裡不會替你擋下。', { cite: [MUT, '__ASSERT(!arch_is_in_isr(), "mutexes cannot be used inside ISRs");', 209] })
  .conclude('mutex 是 wait_q 加上 owner 和 lock_count，B11 上共 20 B。', { proof: 'GDB：<code>sizeof(k_mutex)=20</code>（<code>verify/ch08-sem.gdb</code>）' })

  .section('讓主人可以重複上鎖', {
    goal: '看懂 lock 和 unlock 怎麼數層數。',
    problem: '函式 A 上鎖後呼叫函式 B，B 也要同一把鎖。如果 B 只看到「已經有人拿了」就去睡，它等的正是自己，永遠醒不來。' })
  .code({ file: MUT, fn: 'int z_impl_k_mutex_lock(struct k_mutex *mutex, k_timeout_t timeout)',
    from: 'key = k_spin_lock(&mutex_lock);', to: 'mutex->owner = _current;',
    title: '上鎖的快路',
    focus: { cond: { has: 'if (likely((mutex->lock_count == 0U) || (mutex->owner == _current))) {', refs: ['lv-out', 'lv-inn'] }, inc: { has: 'mutex->lock_count++;', refs: ['lv-c1', 'lv-c2'] } } })
  .code({ file: MUT, fn: 'int z_impl_k_mutex_unlock(struct k_mutex *mutex)', from: 'if (mutex->lock_count > 1U) {', to: 'goto k_mutex_unlock_return;',
    title: '解鎖：還有外層就只減 1', focus: { dec: { has: 'mutex->lock_count--;', refs: ['lv-c3'] } } })
  .p('上鎖的條件是「沒人拿」<b>或</b>「拿的人就是我」。兩種情況都只是層數加 1、寫下主人，立刻回傳 0。解鎖時層數大於 1 就只減 1，鎖還是你的。')
  .p('範例裡 main 鎖兩次、解兩次，t_mid 中途來等。先看 lock_count，再看 owner 什麼時候才變：')
  .fig(LV)
  .p('第一次 unlock 只收掉內層，t_mid 還是拿不到。最後的 lock_count 又是 1，但那是新主人 t_mid 的 1，「解開時直接交給排頭」那一節會解釋。')
  .p('每一次 lock 都要對應一次 unlock。少解一次，<code>lock_count</code> 停在 1，其他等的人永遠拿不到。這個計數器沒有上限檢查，正常程式的巢狀深度遠低於它的範圍。')
  .conclude('主人重複上鎖只讓 lock_count 加 1；要解同樣多次才真的放開。', { proof: 'GDB：<code>locked twice: lock_count=2</code>；解一次後 <code>owner is main=1 count=1</code>' })

  .section('擋掉不是主人的解鎖', {
    goal: '看到別人呼叫 unlock 會得到什麼。',
    problem: '另一個執行緒呼叫 <code>k_mutex_unlock</code> 去解一把不屬於它的鎖。核心要怎麼回應？' })
  .code({ file: MUT, fn: 'int z_impl_k_mutex_unlock(struct k_mutex *mutex)', from: 'CHECKIF(mutex->owner == NULL) {', to: 'return -EPERM;',
    focus: { n: { has: 'return -EINVAL;', refs: ['c-1'] }, p: { has: 'CHECKIF(mutex->owner != _current) {', refs: ['c-2'] } } })
  .p('<code>CHECKIF</code> 是 Zephyr 的檢查巨集，B11 的設定下它就是一般的 <code>if</code>。兩種情況都直接回傳錯誤碼，什麼都不改。', { cite: ['zephyr/include/zephyr/sys/check.h', '#define CHECKIF(expr)', 30] })
  .code({ file: APP, fn: 'static void other_entry(void *p1, void *p2, void *p3)', title: '範例：不是主人的執行緒先試著解鎖，再排隊',
    focus: { u: { has: 'other_unlock_ret = k_mutex_unlock(&own_mutex);', refs: ['c-2'] } } })
  .fig(tbl('perm', 'unlock 的檢查', ['情況', '回傳'], [
    ['c-1', ['鎖沒有主人', '<code>-EINVAL</code>']],
    ['c-2', ['主人是別人', '<code>-EPERM</code>（-1）'], 'bad'],
    ['c-3', ['主人是自己', '0'], 'ok'],
  ]))
  .p('這裡回傳錯誤碼，而不是讓系統停下來，所以呼叫端<b>要自己看回傳值</b>。忽略它的話，程式會以為鎖已經放開，實際上沒有。範例的 <code>other_entry</code> 試完之後接著呼叫 <code>k_mutex_lock</code>，因為鎖還在 main 手上，它就排進 <code>wait_q</code> 睡著，下一節看它怎麼被叫醒。')
  .conclude('不是主人的 unlock 回傳 -EPERM，鎖維持原狀。', { proof: '輸出 <code>mutex: … other_unlock=-1 still_mine=1 …</code>' })

  .section('解開時直接交給排頭', {
    goal: '知道最後一層解開時，鎖怎麼換主人。',
    problem: '鎖解開時有人在排隊。如果只把 owner 清成 NULL 再叫醒他，他還沒跑到之前，第三個人可能先把鎖搶走。' })
  .code({ file: MUT, fn: 'int z_impl_k_mutex_unlock(struct k_mutex *mutex)', from: 'LOCK_SCHED_SPINLOCK {', to: 'mutex->lock_count = 0U;',
    skip: [['LOG_DBG("new owner of mutex %p', 'mutex, new_owner, new_owner'], ['/*', '*/', 483]],
    focus: {
      t: { has: 'new_owner = z_unpend_first_thread_locked(&mutex->wait_q);', refs: ['hand-mid'] },
      o: { has: 'mutex->owner = new_owner;', refs: ['hand-own'] },
      r: { has: 'z_sched_ready_locked(new_owner);', refs: ['hand-rq'] },
      z: { has: 'mutex->lock_count = 0U;' },
    } })
  .p(`做法是<b>先換主人、再叫醒</b>。${r('hand-mid', '取出排頭')}後立刻把 ${r('hand-own', '<code>owner</code> 寫成他')}，再${r('hand-rq', '放回 ready queue')}。他醒來時鎖已經是他的，不用再搶。<code>lock_count</code> 沒有歸零，保持 1。`)
  .p('範例的等待者是 t_mid。注意 owner 換人的時候，t_mid 醒了沒有：')
  .fig(HAND)
  .p('X 再快也搶不到，因為鎖從來沒有空過。如果沒有人排隊，就走 <code>else</code>：owner 是 NULL，<code>lock_count</code> 歸零。')
  .p('注意 <code>lock_count > 1</code> 那條路不需要拿 <code>mutex_lock</code>：層數只有主人自己會改。走到最後一層才需要上鎖，因為接下來要動 wait queue 和 <code>owner</code>。取出排頭和寫好回傳值都在排程器的鎖裡完成，避免他的逾時計時同時把他叫醒。')
  .conclude('解開最後一層時，核心直接把排頭設成新主人再叫醒他，中間沒有無主的空檔。', { proof: 'GDB：unlock 返回時 <code>owner is waiter=1 count=1 head empty=1</code>' })

  .section('選對工具：數量還是主人', {
    goal: '知道什麼情況用 semaphore，什麼情況用 mutex。',
    problem: '兩者都能讓「第二個人等一下」。寫程式時面對一個需要保護或等待的情況，要用哪一個？' })
  .p('問自己兩個問題。第一個：<b>一次只能一個人用嗎？</b>可以好幾個人同時用，就用 semaphore 數名額，例如上一回的 2 個 DMA 通道。只能一個人用，再問第二個：<b>放開的人一定是拿的人嗎？</b>是的話，這是在保護一段程式，用 mutex。不是的話，這是一方通知另一方，用 semaphore，例如中斷處理函式 give、工作執行緒 take。')
  .fig(tbl('pick', 'semaphore 和 mutex', ['問題', 'k_sem', 'k_mutex'], [
    ['p-1', ['記什麼', '剩幾個名額', '主人和層數']],
    ['p-2', ['誰能放', '任何人', '只有主人']],
    ['p-3', ['中斷裡能放嗎', '能', '不能']],
    ['p-4', ['同一人拿兩次', '扣掉兩個名額', '層數變 2']],
    ['p-5', ['會提高拿著的人的優先級嗎', '不會', '會（第 3 回）'], 'hot'],
  ]))
  .p('如果用初始值 1、上限 1 的 semaphore 當鎖，上面的第 2、4、5 列都沒有保護：別人可以替你解開、自己拿兩次會卡死、重要的人可能被不相干的人拖住。')
  .conclude('保護一段程式用 mutex；通知事件或管理數量用 semaphore。', { proof: '對照第 1、2 回的輸出：semaphore 由 main 直接 give，mutex 由非主人 unlock 得到 <code>-1</code>' })

  .verify('<p>GDB 追同一次執行（<code>verify/ch08-sem.gdb</code>）：</p>', { fig: tbl('v', 'own_mutex 的變化', ['時間點', 'owner', 'lock_count'], [
    ['v1', ['main 鎖兩次後', 'main', '2']],
    ['v2', ['main 解一次後', 'main', '1']],
    ['v3', ['main 解兩次後', 't_mid', '1'], 'ok'],
  ]) })
  .next('mutex 知道主人是誰，就能做一件 semaphore 做不到的事：當重要的人在等時，<b>讓主人暫時變重要</b>。下一回先看不這麼做會出什麼事。')
  .emit();
