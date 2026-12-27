# Cloudflare 靜態家教（網頁版 MVP）

依據：使用者 2026-12-26 拍板。branch：`feat/cloudflare-static-tutor`（沒有 push；2026-12-27 已部署測試版）。設計見 `tutor/SPEC.md` §13。

| ID | 條件 | 狀態 | 證據 |
|---|---|---|---|
| A1 | `dist/` 只有白名單檔案，含首頁 | 通過 | `node tools/build-site.js`；`site.test.js` 的白名單測試；`wrangler dev` 下 `.ai/`、`pm/`、`.env`、`.git` 都是 404 |
| A2 | 課堂邏輯由 Node 和瀏覽器共用，原有 170 項測試不改且全過 | 通過 | `node --test tutor/test/*.test.js`：184 pass（170 舊 + 14 新） |
| A3 | 沒有本機服務也能上完一回、接續、存筆記、下載 | 通過（假的 Gemini） | `site.test.js`、`node tutor/e2e/site.js` |
| A4 | 金鑰只出現在向 Google 換 token 的標頭 | 通過（假的 Gemini） | e2e 檢查全部請求 |
| A5 | 兩台裝置各自上課，同步後都保留；沒有 client ID 也能上課 | 通過（假的 Google） | `site.test.js`、e2e |
| A6 | 每頁有 CSP，全部頁面沒有 CSP 或程式錯誤 | 通過（Chrome） | e2e |
| A7 | 獨立審查 | 8 項要修，已全部修正 | 審查後補了回歸測試；修正後沒有再請人複審 |
| H1 | 真的 Gemini 語音上完 2 節（桌機 Chrome、iPad Safari） | 未驗證 | 要使用者的金鑰；iPad 要有 https 測試網址 |
| H2 | 真的 Google 登入、同步、中斷連線 | 未驗證 | client ID 已填入，等 Robert 用真的帳號試 |
| H3 | 部署到 Cloudflare | 通過（測試版） | https://zephyr-tutor.robertttbs.workers.dev（驗收時用的是改名前的 workers.dev 子網域）：266 個檔案和 `dist/` 逐檔相同；`.env`、`.ai/`、`pm/` 是 404；標頭和 CSP 有套用；Chrome 開頁沒有 CSP 錯誤。正式網域未定 |

授權已決定（使用者 2026-12-27）：程式 MIT、教材 CC BY-SA 4.0，見 `LICENSE`。

等使用者決定：公開給一般學習者是否符合 Gemini 條款。
