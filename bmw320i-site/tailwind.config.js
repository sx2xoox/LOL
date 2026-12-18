/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    borderRadius: { none: '0', DEFAULT: '0' }, // 둥근 모서리 전면 금지
    extend: {
      colors: {
        ink: '#06070A',
        bone: '#E9EBEF',
        mute: '#7C828D',
        line: 'rgba(233,235,239,0.16)',
        m1: '#4FA8FF', // M 라이트 블루
        m2: '#24358F', // M 네이비
        m3: '#E0262F', // M 레드
      },
      fontFamily: {
        display: ['Archivo', '"Noto Sans KR"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
        sans: ['"Noto Sans KR"', 'Archivo', 'system-ui', 'sans-serif'],
      },
      transitionTimingFunction: { silk: 'cubic-bezier(0.76, 0, 0.24, 1)' },
    },
  },
  plugins: [],
}
