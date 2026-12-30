// 第 5 回：第一個人用才開，最後一個放手才關
const { P, T, LEFT, RIGHT, S14, bar, series, r, DR, APP } = require('./common.js');
const DEVH = 'zephyr/include/zephyr/pm/device.h';

const TWO = { type: 'anim', id: 'two', title: '兩個人同時來借，只恢復一次', alt: 'A 先拿到鎖並開始恢復裝置。B 看到 usage 是 1 但裝置還沒 active，所以等鎖。A 恢復完放開鎖，B 才加到 2，不再恢復一次', width: 390, height: 284,
  legend: '範例只有 main 會借，這張圖的順序依原始碼，沒有實測。程式碼有四行寫短了，原文在上面兩段。',
  code: { cite: 'zephyr/subsys/pm/device_runtime.c',
    lines: ['if (usage > 0 && state == ACTIVE) {', 'pm->base.usage++;', 'early_exit = true;', 'k_sem_take(&pm->lock, …);', 'runtime_usecount_inc(pm);', 'if (usage > 1 && state == ACTIVE) {', 'goto unlock;', 'action_cb(pm->dev, …_RESUME);', 'pm->base.state = PM_DEVICE_STATE_ACTIVE;', 'k_sem_give(&pm->lock);'],
    src: ['if ((pm->base.usage > 0U) && (pm->base.state == PM_DEVICE_STATE_ACTIVE)) {', null, null, 'ret = k_sem_take(&pm->lock, k_is_in_isr() ? K_NO_WAIT : K_FOREVER);', null, 'if ((pm->base.usage > 1U) && (pm->base.state == PM_DEVICE_STATE_ACTIVE)) {', null, 'ret = pm->base.action_cb(pm->dev, PM_DEVICE_ACTION_RESUME);', null, null] },
  items: {
    A: { shape: 'box', x: 72, y: 40, w: 126, h: 50, label: 'A', sub: '呼叫 get' }, B: { shape: 'box', x: 318, y: 40, w: 126, h: 50, label: 'B', sub: '呼叫 get' },
    lk: { shape: 'circle', x: 195, y: 40, r: 20, label: '鎖', tone: 'plain' },
    dev: { shape: 'box', x: 195, y: 206, w: 372, h: 136 },
    dn: T(24, 160, '感測器', LEFT), us: T(24, 194, 'usage = 0', LEFT), sta: T(24, 228, 'state = suspended', LEFT), cb: T(24, 258, '恢復了 0 次', S14),
    hw: { shape: 'box', x: 304, y: 206, w: 120, h: 50, label: '關著', tone: 'mute' },
  }, edges: { ra: { from: 'A', to: 'dev', label: '恢復' } }, hidden: ['ra'],
  steps: [
    { say: '起點：裝置關著，usage 是 0。A 和 B 差不多同時要用它。鎖是這個裝置的 semaphore。', hot: ['A', 'B'] },
    { say: 'A 先到。裝置不是 active，不能加 1 就走，所以 A 拿走鎖。', line: 3, hot: ['lk', 'A'], set: { lk: { x: 162, tone: 'warn' }, A: { sub: '拿著鎖' } } },
    { say: 'A 把 usage 加到 1，然後呼叫恢復。恢復可能很久，A 可能在裡面睡著，鎖還在它手上。', line: 7, show: ['ra'], hot: ['us', 'hw'], set: { us: { label: 'usage = 1' }, A: { sub: '拿著鎖，等恢復' }, hw: { label: '恢復中', tone: 'warn' } } },
    { say: 'B 來了。usage 已經是 1，但 state 還不是 active，裝置還不能用。B 只能等鎖。', line: 0, hot: ['B', 'sta'], set: { B: { sub: '等鎖' } } },
    { say: '恢復完成，state 改成 active。', line: 8, hide: ['ra'], hot: ['sta', 'hw'], set: { sta: { label: 'state = active' }, cb: { label: '恢復了 1 次' }, A: { sub: '拿著鎖' }, hw: { label: '開著', tone: 'ok' } } },
    { say: 'A 放開鎖，可以用裝置了。鎖交給 B。', line: 9, hot: ['lk', 'B'], set: { A: { sub: '使用裝置' }, lk: { x: 228 }, B: { sub: '拿著鎖' } } },
    { say: 'B 把 usage 加到 2。這次看到裝置已經 active，跳過恢復，直接放鎖回去。', line: 6, hot: ['us', 'cb'], set: { us: { label: 'usage = 2' }, lk: { x: 195, tone: 'plain' }, B: { sub: '使用裝置' } } },
  ] };

