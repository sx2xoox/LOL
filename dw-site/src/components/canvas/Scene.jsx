import { Suspense, useEffect, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Environment, Lightformer, PerformanceMonitor, useProgress } from '@react-three/drei'
import { fx } from '../../lib/fx'
import { useStore } from '../../lib/store'
import { damp } from '../../lib/math'
import { Background } from './Background'
import { Fisherman } from './Fisherman'
import { FishingRig } from './FishingRig'
import { RareFish } from './RareFish'

const MAX_DPR = fx.isMobile ? 1.5 : 2

export default function Scene() {
  const [dpr, setDpr] = useState(Math.min(window.devicePixelRatio || 1, MAX_DPR))

  return (
    <Canvas
      style={{ position: 'fixed', inset: 0, pointerEvents: 'none' }}
      dpr={dpr}
      camera={{ position: [0, 0, 6], fov: 32, near: 0.1, far: 40 }}
      gl={{
        antialias: !fx.isMobile,
        alpha: false,
        stencil: false,
        powerPreference: 'high-performance',
      }}
      onCreated={({ gl }) => gl.setClearColor('#0B253A')}
    >
      {/* FPS 가 떨어지면 해상도를 낮추고, 회복되면 다시 올림 */}
      <PerformanceMonitor
        bounds={() => [45, 58]}
        flipflops={3}
        onDecline={() => setDpr((d) => Math.max(1, d - 0.5))}
        onIncline={() => setDpr((d) => Math.min(MAX_DPR, d + 0.25))}
        onFallback={() => setDpr(1)}
      />

      <ProgressBridge />
      <Background />
      <StudioLight />
      <CameraRig />

      <Suspense fallback={null}>
        <Fisherman />
        <FishingRig />
        <RareFish />
      </Suspense>
    </Canvas>
  )
}

// drei 로딩 진행률 → 전역 스토어 (DOM 로더가 three 번들을 import 하지 않도록)
function ProgressBridge() {
  const { progress, active } = useProgress()
  const setLoad = useStore((s) => s.setLoad)
  useEffect(() => setLoad({ sceneMounted: true }), [setLoad])
  useEffect(() => setLoad({ progress, active }), [progress, active, setLoad])
  return null
}

// 따뜻하고 화사한 한낮 햇살 조명. HDRI 를 Lightformer 로 직접 구성 (외부 .hdr 다운로드 없음 → 오프라인·모바일 안전)
// 실제 HDRI 를 쓰고 싶다면 <Environment files="/sunny.hdr" /> 로 바꾸세요.
function StudioLight() {
  return (
    <>
      <Environment resolution={fx.isMobile ? 128 : 256} frames={1}>
        {/* 오른쪽 위 햇살 (키) */}
        <Lightformer form="rect" intensity={4.5} color="#FFE3B8" position={[4, 5, 4]} scale={[6, 6, 1]} />
        {/* 왼쪽 하늘빛 필 */}
        <Lightformer form="rect" intensity={1.8} color="#C9F0FF" position={[-5, 3, 3]} scale={[6, 4, 1]} />
        {/* 아래 바다에서 올라오는 청록 반사광 */}
        <Lightformer form="rect" intensity={1.4} color="#6FE3DA" position={[0, -5, 2]} scale={[8, 4, 1]} />
        {/* 뒤쪽 부드러운 크림 림 */}
        <Lightformer form="ring" intensity={2.2} color="#FFF7EA" position={[-3, 2, -5]} scale={3} />
      </Environment>
      <hemisphereLight args={['#D8F3FF', '#1A5E7A', 0.9]} />
      <directionalLight position={[4, 6, 5]} intensity={2.6} color="#FFE2B5" />
      <directionalLight position={[-4, 2, -3]} intensity={0.9} color="#BFEFFF" />
    </>
  )
}

// 마우스 패럴랙스 + 입질 시 미세한 카메라 흔들림
function CameraRig() {
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1)
    const cam = state.camera
    const { phase } = useStore.getState()
    const mx = fx.mouse.x - 0.5
    const my = fx.mouse.y - 0.5

    cam.position.x = damp(cam.position.x, mx * 0.28, 2.5, dt)
    cam.position.y = damp(cam.position.y, my * 0.16, 2.5, dt)
    cam.position.z = damp(cam.position.z, phase === 'caught' ? 5.6 : 6, 2, dt)

    if (phase === 'bite' && !fx.reducedMotion) {
      const a = 0.02
      cam.position.x += (Math.random() - 0.5) * a
      cam.position.y += (Math.random() - 0.5) * a
    }
    cam.lookAt(0, 0, 0)
  })
  return null
}
