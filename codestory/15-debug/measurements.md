# Ch15 實測紀錄（2026-12-25）

Build：B6 `build-debug`（apps/debug）、B18 `build-debug-trace`（+trace.conf）、對照組 `build-debug-sentinel`（+sentinel.conf），board `qemu_cortex_m3`。

## 進度
- code-story 6 回完成，build.js / check.js 0 fail 0 warn。
- GDB：`PORT=25500 verify/run.sh ch15-hook-off ch15-hook-on ch15-sentinel ch15-analyzer ch15-fatal`

## 量測
- `z_impl_k_sem_give`：B6 100 byte、B18 112 byte；B6 的 ELF 沒有 `sys_trace_` 符號。
- B18：`trace: give=3 take=3`；hook 內 `basepri=0x20`。
- sentinel：`greedy` 在 `k_msleep` 的換人路徑被抓到，`thread_state` 0x4 → abort 後 0xc。
- analyzer（`west build -t run`）：worker 160 / 352 / 512。把 `scratch[200]` 改成 100：256 / 256 / 512（`worker_entry` 的 `sub sp` 由 #200 變 #104）。
- fatal：ipsr=6、CFSR=0x02000000、reason=30。
- coredump：9 段記憶體，`core.bin` 5957 byte；GDB `bt` 得 `average (total=51966, count=0)`，`p samples`=0，`p dbg_sem.count` 讀不到。

## 重跑 coredump
序列埠輸出存成 serial.log 之後，照第 6 回第 4 節的指令。需要 `~/zephyrproject/.venv` 的 python（系統 python 沒有 pyelftools）。

## 做法紀錄
- 寫到 0x60000000 在 QEMU lm3s6965 不會 fault，改用除以 0。

## code-walkthrough
- `codeviz/15-debug`：`intro.html`（9 步）、`overview.html`（12 步）。沒有 detail 頁。
- 在 1024 寬度，圖解區要左右捲 39px。原因是共用 viewer 的圖最小寬度是 600px。

## 補圖（2026-12-30）
只讀原始碼和舊的實測值，沒有重新量測。各圖的順序都讀自原始碼。
- 第 1 回 `gone`（anim，取代 `build`、`sub`）：看懂追蹤點在前置處理就被換掉，編譯器看不到它。讀過 `tracing_macros.h` 的 `!CONFIG_TRACING` 段、`z_impl_k_sem_give`。100 byte 是舊的實測值。
- 第 1 回 `asm`（tree，取代 `asm` 表）：看懂 B18 比 B6 多的兩個呼叫插在哪裡。內容取自原表的 objdump 結果，沒有重跑。
- 第 2 回 `link`（anim，取代 `call`）：看懂不必註冊，連結器會選一般函式、丟掉弱的。讀過 `tracing_user.c` 的 `sys_trace_k_sem_give_enter`、`apps/debug/src/main.c`。
- 第 2 回 `rounds`（timeline，取代 `loop`）：看懂三輪裡誰先跑、計數怎麼變。讀過 `main`、`worker_entry`、`z_impl_k_sem_take`、`z_impl_k_sem_give`。中途的 1/2、2/3 由原始碼推得，沒有量；最後的 3/3 是實測值。
- 第 3 回 `st`（tree，取代 `ovf`、`st`）：看懂記號為什麼放在最低處。讀過 `set_stack_sentinel`、`setup_thread_stack`。
- 第 3 回 `late`（anim，取代 `seq`）：看懂記號壞掉和被發現之間隔了一段時間。讀過 `greedy_entry`、`z_impl_k_sleep_ticks`、`z_swap_irqlock`、`z_check_stack_sentinel`、`ARCH_EXCEPT`。在 `k_sleep` 路徑被發現是實測；時間長度沒有量。
- 第 4 回 `tide`（anim，取代 `fill`、`mark`）：看懂返回只移動 SP，用過的痕跡還在。讀過 `fill_init_stack`、`setup_thread_stack`。160/352 是實測值，中途的深度是示意。
- 第 4 回 `cnt`（tree，取代 `cnt`、`gap`）：看懂為什麼從最低處數，空洞也算 used。讀過 `z_stack_space_get`。空洞位置是舉例，沒有量。
- 第 5 回 `trap`（anim，取代 `hw`）：看懂現場留在 crasher 的堆疊，處理程式用中斷堆疊並靠 PSP 找到它。讀過 `z_arm_fault_init`、`fault_s.S`、`z_arm_fault`。
- 第 5 回 `span`（timeline，取代 `order`）：看懂為什麼 coredump 要在停機之前。讀過 `z_fatal_error`、`k_sys_fatal_error_handler`、`arch_system_halt`。長度沒有量。
- 第 6 回 `trip`（anim，取代 `all`）：看懂 r0 的值怎麼變成文字、檔案，再變成 GDB 的 `total=51966`。讀過 `arch_coredump_info_dump`、`coredump_logging_backend_buffer_output`、`coredump_serial_log_parser.py`、`gdbstubs/arch/arm_cortex_m.py`。
- 審查：P1 3 個、P2 7 個，已修（P1：`trip` 的 `#CD:` 行、`st` 讓人以為記號會擋住寫入、`tide` 說 `worker` 的函式全部返回）。未確認：`asm` 兩欄的指令順序取自舊的 objdump 結果，這台機器沒有 ELF，沒有重跑；`trip` 的 `#CD:feca0000…` 由原始碼推得（標頭和暫存器分兩次輸出，各自一行），沒有拿實際序列埠輸出比對。
