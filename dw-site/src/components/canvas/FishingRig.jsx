import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { QuadraticBezierLine } from '@react-three/drei'
import * as THREE from 'three'
import { FISHING } from '../../config'
import { fx } from '../../lib/fx'
import { rig } from '../../lib/rig'
import { useStore } from '../../lib/store'
import { clamp, smooth as smoothK } from '../../lib/math'

const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
const raycaster = new THREE.Raycaster()
const ndc = new THREE.Vector2()
const tmp = new THREE.Vector3()
const mid = new THREE.Vector3()

// 화면 uv → z=0 평면 위의 월드 좌표.
// 배경 셰이더는 화면 고정이므로, 카메라가 패럴랙스로 움직여도 찌가 리플 중심에 붙어 있도록 매 프레임 재투영합니다.
function uvToWorld(uv, camera, out) {
  ndc.set(uv.x * 2 - 1, uv.y * 2 - 1)
  raycaster.setFromCamera(ndc, camera)
  raycaster.ray.intersectPlane(plane, out)
  return out
}

export function FishingRig() {
  const bobber = useRef()
  const line = useRef()

  const geo = useMemo(
    () => ({
      top: new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      bottom: new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      stick: new THREE.CylinderGeometry(0.08, 0.08, 1.2, 6),
    }),
    [],
  )
  const mats = useMemo(
    () => ({
      red: new THREE.MeshPhysicalMaterial({ color: '#FF5A4E', roughness: 0.3, clearcoat: 1 }),
      white: new THREE.MeshPhysicalMaterial({ color: '#FFF7EA', roughness: 0.3, clearcoat: 1 }),
      stick: new THREE.MeshPhysicalMaterial({ color: '#FFC857', roughness: 0.4 }),
    }),
    [],
  )

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1)
    const { phase } = useStore.getState()
    const t = state.clock.elapsedTime
    const tipPos = rig.rodTip
    const b = bobber.current.position
    uvToWorld(fx.castUv, state.camera, rig.landing)
    const land = rig.landing
    let sag = 0.25

    if (phase === 'casting') {
      // 포물선 비행: 힘이 셀수록 높게 날아감
      const k = clamp((fx.now - fx.castStart) / (FISHING.flight / 1000))
      b.lerpVectors(tipPos, land, k)
      b.y += Math.sin(Math.PI * k) * (0.5 + fx.power * 0.9)
      sag = 0.05 + (1 - k) * 0.1
    } else if (phase === 'waiting') {
      b.copy(land)
      b.y += Math.sin(t * 2.2) * 0.015
      sag = 0.35
    } else if (phase === 'bite') {
      // 입질: 찌가 툭툭 잠김
      const s = fx.now - fx.biteStart
      b.copy(land)
      b.y -= Math.abs(Math.sin(s * 15)) * 0.07 + 0.02
      b.x += Math.sin(s * 31) * 0.012
      sag = 0.02
    } else if (phase === 'caught') {
      // 물고기와 함께 낚싯대 끝으로 감겨 올라옴
      const k = clamp((fx.now - fx.catchStart) / 0.6)
      tmp.set(0, -0.45 * rig.scale, 0).add(tipPos)
      b.lerpVectors(land, tmp, smoothK(k))
      sag = 0.02
    } else {
      // idle / charging / missed: 낚싯대 끝에 매달려 흔들림
      const sway = Math.sin(t * 1.4) * 0.04
      tmp.set(sway, -0.5 * rig.scale, Math.cos(t * 1.1) * 0.02)
      b.lerp(tmp.add(tipPos), 1 - Math.exp(-9 * dt)) // 프레임레이트 독립
      sag = 0.04
    }

    rig.bobber.copy(b)
    const s = 0.055 * clamp(0.75 + rig.scale * 0.3, 0.6, 1.1)
    bobber.current.scale.setScalar(s)

    // 낚싯줄: 낚싯대 끝 → 찌, 가운데가 처지는 2차 베지어
    mid.lerpVectors(tipPos, b, 0.5)
    mid.y -= sag * tipPos.distanceTo(b)
    line.current?.setPoints(tipPos, b, mid)
  })

  return (
    <>
      <QuadraticBezierLine
        ref={line}
        start={[0, 0, 0]}
        end={[0, -0.5, 0]}
        color="#FFF7EA"
        lineWidth={1}
        transparent
        opacity={0.7}
        segments={24}
      />
      <group ref={bobber}>
        <mesh geometry={geo.top} material={mats.red} />
        <mesh geometry={geo.bottom} material={mats.white} />
        <mesh geometry={geo.stick} material={mats.stick} position={[0, 1.4, 0]} />
      </group>
    </>
  )
}
