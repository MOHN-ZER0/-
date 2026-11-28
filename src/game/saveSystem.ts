import type { AllSettings, SaveData } from './types';
import { DEFAULT_SEED, INITIAL_CABIN_POS, SPAWN_POS } from './worldGen';
import { createInitialFridgeState, createInitialQuestProgress } from './worlds';

const SAVE_KEY = 'shifting_cabin_save_v1';
const SETTINGS_KEY = 'shifting_cabin_settings_v1';

export const DEFAULT_SETTINGS: AllSettings = {
  graphics: {
    preset: 'high',
    resolutionScale: 1.0,
    fpsLimit: 60,
    shadowQuality: 'medium',
    textureQuality: 'high',
    viewDistance: 3,
    grassDensity: 0.75,
    antiAliasing: true,
    vsync: true,
    motionBlur: false,
    ambientOcclusion: true,
    autoOptimize: true,
  },
  gameplay: {
    headBobbing: true,
    mouseSensitivity: 1.0,
    fov: 72,
    language: 'ar',
    controlMode: 'auto',
    mobileControlsOpacity: 0.78,
    mobileControlsScale: 1.0,
  },
  audio: {
    masterVolume: 0.8,
    ambientVolume: 0.75,
    sfxVolume: 0.85,
    muted: false,
    notebookVoiceEnabled: true,
    notebookVoiceVolume: 0.85,
    notebookVoiceSpeed: 0.95,
  },
};

export function createNewSaveData(): SaveData {
  return {
    version: 1,
    savedAt: Date.now(),
    seed: DEFAULT_SEED,
    currentWorldId: 'plains_origin',
    completedWorlds: [],
    unlockedWorlds: ['plains_origin'],
    fridge: createInitialFridgeState(),
    questProgress: createInitialQuestProgress(),
    readNotebookPages: [],
    player: {
      x: SPAWN_POS.x,
      y: 1.6,
      z: SPAWN_POS.z,
      yaw: -0.62, // Facing toward the First Journey clearing & folded map
      pitch: 0,
      stamina: 100,
      crouching: false,
    },
    cabin: {
      x: INITIAL_CABIN_POS.x,
      y: 3.2,
      z: INITIAL_CABIN_POS.z,
      yaw: Math.PI * 0.75,
      doorOpen: false,
      drawerOpen: false,
      lanternOn: true,
      shiftCount: 0,
      biomeAtLocation: 'open_grasslands',
      history: [
        {
          shiftIndex: 0,
          worldId: 'plains_origin',
          x: INITIAL_CABIN_POS.x,
          z: INITIAL_CABIN_POS.z,
          biome: 'open_grasslands',
          day: 1,
        },
      ],
    },
    timeOfDay: 8.2, // Crisp morning light after waking
    dayCount: 1,
    weather: 'sunny',
    season: 'spring',
    hasMap: false,
    hasFishingRod: false,
    discoveredClues: [],
    discoveredLocations: ['spawn_clearing'],
    storyStage: 0,
    inventory: [],
    chunkStates: {},
    trail: [{ x: SPAWN_POS.x, z: SPAWN_POS.z }],
  };
}

export function serializeSaveData(data: SaveData): string {
  return JSON.stringify({ ...data, savedAt: Date.now() });
}

export function parseSaveData(raw: string | null): SaveData | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    if (
      !parsed ||
      parsed.version !== 1 ||
      typeof parsed.seed !== 'number' ||
      !parsed.player ||
      !parsed.cabin
    ) {
      return null;
    }
    const base = createNewSaveData();
    return {
      ...base,
      ...parsed,
      currentWorldId: parsed.currentWorldId ?? 'plains_origin',
      completedWorlds: Array.isArray(parsed.completedWorlds) ? parsed.completedWorlds : [],
      unlockedWorlds: Array.isArray(parsed.unlockedWorlds)
        ? parsed.unlockedWorlds
        : ['plains_origin'],
      fridge: { ...base.fridge, ...(parsed.fridge ?? {}) },
      questProgress: { ...base.questProgress, ...(parsed.questProgress ?? {}) },
      readNotebookPages: Array.isArray(parsed.readNotebookPages)
        ? parsed.readNotebookPages
        : [],
      hasFishingRod: Boolean(parsed.hasFishingRod),
      cabin: {
        ...base.cabin,
        ...parsed.cabin,
        history: Array.isArray(parsed.cabin.history)
          ? parsed.cabin.history.map((h) => ({
              ...h,
              worldId: h.worldId ?? 'plains_origin',
            }))
          : base.cabin.history,
      },
    };
  } catch {
    return null;
  }
}

export function saveGameToStorage(data: SaveData): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(SAVE_KEY, serializeSaveData(data));
    return true;
  } catch {
    return false;
  }
}

export function loadGameFromStorage(): SaveData | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return parseSaveData(window.localStorage.getItem(SAVE_KEY));
  } catch {
    return null;
  }
}

export function hasSavedGame(): boolean {
  return loadGameFromStorage() !== null;
}

export function clearSavedGame(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(SAVE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function saveSettingsToStorage(settings: AllSettings): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    }
  } catch {
    // ignore
  }
}

export function loadSettingsFromStorage(): AllSettings {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return structuredClone(DEFAULT_SETTINGS);
    }
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    const parsed = JSON.parse(raw) as Partial<AllSettings>;
    return {
      graphics: { ...DEFAULT_SETTINGS.graphics, ...(parsed.graphics ?? {}) },
      gameplay: { ...DEFAULT_SETTINGS.gameplay, ...(parsed.gameplay ?? {}) },
      audio: { ...DEFAULT_SETTINGS.audio, ...(parsed.audio ?? {}) },
    };
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}
