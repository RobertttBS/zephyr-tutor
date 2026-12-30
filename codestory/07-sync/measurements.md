# Ch7 實測值與製作紀錄

build：`B10`（`build-lab`，本 repo 的 `apps/lab`）。全部可以重跑：`verify/run.sh ch07-lock ch07-wait ch07-lab` 和 `verify/serial.sh`。

## 2026-12-22 實測

- 序列埠：`sched_lock: locked=0 unlocked=1`、`wait_queue: order=HL ret=0,0`、`wait_timeout: ret=-11`、`irq_lock: in_sched_lock=1 in_irq_lock=0 after=1`、`irq_nested: outer=0x0 inner=0x20 after_inner=0x20 after_outer=0x0`、`lost_wakeup: flag=1 left=0`。
- 第 1、3 回：`verify/ch07-lock.expected`。
- 第 4、5 回：`verify/ch07-wait.expected`。腳本在 high 進入 `z_pend_curr` 時寫 ICSR 的 PENDSTSET，手動掛起一次 SysTick。
- 第 4–6 回：`verify/ch07-lab.expected`。
- 第 2 回：`sizeof(struct k_spinlock)` 是 0；`nm` 顯示 `_sched_spinlock`、`sem_lock`、`work_lock` 在同一個位址 `0x2000089d`。改 `apps/lab` 後位址可能改變，要重查。
- 「動手改」：`wait_low` 的優先級從 6 改成 5，輸出變成 `wait_queue: order=LH ret=0,0`。用暫存副本 build 並執行過。

## 只依原始碼、沒有實測的部分

- 多核、`CONFIG_SPIN_VALIDATE`、`CONFIG_WAITQ_SCALABLE` 的行為。
- 第 3 回：`k_sched_unlock` 加 1 之後、重新選人之前的中間狀態。
- 第 6 回：由優先級 7 的執行緒或 ISR 呼叫 give 時會不會換人。
- 在 ISR 裡呼叫 `z_pend_curr` 會 `k_panic()`。
- 第 3 回的計時器到期時間（第 10～20 ms 之間、晚 20～30 ms）和第 5 回的睡眠時間（10～20 ms、大約 70～80 ms）：由 `kernel/timeout.c` 多算 1 個 tick 推算，沒有量。

## 補圖（2026-12-30）

沒有新的實測。圖裡的數字都來自正文、`verify/ch07-*.expected` 和序列埠輸出；標「依原始碼」的部分沒有量時間。

- 第 1 回 `race`（anim，取代表 `race`）：看懂中斷插在「讀」和「寫」之間，為什麼其中一次加法會消失。讀過 `z_impl_k_sem_give`；步驟依 objdump 的三個動作推演，沒有實際撞出這個錯誤。
- 第 1 回 `nest`（timeline，取代表 `nest`）：看懂內層解鎖為什麼不會打開中斷。讀過 `arch_irq_lock`、`arch_irq_unlock`、`lab_irq_nested`；key 和 BASEPRI 是輸出值，「一律寫 0」是假設，沒有執行。
- 第 2 回 `why`（tree，取代表 `why`）：看懂 spinlock 有兩道門，單核只需要「關中斷」那一道。讀過 `k_spin_lock`、`k_spin_unlock`；其他 CPU 那一排依原始碼，B10 沒有。
- 第 3 回 `res`（timeline，取代表 `res`）：看懂同一個計時器在兩種鎖裡，ISR 差在準時執行或等到解鎖。讀過 `lab_irq_lock`、`k_sched_lock`；次數是輸出值，到期時刻（10～20 ms）由原始碼推算，沒有量。
- 第 3 回 `un`（anim，取代表 `un`）：看懂被延後的換人在 `k_sched_unlock` 返回之前補上。讀過 `k_sched_lock`、`k_sched_unlock`、`z_sched_lock_reschedule`、`reschedule`、`need_swap`、`lab_sched_lock`；`coop_ran` 是輸出值，第 4、5 步的先後依原始碼。
- 第 4 回 `wq`（anim，取代 memory 圖 `wq`）：看懂加入時跟誰比、停在哪裡，叫醒時為什麼只取排頭。讀過 `add_to_waitq_locked`、`z_priq_simple_add`、`z_priq_simple_best`；low、high 的順序有 GDB 值，X（優先級 6）是假想的，依 `z_sched_prio_cmp` 等於 0 時不插隊推得。
- 第 5 回 `gap`（timeline，取代表 `gap`）：看懂 ISR 落在空檔裡，叫醒為什麼落空。讀過 `lab_lost_wakeup`、`flag_timer_isr`、`z_impl_k_wakeup`；到期和睡醒的時刻由原始碼推算，沒有量。
- 第 5 回 `hand`（timeline，取代表 `enter`）：看懂自己先解鎖會露出空檔，把鎖交給 `z_pend_curr` 就不會。讀過 `z_impl_k_sem_take`、`z_pend_curr`；上半是假設的錯誤寫法，順序依原始碼。
- 第 5 回 `exc`（anim，取代表 `exc`）：看懂中斷打開時，high 已經在隊伍裡。讀過 `z_pend_curr`、`pend_locked`、`arch_swap`；第一個例外是 15、第二個是 14、當時的狀態和排頭是 GDB 值，SysTick 是手動掛起的，它沒有 give。
- 第 6 回 `run`（timeline，新增）：看懂被叫醒只是能跑，要等 main 讓出 CPU 才輪到。讀過 `reschedule`、`need_swap`、`lab_wait_queue`；先後來自 `order=HL` 和第一次 give 時 `cache is main=1`，沒有量時間。
- 第 6 回 `to`（anim，取代表 `to`）：看懂兩條路都回到 ready queue，只有 give 會把 -11 改成 0。讀過 `z_sched_wake`、`z_unpend_first_thread_locked`、`z_thread_timeout`、`z_sched_wake_thread_locked`、`arch_swap`；回傳值是 GDB 值，兩次等待先後發生，畫在一起只是為了比較，離開隊伍和放回 ready queue 的先後依原始碼。

審查：P1 1 個、P2 5 個，已修。仍未確認：無新增，沒有實測的部分見上面各行和「只依原始碼、沒有實測的部分」。
