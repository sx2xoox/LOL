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


CC_USERS = set()


def _init():
    global GD, TG, USED
    GD = GameData()
    USED = set()
    for r in read_meta():
        if r["ks_id"] in (8439, 8351):   # 여진·빙결 강화를 실제로 쓰는 챔피언 = 이동 불가 스킬이 있음
            CC_USERS.add(r["champion"])
        USED.update(r["core"])
        USED.update(r["options"])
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


def enemy_ttk(champ, items, tkey, ks=None):
    """상대 유형이 나를 잡는 시간 (내 아이템·방어 룬 기준)."""
    t = TG[tkey]
    me = {"champion": champ, "extra_stats": EXTRA, "keystone": ks}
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


KS_ID.update({8021: "fleet", 8439: "aftershock", 8465: "guardian", 8351: "glacial"})
KS_UNMODELED = {8360: "봉인 풀린 주문서"}
KS_WHY.update({
    "fleet": "충전된 평타가 체력을 회복하고 이동 속도를 줘서 오래 버팁니다.",
    "aftershock": "이동 불가를 건 뒤 2.5초 동안 방어력·마법 저항력이 크게 오르고 폭발 피해를 줍니다.",
    "guardian": "피해를 받으면 보호막이 생겨 버티는 힘이 늘어납니다.",
    "glacial": "이동 불가를 건 뒤 얼음 장판으로 상대를 둔화시킵니다.",
})
TREE = {"press_the_attack": ("정밀", 8000), "lethal_tempo": ("정밀", 8000), "fleet": ("정밀", 8000), "conqueror": ("정밀", 8000),
        "electrocute": ("지배", 8100), "dark_harvest": ("지배", 8100), "hail_of_blades": ("지배", 8100),
        "aery": ("마법", 8200), "arcane_comet": ("마법", 8200), "phase_rush": ("마법", 8200), "deathfire": ("마법", 8200),
        "grasp": ("결의", 8400), "aftershock": ("결의", 8400), "guardian": ("결의", 8400),
        "glacial": ("영감", 8300), "first_strike": ("영감", 8300)}
ORDERS = ("QWE", "QEW", "WQE", "WEQ", "EQW", "EWQ")
MIN_GAIN = 8.0       # 메타보다 이만큼(%) 이상 나아야 추천
DEFAULT_BOOTS = {"magic": "3020", "physical_ranged": "3006", "physical_melee": "3047"}
USED = None          # 메타 통계에 한 번이라도 나온 아이템 (전 챔피언)


def _kind(it):
    st = it["stats"]
    if st.get("ap") and not st.get("ad"):
        return "ap_onhit" if st.get("as") else "ap"
    if st.get("ad") or st.get("crit") or st.get("lethality") or st.get("armor_pen_pct") or st.get("as"):
        if st.get("ap"):
            return "hybrid"
        return "crit" if st.get("crit") else "ad"
    if st.get("hp") or st.get("armor") or st.get("mr"):
        return "tank"
    return "other"


def profile(champ, row_items):
    """챔피언 성향: 스킬 계수 합, 적응형 피해, 역할 태그."""
    kit = GD.kit(champ) or {}
    ap = ad = 0.0
    for k, a in kit.get("abilities", {}).items():
        d = a.get("dmg", {})
        def _v(x):
            return (sum(x) / len(x)) if isinstance(x, list) else (x or 0)
        ap += _v(d.get("ap", 0))
        ad += _v(d.get("ad", 0)) + _v(d.get("bad", 0))
    ch = GD.champions[champ]
    tags = set(ch.get("tags", []))
    magic = kit.get("adaptive", "").startswith("MAGIC") or (not kit and "Mage" in tags)
    meta_kinds = {_kind(GD.items[i]) for i in row_items if i in GD.items}
    return {"ap": ap, "ad": ad, "magic": magic, "tags": tags, "melee": ch.get("melee", False), "meta_kinds": meta_kinds}


