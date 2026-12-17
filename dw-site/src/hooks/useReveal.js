import { useLayoutEffect } from 'react'
import gsap from 'gsap'
import { fx } from '../lib/fx'
import { clamp } from '../lib/math'
import { useStore } from '../lib/store'

const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

// ─────────────────────────────────────────────────────────────
//  섹션 전환 — 경계 없이 스크롤 양에 비례
//  d = fx.progress - 이 섹션 번호  (0 = 화면 정중앙, -1 = 한 화면 아래, +1 = 한 화면 위로 지나감)
//
//  · 들어오는 쪽 (d < 0): 글자·라인·부가 텍스트가 스크롤에 맞춰 차오르고, 콘텐츠가 0.86 → 1 로 커짐
//  · 나가는 쪽 (d > 0): 콘텐츠가 1 → 0.8 로 줄어들며 반쯤 그 자리에 남고(뒤로 물러나는 느낌) 흐려짐
//  → 1→2 로 넘어가는 동안 1이 줄어드는 만큼 2가 늘어남. 중간에 멈추면 중간 상태 그대로.
//
//  data-scrub   : 축소·확대·투명도를 받는 래퍼 (섹션 안 콘텐츠)
//  data-reveal  : "char"(SplitChars 글자) | "line"(헤어라인) | "fade"(작은 텍스트)
// ─────────────────────────────────────────────────────────────
export function useReveal(ref) {
  const ready = useStore((s) => s.ready)

  useLayoutEffect(() => {
    if (!ready || !ref.current) return
    const section = ref.current
    const index = Number(section.dataset.chapter || 0)

    const ctx = gsap.context(() => {
      const q = gsap.utils.selector(section)
      const tl = gsap.timeline({ paused: true })
      if (q('[data-reveal="char"]').length)
        tl.from(q('[data-reveal="char"]'), { yPercent: 115, rotate: 6, duration: 1.3, ease: 'expo.out', stagger: 0.035 }, 0)
      if (q('[data-reveal="line"]').length)
        tl.from(q('[data-reveal="line"]'), { scaleX: 0, transformOrigin: 'left center', duration: 1.4, ease: 'expo.inOut', stagger: 0.06 }, 0.05)
      if (q('[data-reveal="fade"]').length)
        tl.from(q('[data-reveal="fade"]'), { autoAlpha: 0, y: 16, duration: 1.1, ease: 'power3.out', stagger: 0.07 }, 0.25)

      // 첫 화면은 로딩 직후 시간에 맞춰 한 번 재생, 나머지는 스크롤 양으로 진행
      let scrubReveal = index !== 0
      if (index === 0) tl.play()

      const scrubs = q('[data-scrub]')
      let last = ''
      const tick = () => {
        const d = fx.progress - index
        if (scrubReveal) tl.progress(smoothstep(-0.92, -0.18, d))

        const enter = clamp(-d) // 0..1
        const leave = clamp(d) // 0..1
        const s = 1 - 0.14 * smoothstep(0, 1, enter) - 0.2 * smoothstep(0, 1, leave)
        const y = (-0.18 * enter + 0.42 * leave) * window.innerHeight
        const o = 1 - smoothstep(0.35, 1, enter) - smoothstep(0.12, 0.8, leave)
        const key = `${s.toFixed(4)}|${y.toFixed(1)}|${o.toFixed(3)}`
        if (key === last) return
        last = key
        for (const el of scrubs) {
          el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0) scale(${s.toFixed(4)})`
          el.style.opacity = Math.max(o, 0).toFixed(3)
          el.style.visibility = o <= 0.01 ? 'hidden' : ''
        }
      }
      gsap.ticker.add(tick)
      tick()
      return () => gsap.ticker.remove(tick)
    }, section)
    return () => ctx.revert()
  }, [ready, ref])
}
