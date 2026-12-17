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

// ─────────────────────────────────────────────────────────────
//  경계 없는 부드러운 스크롤 (Lenis)
//  · 스냅 없음: 스크롤한 만큼 fx.progress 가 연속으로 바뀌고 (1.37 처럼 챕터 사이 값도 그대로)
//    3D 위치·바다 카메라·섹션 콘텐츠의 축소/확대가 모두 이 값을 따라감
//  · 현재 챕터(인디케이터·낚시 활성화)는 가장 가까운 챕터 = round(progress)
//  · 휠은 Lenis 가 관성 있게 보간, 터치는 네이티브 스크롤, 키보드도 네이티브
// ─────────────────────────────────────────────────────────────
export function useSmoothScroll() {
  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
    window.scrollTo(0, 0)

    const lenis = new Lenis({
      autoRaf: false,
      lerp: fx.reducedMotion ? 1 : 0.085,
      wheelMultiplier: 0.9,
      smoothWheel: true,
    })
    const raf = (time) => lenis.raf(time * 1000)
    gsap.ticker.add(raf)
    gsap.ticker.lagSmoothing(0)

    const sections = () => Array.from(document.querySelectorAll('[data-chapter]'))
    const sectionH = () => sections()[0]?.offsetHeight || window.innerHeight

    const update = (scroll) => {
      fx.progress = scroll / sectionH()
      const c = clamp(Math.round(fx.progress), 0, sections().length - 1)
      if (c !== nav.index) {
        nav.index = c
        useStore.getState().setChapter(c)
      }
    }
    lenis.on('scroll', ({ scroll }) => {
      update(scroll)
      ScrollTrigger.update()
    })

    // 인디케이터·버튼: 해당 챕터로 부드럽게 이동 (도중에 휠을 굴리면 바로 사용자 입력이 이김)
    nav.goTo = (i) => {
      const list = sections()
      const el = list[clamp(i, 0, list.length - 1)]
      if (!el) return
      lenis.scrollTo(el.offsetTop, {
        duration: fx.reducedMotion ? 0.4 : 1.6,
        easing: easeInOutQuart,
      })
    }

    // 로딩이 끝날 때까지는 스크롤 정지
    let unsub = () => {}
    if (!useStore.getState().ready) {
      lenis.stop()
      unsub = useStore.subscribe((s) => {
        if (s.ready) {
          lenis.start()
          unsub()
        }
      })
    }

    const onResize = () => update(window.scrollY)
    window.addEventListener('resize', onResize)

    return () => {
      unsub()
      window.removeEventListener('resize', onResize)
      gsap.ticker.remove(raf)
      lenis.destroy()
    }
  }, [])
}
