// 파이썬 엔진과 JS 엔진 결과 대조: node web/check.mjs
import { createRequire } from "module"; import { execSync } from "child_process"; import fs from "fs";
const require = createRequire(import.meta.url);
const E = require("./engine.js"); const D = JSON.parse(fs.readFileSync(new URL("./data.json", import.meta.url)));
let bad = 0;
for (const tid of Object.keys(D.targets)) for (const st of [2,3,4,5]) {
  const py = JSON.parse(execSync(`python3 -m engine compare builds/vayne_top.json --target ${tid} --stages ${st} --json`).toString());
  for (const row of py) {
    const b = D.spec.builds.find(x => x.id === row.build), t = D.targets[tid];
    const r = E.simulate(D, "Vayne", D.spec.stage_levels[st], b.items.slice(0, st), t, t.items.slice(0, st), D.spec.runes_as_stats, {}, b.keystone);
    const ok = (r.ttk === row.ttk || Math.abs(r.ttk - row.ttk) < 1e-6) && Math.abs(r.win - row.window_damage) < 0.01 && Math.abs(r.kite - row.kite_margin) < 0.01;
    if (!ok) { bad++; console.log("불일치", tid, st, row.build, r.ttk, row.ttk, r.win, row.window_damage); }
  }
}
console.log(bad ? `불일치 ${bad}건` : "파이썬 엔진과 모두 일치");
