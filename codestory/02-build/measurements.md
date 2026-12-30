# Ch2 實測值與製作紀錄

2026-12-22 從 `.ai/RECORD.md` 移來，內容沒有改寫。文中的 scratchpad 腳本已不存在；可重跑的量測在 `verify/`。

### 2026-12-04: Ch2 回目表（6 回）與 /goal 直接製作

Status: Accepted（先依 /goal「完成 ch 02」直接製作；2026-12-04 完成後使用者確認回目表）
Decision: 6 回，順序跟 CMake 實際執行順序（DTS 先於 Kconfig，與 OUTLINE 列的順序相反）：1 west→cmake 與模組清單、2 DTS 疊成樹（dtlib/edtlib）、3 gen_defines 與 DT_* 巨集、4 Kconfig 片段合併、5 Kconfig 符號解析（含 DTS→Kconfig）、6 兩份產物進入編譯（大完結）。主角 UART0。
Evidence（2026-12-04）: dry-run `west -v build -n -p always …` 印出 pristine/cmake/cmake --build 三條指令；`--cmake-only` 重跑後 4 個產物 shasum 不變；scratchpad 實驗（`west build --cmake-only -d <scratch>`，非 build ID）：fresh 設定的 `.config`、`devicetree_generated.h` 與 B1 相同；a.conf `MAIN_STACK_SIZE=2048` 覆蓋成功（trace=assign a.conf:1）；b.conf `SERIAL=n` 只出 warning（UART_CONSOLE assigned y got n）不中止；d.conf 未定義符號 → `error: Aborting due to Kconfig warnings`；c.overlay 關 uart0 → `DT_N_INST_0_ti_stellaris_uart` 改指 uart1、NUM_OKAY=3→2。`uart_stellaris_dev_cfg_0`@0x22c0 = {0x4000c000, 0x00b71b00}；`uart_stellaris_dev_data_0`=0x1c200；`console_out` 載入常數 0x2124（`__device_dts_ord_18`）。

- Date: 2026-12-04
  Outcome: Ch2 依使用者貼上的審閱意見修正 7 個錯誤、補 4 處脈絡、加 5 處易懂說明。重點：disabled 節點也有 `DT_N_INST_*`（okay 排前、disabled 排後；只有 `DT_INST_FOREACH_STATUS_OKAY` 只列 okay），修正 ch03、series.json、overview 2 個 answer；ch05 驗收補 283≠284 的原因（`CONFIG_COMPILER_OPT` 空字串在 trace 記成 unset）與重跑 `--cmake-only` 後 `assign` 變 506；ch04 中止條件補 `check_no_promptless_assign` 與 `FORCED_CONF_FILE` 例外；ch06 指令表補 `bx lr`。
  Verification: code-story build 6 回 + check.js 0 fail 0 warn；codeviz build ok（2 頁 check ok）；ch03 §3、ch04 §5、ch06 §4 截圖目視正常。證據：scratchpad expC `DT_N_INST_2_ti_stellaris_uart DT_N_S_soc_S_uart_4000c000`；objdump `1d9c: bx lr`；fresh2 trace Counter。

- Date: 2026-12-04
  Outcome: Ch2 完成。code-story `codestory/02-build/` 6 回（west→cmake 15 分、DTS 疊樹 19 分、DT 巨集 16 分、Kconfig 合併 14 分、Kconfig 解析 17 分、大完結 14 分）；code-walkthrough `codeviz/02-build/` intro（8 步 concept）＋ overview（14 步 narr，4 個 lane）。README 加 Ch2 列。OUTLINE Ch2 補 ⚠（執行順序 DTS 先於 Kconfig、節點名是 uart@ 不是 serial@）。
  Verification: SPEC §5：(1) 回目表於完成後經使用者確認（2026-12-04）；(2)(3) build.js 0 fail、check.js 6 頁 0 fail 0 warn；(4) 每回至少 2 節 headless Chrome 截圖，修了截斷與重疊（ch01 流程圖、ch04 佇列與流程圖、ch05 select 與 DT 流程圖、ch06 總圖、目錄地圖、codeviz 的 cfg 方框與連線）；(5) GDB 實跑 1 次（斷點 console_out、`*0x1d9a`：dev=0x2124、config=0x22c0、r3=0x4000c000、r1=0x2a）、QEMU 實跑 1 次（Booting banner + Hello World）；(6) 本檔已更新。`?main` 只靠結構保證（deep aside 沒有被後文引用），未逐頁目視。
  Evidence 補充：`gcc -E -P` 展開 uart_stellaris.c 得 `.uart = (volatile struct _uart *)1073790976U`；`compile_commands.json` 106 筆，`-imacros …/autoconf.h` 與 `-I …/include/generated` 皆 106/106；`sources.txt` 5343 個 Kconfig 檔；Kconfig.dts 4160 個 DT_HAS_*，11 個為 y；.config-trace 來源分布 assign 4、default 210、select 66、imply 3、unset 423。

## 補圖（2026-12-30）

這次沒有新的執行期量測。圖上的位址和值都是正文原有的值，並用 `readelf` 重讀 `build/` 的產物核對過。

