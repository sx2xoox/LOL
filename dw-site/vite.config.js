import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: './', // 하위 경로(GitHub Pages 등)에 올려도 동작하도록 상대 경로
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        // three / r3f 를 별도 청크로 분리해 첫 페인트(타이포)를 빠르게
        manualChunks(id) {
          if (id.includes('preload-helper')) return 'react' // 지연 로드 헬퍼는 초기 청크에
          if (!id.includes('node_modules')) return
          if (/[\\/](react|react-dom|scheduler|zustand)[\\/]/.test(id)) return 'react'
          if (/[\\/](gsap|lenis)[\\/]/.test(id)) return 'motion'
          if (/[\\/]three[\\/]/.test(id)) return 'three'
          if (/@react-three|three-|troika|meshline|maath|stats|camera-controls|suspend-react|its-fine|detect-gpu|hls|tunnel-rat|glsl/.test(id)) return 'r3f'
          return 'vendor'
        },
      },
    },
  },
})
