import { EffectComposer, Bloom, Vignette, ToneMapping, Noise } from '@react-three/postprocessing'
import { ToneMappingMode, BlendFunction } from 'postprocessing'
import { fx } from '../../lib/fx'

// HDR 로 그린 뒤: 밝기 1 넘는 부분(DRL·테일램프·라이트 블레이드·흩어진 입자)만 번짐 → ACES → 비네트
export function Effects() {
  return (
    <EffectComposer multisampling={fx.isMobile ? 0 : 4} disableNormalPass>
      <Bloom mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.25} intensity={1.15} radius={0.72} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.22} darkness={0.82} />
      <Noise opacity={0.035} blendFunction={BlendFunction.OVERLAY} />
    </EffectComposer>
  )
}
