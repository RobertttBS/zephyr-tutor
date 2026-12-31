# PM 狀態：zephyr_tutor 穩定收尾

成果一句話：完成 `zephyr_tutor` 搬家後量測、`fix/voice-handoff` 語音修正審查整合、`README.md` 新手啟動走查、Ch8–Ch15 圖解頁淺色模式與互動檢查，全過後合併並 push 到 `main`。

依據：`pm/BRIEF.md`（確認日期：2026-12-26）
工作分支：`pm/zephyr_tutor`
最後更新：2027-01-01 (Asia/Taipei)

## 驗收條件表

| ID | 類型 | 條件 | 狀態 | 證據 |
|---|---|---|---|---|
| A1 | A | `verify/run.sh` 在 `~/orca/projects/zephyr_tutor` 重跑全部 ok（實為 63 組） | 通過 | `verify/run.sh` exit code 0，63 ok / 0 FAIL（含修正後的 `ch14-selfprio`；原 `pm/BRIEF.md` 寫 59 為舊數字） |
| A2 | A | `tutor/` 全部自動化測試通過，且 `fix/voice-handoff` 經獨立審查無「擋住」與「要修」問題 | 通過 | `Voice Handoff Reviewer` 審查通過（0 擋住 / 0 要修）；已合併至 `pm/zephyr_tutor`；`node --test tutor/test/*.test.js` 170 pass / 0 fail；`node tutor/check.js` 全部通過 |
| A3 | A | `README.md` 啟動步驟逐項照走完成，錯誤處已修正，無法實打的項目明確標示「未驗證」 | 通過 | `node -v`=`v26.0.0`；連結與 `SPEC.md` §2 存在；`node tutor/claude.js progress` exit 0；臨時 `TUTOR_PORT=4199` 實測 `/`（88 條 `?tutor` 連結、標示 API key 版）與 `?tutor=claude`（面板標題「語音上課」、`startHidden:true`、無可見「開始」按鈕）皆 200；Gemini API key 版與真的語音通話標「未驗證」 |
| A4 | A | Ch8–Ch15 圖解頁（23 頁）在淺色模式、收合區塊與互動操作下完成自動化檢查，無破版或功能壞掉 | 通過 | Google Chrome headless CDP 檢查 23/23 頁：0 console/page/network 錯誤、淺色模式背景輝度 0.93 / 文字 0.017、1100px 與 500px 皆 0 溢版、36 個可見 `<details>` + 49 個 `details.qa` + 23 個 `details.more` 皆可開關、303 步全數走完（腳本與截圖存於 artifact scratch 目錄） |
| A5 | A | A1–A4 全過、無刪非 PM 檔案、無花錢、無新金鑰或帳號動作後，合併並 push 到 `main`，確認 GitHub Pages 建置成功 | 通過 | `Final Acceptance Auditor` 審查通過（0 擋住 / 0 要修 / 0 建議）；已合併並 push `main`（`134e336`）；`main` 重跑 `node --test tutor/test/*.test.js` 170 pass / 0 fail、`node tutor/check.js` 全部通過；GitHub Pages `status: built`、`LIVE_HTTP: 200` |
| H1 | H | 在 Antigravity 真的語音通話試一輪 `fix/voice-handoff`（從「開始學習」進入並試換章），確認講完不會停住且換章正常 | 留給主管 | 驗收後由主管親自試 |
| H2 | H | 在 iPad Safari 打開 https://robertttbs.github.io/zephyr-tutor/ 抽看 Ch8–Ch15 圖解頁（淺色與深色模式） | 留給主管 | 驗收後由主管親自試 |

## 小目標

1. M1：A1 量測核對（`verify/run.sh` 63 組）— 完成
2. M2：A2 審查並整合 `fix/voice-handoff` 與 `tutor/` 全測 — 完成
3. M3：A3 `README.md` 新手啟動走查 — 完成
4. M4：A4 Ch8–Ch15 圖解頁淺色模式、收合區塊與互動檢查 — 完成
5. M5：A5 最終獨立複審、合併 push `main`、確認 GitHub Pages 建置成功 — 完成

