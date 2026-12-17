import { useEffect, useState } from 'react'

// public/ 에 .glb 가 실제로 있는지 확인합니다.
// Vite 개발 서버는 없는 파일에도 index.html(200)을 돌려주므로 content-type 까지 봅니다.
// 반환: undefined(확인 중) | true | false
const cache = new Map()

export function useAssetAvailable(url) {
  const [ok, setOk] = useState(() => cache.get(url))

  useEffect(() => {
    if (cache.has(url)) {
      setOk(cache.get(url))
      return
    }
    let alive = true
    fetch(url, { method: 'HEAD', cache: 'no-store' })
      .then((r) => {
        const type = r.headers.get('content-type') || ''
        return r.ok && !type.includes('text/html')
      })
      .catch(() => false)
      .then((v) => {
        cache.set(url, v)
        if (alive) setOk(v)
        if (!v) console.info(`[DW] ${url} 없음 → 임시 3D 도형(Fallback)으로 표시합니다.`)
      })
    return () => {
      alive = false
    }
  }, [url])

  return ok
}
