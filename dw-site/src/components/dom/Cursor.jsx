import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { fx } from '../../lib/fx'
import { useStore } from '../../lib/store'

const R = 17
const C = 2 * Math.PI * R

// 데스크톱: 점 + 늦게 따라오는 링 커서. 길게 누르면 링이 햇살색 게이지로 차오름.
// 터치 기기: 평소엔 숨기고, 힘을 모으는 동안만 손가락 위치에 게이지 표시.
export function Cursor() {
  const dot = useRef()
  const ring = useRef()
  const arc = useRef()
  const label = useRef()

  useEffect(() => {
    const fine = window.matchMedia('(pointer: fine)').matches
    if (fine) document.documentElement.classList.add('has-cursor')
    const pos = { x: window.innerWidth / 2, y: window.innerHeight / 2 }
    const rp = { ...pos }
    let hover = false
    let scale = 1

    const move = (e) => {
      pos.x = e.clientX
      pos.y = e.clientY
      hover = !!e.target.closest?.('a, button, [data-cursor="hover"]')
    }
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('pointerdown', move, { passive: true })

    const tick = () => {
      const { phase } = useStore.getState()
      const charging = phase === 'charging'
      rp.x += (pos.x - rp.x) * (charging ? 0.5 : 0.18)
      rp.y += (pos.y - rp.y) * (charging ? 0.5 : 0.18)
      const target = charging ? 1.6 : hover ? 1.5 : phase === 'bite' ? 1.25 : 1
      scale += (target - scale) * 0.15

      dot.current.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0) translate(-50%, -50%)`
      ring.current.style.transform = `translate3d(${rp.x}px, ${rp.y}px, 0) translate(-50%, -50%) scale(${scale})`
      ring.current.style.opacity = fine || charging ? 1 : 0
      dot.current.style.opacity = fine ? 1 : 0
      arc.current.style.strokeDashoffset = C * (1 - (charging ? fx.power : 0))
      label.current.textContent = charging ? `${Math.round(fx.power * 100)}%` : ''
    }
    gsap.ticker.add(tick)
    return () => {
      gsap.ticker.remove(tick)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerdown', move)
      document.documentElement.classList.remove('has-cursor')
    }
  }, [])

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[60]">
      <div ref={dot} className="absolute left-0 top-0 h-2 w-2 rounded-full bg-sun opacity-0" />
      <div ref={ring} className="absolute left-0 top-0 h-10 w-10 opacity-0 transition-opacity duration-300">
        <svg viewBox="0 0 40 40" className="h-full w-full overflow-visible">
          <circle cx="20" cy="20" r={R} fill="none" stroke="rgba(255,247,234,0.5)" strokeWidth="1" />
          <circle
            ref={arc}
            cx="20"
            cy="20"
            r={R}
            fill="none"
            stroke="#FFC857"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C}
            transform="rotate(-90 20 20)"
          />
        </svg>
        <span ref={label} className="absolute left-full top-1/2 ml-2 -translate-y-1/2 font-display text-sm font-black text-sun" />
      </div>
    </div>
  )
}
