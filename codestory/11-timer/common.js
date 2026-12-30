// Ch11 共用：B12（qemu_cortex_m3 / apps/timeout）
const S = require('../../tools/code-story/scripts/story-lib.js');
exports.P = S.project({ root: require('os').homedir() + '/zephyrproject',
                        config: require('os').homedir() + '/zephyrproject/build-timeout/zephyr/.config' });
exports.r = (id, h) => `<span data-ref="${id}">${h}</span>`;
exports.APP = 'apps/timeout/src/main.c';
exports.TO = 'zephyr/kernel/timeout.c';
exports.LS = 'zephyr/kernel/timeout/list.h';
exports.TM = 'zephyr/kernel/timer.c';
exports.ST = 'zephyr/drivers/timer/cortex_m_systick.c';
exports.CORE = 'zephyr/drivers/timer/system_timer_generic.h';
exports.CLK = 'zephyr/include/zephyr/sys/clock.h';

// 補圖用：文字、靠左文字，以及「1 格幾 px」的時間軸。seg(from, to) 畫一段從第 from 格到第 to 格的條
exports.T = (x, y, label, o) => ({ shape: 'text', x, y, label, ...o });
exports.L = (x, y, label, o) => ({ shape: 'text', x, y, label, anchor: 'start', ...o });
exports.axis = (x0, px, y, h = 28) => ({
  at: t => x0 + t * px,
  span: (a, b) => ({ x: x0 + a * px + 1, w: (b - a) * px - 2 }),
  seg: (a, b, label, o) => ({ shape: 'bar', x: x0 + a * px + 1, w: (b - a) * px - 2, y, h, label, ...o }),
});
