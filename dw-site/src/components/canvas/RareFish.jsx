import { Suspense, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox, useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { ASSETS, SPECIES } from '../../config'
import { fx } from '../../lib/fx'
import { rig } from '../../lib/rig'
import { useStore } from '../../lib/store'
import { clamp, damp, near } from '../../lib/math'
import { normalizeModel } from '../../lib/three-utils'
import { useAssetAvailable } from '../../hooks/useAssetAvailable'
import { ErrorBoundary } from './ErrorBoundary'

const easeOut = (t) => 1 - Math.pow(1 - t, 3)
const tmp = new THREE.Vector3()
const targetColor = new THREE.Color()

// 두 가지 무대: 02 섹션에서 "낚여 올라오는" 연출 / 03 섹션 도감 쇼케이스
export function RareFish() {
  const available = useAssetAvailable(ASSETS.rareFish)
  const group = useRef()
  const spin = useRef()
  const state = useRef({ catchW: 0, spinVel: 0 })

  useFrame((s, delta) => {
    const dt = Math.min(delta, 0.1)
    const g = group.current
    const st = state.current
    const { phase, chapter } = useStore.getState()
    const vp = s.viewport.getCurrentViewport(s.camera, [0, 0, 0])
    const hw = vp.width / 2
    const hh = vp.height / 2

    const catching = phase === 'caught' && chapter === 1
    st.catchW = damp(st.catchW, catching ? 1 : 0, catching ? 8 : 4, dt)
    const showW = near(fx.progress, 2, 0.75)

    const base = fx.isMobile ? 0.62 : 1
    let scale = 0

    if (st.catchW > 0.001 && st.catchW >= showW) {
      // 찌 위치에서 솟구쳐 화면 중앙 앞쪽으로 — 빠르게 돌다 천천히 멈춤
      const k = easeOut(clamp((fx.now - fx.catchStart) / 1.2))
      tmp.set(fx.isMobile ? 0 : 0.16 * hw, (fx.isMobile ? 0.36 : 0.16) * hh, 0.6)
      g.position.lerpVectors(rig.landing, tmp, k)
      g.position.y += Math.sin(Math.PI * k) * 0.5
      scale = base * 0.85 * (0.25 + 0.75 * k) * st.catchW
      st.spinVel = 0.6 + (1 - k) * 14
    } else {
      tmp.set(fx.isMobile ? 0 : 0.26 * hw, (fx.isMobile ? 0.42 : 0.24) * hh, 0)
      g.position.x = damp(g.position.x, tmp.x, 6, dt)
      g.position.y = damp(g.position.y, tmp.y + Math.sin(s.clock.elapsedTime * 0.8) * 0.05, 6, dt)
      g.position.z = damp(g.position.z, 0, 6, dt)
      scale = base * 0.85 * showW
      st.spinVel = damp(st.spinVel, 0.35, 2, dt)
    }

    g.scale.setScalar(Math.max(scale, 0.0001))
    g.visible = scale > 0.01

    // 회전 + 마우스 패럴랙스
    spin.current.rotation.y += st.spinVel * dt
    const mx = fx.mouse.x - 0.5
    const my = fx.mouse.y - 0.5
    g.rotation.x = damp(g.rotation.x, -my * 0.5, 3, dt)
    g.rotation.z = damp(g.rotation.z, mx * 0.25, 3, dt)
  })

  const fallback = <VoxelFish />

  return (
    <group ref={group} visible={false}>
      <group ref={spin}>
        {available === true && (
          <ErrorBoundary fallback={fallback}>
            <Suspense fallback={null}>
              <GLBFish />
            </Suspense>
          </ErrorBoundary>
        )}
        {available === false && fallback}
      </group>
    </group>
  )
}

// 현재 보여 줘야 할 어종 (낚은 어종 > 도감에서 고른 어종)
function currentSpecies() {
  const { phase, catchIndex, showcase } = useStore.getState()
  const i = phase === 'caught' && catchIndex >= 0 ? catchIndex : showcase
  return SPECIES[i] ?? SPECIES[0]
}

function GLBFish() {
  const { scene } = useGLTF(ASSETS.rareFish)
  const model = useMemo(() => normalizeModel(scene, 1.5, 'max'), [scene])
  return <primitive object={model} />
}

// ─────────────────────────────────────────────────────────────
//  Fallback: 복셀 비단잉어 — 무지개빛(iridescence) 클리어코트 재질
// ─────────────────────────────────────────────────────────────
function VoxelFish() {
  const tail = useRef()
  const body = useRef()

  const mats = useMemo(() => {
    const skin = new THREE.MeshPhysicalMaterial({
      color: SPECIES[0].tint,
      metalness: 0.2,
      roughness: 0.32,
      clearcoat: 1,
      clearcoatRoughness: 0.12,
      sheen: 0.5,
      sheenColor: new THREE.Color('#F4EFE6'),
      iridescence: 0.45,
      iridescenceIOR: 1.35,
      iridescenceThicknessRange: [120, 520],
    })
    const fin = skin.clone()
    fin.transparent = true
    fin.opacity = 0.78
    fin.side = THREE.DoubleSide
    const eye = new THREE.MeshPhysicalMaterial({ color: '#0D0F12', roughness: 0.1, clearcoat: 1 })
    const gold = new THREE.MeshPhysicalMaterial({ color: '#C8B288', metalness: 0.9, roughness: 0.25 })
    return { skin, fin, eye, gold }
  }, [])

  useFrame((s, delta) => {
    const dt = Math.min(delta, 0.1)
    const t = s.clock.elapsedTime
    tail.current.rotation.y = Math.sin(t * 6) * 0.4
    body.current.rotation.y = Math.sin(t * 6 - 1) * 0.06
    targetColor.set(currentSpecies().tint)
    mats.skin.color.lerp(targetColor, 1 - Math.exp(-5 * dt))
    mats.fin.color.copy(mats.skin.color)
  })


  // px 단위로 조립 (머리 = +x), 길이 약 1.5
  return (
    <group scale={0.075}>
      <group ref={body}>
        <V size={[1.6, 3, 2.6]} pos={[9.3, -0.3, 0]} mat={mats.skin} />
        <V size={[4, 5, 3.6]} pos={[6.6, 0.2, 0]} mat={mats.skin} />
        <V size={[5, 6.6, 4.3]} pos={[2.4, 0, 0]} mat={mats.skin} />
        <V size={[4, 5.4, 3.8]} pos={[-2.1, 0, 0]} mat={mats.skin} />
        <V size={[3, 4, 3]} pos={[-5.5, 0, 0]} mat={mats.skin} />
        <V size={[2, 2.6, 2]} pos={[-7.9, 0, 0]} mat={mats.skin} />
        {/* 눈 */}
        <V size={[1.1, 1.1, 0.3]} pos={[7.4, 1, 1.85]} mat={mats.eye} />
        <V size={[1.1, 1.1, 0.3]} pos={[7.4, 1, -1.85]} mat={mats.eye} />
        <V size={[0.5, 0.5, 4.0]} pos={[5.1, 1.6, 0]} mat={mats.gold} />
        {/* 지느러미 */}
        <V size={[5.2, 2.4, 0.5]} pos={[1.2, 4.3, 0]} rot={[0, 0, -0.12]} mat={mats.fin} />
        <V size={[2.6, 0.5, 2.2]} pos={[4.2, -2.4, 2.4]} rot={[0.5, 0, 0.3]} mat={mats.fin} />
        <V size={[2.6, 0.5, 2.2]} pos={[4.2, -2.4, -2.4]} rot={[-0.5, 0, 0.3]} mat={mats.fin} />
        <V size={[2.4, 1.6, 0.5]} pos={[-2.5, -3.3, 0]} rot={[0, 0, 0.2]} mat={mats.fin} />
        <group ref={tail} position={[-8.8, 0, 0]}>
          <V size={[1, 5.4, 0.5]} pos={[-0.9, 2.1, 0]} rot={[0, 0, -0.55]} mat={mats.fin} />
          <V size={[1, 5.4, 0.5]} pos={[-0.9, -2.1, 0]} rot={[0, 0, 0.55]} mat={mats.fin} />
        </group>
      </group>
    </group>
  )
}

function V({ size, pos, rot, mat }) {
  return (
    <RoundedBox
      args={size}
      radius={Math.min(0.35, Math.min(...size) * 0.25)}
      smoothness={2}
      position={pos}
      rotation={rot}
      material={mat}
    />
  )
}
