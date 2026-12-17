export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const lerp = (a, b, t) => a + (b - a) * t
export const smooth = (t) => t * t * (3 - 2 * t)
// 챕터 c 근처에서 1, 멀어질수록 0 (폭 w)
export const near = (progress, c, w = 1) => smooth(clamp(1 - Math.abs(progress - c) / w))
// 프레임레이트 독립 감쇠
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt))
