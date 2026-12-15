"""웹 페이지용 데이터 묶음(web/data.json)을 저장소 데이터에서 만듭니다. GameData 와 같은 규칙(오버라이드 적용)."""
import json, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from engine.data import GameData

gd = GameData()
spec = json.loads((ROOT / "builds/vayne_top.json").read_text("utf-8"))
targets = {p.stem: json.loads(p.read_text("utf-8")) for p in sorted((ROOT / "targets").glob("*.json"))}
for t in targets.values():
    t["champion"] = gd.champion_key(t["champion"])
used = {k: v for k, v in gd.champions.items() if k == "Vayne" or k in {t["champion"] for t in targets.values()}}
out = {"patch": gd.patch, "items": gd.items, "effects": gd.effects, "runes": gd.runes, "champions": used, "targets": targets, "spec": spec}
(ROOT / "web/data.json").write_text(json.dumps(out, ensure_ascii=False), "utf-8")
print("web/data.json", len(json.dumps(out, ensure_ascii=False)) // 1024, "KB")
