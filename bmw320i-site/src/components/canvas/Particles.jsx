import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { GPUComputationRenderer } from 'three/examples/jsm/misc/GPUComputationRenderer.js'
import gsap from 'gsap'
import { useCarAsset, PARTICLE_SIZE } from '../../lib/carAsset'
import { useStore } from '../../lib/store'
import { fx } from '../../lib/fx'
import { NOISE } from '../../shaders/noise.glsl.js'

// ─────────────────────────────────────────────────────────────
//  커서 반응형 파티클 (GPGPU)
//  위치·속도 텍스처를 매 프레임 GPU 에서 적분한다.
//   · 스프링: 입자마다 차체 표면 목표점으로 당김 (복원 = '착 달라붙음')
//   · 커서: 마우스 광선에서 반경 안의 입자를 바깥 + 뒤쪽(바람 방향)으로 밀어냄
//   · 미세 기류: 값 노이즈로 늘 살짝 떨림
//   · 첫 로딩: 넓게 흩어진 입자가 시간차를 두고 모여 실루엣을 만든다
// ─────────────────────────────────────────────────────────────
const VELOCITY = /* glsl */ `
uniform float uDt, uTime, uIntro, uRadius, uStrength;
uniform vec3 uRayO, uRayD;
uniform sampler2D tTarget;
${NOISE}
void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec3 p = texture2D(texturePosition, uv).xyz;
  vec3 v = texture2D(textureVelocity, uv).xyz;
  vec4 t = texture2D(tTarget, uv);
  float rnd = t.w;

  float delay = rnd * 1.7;
  float k = smoothstep(delay, delay + 1.2, uIntro);
  vec3 acc = (t.xyz - p) * mix(1.2, 30.0, k);

  vec3 n = vnoise3(p * 1.3 + vec3(uTime * 0.4, uTime * 0.1, uTime * 0.25));
  acc += n * (0.45 + (1.0 - k) * 5.0);
  acc.x -= (1.0 - k) * 1.2;

  vec3 op = p - uRayO;
  vec3 c = uRayO + uRayD * dot(op, uRayD);
  vec3 d = p - c;
  float dist = length(d);
  float f = 1.0 - smoothstep(uRadius * 0.1, uRadius, dist);
  f *= f;
  acc += (d / (dist + 1e-3) * 58.0 + vec3(-26.0, 6.0, 0.0) + n * 24.0) * f * uStrength * k;

  v += acc * uDt;
  v *= exp(-uDt * mix(1.5, 7.0, k));
  gl_FragColor = vec4(v, 1.0);
}`

const POSITION = /* glsl */ `
uniform float uDt;
void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec4 p = texture2D(texturePosition, uv);
  vec3 v = texture2D(textureVelocity, uv).xyz;
  p.xyz += v * uDt;
  gl_FragColor = p;
}`

const RENDER_VS = /* glsl */ `
uniform sampler2D tPos, tVel;
uniform float uSize, uPixelRatio, uOpacity;
uniform vec3 uBlue;
attribute vec2 reference;
attribute vec3 aColor;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec3 p = texture2D(tPos, reference).xyz;
  vec3 v = texture2D(tVel, reference).xyz;
  float energy = clamp(length(v) * 0.32, 0.0, 1.0);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * uPixelRatio * (0.5 + aRand * 0.9) * (1.0 + energy * 0.9) / -mv.z;
  vColor = mix(aColor, uBlue * 3.2, energy);
  vAlpha = uOpacity * mix(1.0, 1.6, energy);
}`

