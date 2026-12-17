import { useLayoutEffect } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useStore } from '../lib/store'

gsap.registerPlugin(ScrollTrigger)

// 섹션이 화면에 들어오면 글자·라인·부가 텍스트가 차례로 떠오르고, 나가면 빠르게 거둬집니다.
//   data-reveal="char"  : SplitChars 의 글자
//   data-reveal="line"  : 헤어라인 (좌→우로 그어짐)
//   data-reveal="fade"  : 작은 텍스트
export function useReveal(ref) {
  const ready = useStore((s) => s.ready)

  useLayoutEffect(() => {
    if (!ready || !ref.current) return
    const ctx = gsap.context(() => {
      const q = gsap.utils.selector(ref.current)
      const tl = gsap.timeline({ paused: true })
      if (q('[data-reveal="char"]').length)
        tl.from(q('[data-reveal="char"]'), {
          yPercent: 115,
          rotate: 6,
          duration: 1.3,
          ease: 'expo.out',
          stagger: 0.035,
        }, 0)
      if (q('[data-reveal="line"]').length)
        tl.from(q('[data-reveal="line"]'), {
          scaleX: 0,
          transformOrigin: 'left center',
          duration: 1.4,
          ease: 'expo.inOut',
          stagger: 0.06,
        }, 0.05)
      if (q('[data-reveal="fade"]').length)
        tl.from(q('[data-reveal="fade"]'), {
          autoAlpha: 0,
          y: 16,
          duration: 1.1,
          ease: 'power3.out',
          stagger: 0.07,
        }, 0.25)

      ScrollTrigger.create({
        trigger: ref.current,
        start: 'top 60%',
        end: 'bottom 40%',
        onToggle: (self) => (self.isActive ? tl.timeScale(1).play() : tl.timeScale(2.2).reverse()),
      })
    }, ref)
    return () => ctx.revert()
  }, [ready, ref])
}
