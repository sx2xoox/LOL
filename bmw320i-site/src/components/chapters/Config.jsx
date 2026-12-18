import { Kicker, Line, Rule } from './Chapters'
import { Segmented, MODES } from '../dom/ModeToggle'
import { useStore } from '../../lib/store'
import { PAINTS } from '../../config'

function Row({ title, children, value }) {
  return (
    <div>
      <Rule />
      <div className="flex items-center justify-between gap-4 py-3">
        <div>
          <div className="label">
            <Line>{title}</Line>
          </div>
          {value && (
            <div data-fade className="mt-1 text-[11px] text-bone/70">
              {value}
            </div>
          )}
        </div>
        <div data-fade className="pointer-events-auto">
          {children}
        </div>
      </div>
    </div>
  )
}

export function Config() {
  const paint = useStore((s) => s.paint)
  const setPaint = useStore((s) => s.setPaint)
  const lights = useStore((s) => s.lights)
  const setLights = useStore((s) => s.setLights)
  const mode = useStore((s) => s.mode)
  const setMode = useStore((s) => s.setMode)
  const current = PAINTS.find((p) => p.id === paint)

  return (
    <div className="absolute inset-x-5 bottom-[84px] md:inset-x-auto md:bottom-auto md:left-10 md:top-1/2 md:w-[min(32vw,400px)] md:-translate-y-1/2">
      <Kicker no="04">Signature Light & Config</Kicker>
      <h2 className="wide mt-5 text-[clamp(1.9rem,3.4vw,3.4rem)] font-[900] uppercase leading-[0.92] tracking-[-0.02em] text-bone">
        <Line>Signature</Line>
        <Line>Light</Line>
      </h2>
      <p data-fade className="mt-4 hidden max-w-[36ch] text-[13px] leading-[1.8] text-bone/60 md:block">
        입체적인 L자 테일램프. 색을 고르고, 불을 켜고, 차체를 입자로 풀어 본다.
      </p>

      <div className="mt-5 md:mt-8">
        <Row title="Exterior" value={`${current.name} — ${current.ko}`}>
          <div role="radiogroup" aria-label="외장 컬러" className="flex gap-2">
            {PAINTS.map((p) => (
              <button
                key={p.id}
                role="radio"
                aria-checked={paint === p.id}
                aria-label={p.ko}
                title={p.name}
                onClick={() => setPaint(p.id)}
                className={`relative grid h-8 w-8 place-items-center border transition-colors ${paint === p.id ? 'border-bone' : 'border-line hover:border-bone/50'}`}
              >
                <span className="block h-5 w-5" style={{ background: p.swatch }} />
                <span aria-hidden className={`absolute inset-x-0 -bottom-[3px] h-px bg-m1 transition-opacity ${paint === p.id ? 'opacity-100' : 'opacity-0'}`} />
              </button>
            ))}
          </div>
        </Row>
        <Row title="Lights">
          <Segmented
            label="헤드램프"
            value={lights ? 'on' : 'off'}
            options={[
              { id: 'on', label: 'On' },
              { id: 'off', label: 'Off' },
            ]}
            onChange={(v) => setLights(v === 'on')}
          />
        </Row>
        <Row title="Render">
          <Segmented label="렌더 모드" value={mode} options={MODES} onChange={setMode} />
        </Row>
        <Rule />
      </div>
      <p data-fade className="mt-4 font-mono text-[9px] leading-relaxed tracking-[0.12em] text-mute/80">
        INDEPENDENT CONCEPT — NOT AN OFFICIAL BMW WEBSITE
      </p>
    </div>
  )
}
