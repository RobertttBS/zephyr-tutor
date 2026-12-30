# 00：共用工具和樣片（15 章開工前先做一次）

目標：做好 15 個 agent 共用的影片工具 `$V/kit`，並用它做出一支 60–90 秒的樣片，證明「配音 → 對時 → 畫面 → 合成」整條路走得通。

先完整讀 `~/orca/projects/zephyr_tutor/video/COMMON.md`（路徑代號也在那裡）。你是唯一可以寫 `$V/kit` 的人。

## 直接沿用，不要重寫

`~/Desktop/youtube-videos/01-trust-pyramid/`（唯讀，成品已經通過驗收）：

- `lib/kit.js`：繪圖元件、`cue(i)`、字幕、「旁白：AI 合成」標示、`checkLayout`。
- `tools/render.mjs`：直接讀 WebGL 畫布，比 skill 內建的快。這支 358 秒的影片，6 個並行大約 1.5 分鐘渲染完。
- `tools/tts.py`、`tools/timing.py`、`tools/check.mjs`、`tools/build.py`、`tools/script_md.py`。
- `build/model/ggml-small.bin`：whisper 模型。複製到 `$K/model/`，不要連過去，使用者可能會刪掉原本的 `build/`。

另外參考 `~/Desktop/youtube-videos/06-agent-manager/`。skill：`~/.claude/skills/threejs-video/SKILL.md`、`~/.claude/skills/gemini-tts-zh/SKILL.md`。

## 要改或新增的

**工具（都以 `chNN/eM` 為參數，可以再加段落 id 只做那幾段）**

| 檔案 | 要求 |
|---|---|
| `tools/lint.py` | 檢查 `episode.json`：欄位齊全、每段有 `source`、一句不超過 26 字、`tail` 的題目段至少 4 秒、旁白沒有 `0x` 開頭的位址；估計總長（每分鐘約 250 字加停頓） |
| `tools/say.py` | 由 `tts.py` 改成。voice、style、seed 寫死在 kit。已存在就跳過。每次請求（含失敗和重錄）加一行到 `$V/tts-log.csv`。讀 `$V/chNN/budget.txt` 的上限，超過就拒絕。`budget.txt` 不存在也拒絕。遇到 402 或額度不足的 429 時寫 `$V/STOP-TTS`，之後所有章節都不再呼叫，直到使用者刪掉它。支援 `--dry-run` |
| `tools/timing.py` | whisper 提示詞改成 Zephyr 用語，並允許 `$V/chNN/terms.txt` 補充 |
| `tools/check.mjs` | 原本的檢查，加上：程式碼小於 30px、畫面超過 6 秒沒變化（題目停頓除外）。同時產生每段的總覽圖 |
| `tools/build.py` | 渲染有改的段落、接片、響度、`final.srt`、`script.md`、規格檢查，另外輸出每 10 秒一格的 `sheet.png` |
| `tools/verify.py` | 不帶參數時掃過全部章節，印出一張表：每集的長度、規格、檢查結果、`coverage.md` 節數、配音次數。最後驗收用 |

**排隊**：全機同時最多 3 個 TTS 請求、2 個 whisper、6 個渲染用的 Chrome。用 `$V/locks/` 的檔案鎖做（Python `fcntl.flock`），程式死掉時鎖要自動放開。`tts-log.csv` 的寫入和上限檢查也要在鎖裡面。

**`lib/kit.js` 新增的元件**（這門課反覆用到）：

- `code({file, from, to, hot})`：程式碼面板。由建置步驟從原始檔讀進場景用的 JSON，場景不能手打程式碼。`file` 相對於 `$Z`，`apps/` 開頭的相對於 `$R`。顯示行號、檔名，能逐行亮起，能省略中間幾行。行不存在時報錯。
- `memory()`：一條或一欄記憶體，有位址、大小、標籤，可以改值、搬動指標。
- `queue()`：排隊的方塊，可以插入、取出、換位置。
- `lanes()`：時間軸，每條橫線是一個執行緒、中斷或 CPU，能畫出誰在跑、事件和擋住的區間。
- `bits()`：一排位元，能亮、滅、標編號。
- `table()`：用號碼當索引查一格的表。
- `thread()`：執行緒卡片，有名字、優先級、狀態，在各集長得一樣。
- `quiz()`：題目、2–4 個選項、倒數、公布答案。猜題和確認題都用它。
- `chapterTag()`：左上角的章、集、回標示。

固定顏色意義並寫進 README：正在跑、能跑在排隊、睡著等待、中斷、錯誤、目前重點。每種同時要有文字或形狀的區別。

**`$K/README.md`**：每支指令的用法、`episode.json` 的完整範例、每個元件的 5 行範例、顏色表。15 個 agent 只靠這份就要能開工。

## 樣片

內容：第 9 章第 1 回「空間夠，卻要不到」的第 2 節。讀 `$R/codestory/09-heap/ch01-fragmentation.js`、`$R/tutor/bank/09-heap/01-fragmentation.json`、`$R/codestory/09-heap/measurements.md`。

放在 `$V/pilot/e1/`，照 COMMON §3 的一個完整循環做：猜題（停 4 秒）、過程動畫、一段程式碼、誤解、確認題（停 5 秒）。請求上限 10 次，寫進 `$V/pilot/budget.txt`。

## 驗收

1. 每支工具都用樣片實際跑過，並貼出結果。
2. 故意弄壞各一次，確認會報錯：程式碼行號不存在、文字出框、超過請求上限（用 `--dry-run` 測，不花錢）。
3. 同時開 3 個 `build.py`，確認渲染有排隊，結束後沒有殘留的 Chrome 和鎖。
4. 每個新元件都有一張測試畫面，拼成 `$K/gallery.png` 並看過。
5. 樣片通過 COMMON §8 B。

完成後把 `$K` 設成唯讀（`chmod -R a-w`），用 COMMON §11 的格式回報，附上樣片和 `gallery.png` 的路徑，請使用者確認聲音、速度和畫面風格。**不要接著做章節。**
