import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { CHAPTERS } from '../../config'
import { fx } from '../../lib/fx'
import { nav } from '../../lib/nav'
import { useStore } from '../../lib/store'

// 하단 고정 챕터 인디케이터: 클릭 한 번으로 점프 + 얇은 골드 진행선
export function ChapterNav() {
  const chapter = useStore((s) => s.chapter)
  const bar = useRef()

  useEffect(() => {
    const tick = () => {
      if (bar.current)
        bar.current.style.transform = `scaleX(${Math.min(1, fx.progress / (CHAPTERS.length - 1))})`
    }
    gsap.ticker.add(tick)
    return () => gsap.ticker.remove(tick)
  }, [])

  return (
    <nav
      aria-label="챕터"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between px-5 pb-5 md:px-10 md:pb-8"
    >
      <span className="label hidden w-40 md:block">
        {chapter < CHAPTERS.length - 1 ? '(Scroll)' : '(Fin)'}
      </span>

      <div className="pointer-events-auto relative mx-auto flex items-center gap-4 md:gap-9">
        {CHAPTERS.map((c, i) => {
          const active = i === chapter
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => nav.goTo(i)}
              aria-current={active ? 'step' : undefined}
              className="group flex items-baseline gap-2 py-2"
            >
              <span
                className={`font-serif text-sm italic transition-colors duration-500 ${
                  active ? 'text-champagne' : 'text-ivory/40 group-hover:text-ivory/90'
                }`}
              >
                {c.no}
              </span>
              <span
                className={`label overflow-hidden whitespace-nowrap transition-all duration-700 ease-silk ${
                  active
                    ? 'max-w-[9rem] text-ivory/90 opacity-100'
                    : 'max-w-0 opacity-0 md:max-w-[9rem] md:opacity-50 md:group-hover:opacity-90'
                }`}
              >
                {c.label}
              </span>
            </button>
          )
        })}
        <span className="absolute inset-x-0 -bottom-px h-px bg-ivory/10">
          <span ref={bar} className="block h-full origin-left bg-champagne" style={{ transform: 'scaleX(0)' }} />
        </span>
      </div>

      <span className="label hidden w-40 text-right md:block">
        <span className="text-ivory/90">{CHAPTERS[chapter].no}</span> / {CHAPTERS[CHAPTERS.length - 1].no}
      </span>
    </nav>
  )
}
