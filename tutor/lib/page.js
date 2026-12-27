// 從 repo 讀教材頁。解析邏輯在 web/core-page.mjs，和網頁版共用
'use strict';
const fs = require('fs');
const path = require('path');
const core = require('../web/core-page.mjs');

const REPO = path.resolve(__dirname, '..', '..');

function loadPage(rel, repo = REPO) {
  return core.extractData(fs.readFileSync(path.join(repo, rel), 'utf8'));
}

module.exports = { ...core, REPO, loadPage };
