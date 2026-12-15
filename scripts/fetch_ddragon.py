#!/usr/bin/env python3
"""Riot Data Dragon 에서 최신(또는 지정) 패치 데이터를 받아 엔진용 스냅샷으로 변환합니다.

사용법:
  python3 scripts/fetch_ddragon.py            # 최신 패치
  python3 scripts/fetch_ddragon.py 16.24.1    # 특정 패치

결과:
  data/ddragon/<ver>/        원본 JSON (git에 올리지 않음)
  data/snapshot/<ver>/items.json, champions.json   엔진이 읽는 정규화 파일

참고: Data Dragon 설명문에는 아이템 고유 효과 수치가 0으로 비어 있는 경우가 많습니다.
효과 수치는 data/item_effects.json 에 위키 출처와 함께 따로 관리합니다.
"""
from __future__ import annotations

import json
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = "https://ddragon.leagueoflegends.com"
LANG = "ko_KR"

STAT_MAP = {
    "FlatPhysicalDamageMod": "ad",
    "FlatMagicDamageMod": "ap",
    "PercentAttackSpeedMod": "as",
    "FlatHPPoolMod": "hp",
    "FlatArmorMod": "armor",
    "FlatSpellBlockMod": "mr",
    "FlatCritChanceMod": "crit",
    "FlatMovementSpeedMod": "ms_flat",
    "PercentMovementSpeedMod": "ms_pct",
    "FlatMPPoolMod": "mana",
    "PercentLifeStealMod": "lifesteal",
}

# 설명문 <stats> 블록에서만 읽는 스탯 (Data Dragon stats 필드에 없는 것들)
DESC_PATTERNS = [
    (re.compile(r"스킬 가속\s*(\d+(?:\.\d+)?)"), "haste", 1),
    (re.compile(r"물리 관통력\s*(\d+(?:\.\d+)?)(?!\s*%)"), "lethality", 1),
    (re.compile(r"방어구 관통력\s*(\d+(?:\.\d+)?)\s*%"), "armor_pen_pct", 0.01),
    (re.compile(r"마법 관통력\s*(\d+(?:\.\d+)?)\s*%"), "mpen_pct", 0.01),
    (re.compile(r"마법 관통력\s*(\d+(?:\.\d+)?)(?!\s*%)(?!\d)"), "mpen_flat", 1),
    (re.compile(r"치명타 피해량\s*(\d+(?:\.\d+)?)\s*%"), "crit_dmg", 0.01),
]


def get_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": "lol-newmeta-lab/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def parse_desc_stats(description: str) -> dict:
    m = re.search(r"<stats>(.*?)</stats>", description or "", re.S)
    if not m:
        return {}
    text = re.sub(r"<[^>]+>", " ", m.group(1))
    text = re.sub(r"\s+", " ", text)
    out = {}
    for pat, key, scale in DESC_PATTERNS:
        for val in pat.findall(text):
            out[key] = out.get(key, 0) + float(val) * scale
    return out


def normalize_items(raw: dict) -> dict:
    items = {}
    for iid, it in raw["data"].items():
        if not it.get("maps", {}).get("11"):
            continue
        if not it.get("gold", {}).get("purchasable"):
            continue
        if it.get("requiredChampion") or it.get("requiredAlly"):
            continue
        stats = {STAT_MAP[k]: v for k, v in it.get("stats", {}).items() if k in STAT_MAP and v}
        stats.update(parse_desc_stats(it.get("description", "")))
        items[iid] = {
            "name": it["name"],
            "gold": it["gold"]["total"],
            "tags": it.get("tags", []),
            "completed": not it.get("into"),
            "stats": stats,
        }
    return items


def normalize_champions(raw: dict) -> dict:
    out = {}
    for key, ch in raw["data"].items():
        s = ch["stats"]
        out[key] = {
            "name": ch["name"],
            "range": s["attackrange"],
            "melee": s["attackrange"] <= 250,
            "stats": {k: s[k] for k in ("hp", "hpperlevel", "armor", "armorperlevel", "spellblock",
                                        "spellblockperlevel", "attackdamage", "attackdamageperlevel",
                                        "attackspeed", "attackspeedperlevel", "movespeed")},
        }
    return out


def main():
    ver = sys.argv[1] if len(sys.argv) > 1 else get_json(f"{BASE}/api/versions.json")[0]
    print(f"패치 {ver} 데이터를 받습니다…")
    raw_dir = ROOT / "data" / "ddragon" / ver
    raw_dir.mkdir(parents=True, exist_ok=True)
    item = get_json(f"{BASE}/cdn/{ver}/data/{LANG}/item.json")
    champ = get_json(f"{BASE}/cdn/{ver}/data/{LANG}/champion.json")
    runes = get_json(f"{BASE}/cdn/{ver}/data/{LANG}/runesReforged.json")
    for name, obj in (("item", item), ("champion", champ), ("runesReforged", runes)):
        (raw_dir / f"{name}.json").write_text(json.dumps(obj, ensure_ascii=False), "utf-8")

    snap = ROOT / "data" / "snapshot" / ver
    snap.mkdir(parents=True, exist_ok=True)
    meta = {"patch": ver, "source": f"Riot Data Dragon {LANG} (scripts/fetch_ddragon.py)"}
    (snap / "items.json").write_text(json.dumps({"_meta": meta, "items": normalize_items(item)}, ensure_ascii=False, indent=1), "utf-8")
    (snap / "champions.json").write_text(json.dumps({"_meta": meta, "champions": normalize_champions(champ)}, ensure_ascii=False, indent=1), "utf-8")
    print(f"완료: {snap.relative_to(ROOT)} (아이템/챔피언 정규화 파일)")
    print("item_effects.json 에 없는 아이템의 고유 효과는 계산되지 않습니다. 새 아이템을 분석하려면 효과표에 추가하세요.")


if __name__ == "__main__":
    main()
