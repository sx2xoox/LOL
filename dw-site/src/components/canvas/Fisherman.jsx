import { Suspense, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { ASSETS } from '../../config'
import { fx } from '../../lib/fx'
import { rig } from '../../lib/rig'
import { useStore } from '../../lib/store'
import { clamp, damp, lerp, smooth } from '../../lib/math'
import { normalizeModel, replaceHeldRod } from '../../lib/three-utils'
import { useAssetAvailable } from '../../hooks/useAssetAvailable'
import { ErrorBoundary } from './ErrorBoundary'

// 챕터별 자세. x, y 는 화면 절반 폭/높이에 대한 비율, ry 는 몸 방향(라디안)
const KEYS_DESKTOP = [
  { x: 0.0, y: -0.55, z: 0.0, ry: 0.0, s: 0.92 }, // 01 INTRO — 중앙, 타이틀 뒤
  { x: 0.02, y: -0.45, z: 0.0, ry: 1.05, s: 0.8 }, // 02 CAST — 오른쪽 수면을 향해 옆모습
  { x: -0.55, y: -1.9, z: -1.0, ry: 0.9, s: 0.75 }, // 03 SPECIES — 심연으로 가라앉음 (물고기가 주인공)
  { x: 0.52, y: -0.45, z: 0.0, ry: -0.5, s: 0.9 }, // 04 JOIN — 오른쪽에서 다시 떠오름
]
const KEYS_MOBILE = [
  { x: 0.0, y: -0.72, z: 0.0, ry: 0.0, s: 0.62 },
  { x: 0.52, y: -0.12, z: 0.0, ry: -0.75, s: 0.5 }, // 오른쪽에서 왼쪽 수면을 향해
  { x: 0.2, y: -1.9, z: -1.0, ry: 0.4, s: 0.5 },
  { x: 0.0, y: -1.9, z: 0.0, ry: -0.25, s: 0.5 }, // 04: 텍스트 영역 확보
]

function sampleKeys(keys, p) {
  const i = clamp(Math.floor(p), 0, keys.length - 1)
  const j = Math.min(i + 1, keys.length - 1)
  // 챕터 사이 값도 그대로 쓰되, 키 근처에서만 살짝 머무르게 (선형 70% + smoothstep 30%)
  const u = clamp(p - i)
  const t = lerp(u, smooth(u), 0.3)
  const a = keys[i]
  const b = keys[j]
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
    ry: lerp(a.ry, b.ry, t),
    s: lerp(a.s, b.s, t),
  }
}

export function Fisherman() {
  const available = useAssetAvailable(ASSETS.fisherman)
  const group = useRef()
  const inner = useRef()
  const tip = useRef()

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1)
    const g = group.current
    const vp = state.viewport.getCurrentViewport(state.camera, [0, 0, 0])
    const k = sampleKeys(fx.isMobile ? KEYS_MOBILE : KEYS_DESKTOP, fx.progress)

    g.position.x = damp(g.position.x, (k.x * vp.width) / 2, 5, dt)
    g.position.y = damp(g.position.y, (k.y * vp.height) / 2, 5, dt)
    g.position.z = damp(g.position.z, k.z, 5, dt)
    g.scale.setScalar(damp(g.scale.x, k.s, 5, dt))

    // 마우스 패럴랙스: 몸 전체가 커서 쪽으로 살짝 돌아봄
    const mx = fx.mouse.x - 0.5
    const my = fx.mouse.y - 0.5
    const i = inner.current
    i.rotation.y = damp(i.rotation.y, k.ry + mx * 0.55, 3, dt)
    i.rotation.x = damp(i.rotation.x, -my * 0.16, 3, dt)
    i.position.y = Math.sin(state.clock.elapsedTime * 0.9) * 0.045 // 떠 있는 느낌

    if (tip.current) tip.current.getWorldPosition(rig.rodTip)
    rig.scale = g.scale.x
  })

  const fallback = <VoxelFisherman tipRef={tip} />

  return (
    <group ref={group} position={[0, -0.8, 0]}>
      <group ref={inner}>
        {available === true && (
          <ErrorBoundary fallback={fallback}>
            <Suspense fallback={null}>
              <GLBFisherman tipRef={tip} />
            </Suspense>
          </ErrorBoundary>
        )}
        {available === false && fallback}
      </group>
    </group>
  )
}

