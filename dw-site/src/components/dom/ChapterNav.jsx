import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { CHAPTERS } from '../../config'
import { fx } from '../../lib/fx'
import { nav } from '../../lib/nav'
import { useStore } from '../../lib/store'

// 하단 고정 챕터 인디케이터: 클릭 한 번으로 점프 + 햇살색 진행선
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
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between px-5 pb-5 md:px-10 md:pb-7"
    >
      <span className="label hidden w-40 md:block">
        {chapter < CHAPTERS.length - 1 ? 'Scroll ↓' : 'See you!'}
      </span>

      <div className="pointer-events-auto relative mx-auto flex items-center gap-1 overflow-hidden rounded-full border border-cream/15 bg-deep/40 p-1 md:gap-1.5 md:backdrop-blur-md">
        {CHAPTERS.map((c, i) => {
          const active = i === chapter
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => nav.goTo(i)}
              aria-current={active ? 'step' : undefined}
              className={`group flex items-center gap-2 rounded-full px-3 py-1.5 transition-colors duration-500 md:px-4 ${
                active ? 'bg-cream text-deep' : 'text-cream/70 hover:text-cream'
              }`}
            >
              <span className="font-display text-[12px] font-black">{c.no}</span>
              <span
                className={`overflow-hidden whitespace-nowrap font-display text-[12px] font-bold transition-all duration-700 ease-silk ${
                  active ? 'max-w-[9rem] opacity-100' : 'max-w-0 opacity-0 md:max-w-[9rem] md:opacity-80'
                }`}
              >
                {c.label}
              </span>
            </button>
          )
        })}
        <span className="absolute inset-x-4 bottom-0 h-0.5 rounded-full bg-cream/10">
          <span ref={bar} className="block h-full origin-left rounded-full bg-sun" style={{ transform: 'scaleX(0)' }} />
        </span>
      </div>

      <span className="hidden w-40 text-right font-display text-sm font-bold text-cream/70 md:block">
        <span className="text-sun">{CHAPTERS[chapter].no}</span> / {CHAPTERS[CHAPTERS.length - 1].no}
      </span>
    </nav>
  )
}
