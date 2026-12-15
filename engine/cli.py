"""명령줄 도구.

  python3 -m engine compare builds/vayne.json --target malphite_armor --stages 2,3,4
  python3 -m engine explore builds/vayne.json --target malphite_armor --stage 3 --objective balanced --top 15
  python3 -m engine items            # 스냅샷 아이템 목록
"""
from __future__ import annotations

import argparse
import itertools
import json
import sys

from .data import GameData, load_json, load_target
from .sim import Combat, Options, Result, simulate


def _fmt_ttk(r: Result) -> str:
    return f"{r.ttk:.2f}초" if r.ttk is not None else "20초+"


def _run(gd, spec, items, target, stage, opt, keystone=None, order=None):
    level = int(spec["stage_levels"][str(stage)])
    t_items = target["items"][:stage]
    ks = keystone if keystone is not None else spec.get("keystone")
    return simulate(gd, spec["champion"], level, items, target, t_items, spec.get("runes_as_stats"), opt, ks or None, order)


def _names(gd, ids):
    return " → ".join(gd.items[i]["name"] for i in ids)


def row(gd, label, r: Result, base: Result | None = None) -> str:
    gold = r.attacker["gold"]
    dpg = r.window_damage / gold * 1000 if gold else 0
    delta = ""
    if base is not None and base.ttk and r.ttk:
        d = (r.ttk - base.ttk) / base.ttk * 100
        delta = f" ({d:+.0f}%)"
    return (f"| {label} | {gold:,} | {_fmt_ttk(r)}{delta} | {r.window_damage:,.0f} | {dpg:,.0f} | "
            f"{r.slow_uptime*100:.0f}% | {r.kite_margin:+.0f} | {r.ehp_phys:,.0f} | {r.ehp_magic:,.0f} |")


HEADER = ("| 빌드 | 골드 | 처치 시간(TTK) | 5초 피해 | 1000골드당 피해 | 둔화 가동률 | 카이팅 여유(유닛/초) | 물리 유효체력 | 마법 유효체력 |\n"
          "|---|---:|---:|---:|---:|---:|---:|---:|---:|")


def cmd_compare(args):
    gd = GameData(args.patch)
    spec = load_json(args.builds)
    target = load_target(args.target)
    opt = Options(use_r=not args.no_r, rylai_from_item_dot=args.rylai_item_dot)
    builds = spec["builds"]
    if args.only:
        keep = set(args.only.split(","))
        builds = [b for b in builds if b["id"] in keep]
    out = []
    out.append(f"## {spec['champion']} vs {target['label']} (패치 {gd.patch}, R {'사용' if opt.use_r else '미사용'})\n")
    as_json = []
    for stage in [int(s) for s in args.stages.split(",")]:
        lvl = spec["stage_levels"][str(stage)]
        t_items = target["items"][:stage]
        out.append(f"### 아이템 {stage}개 시점 (레벨 {lvl}) · 상대: {_names(gd, t_items)}\n")
        out.append(HEADER)
        base = None
        for b in builds:
            items = [gd.item_id(i) for i in b["items"][:stage]]
            r = _run(gd, spec, items, target, stage, opt, b.get("keystone"), b.get("order"))
            if base is None and b.get("tag") == "meta":
                base = r
            tag = "🧪 " if b.get("tag") == "experimental" else ""
            ks_name = gd.runes.get(b.get("keystone") or spec.get("keystone") or "", {}).get("name", "룬 핵심 없음")
            out.append(row(gd, f"{tag}{b['label']} · {ks_name}", r, base if r is not base else None))
            as_json.append({"stage": stage, "build": b["id"], "ttk": r.ttk, "window_damage": r.window_damage,
                            "slow_uptime": r.slow_uptime, "kite_margin": r.kite_margin, "gold": r.attacker["gold"],
                            "by_source": r.by_source})
        out.append("")
        if args.breakdown:
            out.append("<details><summary>피해 출처 내역 (5초가 아닌 처치까지 누적)</summary>\n")
            for b in builds:
                items = [gd.item_id(i) for i in b["items"][:stage]]
                r = _run(gd, spec, items, target, stage, opt, b.get("keystone"), b.get("order"))
                parts = ", ".join(f"{k} {v:,.0f}" for k, v in sorted(r.by_source.items(), key=lambda x: -x[1]))
                out.append(f"- **{b['label']}**: {parts}")
            out.append("\n</details>\n")
    if args.json:
        print(json.dumps(as_json, ensure_ascii=False, indent=1))
    else:
        print("\n".join(out))


