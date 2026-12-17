// ─────────────────────────────────────────────────────────────
//  Sunlit Sea — 햇빛 받아 일렁이는 맑은 바다 셰이더
//  · 바탕: 코발트(#0B253A) → 청록(#1A5E7A) 그라디언트, 스크롤(챕터)이 깊어질수록 조금씩 어두워짐
//  · 커스틱: 보로노이 경계로 만든 물밑 빛 그물 (수면에서 굴절된 햇빛)
//  · 윤슬: 수면 위에서 반짝였다 사라지는 별 모양 하이라이트 (위쪽·커서 주변에 많음)
//  · 빛줄기: 위에서 비스듬히 내려오는 부드러운 광선
//  · 커서: 물을 헤치는 잔물결 / 길게 누르면 소용돌이 + 햇살빛 / 찌 착수: 거품 링 + 굴절 파동
// ─────────────────────────────────────────────────────────────

export const oceanVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    // 카메라와 무관하게 화면 전체를 덮는 풀스크린 쿼드
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

export const oceanFragment = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform float uTime;
  uniform vec2  uRes;
  uniform vec2  uMouse;
  uniform float uEnergy;   // 커서 속도 (0..1)
  uniform float uDepth;    // 스크롤 진행도 (0..3)
  uniform float uCharge;   // 힘 모으기 (0..1)
  uniform vec4  uRipples[MAX_RIPPLES]; // xy = uv, z = 시작 시각, w = 세기
  uniform vec3  uDeep;
  uniform vec3  uSea;
  uniform vec3  uAqua;
  uniform vec3  uCream;
  uniform vec3  uSun;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  vec2 hash2(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return fract(sin(p) * 43758.5453);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }

  // 보로노이 경계(F2 - F1)가 가까울수록 밝은 커스틱 그물
  float caustic(vec2 p, float t) {
    vec2 i = floor(p), f = fract(p);
    float f1 = 8.0, f2 = 8.0;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 g = vec2(float(x), float(y));
        vec2 o = hash2(i + g);
        o = 0.5 + 0.42 * sin(t + 6.2831 * o);
        float d = length(g + o - f);
        if (d < f1) { f2 = f1; f1 = d; }
        else if (d < f2) { f2 = d; }
      }
    }
    float e = f2 - f1;
    return exp(-e * 9.0) * 0.6 + (1.0 - smoothstep(0.0, fwidth(e) * 1.5 + 0.03, e)) * 0.5;
  }

  // 윤슬: 셀마다 확률적으로 반짝 — 점 + 십자 광채
  float glints(vec2 p, float t) {
    vec2 i = floor(p);
    vec2 f = fract(p) - 0.5;
    float h = hash(i);
    f -= (hash2(i) - 0.5) * 0.5;
    float tw = pow(max(0.0, sin(t * (1.4 + h * 3.5) + h * 60.0)), 10.0);
    float core = smoothstep(0.13, 0.0, length(f));
    float star = smoothstep(0.45, 0.0, abs(f.x)) * smoothstep(0.03, 0.0, abs(f.y))
               + smoothstep(0.45, 0.0, abs(f.y)) * smoothstep(0.03, 0.0, abs(f.x));
    return step(0.85, h) * tw * (core + star * 0.55);
  }

  void main() {
    float aspect = uRes.x / uRes.y;
    float t = uTime;
    vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
    vec2 m = (uMouse - 0.5) * vec2(aspect, 1.0);
    vec2 dm = p - m;
    float md = length(dm);
    float mouseField = exp(-md * md * 9.0);

    // 힘 모으기: 커서 아래 소용돌이
    float swirl = uCharge * exp(-md * md * 10.0) * 2.4;
    float cs = cos(swirl), sn = sin(swirl);
    vec2 q = m + mat2(cs, -sn, sn, cs) * dm;

    // 큰 너울 + 커서가 물을 헤치는 잔물결
    vec2 swell = vec2(vnoise(p * 2.2 + vec2(t * 0.09, 0.0)),
                      vnoise(p * 2.2 + vec2(5.2, t * 0.08))) - 0.5;
    q += swell * 0.07;
    q += normalize(dm + 1e-5) * mouseField * sin(md * 38.0 - t * 5.0) * 0.012 * (0.3 + uEnergy * 1.7);

    // 찌 착수 리플: 거품 링 + 굴절 파동
    float foam = 0.0;
    float ringLight = 0.0;
    for (int i = 0; i < MAX_RIPPLES; i++) {
      vec4 r = uRipples[i];
      float age = t - r.z;
      if (age < 0.0 || age > 5.0) continue;
      vec2 rp = (r.xy - 0.5) * vec2(aspect, 1.0);
      vec2 dv = p - rp;
      float d = length(dv);
      float x = d - age * 0.26;
      float env = exp(-age * 0.95) * r.w;
      q += normalize(dv + 1e-5) * sin(x * 85.0) * exp(-x * x * 60.0) * env * 0.008;
      // 방향성 없는 노이즈로 끊어진 거품 (방사형 줄무늬 방지)
      float ang = atan(dv.y, dv.x);
      float broken = 0.55 + 0.45 * sin(ang * 13.0 + sin(ang * 5.0 + age * 3.0) * 2.0 + age * 2.0);
      foam += exp(-x * x * 1100.0) * env * (0.15 + 0.85 * broken) * 0.6;
      foam += exp(-d * d * 1400.0) * exp(-age * 5.0) * r.w * 0.6; // 중심 물보라
      ringLight += exp(-x * x * 40.0) * env;
    }

    // 바탕: 아래 코발트 → 위 청록
    float g = clamp(vUv.y * 0.85 + vUv.x * 0.2, 0.0, 1.0);
    vec3 col = mix(uDeep, uSea, smoothstep(0.0, 1.05, g));
    float depth = clamp(uDepth * 0.15, 0.0, 0.45);
    col = mix(col, uDeep * 0.8, depth);
    float bright = 1.0 - depth * 1.3;

    // 위에서 내려오는 빛줄기
    vec2 sp = p - vec2(0.3 * aspect, 0.95);
    float ang = atan(sp.x, -sp.y);
    float rays = vnoise(vec2(ang * 9.0, t * 0.12)) * vnoise(vec2(ang * 23.0 + 3.0, -t * 0.09));
    rays *= smoothstep(1.7, 0.0, length(sp));
    col += uAqua * rays * 0.17 * bright;

    // 커스틱 (물밑 빛 그물)
    float c = caustic(q * 3.0, t * 0.55);
    #if LAYERS > 1
      c = c * 0.65 + caustic(q * 5.2 + vec2(4.1, 1.7), t * 0.7 + 1.3) * 0.45;
    #endif
    col += mix(uAqua, uCream, 0.35) * c * 0.12 * bright;

    // 윤슬: 화면 위쪽(수면 가까이)과 커서 주변에 많이
    float band = smoothstep(-0.6, 0.5, p.y) * bright + mouseField * 0.9 + uCharge * mouseField;
    vec2 gp = q * vec2(1.0, 1.7) * 44.0 + vec2(t * 0.5, sin(q.x * 3.0 + t * 0.5) * 2.0);
    float gl = glints(gp, t);
    #if LAYERS > 1
      gl += glints(gp * 0.55 + 17.0, t * 0.8) * 0.75;
    #endif
    col += mix(uCream, uSun, 0.3) * gl * band;

    // 커서 주변 햇살, 힘 모을 때 금빛
    col += uAqua * mouseField * 0.05;
    col += uSun * uCharge * exp(-md * md * 12.0) * 0.12;

    // 거품
    col = mix(col, uCream, clamp(foam, 0.0, 0.85) * 0.75);
    col += uAqua * ringLight * 0.05;

    // 부드러운 비네트 + 미세 그레인
    vec2 vq = (vUv - 0.5) * vec2(aspect * 0.7, 1.0);
    col *= mix(0.8, 1.0, smoothstep(1.0, 0.25, length(vq)));
    col += (hash(vUv * uRes + fract(t * 7.0) * 91.0) - 0.5) * 0.012;

    gl_FragColor = vec4(col, 1.0);
  }
`
