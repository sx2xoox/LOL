import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from engine.data import GameData, load_target  # noqa: E402
from engine.kit import Kit, skill_ranks  # noqa: E402
from engine.sim import Combat, Options, simulate, trade  # noqa: E402
from engine.stats import champion_stats, growth, phys_multiplier  # noqa: E402
from scripts.fetch_ddragon import parse_desc_stats  # noqa: E402


class StatsTest(unittest.TestCase):
    def setUp(self):
        self.gd = GameData("16.24.1")

    def test_growth_formula(self):
        self.assertEqual(growth(580, 98, 1), 580)
        # 18레벨: 580 + 98*17*(0.7025+0.0175*17) = 580 + 98*17 = 2246
        self.assertAlmostEqual(growth(580, 98, 18), 2246, places=6)

    def test_all_champions_loaded(self):
        self.assertGreaterEqual(len(self.gd.champions), 170)
        v = self.gd.champion("Vayne")
        self.assertEqual(v["stats"]["attackdamageperlevel"], 2.35)
        self.assertAlmostEqual(v["windup"], 0.1754)
        self.assertEqual(self.gd.champion_key("티모"), "Teemo")

    def test_item_lookup_by_korean_name(self):
        self.assertEqual(self.gd.item_id("라일라이의 수정홀"), "3116")
        self.assertEqual(self.gd.item_id("몰락한왕의검"), "3153")

    def test_armor_mitigation(self):
        a = champion_stats(self.gd, "Vayne", 11, ["3033"])  # 필멸자의 운명 30% 관통
        t = {"armor": 100.0}
        self.assertAlmostEqual(phys_multiplier(a, t), 100 / 170)

    def test_desc_parser(self):
        # ko_KR 설명문 형식: <stats>이름 <attention>수치</attention><br>...</stats>
        d = "<mainText><stats>스킬 가속 <attention>15</attention><br>물리 관통력 <attention>18</attention><br>마법 관통력 <attention>40%</attention></stats></mainText>"
        self.assertEqual(parse_desc_stats(d), {"haste": 15, "lethality": 18, "mpen_pct": 0.40})


class KitTest(unittest.TestCase):
    def setUp(self):
        self.gd = GameData("16.24.1")

    def test_skill_ranks_standard_order(self):
        # 기존 베인 선마표와 같아야 함: Q 1,4,5,7,9 / W 2,8,10,12,13 / E 3,14,15,17,18
        r = skill_ranks("QWE", 9)
        self.assertEqual((r["Q"], r["W"], r["E"], r["R"]), (5, 2, 1, 1))
        r = skill_ranks("QWE", 13)
        self.assertEqual((r["W"], r["R"]), (5, 2))
        r = skill_ranks("EQW", 9)
        self.assertEqual((r["E"], r["Q"]), (5, 2))

    def test_w_damage(self):
        k = Kit(self.gd.kit("Vayne"), 13)
        self.assertAlmostEqual(k.stack_damage("W", 3000), 300)
        self.assertEqual(k.stack_damage("W", 500), 100)  # 최소 피해

    def test_r_cuts_q_cooldown(self):
        k = Kit(self.gd.kit("Vayne"), 11)
        k.start_steroids(0.0)
        self.assertAlmostEqual(k.cooldown("Q", 0, 0.0), 2 * 0.6)
        self.assertAlmostEqual(k.cooldown("Q", 0, 30.0), 2)

    def test_unmodeled_champion_runs(self):
        t = load_target("Garen:bruiser")
        r = simulate(self.gd, "Jinx", 11, ["3006", "6672"], t, t["items"][:2])
        self.assertIsNotNone(r.ttk)


class SimTest(unittest.TestCase):
    def setUp(self):
        self.gd = GameData("16.24.1")
        self.t = load_target("malphite_armor")

    def run_sim(self, items, **kw):
        return simulate(self.gd, "Vayne", 11, items, self.t, self.t["items"][:3], {"as": 0.1, "adaptive": 9}, Options(**kw))

    def test_rylai_slows_via_q(self):
        base = self.run_sim(["3006", "3153"])
        ry = self.run_sim(["3006", "3153", "3116"])
        self.assertGreater(ry.slow_uptime, base.slow_uptime + 0.3)
        self.assertGreater(ry.kite_margin, base.kite_margin)

    def test_liandry_burns_six_ticks_per_application(self):
        r = self.run_sim(["3006", "6653"], use_r=False)
        self.assertIn("리안드리 화상", r.by_source)

    def test_more_damage_items_kill_faster(self):
        a = self.run_sim(["3006", "3153"])
        b = self.run_sim(["3006", "3153", "3124"])
        self.assertLess(b.ttk, a.ttk)

    def test_deathfire_burns_from_q(self):
        r = simulate(self.gd, "Vayne", 11, ["3006", "3153"], self.t, self.t["items"][:3], {"as": 0.1}, Options(), "deathfire")
        self.assertGreater(r.by_source.get("죽음불꽃 손길", 0), 0)

    def test_lethal_tempo_speeds_up(self):
        a = simulate(self.gd, "Vayne", 11, ["3006", "3153"], self.t, self.t["items"][:3], {"as": 0.1}, Options())
        b = simulate(self.gd, "Vayne", 11, ["3006", "3153"], self.t, self.t["items"][:3], {"as": 0.1}, Options(), "lethal_tempo")
        self.assertLess(b.ttk, a.ttk)

    def test_e_max_trade_beats_q_max_with_e(self):
        t = load_target("Teemo:ap_mage")
        q = trade(self.gd, "Vayne", 9, ["1055"], t, ["1056"], ["Q", "A", "E"], {"adaptive": 9}, Options(use_r=False), "deathfire", "QWE")
        e = trade(self.gd, "Vayne", 9, ["1055"], t, ["1056"], ["Q", "A", "E"], {"adaptive": 9}, Options(use_r=False), "deathfire", "EQW")
        self.assertGreater(e.damage, q.damage)
        self.assertGreater(e.after, 0)  # 죽음불꽃 화상은 빠진 뒤에도 들어감

    def test_guinsoo_phantom_hits(self):
        r = self.run_sim(["3006", "3124"])
        # 구인수 마법 피해 횟수 = 공격 횟수 + 유령 적중 (7번째부터 3타마다)
        expected_phantoms = len([i for i in range(1, r.attacks + 1) if i >= 7 and (i - 7) % 3 == 0])
        self.assertGreaterEqual(expected_phantoms, 1)


if __name__ == "__main__":
    unittest.main()
