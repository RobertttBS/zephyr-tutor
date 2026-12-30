# Ch14 實測值與製作紀錄

build：`B17`（`build-smp-app`，本 repo 的 `apps/smp`），對照 `B4`（`build-smp`，`samples/synchronization`）。
重跑：`PORT=25400 verify/ch14-run.sh`（aarch64 GDB、`qemu-system-aarch64 -smp cpus=2`，腳本副檔名 `.gdb64`）。

## 2026-12-25 實測

- `B4`：build 成功，QEMU 印出 `thread_a ... cpu 0`、`thread_b ... cpu 1` 輪流（單次觀察，配對不保證固定）。
- `B17` 序列埠：`verify/ch14-app.expected`。
- GDB：`verify/ch14-{percpu,spin,global,wake}.expected`。
- 動手改：`LOW_PRIO` 改成 `K_PRIO_COOP(3)`，暫存副本 build 執行 3 次，都是 `low_finished_first=1`、`latency_under_5ms=0`。

## 第 3 回：拿著 irq_lock 睡覺會卡死（範例的前一版）

`sleeper` 和 `other` 用優先級 5（會被時間切片）時，4 個 QEMU 平行執行，約幾十到一百多次出現一次永遠不結束。卡住時 GDB：
- thread 1（CPU0）在 `arch_cpu_idle`；thread 2（CPU1）在 `z_smp_global_lock` → `other_entry`。
- `timeout_list` 排頭是 `slice_timeout`（`dticks=3`），後面是 `sleeper_thread` 的 timeout。
- CPU1 `CNTV_CTL_EL0=0x5`（啟用且已到期）、`CNTV_CVAL_EL0=0x5f5e10`；CPU0 `CNTV_CVAL_EL0=0x4c4b4001c9c38`。
改成 `K_PRIO_COOP(2)` 後，同樣方式跑 240 次沒有再出現。

## 審查（2026-12-25）：放鎖路徑不看持有者

- `z_smp_release_global_lock` 只看換上來的執行緒。CPU0 的執行緒拿著 `irq_lock` 忙著執行時，CPU1 的執行緒呼叫 `k_thread_priority_set` 換人，`global_lock` 被清掉，第三個執行緒進了臨界區。`apps/smp/src/release.c`，序列埠 `global_release: other_got_lock_inside=1`。
- 暫存 app（沒有進 repo）量到：持有者用 `k_msleep`、`k_sem_take`、`k_yield` 換人時，別的 CPU 都拿不到鎖；持有者睡覺時，同一 CPU 的另一條呼叫 `k_thread_priority_set` 換人後，別的 CPU 拿到鎖。
- 持有者自己呼叫 `k_thread_priority_set`、沒有換人：GDB 停在 `holder` 拿著 `irq_lock` 忙等時，借它的身分呼叫一次。`global_lock` 1 → 0，層數 1 → 0，CPU0 上仍是 `holder`，中斷仍關著。重跑：`verify/ch14-run.sh ch14-selfprio`。

## 只依原始碼、沒有實測

- `arch_spin_relax` 的 FPU flush、ticket spinlock、IPI_OPTIMIZE、IPI work queue、halt 遠端執行緒。
- 實體硬體上的時序和快取行為。QEMU 不模擬快取。
- `z_sched_switch_spin` 真的轉圈的情況（需要兩個 CPU 剛好撞在一起）。

## code-walkthrough（codeviz/14-smp）

- `intro.html`（7 步）、`overview.html`（12 步）、`handoff.html`（13 步，`run`）。`handoff` 產生時比對 `verify/ch14-wake.expected`。
- 版面：1440、1024、390 三個寬度、深淺兩色跑 `layout-check.js`，沒有遮擋和橫向溢出。
- `layout-check.js` 回報按鈕高度不到 32px，來自共用版型（`tools/`），本章沒有改。

## 補圖（2026-12-30）