def allowed(pf, it):
    """이 챔피언에게 말이 되는 아이템인가. AP 계수가 없는 AD 챔피언에게 AP 템을 주지 않는 식."""
    k = _kind(it)
    attacker = "Marksman" in pf["tags"] or bool(pf["meta_kinds"] & {"crit", "ap_onhit", "hybrid"}) or ("Fighter" in pf["tags"] and "ad" in pf["meta_kinds"])
    if k == "ap":
        return pf["magic"] or pf["ap"] >= 0.5
    if k == "ap_onhit":
        return attacker and (pf["magic"] or pf["ap"] >= 0.5)
    if k == "hybrid":
        return attacker and pf["ap"] >= 0.3
    if k == "crit":
        return not pf["magic"] and ("Marksman" in pf["tags"] or "crit" in pf["meta_kinds"])
    if k == "ad":
        return (not pf["magic"]) or pf["ad"] >= 0.8
    if k == "tank":
        return bool(pf["tags"] & {"Tank", "Fighter"}) or "tank" in pf["meta_kinds"]
    return False


def evaluate(champ, items, ks, order):
    """빌드 하나를 네 상대에 대해 계산: 결투 우위, 처치 시간, 상대가 나를 잡는 시간, 카이팅, 라인전."""
    out = {}
    first = [items[0]] if items else []
    for k, *_ in TARGETS:
        al = allin(champ, 11, items, ks, order, k)
        en = enemy_ttk(champ, items, k, ks)
        ln = lane(champ, 9, first, ks, order, k)
        out[k] = {"ttk": _ttk(al), "en": en, "duel": duel(_ttk(al), en), "kite": al.kite_margin,
                  "slow": al.slow_uptime, "lane": ln[1].lane20, "combo": ln[0], "src": al.by_source, "types": al.by_type,
                  "trades": ln[1].trades20, "per": ln[1].damage}
    return out


def gmean(xs):
    p = 1.0
    for x in xs:
        p *= max(x, 1e-6)
    return p ** (1 / len(xs))


def score(ev, intent):
    if intent == "duel":
        return gmean([v["duel"] for v in ev.values()])
    if intent == "lane":
        return gmean([v["lane"] for v in ev.values()])
    return sum(v["kite"] for v in ev.values()) / len(ev)   # kite


def search(champ, base_items, base_ks, base_order, pool, kss, intent, base_ev):
    """메타 빌드에서 출발해 아이템 칸·룬·선마를 하나씩 바꿔 가며 목표 지표를 올립니다 (2바퀴)."""
    items, ks, order = list(base_items), base_ks, base_order
    ev = base_ev
    cur = score(ev, intent)
    guard = gmean([v["duel"] for v in base_ev.values()])

    def ok(e):   # 라인전·카이팅형도 결투 우위가 메타보다 10% 넘게 나빠지면 안 됨
        return intent == "duel" or gmean([v["duel"] for v in e.values()]) >= guard * 0.9

    for _ in range(2):
        changed = False
        for j in range(1, len(items)):          # 0번 칸은 신발
            for c in pool:
                if c in items:
                    continue
                cand = items[:j] + [c] + items[j + 1:]
                e = evaluate(champ, cand, ks, order)
                sc = score(e, intent)
                if sc > cur * 1.005 and ok(e):
                    items, ev, cur, changed = cand, e, sc, True
        for k2 in kss:
            if k2 == ks:
                continue
            e = evaluate(champ, items, k2, order)
            sc = score(e, intent)
            if sc > cur * 1.005 and ok(e):
                ks, ev, cur, changed = k2, e, sc, True
        for od in ORDERS:
            if od == order:
                continue
            e = evaluate(champ, items, ks, od)
            sc = score(e, intent)
            if sc > cur * 1.005 and ok(e):
                order, ev, cur, changed = od, e, sc, True
        if not changed:
            break
    return items, ks, order, ev


INTENTS = {
    "duel": ("1:1 결투형", "결투 우위 (상대가 나를 잡는 시간 ÷ 내가 상대를 잡는 시간)"),
    "lane": ("라인전 딜교형", "레벨 9 라인전 20초 딜교 피해 (첫 아이템 기준)"),
    "kite": ("카이팅형", "카이팅 여유 (내 이동 속도 − 둔화된 상대 이동 속도)"),
}


