import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import gsap from 'gsap'
import { useCarAsset } from '../../lib/carAsset'
import { useStore } from '../../lib/store'
import { PAINTS } from '../../config'

// 차 밑 부드러운 접지 그림자 (캔버스 방사형 그라디언트)
function useShadowTexture() {
  return useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const g = c.getContext('2d')
    const grd = g.createRadialGradient(128, 128, 10, 128, 128, 128)
    grd.addColorStop(0, 'rgba(0,0,0,0.95)')
    grd.addColorStop(0.55, 'rgba(0,0,0,0.6)')
    grd.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, 256, 256)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [])
}

export function Car() {
  const asset = useCarAsset()
  const { geometry, material, matrix, dims, lamps } = asset
  const u = material.userData.uniforms
  const shadow = useShadowTexture()
  const headL = useRef(), headR = useRef()

  const mesh = useMemo(() => {
    const m = new THREE.Mesh(geometry, material)
    m.matrixAutoUpdate = false
    m.matrix.copy(matrix)
    return m
  }, [geometry, material, matrix])

  // 헤드램프 스포트라이트 (바닥에 빛 웅덩이)
  const spots = useMemo(() => {
    const make = (p) => {
      const s = new THREE.SpotLight('#dfe9ff', 0, 14, 0.42, 0.65, 1.6)
      s.position.copy(p)
      s.target.position.set(p.x + 6, 0, p.z * 1.4)
      return s
    }
    return [make(lamps.headL), make(lamps.headR)]
  }, [lamps])

  useEffect(() => {
    u.uReveal.value = 0
    const unsub = []
    // 등장: 파티클이 모인 뒤 앞에서 뒤로 차체가 드러난다
    const reveal = (to, delay = 0) => gsap.to(u.uReveal, { value: to, duration: 1.9, delay, ease: 'power2.inOut', overwrite: true })
    const onReady = (ready) => ready && reveal(useStore.getState().mode === 'model' ? 1 : 0, 2.1)
    if (useStore.getState().ready) onReady(true)
    unsub.push(useStore.subscribe((s, p) => s.ready !== p.ready && onReady(s.ready)))
    unsub.push(useStore.subscribe((s, p) => s.mode !== p.mode && reveal(s.mode === 'model' ? 1 : 0)))

    // 외장 컬러
    const applyPaint = (id, instant) => {
      const p = PAINTS.find((x) => x.id === id) || PAINTS[0]
      const dur = instant ? 0 : 1.1
      if (!p.recolor) {
        // 블랙 사파이어 = 원본 텍스처로 복귀
        gsap.to(u.uRecolor, { value: 0, duration: dur, ease: 'power2.inOut', overwrite: true })
        return
      }
      const target = new THREE.Color(p.hex).convertSRGBToLinear()
      if (u.uRecolor.value < 0.01) u.uPaint.value.copy(target)
      const from = u.uPaint.value.clone()
      const st = { t: 0 }
      gsap.to(u.uRecolor, { value: 1, duration: dur, ease: 'power2.inOut', overwrite: true })
      gsap.to(st, {
        t: 1,
        duration: dur,
        ease: 'power2.inOut',
        overwrite: true,
        onUpdate: () => u.uPaint.value.lerpColors(from, target, st.t),
      })
    }
    applyPaint(useStore.getState().paint, true)
    unsub.push(useStore.subscribe((s, p) => s.paint !== p.paint && applyPaint(s.paint)))

    // 라이트
    const applyLights = (on, instant) => {
      const d = instant ? 0 : 0.5
      gsap.to(u.uHead, { value: on ? 1 : 0, duration: d, ease: on ? 'steps(3)' : 'power2.out', overwrite: true })
      gsap.to(u.uTail, { value: on ? 1 : 0.12, duration: d, overwrite: true })
      spots.forEach((s) => gsap.to(s, { intensity: on ? 22 : 0, duration: d, overwrite: true }))
    }
    applyLights(useStore.getState().lights, true)
    unsub.push(useStore.subscribe((s, p) => s.lights !== p.lights && applyLights(s.lights)))
    return () => unsub.forEach((f) => f())
  }, [u, spots])

  return (
    <group>
      <primitive object={mesh} />
      {spots.map((s, i) => (
        <group key={i}>
          <primitive object={s} />
          <primitive object={s.target} />
        </group>
      ))}
      <mesh rotation-x={-Math.PI / 2} position-y={0.004} renderOrder={-1}>
        <planeGeometry args={[dims.length * 1.25, dims.width * 1.9]} />
        <meshBasicMaterial map={shadow} transparent depthWrite={false} opacity={0.9} />
      </mesh>
    </group>
  )
}
