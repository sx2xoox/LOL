"""챔피언·라인마다 '시도해볼 만한 새 빌드'를 계산해서 제안합니다.

기준선(현재 메타)은 u.gg 에메랄드+ 통계(data/meta_ugg_16_24.txt)의 룬 핵심, 핵심 아이템 3개, 스킬 선마.
세 종류를 바꿔 보고 메타보다 나은 것만 남깁니다.
- 스킬 선마: 레벨 9 라인전 딜교 (20초 동안 넣는 피해)
- 룬 핵심: 레벨 6 라인전 딜교 + 아이템 3개 올인 처치 시간 (+ 난입은 카이팅 여유)
- 아이템: 핵심 3개 중 하나를 바꿔 올인 처치 시간, 둔화·카이팅 여유
상대는 네 유형(브루저, 방어력 탱커, AP 메이지, 원거리 딜러)으로 고정.

실행: python3 -m engine.suggest  →  web/suggestions.json
"""
from __future__ import annotations

import json
import re
import sys
from multiprocessing import Pool
from pathlib import Path

from .data import ROOT, GameData
from .sim import Options, simulate, trade

META = ROOT / "data" / "meta_ugg_16_24.txt"
OUT = ROOT / "web" / "suggestions.json"

TARGETS = [
    ("bruiser", "Darius", "브루저 (다리우스)", "1055"),
    ("armor_tank", "Malphite", "방어력 탱커 (말파이트)", "1054"),
    ("ap_mage", "Ahri", "AP 메이지 (아리)", "1056"),
    ("ad_carry", "Jinx", "원거리 딜러 (징크스)", "1055"),
]
ENEMY_KS = {"bruiser": "conqueror", "armor_tank": "arcane_comet", "ap_mage": "electrocute", "ad_carry": "lethal_tempo"}
ROLE_KO = {"TOP": "탑", "JUNGLE": "정글", "MIDDLE": "미드", "BOTTOM": "원딜", "SUPPORT": "서포터"}
KS_ID = {8008: "lethal_tempo", 8992: "deathfire", 8112: "electrocute", 8229: "arcane_comet", 8005: "press_the_attack",
         8010: "conqueror", 8437: "grasp", 8369: "first_strike", 9923: "hail_of_blades", 8128: "dark_harvest",
         8214: "aery", 8230: "phase_rush"}
KS_UNMODELED = {8021: "기민한 발놀림", 8439: "여진", 8465: "수호자", 8351: "빙결 강화", 8360: "봉인 풀린 주문서"}
KS_WHY = {
    "lethal_tempo": "오래 평타를 치는 교전에서 공격 속도가 계속 오르고 추가 피해가 붙습니다.",
    "deathfire": "스킬을 맞힐 때마다 4초 화상이 붙어, 빠진 뒤에도 피해가 들어갑니다.",
    "electrocute": "짧은 콤보(평타·스킬 3번)로 한 번에 큰 피해를 넣습니다.",
    "arcane_comet": "스킬 견제마다 유성이 떨어져 라인전 짤짤이 피해가 늘어납니다.",
    "press_the_attack": "평타 3번 뒤 피해가 8% 증폭되어 길게 싸울수록 이득입니다.",
    "conqueror": "교전이 길어질수록 공격력·주문력이 쌓입니다.",
    "grasp": "4초마다 평타에 내 체력 비례 피해가 붙어 짧은 딜교에 강합니다.",
    "first_strike": "먼저 때리면 3초간 피해가 7% 늘어납니다.",
    "hail_of_blades": "처음 3번의 평타가 매우 빨라져 짧은 딜교 폭발력이 생깁니다.",
    "dark_harvest": "체력이 절반 아래인 상대에게 추가 피해를 넣습니다.",
    "aery": "평타·스킬마다 콩콩이가 날아가 자주 짧게 피해를 넣습니다.",
    "phase_rush": "짧은 시간에 큰 피해를 넣으면 이동 속도가 크게 올라 붙잡히지 않습니다.",
}
SUPPORT_ITEMS = {"3869", "3870", "3871", "3876", "3877"}
EXTRA = {"adaptive": 9}
MAX_GAIN = 60   # 이보다 큰 차이는 모델 오류일 가능성이 커서 제안에서 뺌


