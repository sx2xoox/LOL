import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1800,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('preload-helper')) return 'react'
          if (!id.includes('node_modules')) return
          if (/[\\/](react|react-dom|scheduler|zustand)[\\/]/.test(id)) return 'react'
          if (/[\\/]gsap[\\/]/.test(id)) return 'motion'
          if (/[\\/]three[\\/]/.test(id)) return 'three'
          if (/postprocessing/.test(id)) return 'post'
          return 'r3f'
        },
      },
    },
  },
})