## 任務表

| 任務 | 對應條件 | 狀態 | 負責／審查者 | Worktree／分支 | 備註 |
|---|---|---|---|---|---|
| T01 | A1 | 通過 | 主代理修正；`T01 Verify Fix Reviewer` 獨立審查 | 已合併至 `pm/zephyr_tutor`（worktree 已刪） | 63/63 ok，0 FAIL |
| T02 | A2 | 通過 | `Voice Handoff Reviewer` | 已合併至 `pm/zephyr_tutor` | 170/170 tests + `check.js` 全過 |
| T03 | A3 | 通過 | `README Walkthrough Tester` | 主工作區（只讀，已清測試程序） | 無文件錯誤；API key 實打／語音標未驗證 |
| T04 | A4 | 通過 | `Codeviz Browser QA` | 主工作區（只讀） | 23/23 頁、303 步全過 |
| T05 | A5 | 通過 | `Final Acceptance Auditor` | 已合併至 `main`（`134e336`） | Pages `built`，HTTP 200 |

## 環境檢查（2026-12-26 03:23）

- Node：`v26.0.0`（符合 Node 22+ 需求）
- `gh`：`2.97.0`；GitHub Pages 目前狀態 `built`（`https://robertttbs.github.io/zephyr-tutor/`，`main` `/`）
- QEMU：`/opt/homebrew/bin/qemu-system-arm`
- GDB：`~/zephyr-sdk-1.0.1/gnu/arm-zephyr-eabi/bin/arm-zephyr-eabi-gdb`
- Zephyr source root：`~/zephyrproject/zephyr` 在 commit `f6d6c71e94a`
- 瀏覽器：`/Applications/Google Chrome.app` 可用（無獨立 playwright/chromium，改用 headless Chrome + CDP / Node 內建 WebSocket）
- 遠端分支：`fix/voice-handoff`（commit `41f5bc1`，8 檔 +99/-35）
- 注意：`tutor/.env` 存在於本機（已被 `.gitignore` 忽略），禁止讀取、輸出或 commit。

## 後續任務：可調寬度面板與前端改版提案（2026-12-27）

2026-12-27 已合併到 `main`（`b09b2f6`）、push 並部署到 Cloudflare（Version ID `8926871a-b64a-4482-a7ae-8be76c0386b6`）。分支已刪。

| ID | 條件 | 狀態 | 證據 |
|---|---|---|---|
| R1 | 桌面拖曳調整家教面板寬度：邊界、正文讓位、重新整理記憶、鍵盤與無障礙標籤、手機不受影響 | 通過 | `tutor/test/panel-width.test.js`、`node tutor/e2e/site.js --only resize` |
| R2 | 既有測試與 `tools/build-site.js` 通過 | 通過 | 222 項測試 0 失敗、`tutor/check.js` 全部通過、`tutor/e2e/site.js` 各段通過 |
| R3 | 前端吸引力改版提案 | 已拍板，未實作 | `pm/DECISIONS.md` 2026-12-30；做的部分在 `pm/specs/ui-review-2026-12-30.md` |
| R4 | 真的滑鼠、觸控板、iPad Safari 拖曳手感 | 未驗證 | 只用 headless Chrome 測過 |

## 後續任務：Cloudflare 用量優化（2026-12-29）

已合併到 `main`（`6aec39f`）、push 並部署（Version ID `67da9402-66cd-4ced-9878-bd28b5899e33`）。PM agent 拍板方案並獨立驗收；第一輪退回（e2e 未過、`robots.txt` 要拿掉），修正後放行。

