"""1:1 교전 시뮬레이터.

시간 단위 0.01초로 기본 공격, Q 강화 공격, 적중 시 효과, 화상(리안드리/어둠불꽃), 둔화를 계산합니다.
모델 가정과 한계는 docs/MODEL.md 에 정리되어 있습니다.
"""
from __future__ import annotations

from dataclasses import dataclass, field

from .data import GameData
from .kits.vayne import kit_for
from .stats import attack_speed, champion_stats, magic_multiplier, phys_multiplier

DT = 0.01


@dataclass
class Options:
    duration: float = 20.0       # TTK 계산용 최대 시간
    window: float = 5.0          # '5초 피해량' 기준
    use_r: bool = True           # 교전 시작과 동시에 R 사용
    rylai_from_item_dot: bool = False  # 라일라이가 리안드리/어둠불꽃 화상 틱으로도 재적용되는지 (미확인 → 기본 False)


@dataclass
class Burn:
    end: float
    next_tick: float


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
    q_casts: int = 0
    slow_uptime: float = 0.0
    avg_slow: float = 0.0
    kite_margin: float = 0.0
    attacker_ms: float = 0.0
    target_eff_ms: float = 0.0
    ehp_phys: float = 0.0
    ehp_magic: float = 0.0

    @property
    def dps(self) -> float:
        return self.window_damage / max(1e-9, self._window)

    _window: float = 5.0


def _lerp_level(lo: float, hi: float, level: int) -> float:
    return lo + (hi - lo) * (level - 1) / 17.0


