import { useMemo } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { useCarAsset } from '../../lib/carAsset'
import { fx } from '../../lib/fx'

// ─────────────────────────────────────────────────────────────
//  풍동 기류선: 차의 단면 프로파일(지붕 높이·반폭)을 따라 앞→뒤로 흐르는 1px 선분.
//  상태 없이 정점 셰이더에서 시간으로만 위치를 계산 → 아주 가볍다.
// ─────────────────────────────────────────────────────────────
const VS = /* glsl */ `
#define N 48
uniform float uTop[N];
uniform float uHalfW[N];
uniform float uLen, uBase, uTime, uWidth;
attribute vec4 aSeed; // x 레인(각도), y 표면 오프셋, z 속도, w 위상
attribute float aEnd;
varying float vAlpha;

void profile(float x, out float top, out float hw) {
  float f = clamp((x / uLen + 0.5) * float(N) - 0.5, 0.0, float(N) - 1.001);
  int i = int(floor(f));
  float t = fract(f);
  top = mix(uTop[i], uTop[i + 1], t);
  hw = mix(uHalfW[i], uHalfW[i + 1], t);
  // 차 밖으로 나가면 서서히 바닥 높이로
  float out_ = clamp((abs(x) - uLen * 0.5) / 1.4, 0.0, 1.0);
  top = mix(top, uBase + 0.25, out_ * out_);
  hw = mix(hw, uWidth * 0.5, out_);
}

void main() {
  float span = uLen + 3.6;
  float s = fract(uTime * aSeed.z / span + aSeed.w);
  float x = uLen * 0.5 + 1.8 - s * span - aEnd * aSeed.z * 0.045;
  float top, hw;
  profile(x, top, hw);
  float th = aSeed.x; // 0 = 측면, PI/2 = 지붕, PI = 반대 측면
  float off = aSeed.y;
  vec3 p = vec3(x, uBase + (top - uBase + off) * sin(th), (hw + off) * cos(th));
  vAlpha = smoothstep(0.0, 0.12, s) * (1.0 - smoothstep(0.82, 1.0, s)) * (1.0 - aEnd * 0.85);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`

const FS = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha;
void main() { gl_FragColor = vec4(uColor, vAlpha * uOpacity); }`

export function AeroFlow() {
  const { profile, dims } = useCarAsset()
  const LINES = fx.isMobile ? 420 : 900

  const { geometry, material } = useMemo(() => {
    const seed = new Float32Array(LINES * 2 * 4)
    const end = new Float32Array(LINES * 2)
    for (let i = 0; i < LINES; i++) {
      const th = Math.random() < 0.5 ? Math.PI / 2 + (Math.random() - 0.5) * 2.6 : Math.random() * Math.PI
      const s = [th, 0.04 + Math.pow(Math.random(), 2.5) * 0.5, 3 + Math.random() * 6, Math.random()]
      for (let e = 0; e < 2; e++) {
        seed.set(s, (i * 2 + e) * 4)
        end[i * 2 + e] = e
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LINES * 2 * 3), 3))
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4))
    g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1))
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 20)
    const m = new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: profile.top },
        uHalfW: { value: profile.half },
        uLen: { value: dims.length },
        uWidth: { value: dims.width },
        uBase: { value: dims.height * 0.28 },
        uTime: { value: 0 },
        uColor: { value: new THREE.Color('#9CCBFF').convertSRGBToLinear().multiplyScalar(1.4) },
        uOpacity: { value: 0.22 },
      },
      vertexShader: VS,
      fragmentShader: FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    return { geometry: g, material: m }
  }, [profile, dims, LINES])

  useFrame((s) => (material.uniforms.uTime.value = s.clock.elapsedTime))
  return <lineSegments geometry={geometry} material={material} frustumCulled={false} renderOrder={3} />
}
