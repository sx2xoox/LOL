import { Kicker, Line } from './Chapters'
import { POWER } from '../../config'

export function Powertrain() {
  return (
    <>
      <div className="absolute left-5 top-[84px] md:left-10 md:top-[120px]">
        <Kicker no="03">Powertrain & Cockpit</Kicker>
        <h2 className="wide mt-5 text-[clamp(1.9rem,3.4vw,3.4rem)] font-[900] uppercase leading-[0.92] tracking-[-0.02em] text-bone">
          <Line>Powertrain</Line>
          <Line>& Cockpit</Line>
        </h2>
        <p data-fade className="mt-4 hidden max-w-[34ch] text-[13px] leading-[1.8] text-bone/60 md:block">
          B48 트윈파워 터보와 8단 스텝트로닉. 운전석을 향해 기울어진 커브드 디스플레이.
        </p>
      </div>

      <dl className="absolute inset-x-5 bottom-[96px] grid grid-cols-2 gap-y-6 md:inset-x-10 md:bottom-[140px] md:grid-cols-4">
        {POWER.map((p) => (
          <div key={p.k} className="relative pl-4 md:pl-6">
            <span data-rule aria-hidden className="absolute left-0 top-0 block h-full w-px origin-top bg-line" />
            <dt className="label">
              <Line>{p.k}</Line>
            </dt>
            <dd className="mt-2">
              <Line className="wide text-[clamp(2rem,4.6vw,4.6rem)] font-[900] leading-none tracking-[-0.03em] text-bone">{p.v}</Line>
              <Line className="mt-2 font-mono text-[10px] tracking-[0.12em] text-bone/80 md:text-[11px]">{p.unit}</Line>
              <span data-fade className="mt-1 block text-[11px] text-mute">
                {p.ko}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </>
  )
}
