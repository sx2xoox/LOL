import { useRef } from 'react'
import { SERVER } from '../../config'
import { nav } from '../../lib/nav'
import { useReveal } from '../../hooks/useReveal'
import { SplitChars } from '../dom/SplitChars'

export function Intro() {
  const ref = useRef()
  useReveal(ref)

  return (
    <section
      ref={ref}
      id="intro"
      data-chapter="0"
      className="relative h-[100svh]"
    >
      <div data-scrub className="absolute inset-0 flex flex-col items-center justify-center px-6">
      <p data-reveal="fade" className="label mb-5 text-center md:mb-7">
        {SERVER.tag} <span className="mx-2 text-sun">●</span> Minecraft Fishing Server
      </p>

      <h1 className="relative text-center font-display text-[clamp(3.2rem,11vw,10.5rem)] font-black uppercase leading-[0.86] text-cream">
        <SplitChars text={SERVER.headline[0]} />
        <br />
        <SplitChars text={SERVER.headline[1]} />
        {/* 손글씨 포인트 */}
        <span
          data-reveal="fade"
          className="absolute -bottom-[0.55em] right-[2%] block -rotate-6 font-hand text-[clamp(1.6rem,3.2vw,2.8rem)] font-bold normal-case leading-none tracking-normal text-sun"
        >
          {SERVER.handnote}
        </span>
      </h1>

      <p
        data-reveal="fade"
        className="mt-16 max-w-[20rem] text-center text-[14px] leading-relaxed text-cream/80 md:absolute md:bottom-28 md:left-10 md:mt-0 md:text-left md:text-[15px]"
      >
        햇살 부서지는 바다 위로, 오늘은 뭐가 잡힐까?
        <br />
        <span className="text-cream/55">마인크래프트 바다 낚시 서버 {SERVER.tag}</span>
      </p>

      {/* 히어로 CTA: 낚시 체험으로 바로 */}
      <button
        type="button"
        data-reveal="fade"
        onClick={() => nav.goTo(1)}
        className="group absolute bottom-20 right-6 flex items-center gap-3 md:bottom-28 md:right-10"
      >
        <span className="hidden font-display text-sm font-bold uppercase tracking-[0.06em] text-cream transition-colors group-hover:text-sun md:inline">
          Cast a line
        </span>
        <span aria-label="Cast a line" className="flex h-11 w-11 animate-bob items-center justify-center rounded-full bg-sun text-deep transition-transform duration-500 ease-pop group-hover:scale-110 md:h-12 md:w-12">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 5v14M6 13l6 6 6-6" />
          </svg>
        </span>
      </button>
      </div>
    </section>
  )
}
