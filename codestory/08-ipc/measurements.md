# Ch8 實測值與製作紀錄

build：`B11`（`build-ipc`，本 repo 的 `apps/ipc`）。重跑：`PORT=24800 verify/run.sh ch08-sem ch08-pi ch08-restore ch08-cvev ch08-queue ch08-msgq ch08-pipe ch08-mbox` 和 `verify/serial.sh ~/zephyrproject/build-ipc/zephyr/zephyr.elf`。

## 2026-12-25 實測

- 序列埠全部 18 行見 `apps/ipc/src/main.c` 各段的 `printk`；重點：`pi_sem: low_prio=8 order=MH high_waited=160ms`、`pi_mutex: low_prio=4 order=HM high_waited=30～40ms`、`pi_two: both=4 after_a=6 after_b=8`、`pi_timeout: ret=-11 low_prio=4 then 8`。毫秒值受 10 ms tick 和 QEMU 影響，只看大小。
- 2026-12-25 重跑（雲端 QEMU）：不帶 `-icount` 時 `pi_sem` 多為 130～140 ms、`pi_mutex` 30～40 ms；帶 `-icount shift=6,align=off,sleep=off` 時 3 次都是 130 和 30 ms。電腦很忙時會變大（量到過 260 和 80 ms），上一行的 160 ms 應該也是這樣來的（未確認）。頁面改用 130～140 ms，等於 mid 的 100 ms 加上 low 剩下的 30～40 ms。
- GDB：`verify/ch08-*.expected`。
- 「動手改」：`ipc_condvar_demo` 的 `k_condvar_broadcast` 改成 `k_condvar_signal`，輸出 `woken=0 done=1`。用暫存副本 build 並執行過。
- 第 9 回 close：暫存副本加 `k_pipe_close` 後 `close: write=-32 read=3 read=-32`。
- `k_busy_wait` 量的是經過時間，被插隊的時間也算在內；範例改用 1 ms 一段的 `work_ms`。
- `K_MUTEX` 兩把鎖的情節要讓 mid 先排進 b 的隊伍，否則 low 被提高到 4 之後 mid 沒有機會執行。

## 進度

- 第 1–10 回完成，build.js、check.js 0 fail 0 warn。

## 只依原始碼、沒有實測

- 多層等待鏈、死結偵測、`CONFIG_PRIORITY_CEILING` 非預設值。
- `k_queue_alloc_append`、`k_pipe_reset`、`k_mbox_async_put`、`k_msgq_put_front`。
- 逾時降級不沿鏈傳遞（第 4 回）。

## code-walkthrough

- codeviz/08-ipc：pi-intro、pi-overview、pi-detail、msgq-intro、msgq-overview（layout-pi.js、layout-msgq.js 各一張地圖）。

## 驗收（最後一次）

- build.js、check.js：10 頁 0 fail 0 warn；walkthrough 5 頁 ok；verify 8 支 ch08-* 全部 ok。
- layout-check.js（1440、1024、390，深淺色）：無遮擋、無橫向溢出、無 JS 例外；只有模板按鈕低於 32px。
- 程式碼面板亂碼已修：gen-lib.js 預設改用 utf8，頁面記下 `meta.encoding`，check.js 依它重讀（舊頁面沒有這一欄時用 latin1）。

## 章節審查後的修正（2026-12-25）

- ready queue 同優先級的順序：GDB 停在 `z_pend_curr`，`runq.queues[20]` 排頭 t_high、排尾 t_low；`runq.queues[22]` 排頭 t_mid、排尾 t_low。圖解頁原本把 low 畫在前面，已改成後放的排後面。
- `verify/serial.sh` 不帶參數跑的是 B10。本章要帶 `~/zephyrproject/build-ipc/zephyr/zephyr.elf`。

## 補圖（2026-12-30）第 6–10 回

圖中的值都取自 `verify/ch08-*.expected` 和序列埠輸出，沒有新的量測。「誰先跑」由範例的優先級（main 0、t_mid 5、t_low 6）和原始碼推出。

