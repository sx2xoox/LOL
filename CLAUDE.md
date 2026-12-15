# 뉴메타 연구소 · Claude Code 작업 규칙

이 저장소는 리그오브레전드에서 **상식과 편견으로는 떠올리기 어렵지만 실제로 쓸 만한 빌드**를 찾고,
그 빌드가 기존 메타보다 나은지 **숫자와 출처로** 판정하는 곳입니다. 사용자는 한국어로 대화합니다. 리포트도 한국어로 씁니다.

## 핵심 원칙

1. **숫자 없이 "더 좋다"고 말하지 않는다.** 모든 판정은 `python3 -m engine` 계산 결과나 통계 사이트 수치로 뒷받침한다.
2. **출처와 날짜를 남긴다.** 통계(u.gg, lolalytics, op.gg, metasrc), 위키 수치, 유튜브 영상은 URL과 확인 날짜를 리포트 끝에 적는다.
3. **확인 못 한 건 확인 못 했다고 쓴다.** 상호작용(예: 라일라이가 아이템 화상에도 발동하는지)이 불확실하면 엔진 옵션으로 두 경우를 모두 돌리고, 리포트의 "게임 내 검증 체크리스트"에 넣는다.
4. **패치를 확인한다.** 작업 시작 시 `python3 scripts/fetch_ddragon.py` 로 최신 데이터를 받는다(네트워크가 막혀 있으면 `data/snapshot/` 의 최신 스냅샷을 쓰고 리포트에 패치 버전을 명시. 클라우드 환경에서 ddragon·위키가 403이면 내장 브라우저의 javascript fetch 로 받을 수 있음). Data Dragon 버전(예: 16.24.1)과 라이엇 패치 표기(예: 26.24)는 다르다.
5. **메타를 먼저 안다.** 새 빌드를 평가하기 전에 현재 주류 빌드, 승률, 카운터를 먼저 조사해 기준선으로 삼는다.

## 뉴빌드 발굴 방법 (시너지 사냥)

신박한 빌드는 대부분 아래 중 하나에서 나온다. 새 챔피언을 볼 때 이 순서로 훑는다.

- **피해 분류 착시**: 위키의 피해 분류(기본 공격 / 스킬 피해 spell / 부가 피해 proc)를 확인한다.
  예) 베인 Q 강화 공격은 *스킬 피해* → 라일라이 둔화, 리안드리·어둠불꽃 화상이 발동. 베인 W는 *부가 피해* → 발동 안 함.
- **안 쓰는 계수**: AD 챔피언의 AP 계수(베인 Q +50% AP), 체력 계수, 이동 속도 계수 등.
- **카운터의 약점 직격**: 카운터가 이기는 이유(근접 추격, 방어력 몰빵, 실명, 보호막)를 적고, 그 이유 하나를 지우는 아이템을 찾는다.
  예) 방어력만 쌓는 말파이트 → 물리 대신 마법 적중 시 피해(구인수·마법사의 최후·내셔).
- **골드 효율 구간**: 2코어 시점에 싸고 강한 아이템이 메타 2코어보다 나은지(`compare --stages 2,3`).
- **조합 탐색기 결과**: `explore --min-novelty 1` 로 메타에 없는 아이템이 들어간 상위 조합을 뽑아 사람이 해석한다.

## 엔진 사용법

```bash
python3 -m engine items                                     # 스냅샷 아이템 / 효과 모델 여부
python3 -m engine compare builds/vayne.json --target malphite_armor --stages 2,3,4 --breakdown
python3 -m engine explore builds/vayne.json --target olaf_bruiser --stage 3 --objective balanced --min-novelty 1
python3 -m engine explore Garen --target Teemo:ap_mage --stage 3            # 빌드 파일 없는 챔피언은 역할군 풀 자동
python3 -m engine trade --champ Vayne --target Teemo:ap_mage --levels 3,6,9 --orders QWE,EQW   # 라인전 딜교
python3 -m unittest discover -s tests                       # 테스트
```

- 빌드 정의: `builds/<champion>_<role>.json` (메타 빌드는 `tag: meta`, 실험 빌드는 `tag: experimental`)
- 상대 정의: `targets/<id>.json` (챔피언, 아이템 순서, 보호막 등) 또는 `챔피언:유형` (유형은 `targets/presets.json`: armor_tank, mr_tank, bruiser, ap_mage, ad_carry, assassin)
- 아이템 고유 효과: `data/item_effects.json` (위키 출처 + `verified`)
- 챔피언 스킬: `kits/<Champion>.json` (형식 `docs/KITS.md`. 없으면 기본 공격만 계산되므로, 분석 전에 반드시 추가)
- 빌드 파일이 없는 챔피언: `data/pools.json` 의 역할군 메타·아이템 풀을 자동으로 씀
- 모델의 가정과 한계: `docs/MODEL.md`

### 새 챔피언 스킬 모델을 추가할 때
`kits/Vayne.json` 을 본떠 위키(https://wiki.leagueoflegends.com/<Champion>) 수치와 출처를 적고, `tests/test_engine.py` 에 스킬 수치 테스트를 추가한다.
**피해 분류(basic/spell/proc)를 `spell` 필드로 꼭 적는다.** 선마 후보는 `skill_orders`, 딜교 콤보는 `trade_combos` 에 넣는다.

## 여러 방면으로 판정한다 (처치 속도만 보지 않는다)
빌드의 **의도**를 먼저 적고, 그 의도에 맞는 지표로 판정한다. 사용자가 강조한 원칙이다.
- 올인 처치 속도 (`compare`): 버티는 상대
- 카이팅·둔화 (`compare` 의 둔화 가동률, 카이팅 여유): 걸어서 쫓아오는 근접 상대. 예) 라일라이는 데미지를 버리고 Q마다 둔화
- 라인전 딜교 (`trade`): 짧은 콤보 피해, 빠진 뒤 피해, 20초 누적. 예) 죽음불꽃 손길 + E 선마로 티모를 평Q평E 딜교
- 스킬 선마 (`--orders`): 메타 선마와 다른 순서가 특정 매치업에서 나은지
- 생존 (유효 체력)

### 새 아이템 효과를 추가할 때
`data/item_effects.json` 에 key, 수치, source, verified 를 넣고 `engine/sim.py` 에 처리 분기를 추가한다.
Data Dragon 설명문 수치가 0으로 비어 있으면 위키 수치를 쓴다.

## 리포트 규칙

`reports/YYYY-MM-DD_<champion>_<role>_<idea>.md`, 템플릿은 `reports/TEMPLATE.md`.
웹 페이지(핵심): `python3 -m engine.suggest [챔피언…]` → `web/suggestions.json` → `python3 web/build.py` → `web/dist/index.html`. 챔피언을 고르면 메타 대비 새 룬·아이템·스킬 선마 제안 카드를 보여 준다. 가독성 최우선, 특정 챔피언 예시에 치우치지 않는다.
- 스킬: `kits/<Champ>.json` 수동 킷이 우선, 없으면 `engine/autokit.py` 가 `data/abilities_meraki.txt` 로 자동 킷을 만든다(근사치).
- 메타 기준선: `data/meta_ugg_16_24.txt` (u.gg stats2 JSON, 에메랄드+ 전 지역).
판정은 반드시 다음 중 하나: **채용 추천 / 특정 매치업 한정 추천 / 재미용 / 비추천**. 매치업별로 다를 수 있다.
