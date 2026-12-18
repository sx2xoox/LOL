import { Suspense, useEffect } from 'react'
import { Canvas } from '@react-three/fiber'
import { AdaptiveDpr, PerformanceMonitor, useProgress } from '@react-three/drei'
import { useState } from 'react'
import { Car } from './Car'
import { Particles } from './Particles'
import { AeroFlow } from './AeroFlow'
import { Studio } from './Studio'
import { CameraRig } from './CameraRig'
import { BackdropTitle } from './BackdropTitle'
import { Effects } from './Effects'
import { useStore } from '../../lib/store'
import { fx } from '../../lib/fx'

function Ready() {
  useEffect(() => {
    // 셰이더 컴파일 한 프레임 여유
    const id = setTimeout(() => useStore.getState().setReady(), 250)
    return () => clearTimeout(id)
  }, [])
  return null
}

function ProgressBridge() {
  const { progress } = useProgress()
  useEffect(() => useStore.getState().setProgress(progress), [progress])
  return null
}

export default function Experience() {
  const maxDpr = fx.isMobile ? 1.5 : 2
  const [dpr, setDpr] = useState(Math.min(window.devicePixelRatio || 1, maxDpr))
  return (
    <Canvas
      className="!fixed inset-0"
      flat
      dpr={dpr}
      gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
      camera={{ fov: 32, near: 0.1, far: 120, position: [8, 1, 6] }}
    >
      <PerformanceMonitor onDecline={() => setDpr((d) => Math.max(1, d - 0.25))} />
      <AdaptiveDpr pixelated={false} />
      <ProgressBridge />
      <Studio />
      <CameraRig />
      <Suspense fallback={null}>
        <BackdropTitle />
        <Car />
        <Particles />
        <AeroFlow />
        <Ready />
      </Suspense>
      <Effects />
    </Canvas>
  )
}
