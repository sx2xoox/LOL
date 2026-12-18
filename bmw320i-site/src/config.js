// ─────────────────────────────────────────────────────────────
//  문구·제원·카메라 컷은 여기서만 고치면 된다.
// ─────────────────────────────────────────────────────────────
const BASE = import.meta.env.BASE_URL

export const MODEL_URL = import.meta.env.VITE_CAR_URL || `${BASE}models/bmw_320i.glb`

// 모델은 앞이 +x 로 나온다(Tripo text_to_model). 길이를 실제 차 길이(m)로 맞춘다.
export const CAR = { length: 4.72 }

export const CHAPTERS = [
  { no: '01', label: 'INTRO', title: 'THE NEW 320i' },
  { no: '02', label: 'M SPORT DYNAMICS', title: 'M SPORT DYNAMICS' },
  { no: '03', label: 'POWERTRAIN & COCKPIT', title: 'POWERTRAIN & COCKPIT' },
  { no: '04', label: 'SIGNATURE LIGHT & CONFIG', title: 'SIGNATURE LIGHT' },
]

// 카메라 컷: 차 중심을 도는 구면 좌표.
//  az = 수평 각(0 = 정면 +x, 90 = 운전석 반대쪽 측면 +z, 180 = 후면), el = 올려본 각, r = 거리(m)
//  target = 바라보는 점(m), fov = 화각. 챕터가 바뀌면 이 값들을 보간해서 차 주변을 실제로 돈다.
//  m = 세로 화면(모바일) 보정: r 거리 배수, tx·ty·tz 타깃 이동(ty 가 음수면 차가 화면 위로), az·el 을 주면 각도도 바꿈
export const SHOTS = [
  { az: 36, el: 2.5, r: 9.4, target: [0.1, 0.72, 0], fov: 30, m: { r: 2.55, ty: -0.95 } }, // 01 전면 3/4 로우앵글 풀샷
  { az: 88, el: 5, r: 3.4, target: [2.0, 0.55, 0.85], fov: 34, m: { r: 2.0, ty: 0.55 } }, // 02 앞바퀴·측면 캐릭터 라인
  // 03: 차를 화면 위·오른쪽으로 보내고(타깃을 카메라 쪽·왼쪽으로 이동) 아래 여백에 스펙 4개를 둔다
  { az: 112, el: 60, r: 10.8, target: [-1.05, 0.15, 0.4], fov: 32, m: { az: 100, el: 64, r: 2.1, tx: 0.86, ty: 0, tz: 0.68 } }, // 03 루프 위 탑다운
  { az: 203, el: 9, r: 3.3, target: [-2.05, 0.98, -1.05], fov: 34, m: { r: 2.1, ty: -0.85 } }, // 04 테일램프 클로즈업
]

export const PAINTS = [
  { id: 'sapphire', name: 'BLACK SAPPHIRE', ko: '블랙 사파이어', hex: '#0D1424', swatch: '#0f1626', recolor: 0 },
  { id: 'white', name: 'ALPINE WHITE', ko: '알파인 화이트', hex: '#E9EAE8', swatch: '#E9EAE8', recolor: 1 },
  { id: 'grey', name: 'BROOKLYN GREY', ko: '브루클린 그레이', hex: '#7F868C', swatch: '#8D9399', recolor: 1 },
]

// 02 제원 (19인치 휠·타이어 규격은 출시 사양마다 다를 수 있으니 확인 후 수정)
export const DYNAMICS = [
  ['WHEELS', '19" M LIGHT-ALLOY, BICOLOR'],
  ['TYRES', 'F 225/40 R19 · R 255/35 R19'],
  ['CHASSIS', 'M SPORT SUSPENSION'],
  ['AERO', 'M AERODYNAMIC PACKAGE'],
  ['WHEELBASE', '2,851 MM'],
]

// 03 파워트레인
export const POWER = [
  { k: 'ENGINE', v: 'B48', unit: '2.0L TwinPower Turbo', ko: '직렬 4기통 터보' },
  { k: 'MAX POWER', v: '184', unit: 'PS', ko: '최고 출력' },
  { k: 'MAX TORQUE', v: '30.6', unit: 'kg·m', ko: '최대 토크' },
  { k: 'TRANSMISSION', v: '8', unit: '-Speed Steptronic', ko: '8단 스텝트로닉' },
]
