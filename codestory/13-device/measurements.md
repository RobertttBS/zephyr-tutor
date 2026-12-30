# Ch13 實測值與製作紀錄

- 2026-12-25：回目表 5 回完成。build：B1（build）、B16（build-device-app）。
- 動手改：暫存副本把 broken_uart_init 改成 return 0，build-device-lab 執行得 ready broken=1、init_res=0 binding=1、len=1。
- 量測：verify/run.sh ch13-struct ch13-init ch13-poll ch13-poly（PORT=25300）。
- 實體板上時脈未開就寫 UART 暫存器的結果未確認。
- 第 1–5 回 build.js、check.js 通過。
- 第 1–5 回、intro、overview 完成。桌機 1100、手機 500 截圖看過；手機上寬圖改用表格或單欄流程圖。
- overview 不做 detail 頁：沒有跨多步才看得出的資料變化。
- 發現：SoC 的 UART 時脈開啟（SYS_INIT，50_SUB_0_）排在三個 UART 裝置初始化（50_SUB_00018_…）之後；QEMU 量到進入時 RCGC1=0x0。
- 2026-12-25 審查：修 DEVICE_DT_GET 寫錯節點的敘述（DT_NODELABEL(nope) 實測是編譯錯誤 undeclared，不是連結錯誤；啟用但沒 driver 的 DT_NODELABEL(sysclk) 才是連結錯誤 undefined reference）；動手改在暫存副本重跑通過。

## 補圖（2026-12-30）

- 第 1 回 `dev`（tree，取代原本的 struct `dev`）：struct device 的欄位存的是位址，東西在別處。數值取自 verify/ch13-struct.expected。讀過 `struct device`、`Z_DEVICE_INIT`。
- 第 1 回 `who`（anim，取代 flow `f`）：函式只有一份，換一個 dev 就寫到另一個 UART。讀過 `uart_stellaris_poll_out`、`poll_tx_ready`。UART0 那次是 verify/ch13-poll.expected；UART1 那次是假想的呼叫，沒有執行，暫存器位址取自 zephyr.dts。
- 第 1 回 `reg`（tree，取代 table `g`）：欄位照大小疊起來，偏移就是前面欄位的總和。讀過 `struct _uart`。
- 第 2 回 `gen`（anim，取代 table `e`）：每展開一次就多一組五個變數，api 只有一張。讀過 `UART_STELLARIS_INIT`、`DEVICE_DT_DEINIT_DEFINE`、`Z_DEVICE_DEFINE`、`Z_DEVICE_BASE_DEFINE`、`Z_DEVICE_INIT_ENTRY_DEFINE`、`Z_DEVICE_STATE_DEFINE`；n 對應哪個 UART 取自 devicetree_generated.h 的 `DT_N_INST_<n>_ti_stellaris_uart`。先後是巨集裡的書寫順序，不是量測。
- 第 3 回 `ram`（tree，取代 table `r`）：表在 Flash，兩個欄位指到 RAM 資料區的小格。位置取自 verify/ch13-struct.expected；UART2 的格子由 `nm build/zephyr/zephyr.elf` 確認（`uart_stellaris_dev_data_2`=0x2000001c、`__devstate_dts_ord_22`=0x20000038；同一個 ELF 的其他位址和 expected 全部相同）。
- 第 3 回 `cp`（anim，取代 flow `k`）：指標在 build 時就有，指到的 RAM 要等 arch_data_copy 才有內容。讀過 `z_prep_c`、`arch_data_copy`、`uart_stellaris_init`、`do_device_init`。順序依原始碼，沒有量時間；Flash 裡 state 的初值用 objdump 讀 device_states（載入位址 0x28b4）是 0。重新開機那一步沒有實測。
- 第 4 回 `two`（tree，取代 table `l`）：同樣格式的清單項目，看 dev 是不是 NULL 分成兩條路。值取自 verify/ch13-struct.expected 的 entry0、entry3。讀過 `z_sys_init_run_level`、`do_device_init`。
- 第 4 回 `cmp`（tree，新增）：00018_ 和 0_ 在第二個字元就分出先後。讀過 `CREATE_OBJ_LEVEL`，順序對過 zephyr_final.map。
- 第 4 回 `walk`（anim，取代 table `o`）：照清單走，每走一筆就多一樣東西能用。順序、UART0、UART2 的 true、RCGC1 取自 verify/ch13-init.expected；UART1 的 true 和「下一階段開頭就停」依原始碼。讀過 `uart_console_init`、SoC 的 `uart_stellaris_init`。
- 第 5 回 `poly`（anim，取代 table `y`）：同一行 uart_poll_out，查到哪張 api 就走到哪個 driver。讀過 `z_impl_uart_poll_out`、`ram_uart_poll_out`、`say`、`main`。結果取自序列埠輸出和 verify/ch13-poly.expected。
- 第 5 回 `gate`（tree，新增）：失敗記在 state，uart_poll_out 走 api，不經過 state。讀過 `z_impl_device_is_ready`、`z_impl_device_get_binding`、`z_impl_uart_poll_out`。結果都是 B16 實測。
- 題庫 05-one-api 第 4 節確認 1 的兩句 evidence 改引用 `poly` 的旁白。
- 審查：P1 0 個、P2 9 個，已修。仍未確認：重新開機後再抄一次（只依原始碼）、UART1 的 initialized 變成 true（只依原始碼）、呼叫 UART1 的 poll_out（假想）。
