// ─────────────────────────────────────────────────────────────
//  Topographic Wave Contour — 수심 등고선 배경 셰이더
//  · fbm 노이즈 높이장 → fract() 로 등고선 추출 (fwidth 로 해상도 무관 안티에일리어싱)
//  · 커서 주변: 높이장을 밀어내고(도메인 워프) 선이 샴페인 골드로 밝아짐
//  · 리플: 찌 착수·입질·낚아챔 지점에서 동심원 파동이 높이장을 흔듦
//  · 길게 누르는 동안: 커서 아래로 소용돌이처럼 등고선이 조여듦 (uCharge)
//  · 스크롤(챕터)이 깊어질수록 등고선 밀도가 올라감 (uDepth)
// ─────────────────────────────────────────────────────────────

export const contourVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    // 카메라와 무관하게 화면 전체를 덮는 풀스크린 쿼드
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

export const contourFragment = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform float uTime;
  uniform vec2  uRes;
  uniform vec2  uMouse;
  uniform float uEnergy;   // 커서 속도 (0..1)
  uniform float uDepth;    // 스크롤 진행도 (0..3)
  uniform float uCharge;   // 낚싯대 힘 모으기 (0..1)
  uniform vec4  uRipples[MAX_RIPPLES]; // xy = uv, z = 시작 시각, w = 세기
  uniform vec3  uBg;
  uniform vec3  uIvory;
  uniform vec3  uGold;

  // ── Simplex 3D noise (Stefan Gustavson / Ashima Arts, MIT) ──
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
    vec3 i  = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);
    vec3 g  = step(x0.yzx, x0.xyz);
    vec3 l  = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;
    i = mod289(i);
    vec4 p = permute(permute(permute(
              i.z + vec4(0.0, i1.z, i2.z, 1.0))
            + i.y + vec4(0.0, i1.y, i2.y, 1.0))
            + i.x + vec4(0.0, i1.x, i2.x, 1.0));
    float n_ = 0.142857142857;
    vec3 ns = n_ * D.wyz - D.xzx;
    vec4 j  = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);
    vec4 x  = x_ * ns.x + ns.yyyy;
    vec4 y  = y_ * ns.x + ns.yyyy;
    vec4 h  = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);
    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
    vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < OCTAVES; i++) {
      v += a * snoise(p);
      p = p * 2.03 + vec3(1.7, 9.2, 3.1);
      a *= 0.42;
    }
    return v;
  }

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  // 등고선 마스크: 값 v 의 정수 경계마다 픽셀 폭 w 만큼의 얇은 선
  float contour(float v, float w) {
    float fw = fwidth(v);
    float d = abs(fract(v - 0.5) - 0.5);
    return 1.0 - smoothstep(fw * (w - 0.5), fw * (w + 0.5), d);
  }

  void main() {
    float aspect = uRes.x / uRes.y;
    vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
    vec2 m = (uMouse - 0.5) * vec2(aspect, 1.0);

    vec2 dm = p - m;
    float md = length(dm);
    float mouseField = exp(-md * md * 6.0);

    // 커서가 물을 살짝 밀어내는 도메인 워프 + 힘 모을 때 소용돌이
    float swirl = uCharge * mouseField * 1.6;
    float cs = cos(swirl), sn = sin(swirl);
    vec2 q = m + mat2(cs, -sn, sn, cs) * dm;
    q += normalize(dm + 1e-5) * mouseField * 0.045 * (0.35 + uEnergy);
    q *= 0.78 + uDepth * 0.1;

    float t = uTime * 0.03;
    float h = fbm(vec3(q, t + uDepth * 0.4));

    // 커서 근처 미세한 일렁임 (움직일 때만 커짐)
    h += mouseField * (0.03 + 0.09 * uEnergy) * sin(md * 34.0 - uTime * 2.4);
    // 힘 모으기: 커서 아래로 수면이 꺼지는 느낌
    h -= uCharge * 0.22 * exp(-md * md * 14.0);

    // 동심원 리플
    float ring = 0.0;
    for (int i = 0; i < MAX_RIPPLES; i++) {
      vec4 r = uRipples[i];
      float age = uTime - r.z;
      if (age < 0.0 || age > 5.0) continue;
      vec2 rp = (r.xy - 0.5) * vec2(aspect, 1.0);
      float d = length(p - rp);
      float front = age * 0.30;
      float x = d - front;
      float env = exp(-x * x * 60.0) * exp(-age * 0.85) * r.w;
      h += sin(x * 64.0) * env * 0.055;
      // 착수 직후 중심부가 잠깐 패이는 느낌
      h -= exp(-d * d * 220.0) * exp(-age * 3.0) * r.w * 0.08;
      ring += env;
    }

    float density = 13.0 + uDepth * 2.5;
    float v = h * density;
    float minor = contour(v, 0.75);
    float major = contour(v / 5.0, 1.1);

    vec3 col = uBg;
    // 위쪽이 아주 약간 밝은 수심 그라디언트
    col += vec3(0.010, 0.012, 0.016) * smoothstep(0.0, 1.0, vUv.y) * (1.0 - uDepth * 0.2);

    float lamp = exp(-md * md * 2.6);
    float glow = clamp(lamp * 0.9 + ring * 0.8 + uCharge * mouseField, 0.0, 1.0);
    vec3 lineCol = mix(uIvory, uGold, glow);

    col = mix(col, lineCol, minor * (0.035 + 0.15 * lamp + 0.32 * ring));
    col = mix(col, uGold, major * (0.05 + 0.18 * lamp + 0.35 * ring));

    // 비네트
    vec2 vq = (vUv - 0.5) * vec2(aspect * 0.75, 1.0);
    col *= mix(0.5, 1.0, smoothstep(1.1, 0.2, length(vq)));

    // 필름 그레인 (종이 라벨 질감)
    col += (hash(vUv * uRes + fract(uTime * 7.0) * 91.0) - 0.5) * 0.022;

    gl_FragColor = vec4(col, 1.0);
  }
`
