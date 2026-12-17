import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { SERVER } from '../../config'
import { useStore } from '../../lib/store'

// 폰트 + 3D 에셋 로딩 커튼. 에셋이 없어도(=Fallback) 최소 시간 후 걷힙니다.
export function Loader() {
  const { progress, active } = useStore((s) => s.load)
  const setReady = useStore((s) => s.setReady)
  const root = useRef()
  const num = useRef()
  const [gone, setGone] = useState(false)
  const shown = useRef({ v: 0 })

  useEffect(() => {
    gsap.to(shown.current, {
      v: active ? progress : 100,
      duration: 0.6,
      ease: 'power2.out',
      onUpdate: () => {
        if (num.current) num.current.textContent = String(Math.round(shown.current.v)).padStart(2, '0')
      },
    })
  }, [progress, active])

  useEffect(() => {
    let done = false
    const start = performance.now()
    const finish = () => {
      if (done) return
      done = true
      setReady(true)
      gsap.to(root.current, {
        yPercent: -100,
        duration: 1.3,
        ease: 'expo.inOut',
        delay: 0.1,
        onComplete: () => setGone(true),
      })
    }
    const fonts = document.fonts?.ready ?? Promise.resolve()
    const check = setInterval(async () => {
      const elapsed = performance.now() - start
      const { active: loading, sceneMounted } = useStore.getState().load
      if ((elapsed > 1300 && sceneMounted && !loading) || elapsed > 7000) {
        clearInterval(check)
        await fonts
        finish()
      }
    }, 100)
    return () => clearInterval(check)
  }, [setReady])

  if (gone) return null

  return (
    <div ref={root} className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-gradient-to-b from-sea to-deep">
      <span className="font-display text-4xl font-black text-cream md:text-5xl">{SERVER.tag}</span>
      <span className="-rotate-3 font-hand text-3xl font-bold text-sun">{SERVER.tagline}</span>
      <span className="mt-6 flex items-center gap-3 font-display text-sm font-bold text-cream/80">
        <span className="h-0.5 w-10 rounded-full bg-sun/70" />
        <span ref={num} className="tabular-nums">00</span>%
      </span>
    </div>
  )
}
