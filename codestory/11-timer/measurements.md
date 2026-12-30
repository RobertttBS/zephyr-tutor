# Ch11 實測值與製作紀錄

build：`B12`（`build-timeout`，本 repo 的 `apps/timeout`）。對照組 `build-timeout-tick`（同一個 app 加 `-DCONFIG_TICKLESS_KERNEL=n`，只有 `ch11-tick` 用）。
重跑：`PORT=25100 verify/run.sh ch11-idle ch11-tick ch11-list ch11-expire ch11-cancel ch11-period ch11-load`。

## 進度

- code-story 5 回完成（回目表 → 第 1–5 回），build.js 和 check.js 0 fail 0 warn。
- code-walkthrough 完成：`codeviz/11-timer/` 的 intro（7 步）、overview（16 步）、delta（35 步，插入、到期、取消）。delta 的 port 和 `verify/ch11-list`、`ch11-expire`、`ch11-cancel` 比對。
- 版面：1100 與 500 寬截圖看過抽樣的節與步驟；`layout-check.js` 在 9 頁沒有遮擋和橫向溢出，只回報模板既有的小按鈕。

## 實測

- 序列埠（`verify/serial.sh build-timeout/zephyr/zephyr.elf`）：`idle_second: slept=101 ticks`、`three: order=BAC at=3,5,10 ipsr=15`、`cancel: order=BC at=3,10 count=2`、`periodic: status=3 at=4,7,10`、`sync: count=1 at=3`。
- `load:` 那一行在不帶 `-icount` 時是 `4,2,2`（主機時間讓倒數多走了一點），`west build -t run`（帶 `-icount sleep=off`）是 `5,3,3`。
- `ch11-idle`：tickless 睡 1 秒進 2 次 ISR；`ch11-tick`：101 次。
- `ch11-list`：`B=3 A=2 C=5`，`main=6`。`ch11-cancel`：`B=3 C=7`。
- `ch11-expire`：通報 3、2、5、6；`curr_tick` 103→106→108→113→119。
- `ch11-load`：LOAD = 599284、359027、359027。
- 「動手改」：`tm_a` 改成 `K_MSEC(20)`，輸出 `three: order=ABC at=3,3,10`。用暫存副本 build 並執行過（`serial.sh` 和 `west -t run`）。

## QEMU 時鐘的影響

- GDB 停下再繼續時，`-icount …,sleep=off` 會讓虛擬時間跳到下一個計時器期限，`curr_tick` 每停一次多 100。所以 ch11 的量測（`ch11-load` 除外）用 `sleep=on`。
- 不帶 `-icount` 時，主機忙碌（多個 QEMU 平行跑）會讓 tick 數抖動，也不採用。
- `ch11-load` 跑完才停一次，用 `sleep=off`（和 `west` 相同）。

## 只依原始碼、沒有實測的部分

- 實體硬體上 SysTick 一次最多約 1.4 秒（24 位元 LOAD，12 MHz），實際中斷次數未確認。確認方法：在實體板用 `ch11-idle.gdb` 同樣的中斷點計數。
- 多核、時間片、`SLOPPY_IDLE`、其他 timeout backend。

## 補圖（2026-12-30）

- 第 1 回 `cd`（anim，新增）：看懂 VAL 從 LOAD 往下數，到 0 才打斷 CPU，再自動重來。讀過 `sys_clock_driver_init`、`timer_driver_set_reload`、`elapsed`（`cortex_m_systick.c`）。寫暫存器的順序依原始碼；倒數和自動重來依同檔 `elapsed` 的註解，沒有量時間；改成 3 個 tick 是舉例。
- 第 1 回 `cmp`（timeline，取代同名表格）：看懂同樣睡 101 個 tick，中斷 101 次和 2 次的差別。讀過 `sys_clock_set_timeout`、`timer_core_arm`。次數取自 `ch11-tick`、`ch11-idle`；對照組每次中斷的位置是推算，沒有逐次量。
- 第 2 回 `seg`（anim，取代 `dl`）：看懂 dticks 是時間軸上的一段，插入只改長短，不移動到期點。讀過 `z_timeout_q_insert`、`z_add_timeout`。數值同 `ch11-list`。
- 第 2 回 `rm`（timeline，取代同名 memory）：看懂 A 的差值併給 C，C 的到期點不動。讀過 `z_timeout_q_remove`、`z_impl_k_timer_stop`、`z_try_abort_timeout`。數值同 `ch11-cancel`。
- 第 3 回 `arm`（anim，取代 `calls`）：看懂排頭換人才重設 SysTick。讀過 `z_add_timeout`、`next_timeout`、`timer_core_arm`。5、3、不呼叫同 `ch11-list`；第 1 步「最多 100 格」由 `next_timeout` 和 `TIMER_CORE_MAX_ARM_CYCLES` 推得，那一刻沒有量。
- 第 3 回 `wd`（timeline，取代 `tm`）：看懂要倒數的是 want 減 done。讀過 `timer_core_arm`、`timer_driver_set_reload`。rel 約 359,000 由 `ch11-load` 的 LOAD=359027 得到，done 約 1,000 是相減的結果。
- 第 4 回 `rem`（timeline，取代 `isr`）：看懂只通報滿格的 tick，零頭留到下一次。讀過 `sys_clock_isr`、`timer_core_announce_from`、`timer_core_delta_ticks`、`timer_core_advance_baseline`。通報 3 同 `ch11-expire`；零頭多長沒有量。
- 第 4 回 `lap`（anim，取代 `pop` 和 `loop`）：看懂中斷晚到時，curr_tick 仍在每個到期點停下來執行。讀過 `sys_clock_announce_locked`、`z_timeout_q_next_gap`、`z_timeout_q_advance`、`z_timeout_q_pop_due`、`reprogram_next`。「一次通報 5」是舉例，沒有實測；順序依原始碼。
- 第 5 回 `drift`（timeline，新增）：看懂從「應該到期的那一格」加週期，才不會越跑越晚。讀過 `z_timer_expiration_handler`、`z_add_timeout`、`elapsed`（`timeout.c`）。4、7、10 同 `ch11-period`；回呼長半格和下排是假設。
- 第 5 回 `syn`（anim，取代同名表格）：看懂到期函式怎麼把等待的 main 從 wait_q 放回 ready queue。讀過 `z_impl_k_timer_status_sync`、`z_timer_expiration_handler`。thread_state 和 status 同 `ch11-period`；最後次數歸零依原始碼，沒有量。
- 審查：P1 3 個、P2 11 個，已修。`cd` 圖說「B12 開機不到 1 個 tick 就把 LOAD 改長」取自 `ch11-idle`（main 睡著時 LOAD 已大於 1 個 tick，第一次中斷時 curr_tick 還是 0）。仍未確認：零頭的實際長度、實體板的中斷次數、`syn` 最後次數歸零的實測值。
