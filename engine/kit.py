"""챔피언 스킬 정의(kits/<Champion>.json)를 해석합니다. 형식은 docs/KITS.md 참고.

지원하는 스킬 종류(kind)
- empower    : 다음 기본 공격 강화 (예: 베인 Q). 재사용 대기시간마다 사용.
- nuke       : 즉시 피해 스킬 (예: 베인 E). cast_time 만큼 다음 공격이 밀림.
- stack_proc : N번째 적중마다 추가 피해 (예: 베인 W). stack_from 에 'attack' 과 스킬 이름.
- onhit      : 기본 공격마다 추가 피해 (등급별 수치)
- steroid    : 지속시간 동안 능력치 증가 (예: 베인 R). 올인 시작에 사용.
"""
from __future__ import annotations

import math


def skill_ranks(order: str, level: int) -> dict:
    """선마 순서(예: 'QWE')로 레벨별 스킬 등급을 계산. R은 6/11/16, 기본 스킬은 레벨 2n-1부터 n등급."""
    ranks = {"Q": 0, "W": 0, "E": 0, "R": 0}
    for lv in range(1, level + 1):
        if lv in (6, 11, 16):
            ranks["R"] += 1
            continue
        if lv <= 3:
            ranks[order[lv - 1]] += 1
            continue
        cap = math.ceil(lv / 2)
        for s in order:
            if ranks[s] < 5 and ranks[s] < cap:
                ranks[s] += 1
                break
    return ranks


def _val(v, rank):
    if isinstance(v, list):
        return v[max(rank, 1) - 1] if rank > 0 else 0.0
    return v


class Kit:
    def __init__(self, spec: dict | None, level: int, order: str | None = None, use_r: bool = True):
        self.spec = spec or {"abilities": {}, "passive": {}}
        self.level = level
        self.order = order or self.spec.get("default_order", "QWE")
        self.ranks = skill_ranks(self.order, level)
        if not use_r:
            self.ranks["R"] = 0
        self.ab = self.spec.get("abilities", {})
        self.modeled = spec is not None
        self.steroid_until: dict[str, float] = {}

    def rank(self, key):
        return self.ranks.get(key, 0)

    def describe(self) -> str:
        if not self.modeled:
            return "스킬 모델 없음 (기본 공격만)"
        return f"{self.order} · " + "/".join(f"{k}{v}" for k, v in self.ranks.items())

    # ---- steroid (R 등)
    def start_steroids(self, now: float):
        for key, a in self.ab.items():
            if a["kind"] == "steroid" and self.rank(key) > 0:
                self.steroid_until[key] = now + _val(a["duration"], self.rank(key))

    def active(self, key: str, now: float) -> bool:
        return now < self.steroid_until.get(key, -1)

    def bonus_stat(self, stat: str, now: float) -> float:
        tot = 0.0
        for key, a in self.ab.items():
            if a["kind"] == "steroid" and self.active(key, now):
                tot += _val(a.get("stats", {}).get(stat, 0), self.rank(key))
        return tot

    def passive_ms(self, now: float) -> float:
        p = self.spec.get("passive", {})
        ms = p.get("ms_flat", 0)
        for key, v in p.get("ms_flat_while", {}).items():
            if self.active(key, now):
                ms = v
        return ms

    # ---- 공통
    def cooldown(self, key: str, haste: float, now: float) -> float:
        a = self.ab[key]
        cd = _val(a.get("cd", 6), self.rank(key)) * 100.0 / (100.0 + haste)
        for k, mult in a.get("cd_mult_while", {}).items():
            if self.active(k, now):
                cd *= _val(mult, self.rank(k))
        return cd

    def damage(self, key: str, ctx: dict) -> float:
        """ctx: total_ad, bonus_ad, ap, target_max_hp"""
        a, r = self.ab[key], self.rank(key)
        d = a.get("dmg", {})
        return (_val(d.get("flat", 0), r) + _val(d.get("total_ad", 0), r) * ctx["total_ad"]
                + _val(d.get("bonus_ad", 0), r) * ctx["bonus_ad"] + _val(d.get("ap", 0), r) * ctx["ap"]
                + _val(d.get("target_max_hp", 0), r) * ctx["target_max_hp"]
                + (d["flat_lv"][self.level - 1] if "flat_lv" in d and r > 0 else 0.0))

    def keys_of(self, kind: str) -> list[str]:
        return [k for k, a in self.ab.items() if a["kind"] == kind and self.rank(k) > 0]

    def slow_of(self, key: str):
        s = self.ab[key].get("slow")
        if not s:
            return None
        return _val(s["pct"], self.rank(key)), s["dur"]

    def stack_damage(self, key: str, target_max_hp: float) -> float:
        a, r = self.ab[key], self.rank(key)
        return max(_val(a.get("min", 0), r), _val(a.get("pct_max_hp", 0), r) * target_max_hp)

    def trade_combos(self) -> dict:
        return self.spec.get("trade_combos", {"평타": ["A"]}) if self.modeled else {"평타 2회": ["A", "A"]}
