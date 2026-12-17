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
  idle: ['Press & hold', '바다 아무 곳이나 길게 눌러 힘을 모아'],
  charging: ['Power up…', '오래 누를수록 멀리, 희귀한 녀석에게 닿는다'],
  casting: ['Splash!', '찌가 날아가는 중'],
  waiting: ['Wait for it…', '찌를 지켜봐. 아직 누르면 안 돼'],
  bite: ['NOW — CLICK!', '찌가 꿈틀! 지금 클릭!'],
  caught: ['Got one!', '도감에 기록됐다'],
  missed: ['It got away', '놓쳤다… 다시 던져 볼까?'],
  early: ['Too early!', '너무 빨랐어. 입질을 기다려'],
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
      className="relative h-[100svh]"
    >
      {/* 캐스팅 영역: 섹션 전체 */}
      <div
        data-cast-zone
        data-cursor="hover"
        className="absolute inset-0 touch-pan-y select-none [-webkit-touch-callout:none]"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onContextMenu={(e) => e.preventDefault()}
      />

      {/* 스크롤 양에 따라 줄어들고 커지는 콘텐츠 (클릭은 아래 캐스팅 영역으로 통과) */}
      <div data-scrub className="pointer-events-none absolute inset-0">
      {/* 좌측(모바일: 상단) 카피 — 클릭을 막지 않도록 pointer-events-none */}
      <div
        className={`pointer-events-none absolute left-6 right-6 top-20 transition-opacity duration-700 md:left-[8vw] md:right-auto md:top-auto md:bottom-[18svh] md:max-w-md ${
          phase === 'caught' ? 'max-md:opacity-0' : ''
        }`}
      >
        <p data-reveal="fade" className="label mb-4 md:mb-5">02 — Cast &amp; Catch</p>
        <h2 className="relative font-display text-[clamp(2.6rem,6vw,5.6rem)] font-black uppercase leading-[0.88]">
          <SplitChars text="Hold." />{' '}
          <SplitChars text="Cast." />
          <br />
          <SplitChars text="Catch!" />
          <span data-reveal="fade" className="absolute -bottom-[0.7em] left-[38%] block -rotate-6 font-hand text-[clamp(1.4rem,2.4vw,2.1rem)] font-bold normal-case leading-none tracking-normal text-sun">
            찌가 꿈틀하면 바로!
          </span>
        </h2>
        <ol data-reveal="fade" className="mt-12 hidden space-y-2.5 text-[14px] text-cream/85 md:block">
          {['길게 눌러 힘을 모으고', '손을 떼서 찌를 던진 다음', '찌가 꿈틀하는 순간 — 클릭!'].map((t, i) => (
            <li key={t} className="flex items-center gap-3">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-cream/15 font-display text-[11px] font-bold text-sun">
                {i + 1}
              </span>
              {t}
            </li>
          ))}
        </ol>
      </div>

      {/* 상태 표시 (래퍼: 숨김 처리 / 내부: 리빌 애니메이션) */}
      <div
        aria-live="polite"
        className={`pointer-events-none absolute bottom-20 left-6 right-6 transition-opacity duration-500 md:bottom-24 md:left-auto md:right-[8vw] md:w-80 md:text-right ${
          phase === 'bite' ? 'animate-bite' : ''
        } ${phase === 'caught' ? 'opacity-0' : ''}`}
      >
        <div data-reveal="fade">
          <p key={phase} className="animate-[specIn_0.5s_cubic-bezier(0.34,1.56,0.64,1)]">
            <span className={`block font-display text-3xl font-black uppercase ${phase === 'bite' ? 'text-sun' : 'text-cream'}`}>
              {title}
            </span>
            <span className="mt-1 block text-[13px] text-cream/75">{hint}</span>
          </p>
        </div>
      </div>

      {sp && phase === 'caught' && <CatchCard sp={sp} onRelease={toIdle} />}
      </div>

      {/* 입질 마커: 찌 위치에 퍼지는 링 */}
      {phase === 'bite' && (
        <div
          className="pointer-events-none fixed z-20"
          style={{ left: `${fx.castUv.x * 100}%`, top: `${(1 - fx.castUv.y) * 100}%` }}
        >
          <span className="absolute h-16 w-16 -translate-x-1/2 -translate-y-1/2">
            <span className="block h-full w-full animate-ping rounded-full border-2 border-sun" />
          </span>
          <span className="absolute left-7 top-3 -rotate-6 whitespace-nowrap font-hand text-3xl font-bold text-sun">Now!</span>
        </div>
      )}

    </section>
  )
}

// 낚은 어종 도감 카드 — 박스 대신 헤어라인과 타이포만으로
function CatchCard({ sp, onRelease }) {
  const root = useRef()

  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from(root.current, { autoAlpha: 0, y: 30, scale: 0.96, duration: 0.9, ease: 'back.out(1.6)', delay: 0.5 })
      gsap.from('[data-card]', { autoAlpha: 0, y: 14, duration: 0.7, ease: 'power3.out', stagger: 0.05, delay: 0.65 })
    }, root)
    return () => ctx.revert()
  }, [sp])

  return (
    <div className="pointer-events-auto absolute bottom-28 left-5 right-5 z-10 md:bottom-auto md:left-auto md:right-[8vw] md:top-1/2 md:w-80 md:-translate-y-1/2">
    <div ref={root} className="glass p-6 md:p-7">
      <p data-card className="flex items-center gap-2">
        <span className="-rotate-3 font-hand text-2xl font-bold text-sun">Got one!</span>
        <span className="label ml-auto text-cream/60">{sp.no}</span>
        <span className="pill border-sun/70 text-sun">{sp.rarity}</span>
      </p>
      <p data-card className="mt-2 font-display text-3xl font-black leading-none md:text-4xl">{sp.name}</p>
      <p data-card className="mt-2 text-[13px] text-cream/70">
        {sp.ko} · <i>{sp.latin}</i>
      </p>
      <dl data-card className="mt-5 grid grid-cols-3 gap-3">
        {[
          ['Depth', sp.depth],
          ['Length', sp.length],
          ['Weight', sp.weight],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl bg-cream/[0.08] px-3 py-2">
            <dt className="label text-[9px] text-cream/55">{k}</dt>
            <dd className="mt-0.5 whitespace-nowrap font-display text-[13px] font-bold">{v}</dd>
          </div>
        ))}
      </dl>
      <p data-card className="mt-4 text-[13px] leading-relaxed text-cream/80">{sp.note}</p>
      <div data-card className="mt-5 flex items-center gap-3">
        <button
          type="button"
          onClick={onRelease}
          className="rounded-full bg-sun px-4 py-2 font-display text-[13px] font-bold text-deep transition-transform duration-300 ease-pop hover:scale-105"
        >
          놓아주고 다시 던지기
        </button>
        <button type="button" onClick={() => nav.goTo(2)} className="font-display text-[13px] font-bold text-cream/85 transition-colors hover:text-sun">
          도감 보기 →
        </button>
      </div>
    </div>
    </div>
  )
}
