import { create } from 'zustand'

export const useStore = create((set) => ({
  chapter: 0,
  ready: false, // 모델 로드 완료
  progress: 0, // 로딩 %
  paint: 'sapphire',
  lights: true,
  mode: 'model', // 'model' | 'particle'
  setChapter: (chapter) => set({ chapter }),
  setReady: () => set({ ready: true }),
  setProgress: (progress) => set({ progress }),
  setPaint: (paint) => set({ paint }),
  toggleLights: () => set((s) => ({ lights: !s.lights })),
  setLights: (lights) => set({ lights }),
  setMode: (mode) => set({ mode }),
}))