| ID | 條件 | 狀態 | 證據 |
|---|---|---|---|
| C1 | 同一路線 `/api` 降到 5 次以下，沒有 307 | 通過 | 本機實測 8 → 5、307 3 → 0、304 75 → 2；線上不寫入時只有 1 次 GET |
| C2 | 自己的紀錄馬上更新；登出、退出、清除後不留暫存；使用導覽不受影響 | 通過 | `tutor/test/stats-cache.test.js`、`tutor/e2e/site.js --only tour` |
| C3 | 既有測試全過，沒有弱化 | 通過 | 256 項測試、`tutor/check.js`、e2e 兩種模式各 29 項 |
| C4 | 線上和 `dist/` 一致 | 通過 | 276 個檔案逐一比對，0 個不一致 |
| C5 | 掃描程式亂試的網址不執行 Worker | 沒做 | 要和 `linux-tutor` 一起改，見 `.ai/RECORD.md` |
| C6 | 真的 Google 登入後的名次 | 等 Robert 試 | 只用假憑證測過 |

## 後續任務：測試補強（2026-12-30）

| ID | 條件 | 狀態 | 證據 |
|---|---|---|---|
| Q1 | 兩支教材 `check.js` 不再誤報，也不再略過 | 通過 | 15 章、40 頁全綠；改掉引用行、改名檔案都會紅 |
| Q2 | `tools/check-live.js` | 通過 | 線上 430 項全過；弄壞內容、BOM、快取、HSTS、轉址、404、兩支 API 都會紅 |
| Q3 | `tools/check.sh` | 通過 | 全部通過；6 關各弄壞都會紅並點名 |
| Q4 | e2e `rank` 段 | 通過 | 弄壞登入 callback、設定連結、改名後的暫存都會紅；`--wrangler` 時不測加入流程 |
| Q5 | 圖解頁逐步走完 | 通過 | 40 頁 522 步；空白按鈕、最後一步壞掉都會紅 |
| Q6 | `verify/run.sh` 核對 Zephyr commit；README 部署步驟 | 通過 | 63 組 ok；預期值改錯一碼會紅 |

## 後續任務：網站 UI 檢查（2026-12-30）

Robert 核准後，U1–U4 已實作並上線：`main` `46506d2`，Version ID `478a9202-b912-4138-ab50-41641fa16df8`（回滾用上一版 `67da9402-66cd-4ced-9878-bd28b5899e33`）。spec：`pm/specs/ui-review-2026-12-30.md`；實作時的調整在 `pm/DECISIONS.md`。

| ID | 任務 | 狀態 |
|---|---|---|
| U1 | 讀完一回的收尾 | 已上線 |
| U2 | 首頁看得出進度和每章的問題 | 已上線 |
| U3 | 圖解頁：說明不被切、最後一步有出口、手機頁首、對比 | 已上線 |
| U4 | 章節首頁順序、課文手機頂列、對比 | 已上線 |

證據：
- `tools/check.sh --release` 全部通過（256 項單元測試、0 跳過，e2e 用 wrangler）。
- 獨立審查兩輪：0 個 P1；3 個 P2 都已修，各有 e2e 檢查。最後一項（上課中重複按「複習第 N 節」）照審查建議修好，由主 session 用 e2e 驗證，審查者沒有再看第三輪。
- 線上：`tools/check-live.js` 430 項通過；真的 Chrome 在 1280 和 390 寬走過首頁、章節首頁、小結、圖解頁最後一步，0 個錯誤。
- 未驗證：真的手機、Safari、真的語音課。

## 後續任務：sharpen 稽核收尾（2026-12-31）

分支 `feat/sharpen-followups`，已合併到 `main`（`74d08cf`）、push 並部署，全書補圖也一起上線，Version ID `b80c126d-101b-4549-afef-e0ad5b37c5b1`（回滾用上一版 `478a9202-b912-4138-ab50-41641fa16df8`）；`tools/check.sh --release` 全過，`tools/check-live.js` 430 項全部一致。

