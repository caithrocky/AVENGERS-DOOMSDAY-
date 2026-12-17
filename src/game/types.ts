export type GameScreen = 'title' | 'playing' | 'paused' | 'gameover';

export type BattleMode = '1v1' | '3v3';

export type AIDifficulty = 'recruit' | 'heroic' | 'doomsday';

export type GraphicsPreset = 'performance' | 'balanced' | 'ultra';

export type ArenaId = 'citadel' | 'helicarrier' | 'bifrost';

export type FighterId =
  | 'iron_vanguard'
  | 'thunderclad'
  | 'vibra_sentinel'
  | 'scarlet_mystic'
  | 'hulk'
  | 'spider_man'
  | 'black_panther'
  | 'doctor_strange'
  | 'captain_marvel'
  | 'black_widow'
  | 'vision'
  | 'wolverine'
  | 'deadpool'
  | 'star_lord'
  | 'doctor_doomsday'
  | 'thanos'
  | 'loki'
  | 'magneto'
  | 'venom'
  | 'winter_soldier';

export type FighterFaction = 'Avengers' | 'X-Men' | 'Cosmic' | 'Doomsday';

export type EntranceStyle =
  | 'superhero_landing'
  | 'bifrost_drop'
  | 'shield_vault'
  | 'hex_descend'
  | 'portal_step'
  | 'meteor_slam'
  | 'web_swing'
  | 'panther_pounce'
  | 'acrobat_flip'
  | 'claw_unsheathe'
  | 'illusion_reveal'
  | 'photon_dive';

export type CombatState =
  | 'entrance'
  | 'idle'
  | 'move'
  | 'jump'
  | 'block'
  | 'dodge'
  | 'attack_startup'
  | 'attack_active'
  | 'attack_recovery'
  | 'hitstun'
  | 'blockstun'
  | 'guard_break'
  | 'knockdown'
  | 'ko'
  | 'victory'
  | 'tag_out'
  | 'tag_in';

export type AttackId =
  | 'light_1'
  | 'light_2'
  | 'light_3'
  | 'heavy'
  | 'combo_finisher'
  | 'air_kick'
  | 'special'
  | 'ultimate';

export interface MoveFrameData {
  id: AttackId;
  name: string;
  startup: number; // seconds
  active: number; // seconds
  recovery: number; // seconds
  damage: number;
  chipDamage: number;
  guardDamage: number;
  meterGain: number;
  meterCost: number;
  knockbackX: number;
  knockbackY: number;
  hitstun: number;
  blockstun: number;
  hitstop: number; // seconds freeze on impact
  range: number;
  hitboxRadius: number;
  hitboxBone: 'rightHand' | 'leftHand' | 'rightFoot' | 'chest' | 'weapon';
  isProjectile?: boolean;
  projectileSpeed?: number;
  projectileColor?: string;
  launches?: boolean;
  knocksDown?: boolean;
  lungeSpeed?: number;
  canChainTo?: AttackId[];
}

export interface FighterPalette {
  primary: string;
  secondary: string;
  accent: string;
  emissive: string;
  metalness: number;
  roughness: number;
  visorColor: string;
  capeColor?: string;
}

export type WeaponStyle =
  | 'repulsors'
  | 'hammer'
  | 'shield'
  | 'chaos_orbs'
  | 'cosmic_staff'
  | 'claws'
  | 'dual_blades'
  | 'heavy_fist';

export type FlightStyle = 'none' | 'repulsors' | 'lightning' | 'chaos' | 'grav';

export interface FighterSpec {
  id: FighterId;
  name: string;
  title: string;
  faction: FighterFaction;
  maxHp: number;
  maxGuard: number;
  walkSpeed: number;
  jumpForce: number;
  dodgeSpeed: number;
  weight: number;
  scale: number;
  canFly: boolean;
  flightStyle: FlightStyle;
  weapon: WeaponStyle;
  entranceStyle: EntranceStyle;
  entranceLine: string;
  palette: FighterPalette;
  specialName: string;
  ultimateName: string;
  description: string;
  moves: Record<AttackId, MoveFrameData>;
}

export interface ArenaSpec {
  id: ArenaId;
  name: string;
  subtitle: string;
  skyTop: string;
  skyBottom: string;
  fogColor: string;
  fogDensity: number;
  floorPrimary: string;
  floorAccent: string;
  keyLightColor: string;
  keyLightIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  rimLightColor: string;
  accentGlowColor: string;
  boundaryRadius: number;
}

export interface InputSnapshot {
  moveX: number; // -1..1 (horizontal screen/arena movement)
  moveZ: number; // -1..1 (depth/vertical flight movement)
  jumpHeld: boolean;
  flyHeld: boolean;
  flyTogglePressed: boolean;
  blockHeld: boolean;
  lightPressed: boolean;
  heavyPressed: boolean;
  dodgePressed: boolean;
  specialPressed: boolean;
  ultimatePressed: boolean;
  tagPressed: boolean;
}

export interface FighterRuntimeSnapshot {
  id: FighterId;
  name: string;
  title: string;
  hp: number;
  maxHp: number;
  guard: number;
  maxGuard: number;
  meter: number; // 0..100
  comboCount: number;
  state: CombatState;
  isBlocking: boolean;
  isInvulnerable: boolean;
  isFlying: boolean;
  canFly: boolean;
  facing: number; // 1 or -1
  alive: boolean;
}

export interface TeamMemberStatus {
  id: FighterId;
  name: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  active: boolean;
  accent: string;
}

export interface MatchHUDState {
  mode: BattleMode;
  round: number;
  maxRounds: number;
  timer: number;
  p1Wins: number;
  p2Wins: number;
  bannerText: string | null;
  p1: FighterRuntimeSnapshot;
  p2: FighterRuntimeSnapshot;
  p1Team: TeamMemberStatus[];
  p2Team: TeamMemberStatus[];
  tagCooldownP1: number;
  nimActive: boolean;
  nimLastDirective: string | null;
  fps: number;
  winner: 'p1' | 'p2' | 'draw' | null;
}

export interface GraphicsSettings {
  preset: GraphicsPreset;
  showFps: boolean;
  cameraShake: boolean;
}

export interface AudioSettings {
  muted: boolean;
  masterVolume: number; // 0..1
}

export interface NimSettings {
  enabled: boolean;
  endpointUrl: string;
  apiKey: string;
  model: string;
}

export interface PlayerSaveData {
  totalMatches: number;
  totalWins: number;
  totalKOs: number;
  highestCombo: number;
  arcadeClears: number;
  lastPlayedFighter: FighterId;
  lastArena: ArenaId;
  difficulty: AIDifficulty;
  touchScale: number; // 0.8..1.25
  graphics: GraphicsSettings;
  audio: AudioSettings;
  nim: NimSettings;
}

export interface MatchConfig {
  mode: BattleMode;
  difficulty: AIDifficulty;
  arenaId: ArenaId;
  p1Team: FighterId[];
  p2Team: FighterId[];
}

export interface MatchResultSummary {
  winner: 'p1' | 'p2' | 'draw';
  mode: BattleMode;
  maxCombo: number;
  kos: number;
  damageDealt: number;
  timeRemaining: number;
  winnerFighterId: FighterId;
}

export type CombatPopupKind = 'hit' | 'heavy' | 'block' | 'break' | 'ultimate';

export interface CombatPopupEvent {
  id: number;
  text: string;
  subText?: string;
  xPct: number;
  yPct: number;
  kind: CombatPopupKind;
  side: 'p1' | 'p2';
}
