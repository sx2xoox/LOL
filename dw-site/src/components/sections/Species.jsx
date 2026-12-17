import { useRef } from 'react'
import { SPECIES } from '../../config'
import { useStore } from '../../lib/store'
import { useReveal } from '../../hooks/useReveal'
import { SplitChars } from '../dom/SplitChars'

const RARITY_COLOR = {
  Rare: 'border-aqua/60 text-aqua',
  Epic: 'border-coral/70 text-coral',
  Mythic: 'border-sun/70 text-sun',
  Unknown: 'border-cream/40 text-cream/70',
}

export function Species() {
  const ref = useRef()
  useReveal(ref)
  const showcase = useStore((s) => s.showcase)
  const setShowcase = useStore((s) => s.setShowcase)
  const discovered = useStore((s) => s.discovered)
  const sp = SPECIES[showcase]

  return (
    <section
      ref={ref}
      id="species"
      data-chapter="2"
      className="relative h-[100svh]"
    >
      <div data-scrub className="absolute inset-0 flex flex-col justify-end px-6 pb-24 md:justify-center md:px-[8vw] md:pb-0">
      {/* 좌측: 제목 + 어종 리스트 */}
      <div className="relative z-10 max-w-md">
        <p data-reveal="fade" className="label mb-4 md:mb-5">03 — Rare Species</p>
        <h2 className="relative font-display text-[clamp(2.6rem,6vw,5.6rem)] font-black uppercase leading-[0.88]">
          <SplitChars text="Catch Log." />
        </h2>
        <p data-reveal="fade" className="mt-3 flex items-baseline gap-3 md:mt-4">
          <span className="-rotate-2 font-hand text-2xl font-bold text-sun">깊이 던질수록 희귀해진다</span>
          <span className="text-[13px] text-cream/70">
            <b className="font-semibold text-cream">{discovered.length}</b> / {SPECIES.length} 기록
          </span>
        </p>

        <ul className="mt-5 space-y-1.5 md:mt-8 md:space-y-2" role="listbox" aria-label="어종">
          {SPECIES.map((s, i) => {
            const active = i === showcase
            const seen = discovered.includes(i)
            return (
              <li key={s.no}>
                <button
                  type="button"
                  data-reveal="fade"
                  role="option"
                  aria-selected={active}
                  onClick={() => setShowcase(i)}
                  onMouseEnter={() => setShowcase(i)}
                  className={`group flex w-full items-center gap-4 rounded-2xl px-4 py-2.5 text-left transition-colors duration-300 md:py-3 ${
                    active ? 'bg-cream/[0.12]' : 'hover:bg-cream/[0.06]'
                  }`}
                >
                  <span className={`w-6 font-display text-xs font-bold ${active ? 'text-sun' : 'text-cream/45'}`}>
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span
                    className={`font-display text-lg font-bold transition-transform duration-500 ease-pop md:text-2xl ${
                      active ? 'translate-x-1 text-cream' : 'text-cream/60 group-hover:text-cream/90'
                    }`}
                  >
                    {s.name}
                  </span>
                  <span className="ml-auto flex items-center gap-2">
                    {seen && <span className="h-2 w-2 rounded-full bg-sun" title="낚시 체험에서 기록됨" />}
                    <span className={`pill ${RARITY_COLOR[s.rarity]}`}>{s.rarity}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>

        {/* 모바일: 한 줄 요약 */}
        <p key={showcase} className="mt-4 animate-[specIn_0.6s_cubic-bezier(0.16,1,0.3,1)] text-[13px] leading-relaxed text-cream/75 md:hidden">
          <b className="font-semibold text-cream">{sp.ko}</b>
          <span className="mx-2 text-sun">●</span>
          {sp.depth} · {sp.length} — {sp.note}
        </p>
      </div>

      {/* 우측 하단: 선택한 어종 스펙 카드 (데스크톱) */}
      <aside
        key={showcase}
        className="glass pointer-events-none absolute bottom-28 right-[8vw] hidden w-80 animate-[specIn_0.6s_cubic-bezier(0.16,1,0.3,1)] p-6 md:block"
      >
        <p className="flex items-center gap-2">
          <span className="label text-sun">{sp.no}</span>
          <span className={`pill ${RARITY_COLOR[sp.rarity]}`}>{sp.rarity}</span>
        </p>
        <p className="mt-3 font-display text-3xl font-black">{sp.ko}</p>
        <p className="mt-1 text-[13px] italic text-cream/60">{sp.latin}</p>
        <dl className="mt-5 grid grid-cols-2 gap-x-5 gap-y-3">
          {[
            ['Depth', sp.depth],
            ['Length', sp.length],
            ['Weight', sp.weight],
            ['Time', sp.hour],
            ['Biome', sp.biome],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="label text-[10px] text-cream/50">{k}</dt>
              <dd className="mt-0.5 text-[14px] font-medium text-cream">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-5 text-[13px] leading-relaxed text-cream/75">{sp.note}</p>
      </aside>
      </div>
    </section>
  )
}
