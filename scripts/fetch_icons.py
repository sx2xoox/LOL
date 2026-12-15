#!/usr/bin/env python3
"""Data Dragon 에서 챔피언·아이템·룬 아이콘을 받아 web/img/ 에 64px PNG 로 저장합니다.

아티팩트 페이지는 CSP 때문에 외부 이미지를 못 쓰므로, 이미지를 페이지와 함께 파일로 올립니다.
사용법: python3 scripts/fetch_icons.py [버전]   (기본 16.24.1)
결과: web/img/{champ,item,rune}/<id>.png, web/img/icons.json (종류 → id → 경로)
"""
from __future__ import annotations

import io
import json
import re
import sys
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "img"
BASE = "https://ddragon.leagueoflegends.com/cdn"
SIZE = {"champ": 64, "item": 48, "rune": 48}


def get(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=30) as r:
        return r.read()


def save(kind: str, key: str, url: str, icons: dict) -> None:
    dst = OUT / kind / f"{key}.png"
    if not dst.exists():
        im = Image.open(io.BytesIO(get(url))).convert("RGBA")
        im = im.resize((SIZE[kind], SIZE[kind]), Image.LANCZOS)
        dst.parent.mkdir(parents=True, exist_ok=True)
        im.save(dst, optimize=True)
    icons.setdefault(kind, {})[key] = f"img/{kind}/{key}.png"


def main() -> None:
    ver = sys.argv[1] if len(sys.argv) > 1 else "16.24.1"
    icons: dict = {}
    champs = json.loads(get(f"{BASE}/{ver}/data/ko_KR/champion.json"))["data"]
    for cid, c in champs.items():
        save("champ", cid, f"{BASE}/{ver}/img/champion/{c['image']['full']}", icons)
    items = json.loads((ROOT / "data" / "snapshot" / ver / "items.json").read_text("utf-8"))["items"]
    dd_items = json.loads(get(f"{BASE}/{ver}/data/ko_KR/item.json"))["data"]
    meta = ROOT / "data" / "meta_ugg_16_24.txt"
    used = set(re.findall(r"\b\d{4,6}\b", meta.read_text("utf-8"))) if meta.exists() else set()
    for iid in set(items) | used:   # 소환사의 협곡 스냅샷 아이템 + 메타 통계에 나온 아이템만
        if iid in dd_items:
            save("item", iid, f"{BASE}/{ver}/img/item/{iid}.png", icons)
    for tree in json.loads(get(f"{BASE}/{ver}/data/ko_KR/runesReforged.json")):
        save("rune", str(tree["id"]), f"{BASE}/img/{tree['icon']}", icons)
        for slot in tree["slots"]:
            for r in slot["runes"]:
                save("rune", str(r["id"]), f"{BASE}/img/{r['icon']}", icons)
    (OUT / "icons.json").write_text(json.dumps(icons, ensure_ascii=False, sort_keys=True), "utf-8")
    print({k: len(v) for k, v in icons.items()}, "→", OUT.relative_to(ROOT))


if __name__ == "__main__":
    main()
