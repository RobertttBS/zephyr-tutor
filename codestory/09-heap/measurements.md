# Ch9 實測值與製作紀錄

build：`B13`（`build-heap-app`，本 repo 的 `apps/heap`）、`B2`（`build-heap`，`samples/basic/sys_heap`）。
重跑：`PORT=24900 verify/run.sh ch09-frag ch09-bucket ch09-slab ch09-kheap`。

## 實測
- B2 序列埠：`free 196` → `allocated 156, free 36` → realloc 100：`free 92` → free：`free 196`。
- B13 序列埠：`alloc60=0`、`merge: alloc60=0x20000284`、`fifth=-12`、`slab_reuse: got=0x20001e70`、
  `slab_wait: … used=4`、`kheap_timeout: … second=0`、`kheap_wake: a=0x20000d44 b=0`、`kheap_next: b=0x20000d44`。
- 第 1、3、4、5 回與 CW 細看頁：`verify/ch09-frag.expected`（細看頁的 port 產生時比對 7 個時間點）。
- 第 4 回：`verify/ch09-bucket.expected`。第 2 回：`ch09-slab.expected`。第 6 回：`ch09-kheap.expected`。
- 「動手改」：歸還 D 取代 C，`alloc60=0`；把第一個 60 改成 52，得到 `0x20000314`。用暫存副本 build 並執行過。

## 只依原始碼、沒有實測的部分
- `HARDENING_BASIC` 實際觸發 `k_panic`（重複歸還）。寫超出範圍已實測（暫存 app）：借 40 B 寫 44 B 正常，寫 45 B 歸還時 `FATAL ERROR 4`。
- `alloc_chunk` 第一段試滿 3 次、大型 heap、aligned 配置、`k_heap_realloc` 的叫醒。

## 進度
- code-story 6 回、CW intro／overview／split-merge 完成；build、check、verify 通過；桌機與手機寬度截圖看過。
- pm-review：`layout-check.js` 在 390／1024／1440 沒有遮擋和橫向溢出；只回報產生器模板的小按鈕（高度低於 32px），全書相同。
- 手機寬度時，目錄地圖、記憶體圖和圖解頁的圖要左右滑動（模板行為，Ch7 相同）。

## 補圖（2026-12-30）
數字都取自 `verify/ch09-*.expected` 和上面的實測，沒有新的量測。
- 第 1 回 `fit`（anim，新增）：借不借得到看最長的一段空位，不看合計。讀過 `sys_heap_alloc`、`free_chunk`、`bytes_to_chunksz`。140、76 B 是 18、10 單位扣 4 B 表頭算出來的；逐洞比對是示意。
- 第 2 回 `fl`（anim，取代 memory `f`）：空格子自己記下一格，借和還只動串列頭。讀過 `create_free_list`、`k_mem_slab_alloc`、`k_mem_slab_free`。歸還的兩步順序依原始碼，每次結束後的串列是實測。
- 第 2 回 `hand`（timeline，取代 flow `hand`）：有人在等時，區塊換手沒有空檔。讀過 `k_mem_slab_free`、`k_mem_slab_alloc`。執行順序依原始碼，沒有量時間。
- 第 3 回 `k`（tree，取代 struct `k`）：空 chunk 的資料區拿來放串列編號。讀過 `enum chunk_fields`、`chunk_field`、`chunk_mem`、`set_chunk_size`、`set_chunk_used`。
- 第 3 回 `nb`（anim，新增）：一個指標就能算出自己和左右鄰居。讀過 `mem_to_chunkid`、`left_chunk`、`right_chunk`、`chunk_used`。
- 第 4 回 `ring`（tree，新增）：bucket 只存一個編號，串列在空 chunk 裡。讀過 `free_list_add_bidx`、`bucket_idx`。
- 第 4 回 `srch`（anim，取代 table `w`）：看一組、做一次位元運算就有答案。讀過 `alloc_chunk`、`free_list_remove_bidx`。第一段試 3 次的迴圈沒有畫，也沒有實測。
- 第 5 回 `wr`（tree，取代 memory `sp`）：切開只改四個數字。讀過 `split_chunks`、`sys_heap_init`、`sys_heap_alloc`。切之前結尾記號的左鄰 25 依原始碼，沒有實測。
- 第 5 回 `ov`（anim，新增）：寫 45 B 時，走到右鄰就走不回來。讀過 `sys_heap_free`、`left_chunk`、`right_chunk`。寫 44／45 B 的結果是實測；蓋成 1 是舉例。
- 第 6 回 `wk`（anim，取代 table `kw`）：歸還時全部叫醒，各自再試。讀過 `k_heap_free`、`z_heap_alloc_helper`、`z_unpend_all`。第 1～6 步的空間大小與先後是實測；第 7 步只實測到 b 拿到同一個位址，剩 36 B 是推算。
審查：P1 2 個、P2 9 個，已修。另修正第 3 回正文兩處：4 B 表頭來自 `CONFIG_SYS_HEAP_SMALL_ONLY=y`，不是因為 heap 小於 256 KB。仍未確認：重複歸還的 `k_panic`、第 6 回第 7 步剩 36 B。
