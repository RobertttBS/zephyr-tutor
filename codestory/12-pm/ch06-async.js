// 第 6 回：晚一點再關，以及整章回顧
const { P, T, LEFT, RIGHT, S14, bar, series, r, DR, PM, APP, IDLE } = require('./common.js');

const CANCEL = { type: 'anim', id: 'cancel', title: '100 ms 內又要用，預約就作廢', alt: 'put_async 後 usage 歸 0、狀態是 suspending，暫停預約在 100 毫秒後。30 毫秒時又 get，工作被取消，狀態改回 active。到了 100 毫秒什麼事都沒發生，裝置一直開著', width: 390, height: 282,
  legend: '橫軸是時間，按比例；第 30 ms 又要用是舉例，範例是馬上就 get。usage 和狀態的前後值是 GDB 實測，中間那一步依原始碼。程式碼節錄自 2 個函式，其中兩行寫短了。',
  code: { cite: 'zephyr/subsys/pm/device_runtime.c',
    lines: ['pm->base.state = PM_DEVICE_STATE_SUSPENDING;', '(void)k_work_schedule(&pm->work, delay);', 'runtime_usecount_inc(pm);', 'if (state == SUSPENDING &&', '(k_work_cancel_delayable(…) & K_WORK_RUNNING) == 0) {', 'pm->base.state = PM_DEVICE_STATE_ACTIVE;', 'goto unlock;'],
    src: [null, null, null, 'if ((pm->base.state == PM_DEVICE_STATE_SUSPENDING) &&', '((k_work_cancel_delayable(&pm->work) & K_WORK_RUNNING) == 0)) {', null, null] },
  items: {
    now: { shape: 'vline', x: 84, y: 110, h: 146, tone: 'accent' }, nt: T(84, 24, '現在', { tone: 'accent', size: 14 }),
    wn: T(6, 66, '預約', S14), wk: bar(112, 66, 200, '100 ms 後暫停', 'warn'),
    sn: T(6, 116, '狀態', S14), s1: bar(62, 116, 22, '', 'ok'), s2: bar(112, 116, 60, '', 'warn'), s3: bar(172, 116, 4, '', 'ok'),
    dn: T(6, 166, '裝置', S14), d: bar(62, 166, 22, '', 'ok'),
    us: T(62, 206, 'usage = 1', LEFT), st: T(384, 206, 'state = active', { ...RIGHT, tone: 'ok' }),
    cb: { shape: 'box', x: 195, y: 250, w: 330, h: 40, label: '這段期間呼叫 callback：0 次', tone: 'plain' },
  }, edges: {}, hidden: ['wk', 's2', 's3'],
  steps: [
    { say: '起點：有一個人在用，usage 是 1，裝置開著。', hot: ['us', 'd'] },
    { say: '這個人呼叫 put_async。usage 變 0，狀態改成 suspending，預約 100 ms 後暫停。裝置其實還開著。', line: 1, show: ['wk'], hot: ['wk', 'us', 'st'],
      set: { now: { x: 112 }, nt: { x: 112 }, s1: { w: 50 }, d: { w: 50, label: '開著' }, us: { label: 'usage = 0' }, st: { label: 'state = suspending', tone: 'warn' } } },
    { say: '過了 30 ms，又有人 get。usage 先加回 1。預約的時間還沒到，工作還沒開始。', line: 2, show: ['s2'], hot: ['us'],
      set: { now: { x: 172 }, nt: { x: 172 }, d: { w: 110 }, us: { label: 'usage = 1' } } },
    { say: 'get 把預約取消。工作還沒跑，所以取消得掉。', line: 4, hot: ['wk'], set: { wk: { label: '已取消', tone: 'mute' } } },
    { say: '狀態改回 active，get 返回。不用叫驅動恢復，因為裝置從來沒有關過。', line: 5, show: ['s3'], hot: ['st', 's3'], set: { st: { label: 'state = active', tone: 'ok' } } },
    { say: '到了原本預約的時間，什麼事都沒發生。裝置一路開著，省下一次關和一次開。', hot: ['d', 'cb'],
      set: { now: { x: 312 }, nt: { x: 312 }, d: { w: 250 }, s3: { w: 140 } } },
  ] };

