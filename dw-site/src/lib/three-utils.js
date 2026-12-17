import * as THREE from 'three'

// '#RRGGBB' → 셰이더용 vec3 (sRGB 값 그대로; 커스텀 셰이더는 색공간 변환을 하지 않음)
export function hexVec3(hex) {
  const n = parseInt(hex.replace('#', ''), 16)
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

// Tripo 등 외부 GLB 를 크기·중심 정규화. axis: 'y'(키 기준) | 'max'(가장 긴 변 기준)
// yaw: 모델이 바라보는 방향을 사이트 기준(정면 +z)으로 돌리는 Y축 회전
export function normalizeModel(source, size = 1.9, axis = 'y', yaw = 0) {
  const model = source.clone(true)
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
