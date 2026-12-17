import { useEffect } from 'react'
import Lenis from 'lenis'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { fx } from '../lib/fx'
import { nav } from '../lib/nav'
import { useStore } from '../lib/store'
import { clamp } from '../lib/math'

gsap.registerPlugin(ScrollTrigger)

const easeInOutQuart = (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2)
const DURATION = 1.25

// ─────────────────────────────────────────────────────────────
//  "휠 한 번 = 한 챕터" 스냅 스크롤
//  · 네이티브 스크롤은 막고(html overflow hidden), Lenis 는 프로그램 스크롤 애니메이션 엔진으로만 사용
//  · 트랙패드 관성: 한 제스처(이벤트 간격 < 180ms)는 한 번만 넘어가도록 소비 처리
//  · 모바일: 세로 스와이프 / 키보드: ↑↓ PageUp/Down Space Home End
// ─────────────────────────────────────────────────────────────
export function useSnapScroll() {
  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
    window.scrollTo(0, 0)

    const lenis = new Lenis({
      autoRaf: false,
      virtualScroll: () => false, // 사용자 입력은 아래에서 직접 처리
      duration: DURATION,
      easing: easeInOutQuart,
    })
    const raf = (time) => lenis.raf(time * 1000)
    gsap.ticker.add(raf)
    gsap.ticker.lagSmoothing(0)

    const sections = () => Array.from(document.querySelectorAll('[data-chapter]'))
    const sectionH = () => sections()[0]?.offsetHeight || window.innerHeight

    lenis.on('scroll', ({ scroll }) => {
      fx.progress = scroll / sectionH()
      ScrollTrigger.update()
    })

    let index = 0
    let animating = false
    let safety = 0

    const goTo = (i, immediate = false) => {
      const list = sections()
      const next = clamp(i, 0, list.length - 1)
      if (next === index && !immediate) return
      index = next
      nav.index = next
      useStore.getState().setChapter(next)
      animating = !immediate
      clearTimeout(safety)
      safety = setTimeout(() => (animating = false), DURATION * 1000 + 250)
      lenis.scrollTo(list[next].offsetTop, {
        duration: fx.reducedMotion ? 0.35 : DURATION,
        easing: easeInOutQuart,
        immediate,
        force: true,
        lock: true,
        onComplete: () => (animating = false),
      })
    }
    nav.goTo = goTo

    // ── 휠 ──
    let lastWheel = 0
    let consumed = false
    let acc = 0
    const onWheel = (e) => {
      if (e.ctrlKey) return // 핀치 줌은 허용
      e.preventDefault()
      const now = performance.now()
      const gap = now - lastWheel
      lastWheel = now
      if (gap > 180) {
        consumed = false
        acc = 0
      }
      if (animating || consumed) return
      acc += e.deltaY * (e.deltaMode === 1 ? 16 : 1)
      if (Math.abs(acc) > 18) {
        consumed = true
        goTo(index + Math.sign(acc))
      }
    }

    // ── 터치 스와이프 ──
    let touch = null
    const onTouchStart = (e) => {
      const t = e.touches[0]
      touch = { x: t.clientX, y: t.clientY, time: performance.now() }
    }
    const onTouchMove = (e) => {
      if (!e.target.closest('[data-scrollable]')) e.preventDefault()
    }
    const onTouchEnd = (e) => {
      if (!touch) return
      const t = e.changedTouches[0]
      const dx = t.clientX - touch.x
      const dy = touch.y - t.clientY
      const quick = performance.now() - touch.time < 700
      touch = null
      if (animating || !quick) return
      if (Math.abs(dy) > 50 && Math.abs(dy) > Math.abs(dx) * 1.2) goTo(index + Math.sign(dy))
    }

    // ── 키보드 ──
    const onKey = (e) => {
      if (e.target.closest('input, textarea, [contenteditable]')) return
      const map = { ArrowDown: 1, PageDown: 1, ' ': 1, ArrowUp: -1, PageUp: -1 }
      if (e.key in map) {
        e.preventDefault()
        if (!animating) goTo(index + map[e.key])
      } else if (e.key === 'Home') goTo(0)
      else if (e.key === 'End') goTo(sections().length - 1)
    }

    // ── 리사이즈: 현재 챕터에 다시 정렬 ──
    let rt = 0
    const onResize = () => {
      clearTimeout(rt)
      rt = setTimeout(() => {
        lenis.resize()
        goTo(index, true)
        ScrollTrigger.refresh()
      }, 120)
    }

    window.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)

    return () => {
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('touchend', onTouchEnd)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
      clearTimeout(rt)
      clearTimeout(safety)
      gsap.ticker.remove(raf)
      lenis.destroy()
    }
  }, [])
}
