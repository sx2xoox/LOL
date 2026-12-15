"""웹 페이지용 데이터 묶음(web/data.json): 전 챔피언, 아이템, 효과, 룬, 스킬 정의, 빌드 파일, 상대 유형, 역할군 풀."""
import json, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from engine.data import GameData

gd = GameData()
kits = {p.stem: json.loads(p.read_text("utf-8")) for p in sorted((ROOT / "kits").glob("*.json"))}
builds = {}
for p in sorted((ROOT / "builds").glob("*.json")):
    b = json.loads(p.read_text("utf-8"))
    builds[gd.champion_key(b["champion"])] = b
targets = {p.stem: json.loads(p.read_text("utf-8")) for p in sorted((ROOT / "targets").glob("*.json")) if p.stem != "presets"}
for t in targets.values():
    t["champion"] = gd.champion_key(t["champion"])
presets = json.loads((ROOT / "targets/presets.json").read_text("utf-8")); presets.pop("_about", None)
pools = json.loads((ROOT / "data/pools.json").read_text("utf-8")); pools.pop("_about", None)
reports = json.loads((ROOT / "reports/index.json").read_text("utf-8")) if (ROOT / "reports/index.json").exists() else []
for r in reports:
    r["md"] = (ROOT / r["file"]).read_text("utf-8")
out = {"patch": gd.patch, "items": gd.items, "effects": gd.effects, "runes": gd.runes, "champions": gd.champions,
       "kits": kits, "builds": builds, "targets": targets, "presets": presets, "pools": pools, "reports": reports}
(ROOT / "web/data.json").write_text(json.dumps(out, ensure_ascii=False), "utf-8")
print("web/data.json", len(json.dumps(out, ensure_ascii=False)) // 1024, "KB")
