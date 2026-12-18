import { lazy, Suspense } from 'react'
import { useChapterNav, usePointer } from './hooks/useChapterNav'
import { Loader } from './components/dom/Loader'
import { Header } from './components/dom/Header'
import { ChapterIndicator } from './components/dom/ChapterIndicator'
import { ModeToggle } from './components/dom/ModeToggle'
import { Chapters } from './components/chapters/Chapters'

const Experience = lazy(() => import('./components/canvas/Experience'))

export default function App() {
  useChapterNav()
  usePointer()
  return (
    <>
      <Suspense fallback={null}>
        <Experience />
      </Suspense>
      <main className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
        <Chapters />
      </main>
      <Header />
      <ChapterIndicator />
      <ModeToggle />
      <Loader />
    </>
  )
}