def simulate(gd: GameData, champ: str, level: int, items: list[str], target_def: dict,
             target_items: list[str], extra: dict | None = None, opt: Options | None = None,
             keystone: str | None = None) -> Result:
    opt = opt or Options()
    a = champion_stats(gd, champ, level, items, extra)
    tgt_champ = gd.champion_key(target_def["champion"])
    t = champion_stats(gd, tgt_champ, level, target_items, target_def.get("extra_stats"))
    kit = kit_for(champ, level, opt.use_r)

    ak, tk = a["item_keys"], t["item_keys"]
    eff = {gd.effects[i]["key"]: gd.effects[i] for i in items if i in gd.effects}
    ranged = not a["melee"]
    rune = gd.runes.get(keystone) if keystone else None
    lt_stacks = 0
    df = {"end": -1.0, "next": 0.0, "start": 0.0}  # 죽음불꽃 손길 화상 상태

    shield = t["max_hp"] * target_def.get("shield_pct_max_hp", 0.0)
    pool = t["max_hp"] + shield
    dealt = 0.0
    window_damage = 0.0
    ttk = None
    by_source: dict[str, float] = {}
    by_type = {"physical": 0.0, "magic": 0.0, "true": 0.0}

    pm = phys_multiplier(a, t)
    mm_base = magic_multiplier(a, t)

    # 상태
    attacks = 0
    onhit_apps = 0
    w_stacks = 0
    botrk_stacks = 0
    botrk_ready_at = 0.0
    guinsoo_stacks = 0
    q_ready_at = 0.0
    q_casts = 0
    next_attack = 0.0
    burns: dict[str, Burn] = {}
    slows: list[tuple[float, float]] = []   # (until, pct)
    slowed_time = 0.0
    slow_integral = 0.0
    giant = 0.0
    if "dominik" in ak:
        e = eff["dominik"]
        giant = e["giant_slayer_max"] * min(1.0, max(0.0, t["bonus_hp"]) / e["giant_slayer_full_at_bonus_hp"])

    def amp(now: float) -> float:
        m = 1.0 + giant
        if "liandry" in ak:
            e = eff["liandry"]
            m *= 1.0 + min(e["suffering_max"], e["suffering_per_sec"] * int(now))
        return m

    def current_ap() -> float:
        ap = a["ap"]
        if "blackfire" in ak and "blackfire" in burns:
            ap *= 1 + eff["blackfire"]["ap_amp_while_burning"]
        return ap

    def deal(now: float, amount: float, dtype: str, source: str):
        nonlocal dealt, window_damage, ttk
        if amount <= 0:
            return
        if dtype == "physical":
            amount *= pm
        elif dtype == "magic":
            amount *= mm_base * (1 + (eff["abyssal"]["magic_taken_amp"] if "abyssal" in ak else 0.0))
        amount *= amp(now)
        dealt += amount
        if now <= opt.window + 1e-9:
            window_damage += amount
        by_source[source] = by_source.get(source, 0.0) + amount
        by_type[dtype] += amount
        if ttk is None and dealt >= pool:
            ttk = now

    def add_slow(now: float, pct: float, dur: float):
        slows.append((now + dur, pct))

    def on_ability_damage(now: float, from_item_dot: bool = False):
        if "rylai" in ak and (not from_item_dot or opt.rylai_from_item_dot):
            e = eff["rylai"]["slow_on_ability"]
            add_slow(now, e["pct"], e["dur"])
        if from_item_dot:
            return
        if keystone == "deathfire":
            if now > df["end"]:
                df["start"] = now
                df["next"] = now + rune["tick"]
            df["end"] = now + rune["dur_spell"]
        for key in ("liandry", "blackfire"):
            if key in ak:
                e = eff[key]
                b = burns.get(key)
                if b is None:
                    burns[key] = Burn(end=now + e["dur"], next_tick=now + e["tick"])
                else:
                    b.end = now + e["dur"]

    def apply_onhit(now: float, hp_now: float):
        nonlocal onhit_apps, w_stacks, botrk_stacks, botrk_ready_at
        onhit_apps += 1
        if "botrk" in ak:
            pct = eff["botrk"]["onhit_phys_current_hp"]["ranged" if ranged else "melee"]
            deal(now, pct * hp_now, "physical", "몰락한 왕의 검")
            if now >= botrk_ready_at:
                botrk_stacks += 1
                if botrk_stacks >= 3:
                    s = eff["botrk"]["slow_every_3_onhit"]
                    add_slow(now, s["pct"], s["dur"])
                    botrk_stacks = 0
                    botrk_ready_at = now + s["cd"]
        if "guinsoo" in ak:
            deal(now, eff["guinsoo"]["onhit_magic"], "magic", "구인수의 격노검")
        if "witsend" in ak:
            deal(now, eff["witsend"]["onhit_magic"], "magic", "마법사의 최후")
        if "nashor" in ak:
            e = eff["nashor"]
            deal(now, e["onhit_magic"] + e["onhit_magic_ap"] * current_ap(), "magic", "내셔의 이빨")
        w_stacks += 1
        if w_stacks >= 3:
            w_stacks = 0
            deal(now, kit.w_true(t["max_hp"]), "true", "W 은화살")

    steps = int(opt.duration / DT) + 1
    as_mult = 1 - (0.20 if "frozen_heart" in tk else 0.0)
    crit_red = 0.30 if "randuin" in tk else 0.0
    aa_red = 0.10 if "steelcaps" in tk else 0.0

    for step in range(steps):
        now = step * DT
        hp_now = max(pool - dealt, 0.0)

        # 화상 틱
        for key in list(burns):
            b = burns[key]
            while b.next_tick <= now + 1e-9 and b.next_tick <= b.end + 1e-9:
                e = eff[key]
                if key == "liandry":
                    deal(b.next_tick, e["burn_pct_maxhp_per_tick"] * t["max_hp"], "magic", "리안드리 화상")
                else:
                    deal(b.next_tick, e["burn_flat_per_tick"] + e["burn_ap_per_tick"] * current_ap(), "magic", "어둠불꽃 화상")
                on_ability_damage(b.next_tick, from_item_dot=True)
                b.next_tick += e["tick"]
            if b.next_tick > b.end + 1e-9:
                del burns[key]

        # 죽음불꽃 손길 틱
        if keystone == "deathfire":
            while df["next"] <= now + 1e-9 and df["next"] <= df["end"] + 1e-9:
                tick_t = df["next"]
                lo, hi = rune["base_per_tick"]
                bonus_ad = a["bonus_ad"] + kit.bonus_ad(tick_t)
                dmg = _lerp_level(lo, hi, level) + rune["bonus_ad_per_tick"] * bonus_ad + rune["ap_per_tick"] * current_ap()
                if tick_t - df["start"] >= rune["linger_after"] - 1e-9:
                    dmg *= 1 + rune["linger_amp"]
                deal(tick_t, dmg, "magic", "죽음불꽃 손길")
                df["next"] += rune["tick"]

        # 기본 공격
        if now + 1e-9 >= next_attack:
            attacks += 1
            total_ad = a["ad"] + kit.bonus_ad(now)
            crit_factor = (1 - a["crit"]) + a["crit"] * a["crit_mult"] * (1 - crit_red)
            base = total_ad * crit_factor * (1 - aa_red)
            deal(now, base, "physical", "기본 공격")

            if now + 1e-9 >= q_ready_at:
                q_casts += 1
                deal(now, kit.q_bonus_phys(total_ad, current_ap()), "physical", "Q 구르기")
                q_ready_at = now + kit.q_cooldown(a["haste"], now)
                if kit.q_bonus_phys(total_ad, 0) > 0:
                    on_ability_damage(now)

            apply_onhit(now, hp_now)
            if "guinsoo" in ak:
                guinsoo_stacks = min(guinsoo_stacks + 1, eff["guinsoo"]["max_stacks"])
                if attacks >= 7 and (attacks - 7) % eff["guinsoo"]["phantom_every"] == 0:
                    apply_onhit(now + 0.15, max(pool - dealt, 0.0))
            if "kraken" in ak and attacks % eff["kraken"]["every_n_attacks"] == 0:
                lo, hi = eff["kraken"]["bonus_phys"]["ranged" if ranged else "melee"]
                missing = 1 - max(pool - dealt, 0.0) / pool
                dmg = _lerp_level(lo, hi, level) * (1 + eff["kraken"]["missing_hp_amp_max"] * missing)
                deal(now, dmg, "physical", "크라켄 학살자")

            if keystone == "lethal_tempo":
                if lt_stacks >= rune["max_stacks"]:
                    lo, hi = rune["bolt"]["melee" if a["melee"] else "ranged"]
                    bonus_as_now = a["bonus_as"] + lt_stacks * rune["as_per_stack"]["melee" if a["melee"] else "ranged"] \
                        + ((eff["guinsoo"]["as_stack"] * guinsoo_stacks) if "guinsoo" in ak else 0.0)
                    dmg = _lerp_level(lo, hi, level) * (1 + rune["bolt_bonus_as_scaling"] * bonus_as_now)
                    dtype = "magic" if a["ap"] > a["bonus_ad"] else "physical"
                    deal(now, dmg, dtype, "치명적 속도")
                lt_stacks = min(lt_stacks + 1, rune["max_stacks"])
            extra_as = (eff["guinsoo"]["as_stack"] * guinsoo_stacks) if "guinsoo" in ak else 0.0
            if keystone == "lethal_tempo":
                extra_as += lt_stacks * rune["as_per_stack"]["melee" if a["melee"] else "ranged"]
            next_attack = now + 1.0 / attack_speed(a, extra_as, as_mult)

        # 둔화 적분
        slows = [(u, p) for (u, p) in slows if u > now]
        if slows and now < opt.window:
            pct = max(p for _, p in slows)
            slowed_time += DT
            slow_integral += pct * DT

        if ttk is not None and now > opt.window:
            break

    window = opt.window
    avg_slow = slow_integral / window
    a_ms = (a["ms_base"] + a["ms_flat"] + kit.passive_ms(0)) * (1 + a["ms_pct"])
    t_ms = (t["ms_base"] + t["ms_flat"]) * (1 + t["ms_pct"])
    t_eff = t_ms * (1 - avg_slow)
    kite = a_ms * (1 - a["windup"]) - t_eff

    r = Result(
        attacker=a, target=t, kit=kit.describe(), ttk=ttk, window_damage=window_damage, total_hp=pool,
        by_source=by_source, by_type=by_type, attacks=attacks, q_casts=q_casts,
        slow_uptime=slowed_time / window, avg_slow=avg_slow, kite_margin=kite,
        attacker_ms=a_ms, target_eff_ms=t_eff,
        ehp_phys=a["max_hp"] * (1 + a["armor"] / 100), ehp_magic=a["max_hp"] * (1 + a["mr"] / 100),
    )
    r._window = window
    return r
