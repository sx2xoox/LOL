# 뉴메타 연구소 (LoL New Meta Lab)

리그오브레전드에서 **남들이 상상하지 못한, 그런데 실제로 쓸 만한 빌드**를 찾고 기존 메타와 숫자로 비교하는 곳입니다.
Claude Code가 메타를 조사하고(통계 사이트·유튜브·위키), 이 저장소의 시뮬레이터로 빌드를 계산하고, 판정 리포트를 씁니다.

첫 리포트: [베인 탑 · 죽음불꽃 손길 + 라일라이 빌드는 정말 카운터를 파훼하나?](reports/2026-12-15_vayne_top_rylai.md)

브라우저용 화면: `python3 web/build.py` 로 `web/dist/index.html` 생성 (파이썬 엔진과 같은 계산, `node web/check.mjs` 로 대조).

## 이렇게 씁니다 (Claude Code)

```
/newmeta 베인 탑 라일라이
/newmeta 가렌 탑 "vs 티모"
/compare builds/vayne_top.json malphite_armor meta_onhit,found_magic_onhit 3,4
```

`/newmeta` 는 데이터 갱신 → 메타·카운터 조사 → 스킬 모델 확인 → 조합 탐색 → 단계별 비교 → `reports/` 에 리포트 저장까지 진행합니다.
작업 규칙은 [CLAUDE.md](CLAUDE.md), 시뮬레이션 가정과 한계는 [docs/MODEL.md](docs/MODEL.md) 에 있습니다.

## 직접 돌려보기 (Python 3.10+, 추가 설치 없음)

```bash
python3 scripts/fetch_ddragon.py      # 최신 패치 데이터 받기 (data/snapshot/<버전>/)
python3 -m engine compare builds/vayne_top.json --target malphite_armor --stages 2,3,4 --breakdown
python3 -m engine explore builds/vayne_top.json --target olaf_bruiser --stage 3 --min-novelty 1
python3 -m unittest discover -s tests
```

## 구조

| 경로 | 내용 |
|---|---|
| `engine/` | 스탯 계산, 0.01초 단위 교전 시뮬레이터, 조합 탐색기, 명령줄 도구 |
| `engine/kits/` | 챔피언 스킬 모델 (현재 베인) |
| `data/snapshot/<패치>/` | Data Dragon 정규화 데이터 |
| `data/item_effects.json` | 아이템 고유 효과 수치 (위키 출처, 검증 여부) |
| `builds/` | 챔피언·라인별 메타 빌드 / 실험 빌드 / 탐색 풀 |
| `targets/` | 상대 챔피언과 아이템 순서 |
| `reports/` | 분석 리포트 |

## 지금 할 수 있는 것과 없는 것
- 됨: 단계별 처치 시간, 5초 피해, 골드 효율, 둔화 가동률, 카이팅 여유, 유효체력 비교 / 수천 개 조합 자동 탐색
- 아직 안 됨: 치명적 속도·죽음불꽃 손길 외 룬, 상대 스킬과 돌진기, 베인 외 챔피언 스킬 (Claude Code가 `/newmeta` 중에 위키 수치로 추가)