def cmd_explore(args):
    gd = GameData(args.patch)
    spec = load_json(args.builds) if args.builds.endswith(".json") else gd.auto_spec(args.builds)
    target = load_target(args.target)
    opt = Options(use_r=not args.no_r, rylai_from_item_dot=args.rylai_item_dot)
    stage = args.stage
    pool = [gd.item_id(i) for i in spec["explore_pool"]]
    boots = [gd.item_id(i) for i in spec["explore_boots"]]
    meta = set(spec.get("meta_items", []))
    groups = [set(g) for g in spec.get("unique_groups", [])]

    # 기준선: 첫 메타 빌드
    meta_build = next(b for b in spec["builds"] if b.get("tag") == "meta")
    ks = args.keystone or meta_build.get("keystone")
    base = _run(gd, spec, [gd.item_id(i) for i in meta_build["items"][:stage]], target, stage, opt, meta_build.get("keystone"))

    cands = []
    for bt in boots:
        for combo in itertools.combinations(pool, stage - 1):
            if any(len(g & set(combo)) > 1 for g in groups):
                continue
            items = [bt, *combo]
            r = _run(gd, spec, items, target, stage, opt, ks)
            cands.append((items, r))

    def score(r: Result) -> float:
        ttk = r.ttk or 25.0
        if args.objective == "ttk":
            return -ttk
        if args.objective == "kite":
            return r.kite_margin
        # balanced: 처치 시간 단축 + 카이팅 여유 + 생존(물리 유효체력) 을 기준선 대비 비율로
        bttk = base.ttk or 25.0
        return (bttk / ttk - 1) * 1.0 + (r.kite_margin - base.kite_margin) / 100 * 0.6 + (r.ehp_phys / base.ehp_phys - 1) * 0.4

    cands.sort(key=lambda c: score(c[1]), reverse=True)
    lvl = spec["stage_levels"][str(stage)]
    print(f"## 조합 탐색: {spec['champion']} vs {target['label']} · 아이템 {stage}개(레벨 {lvl}) · 목표 {args.objective}")
    print(f"후보 {len(cands):,}개 계산. 기준선 = {meta_build['label']}: TTK {_fmt_ttk(base)}, 카이팅 {base.kite_margin:+.0f}\n")
    print("| 순위 | 조합 | 비주류 아이템 수 | 골드 | TTK | 5초 피해 | 둔화 가동률 | 카이팅 여유 | 물리 유효체력 |")
    print("|---:|---|---:|---:|---:|---:|---:|---:|---:|")
    shown = 0
    for items, r in cands:
        novelty = sum(1 for i in items[1:] if i not in meta)
        if novelty < args.min_novelty:
            continue
        shown += 1
        print(f"| {shown} | {_names(gd, items)} | {novelty} | {r.attacker['gold']:,} | {_fmt_ttk(r)} | {r.window_damage:,.0f} | "
              f"{r.slow_uptime*100:.0f}% | {r.kite_margin:+.0f} | {r.ehp_phys:,.0f} |")
        if shown >= args.top:
            break


def cmd_trade(args):
    """라인전 짧은 딜교 비교: 레벨 × 룬 × 선마 순서 × 콤보."""
    gd = GameData(args.patch)
    champ = gd.champion_key(args.champ)
    target = load_target(args.target)
    kit = gd.kit(champ)
    combos = (kit or {}).get("trade_combos", {"평타 2회": ["A", "A"]})
    if args.combos:
        combos = {c: combos[c] for c in args.combos.split(",")}
    orders = args.orders.split(",") if args.orders else [(kit or {}).get("default_order", "QWE")]
    keystones = args.keystones.split(",")
    items = [gd.item_id(i) for i in args.items.split(",")] if args.items else []
    t_items = [gd.item_id(i) for i in args.target_items.split(",")] if args.target_items else []
    extra = json.loads(args.extra) if args.extra else {"adaptive": 9}
    print(f"## 짧은 딜교: {gd.champion(champ)['name']} vs {target.get('label', target['champion'])}")
    print(f"내 아이템: {_names(gd, items) or '없음'} · 상대 아이템: {_names(gd, t_items) or '없음'} · 1회 피해에는 빠진 뒤 화상 피해까지 포함. 20초 라인전은 딜교 간격을 재사용 주기와 5초 중 긴 쪽으로 가정\n")
    print("| 레벨 | 룬 핵심 | 선마 | 콤보 | 스킬 등급 | 1회 피해 | 상대 체력 % | 그중 빠진 뒤 피해 | 재사용 주기 | 20초 라인전 피해 (횟수) |")
    print("|---:|---|---|---|---|---:|---:|---:|---:|---:|")
    opt = Options(use_r=False)
    for lv in [int(x) for x in args.levels.split(",")]:
        for ks in keystones:
            for od in orders:
                for name, combo in combos.items():
                    c = Combat(gd, champ, lv, items, target, t_items, extra, opt, ks if ks != "none" else None, od)
                    r = c.trade(combo)
                    ksn = gd.runes.get(ks, {}).get("name", "없음")
                    print(f"| {lv} | {ksn} | {od} | {name} | {c.kit.describe().split(' · ')[-1]} | {r.damage:,.0f} | {r.pct_hp*100:.1f}% | "
                          f"{r.after:,.0f} | {r.cycle:.1f}초 | {r.lane20:,.0f} ({r.trades20}회) |")