// ─────────────────────────────────────────────────────────────
//  실제 모델: /public/fisherman.glb (Tripo AI 등)
// ─────────────────────────────────────────────────────────────
function GLBFisherman({ tipRef }) {
  const { scene } = useGLTF(ASSETS.fisherman)
  const pose = useRef()
  const st = useRef({ armX: 0, foreX: 0, armZ: 0, leftZ: 0, leftX: 0, headY: 0, headX: 0, spineX: 0, lean: 0 })

  // 리깅된 모델(mixamo 뼈대)이면: 낚싯대를 손뼈에 붙인 단단한 낚싯대로 바꾸고 뼈를 직접 움직임
  const { model, bones, rod } = useMemo(() => {
    const model = normalizeModel(scene, 1.9, 'y', ASSETS.fishermanYaw)
    const bones = {}
    model.traverse((o) => {
      if (o.isBone) {
        bones[o.name.replace(/^mixamorig:?/, '')] = o
        o.userData.rest = o.quaternion.clone()
      }
    })
    const rod = bones.RightHand ? replaceHeldRod(model, bones.RightHand.name) : null
    return { model, bones, rod }
  }, [scene])

  useLayoutEffect(() => {
    if (rod?.tipObject) tipRef.current = rod.tipObject
  }, [rod, tipRef])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1)
    const t = state.clock.elapsedTime
    const { phase } = useStore.getState()
    const since = fx.now - fx.castStart
    const s = st.current

    // 목표 자세 (모델 공간 축 기준 각도). 오른팔 x 회전: − = 낚싯대를 뒤로 젖힘, + = 앞(수면)으로
    let armX = Math.sin(t * 1.1) * 0.04
    let foreX = 0
    let armZ = 0
    let leftZ = 0.12 + Math.sin(t * 1.3) * 0.06
    let leftX = Math.sin(t * 1.3 + 1) * 0.08
    let lean = 0
    let lambda = 7
    if (phase === 'charging') {
      armX = -0.35 - fx.power * 0.75
      foreX = -fx.power * 0.55
      armZ = -fx.power * 0.25
      lean = -fx.power * 0.12
    } else if (phase === 'casting') {
      const whip = since < 0.25
      armX = whip ? 0.85 : 0.45
      foreX = whip ? 0.5 : 0.2
      lean = whip ? 0.1 : 0.04
      lambda = whip ? 22 : 8
    } else if (phase === 'waiting') {
      armX = 0.4 + Math.sin(t * 0.8) * 0.03
      foreX = 0.15
    } else if (phase === 'bite') {
      armX = 0.45 + Math.sin(t * 38) * 0.06
      foreX = 0.15 + Math.sin(t * 31) * 0.05
      lambda = 14
    } else if (phase === 'caught') {
      armX = -0.55 // 낚싯대를 번쩍
      foreX = -0.35
      leftZ = 2.3 // 왼손 만세
      leftX = -0.2
      lean = -0.08
      lambda = 9
    } else if (phase === 'early' || phase === 'missed') {
      armX = 0.25
      leftZ = 0.5
      lean = 0.05
    }
    const mx = fx.mouse.x - 0.5
    const my = fx.mouse.y - 0.5

    s.armX = damp(s.armX, armX, lambda, dt)
    s.foreX = damp(s.foreX, foreX, lambda, dt)
    s.armZ = damp(s.armZ, armZ, lambda, dt)
    s.leftZ = damp(s.leftZ, leftZ, 6, dt)
    s.leftX = damp(s.leftX, leftX, 6, dt)
    s.headY = damp(s.headY, mx * 0.6, 4, dt)
    s.headX = damp(s.headX, -my * 0.3, 4, dt)
    s.spineX = Math.sin(t * 1.6) * 0.015 // 숨쉬기
    s.lean = damp(s.lean, lean, 6, dt)

    if (bones.RightArm) {
      // 부모 → 자식 순서로 (자식 회전축 계산에 부모의 현재 자세가 들어가야 함)
      poseBone(model, bones.Spine2, s.spineX, 0, 0)
      poseBone(model, bones.Head, s.headX, s.headY, Math.sin(t * 0.9) * 0.04 - mx * 0.08)
      poseBone(model, bones.RightArm, s.armX, 0, s.armZ)
      poseBone(model, bones.RightForeArm, s.foreX, 0, 0)
      poseBone(model, bones.LeftArm, s.leftX, 0, s.leftZ)
      poseBone(model, bones.LeftForeArm, 0, 0, s.leftZ > 1 ? 0.5 : 0)
      pose.current.rotation.x = s.lean
    } else {
      // 리깅 없는 정적 모델: 몸 전체 기울기로만 자세 표현
      let whole = 0
      if (phase === 'charging') whole = -fx.power * 0.22
      else if (phase === 'casting') whole = 0.12
      else if (phase === 'bite') whole = Math.sin(t * 40) * 0.025
      else if (phase === 'caught') whole = -0.15
      pose.current.rotation.x = damp(pose.current.rotation.x, whole, 6, dt)
    }
  })

  return (
    <group ref={pose}>
      <primitive object={model} />
      {!rod && <object3D ref={tipRef} position={ASSETS.fishermanRodTip} />}
    </group>
  )
}

