import { SERVER } from '../../config'
import { nav } from '../../lib/nav'
import { CopyButton } from './CopyButton'

export function Header() {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between px-5 pt-5 md:px-10 md:pt-7">
      <button
        type="button"
        onClick={() => nav.goTo(0)}
        className="pointer-events-auto flex items-baseline gap-2"
        aria-label="처음으로"
      >
        <span className="font-display text-xl font-black text-cream md:text-2xl">{SERVER.tag}</span>
        <span className="-rotate-3 font-hand text-xl font-bold text-sun md:text-2xl">{SERVER.tagline}</span>
      </button>
      <div className="pointer-events-auto">
        <CopyButton variant="compact" />
      </div>
    </header>
  )
}
