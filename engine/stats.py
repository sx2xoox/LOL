"""챔피언 레벨 성장과 아이템 스탯 합산."""
from __future__ import annotations

from .data import GameData

STAT_KEYS = ["ad", "ap", "as", "hp", "armor", "mr", "crit", "crit_dmg", "ms_flat", "ms_pct",
             "lethality", "armor_pen_pct", "mpen_flat", "mpen_pct", "haste", "mana", "lifesteal"]


def growth(base: float, per_level: float, level: int) -> float:
    """라이엇 공식 성장 곡선: base + g * (L-1) * (0.7025 + 0.0175 * (L-1))."""
    n = level - 1
    return base + per_level * n * (0.7025 + 0.0175 * n)


def sum_items(gd: GameData, item_ids: list[str], extra: dict | None = None) -> dict:
    tot = {k: 0.0 for k in STAT_KEYS}
    for iid in item_ids:
        for k, v in gd.items[iid]["stats"].items():
            tot[k] = tot.get(k, 0.0) + v
    for k, v in (extra or {}).items():
        if k == "adaptive":
            continue
        tot[k] = tot.get(k, 0.0) + v
    # 적응형 능력치: 추가 AP가 추가 AD보다 많으면 AP, 아니면 AD (AP 1 = AD 0.6)
    adaptive = (extra or {}).get("adaptive", 0)
    if adaptive:
        if tot["ap"] > tot["ad"]:
            tot["ap"] += adaptive
        else:
            tot["ad"] += adaptive * 0.6
    # 다중 % 관통은 곱연산이지만 전설 아이템 중복이 거의 없어 단순 합산 후 상한
    tot["crit"] = min(tot["crit"], 1.0)
    return tot


def champion_stats(gd: GameData, champ_key: str, level: int, item_ids: list[str], extra: dict | None = None) -> dict:
    ch = gd.champion(champ_key)
    s = ch["stats"]
    items = sum_items(gd, item_ids, extra)
    keys = {gd.effects.get(i, {}).get("key") for i in item_ids}

    base_ad = growth(s.get("attackdamage", 0), s.get("attackdamageperlevel", 0), level)
    ap = items["ap"]
    if "rabadon" in keys:
        ap *= 1.30
    as_base = s["attackspeed"]
    as_ratio = ch.get("as_ratio", as_base)
    as_bonus_level = growth(0, s.get("attackspeedperlevel", 0), level) / 100.0
    out = {
        "champion": champ_key,
        "name": ch["name"],
        "level": level,
        "melee": ch.get("melee", False),
        "range": ch.get("range", 125),
        "windup": ch.get("windup", 0.2),
        "max_hp": growth(s["hp"], s["hpperlevel"], level) + items["hp"],
        "armor": growth(s["armor"], s["armorperlevel"], level) + items["armor"],
        "mr": growth(s["spellblock"], s["spellblockperlevel"], level) + items["mr"],
        "base_ad": base_ad,
        "bonus_ad": items["ad"],
        "ap": ap,
        "as_base": as_base,
        "as_ratio": as_ratio,
        "bonus_as": as_bonus_level + items["as"],
        "crit": items["crit"],
        "crit_mult": 1.75 + items["crit_dmg"],
        "lethality": items["lethality"],
        "armor_pen_pct": min(items["armor_pen_pct"], 1.0),
        "mpen_flat": items["mpen_flat"],
        "mpen_pct": min(items["mpen_pct"], 1.0),
        "haste": items["haste"],
        "lifesteal": items["lifesteal"],
        "ms_base": s["movespeed"],
        "ms_flat": items["ms_flat"],
        "ms_pct": items["ms_pct"],
        "item_keys": keys - {None},
        "items": list(item_ids),
        "gold": sum(gd.items[i]["gold"] for i in item_ids),
        "bonus_hp": items["hp"],
    }
    # 능력치로 바뀌는 아이템 고유 효과
    if "sterak" in keys:
        out["bonus_ad"] += 0.5 * base_ad
    if "overlord" in keys:
        out["bonus_ad"] += 0.025 * out["bonus_hp"]
    if "mejai" in keys:
        out["ap"] += 50 * (1.30 if "rabadon" in keys else 1.0)   # 핵심템 3개 시점 평균 10중첩 가정
    if "riftmaker" in keys:
        out["ap"] += 0.02 * out["bonus_hp"] * (1.30 if "rabadon" in keys else 1.0)
    out["base_hp"] = out["max_hp"] - items["hp"]
    out["ad"] = out["base_ad"] + out["bonus_ad"]
    return out


def attack_speed(st: dict, extra_bonus: float = 0.0, multiplier: float = 1.0, cap: float = 2.5) -> float:
    a = (st["as_base"] + st["as_ratio"] * (st["bonus_as"] + extra_bonus)) * multiplier
    return max(0.2, min(a, cap))


def phys_multiplier(attacker: dict, target: dict) -> float:
    armor = target["armor"] * (1 - attacker["armor_pen_pct"]) - attacker["lethality"]
    armor = max(armor, 0.0)
    return 100.0 / (100.0 + armor)


def magic_multiplier(attacker: dict, target: dict) -> float:
    mr = target["mr"] * (1 - attacker["mpen_pct"]) - attacker["mpen_flat"]
    mr = max(mr, 0.0)
    return 100.0 / (100.0 + mr)
