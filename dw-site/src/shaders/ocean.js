// ─────────────────────────────────────────────────────────────
//  Sunlit Sea — 실사풍 바다 셰이더 (레이 vs 수면 평면, 레이마칭 없음)
//  · 카메라: 수면 위 2.4m 에서 수평선을 바라봄. 챕터가 넘어가면 시선을 아래로 내려 물을 들여다봄
//  · 수면: 지수-사인 파동 합(심해 분산 관계 ω = √(gk)), 픽셀보다 작은 파장은 꺼서 지글거림 방지
//  · 셰이딩: 프레넬 반사(하늘·구름) + 물속 산란색 + 파도 마루 서브서피스 + 태양 정반사(윤슬 길)
//  · 상호작용: 커서 = 여러 파장이 섞여 사그라드는 잔물결, 길게 누르기 = 소용돌이,
//    찌 착수 = 분산 파문(긴 파장이 앞서고 짧은 파장이 뒤따름, 법선만 흔들어 반사가 일그러짐) + 짧은 물보라
//    (리플 좌표는 화면 uv 로 들어오고 같은 카메라로 수면에 투영하므로 찌 위치와 정확히 맞물림)
// ─────────────────────────────────────────────────────────────

export const oceanVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

export const oceanFragment = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform float uTime;
  uniform vec2  uRes;
  uniform vec2  uMouse;
  uniform float uEnergy;
  uniform float uDepth;
  uniform float uCharge;
  uniform vec4  uRipples[MAX_RIPPLES];
  uniform vec3  uDeep;
  uniform vec3  uSea;
  uniform vec3  uAqua;
  uniform vec3  uCream;
  uniform vec3  uSun;

  const float FL = 1.6;      // 초점 거리 (화면 높이 1 기준)
  const float CAM_H = 2.4;   // 수면 위 카메라 높이 (m)

  vec3 sunDir;

  vec3 toLin(vec3 c) { return pow(c, vec3(2.2)); }

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 7.1; a *= 0.5; }
    return s;
  }

  // ── 카메라 ───────────────────────────────────────────────
  float camPitch() {
    // 01 수평선 / 02 살짝 아래 / 03 물을 내려다봄 / 04 다시 수평선
    float d = clamp(uDepth, 0.0, 3.0);
    float e = d < 1.0 ? mix(0.0, 0.05, d)
            : d < 2.0 ? mix(0.05, 0.22, d - 1.0)
            :           mix(0.22, 0.02, d - 2.0);
    return 0.15 + e;
  }
  vec3 camRay(vec2 uv, float aspect, float pitch, float yaw) {
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
    float cp = cos(pitch), sp = sin(pitch);
    vec3 f = vec3(0.0, -sp, -cp);
    vec3 u = vec3(0.0, cp, -sp);
    vec3 rd = normalize(vec3(p.x, 0.0, 0.0) + p.y * u + FL * f);
    float cy = cos(yaw), sy = sin(yaw);
    return vec3(cy * rd.x - sy * rd.z, rd.y, sy * rd.x + cy * rd.z);
  }
  vec2 planeHit(vec3 ro, vec3 rd) {
    float t = ro.y / max(-rd.y, 0.004);
    return ro.xz + rd.xz * t;
  }

  // ── 하늘 ─────────────────────────────────────────────────
  vec3 skyColor(vec3 rd, bool withSun) {
    float y = max(rd.y, 0.0);
    vec3 zenith  = toLin(vec3(0.07, 0.29, 0.56));
    vec3 horizon = toLin(mix(vec3(0.52, 0.74, 0.86), uCream, 0.12));
    vec3 col = mix(horizon, zenith, pow(y, 0.4));
    float sd = max(dot(rd, sunDir), 0.0);
    vec3 sunC = toLin(mix(uCream, uSun, 0.35));
    col += sunC * (pow(sd, 8.0) * 0.12 + pow(sd, 90.0) * 0.5);   // 햇무리
    #if LAYERS > 1
      // 수평선 근처의 낮은 뭉게구름
      vec2 cp = rd.xz / (y + 0.06) * 0.9 + vec2(uTime * 0.012, 0.0);
      float c = smoothstep(0.5, 0.78, fbm(cp * 0.6));
      c *= smoothstep(0.0, 0.04, y) * smoothstep(0.5, 0.1, y);
      vec3 cloudC = mix(toLin(vec3(0.8, 0.86, 0.92)), toLin(uCream) * 1.2, pow(sd, 3.0));
      col = mix(col, cloudC, c * 0.7);
    #endif
    if (withSun) col += sunC * smoothstep(0.99985, 0.99992, sd) * 30.0; // 태양 원반
    return col;
  }

  // ── 파도 ─────────────────────────────────────────────────
  // 지수-사인 파동: 마루는 뾰족, 골은 완만. 반환 x = 높이, yz = 기울기
  vec3 waves(vec2 pos, float t, float fp) {
    float h = 0.0;
    vec2 g = vec2(0.0);
    float k = 0.28, a = 0.3, asum = 0.0;
    float ang = 0.35;
    for (int i = 0; i < WAVES; i++) {
      float fi = float(i);
      ang += 2.399963 * (0.35 + 0.15 * fract(fi * 0.618)); // 바람 방향 근처로 모인 방향들
      vec2 d = vec2(cos(ang), sin(ang));
      float w = sqrt(9.81 * k);
      float x = dot(d, pos) * k + t * w + fi * 1.7;
      float vis = 1.0 - smoothstep(0.12, 0.45, fp * k * 0.159);
      float e = exp(sin(x) - 1.0);
      float amp = a * vis;
      h += amp * e;
      asum += amp;
      vec2 gi = amp * e * cos(x) * k * d;
      g += gi;
      pos -= gi * 0.9;                       // 큰 파도가 작은 파도를 끌고 감
      k *= 1.24;
      a *= 0.79;
    }
    return vec3(h / max(asum, 1e-3), g); // 높이는 0..1 로 정규화
  }

  void main() {
    float aspect = uRes.x / uRes.y;
    float t = uTime;

    // 태양: 화면 오른쪽 위에 낮게 떠서 수면에 윤슬 길을 깖
    float az = atan(clamp(0.3 * aspect, 0.32, 0.42) / FL); // 제목을 피해 오른쪽
    float el = 0.05;
    sunDir = normalize(vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el)));

    float pitch = camPitch();
    float yaw = (uMouse.x - 0.5) * 0.035;                 // 커서 패럴랙스
    vec3 ro = vec3(0.0, CAM_H + sin(t * 0.55) * 0.05, t * -0.35);
    vec3 rd = camRay(vUv, aspect, pitch, yaw);

    vec3 col;
    if (rd.y >= 0.0) {
      col = skyColor(rd, true);
    } else {
      float dist = ro.y / -rd.y;
      vec2 pos = ro.xz + rd.xz * dist;
      // 픽셀 하나가 수면에서 덮는 크기 (스침각일수록 길게 늘어남)
      float fp = dist / (uRes.y * FL) / sqrt(max(-rd.y, 0.015));

      // 커서 · 소용돌이
      vec2 mp = planeHit(ro, camRay(uMouse, aspect, pitch, yaw));
      vec2 dm = pos - mp;
      float md = length(dm);
      float swirl = uCharge * exp(-md * md * 0.35) * 2.2;
      float cs = cos(swirl), sn = sin(swirl);
      vec2 wpos = mp + mat2(cs, -sn, sn, cs) * dm;

      vec3 w = waves(wpos, t, fp);
      vec2 grad = w.yz;

      // 커서: 손끝으로 수면을 스치듯 — 여러 파장이 섞인 잔물결이 퍼지고 거리·시간에 따라 사그라듦
      float mfade = exp(-md * 0.9) / sqrt(md + 0.35);
      float mvis = 1.0 - smoothstep(0.12, 0.45, fp * 14.0 * 0.159);
      float mdh = (-9.0 * sin(md * 9.0 - t * 5.2) - 0.6 * 14.0 * sin(md * 14.0 - t * 7.4 + 1.3)) * mfade * mvis;
      grad += normalize(dm + 1e-4) * mdh * (0.0015 + uEnergy * 0.009);

      // 찌 착수: 분산 파문 — 긴 파장일수록 빨리 퍼지고(앞장섬), 짧은 파장이 뒤따름.
      //  높이 h(r) 의 r 미분만 수면 법선에 넣으므로, 흰 테두리 대신 하늘·햇빛 반사가 동심원으로 일그러져 보임.
      //  거품은 착수 순간 중심의 작은 물보라와 첫 마루의 옅은 거품만.
      float foam = 0.0;
      for (int i = 0; i < MAX_RIPPLES; i++) {
        vec4 r = uRipples[i];
        float age = t - r.z;
        if (age < 0.0 || age > 7.0) continue;
        vec2 rp = planeHit(ro, camRay(r.xy, aspect, pitch, yaw));
        vec2 dv = pos - rp;
        float d = length(dv);
        if (d > age * 1.5 + 1.2) continue;               // 아직 파문이 닿지 않은 곳
        float env = r.w * exp(-age * 0.5) / sqrt(1.0 + d * 1.6);
        float dh = 0.0;
        // 세 개의 파열 (속도, 파수, 폭, 세기)
        vec4 tr[3];
        tr[0] = vec4(1.30, 6.0, 0.60, 1.00);
        tr[1] = vec4(0.95, 10.0, 0.45, 0.65);
        tr[2] = vec4(0.65, 16.0, 0.32, 0.40);
        for (int j = 0; j < 3; j++) {
          vec4 q = tr[j];
          float x = d - age * q.x;
          float g = exp(-x * x / (q.z * q.z));
          float vis = 1.0 - smoothstep(0.12, 0.45, fp * q.y * 0.159);
          // d/dr [ g(x)·cos(kx) ]
          dh += q.w * vis * g * (-q.y * sin(q.y * x) - 2.0 * x / (q.z * q.z) * cos(q.y * x));
        }
        grad += normalize(dv + 1e-4) * dh * env * 0.028;

        // 물보라: 착수 직후 중심에서 잠깐, 가장자리가 들쭉날쭉한 흰 거품
        float a2 = atan(dv.y, dv.x);
        float broken = 0.5 + 0.5 * sin(a2 * 9.0 + sin(a2 * 3.0 + r.z * 7.0) * 3.0);
        float splashR = 0.18 + age * 0.5;
        foam += smoothstep(splashR, splashR * 0.35, d) * exp(-age * 3.2) * r.w * (0.45 + 0.55 * broken) * 0.8;
        // 첫 마루를 따라가다 금방 사라지는 옅은 거품
        float lead = d - age * 1.30;
        float fw = max(0.08, fp * 1.5);
        foam += exp(-lead * lead / (fw * fw)) * exp(-age * 2.2) * r.w * broken * 0.25;
      }

      vec3 n = normalize(vec3(-grad.x, 1.0, -grad.y));

      // 프레넬 반사
      float ndv = clamp(dot(n, -rd), 0.0, 1.0);
      float F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
      vec3 refl = reflect(rd, n);
      refl.y = abs(refl.y);
      vec3 skyR = skyColor(refl, false) * 0.85;

      // 물속 산란색: 깊은 코발트 → 햇빛 닿는 청록
      vec3 deep = toLin(uDeep) * 0.55;
      vec3 body = toLin(uSea);
      float lit = clamp(dot(n, sunDir) * 0.5 + 0.5, 0.0, 1.0);
      vec3 water = mix(deep, body, lit * 0.55);
      // 파도 마루로 비쳐 보이는 햇빛 (서브서피스)
      float crest = smoothstep(0.5, 0.85, w.x);
      vec2 rdh = normalize(rd.xz), sdh = normalize(sunDir.xz);
      float toward = pow(clamp(dot(rdh, sdh) * 0.5 + 0.5, 0.0, 1.0), 2.0);
      water += toLin(uAqua) * crest * crest * (0.05 + 0.2 * toward);

      col = mix(water, skyR, F);

      // 태양 정반사 = 윤슬: 날카로운 반짝임 + 넓은 광택
      float sd = max(dot(refl, sunDir), 0.0);
      vec3 sunC = toLin(mix(uCream, uSun, 0.3));
      float glit = pow(sd, 1400.0) * 90.0 + pow(sd, 120.0) * 1.4 + pow(sd, 12.0) * 0.08;
      col += sunC * glit * (0.4 + 0.6 * F);

      col += toLin(uSun) * uCharge * exp(-md * md * 0.5) * 0.08;   // 힘 모을 때 금빛
      col = mix(col, toLin(uCream) * 1.05, clamp(foam, 0.0, 0.9)); // 거품

      // 수평선 쪽 대기 안개
      vec3 haze = skyColor(normalize(vec3(rd.x, 0.002, rd.z)), false) * 0.9;
      col = mix(col, haze, 1.0 - exp(-dist * 0.0035));
    }

    // 톤 매핑 (ACES 근사) → sRGB
    col *= 0.85;
    col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
    col = pow(col, vec3(1.0 / 2.2));

    // 글자 가독성용 은은한 비네트 + 그레인
    vec2 vq = (vUv - 0.5) * vec2(aspect * 0.7, 1.0);
    col *= mix(0.72, 1.0, smoothstep(1.0, 0.25, length(vq)));
    col += (hash(vUv * uRes + fract(t * 7.0) * 91.0) - 0.5) * 0.01;

    gl_FragColor = vec4(col, 1.0);
  }
`
