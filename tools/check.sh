#!/bin/sh
# 一次跑完全部檢查，不重建、不改檔案。互不相關的同時跑，全部跑完才列出失敗的關卡；任何一關失敗就回傳 1。
#   tools/check.sh             說「完成」之前跑
#   tools/check.sh --release   部署之前跑：工作區要乾淨、不准有跳過的測試、e2e 改用真的 workerd（wrangler）
# 需要 ~/zephyrproject（核對引用的原始碼）和 Google Chrome。GDB 量測另外跑 verify/run.sh。
cd "$(dirname "$0")/.." || exit 1
release=
case "$1" in '') ;; --release) release=1 ;; *) echo "用法：tools/check.sh [--release]"; exit 2 ;; esac
log=$(mktemp -d); bad=; names=
start() { # <名稱> <指令…>  在背景跑，結果由 report 印
  name=$1; shift; names="$names $name"
  ( "$@" >"$log/$name" 2>&1; echo $? >"$log/$name.rc" ) &
}
report() { # 等背景的都跑完，照順序印
  wait
  for name in $names; do
    if [ "$(cat "$log/$name.rc" 2>/dev/null)" = 0 ]; then echo "ok    $name  $(grep -E '^(測試|稽核) ' "$log/$name")"
    else echo "失敗  $name"; tail -n 30 "$log/$name" | cut -c1-600; bad="$bad $name"; fi
  done
  names=
}
clean() { out=$(git status --porcelain) || return 1; echo "$out"; [ -z "$out" ]; }
unit() {
  node --test --test-reporter=tap tutor/test/*.test.js >"$log/unit.tap"; rc=$?
  n=$(sed -n 's/^# tests //p' "$log/unit.tap"); skip=$(sed -n 's/^# skipped //p' "$log/unit.tap")
  grep -E '^ *not ok|# SKIP' "$log/unit.tap"; echo "測試 ${n:-0} 項，跳過 ${skip:-0} 項"
  [ "$rc" -eq 0 ] && [ "${n:-0}" -gt 0 ] && { [ -z "$release" ] || [ "${skip:-1}" -eq 0 ]; }
}
story() { rc=0; for d in codestory/*/; do node tools/code-story/scripts/check.js "$d" || rc=1; done; return $rc; }
anims() { node tools/shot.js audit codestory/*/*.html --width "$1"; } # 連載頁每張圖和動畫的每一步
viz() { node tools/code-walkthrough/scripts/check.js codeviz/*/*.html; }
e2e() {
  [ -n "$release" ] || { node tutor/e2e/site.js; return; }
  w=$PWD/node_modules/.bin/wrangler
  [ -x "$w" ] || { echo "沒有安裝 wrangler，請執行 npm ci"; return 1; }
  node tutor/e2e/site.js --wrangler "$w"
}
[ -z "$release" ] || start 工作區乾淨 clean
start 單元測試 unit
start 題庫 node tutor/check.js
start 章節頁 story
start 圖解頁 viz
report
# 單元測試有些看時序，不能和 Chrome 搶 CPU，所以開 Chrome 的都排在後面
start 動畫版面390 anims 390
start 動畫版面1280 anims 1280
start 動畫版面反例 node tools/shot.js selftest # 故意弄壞 1 步，稽核要變紅
report
start 瀏覽器 e2e # 電腦太忙時容易逾時，所以等上面的跑完才開始
report
echo "log: $log"
[ -z "$bad" ] || { echo "失敗：$bad"; exit 1; }
echo "全部通過"
