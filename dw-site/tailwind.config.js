/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        deep: '#0B253A', // 깊은 코발트
        sea: '#1A5E7A', // 청록 바다
        aqua: '#6FE3DA', // 윤슬·거품 하이라이트
        cream: '#FFF7EA', // 텍스트
        sun: '#FFC857', // 햇살 포인트
        coral: '#FF7A59',
      },
      fontFamily: {
        display: ['Archivo', '"Noto Sans KR"', 'system-ui', 'sans-serif'],
        sans: ['Inter', '"Noto Sans KR"', '"Apple SD Gothic Neo"', 'system-ui', 'sans-serif'],
        hand: ['Caveat', '"Nanum Pen Script"', 'cursive'],
      },
      keyframes: {
        bite: {
          '0%, 100%': { transform: 'translate3d(0,0,0) rotate(0deg)' },
          '25%': { transform: 'translate3d(-3px,1px,0) rotate(-1deg)' },
          '50%': { transform: 'translate3d(3px,-1px,0) rotate(1deg)' },
          '75%': { transform: 'translate3d(-2px,0,0) rotate(-0.5deg)' },
        },
        bob: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-6px)' },
        },
      },
      animation: {
        bite: 'bite 0.28s linear infinite',
        bob: 'bob 2.6s ease-in-out infinite',
      },
      transitionTimingFunction: {
        silk: 'cubic-bezier(0.76, 0, 0.24, 1)',
        pop: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
      },
    },
  },
  plugins: [],
}
