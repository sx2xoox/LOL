"""Meraki 스킬 데이터(data/abilities_meraki.txt)로 스킬 정의(kit)를 자동으로 만듭니다.

손으로 만든 kits/<Champion>.json 이 있으면 그쪽이 우선입니다. 자동 kit 은 근사치입니다:
- 스킬마다 대표 피해 줄 하나만 씀 (여러 단계·충전·최대 피해는 무시)
- 지속 피해(초당)는 1초 분량으로 계산됨
- 둔화 지속시간은 1.5초로 가정
- 보호막, 회복, 돌진, 군중 제어, 변신은 없음
"""
from __future__ import annotations

from itertools import permutations
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "data" / "abilities_meraki.txt"
LETTER = {"f": ("flat", 1.0), "a": ("total_ad", 0.01), "b": ("bonus_ad", 0.01), "p": ("ap", 0.01), "h": ("target_max_hp", 0.01)}
DTYPE = {"P": "physical", "M": "magic", "T": "true", "O": "magic"}
NOT_SPELL = {"P", "b"}   # proc / basic 로 분류된 피해는 스킬 효과(라일라이, 죽음불꽃 등)를 발동하지 않음
NAMES = {"Q": "Q", "W": "W", "E": "E", "R": "R"}

# 충전형·대상별 재사용 등 Meraki 쿨다운이 실제 사용 주기와 다른 스킬 (실제 평균 주기에 가깝게 보정)
CD_OVERRIDE = {("Teemo", "R"): 30.0, ("Gangplank", "E"): 18.0, ("Yasuo", "E"): 10.0, ("Zoe", "W"): 20.0,
               ("Ivern", "W"): 20.0, ("Belveth", "R"): 100.0, ("Kassadin", "R"): 6.0}
MIN_CD = 1.0   # 이보다 짧은 쿨다운은 1초로 (카시오페아 E 처럼 실제로 짧은 스킬은 예외)
MIN_CD_EXEMPT = {("Cassiopeia", "E")}
# 쿨다운은 사용 효과의 것이고 피해는 기본 지속 효과(평타마다)인 스킬
PASSIVE_ONHIT = {("Varus", "W")}

_cache: dict | None = None


def _nums(s: str):
    v = [float(x) for x in s.split(",") if x != ""]
    return v[0] if len(v) == 1 else v


def _add(a, b):
    if a is None:
        return b
    if isinstance(a, list) or isinstance(b, list):
        n = max(len(a) if isinstance(a, list) else 1, len(b) if isinstance(b, list) else 1)
        aa = a if isinstance(a, list) else [a] * n
        bb = b if isinstance(b, list) else [b] * n
        return [x + y for x, y in zip(aa, bb)]
    return a + b


def _parse_dmg(s: str) -> dict:
    out: dict = {}
    for tok in filter(None, s.split(";")):
        key, mult = LETTER[tok[0]]
        v = _nums(tok[1:])
        if isinstance(v, list):
            v = [x * mult for x in v]
        else:
            v *= mult
        if key == "flat" and isinstance(v, list) and len(v) == 18:
            out["flat_lv"] = _add(out.get("flat_lv"), v)
            continue
        out[key] = _add(out.get(key), v)
    return out


def load_all() -> dict:
    global _cache
    if _cache is not None:
        return _cache
    _cache = {}
    if not SRC.exists():
        return _cache
    for line in SRC.read_text("utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        p = line.split("~")
        champ, positions, attack, adaptive = p[0], p[1], p[2], p[3]
        abilities, modeled = {}, 0
        for raw in p[4:8]:
            if not raw:
                continue
            key, cd, kind, dt, eff, dmg, slow = (raw.split("|") + [""] * 7)[:7]
            d = _parse_dmg(dmg) if dmg else {}
            has_dmg = any(v for v in d.values())
            slow_v = _nums(slow) if slow else None
            if not has_dmg and not slow_v:
                continue
            a = {"name": "", "dtype": DTYPE.get(dt, "magic"), "spell": eff not in NOT_SPELL, "aoe": eff in ("a", "A"), "dmg": d}
            if slow_v:
                a["slow"] = {"pct": [x / 100 for x in slow_v] if isinstance(slow_v, list) else slow_v / 100, "dur": 1.5}
            if kind == "e" and has_dmg:
                a["kind"] = "empower"
            elif not cd or (champ, key) in PASSIVE_ONHIT:
                cd = ""
                if not has_dmg:
                    continue
                a["kind"] = "onhit"
                if "target_max_hp" in d:   # 3타마다 터지는 류(베인 W, 바이 W)를 매 타로 계산하지 않도록 1/3
                    a["dmg"] = {k: ([x / 3 for x in v] if isinstance(v, list) else v / 3) for k, v in d.items()}
            else:
                a["kind"] = "nuke"
                a["cast_time"] = 0.25
            if cd:
                c = _nums(cd)
                if (champ, key) in CD_OVERRIDE:
                    c = CD_OVERRIDE[(champ, key)]
                elif (champ, key) not in MIN_CD_EXEMPT:
                    c = [max(x, MIN_CD) for x in c] if isinstance(c, list) else max(c, MIN_CD)
                a["cd"] = c
            if key == "R" and a["kind"] == "onhit":
                continue
            abilities[key] = a
            modeled += 1 if has_dmg else 0
        basics = [k for k in "QWE" if k in abilities and abilities[k]["kind"] in ("empower", "nuke") and any(abilities[k]["dmg"].values())]
        combos = {}
        for k in basics:
            combos[f"{k}+평타"] = [k, "A"] if abilities[k]["kind"] == "empower" else ["A", k]
        if len(basics) >= 2:
            emp = [k for k in basics if abilities[k]["kind"] == "empower"]
            nk = [k for k in basics if abilities[k]["kind"] == "nuke"]
            combos["풀콤(" + "·".join(basics) + ")"] = emp + ["A"] + nk
        if not combos:
            combos = {"평타 2회": ["A", "A"]}
        _cache[champ] = {
            "champion": champ, "auto": True, "modeled_damage_skills": modeled,
            "positions": positions.split(","), "attack_type": attack, "adaptive": adaptive,
            "source": "Meraki Analytics champions.json (자동 변환, 근사치)",
            "default_order": "QWE",
            "skill_orders": {"".join(o): "" for o in permutations("QWE")},
            "passive": {}, "abilities": abilities, "trade_combos": combos,
        }
    return _cache


def auto_kit(champ: str) -> dict | None:
    return load_all().get(champ)
