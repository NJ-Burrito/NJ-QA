// no console window may ever pop up. Every child process NJ-QA starts (node, python, powershell, cmd, taskkill, where …)
// runs hidden unless the caller says windowsHide:false on purpose (Chrome itself, Explorer). Loaded once per process, before any spawn.
'use strict';
const cp = require('child_process');
if (process.platform === 'win32' && !cp.__njqaHidden) {
  cp.__njqaHidden = true;
  const opt = (o) => (o && typeof o === 'object' ? ('windowsHide' in o ? o : { ...o, windowsHide: true }) : { windowsHide: true });
  // the options object is the first plain object after the command (args array and callbacks skipped)
  const wrap = (name) => {
    const orig = cp[name];
    cp[name] = function (...a) {
      let i = a.findIndex((x, k) => k > 0 && x && typeof x === 'object' && !Array.isArray(x));
      if (i < 0) { i = a.findIndex((x, k) => k > 0 && typeof x === 'function'); if (i < 0) i = a.length; a.splice(i, 0, {}); }
      a[i] = opt(a[i]);
      return orig.apply(this, a);
    };
  };
  ['spawn', 'spawnSync', 'execFile', 'execFileSync', 'exec', 'execSync', 'fork'].forEach(wrap);
  try { require('module').syncBuiltinESMExports(); } catch { /* old node: CJS callers are covered anyway */ }
}
module.exports = {};
