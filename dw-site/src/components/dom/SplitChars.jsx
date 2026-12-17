// 글자 단위로 쪼개 마스크 안에서 떠오르게 합니다. 이탤릭 기울기가 잘리지 않도록 여백을 둡니다.
export function SplitChars({ text, className = '' }) {
  const words = text.split(' ')
  return (
    <span className={className} aria-label={text} role="text">
      {words.map((word, wi) => (
        <span key={wi} aria-hidden="true">
          <span className="-mx-[0.1em] inline-block overflow-hidden whitespace-nowrap px-[0.1em] pb-[0.12em] align-bottom">
            {[...word].map((c, ci) => (
              <span key={ci} data-reveal="char" className="inline-block will-change-transform">
                {c}
              </span>
            ))}
          </span>
          {wi < words.length - 1 && ' '}
        </span>
      ))}
    </span>
  )
}
