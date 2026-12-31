# AGENTS.md

## zephyr_tutor

這個 repo 用 code-story 和 code-walkthrough 兩個 skill，製作 Zephyr RTOS 核心導讀教材。
- 章節內容寫在 `OUTLINE.md`。
- 規則寫在 `SPEC.md`。
- 目前進度與決策寫在 `.ai/RECORD.md`。
- 正在追查的問題寫在 `.ai/DEBUG.md`。

### 每次開始與結束
- 開始工作前：讀 `.ai/RECORD.md` 的 `Current state` 和 `Handoff summary`。
- 結束一個回合前：更新 `.ai/RECORD.md` 的 `Current state`、`Open TODOs`、`Handoff summary`，以及這次新增的決策。

### 使用者說「開始學習」「開始上課」或「上第 N 章第 M 回」時
適用於 Claude Code 和 Antigravity，打字或語音都一樣。上課不是開發工作：不用讀，也不用更新 `.ai/RECORD.md`。
1. 先讀 `.claude/skills/tutor-voice/SKILL.md`，照它上課。由你直接和使用者對話，不需要 API key。
2. 使用者沒有指定哪一回時，先執行 `node tutor/claude.js progress`，說出上次進度和它建議的選項，等使用者選。
3. 用 `node tutor/claude.js start <章>-<回>` 開課，只打開它印出的網址（結尾是 `?tutor=claude`）。
4. 不要打開首頁 `http://localhost:4173/`，也不要打開結尾只有 `?tutor` 的網址。那是 API key 版，使用者明確要求時才用。

### 使用者說「開始製作」或「繼續」時
1. 讀 `.ai/RECORD.md` 的 `Handoff summary` 和 `Open TODOs`，找出優先順序最高的待辦。
2. 該待辦屬於 code-story 時：用 Skill 工具載入 `code-story`，依照 `SPEC.md` §3–§4 和 `OUTLINE.md` 的對應章節執行。屬於 code-walkthrough 時：載入 `code-walkthrough`。製作時必須考量 `SPEC.md` §4 的新手可讀性與圖文精確性，但每次製作不需要跑 §6 的章節審查評分。
3. 一章還沒有 `series.json` 時：先寫回目表，給使用者確認，然後停下來等回覆。
4. 回目表已經確認後：一次寫一回。每寫完一回，依序做 3 件事：
   - 執行 `build.js` 和 `check.js`，兩者都必須沒有錯誤。
   - 更新 `.ai/RECORD.md`。
   - 在本機 `git commit`。
5. 一章的 code-story 符合 `SPEC.md` §5 的完成條件時：載入 `code-walkthrough`，依照 `SPEC.md` §3 的規則，做該章「CW 候選」的 intro 頁、overview 頁和 detail 頁。每做完一頁，執行 `build.js`，更新 `.ai/RECORD.md`，然後在本機 commit。
6. 一章的 code-walkthrough 也都做完時：在 `.ai/RECORD.md` 把這一章標成已完成，在 `README.md` 的表格加上這一章的連結，並把下一章加進 `Open TODOs`。

### 要做圖片、動畫、影片或配音時
- 先看 `.claude/skills/README.md`，依表選 skill，並照它的「注意」欄做。衝突時以本專案規則為準。

### 改到讀者看得到的東西時
- 新增或修改面板、選擇題、版型或互動之後，先照 `.claude/skills/pm-review/SKILL.md` 把關並修完，才能說完成或請使用者試用。

### 發現缺陷時
- 直接修到好，不用先問，最後只回報一次。測試全過就開 `fix/<主題>` branch，commit 並 push；合併到 `main` 和 push `main` 仍要先問（`SPEC.md` 的 git 規則）。

### 使用者要求審查章節時
- 載入 `.claude/skills/chapter-review/SKILL.md`，依 `SPEC.md` §6 的 5 個評估維度審查。

### 原始碼
- source root 是 `~/zephyrproject`（Zephyr 原始碼在 `~/zephyrproject/zephyr`），commit 固定為 `f6d6c71e94a`（`SPEC.md` §1）。
- 教材只引用 source root 裡的檔案，路徑寫成相對路徑，例如 `zephyr/kernel/sched.c`。唯一例外是本 repo 的 `apps/`（`SPEC.md` §1）。
- 原始碼樹只讀不寫。generator 和 HTML 都放在這個 repo 裡。
- 每一章只能用 `OUTLINE.md` 指定的 build ID，對應的 `.config` 在 `SPEC.md` §2。
- 需要新的 build 時，先把它加進 `SPEC.md` §2 的表格，再執行 build。

