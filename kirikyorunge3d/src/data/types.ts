// Ortak tip tanımları — KIRIK YÖRÜNGE: SON BİRLEŞİM
// Tüm içerik (robotlar, silahlar, düşmanlar, adalar, görevler) veri odaklıdır.

export type Vec3T = [number, number, number];

export type AbilityId =
  | 'dashBurst' | 'energyShield' | 'cloakScan' | 'groundSlam' | 'sonicHover'
  | 'teamBarrier' | 'hack' | 'magnetPull' | 'drill' | 'microdrones'
  | 'repairDrones' | 'markShot' | 'chainLightning' | 'gravityWell' | 'moduleSwap';

export type AirAbilityId = 'evade' | 'flares' | 'cloak' | 'pulse' | 'repair' | 'overdrive' | 'mines' | 'gravity';

export type WeaponKind = 'projectile' | 'hitscan' | 'cone' | 'drill' | 'chain' | 'charge' | 'lob';
export type WeaponEffect = 'none' | 'stun' | 'pull' | 'push' | 'slow' | 'heal' | 'gravity';

export interface WeaponDef {
  name: string;
  desc: string;
  kind: WeaponKind;
  damage: number;
  rate: number;          // atış/sn
  speed: number;         // mermi hızı
  spread: number;        // radyan
  pellets: number;
  splash: number;        // alan hasarı yarıçapı
  range: number;
  heat: number;          // atış başına ısınma (0..1) — mag>0 ise kullanılmaz
  mag: number;           // şarjör (0 = ısı sistemi)
  reload: number;
  effect: WeaponEffect;
  homing: number;
  color: number;
  spinUp: number;
  charge: number;        // şarj süresi (sn)
  barrels: number;
  chain: number;         // zincir hedef sayısı
  sound: 'bolt' | 'heavy' | 'laser' | 'missile' | 'sonic' | 'emp' | 'rail' | 'zap' | 'plasma' | 'grav';
}

export interface AbilityDef {
  id: AbilityId;
  name: string;
  desc: string;
  cooldown: number;
  duration: number;
}

export interface AirAbilityDef {
  id: AirAbilityId;
  name: string;
  desc: string;
  cooldown: number;
}

export interface FlightProfile {
  mass: number;
  maxSpeed: number;
  boostMult: number;
  accel: number;
  brake: number;
  turn: number;         // maksimum açısal hız (rad/sn)
  roll: number;
  grip: number;         // atmosferde burnu takip etme hızı
  spaceGrip: number;    // uzayda stabilizasyon yardımı
  strafe: number;
  hover: number;        // dikey itiş hızı
  stall: number;        // altında yer çekimi hissedilir
  vtol: number;         // 0..1 havada asılı kalma
  armor: number;
  boostDrain: number;   // %/sn
  boostRegen: number;   // %/sn
  missiles: number;
}

export interface GroundProfile {
  speed: number;
  jump: number;
  jet: number;          // jet yakıt kapasitesi
  dashSpeed: number;
  dashCd: number;
  hp: number;
  height: number;       // model ölçeği
}

export interface ModelSpec {
  len: number; wid: number; hei: number;
  wing: { span: number; chord: number; sweep: number; y: number; z: number; thick: number };
  tail: 'twin' | 'single' | 'v' | 'none' | 'boom';
  engines: 1 | 2 | 4;
  nose: 'cone' | 'blunt' | 'long';
  bulk: number;
  h: number;
  shoulders: number;
  fist: number;
  head: 'visor' | 'crest' | 'dome' | 'horn' | 'antenna' | 'helm';
  extras: string[];
}

export interface RobotDef {
  id: string;
  name: string;
  role: string;
  vehicle: string;
  desc: string;
  color: number;
  accent: number;
  glow: number;
  model: ModelSpec;
  flight: FlightProfile;
  ground: GroundProfile;
  weapon: WeaponDef;
  modules?: WeaponDef[];
  ability: AbilityDef;
  air: AirAbilityDef;
  unlockText: string;
  unlockIsland: number;
  traversal: string;
}

export type EnemyArchetype =
  | 'rusher' | 'trooper' | 'suppressor' | 'shield' | 'kamikaze' | 'repair' | 'elite'
  | 'drone' | 'turret' | 'fighter' | 'bomber' | 'boss' | 'generator' | 'dummy';

export interface EnemyDef {
  id: EnemyArchetype;
  name: string;
  hp: number;
  speed: number;
  radius: number;
  height: number;
  damage: number;
  rate: number;
  range: number;
  telegraph: number;
  flying: boolean;
  scrap: number;
  color: number;
  desc: string;
}

export interface IslandDef {
  id: string;
  index: number;
  name: string;
  kind: 'island' | 'planet';
  title: string;
  desc: string;
  radius: number;
  mapPos: Vec3T;               // arşipel koordinatı (harita)
  ground: [number, number, number];
  rock: number;
  skyTop: number;
  skyHorizon: number;
  fog: number;
  fogDensity: number;
  sun: number;
  amp: number;                 // arazi genliği
  freq: number;
  water: number | null;        // su yüksekliği (null = yok)
  waterColor: number;
  component: string;           // Birleşim bileşeni
  recruits: string[];
  missions: string[];
  boss: string;
  playable: boolean;           // bu sürümde keşfe açık mı
}

export type UpgradeCat = 'weapon' | 'mobility' | 'defense' | 'ability' | 'flight';

export interface UpgradeDef {
  cat: UpgradeCat;
  name: string;
  desc: string;
  perLevel: string;
}

export interface DialogueLine {
  who: string;
  text: string;
  dur?: number;
}

export type StepKind =
  | 'takeoff' | 'boost' | 'camera' | 'fly' | 'land' | 'transform' | 'clear'
  | 'interact' | 'choice' | 'recruit' | 'slipstream' | 'end' | 'wait';

export interface SpawnGroup {
  type: EnemyArchetype;
  count: number;
  at?: Vec3T;          // merkez (yoksa görev merkezi)
  spread?: number;
  delay?: number;
}

export interface MissionStep {
  kind: StepKind;
  text: string;
  hint?: string;
  points?: Vec3T[];
  radius?: number;
  alt?: number;
  seconds?: number;
  to?: 'robot' | 'vehicle';
  island?: string;
  spawn?: SpawnGroup[];
  center?: Vec3T;
  robot?: string;
  intro?: DialogueLine[];
  outro?: DialogueLine[];
  checkpoint?: { pos: Vec3T; form: 'robot' | 'vehicle'; yaw?: number };
  choice?: { id: string; title: string; a: { label: string; line: string }; b: { label: string; line: string } };
  waves?: number;
}

export interface MissionDef {
  id: string;
  name: string;
  island: string;
  desc: string;
  steps: MissionStep[];
}
