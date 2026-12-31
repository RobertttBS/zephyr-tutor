# 蘇格拉底家教

每節先探底、再講解、最後確認。規格看 [SPEC.md](SPEC.md)。Ch1–Ch15 的 88 回都有題目。

## 只看選擇題

打開任何一回的頁面（例如 `codestory/05-sched/05-mq-best.html`）就可以作答，不需要金鑰。

## 用 Claude Code 或 Antigravity 語音上課（實驗版）

不需要 API key。開語音的步驟見 [首頁 README](../README.md)。開好後說「開始學習」，或直接說「上第 5 章第 5 回」。
家教照 `.claude/skills/tutor-voice/SKILL.md`，用 `node tutor/claude.js` 控制頁面的高亮和選擇題。檔名和網址裡的 `claude` 只是名稱，Antigravity 用的是同一套。

- 作答可以點選，也可以用說的。頁面會顯示記錄到的答案，並標出接下來要講的地方。
- 家教會標出程式碼的某幾行、圖上的某個方塊，或把動畫停在正在講的那一步。
- 你可以隨時自己操作動畫。這時家教不會搶畫面，頁面會顯示「跳到家教講的第 n 步」，按下去就回到家教講的地方。
- 更新這個 repo 之後，要重新啟動 `node tutor/server.js`。
- 說「跳到第 3 節」會留在同一堂課，前後幾節的作答存進同一份筆記。
- 說「下課」，或按面板的「結束並存筆記」，就會存筆記到 `tutor/notes/`。這個模式沒有逐字稿。
- 還沒下課就換到另一回時，會先把這一堂存成筆記，再開新的。
- 上完一回，家教會告訴你下一回是什麼。
- 說「開始學習」時，進度是從 `tutor/notes/` 的下課筆記讀出來的。沒有下課存筆記的課，和自己在網頁上做的選擇題，都不會算進去。
- 某一節不想再補：在筆記的 TODO 把那一項打勾。
- 想自己查進度：`node tutor/claude.js progress`。
- 想自己查有哪些回：`node tutor/claude.js list`，或 `list 5` 只看第 5 章。
- 沒有下課就關掉本機服務，這堂課的紀錄會消失。

## API key 版

沒有 Claude Code 或 Antigravity 時才用這個版本。網頁會用你的 Gemini API key 自己連線。

需要 Node 22.12 以上（`node -v` 可以查），不用安裝其他套件。

1. 先不用金鑰，試一次流程。這時的家教是假的，只有字幕：

   ```bash
   node tutor/server.js --mock
   ```

2. 用 Chrome 打開 http://localhost:4173/ ，選一回，按「開始」。

3. 要用真的語音時，先建立設定檔：

   ```bash
   cp tutor/.env.example tutor/.env
   ```

4. 到 https://aistudio.google.com/apikey 申請金鑰，填進 `tutor/.env` 的 `GEMINI_API_KEY=` 後面。

5. 回到終端機按 Ctrl+C 停掉示範，再啟動一次，並允許瀏覽器使用麥克風：

   ```bash
   node tutor/server.js
   ```

戴耳機時可以隨時開口打斷家教。用喇叭時，家教講話期間不會收音，要打斷就按「我要插話」，或在「⋯」裡勾選「允許直接插話」（家教可能會聽到自己的聲音而停下來）。

家教沒反應時，先看面板上方的音量條會不會動。終端機也會印出麥克風音量和中斷原因，不會印出你說了什麼。

下課時會存兩個檔案：筆記，和檔名結尾是「逐字稿」的對話全文。預設存在 `tutor/notes/`，只留在你的電腦，不進 git。要改位置就設定 `NOTES_DIR`；如果指到會自動備份到 git 的資料夾（例如 vault），逐字稿也會一起進去。

免費層的對話內容，Google 可能拿去改進產品。不想這樣，就用付費層的金鑰。

## 教材重建之後

`build.js` 和 `tools/build-all.sh` 都會覆寫 HTML，所以要再加一次題目：

```bash
node tutor/inject.js
node tutor/check.js
```

`check.js` 如果說找不到依據，代表正文改過，那一題要跟著改。

## 新增一回的題庫

1. 在 `tutor/bank/<章>/` 新增 `<回>.json`，欄位照 `05-sched/05-mq-best.json`，題目照 [SPEC.md](SPEC.md) §5 的出題守則。
2. 執行上面兩個指令。
3. 請沒看過出題過程的人先盲答，再核對答案。

## 測試

| 什麼時候 | 指令 |
|---|---|
| 說「完成」之前 | `tools/check.sh`（約 1 分鐘） |
| 部署之前 | `tools/check.sh --release`：工作區要乾淨、不准有跳過的測試，瀏覽器測試改用 `wrangler dev` |
| 部署之後 | `node tools/check-live.js`：在部署的那個 commit 上執行，比對線上每個檔案、標頭、轉址、404、中文編碼和 API。只送 GET |
| 改了 `verify/` 或 `apps/` | `verify/run.sh`：重跑 GDB 量測 |

