#!/usr/bin/env node
// 產生網頁版（Cloudflare 靜態檔）到 dist/。只複製下面白名單裡的檔案，其他一律不發佈。
//   node tools/build-site.js [輸出資料夾]
//   node tools/build-site.js --lessons   新增或改名一回之後，更新 worker/lessons.mjs
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { REPO, loadPage } = require('../tutor/lib/page');
const { listLessons, loadBank, checkById } = require('../tutor/lib/bank');
const { pageState } = require('../tutor/inject');

const MARK = '.zephyr-tutor-dist'; // 有這個檔案才敢清掉舊的輸出
/** [來源資料夾, 檔名規則, 輸出位置]。只看一般檔案，不跟 symlink，也不收點開頭的檔案 */
const ALLOW = [
  ['codestory', /^\d+-[\w-]+\/[\w-]+\.html$/, 'codestory'],
  ['codeviz', /^\d+-[\w-]+\/[\w-]+\.html$/, 'codeviz'],
  ['tutor/bank', /^\d+-[\w-]+\/[\w-]+\.json$/, 'tutor/bank'],
  ['tutor/web', /^[\w-]+\.(m?js|css)$/, 'tutor/web'],
  ['LICENSES', /^[\w.-]+$/, 'LICENSES'],
  ['tutor/site', /^[\w-]+\.(html|css)$/, ''],
];
/** 視覺風格：每一頁多載入一個樣式檔，HTML 和程式都不變。只有網頁版有，media="screen" 讓列印維持原樣。設成 '' 就回到原本的樣子 */
const SKIN = 'folio';
if (SKIN) ALLOW.push([`tutor/site/skins/${SKIN}`, /^[\w-]+\.(css|svg|woff2)$/, `skins/${SKIN}`]);
const withSkin = html => (SKIN ? html.replace('</head>', () => `<link rel="stylesheet" href="/skins/${SKIN}/skin.css" media="screen">\n</head>`) : html);
const SECRETS = [/AIza[\w-]{30,}/, /\bAQ\.[\w-]{20,}/, /GOCSPX-[\w-]+/, /-----BEGIN [A-Z ]*PRIVATE KEY/, /\/Users\/\w+/, /ya29\.[\w-]{20,}/];

const GEMINI = 'https://generativelanguage.googleapis.com wss://generativelanguage.googleapis.com';
const GSI = 'https://accounts.google.com/gsi/';
/** 頁面種類 → 可以連到哪裡。Google 登入的程式只准在設定頁載入，那一頁不連 Gemini */
const CSP = {
  lesson: { connect: GEMINI },
  settings: { script: `${GSI}client`, style: `${GSI}style`, connect: `${GSI} https://oauth2.googleapis.com https://www.googleapis.com`, frame: GSI },
  plain: {},
};
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function walk(dir, rel = '') {
  return fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap(e => {
    if (e.name.startsWith('.')) return [];
    const r = rel ? `${rel}/${e.name}` : e.name;
    return e.isDirectory() ? walk(dir, r) : e.isFile() ? [r] : [];
  });
}

