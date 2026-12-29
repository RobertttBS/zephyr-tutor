# PM 決策紀錄

- 2026-12-26：瀏覽器自動化檢查使用系統已安裝的 `/Applications/Google Chrome.app`（headless + CDP），搭配 Node 26 內建 `WebSocket`；理由：不需額外安裝 playwright/puppeteer 套件，避免下載大型瀏覽器二進位檔。改回方式：若需改用 Playwright，可從 npm 安裝。
- 2026-12-26：`.worktrees/` 加入 `.gitignore`，所有修改程式的 subagent 工作目錄放在 `.worktrees/<任務>`，避免污染主工作區與 git status。改回方式：從 `.gitignore` 移除 `.worktrees/`。
- 2026-12-26：T01–T04 平行執行（彼此檔案不重疊）；T02 先由獨立審查者只讀檢查 `fix/voice-handoff`，無「擋住」與「要修」問題後才合併進 `pm/zephyr_tutor` 並重跑全測。改回方式：依審查意見調整。
- 2026-12-26：依 `pm/BRIEF.md` 不讀取 `tutor/.env`、不實打 Gemini API，也不補 `build-pm`（`B5`）缺的 `apps/pm/latency.overlay`。改回方式：主管修改 `pm/BRIEF.md`。
- 2026-12-29：Cloudflare 用量優化，PM 拍板。採用：人數暫存 30 分鐘、名次暫存 5 分鐘（`tutor/web/stats-cache.mjs`）；`/tutor/web/` 引用加 `?v=` 並暫存 10 分鐘；`dist/` 站內連結不寫 `.html`；放 `favicon.ico`。改回方式：`stats-site.mjs` 拿掉 `fetchImpl`；`tools/build-site.js` 拿掉 `cleanLinks`、`versioned`、`ICON` 和 `/tutor/web/*` 標頭。
- 2026-12-29：這次不做：`run_worker_first` 負向規則（共用的 `stats.test.js` 寫死設定，要和 `linux-tutor` 一起改）；Workers Caching（靜態請求也會算進額度）；Cache API（workers.dev 沒有保證有效）；改 `worker/app.mjs` 或 D1 結構（離上限很遠，還要同步 `linux-tutor`）；合併「上過」和「上完」（關頁會漏記）；放 `robots.txt`（可能取代 Cloudflare 代送的內容授權聲明）。改回方式：另開任務，兩個 repo 一起改。