- 第 6 回 `cond`（tree，取代表格 cond）：看懂 any 和 all 用同一個交集，但判斷規則不同。讀過 `are_wait_conditions_met`。
- 第 6 回 `post`（anim，取代表格 post）：看懂一次 post 會問完整條隊伍，只叫醒條件成立的人，位元留著。讀過 `k_event_post_internal`、`event_walk_op`、`z_sched_waitq_walk`、`z_sched_wake_thread_locked`。`event->events` 在走訪完才寫回，圖中先畫，旁白和圖說都有寫。
- 第 6 回 `rs`（timeline，取代表格 rs）：看懂 reset 在檢查之前清除，舊事件不算。讀過 `k_event_wait_internal`。清除、檢查、等待的順序依原始碼，沒有量時間。
- 第 7 回 `who`（tree，取代表格 who）：看懂 fifo 和 lifo 只差放的那一頭。讀過 `k_queue_append`、`k_queue_prepend`、`queue_insert`。
- 第 7 回 `list`（tree，取代 chain list）：看懂「下一筆」寫在資料自己的第一格。讀過 `queue_insert`；head、tail、next 是 GDB 實測（ch08-queue）。
- 第 7 回 `hand`（anim，取代表格 hand）：看懂有人在等時，位址直接寫進 `swap_data`，串列一直是空的。讀過 `queue_insert`、`z_impl_k_queue_get`、`z_sched_wake`、`z_thread_return_value_set_with_data`。
- 第 8 回 `ring`（anim，取代表格 ring）：看懂兩個指標繞圈、全空和全滿要靠筆數分辨。讀過 `put_msg_in_queue`、`z_impl_k_msgq_get`。每一步的 R、W、used 和內容是 GDB 實測（ch08-msgq）；同一次 put 裡指標和 memcpy 的先後依原始碼。
- 第 8 回 `full`（tree，取代表格 full）：看懂收方把等待送方的訊息補進同一格。讀過 `z_impl_k_msgq_get`。前後的 R、W 和內容是實測，三個動作的先後依原始碼。
- 第 8 回 `dir`（tree，取代表格 dir）：看懂有收方在等時只抄一次，不碰緩衝區。讀過 `put_msg_in_queue`。
- 第 9 回 `wr`（anim，取代表格 wr）：看懂 12 B 怎麼分兩批通過 8 格。讀過 `z_impl_k_pipe_write`、`z_impl_k_pipe_read`、`wait_for`、`ring_buf_put`、`ring_buf_put_ptr`、`ring_buf_get`。IJKL 落在第 0–3 格是依原始碼推出，沒有量。
- 第 9 回 `rd`（timeline，取代表格 rd）：看懂被叫醒不等於馬上執行。讀過 `z_impl_k_pipe_read`、`z_impl_k_pipe_write`。順序依原始碼，沒有量時間。
- 第 9 回 `dr`（tree，取代表格 dr）：看懂兩次寫入直接湊滿一個讀取，湊滿才叫醒。讀過 `copy_to_pending_readers`。
- 第 10 回 `match`（anim，取代表格 match）：看懂配對只改兩張描述子，資料還在送方，所以送方要等。讀過 `mbox_message_match`、`mbox_message_put_walk_op`、`mbox_message_put`。每個欄位的先後依原始碼。
- 第 10 回 `tl`（timeline，取代表格 tl）：看懂資料抄走之前送方一直睡著。讀過 `k_mbox_get`、`k_mbox_data_get`、`mbox_message_dispose`。約 40 ms 是既有實測，其餘長度不按比例。
- 審查（第 6–10 回）：P1 0 個、P2 6 個，已修。未確認：pipe 單子上的 `used`、IJKL 落在哪幾格、mailbox 各欄位更新的先後，都只依原始碼。

## 補圖（2026-12-30）第 1–5 回

