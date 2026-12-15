"""교전 시뮬레이터 (0.01초 단위).

두 가지 상황을 계산합니다.
- allin(): 서로 붙어서 끝까지 싸우는 상황. 처치 시간, 5초 피해, 둔화 가동률, 카이팅 여유.
- trade(combo): 라인전 짧은 딜교 (예: Q→평타→E 후 빠짐). 1회 피해, 이후 화상 피해, 재사용 주기, 10초당 압박.

상대는 맞기만 합니다. 모델 가정과 한계: docs/MODEL.md
"""
from __future__ import annotations

from dataclasses import dataclass, field

from .data import GameData
from .kit import Kit
from .stats import attack_speed, champion_stats, magic_multiplier, phys_multiplier

DT = 0.01


@dataclass
class Options:
    duration: float = 20.0
    window: float = 5.0
    use_r: bool = True
    rylai_from_item_dot: bool = False
    use_nukes: bool = True          # 올인에서 즉발 스킬(E 등)을 쿨마다 사용


@dataclass
class Result:
    attacker: dict
    target: dict
    kit: str
    ttk: float | None
    window_damage: float
    total_hp: float
    by_source: dict = field(default_factory=dict)
    by_type: dict = field(default_factory=dict)
    attacks: int = 0
    slow_uptime: float = 0.0
    avg_slow: float = 0.0
    kite_margin: float = 0.0
    ehp_phys: float = 0.0
    ehp_magic: float = 0.0


@dataclass
class TradeResult:
    combo: list
    damage: float
    burst: float
    after: float
    duration: float
    cycle: float
    pct_hp: float
    lane20: float
    trades20: int
    slow_time: float
    by_source: dict


def _lerp(lo, hi, level):
    return lo + (hi - lo) * (level - 1) / 17.0