const RENDER_FS = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float a = smoothstep(0.5, 0.08, d) * vAlpha;
  gl_FragColor = vec4(vColor, a);
}`

export function Particles() {
  const { targets, colors, count, dims } = useCarAsset()
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)
  const ray = useMemo(() => new THREE.Raycaster(), [])
  const strength = useRef(0)

  const sim = useMemo(() => {
    const S = PARTICLE_SIZE
    const gpu = new GPUComputationRenderer(S, S, gl)
    if (fx.isMobile) gpu.setDataType(THREE.HalfFloatType)
    const pos0 = gpu.createTexture()
    const vel0 = gpu.createTexture()
    const pd = pos0.image.data
    // 시작: 차를 둘러싼 넓은 소용돌이 고리
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const r = 5 + Math.random() * 9
      pd[i * 4] = Math.cos(a) * r
      pd[i * 4 + 1] = 0.2 + Math.random() * 5.5
      pd[i * 4 + 2] = Math.sin(a) * r * 0.75
      pd[i * 4 + 3] = 1
    }
    const tTarget = new THREE.DataTexture(targets, S, S, THREE.RGBAFormat, THREE.FloatType)
    tTarget.needsUpdate = true

    const velVar = gpu.addVariable('textureVelocity', VELOCITY, vel0)
    const posVar = gpu.addVariable('texturePosition', POSITION, pos0)
    gpu.setVariableDependencies(velVar, [posVar, velVar])
    gpu.setVariableDependencies(posVar, [posVar, velVar])
    Object.assign(velVar.material.uniforms, {
      uDt: { value: 0 },
      uTime: { value: 0 },
      uIntro: { value: 0 },
      uRadius: { value: 0.7 },
      uStrength: { value: 0 },
      uRayO: { value: new THREE.Vector3() },
      uRayD: { value: new THREE.Vector3(0, 0, -1) },
      tTarget: { value: tTarget },
    })
    posVar.material.uniforms.uDt = { value: 0 }
    const err = gpu.init()
    if (err) console.error(err)
    return { gpu, velVar, posVar, tTarget }
  }, [gl, count, targets])

  const { geometry, material } = useMemo(() => {
    const S = PARTICLE_SIZE
    const g = new THREE.BufferGeometry()
    const ref = new Float32Array(count * 2)
    const rnd = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      ref[i * 2] = ((i % S) + 0.5) / S
      ref[i * 2 + 1] = (Math.floor(i / S) + 0.5) / S
      rnd[i] = Math.random()
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    g.setAttribute('reference', new THREE.BufferAttribute(ref, 2))
    g.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
    g.setAttribute('aRand', new THREE.BufferAttribute(rnd, 1))
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 30)
    const m = new THREE.ShaderMaterial({
      uniforms: {
        tPos: { value: null },
        tVel: { value: null },
        uSize: { value: 18 },
        uPixelRatio: { value: 1 },
        uOpacity: { value: 0.9 }, // 첫 로딩 집결용. MODEL 모드는 차체가 드러난 뒤 0
        uBlue: { value: new THREE.Color('#4FA8FF').convertSRGBToLinear() },
      },
      vertexShader: RENDER_VS,
      fragmentShader: RENDER_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    return { geometry: g, material: m }
  }, [count, colors])

  // MODEL 모드: 파티클을 완전히 숨겨 도장 광택만 남긴다.
  //  · 첫 로딩: 입자가 모여 실루엣을 만든 뒤, 차체가 드러나는 동안(Car 의 reveal: 2.1s 후 1.9s) 사라진다
  //  · PARTICLE 모드: 차체가 디졸브되는 동안 입자가 커지며 나타난다
  useEffect(() => {
    const u = material.uniforms
    const apply = (mode, delay = 0) => {
      const p = mode === 'particle'
      gsap.to(u.uSize, { value: p ? 30 : 18, duration: 1.4, delay, ease: 'power2.inOut', overwrite: true })
      gsap.to(u.uOpacity, { value: p ? 1 : 0, duration: p ? 1.4 : 1.1, delay: p ? 0 : delay + 0.5, ease: 'power2.inOut', overwrite: true })
    }
    const unsub = [
      useStore.subscribe((s, p) => s.ready && !p.ready && apply(s.mode, 2.6)),
      useStore.subscribe((s, p) => s.mode !== p.mode && apply(s.mode)),
    ]
    if (useStore.getState().ready) apply(useStore.getState().mode)
    return () => unsub.forEach((f) => f())
  }, [material])

  const points = useRef()

  useEffect(() => () => {
    sim.gpu.dispose()
    sim.tTarget.dispose()
    geometry.dispose()
    material.dispose()
  }, [sim, geometry, material])

  useFrame((state, delta) => {
    // 숨겨진 동안은 그리지도, 시뮬레이션하지도 않는다 (입자는 표면 목표점에 머문 채 대기)
    const hidden = material.uniforms.uOpacity.value < 0.002 && useStore.getState().mode === 'model'
    if (points.current) points.current.visible = !hidden
    if (hidden) return
    const steps = Math.min(4, Math.max(1, Math.ceil(delta / (1 / 45))))
    const dt = Math.min(delta, 1 / 11) / steps
    const u = sim.velVar.material.uniforms
    const t = state.clock.elapsedTime
    if (useStore.getState().ready && fx.introStart < 0) fx.introStart = t
    u.uIntro.value = fx.introStart < 0 ? 0 : t - fx.introStart
    u.uTime.value = t
    u.uDt.value = dt
    sim.posVar.material.uniforms.uDt.value = dt

    // 커서 광선 (월드)
    ray.setFromCamera(fx.mouse, camera)
    u.uRayO.value.copy(ray.ray.origin)
    u.uRayD.value.copy(ray.ray.direction)
    const idle = performance.now() - fx.lastMove > (fx.isTouch ? 400 : 2600)
    const want = fx.pointerActive && !idle ? 1 : 0
    strength.current += (want - strength.current) * (1 - Math.exp(-dt * (want ? 6 : 2.5)))
    u.uStrength.value = strength.current
    // 근접 컷에서는 반경을 줄여 화면상 크기를 비슷하게
    u.uRadius.value = THREE.MathUtils.clamp(camera.position.length() * 0.085, 0.32, 0.8)

    for (let i = 0; i < steps; i++) sim.gpu.compute()
    material.uniforms.tPos.value = sim.gpu.getCurrentRenderTarget(sim.posVar).texture
    material.uniforms.tVel.value = sim.gpu.getCurrentRenderTarget(sim.velVar).texture
    material.uniforms.uPixelRatio.value = state.viewport.dpr * (state.size.height / 900)
  })

  return <points ref={points} geometry={geometry} material={material} frustumCulled={false} renderOrder={2} />
}