def _ksname(ks, ks_id=None):
    if ks:
        return GD.runes[ks]["name"]
    return KS_UNMODELED.get(ks_id, str(ks_id))


def stage(champ, items, ks, order, n):
    """신발 + 앞의 n개 아이템 시점 결투 우위 (n=1 레벨 9, n=2 레벨 11)."""
    its = items[:1 + n]
    lv = 9 if n == 1 else 11
    vals = []
    for k, *_ in TARGETS:
        t = TG[k]
        al = simulate(GD, champ, lv, its, t, t["items"][:len(its)], EXTRA, Options(), ks, order)
        vals.append(duel(_ttk(al), enemy_ttk(champ, its, k, ks)))
    return gmean(vals)


def explain(champ, pf, intent, base, new, b_ev, n_ev, start):
    """사람이 읽을 근거: 언제 강해지는지, 지금 빌드의 어떤 약점을 메우는지, 무엇이 바뀌는지."""
    (bi, bk, bo), (ni, nk, no) = base, new
    lab = {k: l for k, _, l, _ in TARGETS}
    why = []
    # 1) 지금 빌드의 약점 보완
    weak = min(b_ev, key=lambda k: b_ev[k]["duel"])
    bw, nw = b_ev[weak]["duel"], n_ev[weak]["duel"]
    if nw >= bw * 1.10:
        if bw < 1 <= nw:
            why.append(f"지금 빌드는 {lab[weak]} 상대로 1:1에서 지는데({bw:.2f}배), 이 빌드는 이기는 쪽으로 뒤집습니다({nw:.2f}배).")
        else:
            why.append(f"지금 빌드가 가장 고전하던 {lab[weak]} 상대 결투가 {bw:.2f}배 → {nw:.2f}배로 나아집니다.")
    # 2) 언제 강한가
    if intent == "lane" or nk != bk or no != bo:
        l6b = gmean([lane(champ, 6, start, bk, bo, k)[1].lane20 for k, *_ in TARGETS])
        l6n = gmean([lane(champ, 6, start, nk, no, k)[1].lane20 for k, *_ in TARGETS])
        g6 = (l6n / l6b - 1) * 100 if l6b else 0
        if g6 >= 8:
            why.append(f"아이템이 없는 라인전 초반(레벨 6)부터 딜교 피해가 {g6:.0f}% 늘어 일찍 주도권을 잡습니다.")
    if any(i not in bi for i in ni[1:]):
        gains = []
        for n in (1, 2):
            sb, sn = stage(champ, bi, bk, bo, n), stage(champ, ni, nk, no, n)
            gains.append((sn / sb - 1) * 100 if sb else 0)
        g3 = (gmean([v["duel"] for v in n_ev.values()]) / gmean([v["duel"] for v in b_ev.values()]) - 1) * 100
        gains.append(g3)
        best = max(range(3), key=lambda i: gains[i])
        when = ["첫 아이템(레벨 9)", "두 번째 아이템(레벨 11)", "세 번째 아이템"][best]
        if gains[best] >= 8:
            tail = " 이후에도 우위가 이어집니다." if best < 2 and gains[2] > 0 else ("" if best == 2 else " 다만 후반으로 갈수록 차이는 줄어듭니다.")
            why.append(f"{when}이 나오는 시점에 가장 크게 앞섭니다(결투 +{gains[best]:.0f}%).{tail}")
    # 3) 무엇이 바뀌나: 피해 구성, 생존력, 둔화
    def share(ev, t):
        tot = sum(sum(v["types"].values()) for v in ev.values()) or 1
        return sum(v["types"][t] for v in ev.values()) / tot
    mb, mn = share(b_ev, "magic"), share(n_ev, "magic")
    if abs(mn - mb) >= 0.15:
        if 0.25 <= mn <= 0.75:
            why.append(f"마법 피해 비중이 {mb*100:.0f}% → {mn*100:.0f}%로 섞여, 상대가 방어력·마법 저항력 중 하나만 올려서는 막기 어렵습니다.")
        else:
            why.append(f"마법 피해 비중 {mb*100:.0f}% → {mn*100:.0f}%. {'방어력 위주 상대(탱커·브루저)에게 덜 막힙니다.' if mn > mb else '마법 저항력을 올리는 상대에게 덜 막힙니다.'}")
    enb = sum(v["en"] for v in b_ev.values()) / 4
    enn = sum(v["en"] for v in n_ev.values()) / 4
    ttb = sum(v["ttk"] for v in b_ev.values()) / 4
    ttn = sum(v["ttk"] for v in n_ev.values()) / 4
    if enn >= enb * 1.12:
        why.append(f"부족했던 생존력을 메웁니다: 상대가 나를 잡는 시간 평균 {enb:.1f}초 → {enn:.1f}초" + (" (대신 처치 속도는 조금 느려짐)." if ttn > ttb * 1.05 else "."))
    elif ttn <= ttb * 0.88:
        why.append(f"상대를 먼저 잡습니다: 처치 시간 평균 {ttb:.1f}초 → {ttn:.1f}초" + (" (대신 조금 더 물렁해짐)." if enn < enb * 0.95 else "."))
    sb = sum(v["slow"] for v in b_ev.values()) / 4
    sn = sum(v["slow"] for v in n_ev.values()) / 4
    if sn - sb >= 0.2:
        why.append(f"둔화 유지 시간이 {sb*100:.0f}% → {sn*100:.0f}%로 늘어, 근접 상대를 떼어내거나 끝까지 쫓기 쉬워집니다.")
    # 4) 바뀐 부품별 한 줄
    added = [i for i in ni if i not in bi]
    for i in added:
        nm = GD.items[i]["name"]
        sh = sum(v["src"].get(nm, 0) for v in n_ev.values()) / max(1, sum(sum(v["src"].values()) for v in n_ev.values()))
        if sh >= 0.06:
            why.append(f"{nm}: 고유 효과가 전체 피해의 {sh*100:.0f}%를 냅니다.")
        elif pf["ap"] >= 0.5 and not pf["magic"] and _kind(GD.items[i]) in ("ap", "ap_onhit", "hybrid"):
            why.append(f"{nm}: AD 챔피언이지만 스킬 AP 계수 합 {pf['ap']*100:.0f}%를 살립니다.")
    if nk != bk:
        why.append(f"룬 {_ksname(nk)}: {KS_WHY.get(nk, '')}")
    if no != bo:
        bt, nt = b_ev["bruiser"], n_ev["bruiser"]
        if nt["trades"] > bt["trades"]:
            why.append(f"스킬 선마 {no[0]} 먼저: 재사용 대기시간이 짧아져 20초에 딜교를 {bt['trades']}번 → {nt['trades']}번 걸 수 있습니다.")
        else:
            why.append(f"스킬 선마 {no[0]} 먼저: 딜교 한 번의 피해가 {bt['per']:,.0f} → {nt['per']:,.0f}로 커집니다 (레벨 9, 브루저 상대).")
    return why[:6]