class Combat:
    def __init__(self, gd: GameData, champ: str, level: int, items: list[str], target_def: dict, target_items: list[str],
                 extra: dict | None = None, opt: Options | None = None, keystone: str | None = None, order: str | None = None):
        self.opt = opt or Options()
        self.level = level
        self.a = champion_stats(gd, champ, level, items, extra)
        self.t = champion_stats(gd, gd.champion_key(target_def["champion"]), level, target_items, target_def.get("extra_stats"))
        self.kit = Kit(gd.kit(champ), level, order, self.opt.use_r)
        self.ak, self.tk = self.a["item_keys"], self.t["item_keys"]
        self.eff = {gd.effects[i]["key"]: gd.effects[i] for i in items if i in gd.effects}
        self.ranged = not self.a["melee"]
        self.keystone = keystone
        self.rune = gd.runes.get(keystone) if keystone else None
        self.pool = self.t["max_hp"] * (1 + target_def.get("shield_pct_max_hp", 0.0))
        self.pm = phys_multiplier(self.a, self.t)
        self.mm = magic_multiplier(self.a, self.t)
        self.giant = 0.0
        if "dominik" in self.ak:
            e = self.eff["dominik"]
            self.giant = e["giant_slayer_max"] * min(1.0, max(0.0, self.t["bonus_hp"]) / e["giant_slayer_full_at_bonus_hp"])
        self.as_mult = 0.8 if "frozen_heart" in self.tk else 1.0
        self.crit_red = 0.30 if "randuin" in self.tk else 0.0
        self.aa_red = 0.10 if "steelcaps" in self.tk else 0.0
        self.dealt = 0.0
        self.window_damage = 0.0
        self.ttk = None
        self.by_source: dict[str, float] = {}
        self.by_type = {"physical": 0.0, "magic": 0.0, "true": 0.0}
        self.attacks = 0
        self.stacks: dict[str, int] = {k: 0 for k in self.kit.keys_of("stack_proc")}
        self.botrk_stacks = 0
        self.botrk_ready = 0.0
        self.guinsoo = 0
        self.lt = 0
        self.ready: dict[str, float] = {}
        self.now = 0.0
        self.burns: dict[str, dict] = {}
        self.slows: list[tuple[float, float, float]] = []  # (start, end, pct)
        # 룬 핵심 상태
        self.adaptive_magic = self.a["ap"] > self.a["bonus_ad"]
        self.ks_hits: list[float] = []
        self.ks_ready = 0.0
        self.pta_count = 0
        self.pta_on = False
        self.conq = 0
        self.conq_until = -1.0
        self.first_hit = None
        self.hob_left = 0
        self.dmg_log: list[tuple[float, float]] = []
        self.phase_at = None
        self.last_attack = -99.0

    # ---------- 공통
    def conq_af(self, now):
        if self.keystone != "conqueror" or now > self.conq_until:
            return 0.0
        return self.conq * _lerp(*self.rune["af"], self.level)

    def ap(self):
        ap = self.a["ap"] + (self.conq_af(self.now) if self.adaptive_magic else 0.0)
        if "blackfire" in self.ak and "blackfire" in self.burns:
            ap *= 1 + self.eff["blackfire"]["ap_amp_while_burning"]
        return ap

    def total_ad(self, now):
        return self.a["ad"] + self.kit.bonus_stat("ad", now) + (0.0 if self.adaptive_magic else 0.6 * self.conq_af(now))

    def bonus_ad(self, now):
        return self.a["bonus_ad"] + self.kit.bonus_stat("ad", now) + (0.0 if self.adaptive_magic else 0.6 * self.conq_af(now))

    def amp(self, now):
        m = 1.0 + self.giant
        if "liandry" in self.ak:
            e = self.eff["liandry"]
            m *= 1.0 + min(e["suffering_max"], e["suffering_per_sec"] * int(now))
        if self.keystone == "press_the_attack" and self.pta_on:
            m *= 1 + self.rune["amp"]
        if self.keystone == "first_strike" and self.first_hit is not None and now <= self.first_hit + self.rune["dur"] + 1e-9:
            m *= 1 + self.rune["amp"]
        return m

    def deal(self, now, amount, dtype, source):
        if amount <= 0:
            return
        if dtype == "physical":
            amount *= self.pm
        elif dtype == "magic":
            amount *= self.mm * (1 + (self.eff["abyssal"]["magic_taken_amp"] if "abyssal" in self.ak else 0.0))
        amount *= self.amp(now)
        self.dealt += amount
        self.dmg_log.append((now, amount))
        if now <= self.opt.window + 1e-9:
            self.window_damage += amount
        self.by_source[source] = self.by_source.get(source, 0.0) + amount
        self.by_type[dtype] += amount
        if self.ttk is None and self.dealt >= self.pool:
            self.ttk = now

    def hp_now(self):
        return max(self.pool - self.dealt, 0.0)

    def slow(self, now, pct, dur):
        self.slows.append((now, now + dur, pct))

    def _burn(self, key, now, dur, tick):
        b = self.burns.get(key)
        if b is None:
            self.burns[key] = {"end": now + dur, "next": now + tick, "start": now}
        else:
            b["end"] = now + dur

    def on_spell(self, now, from_item_dot=False, aoe=False):
        if "rylai" in self.ak and (not from_item_dot or self.opt.rylai_from_item_dot):
            s = self.eff["rylai"]["slow_on_ability"]
            self.slow(now, s["pct"], s["dur"])
        if from_item_dot:
            return
        if self.keystone == "deathfire":
            self._burn("deathfire", now, self.rune.get("dur_aoe", 2.0) if aoe else self.rune["dur_spell"], self.rune["tick"])
        if self.keystone == "arcane_comet" and now + 1e-9 >= self.ks_ready:
            r = self.rune
            d = (_lerp(*r["dmg"], self.level) + r["bonus_ad"] * self.bonus_ad(now) + r["ap"] * self.ap()) * (1 + (0.0 if self.a["melee"] else r["dist_amp"]))
            self.deal(now, d, self.adaptive_type(), "신비로운 유성")
            self.ks_ready = now + _lerp(*r["cd"], self.level) * 100 / (100 + self.a["haste"])
        for key in ("liandry", "blackfire"):
            if key in self.ak:
                self._burn(key, now, self.eff[key]["dur"], self.eff[key]["tick"])

    def tick(self, now):
        for key in list(self.burns):
            b = self.burns[key]
            while b["next"] <= now + 1e-9 and b["next"] <= b["end"] + 1e-9:
                tt = b["next"]
                if key == "deathfire":
                    r = self.rune
                    d = _lerp(*r["base_per_tick"], self.level) + r["bonus_ad_per_tick"] * self.bonus_ad(tt) + r["ap_per_tick"] * self.ap()
                    if tt - b["start"] >= r["linger_after"] - 1e-9:
                        d *= 1 + r["linger_amp"]
                    self.deal(tt, d, "magic", "죽음불꽃 손길")
                    b["next"] += r["tick"]
                    continue
                e = self.eff[key]
                if key == "liandry":
                    self.deal(tt, e["burn_pct_maxhp_per_tick"] * self.t["max_hp"], "magic", "리안드리 화상")
                else:
                    self.deal(tt, e["burn_flat_per_tick"] + e["burn_ap_per_tick"] * self.ap(), "magic", "어둠불꽃 화상")
                self.on_spell(tt, from_item_dot=True)
                b["next"] += e["tick"]
            if b["next"] > b["end"] + 1e-9:
                del self.burns[key]

    def adaptive_type(self):
        return "magic" if self.adaptive_magic else "physical"

    def hit(self, now, kind):
        """챔피언 적중 1회 (kind: attack / spell). 룬 핵심 발동 처리."""
        ks, r = self.keystone, self.rune
        if self.first_hit is None:
            self.first_hit = now
        if not ks:
            return
        if ks == "electrocute":
            self.ks_hits = [t for t in self.ks_hits if now - t <= r["window"]] + [now]
            if len(self.ks_hits) >= r["hits"] and now + 1e-9 >= self.ks_ready:
                self.deal(now, _lerp(*r["dmg"], self.level) + r["bonus_ad"] * self.bonus_ad(now) + r["ap"] * self.ap(), self.adaptive_type(), "감전")
                self.ks_ready = now + r["cd"]
                self.ks_hits = []
        elif ks == "conqueror":
            add = r["ranged_attack_stacks"] if (kind == "attack" and self.ranged) else r["stacks_per_hit"]
            self.conq = min(r["max"], (self.conq if now <= self.conq_until else 0) + add)
            self.conq_until = now + r["dur"]
        elif ks == "aery" and now + 1e-9 >= self.ks_ready:
            self.deal(now, _lerp(*r["dmg"], self.level) + r["bonus_ad"] * self.bonus_ad(now) + r["ap"] * self.ap(), self.adaptive_type(), "콩콩이")
            self.ks_ready = now + r["return"]
        elif ks == "dark_harvest" and now + 1e-9 >= self.ks_ready and self.hp_now() < r["threshold"] * self.pool:
            souls = max(0, (self.level - 6) // 2)
            self.deal(now, r["base"] + r["per_soul"] * souls + r["bonus_ad"] * self.bonus_ad(now) + r["ap"] * self.ap(), self.adaptive_type(), "어둠의 수확")
            self.ks_ready = now + r["cd"]
        if ks == "phase_rush" and self.phase_at is None:
            recent = sum(a for t, a in self.dmg_log if now - t <= r["window"])
            if recent >= r["threshold"] * self.t["max_hp"]:
                self.phase_at = now

    def label(self, key):
        return f"{key} {self.kit.ab[key].get('name', '')}".strip()

    def stack_hit(self, now, source):
        for key in self.stacks:
            a = self.kit.ab[key]
            if source in a.get("stack_from", ["attack"]):
                self.stacks[key] += 1
                if self.stacks[key] >= a["every"]:
                    self.stacks[key] = 0
                    self.deal(now, self.kit.stack_damage(key, self.t["max_hp"]), a["dtype"], self.label(key))
                    if a.get("spell"):
                        self.on_spell(now)

    def ctx(self, now):
        return {"total_ad": self.total_ad(now), "bonus_ad": self.bonus_ad(now), "ap": self.ap(), "target_max_hp": self.t["max_hp"]}

    def onhit(self, now, hp):
        eff, ak = self.eff, self.ak
        if "botrk" in ak:
            self.deal(now, eff["botrk"]["onhit_phys_current_hp"]["ranged" if self.ranged else "melee"] * hp, "physical", "몰락한 왕의 검")
            if now >= self.botrk_ready:
                self.botrk_stacks += 1
                if self.botrk_stacks >= 3:
                    s = eff["botrk"]["slow_every_3_onhit"]
                    self.slow(now, s["pct"], s["dur"])
                    self.botrk_stacks = 0
                    self.botrk_ready = now + s["cd"]
        if "guinsoo" in ak:
            self.deal(now, eff["guinsoo"]["onhit_magic"], "magic", "구인수의 격노검")
        if "witsend" in ak:
            self.deal(now, eff["witsend"]["onhit_magic"], "magic", "마법사의 최후")
        if "nashor" in ak:
            e = eff["nashor"]
            self.deal(now, e["onhit_magic"] + e["onhit_magic_ap"] * self.ap(), "magic", "내셔의 이빨")
        for key in self.kit.keys_of("onhit"):
            self.deal(now, self.kit.damage(key, self.ctx(now)), self.kit.ab[key]["dtype"], self.label(key))
        self.stack_hit(now, "attack")

    def attack_interval(self):
        extra = (self.eff["guinsoo"]["as_stack"] * self.guinsoo) if "guinsoo" in self.ak else 0.0
        if self.keystone == "lethal_tempo":
            extra += self.lt * self.rune["as_per_stack"]["melee" if self.a["melee"] else "ranged"]
        extra += self.kit.bonus_stat("as", self.now)
        if self.keystone == "hail_of_blades" and self.hob_left > 0:
            extra += self.rune["as"]["melee" if self.a["melee"] else "ranged"]
            return 1.0 / attack_speed(self.a, extra, self.as_mult, cap=5.0)
        return 1.0 / attack_speed(self.a, extra, self.as_mult)

    def attack(self, now, use_empower: bool):
        self.now = now
        self.attacks += 1
        ks, r = self.keystone, self.rune
        if ks == "hail_of_blades" and self.hob_left == 0 and now + 1e-9 >= self.ks_ready:
            self.hob_left = r["attacks"]
            self.ks_ready = now + r["cd"]
        ad = self.total_ad(now)
        crit = (1 - self.a["crit"]) + self.a["crit"] * self.a["crit_mult"] * (1 - self.crit_red)
        self.deal(now, ad * crit * (1 - self.aa_red), "physical", "기본 공격")
        for key in self.kit.keys_of("empower"):
            if use_empower and now + 1e-9 >= self.ready.get(key, 0.0):
                a = self.kit.ab[key]
                self.deal(now, self.kit.damage(key, self.ctx(now)), a["dtype"], self.label(key))
                self.ready[key] = now + self.kit.cooldown(key, self.a["haste"], now)
                if a.get("spell"):
                    self.on_spell(now, aoe=a.get("aoe", False))
                sl = self.kit.slow_of(key)
                if sl:
                    self.slow(now, *sl)
        self.onhit(now, self.hp_now())
        if ks == "press_the_attack":
            self.pta_count = self.pta_count + 1 if now - self.last_attack <= 4 else 1
            if self.pta_count == r["hits"] and not self.pta_on:
                self.deal(now, _lerp(*r["dmg"], self.level), self.adaptive_type(), "집중 공격")
                self.pta_on = True
        if ks == "grasp" and now + 1e-9 >= self.ks_ready:
            self.deal(now, r["pct_max_hp"] * self.a["max_hp"] * (r["ranged_mult"] if self.ranged else 1.0), "magic", "착취의 손아귀")
            self.ks_ready = now + r["every"]
        if ks == "hail_of_blades" and self.hob_left > 0:
            self.deal(now, _lerp(*r["onhit"], self.level) + r["bonus_ad"] * self.bonus_ad(now) + r["ap"] * self.ap(), "true", "칼날비")
            self.hob_left -= 1
        self.last_attack = now
        self.hit(now, "attack")
        if "guinsoo" in self.ak:
            g = self.eff["guinsoo"]
            self.guinsoo = min(self.guinsoo + 1, g["max_stacks"])
            if self.attacks >= 7 and (self.attacks - 7) % g["phantom_every"] == 0:
                self.onhit(now + 0.15, self.hp_now())
        if "kraken" in self.ak and self.attacks % self.eff["kraken"]["every_n_attacks"] == 0:
            lo, hi = self.eff["kraken"]["bonus_phys"]["ranged" if self.ranged else "melee"]
            missing = 1 - self.hp_now() / self.pool
            self.deal(now, _lerp(lo, hi, self.level) * (1 + self.eff["kraken"]["missing_hp_amp_max"] * missing), "physical", "크라켄 학살자")
        if self.keystone == "lethal_tempo":
            r = self.rune
            mr = "melee" if self.a["melee"] else "ranged"
            if self.lt >= r["max_stacks"]:
                g = (self.eff["guinsoo"]["as_stack"] * self.guinsoo) if "guinsoo" in self.ak else 0.0
                bonus_as = self.a["bonus_as"] + self.lt * r["as_per_stack"][mr] + g
                dtype = "magic" if self.a["ap"] > self.a["bonus_ad"] else "physical"
                self.deal(now, _lerp(*r["bolt"][mr], self.level) * (1 + r["bolt_bonus_as_scaling"] * bonus_as), dtype, "치명적 속도")
            self.lt = min(self.lt + 1, r["max_stacks"])

    def cast_nuke(self, key, now):
        self.now = now
        a = self.kit.ab[key]
        hit = now + a.get("cast_time", 0.0)
        dmg = self.kit.damage(key, self.ctx(hit))
        self.deal(hit, dmg, a["dtype"], self.label(key))
        self.ready[key] = now + (self.kit.cooldown(key, self.a["haste"], now) if "cd" in a else 1e9)
        sl = self.kit.slow_of(key)
        if sl:
            self.slow(hit, *sl)
        if dmg > 0:
            if a.get("spell"):
                self.on_spell(hit, aoe=a.get("aoe", False))
            self.hit(hit, "spell")
        self.stack_hit(hit, key)
        return hit

    def slow_stats(self, window):
        n = int(round(window / DT))
        slowed = integral = 0.0
        for i in range(n):
            now = i * DT
            act = [p for (s, e, p) in self.slows if s <= now < e]
            if act:
                slowed += DT
                integral += max(act) * DT
        return slowed / window, integral / window

    # ---------- 상황 1: 올인
    def allin(self) -> Result:
        o = self.opt
        if o.use_r:
            self.kit.start_steroids(0.0)
        next_attack = 0.0
        nukes = self.kit.keys_of("nuke") if o.use_nukes else []
        for step in range(int(o.duration / DT) + 1):
            now = step * DT
            self.now = now
            self.tick(now)
            if now + 1e-9 >= next_attack:
                self.attack(now, use_empower=True)
                next_attack = now + self.attack_interval()
            else:
                for key in nukes:
                    if now + 1e-9 >= self.ready.get(key, 0.0):
                        next_attack = max(next_attack, self.cast_nuke(key, now))
            if self.ttk is not None and now > o.window:
                break
        up, avg = self.slow_stats(o.window)
        a, t = self.a, self.t
        pr = 0.0
        if self.keystone == "phase_rush" and self.phase_at is not None and self.phase_at < o.window:
            r = self.rune
            pr = r["ms"] * (r["ranged_mult"] if self.ranged else 1.0) * min(r["dur"], o.window - self.phase_at) / o.window
        a_ms = (a["ms_base"] + a["ms_flat"] + self.kit.passive_ms(0.0)) * (1 + a["ms_pct"] + pr)
        t_ms = (t["ms_base"] + t["ms_flat"]) * (1 + t["ms_pct"]) * (1 - avg)
        return Result(attacker=a, target=t, kit=self.kit.describe(), ttk=self.ttk, window_damage=self.window_damage,
                      total_hp=self.pool, by_source=self.by_source, by_type=self.by_type, attacks=self.attacks,
                      slow_uptime=up, avg_slow=avg, kite_margin=a_ms * (1 - a["windup"]) - t_ms,
                      ehp_phys=a["max_hp"] * (1 + a["armor"] / 100), ehp_magic=a["max_hp"] * (1 + a["mr"] / 100))

    # ---------- 상황 2: 짧은 딜교
    def trade(self, combo: list[str], tail: float = 6.0, gap: float = 5.0) -> TradeResult:
        """combo: 'A'(기본 공격)와 스킬 키. empower 스킬은 다음 공격을 강화하고 공격 타이머를 초기화."""
        t = 0.0
        next_attack = 0.0
        pending = False
        used = []
        for tok in combo:
            self.tick(t)
            if tok == "A":
                t = max(t, next_attack)
                self.attack(t, use_empower=pending)
                pending = False
                interval = self.attack_interval()
                next_attack = t + interval
                t += self.a["windup"] * interval
            elif tok in self.kit.ab and self.kit.rank(tok) > 0:
                kind = self.kit.ab[tok]["kind"]
                used.append(tok)
                if kind == "empower":
                    pending = True
                    next_attack = t
                elif kind == "nuke":
                    t = self.cast_nuke(tok, t)
        burst = self.dealt
        end = t
        steps = int(tail / DT) + 1
        for i in range(steps):
            self.tick(end + i * DT)
        cycle = max([self.kit.cooldown(k, self.a["haste"], 1e9) for k in used] + [end, 1.0])
        up, _ = self.slow_stats(cycle)
        n20 = 1 + int(19.999 // max(cycle, gap))   # 20초 라인전에서 이 딜교를 몇 번 걸 수 있나 (간격 최소 gap초)
        return TradeResult(combo=list(combo), damage=self.dealt, burst=burst, after=self.dealt - burst, duration=end, cycle=cycle,
                           pct_hp=self.dealt / self.t["max_hp"], lane20=self.dealt * n20, trades20=n20, slow_time=up * cycle,
                           by_source=dict(self.by_source))


def simulate(gd, champ, level, items, target_def, target_items, extra=None, opt=None, keystone=None, order=None) -> Result:
    return Combat(gd, champ, level, items, target_def, target_items, extra, opt, keystone, order).allin()


def trade(gd, champ, level, items, target_def, target_items, combo, extra=None, opt=None, keystone=None, order=None) -> TradeResult:
    return Combat(gd, champ, level, items, target_def, target_items, extra, opt, keystone, order).trade(combo)
