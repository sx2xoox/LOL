import { create } from 'zustand'

// React 가 다시 그려야 하는 "드물게 바뀌는" 상태만 여기 둡니다.
// 마우스·스크롤처럼 매 프레임 바뀌는 값은 fx.js (변경 가능한 객체) 에 둡니다.
export const useStore = create((set) => ({
  chapter: 0,
  setChapter: (chapter) => set({ chapter }),

  // 낚시 상태: idle → charging → casting → waiting → bite → caught | missed | early
  phase: 'idle',
  setPhase: (phase) => set({ phase }),
  catchIndex: -1, // 이번에 낚인 어종 (SPECIES 인덱스)
  setCatch: (catchIndex) => set({ catchIndex }),

  discovered: [], // 도감에 기록된 어종 인덱스
  discover: (i) =>
    set((s) => (s.discovered.includes(i) ? s : { discovered: [...s.discovered, i] })),

  showcase: 0, // 03 섹션에서 고른 어종
  setShowcase: (showcase) => set({ showcase }),

  // 3D 에셋 로딩 진행률 (Scene 안의 ProgressBridge 가 채움)
  load: { progress: 0, active: true, sceneMounted: false },
  setLoad: (load) => set((s) => ({ load: { ...s.load, ...load } })),

  ready: false,
  setReady: (ready) => set({ ready }),
}))
