import { Suspense, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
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
      tmp.set(fx.isMobile ? 0 : 0.04 * hw, (fx.isMobile ? 0.36 : 0.3) * hh, 0.6)
      g.position.lerpVectors(rig.landing, tmp, k)
      g.position.y += Math.sin(Math.PI * k) * 0.5
      scale = base * 0.85 * (0.25 + 0.75 * k) * st.catchW
      st.spinVel = 0.6 + (1 - k) * 14
    } else {
      tmp.set(fx.isMobile ? 0 : 0.26 * hw, (fx.isMobile ? 0.42 : 0.32) * hh, 0)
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
  const wobble = useRef()
  // 재질을 복제해 어종마다 색을 살짝 물들임 (텍스처 × color)
  const { model, mats } = useMemo(() => {
    const model = normalizeModel(scene, 1.5, 'max', ASSETS.rareFishYaw)
    const mats = []
    model.traverse((o) => {
      if (!o.isMesh) return
      o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone()
      ;(Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.color && mats.push(m))
    })
    return { model, mats }
  }, [scene])

  useFrame((s, delta) => {
    const dt = Math.min(delta, 0.1)
    const t = s.clock.elapsedTime
    wobble.current.rotation.y = Math.sin(t * 6) * 0.12 // 헤엄치듯 살랑
    wobble.current.rotation.z = Math.sin(t * 3) * 0.04
    targetColor.set('#FFFFFF').lerp(tintTmp.set(currentSpecies().tint), 0.4)
    mats.forEach((m) => m.color.lerp(targetColor, 1 - Math.exp(-5 * dt)))
  })

  return (
    <group ref={wobble}>
      <primitive object={model} />
    </group>
  )
}
const tintTmp = new THREE.Color()

// ─────────────────────────────────────────────────────────────
//  Fallback: 동글동글한 피규어 물고기 — 큰 눈, 볼터치, 꼬리 살랑
// ─────────────────────────────────────────────────────────────
const lighter = new THREE.Color()

function VoxelFish() {
  const tail = useRef()
  const body = useRef()

  const { geo, mats } = useMemo(() => {
    const seg = fx.isMobile ? 24 : 40
    const geo = {
      sphere: new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75)),
      fin: new THREE.ConeGeometry(1, 1, seg),
      smile: new THREE.TorusGeometry(1, 0.3, 8, 16, Math.PI),
    }
    const skin = new THREE.MeshPhysicalMaterial({
      color: SPECIES[0].tint,
      roughness: 0.28,
      clearcoat: 1,
      clearcoatRoughness: 0.1,
      sheen: 0.6,
      sheenColor: new THREE.Color('#FFFFFF'),
      iridescence: 0.35,
      iridescenceIOR: 1.3,
    })
    const fin = skin.clone()
    fin.transparent = true
    fin.opacity = 0.85
    const belly = new THREE.MeshPhysicalMaterial({ color: '#FFF7EA', roughness: 0.4, clearcoat: 0.6 })
    const eye = new THREE.MeshPhysicalMaterial({ color: '#15202B', roughness: 0.1, clearcoat: 1 })
    const white = new THREE.MeshPhysicalMaterial({ color: '#FFFFFF', roughness: 0.2, emissive: '#FFFFFF', emissiveIntensity: 0.6 })
    const blush = new THREE.MeshPhysicalMaterial({ color: '#FF9AA2', roughness: 0.6, transparent: true, opacity: 0.8 })
    return { geo, mats: { skin, fin, belly, eye, white, blush } }
  }, [])

  useFrame((s, delta) => {
    const dt = Math.min(delta, 0.1)
    const t = s.clock.elapsedTime
    tail.current.rotation.y = Math.sin(t * 7) * 0.45
    body.current.rotation.y = Math.sin(t * 7 - 1) * 0.06
    targetColor.set(currentSpecies().tint)
    mats.skin.color.lerp(targetColor, 1 - Math.exp(-5 * dt))
    lighter.copy(mats.skin.color).lerp(targetColor.set('#FFFFFF'), 0.25)
    mats.fin.color.copy(lighter)
  })

  // 머리 = +x, 길이 약 1.5
  return (
    <group scale={0.95}>
      <group ref={body}>
        <mesh geometry={geo.sphere} material={mats.skin} scale={[0.62, 0.42, 0.3]} />
        <mesh geometry={geo.sphere} material={mats.belly} position={[0.04, -0.13, 0]} scale={[0.5, 0.27, 0.27]} />
        {/* 눈 */}
        {[1, -1].map((z) => (
          <group key={z}>
            <mesh geometry={geo.sphere} material={mats.white} position={[0.36, 0.08, 0.2 * z]} scale={[0.1, 0.11, 0.06]} />
            <mesh geometry={geo.sphere} material={mats.eye} position={[0.39, 0.07, 0.235 * z]} scale={[0.06, 0.075, 0.04]} />
            <mesh geometry={geo.sphere} material={mats.white} position={[0.405, 0.1, 0.262 * z]} scale={0.016} />
            <mesh geometry={geo.sphere} material={mats.blush} position={[0.3, -0.07, 0.235 * z]} scale={[0.06, 0.03, 0.02]} />
          </group>
        ))}
        {/* 입 */}
        <mesh geometry={geo.smile} material={mats.eye} position={[0.6, -0.04, 0]} rotation={[0, Math.PI / 2, Math.PI]} scale={0.035} />
        {/* 등지느러미 · 가슴지느러미 */}
        <mesh geometry={geo.fin} material={mats.fin} position={[-0.05, 0.42, 0]} rotation={[0, 0, 0.35]} scale={[0.2, 0.22, 0.04]} />
        <mesh geometry={geo.fin} material={mats.fin} position={[0.12, -0.2, 0.26]} rotation={[0.9, 0, 2.2]} scale={[0.09, 0.14, 0.03]} />
        <mesh geometry={geo.fin} material={mats.fin} position={[0.12, -0.2, -0.26]} rotation={[-0.9, 0, 2.2]} scale={[0.09, 0.14, 0.03]} />
        {/* 꼬리 */}
        <group ref={tail} position={[-0.56, 0, 0]}>
          <mesh geometry={geo.fin} material={mats.fin} position={[-0.17, 0, 0]} rotation={[0, 0, -Math.PI / 2]} scale={[0.26, 0.3, 0.05]} />
        </group>
      </group>
    </group>
  )
}
