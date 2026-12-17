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
      onCreated={({ gl }) => gl.setClearColor('#0D0F12')}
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

// 스튜디오 림라이트 HDRI 를 Lightformer 로 직접 구성 (외부 .hdr 다운로드 없음 → 오프라인·모바일 안전)
// 실제 HDRI 를 쓰고 싶다면 <Environment files="/studio.hdr" /> 로 바꾸세요.
function StudioLight() {
  return (
    <>
      <Environment resolution={fx.isMobile ? 128 : 256} frames={1}>
        {/* 위-앞 소프트박스 (키) */}
        <Lightformer form="rect" intensity={1.6} color="#F4EFE6" position={[0, 4, 5]} scale={[8, 3, 1]} />
        {/* 좌후방 샴페인 골드 림 */}
        <Lightformer form="rect" intensity={7} color="#C8B288" position={[-6, 1.5, -4]} scale={[2, 9, 1]} />
        {/* 우후방 차가운 아이보리 림 */}
        <Lightformer form="rect" intensity={5} color="#e8eef5" position={[6, 1, -4]} scale={[2, 9, 1]} />
        {/* 바닥 반사 (수면) */}
        <Lightformer form="circle" intensity={0.6} color="#8fa3b8" position={[0, -5, 2]} scale={4} />
      </Environment>
      <directionalLight position={[-4, 3, -5]} intensity={2.4} color="#C8B288" />
      <directionalLight position={[5, 2, -4]} intensity={1.4} color="#dfe7f0" />
      <directionalLight position={[2, 4, 6]} intensity={0.35} color="#F4EFE6" />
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
