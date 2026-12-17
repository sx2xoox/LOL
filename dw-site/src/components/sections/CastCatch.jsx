import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import gsap from 'gsap'
import { FISHING, SPECIES } from '../../config'
import { addRipple, fx } from '../../lib/fx'
import { nav } from '../../lib/nav'
import { useStore } from '../../lib/store'
import { useReveal } from '../../hooks/useReveal'
import { SplitChars } from '../dom/SplitChars'

// 상태별 안내 문구
const STATUS = {
  idle: ['Press & hold', '수면 아무 곳이나 길게 눌러 힘을 모으세요'],
  charging: ['Hold…', '더 오래 누를수록 깊이, 희귀한 것에 닿습니다'],
  casting: ['Le fil se déroule', '찌가 날아갑니다'],
  waiting: ['Patience', '수면을 지켜보세요. 아직 누르지 마세요'],
  bite: ['Ferrez — maintenant !', '지금 클릭!'],
  caught: ['Prise', '도감에 기록되었습니다'],
  missed: ["Il s'est échappé", '놓쳤어요. 다시 던져 보세요'],
  early: ['Trop tôt', '너무 빨랐어요. 입질을 기다리세요'],
}

// 힘(power)에 따라 등장 가능한 어종 중 가중치 랜덤
function pickSpecies(power) {
  const pool = SPECIES.map((s, i) => ({ ...s, i })).filter((s) => power >= s.minPower)
  const total = pool.reduce((a, s) => a + s.weightChance, 0)
  let r = Math.random() * total
  for (const s of pool) {
    r -= s.weightChance
    if (r <= 0) return s.i
  }
  return pool[0].i
}

const toUv = (e) => ({ x: e.clientX / window.innerWidth, y: 1 - e.clientY / window.innerHeight })

