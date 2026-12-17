// ─────────────────────────────────────────────────────────────
//  [DW] 사이트 설정 — 서버 정보·문구·어종 도감은 전부 여기서 바꿉니다.
// ─────────────────────────────────────────────────────────────

export const SERVER = {
  tag: '[DW]',
  title: "L'Abysse", // 메인 이탤릭 타이틀 (서버 영문명으로 바꿔도 됩니다)
  maison: 'Maison de Pêche',
  address: 'play.dw-fishing.kr', // ← 실제 서버 주소로 교체하세요
  version: 'Java 1.21.x',
  uptime: '24 / 7',
  discord: '#', // ← 디스코드 초대 링크
}

// 3D 에셋 경로 (public/ 폴더 기준). 파일이 없으면 자동으로 임시 도형이 뜹니다.
const BASE = import.meta.env.BASE_URL
export const ASSETS = {
  fisherman: `${BASE}fisherman.glb`,
  rareFish: `${BASE}rare_fish.glb`,
  // fisherman.glb 를 키 1.9 로 맞춘 뒤, 낚싯줄이 시작될 낚싯대 끝 위치 (모델 로컬 좌표).
  // 내 모델의 낚싯대 끝에 맞게 조정하세요. (x: 캐릭터 오른손 방향이 -x)
  fishermanRodTip: [-0.75, 1.05, 0.55],
}

export const CHAPTERS = [
  { id: 'intro', no: '01', label: 'Intro' },
  { id: 'cast', no: '02', label: 'Cast & Catch' },
  { id: 'species', no: '03', label: 'Rare Species' },
  { id: 'join', no: '04', label: 'Join Server' },
]

// 도감. weight 가 클수록 자주 잡힘. minPower: 이 이상 힘을 모아 던져야 등장.
// tint 는 임시 3D 물고기 색 / GLB 에는 은은한 색조로만 섞입니다.
export const SPECIES = [
  {
    no: 'N° 03',
    name: 'Carpe Lunaire',
    ko: '달빛 잉어',
    latin: 'Cyprinus lunaris',
    rarity: 'Rare',
    depth: '12 – 30 m',
    length: '64 cm',
    weight: '4.2 kg',
    hour: '20:00 – 02:00',
    biome: 'Lush Lake',
    note: '보름달이 뜬 밤, 수면 가까이에서 은빛 비늘을 드러낸다.',
    tint: '#d9d2c3',
    weightChance: 50,
    minPower: 0,
  },
  {
    no: 'N° 07',
    name: 'Koï Abyssal',
    ko: '심연 비단잉어',
    latin: 'Koi profundus',
    rarity: 'Epic',
    depth: '40 – 90 m',
    length: '88 cm',
    weight: '7.9 kg',
    hour: 'Storm only',
    biome: 'Deep Ocean',
    note: '폭풍우 속에서만 입질한다. 지느러미 끝이 샴페인 빛으로 탄다.',
    tint: '#c8b288',
    weightChance: 30,
    minPower: 0.35,
  },
  {
    no: 'N° 11',
    name: 'Brochet de Verre',
    ko: '유리 강꼬치',
    latin: 'Esox vitreus',
    rarity: 'Mythic',
    depth: '120 m +',
    length: '1.4 m',
    weight: '12.6 kg',
    hour: '04:00 – 05:00',
    biome: 'Frozen Abyss',
    note: '몸이 반쯤 투명해 뼈의 선이 등고선처럼 비친다. 새벽 한 시간뿐.',
    tint: '#8fb3c4',
    weightChance: 14,
    minPower: 0.6,
  },
  {
    no: 'N° 00',
    name: "L'Innommé",
    ko: '이름 없는 것',
    latin: '— — —',
    rarity: 'Unknown',
    depth: '???',
    length: '???',
    weight: '???',
    hour: '???',
    biome: '???',
    note: '서버에서 단 세 번 기록되었다. 낚은 자가 이름을 붙인다.',
    tint: '#2b2f36',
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
