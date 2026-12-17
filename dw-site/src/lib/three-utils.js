import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'

// '#RRGGBB' → 셰이더용 vec3 (sRGB 값 그대로; 커스텀 셰이더는 색공간 변환을 하지 않음)
export function hexVec3(hex) {
  const n = parseInt(hex.replace('#', ''), 16)
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

// Tripo 등 외부 GLB 를 크기·중심 정규화. axis: 'y'(키 기준) | 'max'(가장 긴 변 기준)
// yaw: 모델이 바라보는 방향을 사이트 기준(정면 +z)으로 돌리는 Y축 회전
export function normalizeModel(source, size = 1.9, axis = 'y', yaw = 0) {
  const model = cloneSkinned(source) // 스킨드 메시도 뼈대까지 제대로 복제
  model.rotation.y = yaw
  model.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(model)
  const dims = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const ref = axis === 'y' ? dims.y : Math.max(dims.x, dims.y, dims.z)
  const s = size / (ref || 1)

  model.traverse((o) => {
    if (o.isMesh) {
      const mats = Array.isArray(o.material) ? o.material : [o.material]
      mats.forEach((m) => {
        if ('envMapIntensity' in m) m.envMapIntensity = 1.15
      })
    }
  })

  const wrapper = new THREE.Group()
  model.position.sub(center)
  wrapper.add(model)
  wrapper.scale.setScalar(s)
  return wrapper
}

// ─────────────────────────────────────────────────────────────
//  자동 리깅된 GLB 에서 "손에 든 낚싯대" 를 손뼈에 100% 묶음
//  Tripo 자동 리깅은 낚싯대 정점 가중치를 팔·머리·몸통에 섞어 두어서, 팔을 돌리면 낚싯대가 고무처럼 휜다.
//  찾는 법: ① 손 바깥쪽에서 가장 높은 정점 = 낚싯대 끝  ② 끝~손 선분에서 일정 거리 안에 있으면서
//          ③ 텍스처 색이 나무색(갈색) 또는 끝 근처의 어두운 캡인 정점  → 가중치를 손뼈 하나로
//  반환: { tip (wrapper 로컬), count }
// ─────────────────────────────────────────────────────────────
function texturePixels(map) {
  const img = map?.image
  if (!img || !img.width) return null
  const cv = document.createElement('canvas')
  cv.width = img.width
  cv.height = img.height
  const cx = cv.getContext('2d', { willReadFrequently: true })
  cx.drawImage(img, 0, 0)
  return { data: cx.getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height, flipY: map.flipY }
}

export function replaceHeldRod(wrapper, handBoneName, { side = -1 } = {}) {
  wrapper.updateMatrixWorld(true)
  const hand = wrapper.getObjectByName(handBoneName)
  if (!hand) return null
  const inv = new THREE.Matrix4().copy(wrapper.matrixWorld).invert()
  const handPos = hand.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv)

  const meshes = []
  wrapper.traverse((o) => o.isSkinnedMesh && meshes.push(o))
  for (const m of meshes) m.geometry = m.geometry.clone() // 캐시된 원본 GLB 지오메트리는 건드리지 않음
  const v = new THREE.Vector3()
  const toLocal = (m, i) => v.fromBufferAttribute(m.geometry.attributes.position, i).applyMatrix4(m.matrixWorld).applyMatrix4(inv)

  let tip = null
  for (const m of meshes) {
    const p = m.geometry.attributes.position
    for (let i = 0; i < p.count; i++) {
      toLocal(m, i)
      if (v.x * side > Math.abs(handPos.x) * 0.9 && (!tip || v.y > tip.y)) tip = v.clone()
    }
  }
  if (!tip) return null

  const dir = tip.clone().sub(handPos).normalize()
  const a = handPos.clone().addScaledVector(dir, -0.2)
  const seg = tip.clone().sub(a)
  const segLen2 = seg.lengthSq()
  const c = new THREE.Vector3()
  const uv = new THREE.Vector2()

  // 정점 색 (텍스처 샘플) → HSV
  const colorAt = (m, px, i) => {
    uv.fromBufferAttribute(m.geometry.attributes.uv, i)
    const x = Math.min(px.w - 1, Math.max(0, Math.floor(uv.x * px.w)))
    const yv = px.flipY ? 1 - uv.y : uv.y
    const y = Math.min(px.h - 1, Math.max(0, Math.floor(yv * px.h)))
    const o = (y * px.w + x) * 4
    const r = px.data[o] / 255, g = px.data[o + 1] / 255, b = px.data[o + 2] / 255
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b)
    const sat = mx > 0 ? (mx - mn) / mx : 0
    const hue = mx === mn ? 0 : mx === r ? (((g - b) / (mx - mn) + 6) % 6) * 60 : mx === g ? ((b - r) / (mx - mn) + 2) * 60 : ((r - g) / (mx - mn) + 4) * 60
    return { hue, sat, val: mx }
  }

  // ① 확실한 나무색 정점으로 낚싯대 축을 맞춤 (PCA). 처음엔 손~끝 대략선 근처에서 모으고,
  //    맞춘 축을 따라 손잡이 쪽으로 넓혀 가며 3번 다시 맞춤
  const per = meshes.map((m) => ({ m, px: texturePixels(m.material.map), idx: m.skeleton.bones.findIndex((b) => b.name === handBoneName) }))
  const isWood = ({ hue, sat, val }) => val > 0.12 && val < 0.75 && sat > 0.3 && hue >= 8 && hue <= 38
  let mean = null
  let axis = dir.clone()
  let tmin = 0, tmax = 0, R = 0.02, handT = -Infinity
  for (let pass = 0; pass < 4; pass++) {
    const pts = []
    for (const { m, px } of per) {
      if (!px || !m.geometry.attributes.uv) continue
      const p = m.geometry.attributes.position
      for (let i = 0; i < p.count; i++) {
        toLocal(m, i)
        if (!mean) {
          const t = THREE.MathUtils.clamp(c.copy(v).sub(a).dot(seg) / segLen2, 0, 1)
          c.copy(a).addScaledVector(seg, t)
          if (v.distanceTo(c) > 0.06) continue
        } else {
          const t = c.copy(v).sub(mean).dot(axis)
          if (t < Math.max(tmin - 0.25, handT - 0.12) || t > tmax + 0.02) continue
          if (c.copy(v).sub(mean).addScaledVector(axis, -t).length() > R * 2.2) continue
        }
        if (isWood(colorAt(m, px, i))) pts.push(v.clone())
      }
    }
    if (pts.length < 20) return { tip, count: 0 }
    mean = pts.reduce((acc, p) => acc.add(p), new THREE.Vector3()).divideScalar(pts.length)
    for (let it = 0; it < 12; it++) {
      const nx = new THREE.Vector3()
      for (const p of pts) {
        const d = c.copy(p).sub(mean)
        nx.addScaledVector(d, d.dot(axis))
      }
      axis = nx.normalize()
    }
    if (axis.dot(dir) < 0) axis.negate()
    tmin = Infinity
    tmax = -Infinity
    const radial = []
    for (const p of pts) {
      const t = c.copy(p).sub(mean).dot(axis)
      tmin = Math.min(tmin, t)
      tmax = Math.max(tmax, t)
      radial.push(c.copy(p).sub(mean).addScaledVector(axis, -t).length())
    }
    radial.sort((x, y) => x - y)
    R = THREE.MathUtils.clamp(radial[Math.floor(radial.length * 0.9)] * 1.35, 0.008, 0.02)
    handT = c.copy(handPos).sub(mean).dot(axis)
  }
  const tipT = c.copy(tip).sub(mean).dot(axis)
  tmax = Math.max(tmax, tipT) + 0.01

  // ② 원래 낚싯대 삼각형을 지움 (가중치가 섞여 있어 팔을 돌리면 휘고, 모자챙과 붙어 있어 늘어남)
  //    원기둥 안이면서 모자·비옷의 노랑이 아니고, 손 주변에서는 피부색도 아닌 정점 → 그 정점을 쓰는 삼각형 삭제
  const handZone = (t) => t < handT + 0.07
  let count = 0
  for (const { m, px } of per) {
    const geo = m.geometry
    const p = geo.attributes.position
    const n = p.count
    const kill = new Uint8Array(n)
    for (let i = 0; i < n; i++) {
      toLocal(m, i)
      const t = c.copy(v).sub(mean).dot(axis)
      if (t < Math.max(tmin - 0.01, handT - 0.12) || t > tmax) continue
      const rr = c.copy(v).sub(mean).addScaledVector(axis, -t).length()
      if (rr > (Math.abs(t - tipT) < 0.03 ? R * 1.8 : R * 1.25)) continue
      if (px && geo.attributes.uv) {
        const { hue, sat, val } = colorAt(m, px, i)
        if (hue > 36 && hue < 75 && sat > 0.25) continue // 모자챙·비옷의 노랑
        if (handZone(t) && val > 0.62 && hue < 40 && sat < 0.55) continue // 주먹(피부)
      }
      kill[i] = 1
      count++
    }
    const index = geo.index
    if (!index) continue
    const keep = []
    for (let k = 0; k < index.count; k += 3) {
      const i0 = index.getX(k), i1 = index.getX(k + 1), i2 = index.getX(k + 2)
      if (kill[i0] || kill[i1] || kill[i2]) continue
      keep.push(i0, i1, i2)
    }
    geo.setIndex(keep)
  }

  // ③ 새 낚싯대를 손뼈에 붙임 (원래 축 그대로, 조금 더 길고 끝으로 갈수록 가늘게)
  const start = mean.clone().addScaledVector(axis, Math.max(tmin, handT - 0.1))
  const origTip = mean.clone().addScaledVector(axis, tipT)
  const L = start.distanceTo(origTip) * 1.45
  const end = start.clone().addScaledVector(axis, L)
  const group = new THREE.Group()
  const wood = new THREE.MeshPhysicalMaterial({ color: '#7B4A2C', roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.3 })
  const navy = new THREE.MeshPhysicalMaterial({ color: '#1F3550', roughness: 0.3, clearcoat: 1 })
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.38, R * 0.85, L, 12, 1), wood)
  shaft.position.y = L / 2
  const ball = new THREE.Mesh(new THREE.SphereGeometry(R * 0.9, 14, 10), navy)
  ball.position.y = L
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.05, R * 1.05, 0.06, 12), navy)
  grip.position.y = 0.035
  const ring = new THREE.Mesh(new THREE.TorusGeometry(R * 0.7, R * 0.18, 6, 12), navy)
  ring.position.y = L * 0.62
  ring.rotation.x = Math.PI / 2
  const tipMarker = new THREE.Object3D()
  tipMarker.position.y = L + R
  group.add(shaft, ball, grip, ring, tipMarker)
  for (const o of [shaft, ball, grip, ring]) o.castShadow = true
  // wrapper 로컬 → 월드 → 손뼈에 붙이기
  group.position.copy(start)
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis)
  group.applyMatrix4(wrapper.matrixWorld)
  wrapper.updateMatrixWorld(true)
  hand.attach(group)
  return { tip: end, tipObject: tipMarker, count, radius: R }
}
