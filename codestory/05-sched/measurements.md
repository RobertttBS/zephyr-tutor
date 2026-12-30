# Ch5 實測值與製作紀錄

2026-12-22 從 `.ai/RECORD.md` 移來，內容沒有改寫。文中的 scratchpad 腳本已不存在；可重跑的量測在 `verify/`。

- 2026-12-05 Ch5 審查修正（已驗證：build/check 通過，第 1、2、5、6 回改動段落已截圖抽查）：
  - P1：ch02 `should_preempt` 與 ch06 `slice_reset`、`z_time_slice` 的 skip 範圍；ch06 `bt` 圖 `z_time_slice` depth 3；「六塊」；`ctz.html` 改成每行 C 一個子函式（addApp/addBit/addCi、remDeq/remClr/bestIndex），第 2–4、8–11 步的狀態逐步變化；notes「前 15 步」。
  - P2：「優先級數值 ≥ 0」、z_time_slice 補重設的原因（`sched.c:89` 只在 `thread != _current` 重設）、layout 標明偏移從 `_kernel` 起算、remove 任何一格變空都重算、`0xff00` 以 main 為例、「三個部分」。
  - 補強：第 1 回 §4 加 5 種 `preempt` 狀態表（2 列標「推算」）與二補數一句；第 5 回 §2 加 rbit 前後位元圖；首次出現的 O(1)/O(N)/O(log N)、little endian、`unlikely`、IPI 補白話。
  - 跳過：「讓 thread_b 跑 k_busy_wait 觀察自然輪轉」的延伸實驗提示，因為沒有實測，不寫進正文。
  - 工具：`~/.claude/skills/code-story/scripts/story-lib.js` 的 skip 結尾改成「從起點往後第一個符合的行」（備份在 `~/.claude/backups/2026-12-05-story-skip-end/`），所以 `*/`、`}` 可以當 skip 結尾。

### 2026-12-05: Ch5 回目表（6 回）並改用 `B7`

