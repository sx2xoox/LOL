import * as THREE from 'three'

// 3D 오브젝트끼리 공유하는 월드 좌표 (낚싯대 끝 → 낚싯줄·찌, 찌 → 물고기)
export const rig = {
  rodTip: new THREE.Vector3(-0.6, 0.6, 0.4),
  bobber: new THREE.Vector3(),
  landing: new THREE.Vector3(),
  scale: 1,
}