`tools/check.sh` 包含單元測試、題庫、章節頁、圖解頁和瀏覽器測試，不重建也不改檔案。需要 `~/zephyrproject` 和 Google Chrome。只跑其中一種：

```bash
node --test tutor/test/*.test.js
node tutor/e2e/site.js --only rank,pages   # 段落名稱寫在檔案開頭
```

兩種瀏覽器測試都要跑過才算完整：加入排名只有平常那種會測，因為 `wrangler dev` 會向真的 Google 拿公鑰；真的 Cloudflare 轉址和標頭只有 `--release` 會測。

自動測試測不到，改版後要人工試：

- 真的手機上完一節課，包含往上捲、叫出鍵盤。
- Safari（iPad）打開一回和一個圖解頁。
- 真的 Google 帳號加入排名，再同步一次 Drive。
- 真的 Gemini 語音上完一節。

## 網頁版（Cloudflare，測試版：https://zephyr-tutor.robertttbs.workers.dev）

讀者不用下載 repo：在網站貼上自己的 Gemini API key 就能語音上課，進度存在自己的瀏覽器，也可以同步到自己的 Google Drive。設計和未驗證的項目看 [SPEC.md](SPEC.md) §13。

部署可以手動做，也可以讓 push 到 `main` 就自動部署。自動部署的設定和回滾看 [docs/auto-deploy.md](../docs/auto-deploy.md)。

```bash
node tools/build-site.js      # 產生 dist/
node tutor/e2e/site.js        # 用 Chrome 和假的 Google 走一遍
```

用自己的 key 在本機試（不會部署，也不用登入 Cloudflare）：建置後先執行 `npm ci`（安裝 `package-lock.json` 鎖定的版本），再執行 `npx --no-install wrangler dev`，打開它印出的 localhost 網址，選一回，在面板貼上 key。

### 人數和排名的資料庫（只做一次）

zephyr、linux、algorithm 三個網站共用一個資料庫。沒建好之前，`wrangler deploy` 會失敗，不會弄壞線上的版本。

```bash
npm ci
npx --no-install wrangler d1 create tutor-stats --location apac
```

把印出來的 `database_id` 填進 `zephyr-tutor` 和 `linux-tutor` 的 `wrangler.jsonc`，取代 `REPLACE_WITH_DATABASE_ID`。ID 不是密碼，可以 commit。再建立資料表（在其中一個 repo 執行就好）：

```bash
npx --no-install wrangler d1 migrations apply tutor-stats --remote
```

想先在自己的電腦試，不碰線上的資料庫：

```bash
node tools/build-site.js
npx --no-install wrangler d1 migrations apply tutor-stats --local
npx --no-install wrangler dev
```

- 在本機試 Google 登入，要在 Google Cloud 的 client 加上 `http://localhost` 和 `http://localhost:8787` 兩個 JavaScript 來源。
- 不要升級成付費方案來解決額度用完：免費方案會停下來，付費方案會收錢。

### 資料表更新（`worker/migrations` 有新檔案時）

資料庫是三個網站共用的，所以只要在其中一個 repo 做一次，而且要在**任何一個網站部署之前**做：

```bash
npx --no-install wrangler d1 migrations list tutor-stats --remote    # 看還有哪些沒套用
npx --no-install wrangler d1 migrations apply tutor-stats --remote
```

- `0002_boards.sql`：新增 `boards` 表和 `players_rank` 索引，不改也不刪現有資料。舊版 Worker 照樣能用新的資料庫；反過來不行：新版 Worker 沒有 `boards` 時，排名會停用（人數不受影響）。
- 回滾網站時資料庫不用退。已經套用過的 `.sql` 不要改，要改資料表就新增下一個編號的檔。
- `worker/app.mjs` 和 `worker/site.mjs` 的 `SITES` 要一起更新。漏掉 `SITES`，Worker 不會啟動。
- 從沒有先問讀者的第一版更新時：舊版留下的編號不算同意，會重新問。不再回來的讀者不會被問到，他們的編號會留在 `visits`。要不要刪掉由站主決定，刪了不能復原：`DELETE FROM visits WHERE site = 'zephyr'`。人數存在另一張表，不會扣。有兩個副作用：剛同意的人的編號也會刪掉；被刪掉編號的人之後又上同一回，會多算一次。

### 部署前要做的事

1. 在 Google Cloud 建立「網頁應用程式」的 OAuth client ID，啟用 Drive API，把網站網址加進「已授權的 JavaScript 來源」。
2. 把 client ID 填進 `tutor/web/site-config.mjs`。它會公開，不是密碼。**不要**放 client secret 或任何 API key。
3. `worker/migrations` 有新檔案時，先執行 `npx --no-install wrangler d1 migrations list tutor-stats --remote`。還有沒套用的，先照上一節套用，再部署。
4. 執行 `npm ci`，再執行 `tools/check.sh --release`，要全部通過。
5. 重新建置（`node tools/build-site.js`），再執行 `npx --no-install wrangler deploy`。不要省略 `--no-install`，否則沒安裝時會臨時下載別的版本。
