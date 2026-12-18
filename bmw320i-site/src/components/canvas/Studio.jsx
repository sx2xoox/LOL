import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { Environment, Lightformer, MeshReflectorMaterial } from '@react-three/drei'
import { fx } from '../../lib/fx'

// 환경맵 안에서 커서를 따라 움직이는 가느다란 소프트박스 → 도장면 반사 하이라이트가 미끄러진다
function SweepFormer() {
  const ref = useRef()
  useFrame(() => {
    if (!ref.current) return
    ref.current.position.x = fx.smooth.x * 7
    ref.current.position.z = 2 + fx.smooth.y * 3
  })
  return <Lightformer ref={ref} form="rect" intensity={3.2} color="#ffffff" scale={[0.3, 14, 1]} position={[0, 5, 2]} rotation={[-Math.PI / 2, 0, 0]} />
}

// 커서 스포트라이트: 위에서 내려꽂히는 좁은 빛이 차체 위를 훑는다
function CursorSpot() {
  const light = useMemo(() => {
    const s = new THREE.SpotLight('#eef3ff', 70, 22, 0.12, 0.8, 1.5)
    s.position.set(0, 7.5, 2.2)
    return s
  }, [])
  useFrame(() => {
    const x = fx.smooth.x * 2.6
    const z = -fx.smooth.y * 0.9
    light.position.x += (x * 0.7 - light.position.x) * 0.08
    light.target.position.set(x, 0.75, z)
    light.target.updateMatrixWorld()
  })
  return (
    <>
      <primitive object={light} />
      <primitive object={light.target} />
    </>
  )
}

// 배경 라이트 블레이드: 실제로 보이는 발광 막대 → Bloom + 바닥 반사
function LightBlades() {
  const blades = useMemo(() => {
    const out = []
    const n = 8
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.2
      out.push({ pos: [Math.cos(a) * 24, 3.5, Math.sin(a) * 24], rot: -a + Math.PI / 2, tint: i === 5 ? '#4FA8FF' : '#ffffff' })
    }
    return out
  }, [])
  return blades.map((b, i) => (
    <mesh key={i} position={b.pos} rotation-y={b.rot}>
      <boxGeometry args={[0.09, 7, 0.09]} />
      <meshBasicMaterial color={new THREE.Color(b.tint).multiplyScalar(b.tint === '#ffffff' ? 2.6 : 2.2)} toneMapped={false} fog={false} />
    </mesh>
  ))
}

export function Studio() {
  return (
    <>
      <color attach="background" args={['#06070A']} />
      <fog attach="fog" args={['#06070A', 13, 34]} />
      <ambientLight intensity={0.06} />
      <directionalLight position={[-6, 3.5, 4]} intensity={0.9} color="#cfdcff" />
      <directionalLight position={[-6, 3.5, -4]} intensity={0.9} color="#cfdcff" />
      <directionalLight position={[5, 6, 0]} intensity={0.35} />
      <CursorSpot />
      <LightBlades />

      <Environment resolution={fx.isMobile ? 128 : 256} frames={fx.isMobile ? 1 : Infinity} background={false}>
        <color attach="background" args={['#020203']} />
        {/* 천장 롱 소프트박스 */}
        <Lightformer form="rect" intensity={2.2} scale={[12, 1.2, 1]} position={[0, 6, 0]} rotation={[Math.PI / 2, 0, 0]} />
        <Lightformer form="rect" intensity={1.4} scale={[12, 0.5, 1]} position={[0, 6, -2.5]} rotation={[Math.PI / 2, 0, 0]} />
        <Lightformer form="rect" intensity={1.4} scale={[12, 0.5, 1]} position={[0, 6, 2.5]} rotation={[Math.PI / 2, 0, 0]} />
        {/* 측면 림 스트립 */}
        <Lightformer form="rect" intensity={3} scale={[14, 0.35, 1]} position={[0, 1.4, 7]} rotation={[0, Math.PI, 0]} />
        <Lightformer form="rect" intensity={3} scale={[14, 0.35, 1]} position={[0, 1.4, -7]} />
        <Lightformer form="rect" intensity={1.2} color="#9cc4ff" scale={[0.4, 4, 1]} position={[-8, 2, 0]} rotation={[0, Math.PI / 2, 0]} />
        <Lightformer form="rect" intensity={1.2} scale={[0.4, 4, 1]} position={[8, 2, 0]} rotation={[0, -Math.PI / 2, 0]} />
        {!fx.isMobile && <SweepFormer />}
      </Environment>

      <mesh rotation-x={-Math.PI / 2} position-y={0}>
        <planeGeometry args={[90, 90]} />
        <MeshReflectorMaterial
          resolution={fx.isMobile ? 512 : 1024}
          blur={[400, 120]}
          mixBlur={1.1}
          mixStrength={26}
          mixContrast={1.1}
          mirror={0.7}
          depthScale={1.1}
          minDepthThreshold={0.4}
          maxDepthThreshold={1.3}
          roughness={0.82}
          metalness={0.55}
          color="#050608"
          envMapIntensity={0.12}
        />
      </mesh>
    </>
  )
}