const LIFE = { type: 'timeline', id: 'life', title: '最後一個人放手，裝置才關', alt: '第 1 個人從第一次 get 用到第 1 次 put，第 2 個人從第二次 get 用到第 2 次 put。usage 是 0、1、2、1、0。裝置從第一次 get 開到第 2 次 put。第 3 次 put 時 usage 已經是 0，得到 -EALREADY', width: 390, height: 280,
  legend: '範例裡兩個人都是 main，get 和 put 依序呼叫。usage 和 state 是 GDB 實測；長度不按比例。',
  items: {
    e1: T(96, 20, 'get', { size: 14 }), e2: T(146, 20, 'get', { size: 14 }), 'u-1': T(206, 20, 'put', { size: 14 }), 'u-0': T(266, 20, 'put', { size: 14 }), 'u-x': T(336, 20, 'put', { size: 14, tone: 'red' }),
    l1: { shape: 'vline', x: 96, y: 128, h: 192, tone: 'mute' }, l4: { shape: 'vline', x: 266, y: 128, h: 192, tone: 'mute' }, l5: { shape: 'vline', x: 336, y: 128, h: 192, tone: 'red' },
    n1: T(6, 56, '第 1 人', S14), p1: bar(96, 56, 110, '使用中', 'accent'),
    n2: T(6, 92, '第 2 人', S14), p2: bar(146, 92, 120, '使用中', 'accent'),
    n3: T(6, 144, 'usage', S14), c0: bar(62, 144, 34, '0'), c1: bar(98, 144, 47, '1'), c2: bar(147, 144, 58, '2'), c3: bar(207, 144, 58, '1'), c4: bar(268, 144, 114, '0'),
    n4: T(6, 192, '裝置', S14), d0: bar(62, 192, 34, '關', 'mute'), d1: bar(98, 192, 167, 'active，開著', 'ok'), d2: bar(268, 192, 114, 'suspended', 'mute'),
    r1: T(96, 240, '呼叫 resume', { size: 14 }), r2: T(230, 240, '呼叫 suspend', { size: 14 }), r3: T(384, 240, '-EALREADY', { ...RIGHT, size: 14, tone: 'red' }),
    f: T(195, 266, '中間那兩次，callback 都沒有被呼叫', { size: 14 }),
  }, edges: {} };

