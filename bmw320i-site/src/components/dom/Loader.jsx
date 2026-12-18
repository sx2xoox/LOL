import { useEffect, useState } from 'react'
import { useStore } from '../../lib/store'

export function Loader() {
  const progress = useStore((s) => s.progress)
  const ready = useStore((s) => s.ready)
  const [gone, setGone] = useState(false)
  useEffect(() => {
    if (!ready) return
    const id = setTimeout(() => setGone(true), 1200)
    return () => clearTimeout(id)
  }, [ready])
  if (gone) return null
  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-ink transition-opacity duration-1000 ${ready ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
      role="status"
      aria-live="polite"
    >
      <div className="w-[min(70vw,320px)]">
        <div className="mb-3 flex justify-between font-mono text-[10px] tracking-[0.22em] text-mute">
          <span>LOADING 320i</span>
          <span className="tabular-nums text-bone">{String(Math.round(progress)).padStart(3, '0')}</span>
        </div>
        <div className="h-px w-full bg-line">
          <div className="h-px bg-bone transition-[width] duration-300" style={{ width: `${progress}%` }} />
        </div>
      </div>
    </div>
  )
}
