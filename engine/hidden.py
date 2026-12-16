"""실제 판 데이터에서 '숨은 빌드'를 캐냅니다: 적게 쓰이지만 같은 자리 다른 아이템보다 확실히 많이 이기는 아이템.

데이터: data/ugg/<패치>/<Champion>.json  (scripts/fetch_ugg.py, u.gg overview 에메랄드+ 전 지역)
  레코드[5] = 4·5·6번째 아이템 후보 목록, 각 항목 [아이템 id, 승리 수, 판수]
판정:
  - 같은 자리(예: 4번째 아이템) 전체 판의 평균 승률보다 높고, 픽률이 낮은(PICK_MAX 이하) 아이템
  - 판수 MIN_GAMES 이상, 승률 차이가 우연일 확률이 낮을 것(z ≥ Z_MIN, 단측 약 2.3%)
  - 챔피언 성향에 맞을 것 (suggest.allowed: AP 계수 없는 AD 챔피언에게 AP 템 금지 등)
  - 왜 먹히는지는 suggest.hooks() 의 스킬 연결고리로 설명하고, 엔진으로 핵심 칸에 넣어 계산도 해 봄

실행: python3 -m engine.hidden [챔피언…]  →  web/suggestions.json 의 각 라인에 "hidden" 추가
"""
from __future__ import annotations

import json
import math
import sys
from multiprocessing import Pool
from pathlib import Path

from . import suggest as S
from .data import ROOT

UGG = ROOT / "data" / "ugg" / "16_24"
ROLE = {"1": "JUNGLE", "2": "SUPPORT", "3": "BOTTOM", "4": "TOP", "5": "MIDDLE"}
SLOT_KO = ("4번째", "5번째", "6번째")
MIN_GAMES = 150      # 이 아이템을 그 자리에 산 판수 하한
PICK_MAX = 15.0      # 같은 자리에서 이 비율(%) 이하로 쓰이면 '숨은' 아이템
WR_GAP = 2.0         # 같은 자리 평균보다 최소 이만큼(%p) 높아야
Z_MIN = 2.0
MAX_PER_ROLE = 3
# 이기고 있을 때만 사는 눈덩이 아이템: 승률이 '이기고 있어서 산' 효과로 부풀어 판정에서 뺌
SNOWBALL = {"3041"}   # 메자이의 영혼약탈자


def _record(v):
    """overview 의 [통계 배열, 타임스탬프] 또는 통계 배열 그 자체."""
    if isinstance(v, list) and v and isinstance(v[0], list) and v[0] and isinstance(v[0][0], list):
        return v[0]
    return v


def slots(champ: str) -> dict:
    """{라인: {"games": 판수, "wr": 승률, "slots": [[(id, 승, 판), ...] × 3]}}"""
    p = UGG / f"{champ}.json"
    if not p.exists():
        return {}
    out = {}
    for rk, v in json.loads(p.read_text("utf-8")).items():
        rec = _record(v)
        if rk not in ROLE or not isinstance(rec, list) or len(rec) < 7:
            continue
        opts = rec[5] if isinstance(rec[5], list) else []
        sl = []
        for s in opts[:3]:
            row = []
            for t in s or []:
                iid, a, b = str(t[0]), t[1], t[2]
                w, g = (a, b) if a <= b else (b, a)   # [id, 승, 판] 순서가 바뀌어도 안전하게
                row.append((iid, w, g))
            sl.append(row)
        tot = rec[6] if isinstance(rec[6], list) and len(rec[6]) >= 2 else [0, 0]
        w, g = (tot[0], tot[1]) if tot[0] <= tot[1] else (tot[1], tot[0])
        out[ROLE[rk]] = {"games": g, "wr": 100 * w / g if g else 0, "slots": sl}
    return out


def mine(champ: str, role: str, data: dict, ok=lambda iid: True) -> list:
    """한 챔피언·라인의 숨은 아이템 후보 (z 큰 순)."""
    d = data.get(role)
    if not d:
        return []
    found = {}
    for si, row in enumerate(d["slots"]):
        G = sum(g for _, _, g in row)
        W = sum(w for _, w, _ in row)
        if G < 500:
            continue
        for iid, w, g in row:
            if g < MIN_GAMES or iid in SNOWBALL or not ok(iid):
                continue
            # 이 아이템을 뺀 같은 자리 나머지 판과 비교 (두 비율 차이 z 검정)
            g0, w0 = G - g, W - w
            if g0 <= 0:
                continue
            p, p0 = w / g, w0 / g0
            pick = 100 * g / G
            pp = (w + w0) / G
            se = math.sqrt(pp * (1 - pp) * (1 / g + 1 / g0))
            z = (p - p0) / se if se else 0
            if pick > PICK_MAX or (p - p0) * 100 < WR_GAP or z < Z_MIN:
                continue
            c = {"id": iid, "slot": si, "slot_ko": SLOT_KO[si], "games": g, "wr": round(100 * p, 1),
                 "slot_wr": round(100 * p0, 1), "gap": round(100 * (p - p0), 1), "pick": round(pick, 1), "z": round(z, 1)}
            if iid not in found or c["z"] > found[iid]["z"]:
                found[iid] = c
    return sorted(found.values(), key=lambda c: -c["z"])


def _hook_for(iid, hks):
    for h in hks:
        if iid in h[3]:
            return h
    return None