P.chapter({ series, n: 5 })
  .recall('前四回講的是 System PM：沒有執行緒要跑時，整個系統睡覺。這一回換一套機制，叫 <b>Device Runtime PM</b>：系統醒著，只關掉沒人用的那個裝置。兩套的開關分別是 <code>CONFIG_PM</code> 和 <code>CONFIG_PM_DEVICE_RUNTIME</code>。')
  // ── 1 ──
  .section('把一個裝置交給電源管理', {
    goal: '讓核心從此替這個裝置記「有幾個使用者」，並先把它暫停。',
    problem: '核心不知道怎麼關一個裝置，只有驅動知道。驅動要提供一個函式，讓核心在需要時說「暫停」或「恢復」。' })
  .aside('<p>像辦公室的燈：第一個進來的人開燈，之後進來的人不用再開；最後一個離開的人關燈。</p>', { kind: 'analogy', title: '像最後一個人關燈', limit: '人知道房裡還有誰；核心只記一個數字，有人借了沒還，裝置就永遠開著。' })
  .code({ file: APP, fn: 'static int sensor_pm_action(const struct device *dev, enum pm_device_action action)', end: 'POST_KERNEL, CONFIG_KERNEL_INIT_PRIORITY_DEVICE, NULL);',
    title: '範例的假感測器（只印字，沒有硬體）' })
  .p('<code>sensor_pm_action</code> 的第二個參數 <code>action</code> 說明要做什麼。真實驅動會在這裡開關時脈、寫暫存器；回傳 0 代表成功，負數代表失敗，核心就不改裝置狀態。<code>POST_KERNEL</code> 是裝置初始化的時機：核心服務可以用了之後。')
  .code({ file: APP, fn: 'static void show(const char *what, int ret)', title: '每一步之後印出計數和狀態' })
  .p('<code>PM_DEVICE_DEFINE</code> 把這個函式包成一個 <code>struct pm_device</code>，裡面有使用計數 <code>usage</code>、狀態 <code>state</code>、旗標，和一個 semaphore。<code>DEVICE_DEFINE</code> 建立裝置並指向它。接著呼叫 <code>pm_device_runtime_enable</code>：',
     { cite: [DEVH, '#define PM_DEVICE_DEFINE(dev_id, pm_action_cb, ...)'] })
  .code({ file: DR, fn: 'int pm_device_runtime_enable(const struct device *dev)', from: '/* lazy init of PM fields */', to: 'atomic_set_bit(&pm->base.flags, PM_DEVICE_FLAG_RUNTIME_ENABLED);',
    focus: { s: { has: 'ret = pm->base.action_cb(pm->dev, PM_DEVICE_ACTION_SUSPEND);', refs: ['en-s'] },
             u: { has: 'pm->base.usage = 0U;', refs: ['en-u'] },
             f: { has: 'atomic_set_bit(&pm->base.flags, PM_DEVICE_FLAG_RUNTIME_ENABLED);', refs: ['en-f'] } } })
  .p(`裝置開機後是 active。啟用時${r('en-s', '先呼叫一次暫停')}，${r('en-u', '計數歸 0')}，${r('en-f', '立起啟用旗標')}。從這裡起，沒有人要用，它就是關的。`)
  .fig({ type: 'struct', id: 'en', name: 'struct pm_device_base（感測器，GDB）', fields: [
    { id: 'en-s', name: 'state', val: 'active → suspended', cls: 'hot' },
    { id: 'en-u', name: 'usage', val: '0' },
    { id: 'en-f', name: 'flags', val: '0 → 0x20', note: '啟用' } ] })
  .p('為什麼要先暫停？因為啟用之後「usage 是 0」就代表沒人用，硬體狀態要跟這個數字一致。還沒啟用 runtime PM 的裝置，get 和 put 什麼都不做、直接回傳 0。這也包括序列埠：<code>printk</code> 每送一個字元都對序列埠呼叫 get 和 put_async，GDB 停在這兩個函式時要加條件只看感測器。', { cite: [[DR, '* Early return if device runtime is not enabled.', 292], ['zephyr/drivers/console/uart_console.c', 'static int console_out(int c)']] })
  .conclude('enable 呼叫一次暫停、把 usage 設為 0、立啟用旗標，裝置從此預設是關的。',
    { proof: 'GDB：<code>boot: usage=0 state=0 flags=0</code> → <code>enable: usage=0 state=1 flags=0x20</code>（state 0 是 active、1 是 suspended；<code>verify/ch12-device.gdb</code>）' })

  // ── 2 ──
  .section('第一個使用者把裝置叫起來', {
    goal: '第一次 get 恢復裝置，之後的 get 只把計數加 1。',
    problem: '要用裝置的人先「借」它。第一個借的人需要等裝置恢復完成；第二個人來時裝置已經開著，不該再恢復一次。' })
  .code({ file: DR, fn: 'int pm_device_runtime_get(const struct device *dev)', from: 'if (!k_is_pre_kernel()) {', to: 'ret = k_sem_take(&pm->lock, k_is_in_isr() ? K_NO_WAIT : K_FOREVER);', title: 'get：快速路徑與上鎖（節錄）',
    focus: { e: { has: 'if ((pm->base.usage > 0U) && (pm->base.state == PM_DEVICE_STATE_ACTIVE)) {', refs: ['g-2'] },
             l: { has: 'ret = k_sem_take(&pm->lock, k_is_in_isr() ? K_NO_WAIT : K_FOREVER);', refs: ['g-1'] } } })
  .p(`已經有人用、而且是 active：${r('g-2', '加 1 就走')}。否則先${r('g-1', '拿這個裝置的 semaphore')}，讓同時到達的兩個人不會都去恢復它。拿到之後：`)
  .code({ file: DR, fn: 'int pm_device_runtime_get(const struct device *dev)', from: 'runtime_usecount_inc(pm);', to: 'pm->base.state = PM_DEVICE_STATE_ACTIVE;', toNear: 393,
    skip: [['#ifdef CONFIG_PM_DEVICE_RUNTIME_ASYNC', '#endif /* CONFIG_PM_DEVICE_RUNTIME_ASYNC */']],
    title: 'get：加計數，需要才恢復',
    focus: { i: { has: 'runtime_usecount_inc(pm);', refs: ['g-1'] }, a: { has: 'ret = pm->base.action_cb(pm->dev, PM_DEVICE_ACTION_RESUME);', refs: ['g-1'] } } })
  .p('略過的那一段處理「暫停做到一半」的情況，第 6 回再看。恢復失敗時計數會減回去，裝置維持暫停。範例的 <code>main</code> 連續呼叫兩次：')
  .fig({ type: 'table', id: 'get', title: '兩次 get（GDB，B15）',
    cols: ['呼叫', 'usage', 'state', 'callback'],
    rows: [ { id: 'g-1', cells: ['第 1 次 get', '0 → <b>1</b>', 'suspended → active', 'resume'], cls: 'hot' },
            { id: 'g-2', cells: ['第 2 次 get', '1 → <b>2</b>', 'active', '沒有呼叫'] } ] })
  .p('這個感測器的 get 和 put 修改 <code>usage</code> 時，都包在一把全域 spinlock 裡，因為中斷服務程式也可能呼叫 get。semaphore 保護的是另一件事：恢復裝置可能很久、可能睡覺，不能拿著 spinlock 做。所以快速路徑只用 spinlock，需要呼叫 callback 時才拿 semaphore。', { cite: [DR, '* Serializes all pm->base.usage updates'] })
  .p('真正麻煩的是兩個執行緒幾乎同時來借。第一個還在恢復裝置時，第二個不能以為裝置已經開好。看鎖在誰手上：')
  .fig(TWO)
  .p('B 等的是「裝置真的開好」，不只是「計數大於 0」。所以快速路徑要同時檢查 <code>usage</code> 和 <code>state</code>。')
  .conclude('裝置暫停時，第一個 get 會呼叫恢復，usage 從 0 變 1；裝置已經開著時，get 只加計數。',
    { proof: '<code>get#1: usage=1 state=0</code>、<code>get#2: usage=2 state=0</code>；序列埠只出現一次 <code>sensor: resume</code>（<code>verify/ch12-device.gdb</code>）' })

  // ── 3 ──
  .section('最後一個放手的人關掉它', {
    goal: '計數回到 0 時暫停裝置，多放一次要能發現。',
    problem: '先放手的人不能把別人正在用的裝置關掉。反過來，如果有人 put 的次數比 get 多，計數不能變成負數（它是無號數，會繞成一個很大的值）。' })
  .code({ file: DR, fn: 'static int runtime_suspend(const struct device *dev, bool async,', from: '/* If we are not the last user, return. */', to: 'ret = 0;', toNear: 160,
    title: 'put 走到的 runtime_suspend（前半）',
    focus: { f: { has: 'if (runtime_usage_put_fast(pm)) {', refs: ['life-u-1'] }, p: { has: 'ret = runtime_usage_put(pm);', refs: ['life-u-0'] } } })
  .code({ file: DR, fn: 'static int runtime_usage_put(struct pm_device *pm)', from: 'K_SPINLOCK(&lock) {', to: 'return ret;', title: '真正減計數的地方',
    focus: { a: { has: 'ret = -EALREADY;', refs: ['life-u-x'] }, z: { has: 'ret = (pm->base.usage == 0U) ? 1 : 0;', refs: ['life-u-0'] } } })
  .p(`計數大於 1 時${r('life-u-1', '直接減掉就回去')}。剩最後 1 個時，拿 semaphore 後再減，${r('life-u-0', '歸零才繼續往下暫停')}。本來就是 0，代表 get 和 put 不成對，${r('life-u-x', '回傳 <code>-EALREADY</code>')}。`)
  .code({ file: DR, fn: 'static int runtime_suspend(const struct device *dev, bool async,', from: '/* suspend now */', to: 'pm->base.state = PM_DEVICE_STATE_SUSPENDED;', title: 'runtime_suspend（立刻暫停）' })
  .p('把前面的 get 和這三次 put 排在同一條時間線上，比較「使用中」和「開著」兩列的長度：')
  .fig(LIFE)
  .p('裝置從第一次 get 開到最後一個人 put，中間有人離開也不受影響。第 3 次 put 沒有對應的 get，回傳 <code>-EALREADY</code>（-120），<code>usage</code> 停在 0。')
  .aside('<p>如果裝置屬於某個 <b>power domain</b>（一組共用電源開關的裝置），get 會先 get 那個 domain，暫停後再 put 它，也是同一套計數。範例的感測器不屬於任何 domain。</p>',
     { kind: 'deep', title: '進階（可跳過）：power domain' })
  .conclude('put 把計數減到 0 時才呼叫暫停；已經是 0 再 put 會得到 -EALREADY，計數不動。',
    { proof: '<code>put#1: usage=1 state=0</code>、<code>put#2: usage=0 state=1</code>；序列埠 <code>put        ret=-120 usage=0 state=suspended</code>（<code>verify/ch12-device.gdb</code>）' })

  .verify('<p><code>B15</code> 序列埠的計數全程：</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">  sensor: suspend\nenable     ret=0 usage=0 state=suspended\n  sensor: resume\nget        ret=0 usage=1 state=active\nget        ret=0 usage=2 state=active\nput        ret=0 usage=1 state=active\n  sensor: suspend\nput        ret=0 usage=0 state=suspended\nput        ret=-120 usage=0 state=suspended</pre><p><code>resume</code> 和 <code>suspend</code> 只出現在計數離開 0 和回到 0 的時候（第一行的 suspend 是 enable 做的）。</p>')
  .next('立刻暫停很直接，但如果 1 ms 後又有人要用，剛關就得再開。能不能等一下再關？')
  .emit();
