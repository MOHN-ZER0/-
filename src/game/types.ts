export type Language = 'ar' | 'en';

export type GameScreenState = 'title' | 'playing' | 'paused';

export type PlayPhase =
  | 'waking_cinematic'
  | 'exploring'
  | 'interact_anim'
  | 'pickup_anim'
  | 'sleeping_cinematic'
  | 'waking_bed_cinematic'
  | 'sitting'
  | 'boating'
  | 'fishing'
  | 'resting_bed'
  | 'fridge_peek';

export type WorldId =
  | 'plains_origin'
  | 'vortex_island'
  | 'frozen_valley'
  | 'forgotten_forest'
  | 'desert_silence'
  | 'sunken_coast'
  | 'endless_meadow';

export type BiomeId =
  | 'open_grasslands'
  | 'dense_forest'
  | 'small_meadow'
  | 'flower_fields'
  | 'hills'
  | 'river'
  | 'lake'
  | 'rocky_area'
  | 'valley'
  | 'abandoned_area'
  | 'ocean_coast'
  | 'frozen_tundra'
  | 'arid_desert'
  | 'sunken_ruins';

export type TimePeriod =
  | 'sunrise'
  | 'morning'
  | 'noon'
  | 'afternoon'
  | 'sunset'
  | 'evening'
  | 'night';

export type WeatherType =
  | 'sunny'
  | 'cloudy'
  | 'rain'
  | 'heavy_rain'
  | 'fog'
  | 'storm'
  | 'snow'
  | 'windy';

export type SeasonType = 'spring' | 'summer' | 'autumn' | 'winter';

export type SurfaceType =
  | 'grass'
  | 'dirt'
  | 'stone'
  | 'rock'
  | 'gravel'
  | 'mud'
  | 'wood'
  | 'water'
  | 'snow'
  | 'sand'
  | 'ice';

export type BreathingState = 'rest' | 'walk' | 'run' | 'panting' | 'recovery' | 'sleeping';

export type WildlifeSpecies =
  | 'deer'
  | 'rabbit'
  | 'fox'
  | 'bird'
  | 'squirrel'
  | 'wolf'
  | 'bear'
  | 'seabird';

export type ItemCategory = 'map' | 'note' | 'tool' | 'supply' | 'artifact' | 'fish';

export interface InventoryItem {
  id: string;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  category: ItemCategory;
  weight: number; // kg
  volume: number; // L
  condition: number; // 0..100
  quantity: number;
  iconKey: string;
  usable: boolean;
  noteId?: string;
}

export interface FridgeState {
  isOpen: boolean;
  storedItemIds: string[];
  hasVortexFish: boolean;
}

export interface WorldQuestProgress {
  plainsMapFound: boolean;
  plainsCabinEntered: boolean;
  plainsLedgerRead: boolean;

  vortexFishingRodTaken: boolean;
  vortexBoatUsed: boolean;
  vortexFishCaught: boolean;
  vortexFishStoredInFridge: boolean;

  frozenCrystalCollected: boolean;
  frozenHearthPlaced: boolean;

  forestKeyShards: number; // 0..3
  forestShrineUnlocked: boolean;

  desertOasisReached: boolean;
  desertRelicCollected: boolean;
  desertDeskCalibrated: boolean;

  sunkenChestRecovered: boolean;
  sunkenLetterRead: boolean;

  meadowMonolithsActivated: number; // 0..3
  meadowTruthRevealed: boolean;
}

export interface CabinState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  doorOpen: boolean;
  drawerOpen: boolean;
  lanternOn: boolean;
  shiftCount: number;
  biomeAtLocation: BiomeId;
  history: Array<{
    shiftIndex: number;
    worldId: WorldId;
    x: number;
    z: number;
    biome: BiomeId;
    day: number;
  }>;
}

export interface ChunkModifiedState {
  collectedIds: string[];
}