export function CastCatch() {
  const ref = useRef()
  useReveal(ref)

  const phase = useStore((s) => s.phase)
  const chapter = useStore((s) => s.chapter)
  const catchIndex = useStore((s) => s.catchIndex)

  const timers = useRef([])
  const press = useRef(null) // { start, x, y, id }
  const raf = useRef(0)

  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout)
    timers.current = []
    cancelAnimationFrame(raf.current)
  }, [])
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms))
  const { setPhase, setCatch, discover } = useStore.getState()

  // ── 상태 전이 ─────────────────────────────
  const toIdle = useCallback(() => {
    clearTimers()
    fx.power = 0
    setCatch(-1)
    setPhase('idle')
  }, [clearTimers, setCatch, setPhase])

  const bite = () => {
    fx.biteStart = fx.now
    setPhase('bite')
    const { x, y } = fx.castUv
    addRipple(x, y, 1.5)
    later(() => addRipple(x, y, 1.1), 140)
    later(() => addRipple(x, y, 0.8), 300)
    navigator.vibrate?.([40, 30, 70])
    later(() => {
      setPhase('missed')
      later(() => useStore.getState().phase === 'missed' && setPhase('idle'), 2200)
    }, FISHING.biteWindow)
  }

  const land = () => {
    const { x, y } = fx.castUv
    addRipple(x, y, 1)
    setPhase('waiting')
    // 기다리는 동안 작은 입질 파문
    const nibble = (n) => {
      if (n <= 0) return
      later(() => {
        if (useStore.getState().phase !== 'waiting') return
        addRipple(x + (Math.random() - 0.5) * 0.01, y + (Math.random() - 0.5) * 0.01, 0.3)
        nibble(n - 1)
      }, 700 + Math.random() * 600)
    }
    nibble(4)
    const wait = FISHING.waitMin + Math.random() * (FISHING.waitMax - FISHING.waitMin)
    later(bite, wait)
  }

  const cast = (uv) => {
    fx.castUv = uv
    fx.castStart = fx.now
    setPhase('casting')
    later(land, FISHING.flight)
  }

  const hook = () => {
    clearTimers()
    const i = pickSpecies(fx.power)
    setCatch(i)
    discover(i)
    fx.catchStart = fx.now
    addRipple(fx.castUv.x, fx.castUv.y, 2.2)
    later(() => addRipple(fx.castUv.x, fx.castUv.y, 1.2), 180)
    navigator.vibrate?.(25)
    setPhase('caught')
  }

  const tooEarly = (uv) => {
    clearTimers()
    addRipple(uv.x, uv.y, 0.5)
    setPhase('early')
    later(() => setPhase('idle'), 1700)
  }

  // ── 포인터 ───────────────────────────────
  const onPointerDown = (e) => {
    if (e.button !== 0 || useStore.getState().chapter !== 1) return
    const current = useStore.getState().phase
    if (current === 'bite') return hook()
    if (current === 'waiting') return tooEarly(toUv(e))
    if (current === 'casting' || current === 'caught') return

    clearTimers()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    press.current = { start: performance.now(), x: e.clientX, y: e.clientY, id: e.pointerId }
    fx.power = 0
    setPhase('charging')
    const grow = () => {
      if (!press.current) return
      fx.power = Math.min(1, (performance.now() - press.current.start) / FISHING.maxCharge)
      raf.current = requestAnimationFrame(grow)
    }
    raf.current = requestAnimationFrame(grow)
  }

  const onPointerMove = (e) => {
    const p = press.current
    if (!p || p.id !== e.pointerId) return
    // 손가락이 크게 움직이면 스와이프(챕터 이동)로 보고 취소
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 48) {
      press.current = null
      toIdle()
    }
  }

  const onPointerUp = (e) => {
    const p = press.current
    if (!p || p.id !== e.pointerId) return
    press.current = null
    cancelAnimationFrame(raf.current)
    fx.power = Math.max(fx.power, 0.06)
    cast(toUv(e))
  }

  const onPointerCancel = () => {
    if (!press.current) return
    press.current = null
    toIdle()
  }

  // 다른 챕터로 넘어가면 낚시 초기화
  useEffect(() => {
    if (chapter !== 1) {
      press.current = null
      toIdle()
    }
  }, [chapter, toIdle])

  useEffect(() => clearTimers, [clearTimers])

  const [title, hint] = STATUS[phase] ?? STATUS.idle
  const sp = catchIndex >= 0 ? SPECIES[catchIndex] : null

  return (
    <section
      ref={ref}
      id="cast"
      data-chapter="1"
      className="relative h-[100svh] overflow-hidden"
    >
      {/* 캐스팅 영역: 섹션 전체 */}
      <div
        data-cast-zone
        data-cursor="hover"
        className="absolute inset-0 touch-none select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onContextMenu={(e) => e.preventDefault()}
      />

      {/* 좌측(모바일: 상단) 카피 — 클릭을 막지 않도록 pointer-events-none */}
      <div
        className={`pointer-events-none absolute left-6 right-6 top-20 transition-opacity duration-700 md:left-[8vw] md:right-auto md:top-auto md:bottom-[18svh] md:max-w-md ${
          phase === 'caught' ? 'max-md:opacity-0' : ''
        }`}
      >
        <p data-reveal="fade" className="label mb-4 md:mb-6">02 — Cast &amp; Catch</p>
        <h2 className="font-serif text-[clamp(2.8rem,6.4vw,6rem)] font-light italic leading-[0.92] tracking-[-0.02em]">
          <SplitChars text="Lancer," />
          <br />
          <SplitChars text="attendre, ferrer." />
        </h2>
        <ol data-reveal="fade" className="mt-5 hidden space-y-1.5 text-[12px] font-light tracking-[0.05em] text-ivory/55 md:mt-8 md:block">
          <li><span className="mr-3 font-serif italic text-champagne">I.</span>길게 눌러 힘을 모으고</li>
          <li><span className="mr-3 font-serif italic text-champagne">II.</span>손을 떼 찌를 던진 뒤</li>
          <li><span className="mr-3 font-serif italic text-champagne">III.</span>수면이 떨리는 순간 — 클릭</li>
        </ol>
      </div>

      {/* 상태 라인 (래퍼: 숨김 처리 / 내부: 리빌 애니메이션) */}
      <div
        aria-live="polite"
        className={`pointer-events-none absolute bottom-20 left-6 right-6 transition-opacity duration-500 md:bottom-24 md:left-auto md:right-[8vw] md:w-72 md:text-right ${
          phase === 'bite' ? 'animate-bite' : ''
        } ${phase === 'caught' ? 'opacity-0' : ''}`}
      >
        <div data-reveal="fade">
          <span data-reveal="line" className="mb-3 block h-px w-full bg-ivory/15" />
          <p key={phase} className="animate-[specIn_0.6s_cubic-bezier(0.16,1,0.3,1)]">
            <span className={`block font-serif text-2xl italic ${phase === 'bite' ? 'text-champagne' : 'text-ivory'}`}>
              {title}
            </span>
            <span className="label mt-1 block normal-case tracking-[0.1em]">{hint}</span>
          </p>
        </div>
      </div>

      {/* 입질 마커: 찌 위치에 맥동하는 링 */}
      {phase === 'bite' && (
        <div
          className="pointer-events-none absolute"
          style={{ left: `${fx.castUv.x * 100}%`, top: `${(1 - fx.castUv.y) * 100}%` }}
        >
          <span className="absolute h-16 w-16 -translate-x-1/2 -translate-y-1/2">
            <span className="block h-full w-full animate-ping rounded-full border border-champagne/70" />
          </span>
          <span className="label absolute left-6 top-4 whitespace-nowrap text-champagne">Ferrez !</span>
        </div>
      )}

      {sp && phase === 'caught' && <CatchCard sp={sp} onRelease={toIdle} />}
    </section>
  )
}

