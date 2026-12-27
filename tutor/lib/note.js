// 把筆記和逐字稿寫進資料夾。內容由 web/core-note.mjs 產生，和網頁版共用
'use strict';
const fs = require('fs');
const path = require('path');
const { renderNote, noteName, renderTranscript, transcriptName } = require('../web/core-note.mjs');

function saveNote({ dir, lesson, page, summary, takeaways, now = new Date() }) {
  fs.mkdirSync(dir, { recursive: true });
  const base = noteName({ lesson, page, now });
  const text = renderNote({ lesson, page, summary, takeaways, now });
  for (let i = 1; ; i++) {
    const file = path.join(dir, `${base}${i > 1 ? ` (${i})` : ''}.md`);
    try { fs.writeFileSync(file, text, { flag: 'wx' }); return file; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
}

/** 逐字稿和筆記放在一起 */
function saveTranscript({ dir, note, lesson, page, lines }) {
  const file = transcriptName(note);
  fs.writeFileSync(path.join(dir, file), renderTranscript({ note, lesson, page, lines }));
  return file;
}

module.exports = { renderNote, saveNote, saveTranscript };