const WK = { type: 'timeline', id: 'wk', title: '沒有人再借，由 workqueue 執行緒關掉裝置', alt: 'main 呼叫 put_async 後睡 200 毫秒。idle 先睡到 100 毫秒的預約到期，workqueue 執行緒呼叫暫停，狀態變 suspended，idle 再睡，直到 main 醒來', width: 390, height: 262,
  legend: '橫軸是時間，大致按比例；暫停那一格畫寬了。idle 第一次算到 11 個 tick、誰執行暫停、前後的狀態是 GDB 實測，其他依原始碼。',
  items: {
    'w-1': { shape: 'vline', x: 220, y: 134, h: 200, tone: 'accent' }, h1: T(220, 22, '預約到期', { tone: 'accent', size: 14 }),
    h0: T(78, 22, 'put_async', { size: 14 }), h2: T(384, 22, 'main 睡滿', { ...RIGHT, size: 14 }),
    n1: T(6, 56, 'main', S14), m1: bar(74, 56, 10, '', 'accent'), m2: bar(86, 56, 284, 'k_msleep(200)', 'mute'), m3: bar(372, 56, 12, '', 'accent'),
    n2: T(6, 100, 'idle', S14), i1: bar(86, 100, 134, '最多睡 11 個 tick', 'plain'), i2: bar(272, 100, 98, '再睡', 'plain'),
    n3: T(6, 136, '工作', S14), n3b: T(6, 153, '執行緒', S14), 'w-2': bar(222, 144, 48, '暫停', 'accent'),
    n4: T(6, 200, '狀態', S14), s1: bar(74, 200, 184, 'suspending', 'warn'), 'w-3': bar(260, 200, 124, 'suspended', 'mute'),
    f: T(195, 246, '裝置到「暫停」那一格才真的關掉', { size: 14 }),
  }, edges: {} };

