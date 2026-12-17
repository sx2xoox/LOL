import { useRef } from 'react'
import { SERVER } from '../../config'
import { useReveal } from '../../hooks/useReveal'
import { SplitChars } from '../dom/SplitChars'
import { CopyButton } from '../dom/CopyButton'

const FACTS = [
  ['Edition', SERVER.version],
  ['Open', SERVER.uptime],
  ['Region', 'Korea'],
]

export function Join() {
  const ref = useRef()
  useReveal(ref)

  return (
    <section
      ref={ref}
      id="join"
      data-chapter="3"
      className="relative h-[100svh]"
    >
      <div data-scrub className="absolute inset-0 flex flex-col justify-center px-6 md:px-[8vw]">
      <div className="max-w-5xl -translate-y-[6svh] md:-translate-y-[3svh]">
        <p data-reveal="fade" className="label mb-5">04 — Join Server</p>
        <h2 className="relative font-display text-[clamp(3rem,7.2vw,6.8rem)] font-black uppercase leading-[0.88]">
          <SplitChars text="Come fish" />
          <br />
          <SplitChars text="with us." />
          <span data-reveal="fade" className="absolute -bottom-[0.6em] left-[42%] block -rotate-6 font-hand text-[clamp(1.5rem,2.8vw,2.4rem)] font-bold normal-case leading-none tracking-normal text-sun md:left-[55%]">
            see you on the water ~
          </span>
        </h2>
        <p data-reveal="fade" className="mt-12 max-w-sm text-[14px] leading-relaxed text-cream/80 md:text-[15px]">
          주소를 복사해서 멀티플레이 서버에 추가하면 끝. 첫 낚싯대는 우리가 준다.
        </p>

        <div data-reveal="fade" className="mt-8">
          <CopyButton variant="hero" />
        </div>

        <dl data-reveal="fade" className="mt-10 flex flex-wrap gap-x-10 gap-y-4">
          {FACTS.map(([k, v]) => (
            <div key={k}>
              <dt className="label text-cream/55">{k}</dt>
              <dd className="mt-1 font-display text-lg font-bold">{v}</dd>
            </div>
          ))}
          <div>
            <dt className="label text-cream/55">Community</dt>
            <dd className="mt-1">
              <a href={SERVER.discord} className="font-display text-lg font-bold underline decoration-sun decoration-2 underline-offset-4 transition-colors hover:text-sun">
                Discord ↗
              </a>
            </dd>
          </div>
        </dl>
      </div>

      <p data-reveal="fade" className="absolute bottom-20 left-6 right-6 text-[11px] text-cream/45 md:bottom-24 md:left-[8vw]">
        © 2026 {SERVER.tag} — Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.
      </p>
      </div>
    </section>
  )
}