### 指令
- 重建並檢查全部頁面：`tools/build-all.sh`
- 說「完成」之前：`tools/check.sh`（單元測試、題庫、章節頁、圖解頁、動畫每一步的版面、瀏覽器 e2e；不重建、不改檔案）。部署之前加 `--release`：工作區要乾淨。
- 部署之後：在部署的那個 commit 上執行 `node tools/check-live.js`，比對線上和本機。只送 GET。
- 只查版面：`node tools/shot.js audit codestory/*/*.html --width 390`。改了稽核本身，再跑 `node tools/shot.js selftest`。
- 建置一章：`node tools/code-story/scripts/build.js codestory/<NN>-<slug>`
- 建置 walkthrough：`node tools/code-walkthrough/scripts/build.js codeviz/<NN>-<slug>`
- 建置網頁版（Cloudflare 靜態檔）：`node tools/build-site.js`，用真的 Chrome 檢查：`node tutor/e2e/site.js`。部署（`wrangler deploy`）要先問使用者。
- 產生器以本 repo 的 `tools/` 為準。skill 只用來讀寫作規則。generator 裡的 require 要指到 `../../tools/`。
- 補圖或改圖：規則在 `tools/figure-brief.md`。截圖檢查：`node tools/shot.js`（要 Google Chrome，用法在檔案開頭）。
- 重跑 GDB 量測：`verify/run.sh [名稱…]`。機器忙的時候，Ch11、Ch12 的 tick 會量到別的值；先只重跑失敗的那幾組，不要直接用 `UPDATE=1`。只看 QEMU 輸出：`verify/serial.sh [elf]`
- 建置範例 app：在 `~/zephyrproject` 執行 `west build -b qemu_cortex_m3 <repo>/apps/lab -d build-lab`
- 執行 QEMU：在 `~/zephyrproject` 執行 `west build -d <目錄> -t run`。`west` 已經在 PATH 上，不需要先 activate venv。
- 這台機器沒有 `timeout`。QEMU 要在背景執行，然後用 `pkill -f 'qemu-system-arm.*<目錄>'` 結束。
- `rm` 是 `trash` 的 alias，不能使用 `rm -rf`。

### 不確定時
- 一般資料說的跟原始碼不同時：以原始碼為準，在文中寫出差異，並在 `OUTLINE.md` 標上 ⚠。
- 某個說法無法用原始碼或 GDB 證實時：改用「未確認」，並寫出確認方法。
- 寫正文之前：先把一章的回目表（`series.json`）給使用者確認。

<!-- BEGIN PROJECT CONTINUITY LEDGER -->
## Project Continuity Ledger

Keep the ledger at the selected workspace root, even when source is in a
nested or separate repository. `.ai/RECORD.md` holds durable project state and
concise resolved summaries; `.ai/DEBUG.md` holds active investigation state and
evidence history. Maintain these files without creating extra long-term memory
files unless explicitly asked.

### Experiment evidence

For archive requests or new run artifacts supplied for active work, use
`project-continuity-ledger`. Follow project conventions first. Reuse the
execution directory for late evidence. Copy and verify raw files, preserve
conflicts, leave ambiguous files at source and update run and failed-case
links together. Cite ledger-relative paths and lines when available.
Read-only analysis leaves artifacts and ledgers unchanged.

### Read order

Before non-trivial work, read `.ai/RECORD.md`. For debugging, read only as far
as needed in this order:

1. `.ai/RECORD.md`: `Current state` and `Handoff summary`.
2. `.ai/DEBUG.md`: `Current snapshot` for the relevant investigation.
3. Its `Corrections and superseded claims`.
4. Only the experiments relevant to the current next test.

Inherited text is context, not fresh proof. Treat unconfirmed, inferred,
provisional, or stale statements as hypotheses until revalidated.

### Investigation

- Separate Reported symptoms from Verified behavior. If they differ, correct
  the snapshot and use verified behavior as the acceptance target.
- For substantial investigations, follow `project-continuity-ledger`. Give
  observations stable IDs, source locations and capture/version scope.
  Check actual state against logs and expected behavior, including evidence
  against the leading explanation. Record failed lookups and limits.
- For DumpMem use `dumpfa-interpreter` and `references/DEBUG_WORKFLOW.md`.
  Match unlabeled captures to candidate builds. Check state lifetime and
  reuse. Without a match, limit claims to supported raw observations.
- Trace the affected item through relevant stores to its first discrepancy.
  Compare all peers of an anomalous structure for boundaries and spread.
  Exhaust relevant artifact checks before relying on source alone, another
  project, instrumentation or a rerun.
- In parallel, diff any same-project known-good baseline. Account for each
  difference on the failing path. Explain exclusions and retain unresolved
  candidates. Compare inputs, state, timing and outputs when a passing case
  exists. Record missing controls. Verify identity and isolate variables
  before claiming a controlled comparison.
- For each active hypothesis, link supporting and contrary observations,
  assumptions, gaps, a falsifying check and the cheapest decisive next test.
  Use a compact entry for simple cases.

### Root-cause and fix gates

- Keep root cause `Open` if no model covers the key observations. Use
  `Provisional hypothesis` when runtime assumptions remain. Use `Confirmed`
  only after observing or reproducing the decisive transition and ruling
  out plausible alternatives.
- A root-cause fix must restore the demonstrated violated invariant.
  Distinguish diagnostics, reproduction aids, mitigations and candidates.
  Record the mechanism, expected changes, acceptance test and actual
  validation. Require passing acceptance evidence for a verified fix.

### Ledger ownership and closeout

- In `.ai/RECORD.md`, overwrite `Current state` and `Handoff summary` in place
  instead of appending dated entries. Delete superseded status lines (git
  history holds them), keep those two sections within ~8 KB combined, and keep
  exactly one next action in `Handoff summary`.
- Update the snapshot in place. Preserve chronological experiments and
  corrections. Explicitly supersede stale claims. Before handoff, run a
  contradiction review across evidence, status and both ledgers.
- Report what changed in the evidence or what remains missing. For open
  issues, prioritize the check that best separates remaining explanations.
  On resolution keep the trace in DEBUG and summarize cause, fix and
  verification in RECORD.

<!-- END PROJECT CONTINUITY LEDGER -->

### 本專案的 ledger 補充

- 各章的實測值與製作紀錄放在 `codestory/<NN>-<slug>/measurements.md`，跨章的放在 `codestory/HISTORY.md`。不要另外建立其他記憶檔。
- 能從原始碼、`.config`、`.map`、ELF 或 GDB 查到的，先查再寫「未確認」。
