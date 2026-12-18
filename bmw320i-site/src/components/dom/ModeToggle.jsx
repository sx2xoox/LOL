import { useStore } from '../../lib/store'

// 실사 ↔ 파티클 토글 (우측 하단 고정). 04 컨피그 패널에서도 같은 상태를 쓴다
export function Segmented({ value, options, onChange, label, className = '' }) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex border border-line ${className}`}>
      {options.map((o, i) => (
        <button
          key={o.id}
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`relative px-3 py-2 font-mono text-[10px] uppercase tracking-[0.2em] transition-colors duration-300 md:px-4 ${
            i > 0 ? 'border-l border-line' : ''
          } ${value === o.id ? 'text-bone' : 'text-mute hover:text-bone/80'}`}
        >
          {o.label}
          <span aria-hidden className={`absolute inset-x-0 -bottom-px h-px bg-m1 transition-opacity ${value === o.id ? 'opacity-100' : 'opacity-0'}`} />
        </button>
      ))}
    </div>
  )
}

export const MODES = [
  { id: 'model', label: 'Model' },
  { id: 'particle', label: 'Particle' },
]

export function ModeToggle() {
  const mode = useStore((s) => s.mode)
  const setMode = useStore((s) => s.setMode)
  const ready = useStore((s) => s.ready)
  return (
    <div className={`fixed bottom-0 right-0 z-30 px-5 pb-5 transition-opacity duration-700 md:px-10 md:pb-8 ${ready ? 'opacity-100' : 'opacity-0'}`}>
      <div className="label mb-3 hidden text-right md:block">Render</div>
      <Segmented label="렌더 모드" value={mode} options={MODES} onChange={setMode} />
    </div>
  )
}