/** 頁面裡每一段 inline script 都用雜湊放行；事後被塞進來的 script 不會執行 */
function withCsp(html, kind) {
  const { script = '', style = '', connect = '', frame = '' } = CSP[kind];
  const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`);
  const rules = [`default-src 'none'`, `script-src 'self' ${[...hashes, script].join(' ')}`, `style-src 'self' 'unsafe-inline' ${style}`, `img-src 'self' data:`, `font-src 'self'`, `connect-src 'self' ${connect}`, ...(frame ? [`frame-src ${frame}`] : []), `base-uri 'none'`, `form-action 'none'`];
  const meta = `<meta http-equiv="Content-Security-Policy" content="${rules.map(r => r.trim()).join('; ')}">${kind === 'lesson' ? '\n<meta name="tutor-mode" content="site">' : ''}`;
  const icon = '<link rel="icon" href="data:,">'; // 沒有圖示時，瀏覽器會自己去要 /favicon.ico，每次都用掉一次 Worker 的額度
  const out = html.replace(/<meta charset="utf-8">/i, m => `${m}\n${meta}\n${icon}`);
  if (out === html) throw new Error('頁面沒有 <meta charset="utf-8">，放不進 CSP');
  return out;
}

const LICENSE_URL = 'https://github.com/RobertttBS/zephyr-tutor/blob/main/LICENSE';
/** 教材頁原本只連到該章目錄。網頁版多一個回首頁的連結，只加在輸出檔，不改產生器 */
function withHome(html, file) {
  const [at, link] = file.startsWith('codestory/') ? ['<span class="sp"></span>', '<a href="/" style="white-space:nowrap">全部章節</a>'] : ['<header>', '<a class="up" href="/">全部章節</a>'];
  if (html.split(at).length !== 2) throw new Error(`${file} 找不到放首頁連結的位置（${at}）`);
  if (!html.includes(LICENSE_URL)) throw new Error(`${file} 沒有授權說明，請重建這一頁`);
  return html.replace(at, `${at}${link}`).replaceAll(LICENSE_URL, '/LICENSE.txt');
}

/** 使用導覽（tutor/web/tour.js）：放在首頁和教材頁最後。圖解、設定和隱私說明沒有 */
const TOUR = first => `<script src="/tutor/web/tour-steps.js"></script>\n<script src="/tutor/web/tour.js" data-key="zt-tour" data-home="/" data-first="/${first}"></script>`;
const beforeEnd = (html, tag) => { const i = html.lastIndexOf('</body>'); return `${html.slice(0, i)}${tag}\n${html.slice(i)}`; };

/** 每堂課的人數和排名（tutor/web/stats-site.mjs）：放在首頁、設定和教材頁。totals 是算「上完了沒」要的資料 */
const STATS = totals => `<link rel="stylesheet" href="/tutor/web/stats.css">${totals ? `\n<script>window.TUTOR_LESSONS = ${JSON.stringify(totals)};</script>` : ''}\n<script type="module" src="/tutor/web/stats-site.mjs"></script>`;
const LESSONS_FILE = path.join(REPO, 'worker', 'lessons.mjs');
/** 伺服器只收這份清單裡的回，免得資料庫被塞進別的東西 */
const lessonsModule = () => `// 由 node tools/build-site.js --lessons 產生，不要手改\nexport default ${JSON.stringify(listLessons().map(l => l.id), null, 1)};\n`;

/** 不存在的網址會執行 Worker。瀏覽器固定會來要圖示，所以給真的檔案 */
const ICON = Buffer.from('00000100010001010000010020003000000016000000' + '280000000100000002000000010020000000000004000000' + '00'.repeat(24), 'hex'); // 1x1 透明

/** 主機會把 .html 轉到沒有副檔名的網址，多一次來回。連結直接寫轉過去之後的網址；舊網址照樣能用 */
const cleanLinks = text => text.replace(/((?:href|data-first)(?:=\\?"|":"))(?![a-z]+:)([^"\\#?]*?)(index)?\.html(?=["\\#?])/g, (m, at, dir, index) => (!index ? at + dir : /(^|\/)$/.test(dir) ? `${at}${dir || './'}` : `${at}${dir}index`));

/** tutor/web 和 skins 的引用都加上內容雜湊，瀏覽器才能暫存，改版後又會馬上拿新的。所有檔案用同一個雜湊，同一個模組不會載入兩次 */
function versioned(files) {
  const web = [...files.keys()].filter(f => f.startsWith('tutor/web/')).sort(), skin = [...files.keys()].filter(f => f.startsWith('skins/')).sort(), sum = crypto.createHash('sha256');
  for (const f of [...web, ...skin]) sum.update(`${f}\0`).update(files.get(f)).update('\0');
  const v = `?v=${sum.digest('hex').slice(0, 12)}`;
  for (const f of web) files.set(f, files.get(f).replace(/(['"])(\.\/[\w-]+\.m?js)\1/g, `$1$2${v}$1`).replace("'tutor/web/' + file", `'tutor/web/' + file + '${v}'`));
  for (const f of skin.filter(f => f.endsWith('.css'))) files.set(f, files.get(f).replace(/url\(([\w-]+\.(?:svg|woff2))\)/g, `url($1${v})`));
  for (const [f, text] of files) if (f.endsWith('.html')) files.set(f, text.replace(/((?:src|href)="[./]*\/(?:tutor\/web|skins\/[\w-]+)\/[\w-]+\.(?:m?js|css))"/g, `$1${v}"`));
}

const HEADERS = `/*
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Content-Security-Policy: frame-ancestors 'none'
  Referrer-Policy: strict-origin-when-cross-origin
  Cross-Origin-Opener-Policy: same-origin-allow-popups
  Permissions-Policy: microphone=(self), camera=(), geolocation=()

/tutor/web/*
  Cache-Control: public, max-age=600, stale-while-revalidate=3600

/skins/*
  Cache-Control: public, max-age=600, stale-while-revalidate=3600
`;

/** 首頁算選擇題進度用：每一節一組，兩個數字是兩題確認題的正確選項。教材頁本來就公開答案 */
const answerKey = bank => bank.sections.map(s => s.confirm.map(q => q.options.findIndex(o => o.correct)).join('')).join(' ');

/** 每章在回答什麼：series.json 的 subtitle 到第一個問號，沒有問句就用整句 */
const question = dir => { const s = JSON.parse(fs.readFileSync(path.join(REPO, 'codestory', dir, 'series.json'), 'utf8')).subtitle; return s.match(/^.*?？/)?.[0] || s; };

function chapters() {
  const by = new Map();
  for (const l of listLessons()) { const dir = l.id.split('/')[0]; by.set(dir, [...(by.get(dir) || []), l]); }
  return [...by].map(([dir, ls]) => {
    const viz = path.join(REPO, 'codeviz', dir);
    const pages = fs.existsSync(viz) ? walk(viz).filter(f => f.endsWith('.html')).map(f => ({ href: `/codeviz/${dir}/${f}`, title: loadPage(`codeviz/${dir}/${f}`).title })) : [];
    const order = p => (/intro/.test(p.href) ? 0 : /overview/.test(p.href) ? 1 : 2);
    pages.sort((a, b) => order(a) - order(b));
    return `<details class="card ch" data-count="${ls.length}"${ls[0].ch === 1 ? ' open' : ''}><summary><span>${esc(ls[0].chapter)}<small>${esc(question(dir))}</small></span><span class="st">${ls.length} 回</span></summary>
<ol>${ls.map(l => `<li data-bank="${esc(l.id)}" data-total="${loadBank(l.id).sections.length}" data-key="${answerKey(loadBank(l.id))}"><a href="/${esc(l.page)}">${l.ch}-${l.no}　${esc(l.title)}</a><span class="st"></span></li>`).join('')}</ol>
<div class="viz"><a href="/codestory/${esc(dir)}/index.html">本章簡介</a>${pages.map(p => `<a href="${esc(p.href)}">圖解：${esc(p.title.replace(/^Ch\d+\s*/, ''))}</a>`).join('')}</div></details>`;
  }).join('\n');
}

/** 靜態的站內連結都要指得到檔案。JS 樣板裡的 ${…} 不算 */
function brokenLinks(files) {
  const has = new Set(files.keys()), bad = [];
  for (const [file, text] of files) {
    if (!file.endsWith('.html')) continue;
    for (const [, href] of text.matchAll(/(?:(?:href|src)=\\?"|"href":")([^"\\#?$]+)(?:[#?][^"\\]*)?\\?"/g)) {
      if (/^[a-z]+:/i.test(href)) continue;
      const to = href.startsWith('/') ? href.slice(1) : path.posix.join(path.posix.dirname(file), href);
      if (![to, `${to}.html`, `${to}index.html`].some(f => has.has(f))) bad.push(`${file} → ${href}`);
    }
  }
  return bad;
}

/** 回傳 Map(輸出路徑 → 內容)，還沒寫檔 */
function collect() {
  const files = new Map();
  for (const [dir, allow, to] of ALLOW) for (const f of walk(path.join(REPO, dir))) {
    if (allow.test(f)) files.set(to === 'LICENSES' ? `${to}/${f}.txt` : to ? `${to}/${f}` : f, fs.readFileSync(path.join(REPO, dir, f), f.endsWith('.woff2') ? undefined : 'utf8')); // 字型不是文字，照原樣複製
  }
  // 網站自己帶授權全文，不必等 GitHub。副檔名 .txt 才會直接在瀏覽器打開
  files.set('LICENSE.txt', fs.readFileSync(path.join(REPO, 'LICENSE'), 'utf8').replace(/LICENSES\/[\w.-]+/g, '$&.txt'));
  // 主機送 .txt 時不會註明編碼，瀏覽器會把中文顯示成亂碼。檔案開頭放 UTF-8 記號（BOM），瀏覽器一律以它為準
  for (const [f, text] of files) if (f.endsWith('.txt')) files.set(f, `\uFEFF${text}`);
  const lessons = listLessons();
  for (const l of lessons) {
    const err = [...checkById(l.id), ...(pageState(l.id) === 'current' ? [] : [`${l.id} 頁面裡的題庫是舊的，請執行 node tutor/inject.js`])];
    if (err.length) throw new Error(err.join('\n'));
  }
  if (!fs.existsSync(LESSONS_FILE) || fs.readFileSync(LESSONS_FILE, 'utf8') !== lessonsModule()) throw new Error('worker/lessons.mjs 是舊的，請執行 node tools/build-site.js --lessons');
  const tour = TOUR(lessons[0].page), totals = STATS(Object.fromEntries(lessons.map(l => [l.id, answerKey(loadBank(l.id))])));
  files.set('index.html', files.get('index.html').replace('<!--tour-->', tour).replace('<!--chapters-->', () => chapters()).replace('<!--first-->', `/${lessons[0].page}`));
  for (const f of ['index.html', 'settings.html']) files.set(f, beforeEnd(files.get(f), totals));
  for (const l of lessons) files.set(l.page, beforeEnd(beforeEnd(files.get(l.page), tour), STATS()));
  for (const [f, text] of files) if (f.endsWith('.html')) files.set(f, withSkin(f.includes('/') ? withHome(text, f) : text));
  for (const [f, text] of files) if (/\.(html|m?js)$/.test(f)) files.set(f, cleanLinks(text));
  versioned(files);
  for (const [f, text] of files) {
    if (f.endsWith('.html')) files.set(f, withCsp(text, f === 'settings.html' ? 'settings' : f.startsWith('codestory/') ? 'lesson' : 'plain'));
  }
  files.set('_headers', HEADERS); files.set('favicon.ico', ICON);
  const leaks = [...files].flatMap(([f, t]) => SECRETS.filter(re => re.test(t)).map(re => `${f}：像是金鑰或本機路徑（${re}）`));
  if (leaks.length) throw new Error(leaks.join('\n'));
  const bad = brokenLinks(files);
  if (bad.length) throw new Error(`連結指不到檔案：\n${bad.join('\n')}`);
  return files;
}

function build(out = path.join(REPO, 'dist')) {
  const files = collect(); // 檢查全過才動舊的輸出
  if (fs.existsSync(out)) {
    if (fs.readdirSync(out).length && !fs.existsSync(path.join(out, MARK))) throw new Error(`${out} 不是這個程式產生的，沒有動它`);
    fs.rmSync(out, { recursive: true });
  }
  for (const [f, text] of files) { const to = path.join(out, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); }
  fs.writeFileSync(path.join(out, MARK), '');
  fs.writeFileSync(path.join(out, '.assetsignore'), `${MARK}\n.assetsignore\n`);
  return files;
}

if (require.main === module) {
  if (process.argv[2] === '--lessons') { fs.writeFileSync(LESSONS_FILE, lessonsModule()); console.log('✓ worker/lessons.mjs'); } else try {
    const files = build(process.argv[2] && path.resolve(process.argv[2]));
    console.log(`dist：${files.size} 個檔案，${(([...files.values()].reduce((n, t) => n + Buffer.byteLength(t), 0)) / 1e6).toFixed(1)} MB`);
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
module.exports = { SKIN, build, collect, withCsp };
