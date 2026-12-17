import { useRef, useState } from 'react'
import { SERVER } from '../../config'
import { copyText } from '../../lib/copy'

// "[서버 주소] — CLICK TO COPY". variant: 'compact'(우측 상단) | 'hero'(04 섹션)
export function CopyButton({ variant = 'compact' }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef(0)

  const onClick = async () => {
    const ok = await copyText(SERVER.address)
    if (!ok) return
    setCopied(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), 1800)
  }

  // 텍스트가 위로 밀려 올라가며 COPIED 로 바뀜
  const swap = (idle, className = '') => (
    <span className={`relative inline-block h-[1.25em] overflow-hidden align-middle ${className}`}>
      <span className={`block transition-transform duration-500 ease-pop ${copied ? '-translate-y-full' : ''}`}>{idle}</span>
      <span className={`absolute inset-0 block transition-transform duration-500 ease-pop ${copied ? '' : 'translate-y-full'}`} aria-live="polite">
        Copied ✓
      </span>
    </span>
  )

  if (variant === 'hero') {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`서버 주소 ${SERVER.address} 복사`}
        className="group flex flex-col items-start gap-3 text-left md:flex-row md:items-center md:gap-5"
      >
        <span className="whitespace-nowrap font-display text-[clamp(1.6rem,4.2vw,3.2rem)] font-black leading-none text-cream transition-colors duration-300 group-hover:text-sun">
          {SERVER.address}
        </span>
        <span className="flex items-center gap-3">
          <span className="hidden h-0.5 w-8 rounded-full bg-sun transition-all duration-500 ease-pop group-hover:w-14 md:block" />
          <span className="whitespace-nowrap rounded-full bg-sun px-4 py-2 font-display text-[12px] font-bold uppercase tracking-[0.08em] text-deep transition-transform duration-300 ease-pop group-hover:scale-105">
            {swap('Click to copy')}
          </span>
        </span>
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`서버 주소 ${SERVER.address} 복사`}
      className="group flex items-center gap-3 rounded-full border border-cream/25 bg-deep/30 py-1.5 pl-4 pr-1.5 transition-colors duration-300 hover:border-sun/70"
    >
      <span className="hidden font-display text-[13px] font-bold text-cream sm:inline">{SERVER.address}</span>
      <span className="hidden h-px w-4 bg-cream/40 sm:block" />
      <span className="rounded-full bg-sun px-3 py-1 font-display text-[11px] font-bold uppercase tracking-[0.08em] text-deep">
        {swap(<><span className="sm:hidden">Copy IP</span><span className="hidden sm:inline">Click to copy</span></>)}
      </span>
    </button>
  )
}
