"""check.mjs 가 대조할 파이썬 계산 결과를 JSON으로 출력."""
import json, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from engine.data import GameData, load_json, load_target
from engine.sim import Options, simulate, trade

gd = GameData(); out = []
spec = load_json("builds/vayne.json")
tg = [load_target(x) for x in ("malphite_armor", "olaf_bruiser", "teemo_ap", "Garen:bruiser")]
for t in tg:
    t["champion"] = gd.champion_key(t["champion"])
    for st in (2, 3, 4):
        for b in spec["builds"]:
            for opt in ({"use_r": True}, {"use_r": False, "rylai_from_item_dot": True}):
                o = Options(**opt)
                r = simulate(gd, "Vayne", spec["stage_levels"][str(st)], b["items"][:st], t, t["items"][:st], spec["runes_as_stats"], o, b.get("keystone"), b.get("order"))
                out.append({"kind": "allin", "champ": "Vayne", "level": spec["stage_levels"][str(st)], "items": b["items"][:st], "target": t, "titems": t["items"][:st],
                            "extra": spec["runes_as_stats"], "opt": {"useR": o.use_r, "rylaiItemDot": o.rylai_from_item_dot}, "ks": b.get("keystone"), "order": b.get("order"),
                            "expect": [r.ttk, r.window_damage, r.kite_margin, r.slow_uptime]})
    for champ in ("Jinx", "Garen"):
        r = simulate(gd, champ, 11, ["3006", "6672", "3031"], t, t["items"][:3], {"adaptive": 9}, Options(), "lethal_tempo")
        out.append({"kind": "allin", "champ": champ, "level": 11, "items": ["3006", "6672", "3031"], "target": t, "titems": t["items"][:3], "extra": {"adaptive": 9},
                    "opt": {}, "ks": "lethal_tempo", "order": None, "expect": [r.ttk, r.window_damage, r.kite_margin, r.slow_uptime]})
    for lv in (3, 6, 9):
        for ks in ("lethal_tempo", "deathfire"):
            for od in ("QWE", "EQW"):
                for combo in (["Q", "A"], ["Q", "A", "E"], ["A", "Q", "A", "E"]):
                    r = trade(gd, "Vayne", lv, ["1055"], t, ["1056"], combo, {"adaptive": 9}, Options(use_r=False), ks, od)
                    out.append({"kind": "trade", "champ": "Vayne", "level": lv, "items": ["1055"], "target": t, "titems": ["1056"], "combo": combo,
                                "extra": {"adaptive": 9}, "opt": {"useR": False}, "ks": ks, "order": od, "expect": [r.damage, r.after, r.cycle, r.lane20]})
print(json.dumps(out, ensure_ascii=False))
