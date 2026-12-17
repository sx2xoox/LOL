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
//  Fallback: "도자기 오브제" 복셀 어부
//  마인크래프트 비율(1px = 1/16 블록)은 지키되, 피부색 대신 유약 바른 아이보리 도자기 +
//  무광 비스크 + 잉크 블랙 + 샴페인 골드로만 칠해 향수 매장의 조각상처럼 보이게 합니다.
// ─────────────────────────────────────────────────────────────
const PALETTE = {
  glaze: { color: '#EEE8DC', roughness: 0.22, clearcoat: 1 }, // 유약 도자기 (얼굴·손·몸)
  bisque: { color: '#D9D0BF', roughness: 0.78, sheen: 0.6 }, // 무광 비스크 (비옷·수염)
  ink: { color: '#15181D', roughness: 0.32, clearcoat: 0.8 }, // 장화·바지·낚싯대
  inkMatte: { color: '#1E2228', roughness: 0.7, sheen: 0.4 },
  gold: { color: '#C8B288', roughness: 0.22, metalness: 1 },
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
        clearcoatRoughness: 0.18,
        sheen: p.sheen ?? 0,
        sheenRoughness: 0.5,
        sheenColor: new THREE.Color('#F4EFE6'),
      })
    }
    return out
  }, [])
}

function Vox({ size, pos, mat, rot }) {
  return (
    <RoundedBox
      args={size}
      radius={Math.min(0.45, Math.min(...size) * 0.22)}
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
    <group scale={0.0594}>
      <group position={[0, -16, 0]}>
        {/* 다리 + 장화 (골드 밑창 라인) */}
        <Vox size={[4, 10, 4]} pos={[-2, 7.5, 0]} mat={m.inkMatte} />
        <Vox size={[4, 10, 4]} pos={[2, 7.5, 0]} mat={m.inkMatte} />
        <Vox size={[4.4, 4.2, 4.6]} pos={[-2, 2.1, 0.15]} mat={m.ink} />
        <Vox size={[4.4, 4.2, 4.6]} pos={[2, 2.1, 0.15]} mat={m.ink} />
        <Vox size={[4.5, 0.4, 4.7]} pos={[-2, 4.3, 0.15]} mat={m.gold} />
        <Vox size={[4.5, 0.4, 4.7]} pos={[2, 4.3, 0.15]} mat={m.gold} />

        {/* 몸통: 도자기 몸 + 비스크 비옷 레이어 */}
        <Vox size={[8, 12, 4]} pos={[0, 18, 0]} mat={m.glaze} />
        <Vox size={[8.8, 11, 4.8]} pos={[0, 17.6, 0]} mat={m.bisque} />
        {/* 비옷 앞여밈 + 금단추 */}
        <Vox size={[0.5, 10.5, 0.3]} pos={[0, 17.6, 2.5]} mat={m.ink} />
        {[20.5, 17.5, 14.5].map((y) => (
          <Vox key={y} size={[0.9, 0.9, 0.5]} pos={[0.9, y, 2.6]} mat={m.gold} />
        ))}
        {/* 세운 깃 */}
        <Vox size={[9.4, 2.6, 5.4]} pos={[0, 23.4, -0.1]} mat={m.bisque} />
        {/* 등에 멘 어망 바구니 + 골드 스트랩 */}
        <Vox size={[5.5, 5.5, 2.6]} pos={[0, 17.5, -3.7]} mat={m.ink} />
        <Vox size={[5.7, 0.5, 2.8]} pos={[0, 19.2, -3.7]} mat={m.gold} />
        <Vox size={[0.6, 9, 0.4]} pos={[-2.6, 20, 2.55]} rot={[0, 0, -0.5]} mat={m.gold} />

        {/* 머리 */}
        <group ref={head} position={[0, 24, 0]}>
          <Vox size={[8, 8, 8]} pos={[0, 4, 0]} mat={m.glaze} />
          {/* 눈: 가늘게 새긴 잉크 슬릿 */}
          <Vox size={[1.8, 0.6, 0.3]} pos={[-1.9, 4.8, 4.05]} mat={m.ink} />
          <Vox size={[1.8, 0.6, 0.3]} pos={[1.9, 4.8, 4.05]} mat={m.ink} />
          {/* 코 */}
          <Vox size={[1.3, 1.8, 1.1]} pos={[0, 3.9, 4.4]} mat={m.glaze} />
          {/* 수염 + 콧수염 (비스크) */}
          <Vox size={[8.3, 3, 1.4]} pos={[0, 1.3, 3.6]} mat={m.bisque} />
          <Vox size={[4.6, 1, 1.2]} pos={[0, 2.9, 4.45]} mat={m.bisque} />
          <Vox size={[1.2, 3.5, 7]} pos={[-3.75, 2.6, 0.4]} mat={m.bisque} />
          <Vox size={[1.2, 3.5, 7]} pos={[3.75, 2.6, 0.4]} mat={m.bisque} />

          {/* 사우웨스터 모자: 뒤가 긴 챙 + 골드 밴드 */}
          <group rotation={[-0.08, 0, 0]}>
            <Vox size={[11, 0.7, 12]} pos={[0, 8.3, -0.6]} mat={m.ink} />
            <Vox size={[8.8, 3.2, 8.8]} pos={[0, 10.2, 0]} mat={m.ink} />
            <Vox size={[9, 0.6, 9]} pos={[0, 9.1, 0]} mat={m.gold} />
            <Vox size={[6.5, 1, 6.5]} pos={[0, 12, 0]} mat={m.ink} />
          </group>
        </group>

        {/* 오른팔 + 낚싯대 (캐릭터 기준 오른쪽 = -x) */}
        <group ref={armR} position={[-6, 23, 0]} rotation={[-0.9, 0, 0.08]}>
          <Vox size={[4.6, 10, 4.6]} pos={[0, -4.3, 0]} mat={m.bisque} />
          <Vox size={[4.8, 0.5, 4.8]} pos={[0, -9.2, 0]} mat={m.gold} />
          <Vox size={[3.8, 2.8, 3.8]} pos={[0, -11, 0]} mat={m.glaze} />
          <group ref={rod} position={[0, -11.5, 0.4]} rotation={[1.35, 0, 0.35]}>
            <mesh position={[0, 1, 0]} material={m.ink}>
              <cylinderGeometry args={[0.6, 0.6, 7, 12]} />
            </mesh>
            <mesh position={[1.1, 2.4, 0]} rotation={[0, 0, Math.PI / 2]} material={m.gold}>
              <cylinderGeometry args={[1.1, 1.1, 1, 20]} />
            </mesh>
            <mesh position={[0, 21, 0]} material={m.ink}>
              <cylinderGeometry args={[0.12, 0.4, 34, 8]} />
            </mesh>
            {[12, 19, 25, 31].map((y) => (
              <mesh key={y} position={[0, y, 0]} material={m.gold}>
                <cylinderGeometry args={[0.42 - y * 0.008, 0.42 - y * 0.008, 0.6, 10]} />
              </mesh>
            ))}
            <object3D ref={tipRef} position={[0, 38, 0]} />
          </group>
        </group>

        {/* 왼팔 */}
        <group ref={armL} position={[6, 23, 0]} rotation={[-0.2, 0, -0.05]}>
          <Vox size={[4.6, 10, 4.6]} pos={[0, -4.3, 0]} mat={m.bisque} />
          <Vox size={[4.8, 0.5, 4.8]} pos={[0, -9.2, 0]} mat={m.gold} />
          <Vox size={[3.8, 2.8, 3.8]} pos={[0, -11, 0]} mat={m.glaze} />
        </group>
      </group>
    </group>
  )
}
