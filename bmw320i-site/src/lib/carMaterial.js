import * as THREE from 'three'
import { NOISE } from '../shaders/noise.glsl.js'

// ─────────────────────────────────────────────────────────────
//  Tripo 모델은 메쉬 1개 + 텍스처 1장이라 부품이 나뉘어 있지 않다.
//  그래서 셰이더에서 텍스처 색 + 모델 좌표로 영역을 가른다.
//   · 도장면: 블랙 사파이어 = 텍스처에서 유일하게 '파란 기'가 있는 픽셀 → 재도색·클리어코트
//   · 헤드램프(DRL): 앞면 + 바깥쪽 + 밝은 무채색 픽셀 → 발광
//   · 테일램프: 뒷면 + 붉은 픽셀 → 발광
//   · 등장/퇴장: 앞→뒤로 쓸고 지나가는 노이즈 디졸브 (경계는 M 블루로 빛남)
//  좌표 기준(원본 GLB): 앞 = +x, 길이 -0.5~0.5, 높이 0~0.348, 폭 ±0.235
// ─────────────────────────────────────────────────────────────
export const LAMP = {
  head: { xMin: 0.4, yMin: 0.075, yMax: 0.165, zMin: 0.12 },
  tail: { xMax: -0.38, yMin: 0.13, yMax: 0.25 },
}

export function createCarMaterial(src) {
  const uniforms = {
    uPaint: { value: new THREE.Color('#0d1424') },
    uRecolor: { value: 0 },
    uHead: { value: 1 },
    uTail: { value: 1 },
    uReveal: { value: 1 },
    uEdge: { value: new THREE.Color('#2f7dff') },
    uDebug: { value: 0 },
  }
  const m = new THREE.MeshPhysicalMaterial({
    map: src.map,
    normalMap: src.normalMap,
    roughnessMap: src.roughnessMap,
    metalnessMap: src.metalnessMap,
    roughness: 1,
    metalness: 1,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.15,
  })
  if (src.normalScale) m.normalScale.copy(src.normalScale)

  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;')

    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vObj;
        uniform vec3 uPaint; uniform float uRecolor; uniform float uHead; uniform float uTail;
        uniform float uReveal; uniform vec3 uEdge; uniform float uDebug;
        ${NOISE}`
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        // 앞(0) → 뒤(1) 로 쓸리는 디졸브
        float sweep = (0.5 - vObj.x) + (vnoise(vObj * 38.0) - 0.5) * 0.16 + (vnoise(vObj * 9.0) - 0.5) * 0.1;
        float front = uReveal * 1.3 - 0.15;
        if (sweep > front) discard;
        float edgeGlow = (1.0 - smoothstep(0.0, 0.035, front - sweep)) * step(0.001, uReveal) * step(uReveal, 0.999);`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec3 sc = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.0 / 2.2));
        float cmax = max(sc.r, max(sc.g, sc.b));
        float cmin = min(sc.r, min(sc.g, sc.b));
        float sat = (cmax - cmin) / (cmax + 1e-4);
        float blueness = (sc.b - max(sc.r, sc.g)) / (cmax + 1e-3);
        float paintMask = smoothstep(0.08, 0.2, blueness) * smoothstep(0.02, 0.06, cmax);
        // 재도색: 원래 명암(구운 반사)을 살짝 남기고 새 색으로
        float shade = smoothstep(0.04, 0.75, cmax);
        vec3 repaint = uPaint * mix(0.62, 1.12, shade);
        diffuseColor.rgb = mix(diffuseColor.rgb, repaint, paintMask * uRecolor);

        float redness = (sc.r - max(sc.g, sc.b)) / (cmax + 1e-3);
        float tailMask = smoothstep(0.3, 0.55, redness) * step(vObj.x, ${LAMP.tail.xMax.toFixed(3)})
          * step(${LAMP.tail.yMin.toFixed(3)}, vObj.y) * step(vObj.y, ${LAMP.tail.yMax.toFixed(3)});
        float headMask = smoothstep(0.5, 0.78, cmax) * (1.0 - smoothstep(0.12, 0.25, sat))
          * smoothstep(${LAMP.head.xMin.toFixed(3)}, ${(LAMP.head.xMin + 0.02).toFixed(3)}, vObj.x)
          * step(${LAMP.head.yMin.toFixed(3)}, vObj.y) * step(vObj.y, ${LAMP.head.yMax.toFixed(3)})
          * smoothstep(${LAMP.head.zMin.toFixed(3)}, ${(LAMP.head.zMin + 0.01).toFixed(3)}, abs(vObj.z));`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, mix(0.34, 0.26, uRecolor), paintMask);`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, mix(0.55, 0.18, uRecolor), paintMask);`
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        material.clearcoat *= paintMask;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        diffuseColor.rgb *= 1.0 - tailMask * 0.85 * uTail;
        totalEmissiveRadiance += vec3(0.82, 0.9, 1.0) * headMask * uHead * 6.0;
        totalEmissiveRadiance += vec3(1.0, 0.025, 0.018) * tailMask * uTail * (0.7 + 2.6 * cmax * cmax);
        totalEmissiveRadiance += uEdge * edgeGlow * 7.0;`
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        if (uDebug > 0.5) gl_FragColor = vec4(paintMask, headMask + tailMask * 0.5, tailMask, 1.0);`
      )
  }
  m.customProgramCacheKey = () => 'car-paint-v1'
  m.userData.uniforms = uniforms
  return m
}
