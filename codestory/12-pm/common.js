// 各回共用的設定
const S = require('../../tools/code-story/scripts/story-lib.js');
// 圖用的小工具：x、y、文字、其他欄位；S14 是小一號的字
const T = (x, y, label, o = {}) => ({ shape: 'text', x, y, label, ...o });
const LEFT = { anchor: 'start' }, RIGHT = { anchor: 'end' }, S14 = { anchor: 'start', size: 14 };
const bar = (x, y, w, label, tone, o = {}) => ({ shape: 'bar', x, y, w, ...(label ? { label } : {}), ...(tone ? { tone } : {}), ...o });
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-pm-app/zephyr/.config' });
module.exports = {
  P, T, LEFT, RIGHT, S14, bar,
  series: __dirname + '/series.json',
  r: (id, h) => `<span data-ref="${id}">${h}</span>`,
  IDLE: 'zephyr/kernel/idle.c',
  PM: 'zephyr/subsys/pm/pm.c',
  POL: 'zephyr/subsys/pm/policy/policy_default.c',
  LOCK: 'zephyr/subsys/pm/policy/policy_state_lock.c',
  LAT: 'zephyr/subsys/pm/policy/policy_latency.c',
  DR: 'zephyr/subsys/pm/device_runtime.c',
  TO: 'zephyr/kernel/timeout.c',
  APP: 'apps/pm/src/main.c',
  SOC: 'apps/pm/src/soc_pm.c',
  DTS: 'apps/pm/app.overlay',
};