def _why_item(pf, it):
    """연결고리 목록에 없는 아이템: 능력치·고유 효과가 챔피언 성향의 어디를 채우는지 한 줄."""
    st = it.get("stats", {})
    bits = []
    if st.get("as") and pf["tags"] & {"Marksman", "Fighter"}:
        bits.append("공격 속도로 평타 횟수를 늘리고")
    if st.get("hp") and (st.get("armor") or st.get("mr")):
        bits.append("체력과 방어를 같이 올려 오래 버티고")
    elif st.get("hp"):
        bits.append("체력을 크게 올리고")
    if st.get("ap") and not pf["magic"]:
        bits.append("놀고 있던 AP 계수를 살리고")
    if st.get("lethality") or st.get("armor_pen_pct"):
        bits.append("방어 관통으로 상대 방어력을 무시하고")
    if st.get("mpen") or st.get("mpen_pct"):
        bits.append("마법 관통으로 마법 저항력을 뚫고")
    if st.get("ah"):
        bits.append("스킬 가속으로 스킬을 더 자주 쓰고")
    if not bits:
        return f"{it['name']}의 고유 효과가 지금 빌드에 없는 역할을 채웁니다."
    return f"{it['name']}은(는) " + ", ".join(bits)[:-1] + "는 아이템입니다."


def analyze(args):
    champ, roles = args
    data = slots(champ)
    if not data:
        return champ, {}
    out = {}
    for r in roles:
        role = r["role"]
        if role not in data:
            continue
        pf = S.profile(champ, [i["id"] for i in r["meta"]["items"]] + [i["id"] for i in r["meta"]["options"]])
        meta_ids = [i["id"] for i in r["meta"]["items"]]

        def ok(iid):
            it = S.GD.items.get(iid)
            return bool(it) and it["gold"] >= 2200 and "Boots" not in it.get("tags", []) and iid not in S.SUPPORT_ITEMS \
                and iid not in meta_ids and S.allowed(pf, it)
        cands = mine(champ, role, data, ok)[:MAX_PER_ROLE]
        if not cands:
            out[role] = []
            continue
        kit = S.GD.kit(champ)
        hks = S.hooks(champ, pf) if kit else []
        meta_ks = S.KS_ID.get(r["meta"]["keystone_id"])
        order = r["meta"]["order"]
        base_ev = S.evaluate(champ, meta_ids, meta_ks, order) if kit and meta_ks else None
        res = []
        for c in cands:
            it = S.GD.items[c["id"]]
            h = _hook_for(c["id"], hks)
            c["name"] = it["name"]
            c["hook"] = h[0] if h else None
            c["hook_title"] = h[1] if h else None
            c["hook_line"] = h[2] if h else _why_item(pf, it)
            # 엔진 검증: 이 아이템을 핵심 칸(신발 제외)에 넣었을 때 + 연결고리 룬
            best = None
            if base_ev:
                bd = S.gmean([v["duel"] for v in base_ev.values()])
                bl = S.gmean([v["lane"] for v in base_ev.values()])
                runes = [meta_ks] + ([x for x in h[4] if x in S.TREE and x != meta_ks] if h else [])
                for j in range(1, len(meta_ids)):
                    if meta_ids[j] in S.SUPPORT_ITEMS:
                        continue
                    its = meta_ids[:j] + [c["id"]] + meta_ids[j + 1:]
                    for ks in runes:
                        ev = S.evaluate(champ, its, ks, order)
                        d = (S.gmean([v["duel"] for v in ev.values()]) / bd - 1) * 100
                        l = (S.gmean([v["lane"] for v in ev.values()]) / bl - 1) * 100
                        sc = max(d, l)
                        if best is None or sc > best[0]:
                            best = (sc, its, ks, d, l, meta_ids[j])
            if best:
                _, its, ks, d, l, out_id = best
                c["build"] = {"items": [{"id": i, "name": S.GD.items[i]["name"], "new": i == c["id"]} for i in its],
                              "keystone": S._ksname(ks), "keystone_id": S.GD.runes[ks].get("id") if ks else r["meta"]["keystone_id"],
                              "tree": S.TREE.get(ks, ("", 0))[0], "ks_new": ks != meta_ks, "order": order,
                              "replaces": S.GD.items[out_id]["name"]}
                c["calc"] = {"duel": round(d, 1), "lane": round(l, 1)}
            res.append(c)
        out[role] = res
    return champ, out


def main():
    S._init()
    sug = json.loads(S.OUT.read_text("utf-8"))
    only = set(sys.argv[1:])
    jobs = [(k, c["roles"]) for k, c in sug["champions"].items() if not only or k in only]
    with Pool(initializer=S._init) as p:
        res = p.map(analyze, jobs, chunksize=2)
    n = 0
    for champ, roles in res:
        for r in sug["champions"][champ]["roles"]:
            if r["role"] in roles:
                r["hidden"] = roles[r["role"]]
                n += len(r["hidden"])
    sug["hidden_rule"] = {"min_games": MIN_GAMES, "pick_max": PICK_MAX, "wr_gap": WR_GAP, "z": Z_MIN}
    S.OUT.write_text(json.dumps(sug, ensure_ascii=False), "utf-8")
    print(f"숨은 아이템 {n}개 ({len(res)}명)")


if __name__ == "__main__":
    main()
