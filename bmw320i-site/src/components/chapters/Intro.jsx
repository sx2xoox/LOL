import { Kicker, Line } from './Chapters'

export function Intro() {
  return (
    <>
      <div className="absolute bottom-[132px] left-5 max-w-[calc(100vw-40px)] md:bottom-[150px] md:left-10 md:max-w-[440px]">
        <Kicker no="01">The New 320i</Kicker>
        <h1 className="mt-5 font-sans text-[clamp(1.6rem,3vw,2.6rem)] font-bold leading-[1.18] tracking-[-0.03em] text-bone">
          <Line>더 날카로운 눈매,</Line>
          <Line>더 낮게 깔린 자세.</Line>
        </h1>
        <p data-fade className="mt-5 max-w-[34ch] text-[13px] leading-[1.8] text-bone/60">
          L자형 LED 헤드라이트와 M 에어로다이내믹 범퍼. 새로운 3시리즈가 어둠 속에서 윤곽을 드러낸다.
        </p>
      </div>

      {/* 스크롤 힌트 */}
      <div data-fade className="absolute bottom-6 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-3 md:bottom-8 md:flex">
        <span className="label">Scroll</span>
        <span className="relative block h-10 w-px overflow-hidden bg-line">
          <span className="absolute inset-x-0 top-0 h-1/2 animate-[drop_1.8s_cubic-bezier(0.76,0,0.24,1)_infinite] bg-bone" />
        </span>
      </div>
    </>
  )
}
