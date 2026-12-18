import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import gsap from 'gsap'
import { useFrame, useThree } from '@react-three/fiber'
import { useStore } from '../../lib/store'
import { fx } from '../../lib/fx'
import { SHOTS } from '../../config'

const D2R = Math.PI / 180

// 세로 화면 값: 지정 안 한 항목은 가로 화면 값 그대로
const mobileOf = (s, dAz = 0, el) => ({
  maz: (s.m?.az ?? s.az) + dAz,
  mel: el ?? s.m?.el ?? s.el,
  mr: s.m?.r ?? 1,
  mtx: s.m?.tx ?? 0,
  mty: s.m?.ty ?? 0,
  mtz: s.m?.tz ?? 0,
})

// 챕터마다 구면 좌표(az·el·r) + 타깃 + 화각을 보간 → 차 주위를 실제로 돌면서 줌인
export function CameraRig() {
  const camera = useThree((s) => s.camera)
  const st = useMemo(() => {
    const s = SHOTS[0]
    // 로딩 직후: 멀리서 낮게 시작해 01 컷으로 다가온다
    return { az: s.az - 22, el: 1.2, r: s.r * 1.55, tx: s.target[0], ty: s.target[1], tz: s.target[2], fov: s.fov + 4, ...mobileOf(s, -22, 1.2) }
  }, [])
  const target = useMemo(() => new THREE.Vector3(), [])

  useEffect(() => {
    const to = (i, dur, delay = 0) => {
      const s = SHOTS[i]
      gsap.to(st, {
        az: s.az,
        el: s.el,
        r: s.r,
        tx: s.target[0],
        ty: s.target[1],
        tz: s.target[2],
        fov: s.fov,
        ...mobileOf(s),
        duration: fx.reducedMotion ? 0.01 : dur,
        delay,
        ease: 'power3.inOut',
        overwrite: true,
      })
    }
    const unsub = [
      useStore.subscribe((s, p) => s.ready && !p.ready && to(s.chapter, 4.2, 0.4)),
      useStore.subscribe((s, p) => s.chapter !== p.chapter && to(s.chapter, 1.75)),
    ]
    if (useStore.getState().ready) to(useStore.getState().chapter, 4.2, 0.4)
    return () => unsub.forEach((f) => f())
  }, [st])

  useFrame((state, delta) => {
    const k = 1 - Math.exp(-delta * 3.2)
    fx.smooth.x += (fx.mouse.x - fx.smooth.x) * k
    fx.smooth.y += (fx.mouse.y - fx.smooth.y) * k

    // 세로 화면이면 뒤로 물러나 차 전체가 들어오게
    const aspect = state.size.width / state.size.height
    // 세로 화면: 컷마다 정한 배수(m.r)까지, 가로 화면: 1 — 그 사이는 화면비로 보간
    const portrait = THREE.MathUtils.clamp((1.35 - aspect) / (1.35 - 0.5), 0, 1)
    const rMul = 1 + (st.mr - 1) * portrait
    const lerp = THREE.MathUtils.lerp
    const az = (lerp(st.az, st.maz, portrait) + fx.smooth.x * 2.8) * D2R
    const el = Math.max(0.6, lerp(st.el, st.mel, portrait) + fx.smooth.y * 1.4) * D2R
    const r = st.r * rMul
    target.set(st.tx + st.mtx * portrait, st.ty + st.mty * portrait, st.tz + st.mtz * portrait)
    camera.position.set(
      target.x + r * Math.cos(el) * Math.cos(az),
      target.y + r * Math.sin(el),
      target.z + r * Math.cos(el) * Math.sin(az)
    )
    camera.lookAt(target)
    if (Math.abs(camera.fov - st.fov) > 0.01) {
      camera.fov = st.fov
      camera.updateProjectionMatrix()
    }
  })
  return null
}
