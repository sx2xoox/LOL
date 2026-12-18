// 매 프레임 공유 값 — React 리렌더 없이 캔버스와 DOM 이 같이 읽는다
export const fx = {
  mouse: { x: 0, y: 0 }, // NDC (-1~1)
  smooth: { x: 0, y: 0 },
  pointerActive: false, // 커서가 화면 안에 있고 최근에 움직였는가 / 터치 중인가
  lastMove: 0,
  isTouch: typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches,
  // ?lite → 모바일 품질로 강제 (저사양 확인용)
  isMobile:
    typeof window !== 'undefined' &&
    (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768 || new URLSearchParams(location.search).has('lite')),
  reducedMotion: typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  introStart: -1, // 파티클 집결 시작 시각 (clock 초)
}

export const nav = { goTo: () => {} }