P.chapter({ series, n: 6 })
  .recall('上回說到，裝置的開關由使用計數決定：裝置暫停時，第一個 get 恢復它；計數回到 0 時暫停。')
  // ── 1 ──
  .section('放手時只預約暫停', {
    goal: 'put 立刻返回，真正的暫停延到一段時間之後。',
    problem: '暫停和恢復可能很慢，裝置又常常被連續使用。最好讓呼叫者不用等，並且給一段「也許馬上又要用」的緩衝時間。' })
  .code({ file: APP, fn: 'int main(void)', from: 'show("put_async ", pm_device_runtime_put_async(dev, K_MSEC(100)));', to: 'show("after wait", 0);', title: '範例：兩次 put_async' })
  .code({ file: DR, fn: 'static int runtime_suspend(const struct device *dev, bool async,', from: 'if (async) {', to: '#endif /* CONFIG_PM_DEVICE_RUNTIME_ASYNC */', title: 'runtime_suspend（預約）（節錄）',
    focus: { s: { has: 'pm->base.state = PM_DEVICE_STATE_SUSPENDING;', refs: ['p-s'] }, w: { has: '(void)k_work_schedule(&pm->work, delay);', refs: ['p-w'] } } })
  .p(`跟立刻暫停走同一個函式，差別在最後：狀態改成${r('p-s', ' <b>suspending</b>（正在暫停）')}，再${r('p-w', '排一個延後執行的工作')}到 system workqueue（Ch6 的共用工作執行緒）。callback 這時<b>沒有</b>被呼叫。`)
  .fig({ type: 'table', id: 'pa', title: 'put_async 返回時（GDB，B15）',
    cols: ['欄位', '值'],
    rows: [ { id: 'p-u', cells: ['<code>usage</code>', '0'] }, { id: 'p-s', cells: ['<code>state</code>', 'suspending'], cls: 'hot' }, { id: 'p-w', cells: ['<code>work</code>', '已排定，100 ms 後'] } ] })
  .aside('<p><code>pm_device_state_str</code> 沒有 suspending 的名稱，會回傳空字串。範例自己判斷後印出 <code>suspending</code>。</p>', { kind: 'deep', title: '進階（可跳過）：印狀態名稱' })
  .p('<b>workqueue</b> 是「一個執行緒加一條待辦清單」：把函式排進去，那個執行緒稍後替你呼叫。<code>k_work_schedule</code> 再多一層延遲：先登記一個 timeout，時間到了才排進清單。這讓呼叫者（甚至中斷服務程式）不必自己等。')
  .conclude('put_async 把狀態改成 suspending 並排一個延後工作，呼叫者立刻返回，裝置還沒被暫停。',
    { proof: '<code>put_async#1: usage=0 state=2</code>（2 是 suspending；<code>verify/ch12-async.gdb</code>）' })

  // ── 2 ──
  .section('趕在工作執行前又要用', {
    goal: '取消還沒跑的暫停，裝置不用關了再開。',
    problem: '預約了暫停，100 ms 內又有人 get。裝置實際上還開著，只是狀態寫著 suspending。要做的是撤銷預約。' })
  .code({ file: DR, fn: 'int pm_device_runtime_get(const struct device *dev)', from: 'runtime_usecount_inc(pm);', to: '}', toNear: 368,
    title: 'get：撤銷預約（節錄）',
    focus: { c: { has: '((k_work_cancel_delayable(&pm->work) & K_WORK_RUNNING) == 0)) {', refs: ['cancel-wk'] }, a: { has: 'pm->base.state = PM_DEVICE_STATE_ACTIVE;', refs: ['cancel-s3'] } } })
  .p(`計數先加回 1。狀態是 suspending 時，${r('cancel-wk', '取消那個工作')}。回傳值沒有 <code>K_WORK_RUNNING</code> 代表它還沒開始跑，${r('cancel-s3', '把狀態改回 active 就完成')}，不呼叫任何 callback。如果工作已經在跑，就只能等它做完，再恢復一次。`,
     { cite: [DR, 'while (pm->base.state == PM_DEVICE_STATE_SUSPENDING) {', 381] })
  .p('把時間往前推，看預約的那一條和裝置的那一條：')
  .fig(CANCEL)
  .p('這裡省下的是兩次硬體操作：一次暫停、一次恢復。序列埠的輸出可以直接看到，兩次 <code>put_async</code> 中間沒有任何 <code>sensor:</code> 開頭的行。緩衝時間要設多長，取決於裝置開關一次要多久、通常多快又會被用到。')
  .conclude('工作還沒執行時 get 只要取消它並把狀態改回 active，裝置的 callback 一次都不用呼叫。',
    { proof: '<code>get: usage=1 state=0 (sensor_pm_action not called)</code>（<code>verify/ch12-async.gdb</code>）。「工作已在執行」的等待路徑未確認；確認方法：讓 callback 睡 50 ms，期間由另一個執行緒 get' })

  // ── 3 ──
  .section('時間到了才真的暫停', {
    goal: '沒有人再借時，由工作執行緒完成暫停。',
    problem: '第二次 put_async 之後沒有人再 get。100 ms 到期，要有人呼叫 callback、更新狀態，並叫醒可能正在等結果的人。' })
  .code({ file: DR, fn: 'static void runtime_suspend_work(struct k_work *work)', from: 'ret = pm->base.action_cb(pm->dev, PM_DEVICE_ACTION_SUSPEND);', to: 'k_event_set(&pm->event, BIT(pm->base.state));',
    focus: { a: { has: 'ret = pm->base.action_cb(pm->dev, PM_DEVICE_ACTION_SUSPEND);', refs: ['wk-w-2'] }, s: { has: 'pm->base.state = PM_DEVICE_STATE_SUSPENDED;', refs: ['wk-w-3'] }, e: { has: 'k_event_set(&pm->event, BIT(pm->base.state));' } } })
  .p(`在工作執行緒裡${r('wk-w-2', '呼叫暫停')}，成功後${r('wk-w-3', '狀態改成 suspended')}，最後用 event 通知在等的人。`)
  .p('看範例最後那 200 ms 裡，每一段時間是誰在執行：')
  .fig(WK)
  .p('100 ms 的 timeout 到期後，工作才放進 system workqueue，由那個執行緒關掉裝置。這個預約本身也是一個 timeout，所以 idle 算 tick 時看得到它：<code>main</code> 睡 200 ms，idle 第一次只算到 11 個 tick，選了 suspend-to-idle。')
  .p('如果暫停失敗（callback 回傳負數），這個函式會把計數加回 1、狀態改回 active，裝置視為還開著。範例的 callback 永遠成功，這條路沒有實測。', { cite: [DR, 'pm->base.state = PM_DEVICE_STATE_ACTIVE;', 234] })
  .conclude('延後工作在 system workqueue 執行緒呼叫暫停 callback，再把狀態改成 suspended。',
    { proof: '<code>main sleeps 200 ms: idle ticks=11</code>；<code>work runs: action=0 in_sysworkq=1 state=2</code> → <code>after work: state=1 events=0x2</code>（<code>verify/ch12-async.gdb</code>）' })

  // ── 4 ──
  .section('把兩套省電機制放在一起看', {
    goal: '回答本章的問題，並分清楚 System PM 和 Device Runtime PM 誰管什麼。',
    problem: '兩套機制都叫 PM，容易混在一起。要確認在這個 build 裡，它們有沒有互相影響。' })
  .code({ file: PM, fn: 'bool pm_system_suspend(int32_t kernel_ticks)', from: '#ifdef CONFIG_PM_DEVICE_SYSTEM_MANAGED', to: 'exit_latency_ticks = EXIT_LATENCY_US_TO_TICKS', title: '睡前順便暫停全部裝置（這個 build 沒有打開）', })
  .p('反灰的這一段是第三種做法，叫 <b>System-Managed Device PM</b>：睡之前由系統暫停所有裝置（進 runtime-idle 時除外）。打開 <code>CONFIG_PM_DEVICE_RUNTIME</code> 時它預設關閉，所以這個 build 裡，idle 選狀態的過程不看任何裝置的 <code>usage</code>。',
     { cite: ['zephyr/subsys/pm/Kconfig', 'default y if !PM_DEVICE_RUNTIME'] })
  .p('兩套機制仍有一個地方會碰到：<code>put_async</code> 預約的暫停是一個 timeout，idle 算剩下的 tick 時會算進去（第 3 節），所以可能選到較淺的狀態。')
  .fig({ type: 'table', id: 'two', title: '兩套機制',
    cols: ['', 'System PM', 'Device Runtime PM'],
    rows: [ { cells: ['誰觸發', 'idle thread', '驅動或應用程式呼叫 get／put'] },
            { cells: ['看什麼', '剩下的 tick、lock、latency', '這個裝置的 usage'] },
            { cells: ['誰執行', 'SoC 的 <code>pm_state_set</code>', '驅動的 action callback'] },
            { cells: ['範圍', '整個 CPU／系統', '一個裝置'] } ] })
  .p('讀表時抓住一個分別：System PM 是核心<b>主動</b>做的，應用程式什麼都不呼叫也會發生；Device Runtime PM 是<b>被動</b>的，沒有人呼叫 get 和 put，裝置就一直停在啟用時的狀態。所以驅動若要支援後者，得在每個開始和結束使用硬體的地方自己成對呼叫。序列埠 console 就是一個例子：送字元前 get，送完 put_async。', { cite: ['zephyr/drivers/console/uart_console.c', 'static int console_out(int c)'] })
  .aside('<p>要讓「裝置在忙時不要深睡」，可以由驅動呼叫第 3 回的 state lock。Zephyr 另有 <code>CONFIG_PM_POLICY_DEVICE_CONSTRAINTS</code> 把它寫進 devicetree；這個 build 沒有打開，本章沒有實測。</p>', { kind: 'deep', title: '進階（可跳過）：讓裝置影響系統' })
  .conclude('idle 依剩下的時間和限制決定系統睡多深，不看裝置的 usage；裝置另外依自己的使用計數開關。',
    { proof: '<code>.config</code> 有 <code># CONFIG_PM_DEVICE_SYSTEM_MANAGED is not set</code>；序列埠前 6 行是系統狀態、後面是裝置狀態' })

  .verify('<p>回到本章的問題：idle thread 怎麼決定電源狀態？</p>', { fig: { type: 'chain', id: 'all', items: [
    { id: 'a1', fn: 'idle：關中斷，算剩幾個 tick', depth: 0 },
    { id: 'a2', fn: 'pm_system_suspend：有可用狀態嗎、有沒有更早的事件', depth: 1 },
    { id: 'a3', fn: 'policy：最深、門檻夠、沒被 lock 或 latency 排除', depth: 2, cls: 'hot' },
    { id: 'a4', fn: 'pm_state_set → pm_system_resume', depth: 2 },
    { id: 'a5', fn: '打開中斷，ISR 執行', depth: 0 } ] } })
  .emit();
