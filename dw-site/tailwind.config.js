/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        abyss: '#0D0F12',
        ivory: '#F4EFE6',
        champagne: '#C8B288',
      },
      fontFamily: {
        serif: ['"Cormorant Garamond"', '"Times New Roman"', 'serif'],
        sans: ['Inter', '"Pretendard"', 'system-ui', 'sans-serif'],
      },
      letterSpacing: {
        label: '0.32em',
      },
      keyframes: {
        bite: {
          '0%, 100%': { transform: 'translate3d(0,0,0)' },
          '20%': { transform: 'translate3d(-3px,1px,0)' },
          '40%': { transform: 'translate3d(3px,-1px,0)' },
          '60%': { transform: 'translate3d(-2px,0,0)' },
          '80%': { transform: 'translate3d(2px,1px,0)' },
        },
      },
      animation: {
        bite: 'bite 0.32s linear infinite',
      },
      transitionTimingFunction: {
        silk: 'cubic-bezier(0.76, 0, 0.24, 1)',
      },
    },
  },
  plugins: [],
}