沒有新的量測。數字都來自上面的紀錄和 `verify/ch14-*.expected`。

| 回 | 圖 id | 圖型 | 看完會懂什麼 | 讀過的原始碼 | 順序和值的依據 |
|---|---|---|---|---|---|
| 1 | `tp`（取代同名表） | tree | 程式只有一份，分岔點是各自的 `tpidrro_el0` | `z_prep_c`、`arch_secondary_cpu_init`、`arch_curr_cpu` | `current` 的值來自 `ch14-percpu` |
| 1 | `boot`（取代同名 chain） | timeline | CPU1 初始化完還要等旗標才能挑人 | `z_smp_init`、`start_cpu`、`arch_cpu_start`、`smp_init_top`、`z_init_cpu` | 順序只讀原始碼，沒有量時間 |
| 1 | `rq`（新增） | anim | 正在跑的人為什麼不能留在 `ready_q` | `next_up`、`queue_thread`、`dequeue_thread`、`should_queue_thread` | 舉例，只讀原始碼 |
| 2 | `lost`（取代同名表） | anim | 兩邊都關中斷，加法還是會被蓋掉 | `add_worker`（`apps/smp`） | 7、8 是舉例；真的會漏算見 `ch14-app` 的 `lost=1` |
| 2 | `spin`（取代 struct `w`） | timeline | 持有鎖多久，另一個 CPU 就空轉多久 | `k_spin_lock`、`k_spin_unlock`、`arch_spin_relax` | 等待狀態來自 `ch14-spin`；解鎖後的順序只讀原始碼 |
| 3 | `sleep`（新增） | timeline | 拿著 `irq_lock` 睡覺，`global_lock` 不會放 | `sleeper_entry`、`other_entry`、`do_swap`、`swap_switch`、`z_smp_swap_prepare` | `ch14-global`、`ch14-app`；長度不按比例 |
| 3 | `rel`（取代同名表） | anim | 別人換人時會清掉持有者的鎖 | `release.c`、`k_thread_priority_set`、`z_thread_prio_set`、`z_reschedule_irqlock`、`swap_switch`、`z_smp_release_global_lock` | 結果來自 `global_release: other_got_lock_inside=1`；中間各步只讀原始碼 |
| 3 | `hang`（取代同名表） | tree | 三樣東西互相等，所以全部停住 | `z_smp_global_lock` | 本檔「第 3 回：拿著 irq_lock 睡覺會卡死」 |
| 4 | `roles`（取代同名表） | tree | `high` 只有 CPU0 能去 | `apps/smp/src/main.c` | `ch14-wake` 的 `give`、`high_before` |
| 4 | `calc`（取代同名表） | anim | 拿走別人的位元、留下自己的 | `flag_ipi`、`signal_pending_ipi`、`send_ipi` | 0 → 3 → 2、`target_list=0x1` 來自 `ch14-wake`；`cpu_bitmap` 的中間值是照程式算的 |
| 5 | `when`（新增） | timeline | 換人在處理函式之後、返回之前 | `_isr_wrapper`、`z_arm64_irq_done`、`z_sched_ipi`、`z_get_next_switch_handle` | 先後順序來自 `ch14-wake`；長度不按比例 |
| 5 | `sw`（取代同名 chain） | anim | `switch_handle` 是「存好了」的旗標 | `z_get_next_switch_handle`、`z_sched_switch_spin`、`z_arm64_context_switch` | 假想情況，只讀原始碼。B17 的 `low` 固定在 CPU0，CPU1 不會挑到它 |

審查：P1 3 個、P2 7 個，已修（`sw`、`spin`、`calc`、`sleep`、`hang`、`roles` 和題庫第 3 回的兩處指向）。
未確認：`sw` 的等待迴圈真的轉圈、`sleep` 解鎖後 `other` 拿到鎖的時刻、`boot` 的先後，都只讀原始碼。