def _avg(x):
    return sum(x) / len(x) if isinstance(x, list) else (x or 0)


def _cd5(a):
    c = a.get("cd")
    return (c[-1] if isinstance(c, list) else c) if c else None


def hooks(champ, pf):
    """스킬 구조에서 아이템·룬과 맞물릴 연결고리를 찾습니다. (이름, 한 줄 원리, 후보 아이템, 후보 룬)"""
    kit = GD.kit(champ) or {}
    ab = kit.get("abilities", {})
    out = []
    onhit = [k for k, a in ab.items() if a["kind"] == "onhit" and any(v for v in a.get("dmg", {}).values())]
    if onhit:
        k = onhit[0]
        out.append(("onhit", f"평타마다 터지는 {k}", f"{k}는 평타를 칠 때마다 피해가 붙는 스킬이라, 공격 속도를 올리면 그만큼 스킬 피해도 같이 늘어납니다.",
                    ["3032", "3124", "6675", "3153", "3302", "3091"] + (["3115"] if pf["ap"] >= 0.5 else []), ["lethal_tempo", "hail_of_blades"]))
    apk = [k for k, a in ab.items() if _avg(a.get("dmg", {}).get("ap", 0)) >= 0.2]
    if not pf["magic"] and pf["ap"] >= 0.5:
        out.append(("hidden_ap", "AD 챔피언의 숨은 AP 계수",
                    f"{'·'.join(apk)}에 AP 계수가 합 {pf['ap']*100:.0f}% 붙어 있어, 평타·스킬에 마법 피해를 얹는 아이템이 놀고 있던 계수를 깨웁니다.",
                    ["3115", "3124", "3100", "2510", "4633"], ["deathfire", "electrocute"]))
    emp = [k for k, a in ab.items() if a["kind"] == "empower" and k != "R" and (_cd5(a) or 99) <= 8]
    if emp:
        k = emp[0]
        sb = ((["3078"] + (["6662"] if pf["tags"] & {"Fighter", "Tank"} else [])) if not pf["magic"] else []) \
            + (["3100", "2510"] if pf["ap"] >= 0.4 or pf["magic"] else []) + (["3508"] if "Marksman" in pf["tags"] else [])
        out.append(("spellblade", f"{k} 평타 강화 + 주문검",
                    f"{k}는 쿨 {_cd5(ab[k]):.0f}초짜리 평타 강화 스킬이라, 쓸 때마다 주문검(스킬 뒤 다음 평타 강화)이 같이 터져 한 번의 평타에 두 번 강화가 겹칩니다.",
                    sb, ["press_the_attack", "electrocute"]))
    short = [k for k, a in ab.items() if a["kind"] == "nuke" and a.get("spell") and _cd5(a) and _cd5(a) <= 5 and any(v for v in a.get("dmg", {}).values())]
    if short:
        cds = ", ".join(f"{k} {_cd5(ab[k]):.0f}초" for k in short)
        items = (["6653", "2503"] if pf["magic"] else []) + (["3161", "6692"] if not pf["magic"] and "Marksman" not in pf["tags"] else [])
        out.append(("spam", "짧은 쿨 스킬 난사",
                    f"{cds}마다 스킬을 맞힐 수 있어, 스킬 적중마다 쌓이거나 다시 붙는 효과(화상, 쇼진 중첩, 죽음불꽃 손길)가 끊기지 않습니다.",
                    items, ["deathfire", "arcane_comet", "aery"]))
    slows = [k for k, a in ab.items() if a.get("slow")]
    if not slows and pf["magic"] and len([1 for a in ab.values() if a["kind"] == "nuke" and a.get("spell")]) >= 2:
        out.append(("kite", "둔화가 없는 스킬에 둔화 붙이기",
                    "스킬에 둔화가 없어 근접 상대에게 붙잡히기 쉬운데, 스킬 피해마다 둔화를 거는 아이템으로 거리를 벌립니다.",
                    ["3116"], ["phase_rush", "glacial"]))
    if not pf["magic"] and (pf["tags"] & {"Fighter", "Tank"}) and "tank" in pf["meta_kinds"]:
        out.append(("hp_ad", "체력을 공격력으로",
                    "이미 체력 아이템을 올리는 챔피언이라, 체력을 공격력으로 바꾸거나 체력 비례 피해를 주는 아이템이 두 가지 일을 동시에 합니다.",
                    ["2501", "3084", "3748", "3053"], ["grasp", "conqueror"]))
    hp = [k for k, a in ab.items() if _avg(a.get("dmg", {}).get("target_max_hp", 0)) > 0]
    if hp and not pf["magic"]:
        out.append(("anti_tank", f"{hp[0]}의 최대 체력 비례 피해",
                    f"{hp[0]}가 상대 최대 체력 비례 피해라 체력이 많은 상대일수록 세지는데, 방어 관통을 더하면 탱커를 녹이는 속도가 크게 붙습니다.",
                    ["3036", "3071", "6694", "3153"], ["conqueror", "lethal_tempo"]))
    return out


