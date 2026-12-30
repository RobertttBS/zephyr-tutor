// 第 3 回：優先級反轉與升高
const { chapter, r, tbl, APP, MUT, SCH } = require('./lib.js');

// 圖：座標畫的圖，規則在 tools/figure-brief.md
const T = (x, y, label, o = {}) => ({ shape: 'text', x, y, label, ...o });
const SM = { size: 14 }, LS = { anchor: 'start', size: 14 };
// inv 和 pit 共用一把尺：x = 64 + ms * 2
const INV = { type: 'timeline', id: 'inv', title: 'mid 沒碰鎖，卻讓 high 多等 100 ms',
  alt: 'low 先拿著鎖跑 20 毫秒。high 來要鎖，睡著。mid 接著跑 100 毫秒，這段時間 low 拿著鎖卻排不到 CPU。mid 跑完，low 再跑 30 毫秒才放鎖，high 一共等了 130 毫秒',
  width: 390, height: 252,
  legend: '長度按比例，只有 high 最後那一小格是示意，實際更短。130 ms 是 QEMU 帶 -icount 時的實測，low 先跑的 20 ms 是用 50 − 30 推出來的。main 只跑一下，圖中省略。',
  items: {
    v1: { shape: 'vline', x: 104, y: 124, h: 184, tone: 'mute' }, v2: { shape: 'vline', x: 304, y: 124, h: 184, tone: 'mute' }, v3: { shape: 'vline', x: 364, y: 124, h: 184, tone: 'mute' },
    t1: T(104, 18, 'high 要鎖', SM), t2: T(284, 18, 'mid 做完', SM), t3: T(384, 18, '放鎖', { size: 14, anchor: 'end' }),
    h: T(8, 58, 'high 4', LS), hw: { shape: 'bar', x: 104, y: 58, w: 260, h: 30, tone: 'warn', label: '睡著等鎖：130 ms' }, hr: { shape: 'bar', x: 364, y: 58, w: 12, h: 30, tone: 'accent' },
    m: T(8, 104, 'mid 6', LS), mr: { shape: 'bar', x: 104, y: 104, w: 200, h: 30, tone: 'red', label: '插進來跑 100 ms' },
    l: T(8, 150, 'low 8', LS), l1: { shape: 'bar', x: 64, y: 150, w: 40, h: 30, tone: 'accent', label: '跑' }, lw: { shape: 'bar', x: 104, y: 150, w: 200, h: 30, label: '能跑，但排不到 CPU' }, l2: { shape: 'bar', x: 304, y: 150, w: 60, h: 30, tone: 'accent', label: '跑' },
    k: T(8, 196, '鎖', LS), kl: { shape: 'bar', x: 64, y: 196, w: 300, h: 30, label: '一直在 low 手上' },
    x0: T(64, 236, '0', SM), x1: T(104, 236, '20', SM), x2: T(304, 236, '120', SM), x3: T(364, 236, '150 ms', SM),
  }, edges: {}, hot: ['mr'] };
const BOOST = { type: 'anim', id: 'boost', title: '把 low 搬到 mid 前面，鎖才放得掉',
  alt: 'ready queue 有三列：4、6、8。high 在跑，要 low 手上的鎖。核心把 low 從第 8 列取出，優先級改成 4，放回第 4 列。high 去睡之後，最前面的是 low，不是 mid',
  width: 390, height: 334,
  legend: '每一列是一個優先級，越上面越重要。4 和 8 是 GDB 讀到的值，步驟的先後依原始碼。main 和 idle 省略。',
  items: {
    q: { shape: 'box', x: 128, y: 140, w: 240, h: 220 }, qt: T(10, 16, 'ready queue（上面先跑）', LS),
    wq: { shape: 'box', x: 322, y: 204, w: 116, h: 92 }, wqt: T(270, 142, 'wait_q', LS),
    p4: T(18, 68, '4', { anchor: 'start' }), p6: T(18, 140, '6', { anchor: 'start' }), p8: T(18, 212, '8', { anchor: 'start' }),
    high: { shape: 'box', x: 88, y: 68, w: 88, h: 50, label: 'high', sub: '正在跑', tone: 'accent' },
    mid: { shape: 'box', x: 88, y: 140, w: 88, h: 50, label: 'mid', sub: '優先級 6' },
    low: { shape: 'box', x: 88, y: 212, w: 88, h: 50, label: 'low', sub: '優先級 8' },
    k: { shape: 'box', x: 322, y: 68, w: 116, h: 50, label: 'pi_mutex', sub: '主人是 low' },
  }, edges: { want: { from: 'high', to: 'k', label: '要這把鎖' }, own: { from: 'k', to: 'low', label: '在 low 手上', dashed: true } },
  hidden: ['want', 'own'],
  steps: [
    { say: 'high 正在跑。low 拿著鎖，卻排在最後面，mid 還在它前面。', hot: ['low'] },
    { say: 'high 要這把鎖，發現主人是 low。如果就這樣睡著，下一個跑的會是 mid。', show: ['want', 'own'], hot: ['k'] },
    { say: '所以 high 睡之前先幫 low 換位置。第一步：把 low 從隊伍拿出來。', hide: ['want', 'own'], set: { low: { y: 294 } }, hot: ['low'] },
    { say: '把 low 的優先級從 8 改成 4，跟 high 一樣重要。', set: { low: { sub: '優先級 4', tone: 'ok' } }, hot: ['low'] },
    { say: '再放回去。這次是照 4 來排，low 站到 mid 前面了。', set: { low: { x: 196, y: 68 } }, hot: ['low'] },
    { say: '現在 high 才去等鎖、睡著。隊伍最前面的人變成 low。', set: { high: { x: 322, y: 204, sub: '睡著', tone: 'warn' }, low: { x: 88 } }, hot: ['high'] },
    { say: 'low 馬上接著跑，趕快做完、放鎖。mid 只能等，插不進來。', set: { low: { sub: '正在跑', tone: 'accent' } }, hot: ['low', 'mid'] },
  ] };
