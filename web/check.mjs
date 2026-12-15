// 파이썬 엔진과 JS 엔진 결과 대조: node web/check.mjs
import { createRequire } from "module"; import { execSync } from "child_process"; import fs from "fs";
const require = createRequire(import.meta.url);
const E = require("./engine.js"); const D = JSON.parse(fs.readFileSync(new URL("./data.json", import.meta.url)));
const py = JSON.parse(execSync(`python3 web/py_cases.py`).toString());
let bad = 0;
for (const c of py) {
  const t = c.target;
  const r = c.kind === "allin"
    ? E.simulate(D, c.champ, c.level, c.items, t, c.titems, c.extra, c.opt, c.ks, c.order)
    : E.trade(D, c.champ, c.level, c.items, t, c.titems, c.combo, c.extra, c.opt, c.ks, c.order);
  const got = c.kind === "allin" ? [r.ttk, r.win, r.kite, r.slowUp] : [r.damage, r.after, r.cycle, r.lane20];
  const ok = got.every((v, i) => (v === null && c.expect[i] === null) || Math.abs(v - c.expect[i]) < 0.01);
  if (!ok) { bad++; console.log("불일치", c.kind, c.champ, c.level, c.ks, c.order, got, c.expect); }
}
console.log(bad ? `불일치 ${bad}건 / ${py.length}건` : `파이썬 엔진과 모두 일치 (${py.length}건)`);
