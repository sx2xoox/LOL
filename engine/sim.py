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
        # 아이템 고유 효과 상태
        SB = ("essence", "trinity", "lichbane", "iceborn", "duskdawn")
        self.sb = next((k for k in SB if k in self.ak), None)
        self.sb_armed = False
        self.sb_ready = 0.0
        self.events: list[list] = []          # [시각, 피해, 종류, 출처]
        self.item_ready: dict[str, float] = {}
        self.energize = 0
        self.hits: list[float] = []
        self.shojin: list[float] = []
        self.hex_until = -1.0
        self.used_active = False
        self.bc = 0
        self.pm_bc = [self.pm]
        if "cleaver" in self.ak:
            for k in range(1, 6):
                self.pm_bc.append(phys_multiplier(self.a, dict(self.t, armor=self.t["armor"] * (1 - 0.06 * k))))
        # 상대(맞는 쪽) 방어 아이템
        teff = {gd.effects[i]["key"]: gd.effects[i] for i in target_items if i in gd.effects}
        self.teff = teff
        if "sterak" in teff:
            self.pool += teff["sterak"]["low_shield"]["bonus_hp"] * self.t["bonus_hp"] * teff["sterak"]["low_shield"]["decay"]
        if "shieldbow" in teff:
            e = teff["shieldbow"]["low_shield"]
            self.pool += _lerp(*e["lerp"], level) * (1.0 if self.t["melee"] else e["ranged_mult"])
        if "maw" in teff and self.adaptive_magic:
            e = teff["maw"]["low_shield"]
            self.pool += e["flat"] + e["bonus_ad"] * self.t["bonus_ad"]
        self.ga = 0.0
        if "ga" in teff:
            self.ga = teff["ga"]["revive"]["base_hp"] * self.t["base_hp"]
            self.pool += self.ga
        self.dd = teff["deathsdance"]["delay"]["melee" if self.t["melee"] else "ranged"] if "deathsdance" in teff else 0.0
        self.jak = None
        if "jaksho" in teff:
            ba = sum(gd.items[i]["stats"].get("armor", 0) for i in target_items)
            bm = sum(gd.items[i]["stats"].get("mr", 0) for i in target_items)
            t2 = dict(self.t, armor=self.t["armor"] + 0.3 * ba, mr=self.t["mr"] + 0.3 * bm)
            self.jak = (phys_multiplier(self.a, t2), magic_multiplier(self.a, t2))
        self.dd_log: list[tuple[float, float]] = []
        # 맞는 쪽의 방어 룬 핵심
        self.tks = target_def.get("keystone")
        trune = gd.runes.get(self.tks) if self.tks else None
        self.trune = trune
        self.healed = 0.0
        self.def_window = None
        if self.tks == "guardian":
            self.pool += _lerp(*trune["shield"], level) + trune["ap"] * self.t["ap"] + trune["bonus_hp"] * self.t["bonus_hp"]
        if self.tks == "aftershock":
            ba = sum(gd.items[i]["stats"].get("armor", 0) for i in target_items)
            bm = sum(gd.items[i]["stats"].get("mr", 0) for i in target_items)
            cap = _lerp(*trune["cap"], level)
            t2 = dict(self.t, armor=self.t["armor"] + min(cap, trune["resist_flat"] + trune["resist_bonus"] * ba),
                      mr=self.t["mr"] + min(cap, trune["resist_flat"] + trune["resist_bonus"] * bm))
            self.def_window = (0.0, trune["dur"], phys_multiplier(self.a, t2), magic_multiplier(self.a, t2))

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
        if "riftmaker" in self.ak:
            m *= 1.0 + min(0.08, 0.02 * int(now))
        if self.keystone == "press_the_attack" and self.pta_on:
            m *= 1 + self.rune["amp"]
        if self.keystone == "first_strike" and self.first_hit is not None and now <= self.first_hit + self.rune["dur"] + 1e-9:
            m *= 1 + self.rune["amp"]
        return m

    def deal(self, now, amount, dtype, source):
        if amount <= 0:
            return
        late = self.jak is not None and now >= 5.0
        if self.def_window and self.def_window[0] <= now < self.def_window[1]:
            amount *= self.def_window[2] / self.pm if dtype == "physical" else (self.def_window[3] / self.mm if dtype == "magic" else 1.0)
        if dtype == "physical":
            amount *= self.pm_bc[self.bc] if not late else self.jak[0] * self.pm_bc[self.bc] / self.pm
            if "cleaver" in self.ak:
                self.bc = min(5, self.bc + 1)
        elif dtype == "magic":
            amount *= (self.jak[1] if late else self.mm) * (1 + (self.eff["abyssal"]["magic_taken_amp"] if "abyssal" in self.ak else 0.0))
        amount *= self.amp(now)
        if "shadowflame" in self.ak and dtype in ("magic", "true") and self.hp_now() < 0.40 * self.pool:
            amount *= 1.20
        if self.dd:
            self.dd_log.append((now, amount * self.dd))
        self.dealt += amount
        self.dmg_log.append((now, amount))
        if now <= self.opt.window + 1e-9:
            self.window_damage += amount
        self.by_source[source] = self.by_source.get(source, 0.0) + amount
        self.by_type[dtype] += amount
        if "stormsurge" in self.ak and now + 1e-9 >= self.item_ready.get("stormsurge", 0.0):
            e = self.eff["stormsurge"]["burst"]
            if sum(a for t, a in self.dmg_log if now - t <= e["window"]) >= e["pct"] * self.t["max_hp"]:
                self.events.append([now + e["delay"], e["flat"] + e["ap"] * self.ap(), "magic", "폭풍 쇄도"])
                self.item_ready["stormsurge"] = now + e["cd"]
        self.check(now)

    def effective(self, now):
        pend = sum(a * max(0.0, 1 - (now - t) / 3.0) for t, a in self.dd_log if now - t < 3.0) if self.dd else 0.0
        return self.dealt - pend - self.healed

    def check(self, now):
        if self.ttk is not None:
            return
        need = self.pool * (0.95 if "collector" in self.ak else 1.0)
        if self.effective(now) >= need:
            self.ttk = now

    def hp_now(self):
        return max(self.pool - self.dealt, 0.0)

    def schedule_dot(self, now, total, dur, source, ticks_per_sec=4):
        n = int(dur * ticks_per_sec)
        for i in range(1, n + 1):
            self.events.append([now + i / ticks_per_sec, total / n, "magic", source])

    def spell_effects(self, now, key, dmg):
        """스킬 피해 1회에 붙는 아이템 효과. dmg 는 스킬 원래 피해(방어 전)."""
        e = self.eff
        if "luden" in self.ak and now + 1e-9 >= self.item_ready.get("luden", 0.0):
            x = e["luden"]["first_spell"]
            self.deal(now, x["flat"] + x["ap"] * self.ap(), "magic", "루덴의 메아리")
            self.item_ready["luden"] = now + x["cd"]
        if "bastion" in self.ak and now + 1e-9 >= self.item_ready.get("bastion", 0.0):
            x = e["bastion"]["next_spell_true"]
            self.deal(now, x["flat"] + x["per_lethality"] * self.a["lethality"], "true", "요새파괴자")
            self.item_ready["bastion"] = now + x["cd"]
        if "serylda" in self.ak and self.hp_now() < 0.5 * self.pool:
            self.slow(now, 0.30, 1.0)
        if "voltaic" in self.ak and self.energize >= e["voltaic"]["energized"]["every"]:
            self.energized(now)
        if key == "R":
            if "malignance" in self.ak:
                x = e["malignance"]["on_r"]
                self.schedule_dot(now, x["total"] + x["ap"] * self.ap(), x["dur"], "악의")
            if "zeke" in self.ak:
                x = e["zeke"]["on_r_dot"]
                self.schedule_dot(now, x["total"], x["dur"], "지크의 융합")
                self.slow(now, *x["slow"])
            if "hexplate" in self.ak:
                self.hex_until = now + 8.0

    def shojin_amp(self, now):
        if "shojin" not in self.ak:
            return 1.0
        self.shojin = [t for t in self.shojin if now - t <= 6.0]
        m = 1.0 + 0.03 * len(self.shojin)
        if len(self.shojin) < 4:
            self.shojin.append(now)
        return m

    def energized(self, now):
        k = next(x for x in ("voltaic", "statikk", "rfc") if x in self.ak)
        x = self.eff[k]["energized"]
        if k == "voltaic":
            self.deal(now, x["cur_hp"]["ranged" if self.ranged else "melee"] * self.hp_now(), "physical", "벼락폭풍검")
        else:
            self.deal(now, x["flat"], "magic", "스태틱의 단검" if k == "statikk" else "고속 연사포")
        self.energize = 0

    def use_active(self, now):
        """올인·딜교 시작 시 사용 효과 아이템 1회."""
        if self.used_active:
            return
        self.used_active = True
        for k, name in (("rocketbelt", "마법공학 로켓 벨트"), ("stride", "발걸음 분쇄기"), ("profane", "불경한 히드라"), ("ravenous", "굶주린 히드라")):
            if k in self.ak:
                x = self.eff[k]["active"]
                d = x.get("flat", 0) + x.get("ap", 0) * self.ap() + x.get("total_ad", 0) * self.total_ad(now)
                self.deal(now, d, x["dtype"], name)
                if "slow" in x:
                    self.slow(now, *x["slow"])
                break
        if "hexplate" in self.ak and self.opt.use_r and "R" in self.kit.ab and self.kit.ab["R"]["kind"] == "steroid":
            self.hex_until = now + 8.0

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
        if self.events:
            due = [ev for ev in self.events if ev[0] <= now + 1e-9]
            if due:
                self.events = [ev for ev in self.events if ev[0] > now + 1e-9]
                for ev in due:
                    self.deal(ev[0], ev[1], ev[2], ev[3])
        if self.first_hit is not None:
            for k, name in (("sunfire", "태양불꽃 방패"), ("hollow", "공허한 광휘")):
                if k in self.ak and now + 1e-9 >= self.item_ready.get(k, self.first_hit):
                    x = self.eff[k]["aura"]
                    self.deal(now, x["flat"] + x["bonus_hp"] * self.a["bonus_hp"], "magic", name)
                    self.item_ready[k] = now + 1.0
            if "despair" in self.ak and now + 1e-9 >= self.item_ready.get("despair", self.first_hit + 4.0):
                self.deal(now, 0.03 * self.a["bonus_hp"], "magic", "끝없는 절망")
                self.item_ready["despair"] = now + 4.0
        if self.tks == "fleet" and now + 1e-9 >= self.item_ready.get("fleet", 3.0):
            r = self.trune
            self.healed += (_lerp(*r["heal"], self.level) + r["bonus_ad"] * self.t["bonus_ad"] + r["ap"] * self.t["ap"]) * (1.0 if self.t["melee"] else r["ranged_mult"])
            self.item_ready["fleet"] = now + r["every"]
        if self.dd:
            self.check(now)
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
        if "eclipse" in self.ak:
            self.hits = [t for t in self.hits if now - t <= 2.0] + [now]
            if len(self.hits) >= 2 and now + 1e-9 >= self.item_ready.get("eclipse", 0.0):
                x = self.eff["eclipse"]["two_hits"]
                self.deal(now, x["max_hp"]["ranged" if self.ranged else "melee"] * self.t["max_hp"], "physical", "월식")
                self.item_ready["eclipse"] = now + x["cd"]
                self.hits = []
        if not ks:
            return
        if kind == "spell" and ks in ("aftershock", "glacial") and now + 1e-9 >= self.ks_ready:
            if ks == "aftershock":
                self.events.append([now + r["dur"], _lerp(*r["dmg"], self.level) + r["bonus_hp"] * self.a["bonus_hp"], "magic", "여진"])
            else:
                self.slow(now, r["slow"] + r["per_100ap"] * self.ap() / 100 + r["per_100bad"] * self.bonus_ad(now) / 100, r["dur"])
            self.ks_ready = now + r["cd"]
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
        if "terminus" in ak:
            x = eff["terminus"]["onhit"]
            self.deal(now, x["flat"] + x["bad"] * self.bonus_ad(now) + x["ap"] * self.ap(), "magic", "경계")
        if "titanic" in ak:
            mr = "ranged" if self.ranged else "melee"
            d = eff["titanic"]["onhit_self_hp"][mr] * self.a["max_hp"]
            if now + 1e-9 >= self.item_ready.get("titanic", 0.0):
                d += eff["titanic"]["empowered_self_hp"][mr] * self.a["max_hp"]
                self.item_ready["titanic"] = now + 10.0
            self.deal(now, d, "physical", "거대한 히드라")
        for key in self.kit.keys_of("onhit"):
            self.deal(now, self.kit.damage(key, self.ctx(now)), self.kit.ab[key]["dtype"], self.label(key))
        self.stack_hit(now, "attack")

    def attack_interval(self):
        extra = (self.eff["guinsoo"]["as_stack"] * self.guinsoo) if "guinsoo" in self.ak else 0.0
        if self.keystone == "lethal_tempo":
            extra += self.lt * self.rune["as_per_stack"]["melee" if self.a["melee"] else "ranged"]
        extra += self.kit.bonus_stat("as", self.now)
        if "yuntal" in self.ak and (self.first_hit is None or self.now - self.first_hit < 6.0):
            extra += 0.30
        if "hexplate" in self.ak and self.now < self.hex_until:
            extra += 0.50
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
        if "sundered" in self.ak and now + 1e-9 >= self.item_ready.get("sundered", 0.0):
            self.deal(now, 0.75 * ad, "physical", "갈라진 하늘")
            self.item_ready["sundered"] = now + 10.0
        if "heartsteel" in self.ak and now >= 3.0 and "heartsteel" not in self.item_ready:
            self.deal(now, 70 + 0.06 * self.a["max_hp"], "physical", "강철심장")
            self.item_ready["heartsteel"] = now + 30.0
        if "hullbreaker" in self.ak and self.attacks % 5 == 0:
            self.deal(now, (1.2 * self.a["base_ad"] + 0.05 * self.a["max_hp"]) * (0.7 if self.ranged else 1.0), "physical", "선체파괴자")
        for key in self.kit.keys_of("empower"):
            if use_empower and now + 1e-9 >= self.ready.get(key, 0.0):
                a = self.kit.ab[key]
                dmg = self.kit.damage(key, self.ctx(now)) * self.shojin_amp(now)
                self.deal(now, dmg, a["dtype"], self.label(key))
                self.ready[key] = now + self.kit.cooldown(key, self.a["haste"], now)
                if self.sb:
                    self.sb_armed = True
                if a.get("spell"):
                    self.on_spell(now, aoe=a.get("aoe", False))
                    self.spell_effects(now, key, dmg)
                sl = self.kit.slow_of(key)
                if sl:
                    self.slow(now, *sl)
        if self.sb and self.sb_armed and now + 1e-9 >= self.sb_ready:
            x = self.eff[self.sb]["spellblade"]
            names = {"essence": "정수 약탈자", "trinity": "삼위일체", "lichbane": "리치베인", "iceborn": "얼어붙은 건틀릿", "duskdawn": "황혼과 새벽"}
            d = x["base_ad"] * self.a["base_ad"] + x.get("crit_bonus", 0) * self.a["crit"] * self.a["base_ad"] + x["ap"] * self.ap()
            self.deal(now, d, x["dtype"], names[self.sb])
            if "slow" in x:
                self.slow(now, *x["slow"])
            if x.get("extra_onhit"):
                self.onhit(now + 0.2, self.hp_now())
            self.sb_armed = False
            self.sb_ready = now + x["cd"]
        if any(k in self.ak for k in ("voltaic", "statikk", "rfc")):
            self.energize += 1
            k = next(x for x in ("voltaic", "statikk", "rfc") if x in self.ak)
            if self.energize >= self.eff[k]["energized"]["every"]:
                self.energized(now)
        if "navori" in self.ak:
            for k in ("Q", "W", "E"):
                r0 = self.ready.get(k, 0.0)
                if r0 > now and r0 < 1e8:
                    self.ready[k] = now + (r0 - now) * 0.85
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
        if dmg > 0:
            dmg *= self.shojin_amp(hit)
        self.deal(hit, dmg, a["dtype"], self.label(key))
        self.ready[key] = now + (self.kit.cooldown(key, self.a["haste"], now) if "cd" in a else 1e9)
        if self.sb:
            self.sb_armed = True
        if dmg > 0 and a.get("spell"):
            self.spell_effects(hit, key, dmg)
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
        self.use_active(0.0)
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
        ttk = self.ttk
        if ttk is not None:
            if "zhonya" in self.teff:
                ttk += self.teff["zhonya"]["stasis"]
            if "zhonya" in self.ak:      # 내가 존야를 쓰면 그동안 나도 공격 못 함
                ttk += self.eff["zhonya"]["stasis"]
            if self.ga:
                ttk += self.teff["ga"]["revive"]["stasis"]
            if ttk > o.duration:
                ttk = None
        return Result(attacker=a, target=t, kit=self.kit.describe(), ttk=ttk, window_damage=self.window_damage,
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
        self.use_active(0.0)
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
