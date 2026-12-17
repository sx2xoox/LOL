import { Suspense, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox, useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { ASSETS } from '../../config'
import { fx } from '../../lib/fx'
import { rig } from '../../lib/rig'
import { useStore } from '../../lib/store'
import { clamp, damp, lerp, smooth } from '../../lib/math'
import { normalizeModel } from '../../lib/three-utils'
import { useAssetAvailable } from '../../hooks/useAssetAvailable'
import { ErrorBoundary } from './ErrorBoundary'

// 챕터별 자세. x, y 는 화면 절반 폭/높이에 대한 비율, ry 는 몸 방향(라디안)
const KEYS_DESKTOP = [
  { x: 0.0, y: -0.55, z: 0.0, ry: 0.0, s: 0.92 }, // 01 INTRO — 중앙, 타이틀 뒤
  { x: -0.2, y: -0.42, z: 0.0, ry: 1.05, s: 0.92 }, // 02 CAST — 오른쪽 수면을 향해 옆모습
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
  const t = smooth(clamp(p - i))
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
  const model = useMemo(() => normalizeModel(scene, 1.9, 'y'), [scene])
  const pose = useRef()

  // 리깅이 없는 정적 모델이어도 자세가 읽히도록 몸 전체를 기울입니다
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1)
    const { phase } = useStore.getState()
    let lean = 0
    if (phase === 'charging') lean = -fx.power * 0.22
    else if (phase === 'casting') lean = 0.12
    else if (phase === 'bite') lean = Math.sin(state.clock.elapsedTime * 40) * 0.025
    else if (phase === 'caught') lean = -0.15
    pose.current.rotation.x = damp(pose.current.rotation.x, lean, 6, dt)
  })

  return (
    <group ref={pose}>
      <primitive object={model} />
      <object3D ref={tipRef} position={ASSETS.fishermanRodTip} />
    </group>
  )
}

// ─────────────────────────────────────────────────────────────
//  Fallback: 마인크래프트 비율(1px = 1/16 블록)의 복셀 어부
//  모서리를 살짝 굴린 큐브 + PBR 재질이라 림라이트를 받으면 오브제처럼 보입니다.
// ─────────────────────────────────────────────────────────────
const PALETTE = {
  skin: { color: '#b48f6e', roughness: 0.7 },
  coat: { color: '#1b2029', roughness: 0.55, clearcoat: 0.35, sheen: 0.8 },
  coatLight: { color: '#262d38', roughness: 0.6, sheen: 0.6 },
  pants: { color: '#2b3038', roughness: 0.75, sheen: 0.5 },
  boot: { color: '#121418', roughness: 0.4, clearcoat: 0.6 },
  scarf: { color: '#E9E1D2', roughness: 0.85, sheen: 1 },
  hat: { color: '#C8B288', roughness: 0.45, metalness: 0.25 },
  gold: { color: '#C8B288', roughness: 0.25, metalness: 0.9 },
  rod: { color: '#15181c', roughness: 0.3, clearcoat: 1 },
  eye: { color: '#0D0F12', roughness: 0.2 },
}

function useMaterials() {
  return useMemo(() => {
    const out = {}
    for (const [k, p] of Object.entries(PALETTE)) {
      out[k] = new THREE.MeshPhysicalMaterial({
        color: p.color,
        roughness: p.roughness,
        metalness: p.metalness ?? 0.02,
        clearcoat: p.clearcoat ?? 0,
        clearcoatRoughness: 0.45,
        sheen: p.sheen ?? 0,
        sheenRoughness: 0.6,
        sheenColor: new THREE.Color('#C8B288'),
      })
    }
    return out
  }, [])
}

function Vox({ size, pos, mat, rot }) {
  return (
    <RoundedBox
      args={size}
      radius={Math.min(0.45, Math.min(...size) * 0.2)}
      smoothness={fx.isMobile ? 2 : 3}
      position={pos}
      rotation={rot}
      material={mat}
    />
  )
}