- 第 1 回 `give`（anim，取代同名表）：沒人等，名額放桌上、滿了丟掉；有人等，名額直接交給排頭，count 不動。讀過 `z_impl_k_sem_give`、`z_impl_k_sem_take`、`z_sched_wake`、`ipc_sem_demo`。前 5 步和範例相同；第 6、7 步是假設改呼叫 give，依原始碼，沒有量。
- 第 1 回 `rst`（tree，取代同名表）：give 只叫醒排頭給 0，reset 叫醒全部給 -11。讀過 `z_impl_k_sem_reset`。三個等待者是舉例，範例只有一個。
- 第 2 回 `lv`（timeline，取代同名表）：內層解開時鎖還是 main 的，最後一層才交接。讀過 `z_impl_k_mutex_lock`、`z_impl_k_mutex_unlock`、`ipc_mutex_demo`。值來自 `ch08-sem.expected`，長度不按比例。
- 第 2 回 `hand`（anim，取代同名表）：先換 owner 再叫醒，所以別人搶不走。讀過 `z_impl_k_mutex_unlock`、`z_unpend_first_thread_locked`、`ready_thread`。先後依原始碼；X 是假設的執行緒。
- 第 3 回 `inv`（timeline，取代同名表）：mid 插隊 100 ms，high 跟著多等。讀過 `ipc_pi_demo` 和三個 entry。130 ms 是上面 2026-12-25 帶 -icount 的實測；low 先跑的 20 ms 是 50 − 30 推出來的，沒有直接量。
- 第 3 回 `boost`（anim，取代同名表）：low 從第 8 列搬到第 4 列，high 睡著後輪到 low 而不是 mid。讀過 `new_prio_for_inheritance`、`adjust_owner_prio`、`z_thread_prio_set`、`z_pend_curr`。4、8 來自 `ch08-pi.expected`；拿出、改值、放回的先後依原始碼。
- 第 3 回 `pit`（timeline，新增）：和 `inv` 同一把尺，mutex 版 high 只等 30 ms。30 和 130 ms 同上，帶 -icount 的實測。
- 第 4 回 `rec`（tree，取代同名表）：orig_prio 一個數字，held_mutexes 串起 a、b。讀過 `z_impl_k_mutex_lock` 的快路。值來自 `ch08-restore.expected`。
- 第 4 回 `calc`（anim，取代同名表）：每次放鎖都從 8 重新算，看剩下的鎖的排頭。讀過 `held_mutexes_highest_waiter_prio`、`z_impl_k_mutex_unlock`、`two_low_entry`。4、6、8 是輸出；每次計算內的先後依原始碼。
- 第 4 回 `to`（timeline，取代同名表）：high 逾時醒來到真正跑起來之間，low 多借用 4 一小段。讀過 `z_impl_k_mutex_lock` 的逾時段、`update_cache`、`z_time_slice`、`move_current_to_end_of_prio_q`。4 和 8 是 GDB 值；「high 要等 low 的時間片用完」只依原始碼，多長沒有量。
- 第 5 回 `life`（anim，取代同名表）：睡著時放開鎖，main 才改得了旗標；醒來先拿回鎖，再檢查。讀過 `z_impl_k_condvar_wait`、`z_impl_k_condvar_broadcast`、`cv_waiter`、`ipc_condvar_demo`。先後依範例和原始碼。
- 第 5 回 `gap`（timeline，取代同名表）：mutex 先放開，condvar_lock 撐到換人，所以通知的人進不來。讀過 `z_impl_k_condvar_wait`、`z_pend_curr`、`resched`。先後依原始碼，沒有量。
- 第 5 回 `early`（timeline，取代同名表）：沒人等時，give 留下 count，signal 什麼都不留。讀過 `z_impl_k_condvar_signal`、`z_impl_k_sem_give`。condvar 那半是範例輸出，semaphore 那半依原始碼。
- 審查（第 1–5 回）：P1 0 個、P2 8 個，已修。未確認：`to` 的 ② 到 ③ 實際多長、semaphore 改呼叫 give 的第 6、7 步，都只依原始碼。
