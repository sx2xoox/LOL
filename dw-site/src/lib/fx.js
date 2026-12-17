// 매 프레임 읽고 쓰는 런타임 값. React 리렌더 없이 캔버스와 DOM 이 공유합니다.

export const MAX_RIPPLES = 8

export const fx = {
  // 정규화 포인터 (0..1, 좌하단 원점 = 셰이더 uv 와 동일)
  mouse: { x: 0.5, y: 0.5 },
  // 화면 높이 단위 스크롤 진행도 (0 = 01 INTRO, 3 = 04 JOIN)
  progress: 0,
  // 셰이더 시계 (캔버스가 매 프레임 갱신)
  now: 0,
  // 낚시
  power: 0, // 0..1 모은 힘
  castUv: { x: 0.7, y: 0.4 }, // 찌 착수 지점 (화면 uv)
  castStart: 0, // 찌를 던진 시각 (fx.now 기준)
  biteStart: -10,
  catchStart: -10,
  // 리플 링버퍼: [x, y, startTime, strength] × MAX_RIPPLES
  ripples: new Float32Array(MAX_RIPPLES * 4).fill(-100),
  rippleCursor: 0,
  isMobile: false,
  reducedMotion: false,
}

export function addRipple(x, y, strength = 1) {
  const i = fx.rippleCursor * 4
  fx.ripples[i] = x
  fx.ripples[i + 1] = y
  fx.ripples[i + 2] = fx.now
  fx.ripples[i + 3] = strength
  fx.rippleCursor = (fx.rippleCursor + 1) % MAX_RIPPLES
}

if (typeof window !== 'undefined') {
  fx.isMobile =
    window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768
  fx.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