const PIT = { type: 'timeline', id: 'pit', title: '換成 mutex：mid 排到後面，high 只等 30 ms',
  alt: 'low 先跑 20 毫秒。high 要鎖時，low 升到 4，接著再跑 30 毫秒就放鎖。high 只等 30 毫秒。mid 之後才跑 100 毫秒。最下面一條是用 semaphore 時 high 等的 130 毫秒',
  width: 390, height: 258,
  legend: '和前面 semaphore 那張同一把尺；high 拿到鎖後那一小格是示意，實際更短。30 ms 和 130 ms 是 QEMU 帶 -icount 時的實測，main 省略。',
  items: {
    v1: { shape: 'vline', x: 104, y: 101, h: 138, tone: 'mute' }, v2: { shape: 'vline', x: 164, y: 101, h: 138, tone: 'mute' },
    t1: T(84, 18, 'high 要鎖', SM), t2: T(164, 18, '放鎖', SM),
    h: T(8, 58, 'high 4', LS), hw: { shape: 'bar', x: 104, y: 58, w: 60, h: 30, tone: 'warn', label: '30 ms' }, hr: { shape: 'bar', x: 164, y: 58, w: 12, h: 30, tone: 'accent' },
    m: T(8, 104, 'mid 6', LS), mw: { shape: 'bar', x: 104, y: 104, w: 72, h: 30, label: '沒輪到' }, mr: { shape: 'bar', x: 176, y: 104, w: 200, h: 30, tone: 'accent', label: '跑 100 ms' },
    l: T(8, 150, 'low', LS), l1: { shape: 'bar', x: 64, y: 150, w: 40, h: 30, tone: 'accent', label: '8' }, l2: { shape: 'bar', x: 104, y: 150, w: 60, h: 30, tone: 'accent', label: '升到 4' },
    c: T(8, 200, '對照：用 semaphore 時，high 等這麼久', LS), cw: { shape: 'bar', x: 104, y: 232, w: 260, h: 30, tone: 'warn', label: '等 130 ms' },
  }, edges: {}, hot: ['l2'] };