function VoxelFisherman({ tipRef }) {
  const m = useMaterials()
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
    armL.current.rotation.x = damp(armL.current.rotation.x, -0.2 + Math.sin(t * 1.3) * 0.05, 4, dt)

    // 고개는 몸보다 조금 더 커서를 따라감
    const mx = fx.mouse.x - 0.5
    const my = fx.mouse.y - 0.5
    head.current.rotation.y = damp(head.current.rotation.y, mx * 0.7, 4, dt)
    head.current.rotation.x = damp(head.current.rotation.x, -my * 0.45, 4, dt)
  })

  // px 단위로 조립 → 1/16 × 0.95 스케일 (키 ≈ 1.9), 원점은 몸 중심
  return (
    <group scale={0.0594} position={[0, 0, 0]}>
      <group position={[0, -16, 0]}>
        {/* 다리 + 장화 */}
        <Vox size={[4, 10, 4]} pos={[-2, 7.5, 0]} mat={m.pants} />
        <Vox size={[4, 10, 4]} pos={[2, 7.5, 0]} mat={m.pants} />
        <Vox size={[4.3, 2.6, 4.5]} pos={[-2, 1.3, 0.1]} mat={m.boot} />
        <Vox size={[4.3, 2.6, 4.5]} pos={[2, 1.3, 0.1]} mat={m.boot} />

        {/* 몸통 (방수 코트) */}
        <Vox size={[8, 12, 4.2]} pos={[0, 18, 0]} mat={m.coat} />
        <Vox size={[8.5, 3, 4.7]} pos={[0, 13.4, 0]} mat={m.coatLight} />
        <Vox size={[8.4, 1, 4.5]} pos={[0, 15.6, 0]} mat={m.boot} />
        <Vox size={[1.6, 1.3, 0.5]} pos={[0, 15.6, 2.35]} mat={m.gold} />
        <Vox size={[8.7, 2.2, 4.9]} pos={[0, 23, 0]} mat={m.scarf} />

        {/* 머리 + 버킷햇 */}
        <group ref={head} position={[0, 24, 0]}>
          <Vox size={[8, 8, 8]} pos={[0, 4, 0]} mat={m.skin} />
          <Vox size={[1.4, 1.2, 0.4]} pos={[-1.8, 4.3, 4.05]} mat={m.eye} />
          <Vox size={[1.4, 1.2, 0.4]} pos={[1.8, 4.3, 4.05]} mat={m.eye} />
          <Vox size={[11, 0.9, 11]} pos={[0, 8.3, 0]} mat={m.hat} />
          <Vox size={[8.6, 0.9, 8.6]} pos={[0, 9.1, 0]} mat={m.boot} />
          <Vox size={[8.4, 3, 8.4]} pos={[0, 10.6, 0]} mat={m.hat} />
        </group>

        {/* 오른팔 + 낚싯대 (캐릭터 기준 오른쪽 = -x) */}
        <group ref={armR} position={[-6, 23, 0]} rotation={[-0.9, 0, 0.08]}>
          <Vox size={[4, 12, 4]} pos={[0, -5, 0]} mat={m.coat} />
          <Vox size={[3.8, 2.6, 3.8]} pos={[0, -11.5, 0]} mat={m.skin} />
          <group ref={rod} position={[0, -11.5, 0.4]} rotation={[1.35, 0, 0.35]}>
            <mesh position={[0, 1, 0]} material={m.boot}>
              <cylinderGeometry args={[0.6, 0.6, 7, 10]} />
            </mesh>
            <mesh position={[1.1, 2.4, 0]} rotation={[0, 0, Math.PI / 2]} material={m.gold}>
              <cylinderGeometry args={[1, 1, 1, 16]} />
            </mesh>
            <mesh position={[0, 21, 0]} material={m.rod}>
              <cylinderGeometry args={[0.12, 0.4, 34, 8]} />
            </mesh>
            <mesh position={[0, 12, 0]} material={m.gold}>
              <cylinderGeometry args={[0.45, 0.45, 0.8, 10]} />
            </mesh>
            <mesh position={[0, 25, 0]} material={m.gold}>
              <cylinderGeometry args={[0.3, 0.3, 0.6, 10]} />
            </mesh>
            <object3D ref={tipRef} position={[0, 38, 0]} />
          </group>
        </group>

        {/* 왼팔 */}
        <group ref={armL} position={[6, 23, 0]} rotation={[-0.2, 0, -0.05]}>
          <Vox size={[4, 12, 4]} pos={[0, -5, 0]} mat={m.coat} />
          <Vox size={[3.8, 2.6, 3.8]} pos={[0, -11.5, 0]} mat={m.skin} />
        </group>
      </group>
    </group>
  )
}
