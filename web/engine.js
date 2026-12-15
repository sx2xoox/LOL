// engine/ (Python) 의 브라우저용 이식본 v2. 수치와 규칙은 파이썬 엔진과 같아야 하며, web/check.mjs 로 대조합니다.
(function (root) {
  const DT = 0.01, EPS = 1e-9;
  const growth = (b, g, L) => { const n = L - 1; return b + g * n * (0.7025 + 0.0175 * n); };
  const lerp = (lo, hi, L) => lo + (hi - lo) * (L - 1) / 17;
  const val = (v, r) => Array.isArray(v) ? (r > 0 ? v[Math.max(r, 1) - 1] : 0) : (v ?? 0);

  function skillRanks(order, L) {
    const rk = { Q: 0, W: 0, E: 0, R: 0 };
    for (let lv = 1; lv <= L; lv++) {
      if (lv === 6 || lv === 11 || lv === 16) { rk.R++; continue; }
      if (lv <= 3) { rk[order[lv - 1]]++; continue; }
      const cap = Math.ceil(lv / 2);
      for (const s of order) if (rk[s] < 5 && rk[s] < cap) { rk[s]++; break; }
    }
    return rk;
  }

  class Kit {
    constructor(spec, L, order, useR) {
      this.modeled = !!spec;
      this.spec = spec || { abilities: {}, passive: {} };
      this.order = order || this.spec.default_order || "QWE";
      this.ranks = skillRanks(this.order, L);
      if (!useR) this.ranks.R = 0;
      this.ab = this.spec.abilities || {};
      this.until = {};
    }
    rank(k) { return this.ranks[k] || 0; }
    describe() { return this.modeled ? `${this.order} · ` + Object.entries(this.ranks).map(([k, v]) => k + v).join("/") : "스킬 모델 없음 (기본 공격만)"; }
    startSteroids(now) { for (const [k, a] of Object.entries(this.ab)) if (a.kind === "steroid" && this.rank(k) > 0) this.until[k] = now + val(a.duration, this.rank(k)); }
    active(k, now) { return now < (this.until[k] ?? -1); }
    bonusStat(stat, now) {
      let t = 0;
      for (const [k, a] of Object.entries(this.ab)) if (a.kind === "steroid" && this.active(k, now)) t += val((a.stats || {})[stat] ?? 0, this.rank(k));
      return t;
    }
    passiveMs(now) {
      const p = this.spec.passive || {}; let ms = p.ms_flat || 0;
      for (const [k, v] of Object.entries(p.ms_flat_while || {})) if (this.active(k, now)) ms = v;
      return ms;
    }
    cooldown(k, haste, now) {
      const a = this.ab[k]; let cd = val(a.cd, this.rank(k)) * 100 / (100 + haste);
      for (const [kk, m] of Object.entries(a.cd_mult_while || {})) if (this.active(kk, now)) cd *= val(m, this.rank(kk));
      return cd;
    }
    damage(k, c) {
      const a = this.ab[k], r = this.rank(k), d = a.dmg || {};
      return val(d.flat ?? 0, r) + val(d.total_ad ?? 0, r) * c.total_ad + val(d.bonus_ad ?? 0, r) * c.bonus_ad
        + val(d.ap ?? 0, r) * c.ap + val(d.target_max_hp ?? 0, r) * c.target_max_hp;
    }
    keysOf(kind) { return Object.entries(this.ab).filter(([k, a]) => a.kind === kind && this.rank(k) > 0).map(([k]) => k); }
    stackDamage(k, hp) { const a = this.ab[k], r = this.rank(k); return Math.max(val(a.min ?? 0, r), val(a.pct_max_hp ?? 0, r) * hp); }
    tradeCombos() { return this.modeled ? (this.spec.trade_combos || { "평타": ["A"] }) : { "평타 2회": ["A", "A"] }; }
  }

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
    const base_ad = growth(s.attackdamage || 0, s.attackdamageperlevel || 0, L);
    return {
      champion: key, name: ch.name, level: L, melee: !!ch.melee, range: ch.range, windup: ch.windup ?? 0.2,
      max_hp: growth(s.hp, s.hpperlevel, L) + tot.hp,
      armor: growth(s.armor, s.armorperlevel, L) + tot.armor,
      mr: growth(s.spellblock, s.spellblockperlevel, L) + tot.mr,
      base_ad, bonus_ad: tot.ad, ad: base_ad + tot.ad, ap,
      as_base: s.attackspeed, as_ratio: ch.as_ratio ?? s.attackspeed,
      bonus_as: growth(0, s.attackspeedperlevel || 0, L) / 100 + tot.as,
      crit: tot.crit, crit_mult: 1.75 + tot.crit_dmg,
      lethality: tot.lethality, armor_pen_pct: Math.min(tot.armor_pen_pct, 1), mpen_flat: tot.mpen_flat, mpen_pct: Math.min(tot.mpen_pct, 1),
      haste: tot.haste, lifesteal: tot.lifesteal, ms_base: s.movespeed, ms_flat: tot.ms_flat, ms_pct: tot.ms_pct,
      keys, items: items.slice(), bonus_hp: tot.hp, gold: items.reduce((a, i) => a + D.items[i].gold, 0),
    };
  }
  const aspd = (st, extra, mult) => Math.max(0.2, Math.min((st.as_base + st.as_ratio * (st.bonus_as + extra)) * mult, 2.5));
  const physMult = (a, t) => 100 / (100 + Math.max(t.armor * (1 - a.armor_pen_pct) - a.lethality, 0));
  const magicMult = (a, t) => 100 / (100 + Math.max(t.mr * (1 - a.mpen_pct) - a.mpen_flat, 0));

  class Combat {
    constructor(D, champ, L, items, target, tItems, extra, opt, keystone, order) {
      this.opt = Object.assign({ duration: 20, window: 5, useR: true, rylaiItemDot: false, useNukes: true }, opt || {});
      this.L = L;
      this.a = champStats(D, champ, L, items, extra);
      this.t = champStats(D, target.champion, L, tItems, target.extra_stats);
      this.kit = new Kit(D.kits[champ] || null, L, order, this.opt.useR);
      this.ak = this.a.keys; this.tk = this.t.keys;
      this.eff = {}; for (const i of items) if (D.effects[i]) this.eff[D.effects[i].key] = D.effects[i];
      this.ranged = !this.a.melee;
      this.keystone = keystone || null;
      this.rune = keystone ? D.runes[keystone] : null;
      this.pool = this.t.max_hp * (1 + (target.shield_pct_max_hp || 0));
      this.pm = physMult(this.a, this.t); this.mm = magicMult(this.a, this.t);
      this.giant = 0;
      if (this.ak.has("dominik")) { const e = this.eff.dominik; this.giant = e.giant_slayer_max * Math.min(1, Math.max(0, this.t.bonus_hp) / e.giant_slayer_full_at_bonus_hp); }
      this.asMult = this.tk.has("frozen_heart") ? 0.8 : 1;
      this.critRed = this.tk.has("randuin") ? 0.30 : 0;
      this.aaRed = this.tk.has("steelcaps") ? 0.10 : 0;
      this.dealt = 0; this.win = 0; this.ttk = null;
      this.bySource = {}; this.byType = { physical: 0, magic: 0, true: 0 };
      this.attacks = 0;
      this.stacks = {}; for (const k of this.kit.keysOf("stack_proc")) this.stacks[k] = 0;
      this.botrkStacks = 0; this.botrkReady = 0; this.guinsoo = 0; this.lt = 0;
      this.ready = {}; this.now = 0; this.burns = {}; this.slows = [];
    }
    ap() { let ap = this.a.ap; if (this.ak.has("blackfire") && this.burns.blackfire) ap *= 1 + this.eff.blackfire.ap_amp_while_burning; return ap; }
    totalAd(now) { return this.a.ad + this.kit.bonusStat("ad", now); }
    bonusAd(now) { return this.a.bonus_ad + this.kit.bonusStat("ad", now); }
    amp(now) {
      let m = 1 + this.giant;
      if (this.ak.has("liandry")) { const e = this.eff.liandry; m *= 1 + Math.min(e.suffering_max, e.suffering_per_sec * Math.trunc(now)); }
      return m;
    }
    deal(now, amt, type, src) {
      if (amt <= 0) return;
      if (type === "physical") amt *= this.pm;
      else if (type === "magic") amt *= this.mm * (1 + (this.ak.has("abyssal") ? this.eff.abyssal.magic_taken_amp : 0));
      amt *= this.amp(now);
      this.dealt += amt;
      if (now <= this.opt.window + EPS) this.win += amt;
      this.bySource[src] = (this.bySource[src] || 0) + amt;
      this.byType[type] += amt;
      if (this.ttk === null && this.dealt >= this.pool) this.ttk = now;
    }
    hpNow() { return Math.max(this.pool - this.dealt, 0); }
    slow(now, pct, dur) { this.slows.push([now, now + dur, pct]); }
    burn(k, now, dur, tick) { const b = this.burns[k]; if (!b) this.burns[k] = { end: now + dur, next: now + tick, start: now }; else b.end = now + dur; }
    onSpell(now, fromItemDot) {
      if (this.ak.has("rylai") && (!fromItemDot || this.opt.rylaiItemDot)) { const s = this.eff.rylai.slow_on_ability; this.slow(now, s.pct, s.dur); }
      if (fromItemDot) return;
      if (this.keystone === "deathfire") this.burn("deathfire", now, this.rune.dur_spell, this.rune.tick);
      for (const k of ["liandry", "blackfire"]) if (this.ak.has(k)) this.burn(k, now, this.eff[k].dur, this.eff[k].tick);
    }
    tick(now) {
      for (const k of Object.keys(this.burns)) {
        const b = this.burns[k];
        while (b.next <= now + EPS && b.next <= b.end + EPS) {
          const tt = b.next;
          if (k === "deathfire") {
            const r = this.rune;
            let d = lerp(r.base_per_tick[0], r.base_per_tick[1], this.L) + r.bonus_ad_per_tick * this.bonusAd(tt) + r.ap_per_tick * this.ap();
            if (tt - b.start >= r.linger_after - EPS) d *= 1 + r.linger_amp;
            this.deal(tt, d, "magic", "죽음불꽃 손길");
            b.next += r.tick; continue;
          }
          const e = this.eff[k];
          if (k === "liandry") this.deal(tt, e.burn_pct_maxhp_per_tick * this.t.max_hp, "magic", "리안드리 화상");
          else this.deal(tt, e.burn_flat_per_tick + e.burn_ap_per_tick * this.ap(), "magic", "어둠불꽃 화상");
          this.onSpell(tt, true);
          b.next += e.tick;
        }
        if (b.next > b.end + EPS) delete this.burns[k];
      }
    }
    label(k) { return `${k} ${this.kit.ab[k].name || ""}`.trim(); }
    stackHit(now, src) {
      for (const k of Object.keys(this.stacks)) {
        const a = this.kit.ab[k];
        if ((a.stack_from || ["attack"]).includes(src)) {
          this.stacks[k]++;
          if (this.stacks[k] >= a.every) {
            this.stacks[k] = 0;
            this.deal(now, this.kit.stackDamage(k, this.t.max_hp), a.dtype, this.label(k));
            if (a.spell) this.onSpell(now);
          }
        }
      }
    }
    ctx(now) { return { total_ad: this.totalAd(now), bonus_ad: this.bonusAd(now), ap: this.ap(), target_max_hp: this.t.max_hp }; }
    onhit(now, hp) {
      const e = this.eff, ak = this.ak;
      if (ak.has("botrk")) {
        this.deal(now, e.botrk.onhit_phys_current_hp[this.ranged ? "ranged" : "melee"] * hp, "physical", "몰락한 왕의 검");
        if (now >= this.botrkReady) {
          this.botrkStacks++;
          if (this.botrkStacks >= 3) { const s = e.botrk.slow_every_3_onhit; this.slow(now, s.pct, s.dur); this.botrkStacks = 0; this.botrkReady = now + s.cd; }
        }
      }
      if (ak.has("guinsoo")) this.deal(now, e.guinsoo.onhit_magic, "magic", "구인수의 격노검");
      if (ak.has("witsend")) this.deal(now, e.witsend.onhit_magic, "magic", "마법사의 최후");
      if (ak.has("nashor")) this.deal(now, e.nashor.onhit_magic + e.nashor.onhit_magic_ap * this.ap(), "magic", "내셔의 이빨");
      for (const k of this.kit.keysOf("onhit")) this.deal(now, this.kit.damage(k, this.ctx(now)), this.kit.ab[k].dtype, this.label(k));
      this.stackHit(now, "attack");
    }
    interval() {
      let x = this.ak.has("guinsoo") ? this.eff.guinsoo.as_stack * this.guinsoo : 0;
      if (this.keystone === "lethal_tempo") x += this.lt * this.rune.as_per_stack[this.a.melee ? "melee" : "ranged"];
      x += this.kit.bonusStat("as", this.now);
      return 1 / aspd(this.a, x, this.asMult);
    }
    attack(now, useEmp) {
      this.now = now; this.attacks++;
      const ad = this.totalAd(now), a = this.a;
      const crit = (1 - a.crit) + a.crit * a.crit_mult * (1 - this.critRed);
      this.deal(now, ad * crit * (1 - this.aaRed), "physical", "기본 공격");
      for (const k of this.kit.keysOf("empower")) {
        if (useEmp && now + EPS >= (this.ready[k] ?? 0)) {
          const ab = this.kit.ab[k];
          this.deal(now, this.kit.damage(k, this.ctx(now)), ab.dtype, this.label(k));
          this.ready[k] = now + this.kit.cooldown(k, a.haste, now);
          if (ab.spell) this.onSpell(now);
        }
      }
      this.onhit(now, this.hpNow());
      if (this.ak.has("guinsoo")) {
        const g = this.eff.guinsoo; this.guinsoo = Math.min(this.guinsoo + 1, g.max_stacks);
        if (this.attacks >= 7 && (this.attacks - 7) % g.phantom_every === 0) this.onhit(now + 0.15, this.hpNow());
      }
      if (this.ak.has("kraken") && this.attacks % this.eff.kraken.every_n_attacks === 0) {
        const [lo, hi] = this.eff.kraken.bonus_phys[this.ranged ? "ranged" : "melee"];
        const missing = 1 - this.hpNow() / this.pool;
        this.deal(now, lerp(lo, hi, this.L) * (1 + this.eff.kraken.missing_hp_amp_max * missing), "physical", "크라켄 학살자");
      }
      if (this.keystone === "lethal_tempo") {
        const r = this.rune, mr = a.melee ? "melee" : "ranged";
        if (this.lt >= r.max_stacks) {
          const g = this.ak.has("guinsoo") ? this.eff.guinsoo.as_stack * this.guinsoo : 0;
          const bas = a.bonus_as + this.lt * r.as_per_stack[mr] + g;
          this.deal(now, lerp(r.bolt[mr][0], r.bolt[mr][1], this.L) * (1 + r.bolt_bonus_as_scaling * bas), a.ap > a.bonus_ad ? "magic" : "physical", "치명적 속도");
        }
        this.lt = Math.min(this.lt + 1, r.max_stacks);
      }
    }
    castNuke(k, now) {
      this.now = now;
      const ab = this.kit.ab[k], hit = now + (ab.cast_time || 0);
      this.deal(hit, this.kit.damage(k, this.ctx(hit)), ab.dtype, this.label(k));
      this.ready[k] = now + this.kit.cooldown(k, this.a.haste, now);
      if (ab.spell) this.onSpell(hit);
      this.stackHit(hit, k);
      return hit;
    }
    slowStats(window) {
      const n = Math.round(window / DT); let slowed = 0, integ = 0;
      for (let i = 0; i < n; i++) {
        const now = i * DT; let mx = -1;
        for (const [s, e, p] of this.slows) if (s <= now && now < e && p > mx) mx = p;
        if (mx >= 0) { slowed += DT; integ += mx * DT; }
      }
      return [slowed / window, integ / window];
    }
    allin() {
      const o = this.opt;
      if (o.useR) this.kit.startSteroids(0);
      let next = 0;
      const nukes = o.useNukes ? this.kit.keysOf("nuke") : [];
      const steps = Math.floor(o.duration / DT) + 1;
      for (let st = 0; st < steps; st++) {
        const now = st * DT; this.now = now;
        this.tick(now);
        if (now + EPS >= next) { this.attack(now, true); next = now + this.interval(); }
        else for (const k of nukes) if (now + EPS >= (this.ready[k] ?? 0)) next = Math.max(next, this.castNuke(k, now));
        if (this.ttk !== null && now > o.window) break;
      }
      const [up, avg] = this.slowStats(o.window);
      const a = this.a, t = this.t;
      const aMs = (a.ms_base + a.ms_flat + this.kit.passiveMs(0)) * (1 + a.ms_pct);
      const tMs = (t.ms_base + t.ms_flat) * (1 + t.ms_pct) * (1 - avg);
      return { a, t, kit: this.kit.describe(), ttk: this.ttk, win: this.win, hp: this.pool, bySource: this.bySource, byType: this.byType,
        attacks: this.attacks, slowUp: up, avgSlow: avg, kite: aMs * (1 - a.windup) - tMs,
        ehpPhys: a.max_hp * (1 + a.armor / 100), ehpMagic: a.max_hp * (1 + a.mr / 100), gold: a.gold };
    }
    trade(combo, tail = 6, gap = 5) {
      let t = 0, next = 0, pending = false; const used = [];
      for (const tok of combo) {
        this.tick(t);
        if (tok === "A") {
          t = Math.max(t, next);
          this.attack(t, pending); pending = false;
          const iv = this.interval(); next = t + iv; t += this.a.windup * iv;
        } else if (this.kit.ab[tok] && this.kit.rank(tok) > 0) {
          const kind = this.kit.ab[tok].kind; used.push(tok);
          if (kind === "empower") { pending = true; next = t; }
          else if (kind === "nuke") t = this.castNuke(tok, t);
        }
      }
      const burst = this.dealt, end = t, steps = Math.floor(tail / DT) + 1;
      for (let i = 0; i < steps; i++) this.tick(end + i * DT);
      const cycle = Math.max(...used.map(k => this.kit.cooldown(k, this.a.haste, 1e9)), end, 1);
      const [up] = this.slowStats(cycle);
      const n20 = 1 + Math.floor(19.999 / Math.max(cycle, gap));
      return { combo: combo.slice(), damage: this.dealt, burst, after: this.dealt - burst, duration: end, cycle,
        pct: this.dealt / this.t.max_hp, lane20: this.dealt * n20, trades20: n20, slowTime: up * cycle, bySource: Object.assign({}, this.bySource),
        a: this.a, t: this.t, kit: this.kit.describe() };
    }
  }

  const simulate = (D, champ, L, items, target, tItems, extra, opt, ks, order) => new Combat(D, champ, L, items, target, tItems, extra, opt, ks, order).allin();
  const trade = (D, champ, L, items, target, tItems, combo, extra, opt, ks, order) => new Combat(D, champ, L, items, target, tItems, extra, opt, ks, order).trade(combo);

  function autoSpec(D, key) {
    if (D.builds[key]) return D.builds[key];
    const tag = D.champions[key].tags[0], pool = D.pools[tag] || D.pools.Fighter;
    const meta = [pool.meta[0], ...pool.meta.slice(1).filter(i => !pool.boots.includes(i)).slice(0, 5)];
    return { champion: key, role: tag, auto: true, runes_as_stats: { adaptive: 9 }, stage_levels: { 2: 9, 3: 11, 4: 13, 5: 15, 6: 18 },
      meta_items: pool.meta, builds: [{ id: "meta_auto", label: `${tag} 기본 메타 (자동)`, tag: "meta", items: meta }],
      explore_pool: pool.pool, explore_boots: pool.boots, unique_groups: [["3033", "3036", "6694"]] };
  }

  function* combinations(arr, k, start = 0, acc = []) {
    if (acc.length === k) { yield acc.slice(); return; }
    for (let i = start; i < arr.length; i++) { acc.push(arr[i]); yield* combinations(arr, k, i + 1, acc); acc.pop(); }
  }

  // 조합 탐색: 신발 1개 + 풀에서 (stage-1)개. objective: balanced | ttk | kite
  function explore(D, spec, target, stage, objective, minNovelty, opt, keystone, order, top = 15) {
    const champ = spec.champion, lvl = spec.stage_levels[String(stage)], extra = spec.runes_as_stats;
    const pool = spec.explore_pool.filter(i => D.items[i]), boots = spec.explore_boots.filter(i => D.items[i]);
    const meta = new Set(spec.meta_items || []), groups = (spec.unique_groups || []).map(g => new Set(g));
    const mb = spec.builds.find(b => b.tag === "meta");
    const ks = keystone !== undefined ? keystone : mb.keystone;
    const base = simulate(D, champ, lvl, mb.items.slice(0, stage), target, target.items.slice(0, stage), extra, opt, mb.keystone, order || mb.order);
    const bttk = base.ttk || 25;
    const score = r => {
      const ttk = r.ttk || 25;
      if (objective === "ttk") return -ttk;
      if (objective === "kite") return r.kite;
      return (bttk / ttk - 1) + (r.kite - base.kite) / 100 * 0.6 + (r.ehpPhys / base.ehpPhys - 1) * 0.4;
    };
    const out = [];
    for (const bt of boots) for (const c of combinations(pool, stage - 1)) {
      if (groups.some(g => c.filter(i => g.has(i)).length > 1)) continue;
      const items = [bt, ...c];
      const novelty = c.filter(i => !meta.has(i)).length;
      if (novelty < minNovelty) continue;
      const r = simulate(D, champ, lvl, items, target, target.items.slice(0, stage), extra, opt, ks, order);
      out.push({ items, r, novelty, score: score(r) });
    }
    out.sort((x, y) => y.score - x.score);
    return { base, baseLabel: mb.label, level: lvl, total: out.length, top: out.slice(0, top) };
  }

  const api = { simulate, trade, explore, autoSpec, skillRanks, Combat, Kit, champStats, growth };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.NM = api;
})(typeof window !== "undefined" ? window : globalThis);
