// 視覺風格（典藏書頁）：每一頁只多一個樣式檔，圖和字型都在自己的網站，字型複製後不能壞。不用瀏覽器
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { REPO } = require('../lib/page');
const { SKIN, collect } = require('../../tools/build-site');
const { run } = require('../../tools/skin-tokens');

const DIR = path.join(REPO, 'tutor/site/skins', SKIN), css = fs.readFileSync(path.join(DIR, 'skin.css'), 'utf8');

test('建置：每一頁剛好載入一次，而且只給螢幕用；圖和字型都帶內容版本，內容和原檔相同', () => {
  const files = collect(), pages = [...files.keys()].filter(f => f.endsWith('.html')); assert.ok(pages.length > 100);
  for (const f of pages) {
    assert.equal(files.get(f).match(new RegExp(`<link rel="stylesheet" href="/skins/${SKIN}/skin\\.css\\?v=\\w{12}" media="screen">\n</head>`, 'g'))?.length, 1, f);
    assert.match(files.get(f), /Content-Security-Policy" content="[^"]*; font-src 'self';/, f);
  }
  const built = files.get(`skins/${SKIN}/skin.css`), refs = [...built.matchAll(/url\(([\w-]+\.\w+)(\?v=\w{12})?\)/g)]; assert.ok(refs.length >= 6);
  for (const [, u, v] of refs) { assert.ok(v, `${u} 沒有內容版本`); assert.ok(Buffer.from(files.get(`skins/${SKIN}/${u}`)).equals(fs.readFileSync(path.join(DIR, u))), `${u} 複製後要一樣`); }
  assert.ok(files.has('LICENSES/OFL-1.1.txt'), '字型的授權要一起發佈');
});
test('樣式檔：不連別的網站；引用的檔案都在；要求減少動態時換成不會動的圖', () => {
  const own = css.replace(/url\("data:[^"]*"\)/g, '');
  assert.doesNotMatch(own, /url\(["']?(https?:)?\/\/|@import/);
  for (const [, u] of own.matchAll(/url\(["']?([^"')]+)/g)) assert.ok(fs.existsSync(path.join(DIR, u)), u);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{[^}]*--a1:url\(still\.svg\)/);
  for (const f of ['still.svg', 'still-dark.svg']) assert.doesNotMatch(fs.readFileSync(path.join(DIR, f), 'utf8'), /<animate|@keyframes/, f);
});
test('文字對比：基本顏色照 WCAG AA，深淺色都是', () => { assert.deepEqual(run({ write: false }), []); });