def try_hook(champ, meta_items, meta_ks, order, base_ev, pool_ok, hook, kss):
    """연결고리 하나: 후보 아이템을 메타 빌드의 한 칸에 넣고, 어울리는 룬도 시험. 가장 좋은 묶음 반환."""
    _, title, line, items, runes = hook
    best = None
    bd = gmean([v["duel"] for v in base_ev.values()])
    bl = gmean([v["lane"] for v in base_ev.values()])
    cands = [i for i in items if i in GD.items and i not in meta_items and pool_ok(i)]
    tried = []
    for c in cands:
        for j in range(1, len(meta_items)):
            if meta_items[j] in SUPPORT_ITEMS:
                continue
            its = meta_items[:j] + [c] + meta_items[j + 1:]
            tried.append(its)
    if not tried:
        tried = [list(meta_items)]
    for its in tried:
        for ks in [meta_ks] + [r for r in runes if r in kss and r != meta_ks]:
            ev = evaluate(champ, its, ks, order)
            d = gmean([v["duel"] for v in ev.values()]) / bd - 1
            l = gmean([v["lane"] for v in ev.values()]) / bl - 1
            sc = max(d, l * 0.8) + 0.3 * min(d, l)
            if its == meta_items and ks == meta_ks:
                continue
            if best is None or sc > best[0]:
                best = (sc, its, ks, ev, d * 100, l * 100)
    return best


