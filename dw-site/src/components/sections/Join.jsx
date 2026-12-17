import { useRef } from 'react'
import { SERVER } from '../../config'
import { useReveal } from '../../hooks/useReveal'
import { SplitChars } from '../dom/SplitChars'
import { CopyButton } from '../dom/CopyButton'

const FACTS = [
  ['Édition', SERVER.version],
  ['Ouvert', SERVER.uptime],
  ['Région', 'Korea'],
]

export function Join() {
  const ref = useRef()
  useReveal(ref)

  return (
    <section
      ref={ref}
      id="join"
      data-chapter="3"
      className="relative flex h-[100svh] flex-col justify-center overflow-hidden px-6 md:px-[8vw]"
    >
      <div className="max-w-3xl -translate-y-[8svh] md:translate-y-0">
        <p data-reveal="fade" className="label mb-6">04 — Join Server</p>
        <h2 className="font-serif text-[clamp(4rem,12vw,11rem)] font-light italic leading-[0.88] tracking-[-0.02em]">
          <SplitChars text="Descendez." />
        </h2>
        <p data-reveal="fade" className="mt-5 max-w-sm text-[12px] font-light leading-relaxed tracking-[0.06em] text-ivory/60 md:text-[13px]">
          주소를 복사해 멀티플레이 서버에 추가하세요. 첫 찌는 우리가 드립니다.
        </p>

        <span data-reveal="line" className="mb-8 mt-10 block h-px w-full max-w-xl bg-ivory/15" />

        <div data-reveal="fade">
          <CopyButton variant="hero" />
        </div>

        <dl data-reveal="fade" className="mt-12 flex flex-wrap gap-x-10 gap-y-4">
          {FACTS.map(([k, v]) => (
            <div key={k}>
              <dt className="label text-ivory/40">{k}</dt>
              <dd className="mt-1 font-serif text-lg italic text-ivory/90">{v}</dd>
            </div>
          ))}
          <div>
            <dt className="label text-ivory/40">Société</dt>
            <dd className="mt-1">
              <a href={SERVER.discord} className="font-serif text-lg italic text-ivory/90 underline decoration-champagne/50 underline-offset-4 transition-colors hover:text-champagne">
                Discord
              </a>
            </dd>
          </div>
        </dl>
      </div>

      <p data-reveal="fade" className="label absolute bottom-20 left-6 right-6 text-[9px] text-ivory/30 md:bottom-24 md:left-[8vw]">
        © MMXXVI {SERVER.tag} — Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.
      </p>
    </section>
  )
}
