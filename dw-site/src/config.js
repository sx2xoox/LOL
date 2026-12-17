// ─────────────────────────────────────────────────────────────
//  [DW] 사이트 설정 — 서버 정보·문구·어종 도감은 전부 여기서 바꿉니다.
// ─────────────────────────────────────────────────────────────

export const SERVER = {
  tag: '[DW]',
  tagline: 'Fishing Club',
  headline: ['Cast into', 'the Blue.'], // 히어로 대형 타이틀 (두 줄)
  handnote: 'summer never ends ~', // 손글씨 포인트 문구
  address: 'play.dw-fishing.kr', // ← 실제 서버 주소로 교체하세요
  version: 'Java 1.21.x',
  uptime: '24 / 7',
  discord: '#', // ← 디스코드 초대 링크
}

// 3D 에셋 경로 (public/ 폴더 기준). 파일이 없으면 자동으로 임시 도형이 뜹니다.
const BASE = import.meta.env.BASE_URL
export const ASSETS = {
  // 다른 곳(CDN 등)에 올린 모델을 쓰려면 빌드할 때 VITE_FISHERMAN_URL / VITE_RARE_FISH_URL 로 덮어쓴다
  fisherman: import.meta.env.VITE_FISHERMAN_URL || `${BASE}fisherman.glb`,
  rareFish: import.meta.env.VITE_RARE_FISH_URL || `${BASE}rare_fish.glb`,
  // Tripo 로 생성한 모델 (text_to_model HD v3.1 → 어부는 rig_model 로 mixamo 뼈대 리깅). 사이트 기준: 어부는 정면 +z, 물고기는 머리 +x
  fishermanYaw: -Math.PI / 2, // 원본은 +x 를 바라봄
  rareFishYaw: Math.PI / 2, // 원본은 머리가 +z
  // 리깅 없는 모델일 때만 쓰는 낚싯대 끝 위치 (리깅된 모델은 손뼈에 붙인 새 낚싯대 끝을 자동으로 씀)
  fishermanRodTip: [-0.74, 0.75, 0.33],
}

export const CHAPTERS = [
  { id: 'intro', no: '01', label: 'Intro' },
  { id: 'cast', no: '02', label: 'Cast & Catch' },
  { id: 'species', no: '03', label: 'Rare Species' },
  { id: 'join', no: '04', label: 'Join Server' },
]

// 도감. weightChance 가 클수록 자주 잡힘. minPower: 이 이상 힘을 모아 던져야 등장.
// tint 는 임시 3D 물고기 색입니다 (GLB 에는 적용되지 않음).
export const SPECIES = [
  {
    no: 'No. 03',
    name: 'Sunlit Mackerel',
    ko: '윤슬 고등어',
    latin: 'Scomber solaris',
    rarity: 'Rare',
    depth: '2 – 10 m',
    length: '42 cm',
    weight: '1.1 kg',
    hour: '10:00 – 15:00',
    biome: 'Warm Ocean',
    note: '햇빛이 가장 센 한낮, 수면 바로 아래에서 윤슬처럼 반짝이며 떼로 다닌다.',
    tint: '#8FD3EA',
    weightChance: 50,
    minPower: 0,
  },
  {
    no: 'No. 07',
    name: 'Coral Bream',
    ko: '산호 참돔',
    latin: 'Pagrus corallinus',
    rarity: 'Epic',
    depth: '15 – 40 m',
    length: '68 cm',
    weight: '4.6 kg',
    hour: 'Sunset',
    biome: 'Lukewarm Ocean',
    note: '노을 질 무렵 산호초 근처에서만 입질한다. 비늘이 노을빛으로 물든다.',
    tint: '#FF8A6B',
    weightChance: 30,
    minPower: 0.35,
  },
  {
    no: 'No. 11',
    name: 'Glass Marlin',
    ko: '유리 청새치',
    latin: 'Makaira vitrea',
    rarity: 'Mythic',
    depth: '60 m +',
    length: '2.1 m',
    weight: '38 kg',
    hour: '05:00 – 06:00',
    biome: 'Deep Ocean',
    note: '몸이 바닷물처럼 투명해 눈으로는 거의 안 보인다. 해 뜨기 직전 한 시간뿐.',
    tint: '#7FEBDD',
    weightChance: 14,
    minPower: 0.6,
  },
  {
    no: 'No. 00',
    name: 'The Nameless',
    ko: '이름 없는 것',
    latin: '— — —',
    rarity: 'Unknown',
    depth: '???',
    length: '???',
    weight: '???',
    hour: '???',
    biome: '???',
    note: '서버에서 단 세 번 기록되었다. 낚은 사람이 이름을 붙인다.',
    tint: '#4B4FA8',
    weightChance: 6,
    minPower: 0.85,
  },
]

// 낚시 미니게임 타이밍 (ms)
export const FISHING = {
  maxCharge: 1400, // 이 시간 이상 누르면 힘 100%
  flight: 900, // 찌 비행 시간
  waitMin: 2200,
  waitMax: 4800,
  biteWindow: 1300, // 입질 후 클릭 허용 시간
}
