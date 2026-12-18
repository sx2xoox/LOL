import { useEffect } from 'react'
import { useStore } from '../lib/store'
import { fx, nav } from '../lib/fx'
import { CHAPTERS } from '../config'

// ─────────────────────────────────────────────────────────────
//  휠 한 번 = 챕터 하나. 페이지 자체는 스크롤하지 않는다(무대 100svh 고정).
//  카메라·텍스트 전환은 chapter 값 변화에 맞춰 각자 애니메이션.
//  트랙패드 관성: 한 제스처(이벤트 간격 < 200ms)는 한 번만 넘어가게 소비.
// ─────────────────────────────────────────────────────────────
const LOCK_MS = 1350

export function useChapterNav() {
  useEffect(() => {
    let locked = false
    let lockTimer = 0
    const last = CHAPTERS.length - 1

    const goTo = (i) => {
      const { chapter, ready } = useStore.getState()
      if (!ready) return
      const next = Math.max(0, Math.min(last, i))
      if (next === chapter) return
      useStore.getState().setChapter(next)
      locked = true
      clearTimeout(lockTimer)
      lockTimer = setTimeout(() => (locked = false), fx.reducedMotion ? 400 : LOCK_MS)
    }
    nav.goTo = goTo
    const step = (d) => !locked && goTo(useStore.getState().chapter + d)

    let lastWheel = 0
    let consumed = false
    let acc = 0
    const onWheel = (e) => {
      if (e.ctrlKey) return
      e.preventDefault()
      const now = performance.now()
      if (now - lastWheel > 200) {
        consumed = false
        acc = 0
      }
      lastWheel = now
      if (locked || consumed) return
      acc += e.deltaY * (e.deltaMode === 1 ? 16 : 1)
      if (Math.abs(acc) > 24) {
        consumed = true
        step(Math.sign(acc))
      }
    }

    let touch = null
    const onTouchStart = (e) => {
      const t = e.touches[0]
      touch = { x: t.clientX, y: t.clientY, time: performance.now() }
    }
    const onTouchEnd = (e) => {
      if (!touch) return
      const t = e.changedTouches[0]
      const dx = t.clientX - touch.x
      const dy = touch.y - t.clientY
      const quick = performance.now() - touch.time < 650
      touch = null
      if (quick && Math.abs(dy) > 48 && Math.abs(dy) > Math.abs(dx) * 1.3) step(Math.sign(dy))
    }

    const onKey = (e) => {
      const map = { ArrowDown: 1, PageDown: 1, ' ': 1, ArrowUp: -1, PageUp: -1 }
      if (e.key in map) {
        e.preventDefault()
        step(map[e.key])
      } else if (e.key === 'Home') goTo(0)
      else if (e.key === 'End') goTo(last)
    }

    window.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchend', onTouchEnd)
      window.removeEventListener('keydown', onKey)
      clearTimeout(lockTimer)
    }
  }, [])
}

// 커서/터치 위치 → fx.mouse (NDC)
export function usePointer() {
  useEffect(() => {
    const set = (x, y) => {
      fx.mouse.x = (x / window.innerWidth) * 2 - 1
      fx.mouse.y = -(y / window.innerHeight) * 2 + 1
      fx.lastMove = performance.now()
    }
    const onMove = (e) => {
      if (e.pointerType === 'touch' && !e.isPrimary) return
      set(e.clientX, e.clientY)
      if (e.pointerType !== 'touch') fx.pointerActive = true
    }
    const onDown = (e) => {
      set(e.clientX, e.clientY)
      if (e.pointerType === 'touch') fx.pointerActive = true
    }
    const onUp = (e) => {
      if (e.pointerType === 'touch') fx.pointerActive = false
    }
    const onLeave = () => (fx.pointerActive = false)
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown, { passive: true })
    window.addEventListener('pointerup', onUp, { passive: true })
    window.addEventListener('pointercancel', onUp, { passive: true })
    document.documentElement.addEventListener('mouseleave', onLeave)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      document.documentElement.removeEventListener('mouseleave', onLeave)
    }
  }, [])
}