- 第 1 回 `rerun`（anim，取代流程圖 `gate`）：看完會懂改 `main.c` 和改 `prj.conf` 各要從哪一步重做，以及重跑設定的是 Ninja。讀過 `build.py` 的 `do_run`、`_run_build`，`zcmake.py` 的 `run_build`，`kconfig.cmake` 的 `CMAKE_CONFIGURE_DEPENDS`，`kconfiglib.py` 的 `write_autoconf`。`build/build.ninja` 的 `RERUN_CMAKE` 規則把 `prj.conf`、DTS 檔、Kconfig 檔和 `zephyr/.config` 列為輸入；`ninja -t deps` 顯示 105 個 `.obj` 全部依賴 `autoconf.h`。先後順序是讀原始碼和 `build.ninja` 得到的，審查時用另一個 build 目錄改檔重跑過（見下）。
- 第 2 回 `fold`（anim，取代 `props`）：看完會懂 `&uart0` 改的是原來那個節點，同名屬性只有一份。讀過 `dtlib.py` 的 `_parse_dt`、`_parse_node`、`_get_prop`、`_ref2node`、`_parse_assignment`；行號來自 `zephyr.dts.pre`。順序依原始碼，沒有逐步追蹤。
- 第 2 回 `cells`（tree，取代 `reg`）：看完會懂 `reg` 和 `interrupts` 的數字由誰決定意思。讀過 `edtlib.py` 的 `_init_regs`、`_init_interrupts`、`_interrupt_parent`，以及 `armv7-m.dtsi`、`arm,v7m-nvic.yaml`。
- 第 3 回 `shift`（tree，取代表格 `alias`）：看完會懂 instance 編號會重排，標籤不會。讀過 `edtlib.py` 的 `_init_luts`、`gen_defines.py` 的 `write_idents_and_existence`；關掉 uart0 的結果是 2026-12-04 的 overlay 實驗。
- 第 3 回 `paste`（anim，取代 `exp`）：看完會懂 `DT_INST_REG_ADDR(0)` 是「黏名字、查值」做兩次。讀過 `devicetree.h` 的 `DT_INST_REG_ADDR`、`DT_INST_REG_ADDR_BY_IDX`、`DT_REG_ADDR_BY_IDX(_RAW)`、`DT_DRV_INST`、`DT_INST`、`DT_DASH`、`DT_CAT4`、`DT_U32_C`。步驟依巨集展開規則推得，只有最後結果 `1073790976U` 量過。
- 第 4 回 `layers`（tree，取代 `ov`）：看完會懂每個符號各自取最後寫的值。讀過 `kconfig.py` 的 `main`、`kconfiglib.py` 的 `_load_config`；值來自 a.conf、b.conf 兩個實驗。
- 第 4 回 `keep`（anim，新增）：看完會懂 menuconfig 的改動什麼時候留下、什麼時候不見。讀過 `kconfig.cmake` 的 checksum 段落（`CREATE_NEW_DOTCONFIG`、`input_configs`、寫回 checksum 檔）。順序依原始碼，審查時跑過（見下）；2048 是舉例。
- 第 5 回 `cond`（tree，取代表格 `calc`）：看完會懂外層的 `if SERIAL` 也是條件。讀過 `kconfiglib.py` 的 `_propagate_deps`、`tri_value`，以及 `drivers/serial/Kconfig`、`Kconfig.stellaris`。
- 第 5 回 `pull`（anim，取代流程圖 `sel`）：看完會懂值怎麼沿著依賴和 `select` 傳下去，以及 `SERIAL=n` 之後誰跟著變成 n。讀過 `_add_props_to_sym`、`tri_value`、`check_assigned_sym_values`、`drivers/console/Kconfig`。y 的值和來源對過 `.config-trace.json`；`SERIAL=n` 的結果來自 b.conf 實驗的警告；`UART_STELLARIS=n` 在審查時確認（`.config` 裡沒有這一行）。
- 第 6 回 `fill`（anim，取代表格 `route`）：看完會懂重定位是「先放 0、留記號、連結器再填」。核對 `readelf -r uart_console.c.obj`（`.rel.text.console_out`、`R_ARM_ABS32 __device_dts_ord_18`）和 `zephyr.elf` 在 `0x97c`、`0x2124`、`0x22c0` 的內容。連結器內部的先後沒有量過。
- 第 6 回 `hop`（tree，新增）：看完會懂從 `dev` 到暫存器要跟兩個指標。讀過 `uart_stellaris.c` 的 `uart_stellaris_poll_out`；`0x2128` 的內容是 `0x22c0`。
- 第 6 回 `life`（tree，取代同名表格）：看完會懂哪幾步在電腦上做完、哪幾步在板子上做。
- 審查：P1 0 個、P2 6 個，已修。
- 審查時的實跑（2026-12-30，審查用機器，gnuarmemb 工具鏈，hello_world 的複本，另開 build 目錄；用 `cmake` 和 `ninja` 代替 `west build`，用直接改 `.config` 代替 menuconfig）：改 `main.c` 後 `ninja` 做 7 步，其中編譯的只有 `main.c` 和自動產生的 `isr_tables.c`；改 `.config` 成 2048 後 CMake 重跑、讀 `.config` 自己，checksum 不變、2048 留下；改 `app.overlay` 後從 defconfig 和 `prj.conf` 重新合併，checksum 變了、值回到 1024；改 `prj.conf` 的值後 `Re-running CMake`，所有 `.obj` 重編；只在 `prj.conf` 加註解時 CMake 也重跑，但沒有重編任何 C 檔。b.conf（`SERIAL=n`）印出和正文相同的警告。
- 未確認：`west build` 本身沒有在審查用機器上跑（沒有裝 west），「west 跳過 CMake」依 `build.py` 的 `do_run`。
