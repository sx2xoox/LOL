import * as THREE from 'three'
import { useGLTF } from '@react-three/drei'
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js'
import { MODEL_URL, CAR } from '../config'
import { createCarMaterial } from './carMaterial'
import { fx } from './fx'

// ─────────────────────────────────────────────────────────────
//  GLB 한 번 읽어서 차·파티클·기류가 같이 쓰는 데이터를 만든다.
//  · 바운딩 박스로 스케일(길이 = CAR.length m) · 중심(x,z = 0) · 바닥(y = 0) 자동 정렬
//  · 표면 샘플(위치·법선·텍스처 색) → 파티클 목표점
//  · 길이 방향 단면 프로파일(지붕 높이·반폭) → 기류 라인
// ─────────────────────────────────────────────────────────────
const cache = new WeakMap()

export const PARTICLE_SIZE = fx.isMobile ? 128 : 224 // 시뮬레이션 텍스처 한 변 (개수 = 제곱)
const PROFILE_N = 48

function pixelsOf(tex) {
  const img = tex?.image
  if (!img) return null
  const w = img.width, h = img.height
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(img, 0, 0)
  return { w, h, data: ctx.getImageData(0, 0, w, h).data }
}

function build(gltf) {
  let src
  gltf.scene.traverse((o) => {
    if (o.isMesh && !src) src = o
  })
  const geometry = src.geometry
  geometry.computeBoundingBox()
  const box = geometry.boundingBox
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const s = CAR.length / size.x
  const matrix = new THREE.Matrix4()
    .makeTranslation(-center.x * s, -box.min.y * s, -center.z * s)
    .multiply(new THREE.Matrix4().makeScale(s, s, s))
  const dims = { length: size.x * s, height: size.y * s, width: size.z * s, scale: s }
  const material = createCarMaterial(src.material)

  // 오브젝트 좌표 → 월드(정렬 후) 좌표
  const toWorld = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(matrix)

  // ── 표면 샘플 ──
  const count = PARTICLE_SIZE * PARTICLE_SIZE
  const sampler = new MeshSurfaceSampler(new THREE.Mesh(geometry)).build()
  const px = pixelsOf(src.material.map)
  const targets = new Float32Array(count * 4)
  const colors = new Float32Array(count * 3)
  const p = new THREE.Vector3(), n = new THREE.Vector3(), uv = new THREE.Vector2(), col = new THREE.Color()
  const normalM = new THREE.Matrix3().getNormalMatrix(matrix)
  const silver = new THREE.Color(0.74, 0.77, 0.83)
  const blue = new THREE.Color('#4FA8FF').convertSRGBToLinear()
  const bins = Array.from({ length: PROFILE_N }, () => ({ top: 0, half: 0 }))

  for (let i = 0; i < count; i++) {
    sampler.sample(p, n, col, uv)
    p.applyMatrix4(matrix)
    n.applyMatrix3(normalM).normalize()
    p.addScaledVector(n, 0.012) // 표면에서 살짝 띄워 Z-파이팅 방지
    targets.set([p.x, p.y, p.z, Math.random()], i * 4)

    let r = 0.1, g = 0.1, b = 0.1
    if (px) {
      const tx = Math.min(px.w - 1, Math.floor(uv.x * px.w))
      const ty = Math.min(px.h - 1, Math.floor(uv.y * px.h)) // glTF 텍스처는 flipY=false
      const k = (ty * px.w + tx) * 4
      r = px.data[k] / 255
      g = px.data[k + 1] / 255
      b = px.data[k + 2] / 255
    }
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const red = r - Math.max(g, b) > 0.25
    if (red) col.setRGB(r, g * 0.4, b * 0.4).convertSRGBToLinear().multiplyScalar(2.2)
    else if (Math.random() < 0.2) col.copy(blue).multiplyScalar(0.5 + lum)
    else col.copy(silver).multiplyScalar(0.16 + lum * 1.25)
    colors.set([col.r, col.g, col.b], i * 3)

    const bi = Math.min(PROFILE_N - 1, Math.max(0, Math.floor(((p.x + dims.length / 2) / dims.length) * PROFILE_N)))
    bins[bi].top = Math.max(bins[bi].top, p.y)
    if (p.y > dims.height * 0.3 && p.y < dims.height * 0.62) bins[bi].half = Math.max(bins[bi].half, Math.abs(p.z))
  }

  // 프로파일 스무딩
  const smooth = (arr) => arr.map((v, i) => (arr[Math.max(0, i - 1)] + v * 2 + arr[Math.min(arr.length - 1, i + 1)]) / 4)
  let top = bins.map((b) => b.top), half = bins.map((b) => b.half || dims.width * 0.4)
  for (let k = 0; k < 2; k++) {
    top = smooth(top)
    half = smooth(half)
  }

  // 램프 위치(월드) — 헤드램프 스포트라이트·카메라 컷 참고
  const lamps = {
    headL: toWorld(0.47, 0.12, 0.18),
    headR: toWorld(0.47, 0.12, -0.18),
    tailL: toWorld(-0.47, 0.19, 0.16),
    tailR: toWorld(-0.47, 0.19, -0.16),
  }

  return { geometry, material, matrix, dims, targets, colors, count, profile: { top, half, n: PROFILE_N }, lamps }
}

export function useCarAsset() {
  const gltf = useGLTF(MODEL_URL, false, true)
  if (!cache.has(gltf)) cache.set(gltf, build(gltf))
  return cache.get(gltf)
}

useGLTF.preload(MODEL_URL, false, true)
