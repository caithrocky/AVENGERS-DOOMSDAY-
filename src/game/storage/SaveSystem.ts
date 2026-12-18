import type { AIDifficulty, AnimeSkinVariant, ArenaId, FighterId, PlayerSaveData } from '../types';

const STORAGE_KEY = 'avengers_doomsday_save_v1';

const VALID_FIGHTERS = new Set<FighterId>([
  'iron_vanguard',
  'thunderclad',
  'vibra_sentinel',
  'scarlet_mystic',
  'hulk',
  'spider_man',
  'black_panther',
  'doctor_strange',
  'captain_marvel',
  'black_widow',
  'vision',
  'wolverine',
  'deadpool',
  'star_lord',
  'doctor_doomsday',
  'thanos',
  'loki',
  'magneto',
  'venom',
  'winter_soldier',
]);

const VALID_ARENAS = new Set<ArenaId>(['citadel', 'helicarrier', 'bifrost', 'neo_sanctum']);
const VALID_SKINS = new Set<AnimeSkinVariant>(['classic', 'awakened', 'shadow_ink']);

const VALID_DIFFICULTIES = new Set<AIDifficulty>([
  'beginner',
  'recruit',
  'heroic',
  'master',
  'legendary',
]);

export const DEFAULT_SAVE_DATA: PlayerSaveData = {
  totalMatches: 0,
  totalWins: 0,
  totalKOs: 0,
  highestCombo: 0,
  arcadeClears: 0,
  totalParries: 0,
  lastPlayedFighter: 'iron_vanguard',
  lastSkin: 'classic',
  lastArena: 'citadel',
  difficulty: 'heroic',
  touchScale: 1.0,
  graphics: {
    preset: 'balanced',
    showFps: false,
    cameraShake: true,
  },
  audio: {
    muted: false,
    masterVolume: 0.75,
  },
  nim: {
    enabled: false,
    endpointUrl: 'https://integrate.api.nvidia.com/v1/chat/completions',
    apiKey: '',
    model: 'meta/llama-3.1-8b-instruct',
  },
};

export function loadSaveData(): PlayerSaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE_DATA);
    const parsed = JSON.parse(raw) as Partial<PlayerSaveData> & { difficulty?: string };
    const lastPlayedFighter =
      parsed.lastPlayedFighter && VALID_FIGHTERS.has(parsed.lastPlayedFighter)
        ? parsed.lastPlayedFighter
        : DEFAULT_SAVE_DATA.lastPlayedFighter;
    const lastArena =
      parsed.lastArena && VALID_ARENAS.has(parsed.lastArena)
        ? parsed.lastArena
        : DEFAULT_SAVE_DATA.lastArena;

    const rawDiff = parsed.difficulty as string | undefined;
    let difficulty: AIDifficulty = DEFAULT_SAVE_DATA.difficulty;
    if (rawDiff === 'doomsday') {
      difficulty = 'legendary';
    } else if (rawDiff && VALID_DIFFICULTIES.has(rawDiff as AIDifficulty)) {
      difficulty = rawDiff as AIDifficulty;
    }

    const lastSkin =
      parsed.lastSkin && VALID_SKINS.has(parsed.lastSkin)
        ? parsed.lastSkin
        : DEFAULT_SAVE_DATA.lastSkin;

    return {
      ...DEFAULT_SAVE_DATA,
      ...parsed,
      difficulty,
      lastPlayedFighter,
      lastSkin,
      lastArena,
      graphics: { ...DEFAULT_SAVE_DATA.graphics, ...(parsed.graphics ?? {}) },
      audio: { ...DEFAULT_SAVE_DATA.audio, ...(parsed.audio ?? {}) },
      nim: { ...DEFAULT_SAVE_DATA.nim, ...(parsed.nim ?? {}) },
    };
  } catch {
    return structuredClone(DEFAULT_SAVE_DATA);
  }
}

export function writeSaveData(data: PlayerSaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors in restricted WebViews
  }
}

export function resetSaveData(): PlayerSaveData {
  const fresh = structuredClone(DEFAULT_SAVE_DATA);
  writeSaveData(fresh);
  return fresh;
}
