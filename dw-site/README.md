# [DW] Fishing Club — 마인크래프트 바다 낚시 서버 홍보 사이트

시원하고 감성적인 한낮의 바다: 수평선·하늘·구름까지 그리는 실사풍 바다 WebGL 셰이더(프레넬 반사, 태양 윤슬 길, 파문·거품) + 볼드 산세리프(Archivo)와 손글씨 포인트(Caveat / 나눔펜) + 따뜻한 햇살 조명을 받는 3D 피규어 어부 + 낚시 미니 체험.

팔레트: 코발트 `#0B253A` → 청록 `#1A5E7A`, 윤슬 `#6FE3DA`, 크림 `#FFF7EA`, 햇살 `#FFC857` (`tailwind.config.js`).

```bash
cd dw-site
npm install
npm run dev        # http://localhost:5173
npm run build && npm run preview
```

## 구조

```
dw-site/
├─ index.html                     폰트(Archivo / Caveat / Inter / Noto Sans KR / Nanum Pen Script) 로드
├─ public/
│  ├─ fisherman.glb               ← Tripo 로 생성 (없으면 노란 비옷 피규어 Fallback)
│  └─ rare_fish.glb               ← Tripo 로 생성 (없으면 동글동글 물고기 Fallback)
└─ src/
   ├─ config.js                   서버명·주소·챕터·어종 도감·낚시 타이밍 ← 여기만 고치면 됨
   ├─ App.jsx                     레이어 구성 (고정 캔버스 + 4개 챕터 + UI)
   ├─ shaders/ocean.js            실사풍 바다 GLSL (지수-사인 파동 · 프레넬 반사 · 윤슬 · 대기 안개 · 파문/거품)
   ├─ lib/
   │  ├─ fx.js                    매 프레임 공유 값 (마우스·스크롤·리플 버퍼) — React 리렌더 없음
   │  ├─ store.js                 zustand (챕터·낚시 상태·도감 기록)
   │  ├─ nav.js / rig.js / math.js / copy.js / three-utils.js
   ├─ hooks/
   │  ├─ useSmoothScroll.js       경계 없는 연속 스크롤 (Lenis 관성 + GSAP ticker, fx.progress = 스크롤/화면높이)
   │  ├─ useReveal.js             스크롤 양에 따라 글자 리빌 + 챕터 축소/확대 스크럽 (data-scrub)
   │  └─ useAssetAvailable.js     .glb 존재 확인 → GLB / Fallback 분기
   └─ components/
      ├─ canvas/                  Scene(조명·카메라·성능) · Background · Fisherman · FishingRig · RareFish
      ├─ sections/                Intro · CastCatch · Species · Join
      └─ dom/                     Header · ChapterNav · CopyButton · Cursor · Loader · SplitChars
```

## 낚시 체험 흐름 (02. CAST & CATCH)

`idle → charging(길게 누름) → casting(찌 비행) → waiting(작은 파문) → bite(흔들림) → caught | missed`

- 누른 시간 = 힘(0~100%). 힘이 셀수록 `minPower` 가 높은 희귀 어종이 풀에 들어옵니다 (`config.js` 의 `SPECIES`).
- 착수 지점의 화면 좌표가 수면 평면으로 투영돼 셰이더 리플 버퍼로 들어간다. 파문은 파장이 다른 3개의 파열이 서로 다른 속도로 퍼지는 분산 파동이라, 긴 물결이 앞서고 잔물결이 뒤따르며 하늘 반사를 일그러뜨린다. 거품은 착수 순간 중심에만 잠깐 생긴다. 찌는 매 프레임 같은 좌표로 재투영되어 리플 중심에 붙어 있다.
- 대기 중 너무 일찍 누르면 `Too early!`, 입질 후 1.3초 안에 못 누르면 놓칩니다.
- 낚은 어종은 03 도감에 기록(노란 점)됩니다.

## 3D 모델 (Tripo)

지금 들어 있는 두 모델은 Tripo `text_to_model` (HD v3.1, 2K PBR 텍스처) 로 만들고 GLB(meshopt 압축, 텍스처 1024)로 내보낸 것이다.