def analyze(row):
    champ, role = row["champion"], row["role"]
    if champ not in GD.champions:
        return None
    ch = GD.champions[champ]
    kit = GD.kit(champ)
    hand = bool(kit and not kit.get("auto"))
    n_skills = len([a for a in (kit or {}).get("abilities", {}).values() if a.get("dmg")]) if kit else 0
    meta_ks = KS_ID.get(row["ks_id"])
    order = row["order"] if len(row["order"]) == 3 else "QWE"
    core = [i for i in row["core"] if i in GD.items]
    opts = [i for i in dict.fromkeys(row["options"]) if i in GD.items]
    start = [i for i in row["start"] if i in GD.items]
    pf = profile(champ, core + opts)
    boots = next((i for i in core + opts if "Boots" in GD.items[i].get("tags", [])), None)
    sup = next((i for i in core if i in SUPPORT_ITEMS), None)
    legend = [i for i in core + opts if "Boots" not in GD.items[i].get("tags", []) and i not in SUPPORT_ITEMS and GD.items[i]["gold"] >= 2200]
    meta_items = ([boots] if boots else []) + ([sup] if sup else []) + legend[:3 - (1 if sup else 0)]
    if not boots:
        boots = DEFAULT_BOOTS["magic" if pf["magic"] else ("physical_melee" if pf["melee"] else "physical_ranged")]
        meta_items = [boots] + meta_items
    notes = []
    if not kit:
        notes.append("스킬 데이터가 없어 기본 공격·아이템·룬만 계산했습니다.")
    elif not hand:
        notes.append(f"스킬은 공개 데이터(Meraki)를 자동 변환한 근사치입니다 (피해 스킬 {n_skills}개).")
    meta = {"keystone": _ksname(meta_ks, row["ks_id"]), "keystone_id": row["ks_id"], "tree": TREE.get(meta_ks, ("", 0))[0],
            "items": [{"id": i, "name": GD.items[i]["name"], "calc": i in GD.effects or not _has_passive(i)} for i in meta_items],
            "options": [{"id": i, "name": GD.items[i]["name"]} for i in opts[:6]],
            "order": order, "start": [{"id": i, "name": GD.items[i]["name"]} for i in start]}
    res = {"champion": champ, "name": ch["name"], "role": role, "role_ko": ROLE_KO[role], "games": row["games"], "wr": row["wr"],
           "meta": meta, "kit": "hand" if hand else ("auto" if kit else "none"), "notes": notes, "builds": []}
    if not kit or meta_ks is None and row["ks_id"] not in KS_ID:
        if meta_ks is None:
            notes.append("현재 메타 룬은 1:1 전투 계산 대상이 아니라 비교하지 않았습니다.")
        return res
    # 후보 아이템: 메타 통계에 등장하고, 이 챔피언 성향에 맞는 완성 아이템
    pool = [i for i in USED if i in GD.items and GD.items[i]["gold"] >= 2200 and "Boots" not in GD.items[i].get("tags", [])
            and i not in SUPPORT_ITEMS and allowed(pf, GD.items[i])]
    cc_ok = bool(pf["tags"] & {"Tank"}) or row["ks_id"] in (8439, 8351, 8465) or champ in CC_USERS
    kss = [k for k in TREE if not (k == "arcane_comet" and pf["melee"] and not pf["magic"])
           and not (k in ("aftershock", "glacial") and not cc_ok)]
    base_ev = evaluate(champ, meta_items, meta_ks, order)
    res["base"] = _summ(base_ev)
    found = []
    pool_set = set(pool)
    for hook in hooks(champ, pf):
        r = try_hook(champ, meta_items, meta_ks, order, base_ev, lambda i: i in pool_set or allowed(pf, GD.items[i]), hook, kss)
        if not r:
            continue
        sc, items, ks, ev, dg, lg = r
        if max(dg, lg) < MIN_GAIN or max(dg, lg) > 80 or min(dg, lg) < -10:
            continue
        intent = "duel" if dg >= lg else "lane"
        key = (tuple(sorted(items)), ks, order)
        if any(f["_key"] == key for f in found):
            continue
        gain = dg if intent == "duel" else lg
        rows = []
        for t, lab in ((k, l) for k, _, l, _ in TARGETS):
            b, n = base_ev[t], ev[t]
            if intent == "duel":
                rows.append({"target": lab, "base": round(b["duel"], 2), "new": round(n["duel"], 2), "unit": "배", "better": n["duel"] > b["duel"]})
            else:
                rows.append({"target": lab, "base": round(b["lane"]), "new": round(n["lane"]), "unit": "", "better": n["lane"] > b["lane"]})
        why = explain(champ, pf, intent, (meta_items, meta_ks, order), (items, ks, order), base_ev, ev, start)
        found.append({"_key": key, "hook": hook[0], "title": hook[1], "hook_line": hook[2], "intent": intent,
                      "metric": INTENTS[intent][1], "gain": round(gain, 1), "other_gain": round(lg if intent == "duel" else dg, 1),
                      "keystone": _ksname(ks), "keystone_id": GD.runes[ks].get("id") if ks else row["ks_id"], "tree": TREE.get(ks, ("", 0))[0],
                      "items": [{"id": i, "name": GD.items[i]["name"], "new": i not in meta_items, "calc": i in GD.effects or not _has_passive(i)} for i in items],
                      "order": order, "order_new": False, "ks_new": ks != meta_ks,
                      "why": why, "rows": rows, "summary": _summ(ev), "score": sc, "all_better": all(r["better"] for r in rows)})
    found.sort(key=lambda f: -f["score"])
    found = found[:2]
    for f in found:
        f.pop("score")
    for f in found:
        f.pop("_key")
    res["builds"] = found
    return res


