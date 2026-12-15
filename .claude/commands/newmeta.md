---
description: 챔피언/라인/아이디어를 받아 뉴메타 빌드를 조사·시뮬레이션·판정하는 리포트를 만든다
argument-hint: <챔피언> <라인> [아이디어나 상대, 예: "라일라이 베인" "vs 말파이트"]
---

입력: $ARGUMENTS

CLAUDE.md 의 원칙을 따르고, 아래 순서로 진행한다. 각 단계 결과는 마지막 리포트에 들어간다.

1. **데이터 갱신**: `python3 scripts/fetch_ddragon.py` 실행. 실패하면 최신 `data/snapshot/` 사용 사실을 기록.
2. **메타 조사** (WebSearch / WebFetch):
   - u.gg, lolalytics, op.gg, metasrc 에서 이 챔피언·라인의 현재 패치 주류 빌드, 승률·픽률, 카운터 상위 5개.
   - 유튜브·커뮤니티에서 화제가 된 비주류 빌드("<챔피언> <아이템> 빌드", "<champion> <item> build", OTP 장인 영상) 검색.
     입력에 아이디어가 있으면 그 원본(영상·게시글)을 먼저 찾는다. 못 찾으면 못 찾았다고 적는다.
3. **스킬 모델 확인**: `engine/kits/` 에 챔피언이 없으면 위키 수치로 추가(피해 분류 포함) + 테스트 추가.
4. **상대 정의**: 카운터 상위 2~3명을 `targets/` 에 추가(그 챔피언의 일반적인 아이템 순서 조사).
5. **빌드 정의**: 메타 빌드 1~2개 + 아이디어 빌드 + 시너지 사냥으로 떠올린 변형을 `builds/<champ>_<role>.json` 에 추가.
6. **탐색**: 각 상대별로 `python3 -m engine explore ... --stage 3 --min-novelty 1` 와 `--stage 4 --objective ttk` 실행, 상위 조합 중 사람이 납득할 만한 것을 빌드 파일에 `found_*` 로 추가.
7. **비교**: `python3 -m engine compare ... --stages 2,3,4,5 --breakdown` 를 상대별로 실행. 불확실한 상호작용은 옵션(`--rylai-item-dot`, `--no-r`)을 바꿔 민감도 확인.
8. **리포트 작성**: `reports/TEMPLATE.md` 형식으로 `reports/` 에 저장. 표는 엔진 출력을 그대로 붙이고, 해석은 따로 쓴다.
   모델에 없는 요소(상대 스킬, 군중 제어 면역, 돌진기, 룬 핵심)를 "모델 밖 요인"으로 반드시 정리한다.
9. 테스트(`python3 -m unittest discover -s tests`)가 통과하는지 확인한다.