Status: Accepted（使用者以 /goal「實作 ch 05」指示直接製作，回目表未另外等確認，沿用 Ch4 先例）
Decision: Ch5 用 `B7` 而非 `B1`。`B1` 只有 main 進 ready queue；`B7` 排程設定相同（MULTIQ、TIMESLICING、TIMESLICE_SIZE=20、TIMESLICE_PRIORITY=0、METAIRQ=0、COOP 16、PREEMPT 15），有 main prio 0、thread_a/thread_b prio 7。6 回：1 優先級數字、2 should_preempt/cache、3 三種 ready queue、4 MULTIQ add/remove、5 rbit+clz 選人、6 時間片（大完結）。
Evidence（2026-12-05 GDB，`B7`，腳本在 scratchpad c5a–c5d.gdb，暫存）:
- `sizeof(struct _priq_mq)`=264（queues 256 + bitmask 4 + cached_queue_index 4）；runq @0x200003f4（_kernel+24）、bitmask @0x200004f4（+280）、cached_queue_index @0x200004f8（+284）；queues[16]@0x20000474、[23]@0x200004ac、[31]@0x200004ec。
- 停在 main：main prio 0 preempt 0x0、thread_b prio 7 preempt 0x7 state 0x80、idle prio 15 preempt 0xf；bitmask 0x810000、cached_queue_index 16、cache=main；queues[16]={main}、queues[23]={thread_b}、queues[31] 空（指回自己）；slice_ticks=2、slice_max_prio=0。thread 位址：main 0x20000250、thread_b 0x20000060、thread_a 0x20000100、idle 0x200001b0。
- main.c:127（`k_thread_start` 之後）：bitmask 仍 0x810000、index 16、cache=main、current=main；queues[23] head=thread_b tail=thread_a。
- thread_b 入口：index 23、cache=thread_b、bitmask 0x800000、main state 0x08、queues[16] 空。
- 正常執行（不停在 thread_b 入口）到 thread_a 入口：queues[23]={thread_a}、thread_b state 0x2（pending on thread_b_sem 0x20000050）；thread_a 的 k_busy_wait 期間 z_time_slice 到期 4 次，佇列只有 thread_a，不換人。
- 停在 thread_b 入口再繼續：z_time_slice 前 q23 head=b tail=a，下一次 head=a tail=b；到 thread_a 入口時 thread_b state 0x80、q23 head=a tail=b（GDB 暫停造成時間片到期）。
- 補量（c5g/c5h）：`z_cstart` 時 bitmask 0、index 0；`z_sched_init` 後 bitmask 0、index 31、queues[0] 指回自己（0x200003f4）；`bg_thread_main` 入口 bitmask 0x10000、index 16、cache=current=main；正常執行到 thread_a 入口 thread_b `pended_on`=0x20000050，`thread_b_sem.wait_q.waitq` head=tail=thread_b。
- idle 入口：bitmask 0、index 31、cache=idle、thread_a state 0x4、thread_b 0x2。
- slice_timeout 呼叫鏈：sys_clock_isr → timer_core_announce_from → sys_clock_announce_locked（timeout.c:417），z_time_slice 在 timeout.c:431。
- objdump：`rbit r3,r3` + `clz r3,r3` 在 0x136e（z_sched_unready_locked 內）、0x15b0（z_sched_halt_thread_locked 內），結果寫 [rX,#284]。

### 2026-12-05: Ch5 code-walkthrough

Status: Accepted
Decision: `codeviz/05-sched/`：intro（11 步 concept）、overview（11 步 narr，B7 正常執行從開機到 idle，數值為 GDB 實測）、`ctz.html`（OUTLINE 標的 detail 頁，17 步 run：JS port 執行 z_priq_mq_add/remove/best_queue_index/best 與逐位元 rbit/clz，第 ⑤ 階段是假想 prio −3 執行緒的換輸入）。只自動做 1 個 detail 頁（上限 2），overview 的 4 個 drill 都落在 `ctz.html`。
Verification: code-walkthrough build.js：3 頁 ok；overview、ctz、intro 各截圖 1 步目視。

## 補圖（2026-12-30）

沒有新的量測。圖上的實測值都來自上面的紀錄和 `verify/ch05-*.expected`。

- 第 1 回 `coop`（timeline，取代表 `half`）：同一個重要的執行緒在中斷裡醒來，可搶佔的馬上被換下，cooperative 的會先跑到自己讓出。讀過 `ready_thread`、`update_cache`、`should_preempt`、`z_arm_exc_exit`。優先級 -5、7、-1 是舉例；順序依原始碼，沒有量時間。
- 第 1 回 `lock`（anim，取代 struct `lock`）：上鎖只改 `sched_locked`，`preempt` 就跨過 `0x7f`。讀過 `k_sched_lock`、`k_sched_unlock`、`thread_is_preemptible`。一層的值是實測，第二層（`0xfe00`）是推算。
- 第 2 回 `stay`（anim，新增）：進 ready queue、寫進 cache、真的上場是三件事，鎖擋的是第二件。讀過 `ready_thread`、`next_up`、`update_cache`、`should_preempt`、`z_sched_lock_reschedule`、`reschedule`。解鎖前和 coop 入口的狀態是 `ch05-lab` 實測，中間步驟依原始碼。
- 第 3 回 `walk`（anim，取代 queue `sq`）：SIMPLE 放進去要從頭一個一個比。讀過 `z_priq_simple_add`、`z_sched_prio_cmp`。沒有實測；X（-3）是假想的執行緒。
- 第 3 回 `rb`（tree，取代表 `rbcmp`）：先比優先級、再比 `order_key`，最左邊最重要。讀過 `z_priq_rb_lessthan`、`z_priq_rb_add`、`z_priq_rb_best`、`rb_insert`、`fix_extra_red`、`rotate`。樹的形狀依原始碼推出，沒有實測。
- 第 4 回 `rq`（anim，取代 memory `rq`）：排進自己那一格，位元才變 1；格號只在更重要時改。讀過 `z_priq_mq_init`、`get_prio_info`、`z_priq_mq_add`。每加入一人後的值是實測；同一次 add 裡「接尾端 → 設位元 → 改格號」的順序依原始碼。
- 第 4 回 `rm`（tree，取代 memory `rm`）：那一格空了才清位元、重算格號。讀過 `z_priq_mq_remove`、`z_priq_mq_best_queue_index`。值是實測。
- 第 5 回 `flip`（anim，取代 memory `flip`）：先顛倒再從左邊數。讀過 `u32_count_trailing_zeros`；指令和 `0x800000`、23 來自上面的 objdump 和 GDB 紀錄；「直接 clz 會得到 8」是推算。
- 第 5 回 `pick`（tree，取代 struct `pick`）：用快取格號直接拿排頭。讀過 `z_priq_mq_best`。狀態是實測。
- 第 5 回 `empty`（tree，取代 memory `empty`）：全空時走到第 31 格，得到 NULL，換成 idle。讀過 `z_priq_mq_best`、`next_up`。狀態是實測，NULL 依原始碼。
- 第 6 回 `edge`（timeline，新增）：為什麼實際是 2 到 3 個 tick。讀過 `slice_reset`、`z_add_timeout`、`sys_clock_announce_locked`。到期的位置依原始碼算出，沒有量；「半個 tick」是舉例。
- 第 6 回 `rr`（anim，取代 memory `rot`）：到期時先動隊伍、再改 cache，中斷返回才換人。讀過 `slice_timeout`、`z_time_slice`、`move_current_to_end_of_prio_q`、`z_priq_mq_yield`、`update_cache`、`slice_reset`、`z_arm_exc_exit`。`B10` 兩個都跑得到是實測；20、40、60 ms 依原始碼推出，沒有量。原本 `rot` 的 `B7` 前後順序移到圖後正文。
- 第 6 回 `run`（timeline，新增）：main、thread_b、thread_a、idle 誰接誰，對照最好的格號。讀過 `samples/synchronization/src/main.c`、`z_impl_k_sem_take`、`z_impl_k_sem_give`、`add_to_waitq_locked`、`unready_thread`。main → thread_b → thread_a → idle 是實測；thread_a 睡醒之後的順序依原始碼。長度不按比例。

審查：P1 0 個、P2 5 個，已修；另改 1 處正文（第 3 回：紅黑樹的步數上限）。QEMU 沒有重跑，圖上寫「依原始碼」的順序仍未實測。
