// M 트라이컬러 — 아주 작게만 쓴다
export function Tricolor({ className = '' }) {
  return (
    <span aria-hidden className={`inline-flex h-[2px] w-6 ${className}`}>
      <span className="flex-1 bg-m1" />
      <span className="flex-1 bg-m2" />
      <span className="flex-1 bg-m3" />
    </span>
  )
}