chapter(3)
  .recall('上回的 mutex 記住了主人。這代表有人在等的時候，核心知道他<b>其實在等哪一個執行緒</b>。')
  .section('看見重要的人被不相干的人擋住', {
    goal: '用同一段情節跑兩次，看到只用 semaphore 時 high 等了多久。',
    problem: '三個執行緒：<code>low</code>（8）、<code>mid</code>（6）、<code>high</code>（4），數字越小越重要。low 拿著鎖做事，high 要同一把鎖，只好睡著。這時 mid 醒來，它不需要鎖，但要算很久。CPU 會給誰？high 什麼時候拿得到鎖？' })
  .code({ file: APP, fn: 'void ipc_pi_demo(bool use_mutex)', from: 'start_low(pi_low_entry, 8);', to: 'pi_low_prio_seen = k_thread_priority_get(&t_low);',
    title: '出場順序',
    focus: { l: { has: 'start_low(pi_low_entry, 8);', refs: ['inv-l1'] }, h: { has: 'start_high(pi_high_entry, 4);', refs: ['inv-hw'] }, m: { has: 'start_mid(pi_mid_entry, 6);', refs: ['inv-mr'] } } })
  .code({ file: APP, fn: 'static void pi_low_entry(void *p1, void *p2, void *p3)', title: 'low：拿鎖、做 50 ms 的事、放鎖' })
  .p('<code>work_ms(50)</code> 代表 low 自己要花 50 ms 的 CPU 時間；<code>pi_mid_entry</code> 則做 100 ms，完全不碰鎖。<code>pi_take</code> 依旗標決定用 <code>k_sem_take</code> 還是 <code>k_mutex_lock</code>，其他一模一樣。')
  .p('下圖是用 semaphore 當鎖的情況，名字旁邊是優先級。看 low 那一列：它拿著鎖，中間卻空了一大段沒在跑。')
  .fig(INV)
  .p('high 比 mid 重要，卻要等 mid 做完。這就是<b>優先級反轉</b>（priority inversion）：重要程度在實際執行時倒過來了。問題不在 mid，而在 low 太不重要，排不到 CPU，放不了鎖。')
  .aside('像急診醫師在等一間手術室，裡面的實習生正要收尾，卻一直被叫去處理別的比較急的小事，醫師只能乾等。', { kind: 'analogy', limit: '現實中可以請實習生讓出房間；鎖不能搶走，只能讓拿鎖的人快點做完。' })
  .p('注意 main 的角色。它的優先級是 0，比三個人都重要，所以建立 high 和 mid 之後，它們不會立刻執行，要等 main 呼叫 <code>k_msleep</code> 讓出 CPU。這時 ready queue 裡同時有 high、mid、low，排程器先選最重要的 high。high 一碰到鎖就睡，下一個輪到 mid，low 排最後。')
  .p('這個問題特別難抓，因為每一段程式單獨看都沒有錯：low 有放鎖，mid 沒有碰鎖，high 也只是正常地等。只有三者在特定時間點湊在一起才會出現，而 high 被拖多久，取決於 mid 要算多久，和鎖本身無關。')
  .conclude('用 semaphore 當鎖時，跟鎖無關的 mid 能插在 low 前面，讓 high 一起被拖住。', { proof: '輸出 <code>pi_sem: low_prio=8 order=MH high_waited=130ms</code>。毫秒值受 10 ms tick 和電腦負載影響，每次跑不一定相同，只看大小' })

  .section('記下自己在等哪一把鎖', {
    goal: '知道 high 睡著之前留下了什麼線索。',
    problem: '要幫 high 解套，得先找到擋住它的人。mutex 有 <code>owner</code>。可是主人自己也可能正在等另一把鎖，那就得再往下找。每個執行緒要記住什麼，才能一路追下去？' })
  .code({ file: MUT, fn: 'int z_impl_k_mutex_lock(struct k_mutex *mutex, k_timeout_t timeout)',
    from: '_current->mutex_pended_on = mutex;', to: 'struct k_thread *chain_owner = mutex->owner;', skip: [['/*', '*/', 260]],
    focus: {
      on: { has: '_current->mutex_pended_on = mutex;', refs: ['w-1'] },
      bp: { has: 'int32_t boost_prio = new_prio_for_inheritance(', refs: ['w-2'] },
      ow: { has: 'struct k_thread *chain_owner = mutex->owner;', refs: ['w-3'] },
    } })
  .p(`${r('w-1', '<code>mutex_pended_on</code>')} 寫的是「我正在等這把鎖」。接著算出 ${r('w-2', '<code>boost_prio</code>')}：我和主人兩個優先級裡比較重要的那個，也就是主人應該升到的值。最後從 ${r('w-3', '主人')} 開始追。`)
  .code({ file: MUT, fn: 'static int32_t new_prio_for_inheritance(int32_t target, int32_t limit)',
    focus: { max: { has: 'int new_prio = z_is_prio_higher(target, limit) ? target : limit;', refs: ['w-2'] } } })
  .fig(tbl('who', 'high 睡著前的資料', ['欄位', '值', '意思'], [
    ['w-1', ['<code>t_high.mutex_pended_on</code>', '<code>&amp;pi_mutex</code>', '我在等它'], 'hot'],
    ['w-2', ['<code>boost_prio</code>', '4', 'high(4) 和 low(8) 取較重要']],
    ['w-3', ['<code>pi_mutex.owner</code>', '<code>&amp;t_low</code>', '要幫的人']],
  ]))
  .p('<code>z_get_new_prio_with_ceiling</code> 會套用 <code>CONFIG_PRIORITY_CEILING</code>，限制最多能升到多重要。B11 的值是 -128，等於沒有限制。')
  .p('這兩步都在 <code>mutex_lock</code> 這把 spinlock 保護下進行，追蹤的過程中別人不能改主人或等待紀錄。到這裡還沒有任何人睡覺，high 仍然是正在執行的執行緒。')
  .conclude('等鎖前先記下 mutex_pended_on，再算出主人應該升到的優先級。', { proof: 'GDB：<code>high.pended_on is m=1</code>、<code>owner is low=1</code>（<code>verify/ch08-pi.gdb</code>）' })

  .section('把主人的優先級提高', {
    goal: '看到 low 的優先級從 8 變成 4。',
    problem: 'low 現在在 ready queue 裡，依優先級 8 排隊。只改它的數字不夠，排隊位置也要跟著變。如果 low 自己也在等別的鎖呢？' })
  .code({ file: MUT, fn: 'int z_impl_k_mutex_lock(struct k_mutex *mutex, k_timeout_t timeout)',
    from: 'while (chain_owner != NULL) {', to: 'chain_owner = chain_mutex->owner;',
    skip: [['#if defined(CONFIG_MUTEX_DEADLOCK_DETECT)', '#endif /* CONFIG_MUTEX_DEADLOCK_DETECT */', 279], ['/*', '*/', 310], ['/*', '*/', 323]],
    focus: {
      up: { has: 'resched = adjust_owner_prio(chain_mutex, boost_prio)', refs: ['boost-low'] },
      stop: { has: 'if (chain_owner->mutex_pended_on == NULL ||', refs: ['boost-low'] },
      next: { has: 'chain_mutex = chain_owner->mutex_pended_on;' },
    } })
  .code({ file: SCH, fn: 'bool z_thread_prio_set(struct k_thread *thread, int prio)', from: 'need_sched = z_is_thread_ready(thread);', to: 'queue_thread(thread);', toNear: 426,
    title: '改優先級：拿出來、改數字、放回去', focus: { dq: { has: 'dequeue_thread(thread);', refs: ['boost-low'] }, set: { has: 'thread->base.prio = prio;', refs: ['boost-low'] } } })
  .p(`<code>adjust_owner_prio</code> 最後呼叫 <code>z_thread_prio_set</code>。已經 ready 的執行緒要${r('boost-low', '先從 ready queue 拿出')}，改完數字再放回去，排序才正確。主人如果正睡在某條 wait queue 裡，改完值也會在那條隊伍裡重新排位置。`)
  .p(`然後看主人是不是也在睡著等鎖。是的話，沿著它的 <code>mutex_pended_on</code> 找到下一個主人，繼續提高。這叫<b>順著等待鏈傳遞</b>。走完之後，high 才呼叫 <code>z_pend_curr</code> 睡下去。`)
  .p('範例裡 low 沒有在等別的鎖，所以只走一步。盯著 low，看它在隊伍裡換到哪一列：')
  .fig(BOOST)
  .p('low 換到第 4 列之後，mid 就排在它後面。這整件事都是 high 在睡著之前做的。')
  .aside('<code>MUTEX_CHAIN_WALK_MAX_HOPS</code> 是 16：最多追 16 層，避免在持有鎖時走太久。超過的主人不會被提高。死結偵測那段 <code>#if</code> 在 B11 沒有開啟。', { kind: 'deep' })
  .p('優先級繼承<b>只改排隊的順序</b>，不改誰擁有鎖。low 仍然要自己跑到 unlock 那一行，high 才拿得到。所以臨界區越長，high 等越久，繼承只保證「中間不會再被 mid 插隊」。實測時，high 用 mutex 只等約 30～40 ms，大約就是 low 剩下要做的那段工作。用 semaphore 等了約 130～140 ms，多出來的 100 ms 就是 mid 插隊的時間。下圖把兩種情況放在同一把尺上，看 high 那一條縮短多少：')
  .fig(PIT)
  .p('mid 要做的事一樣多，只是改到 high 之後才做。')
  .aside('改了優先級之後，<code>resched</code> 會記下「需要重新選人」。不過 high 接著就在 <code>z_pend_curr</code> 睡著，換人本來就會發生。', { kind: 'deep' })
  .p('<code>adjust_owner_prio</code> 只在新值和目前值不同時才動作；迴圈裡另外用 <code>z_is_prio_higher</code> 擋掉「反而變不重要」的情況，所以繼承只會往高處走。如果之後又有一個更重要的人來等同一把鎖，同樣的流程會再跑一次，把主人再往上提。')
  .conclude('high 睡著之前把 low 從 8 提高到 4，並順著等待鏈一路往下做。', { proof: 'GDB：停在 <code>z_pend_curr</code> 時 <code>low prio=4 orig=8</code>；輸出 <code>pi_mutex: low_prio=4 order=HM</code>' })

  .verify('<p>同一段情節，只換鎖的種類：</p>', { fig: tbl('v', 'B11 的序列埠輸出', ['鎖', 'low 被看到的優先級', '完成順序', 'high 等了'], [
    ['v-s', ['semaphore', '8', 'mid 先', '約 130～140 ms'], 'bad'],
    ['v-m', ['mutex', '4', 'high 先', '約 30～40 ms'], 'ok'],
  ]) })
  .next('low 現在是 4。放掉鎖之後它必須退回原本的重要程度。如果它同時拿著兩把鎖，該退到哪裡？')
  .emit();
