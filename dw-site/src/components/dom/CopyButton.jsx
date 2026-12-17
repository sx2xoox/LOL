import { useRef, useState } from 'react'
import { SERVER } from '../../config'
import { copyText } from '../../lib/copy'

// "[서버 주소] — CLICK TO COPY". 배너 대신 한 줄의 타이포그래피 버튼.
// variant: 'compact'(우측 상단) | 'hero'(04 섹션)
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

  const hero = variant === 'hero'

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`서버 주소 ${SERVER.address} 복사`}
      className={`group relative inline-flex items-baseline text-left ${
        hero ? 'flex-col gap-4 md:flex-row md:items-baseline md:gap-6' : 'gap-3'
      }`}
    >
      <span
        className={
          hero
            ? 'font-serif text-[clamp(1.9rem,6vw,4.6rem)] font-light italic leading-none tracking-[-0.01em] text-ivory transition-colors duration-500 group-hover:text-champagne'
            : 'hidden font-sans text-[11px] font-light tracking-[0.14em] text-ivory/80 sm:inline'
        }
      >
        {SERVER.address}
      </span>

      <span className="flex items-baseline gap-3">
        <span
          className={`h-px self-center bg-champagne/70 transition-all duration-700 ease-silk ${
            hero ? 'w-10 group-hover:w-20' : 'hidden w-5 group-hover:w-9 sm:block'
          }`}
        />
        {/* 텍스트가 위로 밀려 올라가며 COPIED 로 바뀜 */}
        <span className="relative inline-block h-[1.2em] overflow-hidden">
          <span
            className={`label block text-champagne transition-transform duration-500 ease-silk ${
              copied ? '-translate-y-full' : 'translate-y-0'
            }`}
          >
            {hero ? 'Click to copy' : <><span className="sm:hidden">Copy IP</span><span className="hidden sm:inline">Click to copy</span></>}
          </span>
          <span
            className={`label absolute inset-0 block text-ivory transition-transform duration-500 ease-silk ${
              copied ? 'translate-y-0' : 'translate-y-full'
            }`}
            aria-live="polite"
          >
            Copied ✓
          </span>
        </span>
      </span>
    </button>
  )
}