| ID | 條件 | 狀態 | 證據 |
|---|---|---|---|
| S1 | 84 個動畫 544 步的版面檢查是永久的，弄壞 1 步會變紅 | 通過 | `audit` 390 和 1280 各 544 步、0 個問題；`selftest` 5 種弄壞都變紅；審查者另外弄壞別頁也抓得到 |
| S2 | 103 頁圖內字級盤點、Top 3 與取捨 | 通過 | `pm/DECISIONS.md`「圖內字級盤點」；審查者抽 3 張核對相符 |
| S3 | `AGENTS.md`「指令」補齊 | 通過 | `check.sh`、`check-live.js`、`audit` |
| S4 | `tools/check.sh --release` | 通過 | `74d08cf` 全過：282 項、0 跳過，e2e 用 wrangler。前兩次失敗：一次是單元測試和 Chrome 同時跑，已改成分開；一次是 e2e `journey` 逾時，當時別的專案佔滿 CPU，單獨跑通過 |
| S5 | `verify/run.sh` 63 組 | 分批通過 | 每批 8 組跑，63 ok；一次全跑兩次各有 3 組 Ch11／Ch12 失敗，組別不同，推測是機器忙 |
| S6 | 線上和 `main` 一致 | 通過 | 部署後 `check-live.js` 0 / 430 不一致 |

## 後續任務：分支盤點、合併與部署（2027-01-01）

`main` `583cee6` 已 push 並部署，Version ID `51081250-2409-4241-b386-cf91418ab7c2`（回滾用 `b80c126d-101b-4549-afef-e0ad5b37c5b1`）。

| 分支 | 決定 | 理由 |
|---|---|---|
| `docs/video-prompts` | 已合併 | 只有文件 |
| `feat/visual-styles` | 已合併 | 使用者指定的風格；Mac 檢查抓到手機頂列高 1px，已修 |
| `feat/auto-deploy` | 已合併 | 沒接上 Cloudflare 就不會作用 |
| `feat/stats-consent` | 保留 | 要改共用的正式 D1，並和 `linux-tutor` 一起上線 |
| `feat/learner-stats-v2` | 保留 | 和 `feat/stats-consent` 重複，二選一 |
| `fix/stats-limits-three-sites` | 不合併 | 已被取代 |
| `lab/ui-craft` | 保留 | 實驗；Q2 未回覆，且要照新風格重看 |

證據：`tools/check.sh --release` 全過（293 項、0 跳過）。前 3 次失敗：1 次是真的問題（頂列），2 次在機器高負載時、每次位置不同，新舊版對照沒有差別。

## 後續任務：人數先問再算上線（2027-01-01）

`feat/learner-stats-v2` 已合併到 `main`（`64484a7`）、push 並手動部署，Version ID `4eb47578-cc61-4229-ba1a-cfd1b8981a37`（回滾用 `51081250-2409-4241-b386-cf91418ab7c2`）。`feat/stats-consent` 不合併，和 `linux-tutor`、`algorithm-tutor` 一致。上一段表格裡這兩個分支的「保留」由這一段取代。

- `0002_boards.sql` 由 `linux-tutor` 套用，這裡只用查詢確認，沒有重跑。沒有刪舊資料。
- 合併後修 2 處：瀏覽器測試還預期總人數即時更新，改成照規格的快照規則，並補上「選不要就不送」的檢查；詢問的按鈕在新風格下置中。
- 證據：`tools/check.sh --release` 全過（304 項、0 跳過）；`rank` 段（內建伺服器，含加入排名）通過；線上檢查見 `.ai/RECORD.md` 的部署版本。
- 未驗證：真的 Google 帳號加入排名、真的手機。

## 下一步

1. Robert 回覆 `pm/INBOX.md` Q1：要不要先做 `memory` 圖的手機原型。
2. Robert 用真的手機看首頁、一回課文和一個圖解頁。
3. 仍留給 Robert：H1（Antigravity 真實語音通話）、H2（iPad Safari 抽看 GitHub Pages）。