export interface GraphicsSettings {
  preset: 'low' | 'medium' | 'high' | 'ultra' | 'custom';
  resolutionScale: number; // 0.5 .. 1.0
  fpsLimit: 0 | 30 | 60 | 120;
  shadowQuality: 'off' | 'low' | 'medium' | 'high';
  textureQuality: 'low' | 'medium' | 'high';
  viewDistance: number; // chunk radius 2 .. 5
  grassDensity: number; // 0.25 .. 1.0
  antiAliasing: boolean;
  vsync: boolean;
  motionBlur: boolean;
  ambientOcclusion: boolean;
  autoOptimize: boolean;
}

export type ControlMode = 'auto' | 'pc' | 'mobile';

export interface GameplaySettings {
  headBobbing: boolean;
  mouseSensitivity: number; // 0.3 .. 2.0
  fov: number; // 60 .. 95
  language: Language;
  controlMode: ControlMode;
  mobileControlsOpacity: number; // 0.3 .. 1.0
  mobileControlsScale: number; // 0.75 .. 1.35
}

export interface AudioSettings {
  masterVolume: number; // 0 .. 1
  ambientVolume: number; // 0 .. 1
  sfxVolume: number; // 0 .. 1
  muted: boolean;
  notebookVoiceEnabled: boolean;
  notebookVoiceVolume: number; // 0 .. 1
  notebookVoiceSpeed: number; // 0.7 .. 1.4
}

export interface AllSettings {
  graphics: GraphicsSettings;
  gameplay: GameplaySettings;
  audio: AudioSettings;
}

export interface TrailPoint {
  x: number;
  z: number;
}

export interface FishingHudState {
  active: boolean;
  stage: 'idle' | 'casting' | 'waiting' | 'bite' | 'reeling';
  tension: number; // 0..100
  reelProgress: number; // 0..100
  nearVortex: boolean;
  statusText: string | null;
}

export interface SaveData {
  version: number;
  savedAt: number;
  seed: number;
  currentWorldId: WorldId;
  completedWorlds: WorldId[];
  unlockedWorlds: WorldId[];
  fridge: FridgeState;
  questProgress: WorldQuestProgress;
  readNotebookPages: string[];
  player: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    stamina: number;
    crouching: boolean;
  };
  cabin: CabinState;
  timeOfDay: number; // 0 .. 24 hours
  dayCount: number;
  weather: WeatherType;
  season: SeasonType;
  hasMap: boolean;
  hasFishingRod: boolean;
  discoveredClues: string[];
  discoveredLocations: string[];
  storyStage: number;
  inventory: InventoryItem[];
  chunkStates: Record<string, ChunkModifiedState>;
  trail: TrailPoint[];
}

export interface HudSnapshot {
  screen: GameScreenState;
  phase: PlayPhase;
  currentWorldId: WorldId;
  worldTitle: string;
  objectiveSummary: string;
  objectiveCompleted: boolean;
  timeOfDay: number;
  timePeriod: TimePeriod;
  dayCount: number;
  weather: WeatherType;
  season: SeasonType;
  biome: BiomeId;
  stamina: number;
  breathingState: BreathingState;
  isExhausted: boolean;
  isSprinting: boolean;
  isCrouching: boolean;
  hasMap: boolean;
  hasFishingRod: boolean;
  holdingMap: boolean;
  holdingRod: boolean;
  mapZoomed: boolean;
  indoors: boolean;
  onBoat: boolean;
  boatSpeed: number;
  fishing: FishingHudState;
  canSleepAtNight: boolean;
  rainbowActive: boolean;
  coldExposure: number; // 0..1 subtle environmental temperature feel
  heatExposure: number; // 0..1
  interactionPrompt: string | null;
  interactionVerb: string | null;
  interactionKey: string;
  notificationText: string | null;
  eyelidClose: number; // 0 = open, 1 = closed
  pointerLocked: boolean;
  fps: number;
  loadedChunks: number;
  storyStage: number;
  discoveredCluesCount: number;
  playerPos: { x: number; y: number; z: number; yaw: number };
  cabinPos: { x: number; z: number; shiftCount: number };
}
