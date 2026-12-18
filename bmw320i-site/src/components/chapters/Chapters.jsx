import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { useStore } from '../../lib/store'
import { fx } from '../../lib/fx'
import { Intro } from './Intro'
import { Dynamics } from './Dynamics'
import { Powertrain } from './Powertrain'
import { Config } from './Config'

// ─────────────────────────────────────────────────────────────
//  챕터 레이어: 전부 같은 100svh 무대 위에 겹쳐 있고, 활성 챕터만 보인다(visibility).
//  → 다른 섹션 글자가 삐져나오는 일이 구조적으로 없다.
//  [data-line] 은 마스크 안에서 아래→위로, [data-rule] 은 1px 선이 왼쪽→오른쪽으로 그어진다.
// ─────────────────────────────────────────────────────────────
const LIST = [Intro, Dynamics, Powertrain, Config]

export function Chapters() {
  const root = useRef()

  useEffect(() => {
    const el = root.current
    const layers = () => Array.from(el.querySelectorAll('[data-ch]'))
    const q = (layer, sel) => Array.from(layer.querySelectorAll(sel))
    const rm = fx.reducedMotion

    const show = (i, delay) => {
      const layer = layers()[i]
      gsap.killTweensOf(layer)
      gsap.set(layer, { autoAlpha: 1 })
      const tl = gsap.timeline({ delay: rm ? 0 : delay })
      tl.fromTo(q(layer, '[data-line]'), { yPercent: 108 }, { yPercent: 0, duration: rm ? 0.01 : 1, ease: 'power3.out', stagger: 0.055 }, 0)
      tl.fromTo(q(layer, '[data-rule]'), { scaleX: 0, autoAlpha: 1 }, { scaleX: 1, autoAlpha: 1, transformOrigin: 'left center', duration: rm ? 0.01 : 1.1, ease: 'power3.inOut', stagger: 0.04 }, 0.1)
      tl.fromTo(q(layer, '[data-fade]'), { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: rm ? 0.01 : 0.8, ease: 'power2.out', stagger: 0.05 }, 0.25)
    }
    const hide = (i) => {
      const layer = layers()[i]
      gsap.to(q(layer, '[data-line]'), { yPercent: -108, duration: 0.45, ease: 'power2.in', stagger: 0.02, overwrite: true })
      gsap.to(q(layer, '[data-fade], [data-rule]'), { autoAlpha: 0, duration: 0.35, overwrite: true })
      gsap.to(layer, { autoAlpha: 0, duration: 0.01, delay: 0.55 })
    }

    layers().forEach((l) => gsap.set(l, { autoAlpha: 0 }))
    const unsub = [
      useStore.subscribe((s, p) => s.ready && !p.ready && show(s.chapter, 3.2)),
      useStore.subscribe((s, p) => {
        if (s.chapter === p.chapter) return
        hide(p.chapter)
        show(s.chapter, 0.85)
      }),
    ]
    if (useStore.getState().ready) show(useStore.getState().chapter, 0.2)
    return () => unsub.forEach((f) => f())
  }, [])

  return (
    <div ref={root} className="absolute inset-0">
      {LIST.map((C, i) => (
        <section key={i} data-ch={i} className="invisible absolute inset-0 overflow-hidden" aria-label={`chapter ${i + 1}`}>
          <C />
        </section>
      ))}
    </div>
  )
}

// 공용 조각
export const Line = ({ children, className = '' }) => (
  <span className={`mask ${className}`}>
    <span data-line>{children}</span>
  </span>
)

export const Rule = ({ className = '' }) => <span data-rule aria-hidden className={`block h-px w-full bg-line ${className}`} />

export const Kicker = ({ no, children }) => (
  <div className="label flex items-center gap-3">
    <Line className="text-bone">{no}</Line>
    <span data-rule aria-hidden className="block h-px w-8 bg-bone/40" />
    <Line>{children}</Line>
  </div>
)
