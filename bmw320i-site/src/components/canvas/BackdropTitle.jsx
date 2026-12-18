import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import gsap from 'gsap'
import { Text } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import archivo900 from '@fontsource/archivo/files/archivo-latin-900-normal.woff?url'
import archivo500 from '@fontsource/archivo/files/archivo-latin-500-normal.woff?url'
import { useStore } from '../../lib/store'
import { SHOTS } from '../../config'

// 01 타이틀을 차 '뒤' 3D 공간에 세운다 → 차가 글자를 가리고, 바닥에 글자가 비친다
export function BackdropTitle() {
  const s = SHOTS[0]
  const az = (s.az * Math.PI) / 180
  const dir = new THREE.Vector3(Math.cos(az), 0, Math.sin(az))
  const pos = new THREE.Vector3(...s.target).addScaledVector(dir, -6.5)
  const rotY = Math.atan2(dir.x, dir.z)

  const big = useMemo(() => new THREE.MeshBasicMaterial({ color: '#2a2f39', transparent: true, opacity: 0, fog: false, toneMapped: false }), [])
  const small = useMemo(() => new THREE.MeshBasicMaterial({ color: '#8a919d', transparent: true, opacity: 0, fog: false, toneMapped: false }), [])

  // 세로 화면에서는 글자를 줄여 양옆이 잘리지 않게
  const group = useRef()
  useFrame((state) => {
    const aspect = state.size.width / state.size.height
    const portrait = THREE.MathUtils.clamp((1.35 - aspect) / (1.35 - 0.5), 0, 1)
    group.current?.scale.setScalar(1 - portrait * 0.3)
  })

  useEffect(() => {
    const apply = (show, delay = 0) => {
      gsap.to(big, { opacity: show ? 1 : 0, duration: show ? 1.4 : 0.6, delay: show ? delay : 0, ease: 'power2.out', overwrite: true })
      gsap.to(small, { opacity: show ? 1 : 0, duration: show ? 1.4 : 0.6, delay: show ? delay + 0.2 : 0, ease: 'power2.out', overwrite: true })
    }
    const unsub = [
      useStore.subscribe((st, p) => st.ready && !p.ready && apply(st.chapter === 0, 2.6)),
      useStore.subscribe((st, p) => st.chapter !== p.chapter && apply(st.chapter === 0, 0.9)),
    ]
    return () => unsub.forEach((f) => f())
  }, [big, small])

  return (
    <group ref={group} position={[pos.x, 0, pos.z]} rotation-y={rotY}>
      <Text font={archivo900} fontSize={3.5} letterSpacing={-0.06} anchorX="center" anchorY="bottom" position={[0, -0.02, 0]} material={big}>
        320i
      </Text>
      <Text font={archivo500} fontSize={0.34} letterSpacing={0.32} anchorX="left" anchorY="bottom" position={[-3.95, 2.78, 0.01]} material={small}>
        THE 3.
      </Text>
    </group>
  )
}
