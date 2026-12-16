#!/usr/bin/env python3
"""u.gg 전 챔피언 overview 통계를 받아 data/ugg/<패치>/ 에 저장합니다 (에메랄드+ 전 지역만 잘라 냄).

클라우드 컨테이너에서는 u.gg 가 봇 확인 화면(Cloudflare)으로 막히므로, 집 PC 같은 일반 네트워크에서 돌립니다.
사용법: python3 scripts/fetch_ugg.py [u.gg패치 16_24] [ddragon버전 16.24.1]
결과: data/ugg/16_24/<ChampionId>.json  = {"<role>": [overview 레코드], ...}
  role: 1 정글, 2 서포터, 3 원딜, 4 탑, 5 미드 (u.gg 번호)
"""
from __future__ import annotations

import json
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REGION, RANK = "12", "17"   # 12 = 전 지역, 17 = 에메랄드+


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def main() -> None:
    patch = sys.argv[1] if len(sys.argv) > 1 else "16_24"
    ver = sys.argv[2] if len(sys.argv) > 2 else "16.24.1"
    out = ROOT / "data" / "ugg" / patch
    out.mkdir(parents=True, exist_ok=True)
    champs = json.loads(get(f"https://ddragon.leagueoflegends.com/cdn/{ver}/data/en_US/champion.json"))["data"]
    ok, bad = 0, []
    for cid, c in sorted(champs.items()):
        dst = out / f"{cid}.json"
        if dst.exists():
            ok += 1
            continue
        url = f"https://stats2.u.gg/lol/1.5/overview/{patch}/ranked_solo_5x5/{c['key']}/1.5.0.json"
        try:
            d = json.loads(get(url))
        except Exception as e:   # 한 챔피언이 실패해도 계속
            bad.append(f"{cid}: {e!r}")
            continue
        sub = {role: rec for role, rec in d.get(REGION, {}).get(RANK, {}).items()}
        dst.write_text(json.dumps(sub, separators=(",", ":")), "utf-8")
        ok += 1
        time.sleep(0.3)
    print(f"{out.relative_to(ROOT)}: {ok}명 저장, 실패 {len(bad)}")
    for b in bad[:10]:
        print("  ", b)


if __name__ == "__main__":
    main()
