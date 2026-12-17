import { SERVER } from '../../config'
import { nav } from '../../lib/nav'
import { CopyButton } from './CopyButton'

export function Header() {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between px-5 pt-5 md:px-10 md:pt-8">
      <button
        type="button"
        onClick={() => nav.goTo(0)}
        className="pointer-events-auto flex items-baseline gap-3"
        aria-label="처음으로"
      >
        <span className="font-serif text-xl italic text-ivory md:text-2xl">{SERVER.tag}</span>
        <span className="label hidden md:inline">{SERVER.maison}</span>
      </button>
      <div className="pointer-events-auto">
        <CopyButton variant="compact" />
      </div>
    </header>
  )
}