// 뼈를 "모델 공간" 축(x: 좌우축 = 앞뒤로 젖힘, y: 위, z: 앞) 기준으로 rest 자세에서 회전
const _qa = new THREE.Quaternion()
const _qp = new THREE.Quaternion()
const _qm = new THREE.Quaternion()
const _e = new THREE.Euler()
function poseBone(root, bone, x, y, z) {
  if (!bone) return
  bone.quaternion.copy(bone.userData.rest)
  if (!x && !y && !z) return
  root.getWorldQuaternion(_qm)
  bone.parent.getWorldQuaternion(_qp)
  _qp.premultiply(_qm.invert()) // 부모 자세를 모델 공간으로
  _qa.setFromEuler(_e.set(x, y, z, 'YXZ'))
  // 모델 공간 회전 → 부모 로컬 공간으로 옮겨서 rest 앞에 곱함
  _qa.premultiply(_qp.clone().invert()).multiply(_qp)
  bone.quaternion.premultiply(_qa)
}

// ─────────────────────────────────────────────────────────────
//  Fallback: 아기자기한 비닐 피규어 어부 (2등신)
//  노란 비옷 + 버킷햇, 큰 머리·반짝이는 눈·볼터치. 매끈한 클리어코트라 햇살을 받으면 장난감처럼 빛납니다.
// ─────────────────────────────────────────────────────────────
const PALETTE = {
  skin: { color: '#FFDCC4', roughness: 0.5, sheen: 0.4, clearcoat: 0.3 },
  coat: { color: '#FFC93C', roughness: 0.3, clearcoat: 1 }, // 노란 비옷
  navy: { color: '#1F4E79', roughness: 0.35, clearcoat: 0.8 },
  cream: { color: '#FFF7EA', roughness: 0.45 },
  eye: { color: '#15202B', roughness: 0.1, clearcoat: 1 },
  white: { color: '#FFFFFF', roughness: 0.2, emissive: '#FFFFFF', emissiveIntensity: 0.6 },
  blush: { color: '#FF9AA2', roughness: 0.6, transparent: true, opacity: 0.75 },
  cork: { color: '#C99A6B', roughness: 0.8 },
  sun: { color: '#FFC857', roughness: 0.35, metalness: 0.2 },
}

function useMaterials() {
  return useMemo(() => {
    const out = {}
    for (const [k, p] of Object.entries(PALETTE)) {
      out[k] = new THREE.MeshPhysicalMaterial({
        color: p.color,
        roughness: p.roughness,
        metalness: p.metalness ?? 0,
        clearcoat: p.clearcoat ?? 0,
        clearcoatRoughness: 0.15,
        sheen: p.sheen ?? 0,
        sheenColor: new THREE.Color('#FFE8D6'),
        emissive: p.emissive ?? '#000000',
        emissiveIntensity: p.emissiveIntensity ?? 0,
        transparent: p.transparent ?? false,
        opacity: p.opacity ?? 1,
      })
    }
    return out
  }, [])
}

