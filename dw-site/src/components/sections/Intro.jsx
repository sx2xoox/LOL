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
      className="relative flex h-[100svh] flex-col items-center justify-center overflow-hidden px-6"
    >
      <p data-reveal="fade" className="label mb-6 text-center md:mb-8">
        Minecraft Fishing Server <span className="mx-2 text-champagne">·</span> {SERVER.tag}
      </p>

      <h1 className="text-center font-serif text-[clamp(5.2rem,17vw,15.5rem)] font-light italic leading-[0.86] tracking-[-0.025em] text-ivory">
        <SplitChars text={SERVER.title} />
      </h1>

      <span data-reveal="line" className="mt-8 block h-px w-16 bg-champagne/70 md:mt-10" />

      <p
        data-reveal="fade"
        className="mt-6 max-w-[19rem] text-center text-[12px] font-light leading-relaxed tracking-[0.08em] text-ivory/60 md:absolute md:bottom-28 md:left-10 md:mt-0 md:text-left md:text-[13px]"
      >
        수면 아래, 아직 아무도 이름 붙이지 못한 것들.
        <br />
        <span className="text-ivory/40">Eaux profondes — depuis MMXXVI</span>
      </p>

      {/* 히어로 CTA: 낚시 체험으로 바로 */}
      <button
        type="button"
        data-reveal="fade"
        onClick={() => nav.goTo(1)}
        className="group absolute bottom-20 left-6 flex items-center gap-4 md:bottom-28 md:left-auto md:right-10 md:flex-row-reverse"
      >
        <span className="relative flex h-10 w-10 md:h-12 md:w-12 items-center justify-center rounded-full border border-ivory/20 transition-colors duration-500 group-hover:border-champagne">
          <span className="h-1 w-1 rounded-full bg-champagne transition-transform duration-500 group-hover:scale-[3]" />
        </span>
        <span className="label transition-colors duration-500 group-hover:text-champagne">Cast a line</span>
      </button>
    </section>
  )
}
