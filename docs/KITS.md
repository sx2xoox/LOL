# 챔피언 스킬 정의 (kits/<Champion>.json)

키는 Data Dragon 챔피언 id (예: `Vayne`, `MonkeyKing`). 수치는 위키(https://wiki.leagueoflegends.com/<Champion>)에서 옮기고 `source`, `checked_at` 을 남깁니다.
예시: [kits/Vayne.json](../kits/Vayne.json)

```json
{
 "champion": "Vayne", "name": "베인", "source": "https://wiki.leagueoflegends.com/Vayne", "checked_at": "2026-12-14",
 "notes": "피해 분류 메모",
 "default_order": "QWE",
 "skill_orders": {"QWE": "Q 선마 → W (메타)", "EQW": "E 선마 → Q"},
 "passive": {"ms_flat": 30, "ms_flat_while": {"R": 90}},
 "abilities": {
  "Q": {"name": "구르기", "kind": "empower", "cd": [6,5,4,3,2], "dtype": "physical", "spell": true,
        "dmg": {"total_ad": [0.85,0.95,1.05,1.15,1.25], "ap": 0.5}, "cd_mult_while": {"R": [0.7,0.6,0.5]}},
  "W": {"name": "은화살", "kind": "stack_proc", "every": 3, "pct_max_hp": [0.04,0.055,0.07,0.085,0.10], "min": [40,55,70,85,100],
        "dtype": "true", "stack_from": ["attack", "E"]},
  "E": {"name": "선고", "kind": "nuke", "cd": [20,18,16,14,12], "cast_time": 0.25, "dtype": "physical", "spell": true,
        "dmg": {"flat": [50,85,120,155,190], "bonus_ad": 0.5}},
  "R": {"name": "결전의 시간", "kind": "steroid", "cd": [100,85,70], "duration": [8,10,12], "stats": {"ad": [35,50,65]}}
 },
 "trade_combos": {"Q평": ["Q","A"], "Q평E": ["Q","A","E"], "평Q평E": ["A","Q","A","E"]}
}
```

## kind
| kind | 뜻 | 필드 |
|---|---|---|
| `empower` | 다음 기본 공격 강화 (쿨마다) | cd, dmg, dtype, spell, cd_mult_while |
| `nuke` | 즉발 피해 스킬. 올인에서는 쿨마다 사용, cast_time 만큼 다음 공격이 밀림 | cd, cast_time, dmg, dtype, spell |
| `stack_proc` | N번째 적중마다 추가 피해 | every, pct_max_hp, min, dtype, stack_from, spell |
| `onhit` | 기본 공격마다 추가 피해 | dmg, dtype |
| `steroid` | 지속시간 동안 능력치 증가 (올인 시작에 사용) | cd, duration, stats(ad, as) |

- 수치는 등급별 배열(1~5등급, R은 1~3등급) 또는 단일 값.
- `dmg` 계수: `flat`, `total_ad`, `bonus_ad`, `ap`, `target_max_hp`.
- `dtype`: physical / magic / true.
- **`spell`: 이 피해가 '스킬 피해'인지.** true 면 라일라이 둔화, 리안드리·어둠불꽃 화상, 죽음불꽃 손길이 발동합니다. 위키의 피해 분류(basic / spell / proc)를 꼭 확인하세요.
- `trade_combos`: 딜교 콤보. `A` 는 기본 공격, 나머지는 스킬 키. empower 스킬은 다음 `A` 를 강화하고 공격 타이머를 초기화합니다.
- 아직 표현 못 하는 것: 돌진·보호막·회복·군중 제어, 충전형 스킬, 변신. 필요하면 `engine/kit.py` 와 `engine/sim.py` 에 kind 를 추가합니다.

## 추가 순서
1. 위키에서 수치와 피해 분류 확인 → `kits/<Champion>.json` 작성
2. `tests/test_engine.py` 에 스킬 수치 테스트 추가
3. `python3 -m engine trade --champ <챔피언> --target <상대>:<유형>` 으로 딜교 확인
4. `python3 -m engine.suggest <Champ> && python3 web/build.py` (웹 페이지에 반영)

수동 킷이 없으면 `engine/autokit.py` 가 Meraki 데이터(`data/abilities_meraki.txt`)로 자동 킷을 만듭니다(`auto: true`).