PASSIVE_FREE = set()


def _has_passive(i):
    """설명문에 고유 효과가 있는 아이템인가 (능력치만 있는 아이템은 계산 누락이 없음)."""
    return GD.items[i].get("has_passive", True)


def _summ(ev):
    n = len(ev)
    return {"duel": round(gmean([v["duel"] for v in ev.values()]), 2), "lane": round(sum(v["lane"] for v in ev.values()) / n),
            "kite": round(sum(v["kite"] for v in ev.values()) / n), "ttk": round(sum(v["ttk"] for v in ev.values()) / n, 1),
            "en": round(sum(v["en"] for v in ev.values()) / n, 1)}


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
    out = {"min_gain": MIN_GAIN, "patch": gd.patch, "riot_patch": "26.24", "source": "u.gg 에메랄드+ 전 지역 (2026-12-15)", "targets": [t[2] for t in TARGETS], "champions": champs}
    if only and OUT.exists():
        old = json.loads(OUT.read_text("utf-8"))
        old["champions"].update(champs)
        out = old
    OUT.write_text(json.dumps(out, ensure_ascii=False), "utf-8")
    n = sum(len(r["builds"]) for c in champs.values() for r in c["roles"])
    print(f"{OUT.relative_to(ROOT)}: 챔피언 {len(champs)}명, 제안 {n}개")


if __name__ == "__main__":
    main()
