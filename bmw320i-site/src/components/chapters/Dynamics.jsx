import { Kicker, Line, Rule } from './Chapters'
import { DYNAMICS } from '../../config'

export function Dynamics() {
  return (
    <div className="absolute inset-x-5 top-[84px] md:inset-x-auto md:right-10 md:top-1/2 md:w-[min(30vw,380px)] md:-translate-y-1/2">
      <Kicker no="02">M Sport Dynamics</Kicker>
      <h2 className="wide mt-5 text-[clamp(1.9rem,3.4vw,3.4rem)] font-[900] uppercase leading-[0.92] tracking-[-0.02em] text-bone">
        <Line>M Sport</Line>
        <Line>Dynamics</Line>
      </h2>
      <p data-fade className="mt-4 hidden max-w-[36ch] text-[13px] leading-[1.8] text-bone/60 md:block">
        19인치 바이컬러 휠과 측면을 길게 가르는 캐릭터 라인. 서 있어도 달리는 자세.
      </p>
      <dl className="mt-5 md:mt-8">
        {DYNAMICS.map(([k, v]) => (
          <div key={k}>
            <Rule />
            <div className="flex items-baseline justify-between gap-4 py-[9px] font-mono text-[10px] tracking-[0.14em] md:py-[11px] md:text-[11px]">
              <dt className="text-mute">
                <Line>{k}</Line>
              </dt>
              <dd className="text-right text-bone">
                <Line>{v}</Line>
              </dd>
            </div>
          </div>
        ))}
        <Rule />
      </dl>
    </div>
  )
}
