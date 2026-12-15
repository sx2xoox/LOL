// engine/ (Python) 의 브라우저용 이식본. 수치와 규칙은 파이썬 엔진과 같아야 하며, web/check.mjs 로 대조합니다.
(function (root) {
  const DT = 0.01;
  const growth = (b, g, L) => { const n = L - 1; return b + g * n * (0.7025 + 0.0175 * n); };

  const ORDER = ["Q","W","E","Q","Q","R","Q","W","Q","W","R","W","W","E","E","R","E","E"];
  const rank = (s, L) => ORDER.slice(0, L).filter(x => x === s).length;

  function vayneKit(L, useR) {
    const q = rank("Q", L), w = rank("W", L), r = useR ? rank("R", L) : 0;
    const QR = [0.85,0.95,1.05,1.15,1.25], QCD = [6,5,4,3,2], WP = [0.04,0.055,0.07,0.085,0.10], WM = [40,55,70,85,100];
    const RAD = [35,50,65], RDUR = [8,10,12], RQ = [0.30,0.40,0.50];
    const rOn = t => r > 0 && t < RDUR[r-1];
    return {
      desc: `Q${q}/W${w}/R${r}`,
      bonusAd: t => rOn(t) ? RAD[r-1] : 0,
      passiveMs: t => rOn(t) ? 90 : 30,
      qCd: (h, t) => q === 0 ? 1e9 : QCD[q-1] * 100 / (100 + h) * (rOn(t) ? 1 - RQ[r-1] : 1),
      qBonus: (ad, ap) => q === 0 ? 0 : QR[q-1] * ad + 0.5 * ap,
      wTrue: hp => w === 0 ? 0 : Math.max(WM[w-1], WP[w-1] * hp),
    };
  }
  const genericKit = () => ({ desc: "기본 공격만", bonusAd: () => 0, passiveMs: () => 0, qCd: () => 1e9, qBonus: () => 0, wTrue: () => 0 });

  function champStats(D, key, L, items, extra) {
    const ch = D.champions[key], s = ch.stats;
    const tot = { ad:0, ap:0, as:0, hp:0, armor:0, mr:0, crit:0, crit_dmg:0, ms_flat:0, ms_pct:0, lethality:0, armor_pen_pct:0, mpen_flat:0, mpen_pct:0, haste:0, mana:0, lifesteal:0 };
    for (const id of items) for (const [k, v] of Object.entries(D.items[id].stats)) tot[k] = (tot[k] || 0) + v;
    extra = extra || {};
    for (const [k, v] of Object.entries(extra)) if (k !== "adaptive") tot[k] = (tot[k] || 0) + v;
    if (extra.adaptive) { if (tot.ap > tot.ad) tot.ap += extra.adaptive; else tot.ad += extra.adaptive * 0.6; }
    tot.crit = Math.min(tot.crit, 1);
    const keys = new Set(items.map(i => D.effects[i] && D.effects[i].key).filter(Boolean));
    let ap = tot.ap; if (keys.has("rabadon")) ap *= 1.3;
    const o = {
      melee: !!ch.melee, windup: ch.windup ?? 0.2,
      max_hp: growth(s.hp, s.hpperlevel, L) + tot.hp,
      armor: growth(s.armor, s.armorperlevel, L) + tot.armor,
      mr: growth(s.spellblock, s.spellblockperlevel, L) + tot.mr,
      ad: growth(s.attackdamage || 0, s.attackdamageperlevel || 0, L) + tot.ad, bonus_ad: tot.ad,
      ap, as_base: s.attackspeed, as_ratio: ch.as_ratio ?? s.attackspeed,
      bonus_as: growth(0, s.attackspeedperlevel || 0, L) / 100 + tot.as,
      crit: tot.crit, crit_mult: 1.75 + tot.crit_dmg,
      lethality: tot.lethality, apen: Math.min(tot.armor_pen_pct, 1), mpen_flat: tot.mpen_flat, mpen_pct: Math.min(tot.mpen_pct, 1),
      haste: tot.haste, ms: s.movespeed, ms_flat: tot.ms_flat, ms_pct: tot.ms_pct, keys, bonus_hp: tot.hp,
      gold: items.reduce((a, i) => a + D.items[i].gold, 0),
    };
    return o;
  }

  const aspd = (st, extra, mult) => Math.max(0.2, Math.min((st.as_base + st.as_ratio * (st.bonus_as + extra)) * mult, 2.5));

  function simulate(D, champ, L, items, target, tItems, extra, opt, keystone) {
    opt = Object.assign({ duration: 20, window: 5, useR: true, rylaiItemDot: false }, opt || {});
    const a = champStats(D, champ, L, items, extra);
    const t = champStats(D, target.champion, L, tItems, target.extra_stats);
    const kit = champ === "Vayne" ? vayneKit(L, opt.useR) : genericKit();
    const ak = a.keys, tk = t.keys, eff = {};
    for (const i of items) if (D.effects[i]) eff[D.effects[i].key] = D.effects[i];
    const ranged = !a.melee;
    const rune = keystone ? D.runes[keystone] : null;
    let lt = 0; const df = { end: -1, next: 0, start: 0 };
    const lerp = (lo, hi) => lo + (hi - lo) * (L - 1) / 17;
    const pool = t.max_hp * (1 + (target.shield_pct_max_hp || 0));
    const pm = 100 / (100 + Math.max(0, t.armor * (1 - a.apen) - a.lethality));
    const mm = 100 / (100 + Math.max(0, t.mr * (1 - a.mpen_pct) - a.mpen_flat));
    let dealt = 0, win = 0, ttk = null;
    const src = {}, typ = { physical: 0, magic: 0, true: 0 };
    let attacks = 0, wst = 0, bst = 0, bready = 0, gst = 0, qready = 0, qcasts = 0, next = 0;
    const burns = {}; let slows = [], slowed = 0, slowInt = 0;
    let giant = 0;
    if (ak.has("dominik")) { const e = eff.dominik; giant = e.giant_slayer_max * Math.min(1, Math.max(0, t.bonus_hp) / e.giant_slayer_full_at_bonus_hp); }
    const amp = now => { let m = 1 + giant; if (ak.has("liandry")) { const e = eff.liandry; m *= 1 + Math.min(e.suffering_max, e.suffering_per_sec * Math.floor(now)); } return m; };
    const curAp = () => a.ap * (ak.has("blackfire") && burns.blackfire ? 1 + eff.blackfire.ap_amp_while_burning : 1);
    const deal = (now, amt, ty, s) => {
      if (amt <= 0) return;
      if (ty === "physical") amt *= pm; else if (ty === "magic") amt *= mm * (1 + (ak.has("abyssal") ? eff.abyssal.magic_taken_amp : 0));
      amt *= amp(now);
      dealt += amt; if (now <= opt.window + 1e-9) win += amt;
      src[s] = (src[s] || 0) + amt; typ[ty] += amt;
      if (ttk === null && dealt >= pool) ttk = now;
    };
    const slow = (now, p, d) => slows.push([now + d, p]);
    const onAbility = (now, fromDot) => {
      if (ak.has("rylai") && (!fromDot || opt.rylaiItemDot)) slow(now, eff.rylai.slow_on_ability.pct, eff.rylai.slow_on_ability.dur);
      if (fromDot) return;
      if (keystone === "deathfire") { if (now > df.end) { df.start = now; df.next = now + rune.tick; } df.end = now + rune.dur_spell; }
      for (const k of ["liandry", "blackfire"]) if (ak.has(k)) {
        const e = eff[k];
        if (!burns[k]) burns[k] = { end: now + e.dur, nt: now + e.tick }; else burns[k].end = now + e.dur;
      }
    };
    const onhit = (now, hp) => {
      if (ak.has("botrk")) {
        deal(now, eff.botrk.onhit_phys_current_hp[ranged ? "ranged" : "melee"] * hp, "physical", "몰락한 왕의 검");
        if (now >= bready && ++bst >= 3) { const s = eff.botrk.slow_every_3_onhit; slow(now, s.pct, s.dur); bst = 0; bready = now + s.cd; }
      }
      if (ak.has("guinsoo")) deal(now, eff.guinsoo.onhit_magic, "magic", "구인수의 격노검");
      if (ak.has("witsend")) deal(now, eff.witsend.onhit_magic, "magic", "마법사의 최후");
      if (ak.has("nashor")) deal(now, eff.nashor.onhit_magic + eff.nashor.onhit_magic_ap * curAp(), "magic", "내셔의 이빨");
      if (++wst >= 3) { wst = 0; deal(now, kit.wTrue(t.max_hp), "true", "W 은화살"); }
    };
    const steps = Math.floor(opt.duration / DT) + 1;
    const asMult = tk.has("frozen_heart") ? 0.8 : 1, critRed = tk.has("randuin") ? 0.3 : 0, aaRed = tk.has("steelcaps") ? 0.1 : 0;
    for (let i = 0; i < steps; i++) {
      const now = i * DT, hp = Math.max(pool - dealt, 0);
      for (const k of Object.keys(burns)) {
        const b = burns[k], e = eff[k];
        while (b.nt <= now + 1e-9 && b.nt <= b.end + 1e-9) {
          if (k === "liandry") deal(b.nt, e.burn_pct_maxhp_per_tick * t.max_hp, "magic", "리안드리 화상");
          else deal(b.nt, e.burn_flat_per_tick + e.burn_ap_per_tick * curAp(), "magic", "어둠불꽃 화상");
          onAbility(b.nt, true); b.nt += e.tick;
        }
        if (b.nt > b.end + 1e-9) delete burns[k];
      }
      if (keystone === "deathfire") while (df.next <= now + 1e-9 && df.next <= df.end + 1e-9) {
        const tt = df.next;
        let d = lerp(...rune.base_per_tick) + rune.bonus_ad_per_tick * (a.bonus_ad + kit.bonusAd(tt)) + rune.ap_per_tick * curAp();
        if (tt - df.start >= rune.linger_after - 1e-9) d *= 1 + rune.linger_amp;
        deal(tt, d, "magic", "죽음불꽃 손길"); df.next += rune.tick;
      }
      if (now + 1e-9 >= next) {
        attacks++;
        const ad = a.ad + kit.bonusAd(now);
        deal(now, ad * ((1 - a.crit) + a.crit * a.crit_mult * (1 - critRed)) * (1 - aaRed), "physical", "기본 공격");
        if (now + 1e-9 >= qready) {
          qcasts++; deal(now, kit.qBonus(ad, curAp()), "physical", "Q 구르기");
          qready = now + kit.qCd(a.haste, now);
          if (kit.qBonus(ad, 0) > 0) onAbility(now, false);
        }
        onhit(now, hp);
        if (ak.has("guinsoo")) {
          gst = Math.min(gst + 1, eff.guinsoo.max_stacks);
          if (attacks >= 7 && (attacks - 7) % eff.guinsoo.phantom_every === 0) onhit(now + 0.15, Math.max(pool - dealt, 0));
        }
        if (ak.has("kraken") && attacks % eff.kraken.every_n_attacks === 0) {
          const [lo, hi] = eff.kraken.bonus_phys[ranged ? "ranged" : "melee"];
          const miss = 1 - Math.max(pool - dealt, 0) / pool;
          deal(now, (lo + (hi - lo) * (L - 1) / 17) * (1 + eff.kraken.missing_hp_amp_max * miss), "physical", "크라켄 학살자");
        }
        const mr = a.melee ? "melee" : "ranged";
        const gAs = ak.has("guinsoo") ? eff.guinsoo.as_stack * gst : 0;
        if (keystone === "lethal_tempo") {
          if (lt >= rune.max_stacks) {
            const bas = a.bonus_as + lt * rune.as_per_stack[mr] + gAs;
            deal(now, lerp(...rune.bolt[mr]) * (1 + rune.bolt_bonus_as_scaling * bas), a.ap > a.bonus_ad ? "magic" : "physical", "치명적 속도");
          }
          lt = Math.min(lt + 1, rune.max_stacks);
        }
        next = now + 1 / aspd(a, gAs + (keystone === "lethal_tempo" ? lt * rune.as_per_stack[mr] : 0), asMult);
      }
      slows = slows.filter(s => s[0] > now);
      if (slows.length && now < opt.window) { slowed += DT; slowInt += Math.max(...slows.map(s => s[1])) * DT; }
      if (ttk !== null && now > opt.window) break;
    }
    const avgSlow = slowInt / opt.window;
    const ams = (a.ms + a.ms_flat + kit.passiveMs(0)) * (1 + a.ms_pct);
    const tms = (t.ms + t.ms_flat) * (1 + t.ms_pct) * (1 - avgSlow);
    return {
      ttk, win, pool, src, typ, attacks, qcasts, gold: a.gold,
      slowUp: slowed / opt.window, kite: ams * (1 - a.windup) - tms, ams, tms,
      ehpP: a.max_hp * (1 + a.armor / 100), ehpM: a.max_hp * (1 + a.mr / 100), kit: kit.desc,
    };
  }

  function combos(arr, k, start = 0, cur = [], out = []) {
    if (cur.length === k) { out.push(cur.slice()); return out; }
    for (let i = start; i < arr.length; i++) { cur.push(arr[i]); combos(arr, k, i + 1, cur, out); cur.pop(); }
    return out;
  }

  function explore(D, spec, target, stage, objective, minNovelty, opt, keystone) {
    const L = spec.stage_levels[String(stage)];
    const ti = target.items.slice(0, stage);
    const meta = new Set(spec.meta_items), groups = (spec.unique_groups || []).map(g => new Set(g));
    const mb = spec.builds.find(b => b.tag === "meta");
    const base = simulate(D, spec.champion, L, mb.items.slice(0, stage), target, ti, spec.runes_as_stats, opt, mb.keystone);
    const ks = keystone || mb.keystone;
    const out = [];
    for (const bt of spec.explore_boots) for (const c of combos(spec.explore_pool, stage - 1)) {
      if (groups.some(g => c.filter(x => g.has(x)).length > 1)) continue;
      const items = [bt, ...c];
      const r = simulate(D, spec.champion, L, items, target, ti, spec.runes_as_stats, opt, ks);
      r.items = items; r.novelty = c.filter(x => !meta.has(x)).length;
      out.push(r);
    }
    const score = r => {
      const ttk = r.ttk ?? 25;
      if (objective === "ttk") return -ttk;
      if (objective === "kite") return r.kite;
      return ((base.ttk ?? 25) / ttk - 1) + (r.kite - base.kite) / 100 * 0.6 + (r.ehpP / base.ehpP - 1) * 0.4;
    };
    out.sort((x, y) => score(y) - score(x));
    return { base, baseBuild: mb, total: out.length, list: out.filter(r => r.novelty >= minNovelty) };
  }

  const api = { simulate, explore, champStats, growth, rank };
  if (typeof module !== "undefined") module.exports = api; else root.LabEngine = api;
})(this);
