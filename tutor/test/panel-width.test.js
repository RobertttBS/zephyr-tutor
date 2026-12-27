'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { fit, limits, byKey, room } = require('../web/panel-width.mjs');

test('面板寬度：夾在最小和最大之間，正文至少留 480px', () => {
  assert.deepEqual(limits(1440), { min: 320, max: 720 });
  assert.deepEqual(limits(1024), { min: 320, max: 544 });
  assert.deepEqual(limits(900), { min: 320, max: 420 });
  assert.deepEqual([fit(100, 1440), fit(500.4, 1440), fit(9999, 1440), fit(700, 1024)], [320, 500, 720, 544]);
});
test('面板寬度：沒存過或存壞了就用預設 400', () => {
  for (const bad of [null, undefined, '', 'abc', 'NaN', '-5', '0', 'Infinity']) assert.equal(fit(bad, 1440), 400, String(bad));
  assert.equal(fit('520', 1440), 520);
});
test('面板寬度：鍵盤往左變寬、往右變窄，Home 最窄、End 最寬', () => {
  assert.deepEqual(['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Tab'].map(k => byKey(k, 400, 1440)), [420, 380, 320, 720, null]);
  assert.deepEqual([byKey('ArrowLeft', 720, 1440), byKey('ArrowRight', 320, 1440)], [720, 320]);
});
test('面板寬度：預設寬度時，目錄仍在視窗 1360px 以上才出現', () => {
  assert.deepEqual([room(1359, 400).toc, room(1360, 400).toc, room(1440, 720).toc], [false, true, false]);
  assert.deepEqual([room(1440, 720).figure, room(1440, 740).figure], [true, false]);
});
