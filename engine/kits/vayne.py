"""베인 스킬 모델. 수치 출처: https://wiki.leagueoflegends.com/Vayne (2026-12-14 사본)

- Q 구르기: 다음 기본 공격 추가 물리 피해 85/95/105/115/125% 총 AD (+50% AP), 재사용 6/5/4/3/2초.
  위키: 기본 공격 부분과 추가 피해 모두 '스킬 피해(spell damage)'로 분류 → 라일라이/리안드리/어둠불꽃 발동.
- W 은화살: 3타마다 최대 체력 4/5.5/7/8.5/10% 고정 피해 (최소 40/55/70/85/100). 분류는 '부가 피해(proc)' → 스킬 피해 아님.
- R 결전의 시간: 추가 AD 35/50/65, 8/10/12초, Q 재사용 대기시간 30/40/50% 감소, 패시브 이속 30 → 90.
- 공격 선딜 17.544%.
"""
from __future__ import annotations

# 스킬 선마: Q > W > E, R 6/11/16
LEVEL_ORDER = ["Q", "W", "E", "Q", "Q", "R", "Q", "W", "Q", "W", "R", "W", "W", "E", "E", "R", "E", "E"]


def rank(skill: str, level: int) -> int:
    return LEVEL_ORDER[:level].count(skill)


class VayneKit:
    name = "Vayne"
    Q_RATIO = [0.85, 0.95, 1.05, 1.15, 1.25]
    Q_CD = [6, 5, 4, 3, 2]
    W_PCT = [0.04, 0.055, 0.07, 0.085, 0.10]
    W_MIN = [40, 55, 70, 85, 100]
    R_AD = [35, 50, 65]
    R_DUR = [8, 10, 12]
    R_QCDR = [0.30, 0.40, 0.50]
    PASSIVE_MS = 30
    PASSIVE_MS_R = 90

    def __init__(self, level: int, use_r: bool = True):
        self.level = level
        self.q = rank("Q", level)
        self.w = rank("W", level)
        self.r = rank("R", level) if use_r else 0

    # --- R
    def r_active(self, t: float) -> bool:
        return self.r > 0 and t < self.R_DUR[self.r - 1]

    def bonus_ad(self, t: float) -> float:
        return self.R_AD[self.r - 1] if self.r_active(t) else 0.0

    def passive_ms(self, t: float) -> float:
        return self.PASSIVE_MS_R if self.r_active(t) else self.PASSIVE_MS

    # --- Q
    def q_cooldown(self, haste: float, t: float) -> float:
        if self.q == 0:
            return 1e9
        cd = self.Q_CD[self.q - 1] * 100.0 / (100.0 + haste)
        if self.r_active(t):
            cd *= 1 - self.R_QCDR[self.r - 1]
        return cd

    def q_bonus_phys(self, total_ad: float, ap: float) -> float:
        if self.q == 0:
            return 0.0
        return self.Q_RATIO[self.q - 1] * total_ad + 0.5 * ap

    # --- W
    def w_true(self, target_max_hp: float) -> float:
        if self.w == 0:
            return 0.0
        i = self.w - 1
        return max(self.W_MIN[i], self.W_PCT[i] * target_max_hp)

    def describe(self) -> str:
        return f"Q{self.q}/W{self.w}/R{self.r}"


class AutoAttackKit:
    """스킬 모델이 아직 없는 챔피언용: 기본 공격만 계산."""
    name = "generic"

    def __init__(self, level: int, use_r: bool = True):
        self.level = level

    def r_active(self, t):
        return False

    def bonus_ad(self, t):
        return 0.0

    def passive_ms(self, t):
        return 0.0

    def q_cooldown(self, haste, t):
        return 1e9

    def q_bonus_phys(self, total_ad, ap):
        return 0.0

    def w_true(self, target_max_hp):
        return 0.0

    def describe(self):
        return "기본 공격만"


KITS = {"Vayne": VayneKit}


def kit_for(champ_key: str, level: int, use_r: bool = True):
    return KITS.get(champ_key, AutoAttackKit)(level, use_r)
