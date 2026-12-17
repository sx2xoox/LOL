import { useRef } from 'react'
import { SPECIES } from '../../config'
import { useStore } from '../../lib/store'
import { useReveal } from '../../hooks/useReveal'
import { SplitChars } from '../dom/SplitChars'

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII']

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
      className="relative flex h-[100svh] flex-col justify-end overflow-hidden px-6 pb-24 md:justify-center md:px-[8vw] md:pb-0"
    >
      {/* 좌측: 제목 + 어종 리스트 */}
      <div className="relative z-10 max-w-md">
        <p data-reveal="fade" className="label mb-4 md:mb-6">03 — Rare Species</p>
        <h2 className="font-serif text-[clamp(3rem,7vw,6.5rem)] font-light italic leading-[0.9] tracking-[-0.02em]">
          <SplitChars text="Le Bestiaire." />
        </h2>
        <p data-reveal="fade" className="mt-3 text-[12px] font-light tracking-[0.06em] text-ivory/55 md:mt-4">
          깊이 던질수록, 이름 없는 것에 가까워집니다.{' '}
          <span className="text-champagne">{discovered.length}</span>
          <span className="text-ivory/35"> / {SPECIES.length} 기록</span>
        </p>

        <ul className="mt-6 md:mt-10" role="listbox" aria-label="어종">
          {SPECIES.map((s, i) => {
            const active = i === showcase
            const seen = discovered.includes(i)
            return (
              <li key={s.no}>
                <span data-reveal="line" className="block h-px w-full bg-ivory/10" />
                <button
                  type="button"
                  data-reveal="fade"
                  role="option"
                  aria-selected={active}
                  onClick={() => setShowcase(i)}
                  onMouseEnter={() => setShowcase(i)}
                  className="group flex w-full items-baseline gap-4 py-2.5 text-left md:py-3.5"
                >
                  <span className={`w-7 font-serif text-xs italic ${active ? 'text-champagne' : 'text-ivory/35'}`}>
                    {ROMAN[i]}
                  </span>
                  <span
                    className={`font-serif text-xl italic transition-all duration-500 ease-silk md:text-[1.7rem] ${
                      active ? 'translate-x-2 text-ivory' : 'text-ivory/45 group-hover:text-ivory/80'
                    }`}
                  >
                    {s.name}
                  </span>
                  <span className="ml-auto flex items-center gap-2">
                    {seen && <span className="h-1 w-1 rounded-full bg-champagne" title="낚시 체험에서 기록됨" />}
                    <span className={`label ${active ? 'text-champagne' : ''}`}>{s.rarity}</span>
                  </span>
                </button>
              </li>
            )
          })}
          <li><span data-reveal="line" className="block h-px w-full bg-ivory/10" /></li>
        </ul>

        {/* 모바일: 한 줄 요약 */}
        <p key={showcase} className="mt-4 animate-[specIn_0.8s_cubic-bezier(0.16,1,0.3,1)] text-[11px] font-light leading-relaxed text-ivory/55 md:hidden">
          <span className="font-serif text-sm italic text-ivory/90">{sp.ko}</span>
          <span className="mx-2 text-champagne">·</span>
          {sp.depth} · {sp.length} — {sp.note}
        </p>
      </div>

      {/* 우측 하단: 선택한 어종 스펙 (데스크톱) */}
      <aside
        key={showcase}
        className="pointer-events-none absolute bottom-28 right-[8vw] hidden w-72 animate-[specIn_0.8s_cubic-bezier(0.16,1,0.3,1)] md:block"
      >
        <p className="label text-champagne">{sp.no}</p>
        <p className="mt-2 font-serif text-3xl italic">{sp.ko}</p>
        <p className="mt-1 font-serif text-sm italic text-ivory/45">{sp.latin}</p>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3">
          {[
            ['Depth', sp.depth],
            ['Length', sp.length],
            ['Weight', sp.weight],
            ['Hour', sp.hour],
            ['Biome', sp.biome],
          ].map(([k, v]) => (
            <div key={k} className="border-t border-ivory/10 pt-2">
              <dt className="label text-[9px] text-ivory/40">{k}</dt>
              <dd className="mt-0.5 text-[12px] font-light tracking-[0.04em] text-ivory/85">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-5 text-[12px] font-light leading-relaxed text-ivory/55">{sp.note}</p>
      </aside>
    </section>
  )
}
