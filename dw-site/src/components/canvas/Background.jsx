import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { oceanVertex, oceanFragment } from '../../shaders/ocean'
import { fx, MAX_RIPPLES } from '../../lib/fx'
import { damp } from '../../lib/math'
import { hexVec3 } from '../../lib/three-utils'
import { useStore } from '../../lib/store'

export function Background() {
  const mat = useRef()
  const prev = useRef({ x: 0.5, y: 0.5 })

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uMouse: { value: new THREE.Vector2(0.5, 0.5) },
      uEnergy: { value: 0 },
      uDepth: { value: 0 },
      uCharge: { value: 0 },
      uRipples: { value: fx.ripples }, // 같은 Float32Array 를 매 프레임 업로드
      uDeep: { value: hexVec3('#0B253A') },
      uSea: { value: hexVec3('#1A5E7A') },
      uAqua: { value: hexVec3('#6FE3DA') },
      uCream: { value: hexVec3('#FFF7EA') },
      uSun: { value: hexVec3('#FFC857') },
    }),
    [],
  )

  // 모바일은 파동 수를 줄이고 구름을 끔
  const defines = useMemo(
    () => ({ MAX_RIPPLES, LAYERS: fx.isMobile ? 1 : 2, WAVES: fx.isMobile ? 11 : 18 }),
    [],
  )

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1)
    const u = mat.current.uniforms
    fx.now += dt
    u.uTime.value = fx.now
    u.uRes.value.set(state.size.width, state.size.height)

    // 부드럽게 따라오는 커서 + 속도 기반 일렁임 에너지
    const m = u.uMouse.value
    m.x = damp(m.x, fx.mouse.x, 2.6, dt)
    m.y = damp(m.y, fx.mouse.y, 2.6, dt)
    const vel = Math.hypot(fx.mouse.x - prev.current.x, fx.mouse.y - prev.current.y) / Math.max(dt, 1e-3)
    prev.current.x = fx.mouse.x
    prev.current.y = fx.mouse.y
    const target = Math.min(vel * 0.5, 1)
    u.uEnergy.value = damp(u.uEnergy.value, target, target > u.uEnergy.value ? 5 : 1.1, dt)

    u.uDepth.value = damp(u.uDepth.value, fx.progress, 2.5, dt)
    const charging = useStore.getState().phase === 'charging'
    u.uCharge.value = damp(u.uCharge.value, charging ? fx.power : 0, charging ? 6 : 3, dt)
  })

  return (
    <mesh frustumCulled={false} renderOrder={-1}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        ref={mat}
        uniforms={uniforms}
        defines={defines}
        vertexShader={oceanVertex}
        fragmentShader={oceanFragment}
        depthTest={false}
        depthWrite={false}
      />
    </mesh>
  )
}
