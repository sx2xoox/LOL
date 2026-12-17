import { Suspense, lazy, useEffect } from 'react'
import { fx } from './lib/fx'
import { useSmoothScroll } from './hooks/useSmoothScroll'
import { Header } from './components/dom/Header'
import { ChapterNav } from './components/dom/ChapterNav'
import { Cursor } from './components/dom/Cursor'
import { Loader } from './components/dom/Loader'
import { Intro } from './components/sections/Intro'
import { CastCatch } from './components/sections/CastCatch'
import { Species } from './components/sections/Species'
import { Join } from './components/sections/Join'

// three.js 번들은 지연 로드 → 타이포와 로더가 먼저 뜸
const Scene = lazy(() => import('./components/canvas/Scene'))

export default function App() {
  useSmoothScroll()

  // 전역 포인터 → 셰이더/3D 패럴랙스용 정규화 좌표
  useEffect(() => {
    const onMove = (e) => {
      fx.mouse.x = e.clientX / window.innerWidth
      fx.mouse.y = 1 - e.clientY / window.innerHeight
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onMove, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onMove)
    }
  }, [])

  return (
    <>
      <Suspense fallback={null}>
        <Scene />
      </Suspense>

      <Header />
      <main className="relative z-10 overflow-x-clip">
        <Intro />
        <CastCatch />
        <Species />
        <Join />
      </main>
      <ChapterNav />
      <Cursor />
      <Loader />
    </>
  )
}
