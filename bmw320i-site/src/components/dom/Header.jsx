import { Tricolor } from './Tricolor'
import { nav } from '../../lib/fx'

export function Header() {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between px-5 pt-5 md:px-10 md:pt-8">
      <button className="pointer-events-auto flex items-baseline gap-3 text-left" onClick={() => nav.goTo(0)} aria-label="처음으로">
        <span className="wide text-[15px] font-[800] tracking-[-0.01em] text-bone md:text-[17px]">320i</span>
        <span className="label hidden sm:inline">M Sport — G20 LCI</span>
      </button>
      <div className="flex items-center gap-3">
        <Tricolor />
        <span className="label">Concept Showcase</span>
      </div>
    </header>
  )
}
