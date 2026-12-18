# THE NEW 320i — M Sport (G20 LCI) 3D 쇼케이스 (콘셉트)

어두운 스튜디오에 세운 320i 를 휠 한 번에 한 챕터씩 카메라가 돌며 보여 주는 인터랙티브 페이지.
개인 콘셉트 작업이며 BMW 공식 사이트가 아니다(04 챕터 하단에 표기).

```bash
cd bmw320i-site
npm install
npm run dev        # http://localhost:5173  (?lite 를 붙이면 모바일 품질로 확인)
npm run build && npm run preview
```

스택: React 18 · Tailwind 3 · three 0.170 · @react-three/fiber 8 · drei 9 · @react-three/postprocessing 2 · GSAP · zustand

## 3D 모델 (Tripo)

`public/models/bmw_320i.glb` 는 Tripo `text_to_model` (HD v3.1, PBR, 면 20만 제한) 로 만들고 GLB(meshopt, 텍스처 2048)로 내보낸 것이다. 프롬프트:

> A hyper-realistic 3D render of a modern sleek black-sapphire luxury sports sedan inspired by BMW 320i G20 LCI M Sport, sharp L-shaped LED headlights, gloss black kidney grille, M aerodynamic front bumper, 19-inch bicolor alloy wheels, metallic car paint with studio reflections, isolated clean dark background

- 크기·위치 자동 정렬 (`src/lib/carAsset.js`): 바운딩 박스로 길이를 4.72 m 로 맞추고, x·z 중심을 원점, 바닥(min y)을 y = 0 에 둔다. 모델 앞은 +x.
- 메쉬 1개 + 텍스처 1장이라 부품이 나뉘어 있지 않다. 그래서 `src/lib/carMaterial.js` 셰이더가 텍스처 색과 모델 좌표로 영역을 가른다.
  - 도장면: 블랙 사파이어는 텍스처에서 유일하게 파란 기가 있는 픽셀 → 이 부분만 재도색 + 클리어코트. 유리·타이어·그릴은 무채색이라 그대로 남는다.
  - 헤드램프(DRL): 앞면·바깥쪽·밝은 무채색 픽셀 → 발광. 테일램프: 뒷면·붉은 픽셀 → 발광. 범위는 `LAMP` 상수.
  - 등장/퇴장: 앞에서 뒤로 쓸고 지나가는 노이즈 디졸브, 경계는 M 블루로 빛난다.
- 다른 GLB 로 바꾸면 크기는 자동으로 맞지만, 도장 마스크(파란 픽셀)와 램프 범위는 모델에 맞게 다시 잡아야 한다.

## 구조

```
src/
├─ config.js                 챕터·카메라 컷(SHOTS)·컬러·제원  ← 문구/수치/카메라는 여기서
├─ lib/  store(zustand) · fx(매 프레임 공유 값) · carAsset(모델 정렬·표면 샘플·단면 프로파일) · carMaterial(도장·램프·디졸브 셰이더)
├─ hooks/useChapterNav.js    휠 1회 = 챕터 1개(트랙패드 관성 1회 소비) · 스와이프 · ↑↓/PageUp/Down/Space/Home/End · 커서 위치
├─ components/canvas/
│  ├─ Studio       #06070A 스튜디오, MeshReflectorMaterial 광택 바닥, 라이트 블레이드, 환경 라이트포머, 커서 스포트라이트
│  ├─ Car          차체 + 접지 그림자 + 헤드램프 스포트라이트, 컬러/라이트/모드 전환
│  ├─ Particles    GPGPU 파티클 (아래)
│  ├─ AeroFlow     차 단면을 따라 흐르는 1px 기류선
│  ├─ CameraRig    컷 사이를 구면 좌표로 보간 → 차 주위를 실제로 돌며 줌인
│  ├─ BackdropTitle 01 의 "320i" / "THE 3." 를 차 뒤 3D 공간에 세움 (바닥에 비침)
│  └─ Effects      Bloom(밝기 1 초과만) → ACES → Vignette → Noise
├─ components/chapters/      01 Intro · 02 Dynamics · 03 Powertrain · 04 Config
└─ components/dom/           Header · ChapterIndicator(01—04) · ModeToggle(Model/Particle) · Loader
```

## 파티클

- 모델 표면을 `MeshSurfaceSampler` 로 샘플링(데스크톱 50,176개 / 모바일 16,384개)하고, 샘플 위치의 텍스처 색으로 은빛·M 블루 입자 색을 정한다.
- 위치·속도를 GPU 텍스처(GPUComputationRenderer)로 매 프레임 적분한다.
  - 스프링: 각 입자를 표면 목표점으로 당긴다 → 커서가 지나가면 '착' 달라붙으며 복원.
  - 커서: 마우스 광선에서 반경 안의 입자를 바깥 + 뒤(바람 방향)로 밀어낸다. 흩어진 입자는 속도만큼 파랗게 밝아져 Bloom 을 받는다.
  - 첫 로딩: 넓게 흩어진 입자가 시간차를 두고 모여 실루엣을 만들고, 그 뒤 차체가 앞에서부터 드러난다.
- MODEL 모드에서는 파티클을 완전히 숨긴다(첫 로딩 집결 뒤 차체가 드러나면서 사라짐, 렌더·시뮬레이션도 멈춤). 도장 광택만 남는다.
- PARTICLE 모드: 차체가 디졸브로 사라지고 입자가 크고 밝게 나타난다(우측 하단 토글 · 04 패널).

## 챕터

| | 카메라 | 내용 |
|---|---|---|
| 01 INTRO | 전면 3/4 로우앵글 풀샷 | 차 뒤 3D 타이틀 "320i" / "THE 3." |
| 02 M SPORT DYNAMICS | 앞바퀴·측면 캐릭터 라인 줌인 | 우측 1px 실선 제원표 (모노스페이스) |
| 03 POWERTRAIN & COCKPIT | 루프 위 탑다운 | B48 2.0L TwinPower Turbo / 184 PS / 30.6 kg·m / 8-Speed Steptronic |
| 04 SIGNATURE LIGHT & CONFIG | 테일램프 클로즈업 | 외장 컬러 3종 · LIGHTS ON/OFF · 파티클 모드 |

UI 는 둥근 모서리를 Tailwind 설정에서 아예 막았다(`borderRadius` 전부 0). 1px 선, 모노스페이스, M 트라이컬러는 헤더의 작은 띠와 활성 표시선에만 쓴다.
모든 챕터는 같은 100svh 무대 위에 겹쳐 있고 활성 챕터만 보이므로(visibility) 다른 챕터 글자가 삐져나오지 않는다.

## 확인 필요

- 02 의 타이어 규격(F 225/40 R19 · R 255/35 R19)과 휠베이스(2,851 mm)는 일반적인 G20 M 스포츠 19인치 사양 기준이다. 국내 출시 사양과 다르면 `config.js` 에서 고친다.
- 03 수치(184 PS · 30.6 kg·m)는 요청서 값 그대로다.

## 성능

- 캔버스 1개. 모바일(터치 또는 폭 768 미만): DPR ≤ 1.5, 파티클 1/3, 반사 해상도 512, 환경맵 1회만 굽기, 기류선 절반, 멀티샘플링 끔.
- `PerformanceMonitor` 가 프레임이 떨어지면 DPR 을 낮춘다. 파티클 시뮬레이션은 프레임이 길어지면 서브스텝으로 나눠 실시간을 따라간다.
- three/r3f 는 지연 로드 → 로더(타이포·1px 진행선)가 먼저 뜬다.