- fisherman.glb: "A cute chibi 3D vinyl toy figure of a young fisherman … bright yellow raincoat and a yellow bucket hat with a navy band, navy rubber boots, holding a long thin fishing rod upright in the right hand …"
- rare_fish.glb: "A cute chubby round rare sea fish, 3D vinyl toy style … iridescent aqua and coral scales with a cream belly …"

교체하는 법:

1. `public/fisherman.glb`, `public/rare_fish.glb` 를 덮어쓰고 새로고침하면 끝.
2. 크기·중심은 자동 정규화. 모델이 보는 방향은 `ASSETS.fishermanYaw` / `rareFishYaw` (사이트 기준: 어부 정면 +z, 물고기 머리 +x), 낚싯줄 시작점은 `ASSETS.fishermanRodTip` 으로 맞춘다.
3. meshopt 압축은 drei 가 번들 디코더로 바로 푼다.
4. Draco 압축 GLB 는 drei 가 gstatic CDN 의 디코더를 받는다(오프라인이면 압축 없이 내보내기).
5. 어부는 Tripo `rig_model` (biped, mixamo 본 이름) 로 리깅했다. `Fisherman.jsx` 가 RightArm/ForeArm·LeftArm·Head·Spine2 본을 모델 공간 축 기준으로 돌려서 힘 모으기(뒤로 젖힘) → 캐스팅(앞으로 휘두름) → 입질(떨림) → 낚아챔(번쩍 듦) 자세를 만든다. 고개는 마우스를 따라간다.
6. 자동 리깅이 낚싯대 정점에 팔·몸 가중치를 섞어서 대가 고무처럼 휘었다. 그래서 `three-utils.js` 의 `replaceHeldRod` 가 원래 낚싯대 삼각형을 지우고, 오른손 본에 붙는 단단한 낚싯대(나무 질감 + 네이비 볼 + 손잡이)를 새로 단다. 낚싯줄은 그 끝에서 나간다.
7. 리깅 없는 정적 모델로 바꿔도 동작한다. 그때는 몸 전체 기울기로 자세를 보여 주고 줄 시작점은 `ASSETS.fishermanRodTip` 을 쓴다.

## 스크롤

챕터 경계가 없다. 스크롤한 만큼 `fx.progress` (0~3, 소수) 가 변하고, 각 챕터 내용(`data-scrub`)은 자기 위치와의 거리 d 에 따라 매 프레임 크기·위치·투명도가 바뀐다. 1→2 로 갈 때 01 은 위로 밀리며 줄어들고 02 는 아래에서 커지며 들어온다. 바다 카메라 각도도 같은 progress 를 따라 연속으로 움직인다. 하단 내비 버튼을 누르면 해당 챕터로 부드럽게 이동한다.

## 성능 메모

- 캔버스 1개(배경 셰이더 + 3D)만 사용, `pointer-events: none`. 마우스·스크롤 값은 ref/뮤터블 객체로 전달해 React 리렌더 없음.
- 바다는 레이마칭 없이 수면 평면 교점 1번 + 파동 합(데스크톱 18개 / 모바일 11개)이라 가볍다. 픽셀보다 짧은 파장은 거리별로 꺼서 지글거림이 없다.
- 모바일: DPR 최대 1.5, 안티에일리어싱 끔, 구름 끔, 구·원기둥 분할 축소.
- `PerformanceMonitor` 가 FPS 하락 시 DPR 을 단계적으로 낮춤.
- 햇살 HDRI 는 `Lightformer` 로 직접 구성 (외부 .hdr 다운로드 없음).
- three/r3f 번들은 지연 로드 → 첫 화면(타이포·로더)은 react + gsap/lenis 만으로 뜸.
- `prefers-reduced-motion` 존중.

## 다음 단계 후보

- 어종별 GLB (`SPECIES[i].model`) 와 낚시 성공 사운드(앰비언트 물소리)
- 서버 상태 API 연동 (접속자 수) — 04 섹션 `FACTS`
- OG 이미지·파비콘