// 공용 지오메트리 (세그먼트는 모바일에서 낮춤)
function useGeometries() {
  return useMemo(() => {
    const seg = fx.isMobile ? 24 : 40
    // 아래로 퍼지는 종 모양 비옷 (Lathe)
    const coatProfile = [
      [0, -0.62], [0.34, -0.62], [0.37, -0.59], [0.36, -0.5], [0.32, -0.36],
      [0.28, -0.2], [0.25, -0.08], [0.2, -0.01], [0, 0.02],
    ].map(([x, y]) => new THREE.Vector2(x, y))
    return {
      sphere: new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75)),
      coat: new THREE.LatheGeometry(coatProfile, seg),
      capsule: new THREE.CapsuleGeometry(1, 1, 8, Math.round(seg / 2)),
      cyl: new THREE.CylinderGeometry(1, 1, 1, seg),
      cone: new THREE.CylinderGeometry(0.81, 1, 1, seg), // 모자 몸통 (위가 좁음)
      smile: new THREE.TorusGeometry(1, 0.28, 8, 20, Math.PI),
      collar: new THREE.TorusGeometry(1, 0.3, 10, seg),
    }
  }, [])
}

function VoxelFisherman({ tipRef }) {
  const m = useMaterials()
  const g = useGeometries()
  const head = useRef()
  const armR = useRef()
  const armL = useRef()
  const rod = useRef()

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1)
    const t = state.clock.elapsedTime
    const { phase } = useStore.getState()
    const since = fx.now - fx.castStart

    // 오른팔(낚싯대) 자세
    let arm = -0.9 + Math.sin(t * 1.1) * 0.03
    let rodX = 1.35
    if (phase === 'charging') {
      arm = -0.9 - fx.power * 1.5 // 뒤로 젖히기
      rodX = 1.35 - fx.power * 0.5
    } else if (phase === 'casting') {
      arm = since < 0.22 ? -0.25 : -0.75 // 앞으로 휘두르기
      rodX = since < 0.22 ? 1.7 : 1.4
    } else if (phase === 'waiting') {
      arm = -0.8 + Math.sin(t * 0.8) * 0.02
    } else if (phase === 'bite') {
      arm = -0.85 + Math.sin(t * 38) * 0.07
    } else if (phase === 'caught') {
      arm = -1.45 // 들어 올리기
      rodX = 1.05
    }
    const lambda = phase === 'casting' ? 18 : 7
    armR.current.rotation.x = damp(armR.current.rotation.x, arm, lambda, dt)
    rod.current.rotation.x = damp(rod.current.rotation.x, rodX, lambda, dt)
    // 왼팔: 평소엔 살랑, 낚으면 만세
    const left = phase === 'caught' ? -2.6 : -0.2 + Math.sin(t * 1.3) * 0.08
    armL.current.rotation.x = damp(armL.current.rotation.x, left, 5, dt)

    // 큰 머리가 커서를 따라 갸웃
    const mx = fx.mouse.x - 0.5
    const my = fx.mouse.y - 0.5
    head.current.rotation.y = damp(head.current.rotation.y, mx * 0.7, 4, dt)
    head.current.rotation.x = damp(head.current.rotation.x, -my * 0.4, 4, dt)
    head.current.rotation.z = damp(head.current.rotation.z, Math.sin(t * 0.9) * 0.05 - mx * 0.1, 3, dt)
  })

  // 좌표 단위 = 월드 단위 (키 ≈ 1.9, 원점은 몸 중심)
  return (
    <group>
      {/* 장화 + 다리 */}
      {[-0.14, 0.14].map((x) => (
        <group key={x}>
          <mesh geometry={g.capsule} material={m.navy} position={[x, -0.86, 0.04]} rotation={[Math.PI / 2, 0, 0]} scale={[0.1, 0.07, 0.1]} />
          <mesh geometry={g.cyl} material={m.navy} position={[x, -0.72, 0]} scale={[0.08, 0.2, 0.08]} />
        </group>
      ))}

      {/* 비옷 몸통 + 깃 + 단추 */}
      <mesh geometry={g.coat} material={m.coat} />
      <mesh geometry={g.collar} material={m.cream} position={[0, 0.0, 0]} rotation={[Math.PI / 2, 0, 0]} scale={0.16} />
      <mesh geometry={g.sphere} material={m.navy} position={[0, -0.22, 0.285]} scale={0.03} />
      <mesh geometry={g.sphere} material={m.navy} position={[0, -0.38, 0.33]} scale={0.03} />
      {/* 주머니 */}
      <mesh geometry={g.sphere} material={m.coat} position={[0.17, -0.45, 0.29]} scale={[0.09, 0.07, 0.04]} />

      {/* 머리 (커서를 따라 움직임) */}
      <group ref={head} position={[0, 0.36, 0]}>
        <mesh geometry={g.sphere} material={m.skin} scale={[0.4, 0.38, 0.38]} />
        {/* 눈 + 반짝 하이라이트 */}
        {[-0.13, 0.13].map((x) => (
          <group key={x}>
            <mesh geometry={g.sphere} material={m.eye} position={[x, 0.0, 0.345]} scale={[0.045, 0.058, 0.03]} />
            <mesh geometry={g.sphere} material={m.white} position={[x + 0.016, 0.022, 0.372]} scale={0.014} />
          </group>
        ))}
        {/* 볼터치 */}
        <mesh geometry={g.sphere} material={m.blush} position={[-0.23, -0.08, 0.29]} scale={[0.065, 0.035, 0.02]} rotation={[0, -0.6, 0]} />
        <mesh geometry={g.sphere} material={m.blush} position={[0.23, -0.08, 0.29]} scale={[0.065, 0.035, 0.02]} rotation={[0, 0.6, 0]} />
        {/* 웃는 입 */}
        <mesh geometry={g.smile} material={m.eye} position={[0, -0.075, 0.37]} rotation={[0.15, 0, Math.PI]} scale={0.035} />

        {/* 버킷햇 */}
        <group position={[0, 0.27, 0]} rotation={[-0.1, 0, 0.06]}>
          <mesh geometry={g.cyl} material={m.coat} scale={[0.5, 0.035, 0.5]} />
          <mesh geometry={g.cone} material={m.coat} position={[0, 0.12, 0]} scale={[0.36, 0.22, 0.36]} />
          <mesh geometry={g.cyl} material={m.navy} position={[0, 0.05, 0]} scale={[0.365, 0.055, 0.365]} />
          <mesh geometry={g.sphere} material={m.coat} position={[0, 0.23, 0]} scale={[0.29, 0.06, 0.29]} />
        </group>
      </group>

      {/* 오른팔 + 낚싯대 (캐릭터 기준 오른쪽 = -x) */}
      <group ref={armR} position={[-0.25, -0.1, 0]} rotation={[-0.9, 0, 0.1]}>
        <mesh geometry={g.capsule} material={m.coat} position={[0, -0.12, 0]} scale={[0.075, 0.09, 0.075]} />
        <mesh geometry={g.sphere} material={m.skin} position={[0, -0.26, 0]} scale={0.08} />
        <group ref={rod} position={[0, -0.27, 0.03]} rotation={[1.35, 0, 0.35]}>
          <mesh geometry={g.cyl} material={m.cork} position={[0, 0.04, 0]} scale={[0.03, 0.28, 0.03]} />
          <mesh geometry={g.cyl} material={m.cream} position={[0.06, 0.1, 0]} rotation={[0, 0, Math.PI / 2]} scale={[0.055, 0.04, 0.055]} />
          <mesh position={[0, 0.8, 0]} material={m.navy}>
            <cylinderGeometry args={[0.007, 0.02, 1.25, 8]} />
          </mesh>
          {[0.45, 0.75, 1.05, 1.3].map((y) => (
            <mesh key={y} geometry={g.sphere} material={m.sun} position={[0, y, 0]} scale={0.022 - y * 0.008} />
          ))}
          <object3D ref={tipRef} position={[0, 1.43, 0]} />
        </group>
      </group>

      {/* 왼팔 */}
      <group ref={armL} position={[0.25, -0.1, 0]} rotation={[-0.2, 0, -0.1]}>
        <mesh geometry={g.capsule} material={m.coat} position={[0, -0.12, 0]} scale={[0.075, 0.09, 0.075]} />
        <mesh geometry={g.sphere} material={m.skin} position={[0, -0.26, 0]} scale={0.08} />
      </group>
    </group>
  )
}
