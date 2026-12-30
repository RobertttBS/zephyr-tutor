# Ch10 實測值與製作紀錄

build：`B14`（`build-user-app`，本 repo 的 `apps/userspace`，`mps2/an385`）與 `B3`（`build-user`）。
全部可以重跑：`PORT=25000 verify/run.sh ch10-kobj ch10-svc ch10-deny ch10-b3`。
`run.sh` 的 QEMU 命令寫死 `lm3s6965evb`；腳本第二行的 `# qemu: -machine mps2-an385` 後出現者生效，實測可用，不需要自有的 run 腳本。

## 2026-12-25 實測

- B3 序列埠：`Hello World from UserSpace! (mps2/an385)`。
- B14 序列埠：alice 寫分享變數、give granted_sem、access_check 回 -1、give other_sem 得到 `ZEPHYR FATAL ERROR 3: Kernel oops`；bob 寫 `kernel_secret` 得到 `MPU FAULT`、`MMFAR 0x20000868`、reason 19。
- 物件表：B14 22 筆，B3 18 筆。`CONFIG_DYNAMIC_OBJECTS` 未開，`nm` 顯示 `k_object_find` 與 `z_object_gperf_find` 同在 `0x000000c0`。
- GDB 在 user mode 停下時讀不到 MPU 暫存器（`0xE000ED90`），要停在特權模式的函式裡讀。
- 「動手改」：多給 alice `other_sem` 權限後，`access_check=0`、`alice: still alive`、`main: other count=1`，bob 仍被中止。用暫存副本 build 到 `build-user-app-lab` 並執行過。

## 只依原始碼、沒有實測的部分

- 亂填位址時 `k_object_find` 回 `NULL`；`-EBADF`、`-EINVAL` 路徑。
- `CONFIG_DYNAMIC_OBJECTS=y` 的 dlist 查找。
- `CONFIG_LOG=y` 時印出的權限錯誤訊息。
- 多核。

## code-walkthrough（codeviz/10-userspace）

- 頁面：intro（8 步 concept）、overview（14 步 narr）、stack（15 步 run）。
- stack.html 的 port 會把算出的 PSP、LR 和 `verify/ch10-svc.expected` 比對，不一致就建置失敗。
- 2026-12-25 章節審查：用 headless Chrome 看過三頁全部 37 步的 1100 與 500 寬。手機上地圖需左右滑動（viewer 既有行為）。

## 補圖（2026-12-30）

這次沒有重新量測。圖上的數字取自 `verify/ch10-*.expected`。

- 第 1 回 `birth`（tree，新增）：看懂 bob 在進自己的函式之前，先離開特權。讀過 `arch_new_thread`、`z_arm_userspace_enter`。順序依原始碼，沒有量時間。
- 第 1 回 `blk`（anim，取代 `chain`）：看懂寫入被擋、處理函式返回、只中止 bob、main 接著跑。讀過 `mem_manage_fault`、`z_arm_fatal_error`、`z_fatal_error`、`z_impl_k_thread_abort`、範例的 `run`。輸出文字是實測，步驟順序依原始碼。
- 第 2 回 `dom`（tree，取代 `dom` 表格）：看懂執行緒指向網域，網域列出分割區。讀過範例 `main`、`k_mem_domain_init`。
- 第 2 回 `swp`（anim，新增）：看懂換人時 region 2–4 怎麼改寫。讀過 `z_arm_pendsv` 的尾段、`z_arm_configure_dynamic_mpu_regions`、`mpu_configure_dynamic_mpu_regions`、`mpu_configure_regions`。main 和 alice 的內容是實測；bob 的內容和寫入順序依原始碼，沒有實測。
- 第 2 回 `over`（timeline，取代驗收的 `vt` 表格）：看懂一個位址落在幾格裡時，看編號最大的一格。範圍是實測的 MPU 暫存器值，位址軸按比例。
- 第 3 回 `frk`（anim，取代 `st`）：看懂核心換掉返回位址，例外結束就跳到 `z_arm_do_syscall`。讀過 `z_arm_svc`、`z_arm_do_syscall`。`0x20003bd8` 是頂端 `0x20003c00` 減 40 算出來的，沒有實測；步驟順序依原始碼。
- 第 4 回 `bld`（tree，新增）：看懂物件表要等連結出 `zephyr_pre1`、知道位址之後才能產生，最後一次連結才放進韌體（全部共 3 次連結）。讀過 `CMakeLists.txt` 的 `CONFIG_USERSPACE` 區段、`gen_kobject_list.py` 的 `write_gperf_table`。省略中間的 gperf 和佔位步驟。
- 第 4 回 `look`（anim，取代 `hk`）：看懂擋下假位址的是比對，不是算格號。讀過 `z_object_lookup`。`0x20000868` 的查詢依程式碼推得，沒有實測；它算到哪一格是舉例；三筆的先後取自 `verify/ch10-kobj.expected` 的 obj[8]、obj[9]、obj[19]。
- 第 5 回 `gate`（anim，取代 `q`）：看懂兩個 semaphore 在第三關分開。讀過 `k_object_validate`、`thread_perms_test`、`perms_test_index`。perms 和回傳值是實測，關卡順序依原始碼。
- 第 5 回 `trip`（timeline，新增，`ret` 表格保留）：看懂進去要經過例外，出來由核心自己放下特權。讀過 `z_arm_svc`、`z_arm_do_syscall`。順序依原始碼，沒有量時間。
- 審查：P1 3 個、P2 8 個，已修。仍未確認：bob 執行時的 MPU 內容、`kernel_secret` 的位址實際算到哪一格、`0x20003bd8`（算出來的）、各圖的步驟順序（依原始碼）。