// 낚은 어종 도감 카드 — 박스 대신 헤어라인과 타이포만으로
function CatchCard({ sp, onRelease }) {
  const root = useRef()

  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from('[data-card]', {
        autoAlpha: 0,
        y: 22,
        duration: 1,
        ease: 'expo.out',
        stagger: 0.06,
        delay: 0.55,
      })
      gsap.from('[data-card-line]', { scaleX: 0, transformOrigin: 'left', duration: 1.2, ease: 'expo.inOut', delay: 0.4 })
    }, root)
    return () => ctx.revert()
  }, [sp])

  return (
    <div
      ref={root}
      className="absolute bottom-36 left-6 right-6 z-10 bg-[radial-gradient(ellipse_at_center,rgba(13,15,18,0.92)_0%,rgba(13,15,18,0.6)_55%,transparent_75%)] py-6 md:bottom-auto md:left-auto md:right-[8vw] md:top-1/2 md:w-80 md:-translate-y-1/2"
    >
      <p data-card className="label flex items-center gap-3 text-champagne">
        {sp.no} <span className="h-px w-6 bg-champagne/60" /> {sp.rarity}
      </p>
      <p data-card className="mt-3 font-serif text-4xl italic leading-none md:text-5xl">{sp.name}</p>
      <p data-card className="mt-2 font-serif text-sm italic text-ivory/50">
        {sp.ko} · {sp.latin}
      </p>
      <span data-card-line className="mt-5 block h-px w-full bg-ivory/15" />
      <dl data-card className="mt-4 grid grid-cols-3 gap-4">
        {[
          ['Depth', sp.depth],
          ['Length', sp.length],
          ['Weight', sp.weight],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="label text-[9px] text-ivory/40">{k}</dt>
            <dd className="mt-1 text-[12px] font-light text-ivory/90">{v}</dd>
          </div>
        ))}
      </dl>
      <p data-card className="mt-4 text-[12px] font-light leading-relaxed text-ivory/60">{sp.note}</p>
      <div data-card className="mt-6 flex gap-6">
        <button type="button" onClick={onRelease} className="label text-ivory underline decoration-champagne/60 underline-offset-[6px] transition-colors hover:text-champagne">
          Relâcher · 다시 던지기
        </button>
        <button type="button" onClick={() => nav.goTo(2)} className="label transition-colors hover:text-champagne">
          Bestiaire →
        </button>
      </div>
    </div>
  )
}