def read_meta():
    rows = []
    for line in META.read_text("utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        champ, role, games, wr, ks, styles, core, opts, order, start = line.split("~")
        opt_items = [x for slot in opts.split(",") for x in slot.split("/") if x]
        rows.append({"champion": champ, "role": role, "games": int(games), "wr": float(wr), "ks_id": int(ks),
                     "core": core.split("."), "options": opt_items, "order": order or "QWE", "start": start.split(".")})
    return rows


def _target(gd, kind, champ):
    presets = json.loads((ROOT / "targets" / "presets.json").read_text("utf-8"))
    return {"champion": champ, "items": [i for i in presets[kind]["items"] if i in gd.items]}


GD = None
TG = None


def _init():
    global GD, TG
    GD = GameData()
    TG = {k: _target(GD, k, c) for k, c, _, _ in TARGETS}


def lane(champ, level, items, ks, order, tkey):
    """가장 좋은 딜교 콤보의 20초 피해와 그 콤보."""
    kit = GD.kit(champ)
    combos = (kit or {}).get("trade_combos", {"평타 2회": ["A", "A"]})
    tstart = [next(s for k, _, _, s in TARGETS if k == tkey)]
    best = None
    for name, combo in combos.items():
        r = trade(GD, champ, level, items, TG[tkey], tstart, combo, EXTRA, Options(use_r=False), ks, order)
        if best is None or r.lane20 > best[1].lane20:
            best = (name, r)
    return best


def allin(champ, level, items, ks, order, tkey):
    t = TG[tkey]
    return simulate(GD, champ, level, items, t, t["items"][:len(items)], EXTRA, Options(), ks, order)


def enemy_ttk(champ, items, tkey):
    """상대 유형이 나를 잡는 시간 (내 아이템 기준)."""
    t = TG[tkey]
    me = {"champion": champ, "extra_stats": EXTRA}
    r = simulate(GD, t["champion"], 11, t["items"][:len(items)], me, items, EXTRA, Options(), ENEMY_KS[tkey], None)
    return _ttk(r)


def duel(my, theirs):
    """결투 우위 = 상대가 나를 잡는 시간 ÷ 내가 상대를 잡는 시간. 1보다 크면 내가 이김."""
    return theirs / my


def _ttk(r):
    return r.ttk if r.ttk is not None else 25.0


def _pct(new, old):
    return (new / old - 1) * 100 if old else 0.0


def _names(ids):
    return [GD.items[i]["name"] for i in ids]


def analyze(row):
    champ, role = row["champion"], row["role"]
    if champ not in GD.champions:
        return None
    ch = GD.champions[champ]
    kit = GD.kit(champ)
    hand = bool(kit and not kit.get("auto"))
    n_skills = len([a for a in (kit or {}).get("abilities", {}).values() if a.get("dmg")]) if kit else 0
    meta_ks = KS_ID.get(row["ks_id"])
    ks_name = GD.runes[meta_ks]["name"] if meta_ks else KS_UNMODELED.get(row["ks_id"], str(row["ks_id"]))
    core = [i for i in row["core"] if i in GD.items]
    start = [i for i in row["start"] if i in GD.items and GD.items[i]["stats"]]
    order = row["order"] if len(row["order"]) == 3 else "QWE"
    meta_set = set(row["core"]) | set(row["options"])
    notes = []
    if not kit:
        notes.append("스킬 데이터가 없어 기본 공격·아이템·룬만 계산했습니다.")
    elif not hand:
        notes.append(f"스킬은 자동 변환 데이터(피해 스킬 {n_skills}개)로 계산한 근사치입니다.")
    sugg = []

    # ---- 기준선
    base_lane6 = {k: lane(champ, 6, start, meta_ks, order, k) for k, *_ in TARGETS}
    base_lane9 = {k: lane(champ, 9, start, meta_ks, order, k) for k, *_ in TARGETS}
    base_all = {k: allin(champ, 11, core, meta_ks, order, k) for k, *_ in TARGETS}
    base_en = {k: enemy_ttk(champ, core, k) for k, *_ in TARGETS}
    base_duel = {k: duel(_ttk(base_all[k]), base_en[k]) for k in base_all}
    tl = {k: lab for k, _, lab, _ in TARGETS}

    # ---- 1) 스킬 선마
    if kit and n_skills >= 1:
        best = None
        for od in ("QWE", "QEW", "WQE", "WEQ", "EQW", "EWQ"):
            if od == order:
                continue
            res = {k: lane(champ, 9, start, meta_ks, od, k) for k, *_ in TARGETS}
            gains = {k: _pct(res[k][1].lane20, base_lane9[k][1].lane20) for k in res}
            avg = sum(gains.values()) / len(gains)
            if best is None or avg > best[0]:
                best = (avg, od, res, gains)
        if best and 8 <= best[0] <= MAX_GAIN:
            avg, od, res, gains = best
            k = max(gains, key=gains.get)
            nr, br = res[k][1], base_lane9[k][1]
            from .kit import skill_ranks
            r_new, r_old = skill_ranks(od, 9), skill_ranks(order, 9)
            sugg.append({
                "type": "skill", "title": f"스킬 선마 {order} → {od}",
                "change": f"{od[0]} 스킬을 먼저 마스터",
                "why": [f"레벨 9 기준 {od[0]} 등급 {r_old[od[0]]} → {r_new[od[0]]}.",
                        f"{tl[k]} 상대 가장 좋은 딜교: 지금은 '{base_lane9[k][0]}' (한 번 {br.damage:,.0f}, {br.cycle:.1f}초마다) → 바꾸면 '{res[k][0]}' (한 번 {nr.damage:,.0f}, {nr.cycle:.1f}초마다).",
                        f"20초 라인전에서 넣는 피해가 네 상대 평균 {avg:+.0f}% 늘어납니다."],
                "metric": "라인전 딜교 (레벨 9, 20초 피해)",
                "rows": [{"target": tl[t], "base": round(base_lane9[t][1].lane20), "new": round(res[t][1].lane20), "pct": round(gains[t])} for t in gains],
                "score": avg, "all_better": all(g > 0 for g in gains.values()),
            })

    # ---- 2) 룬 핵심
    if meta_ks is None and row["ks_id"] in KS_UNMODELED:
        notes.append(f"현재 메타 룬({ks_name})은 방어·유틸 룬이라 피해 계산으로 다른 룬과 비교하지 않았습니다.")
    else:
        cands = []
        for ks in KS_ID.values():
            if ks == meta_ks:
                continue
            l6 = {k: lane(champ, 6, start, ks, order, k) for k, *_ in TARGETS}
            al = {k: allin(champ, 11, core, ks, order, k) for k, *_ in TARGETS}
            lane_g = {k: _pct(l6[k][1].lane20, base_lane6[k][1].lane20) for k in l6}
            ttk_g = {k: _pct(_ttk(base_all[k]), _ttk(al[k])) for k in al}   # 양수 = 더 빨리 처치 (상대 룬·아이템은 그대로라 결투 우위 변화와 같음)
            kite_d = {k: al[k].kite_margin - base_all[k].kite_margin for k in al}
            la, ta, kd = (sum(x.values()) / 4 for x in (lane_g, ttk_g, kite_d))
            score = max(la, ta) if ks != "phase_rush" else (kd / 6 if ta > -10 else -99)
            if max(la, ta) > MAX_GAIN:
                continue
            cands.append((score, ks, l6, al, lane_g, ttk_g, kite_d, la, ta, kd))
        cands.sort(key=lambda c: -c[0])
        for score, ks, l6, al, lane_g, ttk_g, kite_d, la, ta, kd in cands[:2]:
            if score < 6:
                continue
            name = GD.runes[ks]["name"]
            why = [KS_WHY[ks]]
            if ks == "phase_rush":
                why.append(f"카이팅 여유(초당 이동 거리 차이)가 네 상대 평균 {kd:+.0f} 유닛 늘고, 처치 시간은 평균 {-ta:+.0f}% 달라집니다.")
                rows = [{"target": tl[t], "base": round(base_all[t].kite_margin), "new": round(al[t].kite_margin), "pct": None, "unit": "유닛/초"} for t in al]
                metric = "카이팅 여유 (아이템 3개)"
            elif la >= ta:
                why.append(f"레벨 6 라인전 20초 피해 평균 {la:+.0f}%, 아이템 3개 올인 처치 시간은 평균 {-ta:+.0f}%.")
                rows = [{"target": tl[t], "base": round(base_lane6[t][1].lane20), "new": round(l6[t][1].lane20), "pct": round(lane_g[t])} for t in l6]
                metric = "라인전 딜교 (레벨 6, 20초 피해)"
            else:
                why.append(f"아이템 3개 올인 처치 시간 평균 {-ta:+.0f}% (음수가 더 빠름), 레벨 6 라인전 피해는 평균 {la:+.0f}%.")
                rows = [{"target": tl[t], "base": round(_ttk(base_all[t]), 2), "new": round(_ttk(al[t]), 2), "pct": round(-ttk_g[t]), "unit": "초"} for t in al]
                metric = "올인 처치 시간 (아이템 3개, 레벨 11)"
            sugg.append({"type": "rune", "title": f"룬 핵심 {ks_name} → {name}", "change": name, "why": why, "metric": metric,
                         "rows": rows, "score": score,
                         "all_better": all(v > 0 for v in (kite_d if ks == "phase_rush" else (lane_g if la >= ta else ttk_g)).values())})

    # ---- 3) 아이템 (핵심 3개 중 하나 교체)
    pool = [i for i, it in GD.items.items() if it["gold"] >= 2200 and "Boots" not in it.get("tags", []) and i not in SUPPORT_ITEMS and i not in meta_set]
    found = []
    killed = [k for k in base_all if base_all[k].ttk is not None]
    for j, old in enumerate(core):
        if "Boots" in GD.items[old].get("tags", []) or old in SUPPORT_ITEMS:
            continue
        old_mod = old in GD.effects
        for c in pool:
            if (c in GD.effects) != old_mod:   # 고유 효과 계산 여부가 같은 아이템끼리만 비교 (공정성)
                continue
            items = core[:j] + [c] + core[j + 1:]
            al = {k: allin(champ, 11, items, meta_ks, order, k) for k, *_ in TARGETS}
            ttk_g = {k: _pct(_ttk(base_all[k]), _ttk(al[k])) for k in al}
            if not killed or max(abs(ttk_g[k]) for k in killed) > MAX_GAIN:
                continue
            en = {k: enemy_ttk(champ, items, k) for k in al}
            duel_g = {k: _pct(duel(_ttk(al[k]), en[k]), base_duel[k]) for k in al}
            kite_d = {k: al[k].kite_margin - base_all[k].kite_margin for k in al}
            best_t = max(killed, key=lambda k: duel_g[k])
            score = duel_g[best_t] + min(duel_g.values()) * 0.3 + max(0.0, sum(kite_d.values()) / 4) / 4
            found.append((score, c, j, old, al, ttk_g, kite_d, best_t, en, duel_g))
    found.sort(key=lambda f: -f[0])
    used = set()
    for score, c, j, old, al, ttk_g, kite_d, best_t, en, duel_g in found:
        if c in used or score < 8 or duel_g[best_t] < 8 or len(used) >= 3:
            continue
        used.add(c)
        b, n = base_all[best_t], al[best_t]
        why = []
        tot_b = sum(b.by_type.values()) or 1
        tot_n = sum(n.by_type.values()) or 1
        mb, mn = b.by_type["magic"] / tot_b, n.by_type["magic"] / tot_n
        own = n.by_source.get(GD.items[c]["name"], 0)
        if mn - mb >= 0.12:
            why.append(f"마법 피해 비중 {mb*100:.0f}% → {mn*100:.0f}%. {'방어력을 쌓는 상대에게 덜 막힙니다.' if best_t == 'armor_tank' else '물리·마법이 섞여 상대가 방어 아이템을 고르기 어렵습니다.'}")
        if n.slow_uptime - b.slow_uptime >= 0.2:
            why.append(f"둔화 가동률 {b.slow_uptime*100:.0f}% → {n.slow_uptime*100:.0f}%, 카이팅 여유 {b.kite_margin:+.0f} → {n.kite_margin:+.0f}.")
        if own > 0.08 * tot_n:
            why.append(f"아이템 자체 효과 피해가 {own:,.0f} (전체의 {own/tot_n*100:.0f}%).")
        if n.attacker["ap"] - b.attacker["ap"] > 40 and not (GD.kit(champ) or {}).get("adaptive", "").startswith("MAGIC") and b.attacker["ap"] < b.attacker["bonus_ad"]:
            why.append("AD 챔피언이지만 스킬의 주문력 계수를 살립니다.")
        if not why:
            why.append("이 챔피언의 스킬 계수와 기본 능력치에 이 아이템 능력치가 더 잘 맞습니다.")
        if c not in GD.effects:
            why.append("두 아이템 모두 고유 효과는 계산하지 않고 능력치만 비교했습니다.")
        why.insert(0, f"{_names([old])[0]} 대신 {_names([c])[0]}. {tl[best_t]} 상대로 내가 잡는 시간 {_ttk(b):.1f}초 → {_ttk(n):.1f}초, "
                      f"상대가 나를 잡는 시간 {base_en[best_t]:.1f}초 → {en[best_t]:.1f}초.")
        sugg.append({"type": "item", "title": f"{_names([old])[0]} → {_names([c])[0]}", "change": _names([c])[0],
                     "why": why, "metric": "1:1 결투 우위 (상대가 나를 잡는 시간 ÷ 내가 상대를 잡는 시간, 아이템 3개)",
                     "rows": [{"target": tl[t], "base": round(base_duel[t], 2), "new": round(duel(_ttk(al[t]), en[t]), 2), "pct": round(duel_g[t]), "unit": "배"} for t in al],
                     "gold": GD.items[c]["gold"] - GD.items[old]["gold"], "score": score,
                     "all_better": all(duel_g[k] > 0 for k in al)})

    for s in sugg:
        s["verdict"] = "전 상대 공통 후보" if s["all_better"] else "특정 상대 한정 후보"
        for r in s["rows"]:   # 초(처치 시간)만 낮을수록 좋음, 나머지는 높을수록 좋음
            lower = r.get("unit") == "초"
            r["better"] = (r["new"] < r["base"]) if lower else (r["new"] > r["base"])
        s["good_vs"] = [r["target"] for r in s["rows"] if r["better"]]
        s["score"] = round(s["score"], 1)
    sugg.sort(key=lambda s: -s["score"])
    return {
        "champion": champ, "name": ch["name"], "role": role, "role_ko": ROLE_KO[role], "games": row["games"], "wr": row["wr"],
        "meta": {"keystone": ks_name, "items": _names(core), "options": _names([i for i in dict.fromkeys(row["options"]) if i in GD.items][:6]),
                 "order": order, "start": _names(start)},
        "kit": "hand" if hand else ("auto" if kit else "none"), "notes": notes, "suggestions": sugg,
        "base": {tl[k]: {"ttk": round(_ttk(base_all[k]), 2), "lane6": round(base_lane6[k][1].lane20), "kite": round(base_all[k].kite_margin)} for k in tl},
    }


def _safe(row):
    try:
        return analyze(row)
    except Exception as e:   # 한 챔피언의 데이터 문제로 전체가 멈추지 않게
        print(f"건너뜀 {row['champion']} {row['role']}: {e!r}", file=sys.stderr)
        return None


def main():
    rows = read_meta()
    only = set(sys.argv[1:])
    if only:
        rows = [r for r in rows if r["champion"] in only]
    with Pool(initializer=_init) as p:
        res = [r for r in p.map(_safe, rows, chunksize=2) if r]
    gd = GameData()
    champs = {}
    for r in res:
        c = champs.setdefault(r["champion"], {"name": r["name"], "tags": gd.champions[r["champion"]]["tags"], "roles": []})
        c["roles"].append(r)
    for c in champs.values():
        c["roles"].sort(key=lambda r: -r["games"])
    out = {"patch": gd.patch, "riot_patch": "26.24", "source": "u.gg 에메랄드+ 전 지역 (2026-12-15)", "targets": [t[2] for t in TARGETS], "champions": champs}
    if only and OUT.exists():
        old = json.loads(OUT.read_text("utf-8"))
        old["champions"].update(champs)
        out = old
    OUT.write_text(json.dumps(out, ensure_ascii=False), "utf-8")
    n = sum(len(r["suggestions"]) for c in champs.values() for r in c["roles"])
    print(f"{OUT.relative_to(ROOT)}: 챔피언 {len(champs)}명, 제안 {n}개")


if __name__ == "__main__":
    main()