def cmd_items(args):
    gd = GameData(args.patch)
    for k, v in gd.items.items():
        eff = gd.effects.get(k, {})
        mark = "효과모델O" if eff else ""
        print(f"{k}\t{v['name']}\t{v['gold']}\t{json.dumps(v['stats'], ensure_ascii=False)}\t{mark}")


def main(argv=None):
    p = argparse.ArgumentParser(prog="engine", description="리그오브레전드 뉴메타 빌드 시뮬레이터")
    p.add_argument("--patch", default=None, help="data/snapshot 아래 패치 폴더 (기본: 최신)")
    sub = p.add_subparsers(dest="cmd", required=True)

    def common(sp):
        sp.add_argument("builds")
        sp.add_argument("--target", required=True)
        sp.add_argument("--no-r", action="store_true", help="R(궁극기) 없이 계산")
        sp.add_argument("--rylai-item-dot", action="store_true", help="라일라이가 아이템 화상 틱에도 재적용된다고 가정")

    c = sub.add_parser("compare", help="빌드 파일의 빌드들을 단계별로 비교")
    common(c)
    c.add_argument("--stages", default="2,3,4")
    c.add_argument("--only", default=None, help="비교할 빌드 id 쉼표 목록")
    c.add_argument("--breakdown", action="store_true")
    c.add_argument("--json", action="store_true")
    c.set_defaults(fn=cmd_compare)

    e = sub.add_parser("explore", help="아이템 풀에서 모든 조합을 계산해 상위 빌드 탐색 (builds 자리에 챔피언 이름을 쓰면 역할군 풀 사용)")
    common(e)
    e.add_argument("--stage", type=int, default=3)
    e.add_argument("--objective", choices=["ttk", "kite", "balanced"], default="balanced")
    e.add_argument("--top", type=int, default=15)
    e.add_argument("--keystone", default=None, help="탐색에 쓸 룬 핵심 (lethal_tempo, deathfire). 기본: 메타 빌드의 룬")
    e.add_argument("--min-novelty", type=int, default=0, help="메타에 없는 아이템이 최소 몇 개 들어가야 하는지")
    e.set_defaults(fn=cmd_explore)

    tr = sub.add_parser("trade", help="라인전 짧은 딜교 비교 (레벨 × 룬 × 선마 × 콤보)")
    tr.add_argument("--champ", required=True)
    tr.add_argument("--target", required=True, help="targets/<id> 또는 챔피언:유형 (예: Teemo:ap_mage)")
    tr.add_argument("--levels", default="3,6,9")
    tr.add_argument("--keystones", default="lethal_tempo,deathfire")
    tr.add_argument("--orders", default=None, help="예: QWE,EQW")
    tr.add_argument("--combos", default=None)
    tr.add_argument("--items", default="1055")
    tr.add_argument("--target-items", default="1056")
    tr.add_argument("--extra", default=None, help='추가 스탯 JSON (기본 {"adaptive": 9})')
    tr.set_defaults(fn=cmd_trade)

    i = sub.add_parser("items", help="스냅샷 아이템 목록")
    i.set_defaults(fn=cmd_items)

    args = p.parse_args(argv)
    args.fn(args)


if __name__ == "__main__":
    main(sys.argv[1:])
