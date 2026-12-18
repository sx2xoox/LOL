import { useStore } from '../../lib/store'
import { nav } from '../../lib/fx'
import { CHAPTERS } from '../../config'

// 하단 고정 챕터 인디케이터 01 — 04 (클릭 점프)
export function ChapterIndicator() {
  const chapter = useStore((s) => s.chapter)
  const ready = useStore((s) => s.ready)
  return (
    <nav
      aria-label="챕터"
      className={`fixed bottom-0 left-0 z-30 px-5 pb-5 transition-opacity duration-700 md:px-10 md:pb-8 ${ready ? 'opacity-100' : 'opacity-0'}`}
    >
      <div className="label mb-3 hidden h-3 text-bone/70 md:block">{CHAPTERS[chapter].label}</div>
      <ol className="flex items-center">
        {CHAPTERS.map((c, i) => (
          <li key={c.no} className="flex items-center">
            {i > 0 && <span aria-hidden className={`mx-2 h-px w-5 md:mx-3 md:w-10 ${i <= chapter ? 'bg-bone/50' : 'bg-line'}`} />}
            <button
              onClick={() => nav.goTo(i)}
              aria-current={i === chapter ? 'step' : undefined}
              aria-label={`${c.no} ${c.label}`}
              className={`relative py-2 font-mono text-[11px] tracking-[0.18em] transition-colors duration-500 ${
                i === chapter ? 'text-bone' : 'text-mute hover:text-bone/80'
              }`}
            >
              {c.no}
              <span
                aria-hidden
                className={`absolute -bottom-px left-0 h-px bg-m1 transition-all duration-[1400ms] ease-silk ${i === chapter ? 'w-full' : 'w-0'}`}
              />
            </button>
          </li>
        ))}
      </ol>
    </nav>
  )
}
