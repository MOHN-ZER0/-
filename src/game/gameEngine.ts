import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SpatialAudioEngine, type CabinInteractionSoundKind } from './audio';
import { computeBedSleepPlan, type BedSleepPlan } from './bedSystem';
import { MysteriousCabin, type CabinInteractable } from './cabinBuilder';
import { FirstPersonCharacterRig } from './characterRig';
import { InfiniteChunkManager, type WorldInteractable } from './chunkManager';
import { FishingController, FishingVisual3D } from './fishingSystem';
import { addItemToInventory, removeItemFromInventory } from './inventory';
import { OceanAndBoatSystem } from './oceanAndBoat';
import {
  PerformanceManager,
  detectSoftwareWebGL,
  type PerfMetricsSnapshot,
} from './perfManager';
import { createNewSaveData, saveGameToStorage } from './saveSystem';
import { SkyAndWeatherSystem } from './skyWeather';
import { StaminaAndBreathingController, resolveControlMode } from './staminaBreathing';
import { BIOME_LABELS, STORY_NOTES, getTimePeriod, t } from './storyData';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import type {
  AllSettings,
  BreathingState,
  ControlMode,
  GameScreenState,
  HudSnapshot,
  PlayPhase,
  SaveData,
  SeasonType,
  WeatherType,
  WorldId,
} from './types';
import { WildlifeSystem } from './wildlife';
import {
  FIRST_MAP_POS,
  WATER_LEVEL,
  getTerrainSlope,
  sampleTerrain,
} from './worldGen';
import {
  WorldLandmarksSystem,
  type LandmarkInteractable,
} from './worldLandmarks';
import {
  WORLD_DEFS,
  evaluateBedSleepAction,
  getNextWorldId,
  getWorldObjectiveStatus,
  isNightTimeForSleep,
} from './worlds';

const WEATHER_CYCLE: WeatherType[] = [
  'sunny',
  'cloudy',
  'windy',
  'rain',
  'heavy_rain',
  'storm',
  'fog',
  'cloudy',
  'sunny',
];

const SEASONS: SeasonType[] = ['spring', 'summer', 'autumn', 'winter'];

const _vForward = new THREE.Vector3();
const _vRight = new THREE.Vector3();
const _vRayDir = new THREE.Vector3();
const _vRayOrigin = new THREE.Vector3();
const _vWorldPos = new THREE.Vector3();
const _vRodTip = new THREE.Vector3();

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onOpenNote: (noteId: string) => void;
  onOpenNotebook: () => void;
  onToggleMap: () => void;
  onToggleInventory: () => void;
  onPauseRequest: () => void;
}

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly isSoftwareGl: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly textures: ProceduralTextureSet;
  private readonly perfManager = new PerformanceManager();
  public readonly audio: SpatialAudioEngine;

  private readonly skyWeather: SkyAndWeatherSystem;
  private readonly character: FirstPersonCharacterRig;
  private readonly cabin: MysteriousCabin;
  private chunkManager!: InfiniteChunkManager;
  private wildlife!: WildlifeSystem;
  private oceanBoat!: OceanAndBoatSystem;
  private readonly fishingCtrl = new FishingController();
  private fishingVisual!: FishingVisual3D;
  private landmarks!: WorldLandmarksSystem;

  private settings: AllSettings;
  private saveState: SaveData;

  private screen: GameScreenState = 'title';
  private phase: PlayPhase = 'waking_cinematic';
  private wakingTimer = 0;
  private sleepingTimer = 0;
  private wakeBedTimer = 0;
  private restingBedTimer = 0;
  private sleepShiftedThisCycle = false;
  private activeBedPlan: BedSleepPlan | null = null;

  // Interaction & pickup animation sequences
  private interactTimer = 0;
  private readonly interactDuration = 0.36;
  private pendingCabinItem: CabinInteractable | null = null;
  private interactTriggered = false;

  private pickupTimer = 0;
  private readonly pickupDuration = 0.58;
  private pendingWorldItem: WorldInteractable | null = null;
  private pickupTriggered = false;
  private fridgePeekBaseYaw = 0;

  // Player kinematics & stamina/breathing
  private px = 0;
  private py = 2;
  private pz = 0;
  private vy = 0;
  private yaw = -0.62;
  private prevYaw = -0.62;
  private pitch = 0;
  private readonly staminaCtrl = new StaminaAndBreathingController();
  private breathingState: BreathingState = 'rest';
  private isExhausted = false;
  private isGrounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private justLandedTimer = 0;
  private isCrouching = false;
  private lastStepPhase = 0;
  private hasHeldLantern = false;
  private holdingMap = false;
  private holdingRod = false;
  private mapZoomed = false;
  private rainbowActive = false;

  // Boat & fishing state
  private boatThrottleInput = 0;
  private boatSteerInput = 0;
  private virtualFishingReel = false;
  private readonly fishingWaterTarget = new THREE.Vector3();

  // Weather & time progression
  private weatherTimer = 95;
  private weatherIndex = 0;
  private autosaveTimer = 25;
  private trailTimer = 2.0;

  // Interaction raycast target (throttled)
  private readonly raycaster = new THREE.Raycaster();
  private raycastTimer = 0;
  private currentTarget: {
    kind: 'cabin' | 'world' | 'landmark' | 'boat';
    id: string;
    label: string;
    verb: string;
    cabinInteractable?: CabinInteractable;
    worldInteractable?: WorldInteractable;
    landmarkInteractable?: LandmarkInteractable;
  } | null = null;
  private notificationText: string | null = null;
  private notificationTimer = 0;
  private strangeEventTimer = 38;

  // Input state
  private readonly keysHeld = new Set<string>();
  private readonly keysJustPressed = new Set<string>();
  private virtualMoveX = 0;
  private virtualMoveY = 0;
  private virtualSprint = false;
  private virtualJumpQueued = false;
  private isDraggingLook = false;
  private pointerLocked = false;
  private modalOpen = false;

  // Loop & lifecycle
  private frameId = 0;
  private lastTickMs = 0;
  private elapsed = 0;
  private hudEmitTimer = 0;
  private disposed = false;
  private freshWorldPristine = true;
  private resizeObserver: ResizeObserver | null = null;

  public readonly bootTimings: Record<string, number> = {};

  constructor(
    container: HTMLElement,
    initialSettings: AllSettings,
    callbacks: EngineCallbacks,
  ) {
    const t0 = performance.now();
    this.container = container;
    this.settings = initialSettings;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.saveState = createNewSaveData();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && initialSettings.graphics.antiAliasing,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled =
      !this.isSoftwareGl && initialSettings.graphics.shadowQuality !== 'off';
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.applyResolution();
    this.bootTimings.renderer = Math.round(performance.now() - t0);

    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    this.scene = new THREE.Scene();
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(
      initialSettings.gameplay.fov,
      w / h,
      0.08,
      360,
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.layers.enable(1);

    if (!this.isSoftwareGl) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    }

    const tTex = performance.now();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.bootTimings.textures = Math.round(performance.now() - tTex);

    const tSubs = performance.now();
    this.audio = new SpatialAudioEngine(initialSettings.audio);
    this.skyWeather = new SkyAndWeatherSystem(this.scene, this.isSoftwareGl);
    this.character = new FirstPersonCharacterRig(this.textures.contactShadow);
    this.scene.add(this.character.root);
    this.bootTimings.skyChar = Math.round(performance.now() - tSubs);

    const tCab = performance.now();
    this.cabin = new MysteriousCabin(this.textures, this.isSoftwareGl);
    this.scene.add(this.cabin.group);
    this.bootTimings.cabin = Math.round(performance.now() - tCab);

    const tWorld = performance.now();
    this.initWorldSubsystems(this.saveState);
    this.freshWorldPristine = true;
    this.bootTimings.world = Math.round(performance.now() - tWorld);

    const tRender = performance.now();
    this.bindEvents();
    this.updateTitleCamera(0.016);
    this.renderer.render(this.scene, this.camera);
    this.bootTimings.firstRender = Math.round(performance.now() - tRender);
    this.bootTimings.total = Math.round(performance.now() - t0);
    this.lastTickMs = performance.now();
    this.scheduleNextTick();
    if (typeof window !== 'undefined') {
      (window as unknown as { __cabinEngine?: GameEngine }).__cabinEngine = this;
    }
  }

  private initWorldSubsystems(save: SaveData): void {
    if (this.chunkManager) this.chunkManager.dispose();
    if (this.wildlife) this.wildlife.dispose();
    if (this.oceanBoat) this.oceanBoat.dispose();
    if (this.fishingVisual) this.fishingVisual.dispose();
    if (this.landmarks) this.landmarks.dispose();

    this.saveState = save;
    const worldId = save.currentWorldId ?? 'plains_origin';
    const cabinPos = { x: save.cabin.x, z: save.cabin.z };

    this.px = save.player.x;
    this.pz = save.player.z;
    this.yaw = save.player.yaw;
    this.prevYaw = save.player.yaw;
    this.pitch = save.player.pitch;
    this.staminaCtrl.reset(save.player.stamina);
    this.breathingState = 'rest';
    this.isExhausted = this.staminaCtrl.exhausted;
    this.isCrouching = save.player.crouching;
    this.holdingMap = false;
    this.holdingRod = false;
    this.mapZoomed = false;
    this.activeBedPlan = null;
    this.fishingCtrl.cancel();

    const cabinTerrain = sampleTerrain(
      save.cabin.x,
      save.cabin.z,
      save.seed,
      cabinPos,
      worldId,
    );
    const cabinY = Math.max(WATER_LEVEL + 1.4, cabinTerrain.height);
    this.cabin.doorOpen = save.cabin.doorOpen;
    this.cabin.drawerOpen = save.cabin.drawerOpen;
    this.cabin.lanternOn = save.cabin.lanternOn;
    this.cabin.ledgerTaken = save.discoveredClues.includes('note_cabin_ledger');
    this.cabin.syncVisualState(save.fridge, save.questProgress, save.completedWorlds);
    this.cabin.setPlacement(save.cabin.x, cabinY, save.cabin.z, save.cabin.yaw);

    this.chunkManager = new InfiniteChunkManager(
      this.scene,
      save.seed,
      this.textures,
      save.chunkStates,
      cabinPos,
      worldId,
    );
    this.wildlife = new WildlifeSystem(
      this.scene,
      save.seed,
      this.textures.contactShadow,
    );
    this.wildlife.setWorld(worldId);

    this.oceanBoat = new OceanAndBoatSystem(this.scene, save.seed);
    this.oceanBoat.setWorld(worldId);

    this.fishingVisual = new FishingVisual3D(this.scene);

    this.landmarks = new WorldLandmarksSystem(this.scene, save.seed, this.textures);
    this.landmarks.buildForWorld(worldId, cabinPos, save.questProgress);

    const playerTerrain = sampleTerrain(this.px, this.pz, save.seed, cabinPos, worldId);
    this.py = Math.max(playerTerrain.height, save.player.y);

    this.chunkManager.update(
      0,
      this.px,
      this.pz,
      this.settings.graphics.viewDistance,
      this.settings.graphics.grassDensity,
      save.season,
      save.weather,
      0.35,
      0.85,
      0.52,
      true,
    );
  }

  public startNewGame(skipWaking = false, fromUserGesture = true): void {
    if (!this.freshWorldPristine) {
      const fresh = createNewSaveData();
      this.initWorldSubsystems(fresh);
    }
    this.freshWorldPristine = false;
    this.screen = 'playing';
    this.camera.layers.disable(1);
    this.phase = skipWaking ? 'exploring' : 'waking_cinematic';
    this.wakingTimer = 0;
    this.sleepingTimer = 0;
    this.wakeBedTimer = 0;
    this.restingBedTimer = 0;
    this.hasHeldLantern = false;
    if (fromUserGesture) {
      this.audio.initOnGesture();
      this.audio.setPaused(false);
    }
    document.body.dataset.state = 'playing';
    if (!skipWaking) {
      this.showNotification(
        t(
          this.settings.gameplay.language,
          'أين أنا...؟ لا أتذكر كيف وصلت إلى هنا.',
          'Where am I...? I do not remember arriving here.',
        ),
        5.5,
      );
    }
    this.emitHudSnapshot();
  }

  public continueGame(saved: SaveData): void {
    this.freshWorldPristine = false;
    this.initWorldSubsystems(saved);
    this.screen = 'playing';
    this.camera.layers.disable(1);
    this.phase = 'exploring';
    this.hasHeldLantern = saved.inventory.some((i) => i.id === 'pocket_lantern');
    this.audio.initOnGesture();
    this.audio.setPaused(false);
    document.body.dataset.state = 'playing';
    this.emitHudSnapshot();
  }

  public setScreenState(next: GameScreenState): void {
    this.screen = next;
    document.body.dataset.state = next;
    if (next === 'title') {
      this.camera.layers.enable(1);
    } else {
      this.camera.layers.disable(1);
    }
    this.keysHeld.clear();
    this.keysJustPressed.clear();
    this.virtualMoveX = 0;
    this.virtualMoveY = 0;
    this.virtualSprint = false;
    this.virtualJumpQueued = false;
    this.virtualFishingReel = false;
    if (next === 'paused' || next === 'title') {
      document.exitPointerLock?.();
      this.audio.setPaused(true);
    } else {
      this.audio.setPaused(false);
    }
    this.emitHudSnapshot();
  }

  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
    if (open) {
      this.keysHeld.clear();
      this.virtualMoveX = 0;
      this.virtualMoveY = 0;
      this.virtualSprint = false;
      this.virtualJumpQueued = false;
      this.virtualFishingReel = false;
      document.exitPointerLock?.();
    }
  }

  public requestPointerLock(): void {
    if (
      this.screen === 'playing' &&
      !this.modalOpen &&
      !this.isSoftwareGl &&
      resolveControlMode(this.settings.gameplay.controlMode) === 'pc'
    ) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // ignore pointer lock restrictions
      }
    }
  }

  public setVirtualMove(dx: number, dy: number): void {
    this.virtualMoveX = THREE.MathUtils.clamp(dx, -1, 1);
    this.virtualMoveY = THREE.MathUtils.clamp(dy, -1, 1);
  }

  public addVirtualLook(deltaYaw: number, deltaPitch: number): void {
    if (this.screen !== 'playing' || this.modalOpen) return;
    if (
      this.phase === 'waking_cinematic' ||
      this.phase === 'sleeping_cinematic' ||
      this.phase === 'waking_bed_cinematic'
    ) {
      return;
    }
    this.audio.initOnGesture();
    const sens = this.settings.gameplay.mouseSensitivity;
    this.yaw -= deltaYaw * sens;
    if (this.phase === 'fridge_peek') {
      this.yaw = THREE.MathUtils.clamp(
        this.yaw,
        this.fridgePeekBaseYaw - 0.52,
        this.fridgePeekBaseYaw + 0.52,
      );
      this.pitch = THREE.MathUtils.clamp(this.pitch - deltaPitch * sens, -0.68, 0.36);
    } else {
      this.pitch = THREE.MathUtils.clamp(this.pitch - deltaPitch * sens, -1.38, 1.28);
    }
  }

  public setVirtualSprint(active: boolean): void {
    this.virtualSprint = active;
  }

  public setVirtualFishingReel(active: boolean): void {
    this.virtualFishingReel = active;
  }

  public toggleCrouch(): void {
    if (this.screen !== 'playing' || this.modalOpen) return;
    if (this.phase === 'boating') return;
    this.audio.initOnGesture();
    this.isCrouching = !this.isCrouching;
    this.emitHudSnapshot();
  }

  public triggerVirtualJump(): void {
    if (this.screen !== 'playing' || this.modalOpen) return;
    this.audio.initOnGesture();
    if (this.phase === 'boating') {
      this.exitBoat();
      return;
    }
    this.virtualJumpQueued = true;
  }

  public triggerVirtualInteract(): void {
    if (this.screen !== 'playing' || this.modalOpen) return;
    this.audio.initOnGesture();
    this.handleInteract();
  }

  public toggleHandheldMap(): void {
    if (this.screen !== 'playing' || this.modalOpen) return;
    this.audio.initOnGesture();
    if (!this.saveState.hasMap) {
      this.showNotification(
        t(
          this.settings.gameplay.language,
          'لا تملك خريطة بعد. استكشف المنطقة أمامك.',
          'You do not have a map yet. Explore the clearing ahead.',
        ),
        3.0,
      );
      return;
    }
    if (this.phase !== 'exploring' && this.phase !== 'boating') return;
    this.holdingMap = !this.holdingMap;
    if (this.holdingMap) {
      this.holdingRod = false;
      this.fishingCtrl.cancel();
    }
    this.mapZoomed = false;
    this.audio.playPaperRustle();
    this.emitHudSnapshot();
  }

  public toggleMapZoom(): void {
    if (!this.holdingMap || this.screen !== 'playing' || this.modalOpen) return;
    this.audio.initOnGesture();
    this.mapZoomed = !this.mapZoomed;
    this.emitHudSnapshot();
  }

  public toggleFishingRod(): void {
    if (this.screen !== 'playing' || this.modalOpen) return;
    const lang = this.settings.gameplay.language;
    if (!this.saveState.hasFishingRod) {
      this.showNotification(
        t(
          lang,
          'لا تملك صنارة صيد بعد. ابحث عنها عند الرصيف الخشبي.',
          'You do not have a fishing rod yet. Look for one on the wooden dock.',
        ),
        3.2,
      );
      return;
    }
    if (this.phase !== 'exploring' && this.phase !== 'boating' && this.phase !== 'fishing') {
      return;
    }
    this.audio.initOnGesture();
    if (this.holdingRod) {
      this.holdingRod = false;
      this.fishingCtrl.cancel();
      if (this.phase === 'fishing') {
        this.phase = 'exploring';
      }
    } else {
      this.holdingRod = true;
      this.holdingMap = false;
      this.mapZoomed = false;
      this.showNotification(
        t(
          lang,
          'أمسكت الصنارة. اقترب من الماء أو القارب واضغط G لرمي الخيط.',
          'Equipped fishing rod. Stand near water or in the boat and press G to cast.',
        ),
        3.5,
      );
    }
    this.emitHudSnapshot();
  }

  public castOrReelFishing(): void {
    if (this.screen !== 'playing' || this.modalOpen) return;
    const lang = this.settings.gameplay.language;
    if (!this.saveState.hasFishingRod) return;
    this.audio.initOnGesture();

    if (!this.holdingRod) {
      this.holdingRod = true;
      this.holdingMap = false;
    }

    if (this.fishingCtrl.stage === 'idle') {
      if (this.phase !== 'exploring' && this.phase !== 'boating') return;

      // Compute cast landing point 6.5m ahead in look direction
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const tx = this.px + fwdX * 6.5;
      const tz = this.pz + fwdZ * 6.5;
      const worldId = this.saveState.currentWorldId;
      const terrainH = sampleTerrain(
        tx,
        tz,
        this.saveState.seed,
        { x: this.cabin.group.position.x, z: this.cabin.group.position.z },
        worldId,
      ).height;
      const onWater =
        this.phase === 'boating' ||
        terrainH < WATER_LEVEL + 0.15 ||
        this.oceanBoat.isOceanActive();

      if (!onWater) {
        this.showNotification(
          t(
            lang,
            'اتجه نحو البحر أو القارب لرمي خيط الصيد في الماء.',
            'Face open ocean water or board the rowboat before casting.',
          ),
          3.0,
        );
        return;
      }

      this.fishingWaterTarget.set(
        tx,
        this.oceanBoat.isOceanActive()
          ? this.oceanBoat.getWaveHeight(tx, tz, this.elapsed)
          : WATER_LEVEL,
        tz,
      );
      const distVortex = this.oceanBoat.getDistanceToVortex(tx, tz);
      const nearVortex =
        this.oceanBoat.isOceanActive() && (distVortex < 52 || this.saveState.questProgress.vortexBoatUsed);

      this.fishingCtrl.startCast(nearVortex);
      if (this.phase === 'exploring') {
        this.phase = 'fishing';
      }
      this.audio.playFishingSfx('cast');
      this.emitHudSnapshot();
      return;
    }

    if (this.fishingCtrl.stage === 'waiting' || this.fishingCtrl.stage === 'casting') {
      this.fishingCtrl.cancel();
      if (this.phase === 'fishing') {
        this.phase = 'exploring';
      }
      this.emitHudSnapshot();
      return;
    }

    if (this.fishingCtrl.stage === 'bite' || this.fishingCtrl.stage === 'reeling') {
      // Single click/tap burst reel helper (alongside holding Space/F/Touch reel)
      const nearVortex =
        this.oceanBoat.getDistanceToVortex(this.fishingWaterTarget.x, this.fishingWaterTarget.z) <
          52 || this.saveState.questProgress.vortexBoatUsed;
      const res = this.fishingCtrl.step(0.16, true, nearVortex);
      this.processFishingTickResult(res);
      this.emitHudSnapshot();
    }
  }

  public toggleFridgeDoor(): void {
    this.audio.initOnGesture();
    this.saveState.fridge.isOpen = !this.saveState.fridge.isOpen;
    this.cabin.syncVisualState(
      this.saveState.fridge,
      this.saveState.questProgress,
      this.saveState.completedWorlds,
    );
    this.audio.playFridgeDoorSfx(this.saveState.fridge.isOpen);
    this.saveNowQuiet();
    this.emitHudSnapshot();
  }

  public exitFridgePeek(): void {
    if (this.phase !== 'fridge_peek') return;
    this.saveState.fridge.isOpen = false;
    this.cabin.syncVisualState(
      this.saveState.fridge,
      this.saveState.questProgress,
      this.saveState.completedWorlds,
    );
    this.audio.playFridgeDoorSfx(false);
    this.phase = 'exploring';
    this.currentTarget = null;
    this.saveNowQuiet();
    this.emitHudSnapshot();
  }

  public storeVortexFishInFridge(): boolean {
    const lang = this.settings.gameplay.language;
    const hasFish = this.saveState.inventory.some((it) => it.id === 'vortex_fish');
    if (!hasFish) return false;
    if (!this.saveState.fridge.isOpen) {
      this.showNotification(
        t(lang, 'افتح باب الثلاجة أولاً لوضع السمكة داخلها.', 'Open the refrigerator door first.'),
        3.0,
      );
      return false;
    }
    this.saveState.inventory = removeItemFromInventory(this.saveState.inventory, 'vortex_fish', 1);
    this.saveState.fridge.hasVortexFish = true;
    if (!this.saveState.fridge.storedItemIds.includes('vortex_fish')) {
      this.saveState.fridge.storedItemIds.push('vortex_fish');
    }
    this.saveState.questProgress.vortexFishStoredInFridge = true;
    this.cabin.syncVisualState(
      this.saveState.fridge,
      this.saveState.questProgress,
      this.saveState.completedWorlds,
    );
    this.audio.playFishingSfx('catch');
    this.showNotification(
      t(
        lang,
        'تم حفظ سمكة الدوامة! اضغط Shift لإغلاق الثلاجة بإحكام قبل النوم.',
        'Vortex Fish stored inside! Press Shift to close the fridge door firmly before sleeping.',
      ),
      4.5,
    );
    this.saveNowQuiet();
    this.emitHudSnapshot();
    return true;
  }

  public markNotebookPageRead(pageId: string): void {
    if (!this.saveState.readNotebookPages.includes(pageId)) {
      this.saveState.readNotebookPages.push(pageId);
      this.saveNowQuiet();
    }
  }

  public revealMeadowTruth(): void {
    if (this.saveState.questProgress.meadowMonolithsActivated < 3) return;
    this.saveState.questProgress.meadowTruthRevealed = true;
    this.cabin.syncVisualState(
      this.saveState.fridge,
      this.saveState.questProgress,
      this.saveState.completedWorlds,
    );
    this.audio.playFishingSfx('catch');
    this.saveNowQuiet();
    this.emitHudSnapshot();
  }

  public onControlModeChanged(mode: ControlMode): void {
    const resolved = resolveControlMode(mode);
    if (resolved === 'mobile') {
      document.exitPointerLock?.();
      this.keysHeld.clear();
      this.isDraggingLook = false;
    } else {
      this.virtualMoveX = 0;
      this.virtualMoveY = 0;
      this.virtualSprint = false;
      this.virtualJumpQueued = false;
      this.virtualFishingReel = false;
    }
  }

  public setPlayerPose(x: number, z: number, yaw: number, pitch = 0): void {
    const cabinCenter = { x: this.cabin.group.position.x, z: this.cabin.group.position.z };
    const worldId = this.saveState.currentWorldId;
    const s = sampleTerrain(x, z, this.saveState.seed, cabinCenter, worldId);
    const cabinFloor = this.cabin.getWalkableFloorY(x, z);
    const landmarkFloor = this.landmarks.getWalkableHeightAt(x, z);
    this.px = x;
    this.pz = z;
    this.py =
      cabinFloor !== null
        ? cabinFloor
        : landmarkFloor !== null
          ? landmarkFloor
          : Math.max(WATER_LEVEL + 0.1, s.height);
    this.vy = 0;
    this.isGrounded = true;
    this.yaw = yaw;
    this.prevYaw = yaw;
    this.pitch = pitch;
    this.emitHudSnapshot();
  }

  public setTimeOfDay(hour: number): void {
    this.saveState.timeOfDay = ((hour % 24) + 24) % 24;
    this.emitHudSnapshot();
  }

  public shiftToWorldDebug(worldId: WorldId): void {
    const def = WORLD_DEFS[worldId];
    if (!def) return;
    const off = def.layout.cabinOffset;
    const cabinCenter = { x: off.x, z: off.z };
    const terrain = sampleTerrain(off.x, off.z, this.saveState.seed, cabinCenter, worldId);
    const cabinY = Math.max(WATER_LEVEL + 1.4, terrain.height);

    this.saveState.currentWorldId = worldId;
    if (!this.saveState.unlockedWorlds.includes(worldId)) {
      this.saveState.unlockedWorlds.push(worldId);
    }
    this.saveState.weather = def.defaultWeather;
    this.saveState.season = def.defaultSeason;
    this.saveState.cabin.x = off.x;
    this.saveState.cabin.y = cabinY;
    this.saveState.cabin.z = off.z;
    this.saveState.cabin.yaw = off.yaw;
    this.saveState.cabin.biomeAtLocation = def.defaultBiome;
    this.saveState.cabin.shiftCount = Math.max(this.saveState.cabin.shiftCount, def.index);

    this.cabin.setPlacement(off.x, cabinY, off.z, off.yaw);
    this.cabin.syncVisualState(
      this.saveState.fridge,
      this.saveState.questProgress,
      this.saveState.completedWorlds,
    );
    this.chunkManager.setWorld(worldId, cabinCenter);
    this.wildlife.setWorld(worldId);
    this.oceanBoat.setWorld(worldId);
    this.landmarks.buildForWorld(worldId, cabinCenter, this.saveState.questProgress);
    this.fishingCtrl.cancel();
    this.phase = 'exploring';

    // Stand right in front of the cabin porch steps
    const frontLocal = new THREE.Vector3(0, 0, 7.2);
    frontLocal.applyAxisAngle(THREE.Object3D.DEFAULT_UP, off.yaw);
    const fx = off.x + frontLocal.x;
    const fz = off.z + frontLocal.z;
    const fGround = sampleTerrain(fx, fz, this.saveState.seed, cabinCenter, worldId);
    this.px = fx;
    this.pz = fz;
    this.py = Math.max(WATER_LEVEL + 0.2, fGround.height);
    this.vy = 0;
    this.yaw = off.yaw;
    this.pitch = 0;

    this.chunkManager.update(
      this.elapsed,
      this.px,
      this.pz,
      this.settings.graphics.viewDistance,
      this.settings.graphics.grassDensity,
      this.saveState.season,
      this.saveState.weather,
      0.35,
      0.85,
      0.52,
      true,
    );
    this.emitHudSnapshot();
  }

  public getPerfMetrics(): PerfMetricsSnapshot {
    return this.perfManager.getMetrics();
  }

  public updateSettings(next: AllSettings): void {
    this.settings = next;
    this.camera.fov = next.gameplay.fov;
    this.camera.updateProjectionMatrix();
    this.renderer.shadowMap.enabled =
      !this.isSoftwareGl && next.graphics.shadowQuality !== 'off';
    this.skyWeather.sunLight.castShadow = this.renderer.shadowMap.enabled;
    this.applyResolution();
    this.audio.applySettings(next.audio);
  }

  public useInventoryItem(itemId: string): void {
    const lang = this.settings.gameplay.language;
    if (itemId === 'old_map') {
      this.callbacks.onToggleMap();
    } else if (itemId === 'fishing_rod') {
      this.toggleFishingRod();
    } else if (itemId === 'pocket_lantern') {
      this.hasHeldLantern = !this.hasHeldLantern;
      if (this.hasHeldLantern) {
        this.holdingMap = false;
        this.holdingRod = false;
      }
      this.showNotification(
        this.hasHeldLantern
          ? t(lang, 'أمسكت الفانوس النحاسي.', 'Equipped Brass Pocket Lantern.')
          : t(lang, 'أعدت الفانوس إلى الحقيبة.', 'Stowed Brass Pocket Lantern.'),
        2.5,
      );
    } else if (itemId === 'vortex_fish') {
      this.showNotification(
        t(
          lang,
          'توجّه إلى ثلاجة مطبخ الكوخ، افتح بابها ثم ضع السمكة بداخلها وأغلق الباب.',
          'Walk to the cabin kitchen refrigerator, open it, store the fish, and close the door.',
        ),
        4.0,
      );
    } else {
      const item = this.saveState.inventory.find((i) => i.id === itemId);
      if (item?.noteId) {
        this.callbacks.onOpenNote(item.noteId);
      }
    }
  }

  public dropInventoryItem(itemId: string): void {
    if (
      itemId === 'old_map' ||
      itemId === 'fishing_rod' ||
      itemId === 'vortex_fish' ||
      itemId === 'glacial_crystal' ||
      itemId === 'desert_astrolabe'
    ) {
      return;
    }
    this.saveState.inventory = this.saveState.inventory.filter((i) => i.id !== itemId);
    if (itemId === 'pocket_lantern') this.hasHeldLantern = false;
    this.emitHudSnapshot();
  }

  public exportSaveData(): SaveData {
    this.saveState.player = {
      x: this.px,
      y: this.py,
      z: this.pz,
      yaw: this.yaw,
      pitch: this.pitch,
      stamina: Math.round(this.staminaCtrl.stamina),
      crouching: this.isCrouching,
    };
    this.saveState.cabin = {
      ...this.saveState.cabin,
      x: this.cabin.group.position.x,
      y: this.cabin.group.position.y,
      z: this.cabin.group.position.z,
      yaw: this.cabin.group.rotation.y,
      doorOpen: this.cabin.doorOpen,
      drawerOpen: this.cabin.drawerOpen,
      lanternOn: this.cabin.lanternOn,
    };
    return this.saveState;
  }

  private saveNowQuiet(): void {
    saveGameToStorage(this.exportSaveData());
  }

  public saveNow(): boolean {
    const ok = saveGameToStorage(this.exportSaveData());
    if (ok) {
      this.showNotification(
        t(this.settings.gameplay.language, 'تم حفظ التقدم بنجاح.', 'Progress saved.'),
        2.4,
      );
    }
    return ok;
  }

  private applyResolution(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const dpr = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, 2) *
        this.settings.graphics.resolutionScale;
    this.renderer.setPixelRatio(Math.max(0.5, dpr));
    this.renderer.setSize(w, h, false);
    if (this.camera) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
  }

  private bindEvents(): void {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (this.screen === 'playing') {
        this.audio.initOnGesture();
      }
      this.keysHeld.add(e.code);
      this.keysJustPressed.add(e.code);

      if (this.screen === 'playing') {
        if (this.phase === 'fridge_peek') {
          if (
            e.code === 'ShiftLeft' ||
            e.code === 'ShiftRight' ||
            e.code === 'Escape' ||
            e.code === 'KeyC'
          ) {
            this.exitFridgePeek();
            return;
          }
        }
        if (e.code === 'Escape' || e.code === 'KeyP') {
          if (!this.modalOpen) {
            this.callbacks.onPauseRequest();
          }
        } else if (e.code === 'Tab') {
          e.preventDefault();
          if (
            this.phase === 'exploring' ||
            this.phase === 'sitting' ||
            this.phase === 'boating'
          ) {
            this.callbacks.onToggleInventory();
          }
        } else if (e.code === 'KeyJ') {
          if (!this.modalOpen) {
            this.callbacks.onOpenNotebook();
          }
        } else if (e.code === 'KeyM') {
          this.toggleHandheldMap();
        } else if (e.code === 'KeyF') {
          if (this.holdingMap) {
            this.toggleMapZoom();
          }
        } else if (e.code === 'KeyG') {
          if (!this.modalOpen && this.saveState.hasFishingRod) {
            if (!this.holdingRod) {
              this.toggleFishingRod();
            } else {
              this.castOrReelFishing();
            }
          }
        } else if (e.code === 'KeyC' || e.code === 'ControlLeft') {
          if (this.phase !== 'boating' && this.phase !== 'fridge_peek') {
            this.isCrouching = !this.isCrouching;
          }
        } else if (e.code === 'KeyE') {
          if (!this.modalOpen) {
            this.handleInteract();
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keysHeld.delete(e.code);
    };

    const onMouseMove = (e: MouseEvent) => {
      if (this.screen !== 'playing' || this.modalOpen) return;
      if (
        this.phase === 'waking_cinematic' ||
        this.phase === 'sleeping_cinematic' ||
        this.phase === 'waking_bed_cinematic'
      ) {
        return;
      }
      if (!this.pointerLocked && !this.isDraggingLook) return;

      const sens = 0.0021 * this.settings.gameplay.mouseSensitivity;
      this.yaw -= e.movementX * sens;
      if (this.phase === 'fridge_peek') {
        this.yaw = THREE.MathUtils.clamp(
          this.yaw,
          this.fridgePeekBaseYaw - 0.52,
          this.fridgePeekBaseYaw + 0.52,
        );
        this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -0.68, 0.36);
      } else {
        this.pitch = THREE.MathUtils.clamp(
          this.pitch - e.movementY * sens,
          -1.38,
          1.28,
        );
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (this.screen !== 'playing' || this.modalOpen) return;
      this.audio.initOnGesture();
      if (e.button === 0) {
        this.isDraggingLook = true;
        this.requestPointerLock();
        if (
          this.pointerLocked &&
          this.holdingRod &&
          (this.phase === 'exploring' || this.phase === 'boating' || this.phase === 'fishing')
        ) {
          this.castOrReelFishing();
        }
      }
    };

    const onMouseUp = () => {
      this.isDraggingLook = false;
    };

    const onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    };

    const onBlur = () => {
      this.keysHeld.clear();
      this.isDraggingLook = false;
      this.virtualFishingReel = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    this.renderer.domElement.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('blur', onBlur);

    this.resizeObserver = new ResizeObserver(() => this.applyResolution());
    this.resizeObserver.observe(this.container);

    this.cleanupListeners = () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      this.renderer.domElement.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('blur', onBlur);
      this.resizeObserver?.disconnect();
    };
  }

  private cleanupListeners: () => void = () => {};

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush?.();
      const frameDelayMs = this.screen === 'title' ? 280 : 80;
      const poll = () => {
        if (this.disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 8);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(() => this.tick(), frameDelayMs);
        }
      };
      this.frameId = window.setTimeout(poll, 8);
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private tick(): void {
    if (this.disposed) return;
    const nowMs = performance.now();
    const rawDt = (nowMs - this.lastTickMs) / 1000;
    this.lastTickMs = nowMs;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    this.perfManager.recordFrame(
      rawDt,
      this.settings.graphics.autoOptimize,
      this.isSoftwareGl,
    );
    this.perfManager.lastChunkBuildMs = this.chunkManager.lastBuildMs;

    if (this.screen === 'title') {
      this.updateTitleCamera(dt);
    } else if (this.screen === 'playing' && !this.modalOpen) {
      this.updateGameplay(dt);
    }

    this.keysJustPressed.clear();
    this.renderer.render(this.scene, this.camera);
    this.perfManager.recordRenderStats(
      this.renderer.info.render.calls,
      this.renderer.info.render.triangles,
    );
    this.scheduleNextTick();
  }

  private updateTitleCamera(dt: number): void {
    const pose = this.character.update({
      dt,
      elapsed: this.elapsed,
      phase: 'waking_cinematic',
      wakingProgress: 0.08,
      sleepingProgress: 0,
      wakeBedProgress: 0,
      interactProgress: 0,
      pickupProgress: 0,
      bedPlan: null,
      speed: 0,
      yawDelta: 0,
      isSprinting: false,
      isCrouching: false,
      isGrounded: true,
      justLandedTimer: 0,
      surface: 'grass',
      yaw: this.yaw,
      pitch: 0,
      headBobbing: false,
      hasHeldLantern: false,
      holdingMap: false,
      mapZoomed: false,
      showHead: true,
    });
    this.character.root.position.set(this.px, this.py, this.pz);

    const angle = this.elapsed * 0.09;
    this.camera.position.set(
      this.px + Math.sin(angle) * 4.6,
      this.py + 2.3 + Math.sin(this.elapsed * 0.3) * 0.15,
      this.pz + Math.cos(angle) * 4.6,
    );
    this.camera.lookAt(
      FIRST_MAP_POS.x * 0.35,
      this.py + 1.4,
      FIRST_MAP_POS.z * 0.35,
    );

    const skyState = this.skyWeather.update(
      dt,
      this.elapsed,
      this.px,
      this.py,
      this.pz,
      this.saveState.timeOfDay,
      this.saveState.weather,
      this.saveState.season,
      this.saveState.currentWorldId,
    );
    this.rainbowActive = skyState.rainbowActive;
    this.chunkManager.update(
      this.elapsed,
      this.px,
      this.pz,
      this.settings.graphics.viewDistance,
      this.settings.graphics.grassDensity,
      this.saveState.season,
      this.saveState.weather,
      skyState.windStrength,
      skyState.windDirX,
      skyState.windDirZ,
    );
    void pose;
  }

  private updateGameplay(dt: number): void {
    const worldId = this.saveState.currentWorldId;

    // 1. Time of Day & Weather & Strange Events
    this.saveState.timeOfDay += dt * 0.055;
    if (this.saveState.timeOfDay >= 24) {
      this.saveState.timeOfDay -= 24;
      this.saveState.dayCount += 1;
      const seasonIdx = Math.floor((this.saveState.dayCount - 1) / 3) % SEASONS.length;
      this.saveState.season = SEASONS[seasonIdx];
    }

    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      this.weatherTimer = 75 + Math.random() * 65;
      this.weatherIndex = (this.weatherIndex + 1) % WEATHER_CYCLE.length;
      let nextW = WEATHER_CYCLE[this.weatherIndex];
      if (
        (this.saveState.season === 'winter' || worldId === 'frozen_valley') &&
        (nextW === 'rain' || nextW === 'heavy_rain')
      ) {
        nextW = 'snow';
      }
      if (worldId === 'desert_silence' && (nextW === 'rain' || nextW === 'heavy_rain' || nextW === 'snow')) {
        nextW = 'windy';
      }
      this.saveState.weather = nextW;
    }

    if (this.notificationTimer > 0) {
      this.notificationTimer -= dt;
      if (this.notificationTimer <= 0) {
        this.notificationText = null;
      }
    }

    const period = getTimePeriod(this.saveState.timeOfDay);
    this.strangeEventTimer -= dt;
    if (this.strangeEventTimer <= 0) {
      this.strangeEventTimer = 42 + Math.random() * 40;
      if (this.phase === 'exploring') {
        if (period === 'night' || period === 'evening') {
          this.showNotification(
            t(
              this.settings.gameplay.language,
              'همسة ريح غريبة تمر بين الأشجار... وكأن أحداً راقب هذا المكان من قبل.',
              'An eerie draft sweeps through the trees... as though someone stood here long ago.',
            ),
            4.5,
          );
        } else if (worldId === 'plains_origin' && !this.saveState.hasMap) {
          this.showNotification(
            t(
              this.settings.gameplay.language,
              'تلمح آثار أقدام باهتة وجذع شجرة في السهل أمامك.',
              'Faint footprints and a weathered stump catch your eye ahead in the clearing.',
            ),
            4.5,
          );
        }
      }
    }

    // 2. Phase State Machine
    let horizSpeed = 0;
    let isSprinting = false;
    let wakingProg = 1;
    let sleepingProg = 0;
    let wakeBedProg = 0;
    let interactProg = 0;
    let pickupProg = 0;
    this.boatThrottleInput = 0;
    this.boatSteerInput = 0;

    const cabinCenter = {
      x: this.cabin.group.position.x,
      z: this.cabin.group.position.z,
    };

    if (this.phase === 'waking_cinematic') {
      this.wakingTimer += dt;
      wakingProg = Math.min(1, this.wakingTimer / 7.5);
      if (wakingProg < 0.7) {
        this.audio.updateBreathingAudio('recovery', 0.55, 1.45);
      }
      if (wakingProg >= 1) {
        this.phase = 'exploring';
        this.showNotification(
          t(
            this.settings.gameplay.language,
            'استكشف السهل المفتوح أمامك... قد تجد أثراً يرشدك.',
            'Explore the open meadow ahead... something may point the way.',
          ),
          5.0,
        );
      }
    } else if (this.phase === 'resting_bed') {
      this.restingBedTimer += dt;
      const wantStand =
        this.restingBedTimer > 2.8 ||
        (this.restingBedTimer > 0.45 &&
          (this.keysJustPressed.has('Space') ||
            this.keysJustPressed.has('KeyE') ||
            this.keysHeld.has('KeyW') ||
            this.keysHeld.has('KeyS') ||
            this.virtualJumpQueued ||
            Math.abs(this.virtualMoveY) > 0.3));
      if (wantStand) {
        this.virtualJumpQueued = false;
        this.phase = 'exploring';
        if (this.activeBedPlan) {
          this.px = this.activeBedPlan.approachX;
          this.py = this.activeBedPlan.approachY;
          this.pz = this.activeBedPlan.approachZ;
          this.yaw = this.activeBedPlan.sitOutwardYaw;
        }
        this.activeBedPlan = null;
      }
    } else if (this.phase === 'sleeping_cinematic') {
      this.sleepingTimer += dt;
      sleepingProg = Math.min(1, this.sleepingTimer / 4.0);

      if (sleepingProg >= 0.8 && !this.sleepShiftedThisCycle) {
        this.sleepShiftedThisCycle = true;
        this.performMovingHouseShift();
      }
      if (sleepingProg >= 1) {
        this.phase = 'waking_bed_cinematic';
        this.wakeBedTimer = 0;
      }
    } else if (this.phase === 'waking_bed_cinematic') {
      this.wakeBedTimer += dt;
      wakeBedProg = Math.min(1, this.wakeBedTimer / 3.4);
      if (wakeBedProg >= 1) {
        this.phase = 'exploring';
        if (this.activeBedPlan) {
          this.px = this.activeBedPlan.approachX;
          this.py = this.activeBedPlan.approachY;
          this.pz = this.activeBedPlan.approachZ;
          this.yaw = this.activeBedPlan.sitOutwardYaw;
          this.pitch = 0;
        }
        this.activeBedPlan = null;
        const wDef = WORLD_DEFS[this.saveState.currentWorldId];
        const msg = t(
          this.settings.gameplay.language,
          `استيقظت في الصباح... الكوخ انتقل إلى ${wDef.titleAr}!`,
          `Morning light filters in... the cabin has shifted to ${wDef.titleEn}!`,
        );
        this.showNotification(msg, 6.0);
        this.saveNow();
      }
    } else if (this.phase === 'interact_anim') {
      this.interactTimer += dt;
      interactProg = Math.min(1, this.interactTimer / this.interactDuration);
      if (!this.interactTriggered && interactProg >= 0.45) {
        this.interactTriggered = true;
        if (this.pendingCabinItem) {
          this.executeCabinAction(this.pendingCabinItem);
        }
      }
      if (interactProg >= 1) {
        this.phase = 'exploring';
        this.pendingCabinItem = null;
      }
    } else if (this.phase === 'pickup_anim') {
      this.pickupTimer += dt;
      pickupProg = Math.min(1, this.pickupTimer / this.pickupDuration);
      if (!this.pickupTriggered && pickupProg >= 0.55) {
        this.pickupTriggered = true;
        if (this.pendingWorldItem) {
          this.executeWorldPickup(this.pendingWorldItem);
        }
      }
      if (pickupProg >= 1) {
        this.phase = 'exploring';
        this.pendingWorldItem = null;
      }
    } else if (this.phase === 'sitting') {
      const chair = this.cabin.getChairWorldTransform();
      this.px = chair.x;
      this.py = chair.y;
      this.pz = chair.z;
      if (
        this.keysJustPressed.has('Space') ||
        this.keysJustPressed.has('KeyE') ||
        this.virtualJumpQueued
      ) {
        this.virtualJumpQueued = false;
        this.phase = 'exploring';
      }
    } else if (this.phase === 'fridge_peek') {
      const peekPose = this.cabin.getFridgePeekPose();
      this.px = peekPose.x;
      this.py = peekPose.y;
      this.pz = peekPose.z;
    } else if (this.phase === 'boating') {
      const keyForward =
        (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp') ? 1 : 0) -
        (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown') ? 1 : 0);
      const keyTurn =
        (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft') ? 1 : 0) -
        (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight') ? 1 : 0);
      this.boatThrottleInput = THREE.MathUtils.clamp(keyForward + this.virtualMoveY, -1, 1);
      this.boatSteerInput = THREE.MathUtils.clamp(keyTurn - this.virtualMoveX, -1, 1);
      if (this.keysJustPressed.has('Space')) {
        if (!this.holdingRod || this.fishingCtrl.stage === 'idle') {
          this.exitBoat();
        }
      }
    } else if (this.phase === 'fishing') {
      // Allow subtle look while stationary fishing; stepping moves cancels cast
      if (
        this.keysHeld.has('KeyW') ||
        this.keysHeld.has('KeyS') ||
        this.keysHeld.has('KeyA') ||
        this.keysHeld.has('KeyD') ||
        Math.abs(this.virtualMoveY) > 0.35
      ) {
        this.fishingCtrl.cancel();
        this.phase = 'exploring';
      }
    } else {
      const moveResult = this.updatePlayerMovement(dt, cabinCenter);
      horizSpeed = moveResult.speed;
      isSprinting = moveResult.sprinting;
    }

    // 3. Sky & Weather (first so ocean/fog uniforms stay in sync)
    const skyState = this.skyWeather.update(
      dt,
      this.elapsed,
      this.px,
      this.py,
      this.pz,
      this.saveState.timeOfDay,
      this.saveState.weather,
      this.saveState.season,
      worldId,
      () => this.audio.playThunder(),
    );
    this.rainbowActive = skyState.rainbowActive;

    // 4. Ocean, Giant Vortex & Boat Physics
    if (this.oceanBoat.isOceanActive()) {
      const sunNorm = THREE.MathUtils.clamp(this.skyWeather.sunLight.intensity / 2.2, 0.2, 1.15);
      this.oceanBoat.update(
        dt,
        this.elapsed,
        sunNorm,
        this.skyWeather.fog.color,
        this.skyWeather.fog.density,
        this.boatThrottleInput,
        this.boatSteerInput,
        () => this.audio.playRowingSplash(),
      );

      if (this.phase === 'boating') {
        const turnDelta =
          this.boatSteerInput *
          1.45 *
          (0.45 + 0.55 * Math.min(1, Math.abs(this.oceanBoat.boat.speed) / 4)) *
          dt;
        this.yaw += turnDelta;
        this.px = this.oceanBoat.boat.x;
        this.py = this.oceanBoat.boat.y + 0.36;
        this.pz = this.oceanBoat.boat.z;

        const dv = this.oceanBoat.getDistanceToVortex(this.px, this.pz);
        if (dv < 50 && !this.saveState.questProgress.vortexBoatUsed) {
          this.saveState.questProgress.vortexBoatUsed = true;
          this.showNotification(
            t(
              this.settings.gameplay.language,
              'اقتربت من الدوامة الهائلة! اضغط G لرمي صنارة الصيد.',
              'You reached the Giant Vortex rim! Press G to cast your fishing rod.',
            ),
            4.8,
          );
        }
      }
    }

    // 5. Fishing Step & 3D Line/Bobber Visuals
    if (this.fishingCtrl.stage !== 'idle') {
      const reelingInput =
        this.keysHeld.has('Space') ||
        this.keysHeld.has('KeyF') ||
        this.virtualFishingReel ||
        (this.isDraggingLook && (this.fishingCtrl.stage === 'bite' || this.fishingCtrl.stage === 'reeling'));
      const nearVortex =
        this.oceanBoat.getDistanceToVortex(this.fishingWaterTarget.x, this.fishingWaterTarget.z) <
          52 || this.saveState.questProgress.vortexBoatUsed;
      const tickRes = this.fishingCtrl.step(dt, reelingInput, nearVortex);
      this.processFishingTickResult(tickRes);

      if (this.oceanBoat.isOceanActive()) {
        this.fishingWaterTarget.y = this.oceanBoat.getWaveHeight(
          this.fishingWaterTarget.x,
          this.fishingWaterTarget.z,
          this.elapsed,
        );
      }
    }

    // 6. Live 3D Handheld Map Texture refresh
    if (this.holdingMap) {
      this.character.updateMapCanvas(
        worldId,
        this.settings.gameplay.language,
        this.px,
        this.pz,
        this.yaw,
        cabinCenter.x,
        cabinCenter.z,
        this.saveState.trail,
        this.saveState.cabin.shiftCount,
        this.elapsed,
      );
    }

    // 7. Terrain Surface & Character Rig Animation
    const currentSample = sampleTerrain(
      this.px,
      this.pz,
      this.saveState.seed,
      cabinCenter,
      worldId,
    );
    const insideCabin = this.cabin.isPointInside(this.px, this.pz);
    const porchFloor = this.cabin.getWalkableFloorY(this.px, this.pz);
    const landmarkFloor = this.landmarks.getWalkableHeightAt(this.px, this.pz);

    if (
      worldId === 'plains_origin' &&
      insideCabin &&
      !this.saveState.questProgress.plainsCabinEntered
    ) {
      this.saveState.questProgress.plainsCabinEntered = true;
    }

    if (worldId === 'desert_silence' && !this.saveState.questProgress.desertOasisReached) {
      const oasisOff = WORLD_DEFS.desert_silence.layout.primaryLandmarkOffset;
      if (oasisOff && Math.hypot(this.px - oasisOff.x, this.pz - oasisOff.z) < 22) {
        this.saveState.questProgress.desertOasisReached = true;
      }
    }

    const activeSurface =
      insideCabin || porchFloor !== null || landmarkFloor !== null || this.phase === 'boating'
        ? 'wood'
        : (this.saveState.season === 'winter' || worldId === 'frozen_valley') &&
            currentSample.surface === 'grass'
          ? 'snow'
          : currentSample.surface;

    const yawDelta = (this.yaw - this.prevYaw) / dt;
    this.prevYaw = this.yaw;

    const camPose = this.character.update({
      dt,
      elapsed: this.elapsed,
      phase: this.phase,
      wakingProgress: wakingProg,
      sleepingProgress: sleepingProg,
      wakeBedProgress: wakeBedProg,
      interactProgress: interactProg,
      pickupProgress: pickupProg,
      bedPlan: this.activeBedPlan,
      speed: horizSpeed,
      yawDelta,
      isSprinting,
      isCrouching: this.isCrouching,
      isGrounded: this.isGrounded,
      justLandedTimer: this.justLandedTimer,
      surface: activeSurface,
      yaw: this.yaw,
      pitch: this.pitch,
      headBobbing: this.settings.gameplay.headBobbing,
      hasHeldLantern: this.hasHeldLantern,
      holdingMap: this.holdingMap,
      mapZoomed: this.mapZoomed,
      holdingRod: this.holdingRod,
      fishingStage: this.fishingCtrl.stage,
      boatSpeed: this.oceanBoat.boat.speed,
      boatSteer: this.boatSteerInput,
    });

    if (camPose.overrideWorldPos) {
      this.px = camPose.overrideWorldPos.x;
      this.py = camPose.overrideWorldPos.y;
      this.pz = camPose.overrideWorldPos.z;
      this.yaw = camPose.overrideWorldPos.yaw;
      this.character.root.rotation.y = this.yaw;
    }
    this.character.root.position.set(this.px, this.py, this.pz);

    // Update 3D Fishing Bobber & Line
    this.fishingVisual.update(
      this.fishingCtrl.stage !== 'idle',
      this.fishingCtrl.stage,
      this.character.getRodTipWorldPos(_vRodTip),
      this.fishingWaterTarget,
      this.elapsed,
    );

    // Sync Camera to Character Eye Bone
    const eyeLocal = _vWorldPos.set(
      camPose.eyeOffsetX,
      camPose.eyeOffsetY,
      camPose.eyeOffsetZ,
    );
    eyeLocal.applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw + camPose.addYaw);
    this.camera.position.set(
      this.px + eyeLocal.x,
      this.py + eyeLocal.y,
      this.pz + eyeLocal.z,
    );
    this.camera.rotation.set(
      THREE.MathUtils.clamp(this.pitch + camPose.addPitch, -1.42, 1.32),
      this.yaw + camPose.addYaw,
      camPose.addRoll,
    );

    // Footstep sound cadence synced to stride distance
    if (horizSpeed > 0.35 && this.isGrounded && this.phase === 'exploring') {
      this.lastStepPhase += dt * horizSpeed * 1.9;
      if (this.lastStepPhase >= Math.PI) {
        this.lastStepPhase -= Math.PI;
        const stepMode = this.isCrouching ? 'crouch' : isSprinting ? 'sprint' : 'walk';
        this.audio.playFootstep(activeSurface, stepMode, insideCabin);
      }
    }

    // 8. Chunks, Landmarks, Cabin Physics, Wildlife & Spatial Audio
    const effViewRadius = Math.max(
      2,
      Math.round(this.settings.graphics.viewDistance * this.perfManager.adaptiveViewScale),
    );
    const effGrass =
      this.settings.graphics.grassDensity * this.perfManager.adaptiveGrassScale;

    this.chunkManager.update(
      this.elapsed,
      this.px,
      this.pz,
      effViewRadius,
      effGrass,
      this.saveState.season,
      this.saveState.weather,
      skyState.windStrength,
      skyState.windDirX,
      skyState.windDirZ,
    );
    this.landmarks.update(this.elapsed);

    this.cabin.updatePhysicsAndAnimations(
      dt,
      this.elapsed,
      this.saveState.timeOfDay,
      this.px,
      this.py,
      this.pz,
    );

    this.wildlife.update(
      dt,
      this.elapsed,
      this.px,
      this.pz,
      horizSpeed,
      period,
      this.perfManager.adaptiveWildlifeBudget,
      cabinCenter,
    );

    this.camera.getWorldDirection(_vForward);
    const oceanActive = this.oceanBoat.isOceanActive();
    const nearWaterDist = oceanActive
      ? 6
      : currentSample.riverFactor > 0.2 || currentSample.lakeFactor > 0.2
        ? 4
        : 38;
    this.audio.updateEnvironment({
      nowSec: this.elapsed,
      listenerX: this.px,
      listenerY: this.py + 1.6,
      listenerZ: this.pz,
      forwardX: _vForward.x,
      forwardZ: _vForward.z,
      weather: this.saveState.weather,
      period,
      windStrength: skyState.windStrength,
      indoors: insideCabin,
      nearWaterDist,
      waterDirX: 0.7,
      waterDirZ: -0.7,
      oceanActive,
      vortexPos: this.oceanBoat.getVortexWorldPos(),
    });

    const distToCabin = Math.hypot(this.px - cabinCenter.x, this.pz - cabinCenter.z);
    if (distToCabin < 16) {
      this.audio.updateCabinSpatialLoops({
        nowSec: this.elapsed,
        indoors: insideCabin,
        hearthX: cabinCenter.x,
        hearthY: this.cabin.group.position.y + 0.7,
        hearthZ: cabinCenter.z - 2.6,
        clockX: cabinCenter.x + 1.2,
        clockY: this.cabin.group.position.y + 2.0,
        clockZ: cabinCenter.z - 3.1,
        distToCabin,
      });
    }

    // 9. Throttled Interaction Raycast
    this.raycastTimer -= dt;
    if (this.raycastTimer <= 0) {
      this.raycastTimer = 0.06;
      this.updateInteractionRaycast();
    }

    // 10. Trail & Periodic Autosave
    this.trailTimer -= dt;
    if (this.trailTimer <= 0 && (this.phase === 'exploring' || this.phase === 'boating')) {
      this.trailTimer = 3.5;
      const last = this.saveState.trail[this.saveState.trail.length - 1];
      if (!last || Math.hypot(last.x - this.px, last.z - this.pz) > 10) {
        this.saveState.trail.push({ x: Math.round(this.px), z: Math.round(this.pz) });
        if (this.saveState.trail.length > 350) this.saveState.trail.shift();
      }
    }

    this.autosaveTimer -= dt;
    if (this.autosaveTimer <= 0) {
      this.autosaveTimer = 30;
      saveGameToStorage(this.exportSaveData());
    }

    // 11. Throttled HUD snapshot emission (<= 10Hz)
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.1) {
      this.hudEmitTimer = 0;
      this.emitHudSnapshot(camPose.eyelidClose, currentSample.biome, insideCabin);
    }
  }

  private processFishingTickResult(res: ReturnType<FishingController['step']>): void {
    const lang = this.settings.gameplay.language;
    if (res.castPlop) {
      this.audio.playFishingSfx('plop');
    }
    if (res.biteStarted) {
      this.audio.playFishingSfx('bite');
    }
    if (res.reelTick) {
      this.audio.playFishingSfx('reel');
    }
    if (res.escaped) {
      if (this.phase === 'fishing') {
        this.phase = 'exploring';
      }
      this.showNotification(
        t(lang, 'انفلتت السمكة! حاول الصيد مجدداً.', 'The fish slipped off the hook! Cast again.'),
        3.2,
      );
    }
    if (res.caught) {
      this.audio.playFishingSfx('catch');
      this.saveState.inventory = addItemToInventory(this.saveState.inventory, res.caught, 1);
      if (res.caught === 'vortex_fish') {
        this.saveState.questProgress.vortexFishCaught = true;
        this.showNotification(
          t(
            lang,
            'اصطدت سمكة الدوامة النادرة! عُد إلى الكوخ، افتح الثلاجة وضعها بالداخل.',
            'Caught the rare Vortex Fish! Return to the cabin, open the fridge, and store it.',
          ),
          5.5,
        );
      } else {
        this.showNotification(
          t(
            lang,
            'اصطدت سمكة ساحلية. اقترب أكثر من الدوامة لاصطياد سمكة الدوامة.',
            'Caught a Silver Coastal Bass. Row closer to the Vortex for the Vortex Fish.',
          ),
          4.2,
        );
      }
      if (this.phase === 'fishing') {
        this.phase = 'exploring';
      }
      this.saveNowQuiet();
    }
  }

  private exitBoat(): void {
    if (this.phase !== 'boating') return;
    this.oceanBoat.boat.occupied = false;
    this.oceanBoat.boat.speed = 0;
    this.fishingCtrl.cancel();
    const spot = this.oceanBoat.getDisembarkSpot();
    this.px = spot.x;
    this.py = spot.y;
    this.pz = spot.z;
    this.vy = 0;
    this.isGrounded = true;
    this.phase = 'exploring';
    this.audio.playRowingSplash();
    this.emitHudSnapshot();
  }

  private updatePlayerMovement(
    dt: number,
    cabinCenter: { x: number; z: number },
  ): { speed: number; sprinting: boolean } {
    const worldId = this.saveState.currentWorldId;
    const keyForward =
      (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp') ? 1 : 0) -
      (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown') ? 1 : 0);
    const keyStrafe =
      (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight') ? 1 : 0) -
      (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft') ? 1 : 0);

    let forwardInput = THREE.MathUtils.clamp(keyForward + this.virtualMoveY, -1, 1);
    let strafeInput = THREE.MathUtils.clamp(keyStrafe + this.virtualMoveX, -1, 1);
    const inputMag = Math.hypot(forwardInput, strafeInput);
    if (inputMag > 1) {
      forwardInput /= inputMag;
      strafeInput /= inputMag;
    }

    const moving = inputMag > 0.05;
    const rawSprintKey =
      (this.keysHeld.has('ShiftLeft') ||
        this.keysHeld.has('ShiftRight') ||
        this.virtualSprint) &&
      forwardInput > 0.15;

    const sprintingRequested = rawSprintKey && !this.holdingMap;

    if (this.isGrounded) {
      this.coyoteTimer = 0.1;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }
    if (this.keysJustPressed.has('Space') || this.virtualJumpQueued) {
      this.jumpBufferTimer = 0.12;
      this.virtualJumpQueued = false;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    let jumpedThisFrame = false;
    if (
      this.jumpBufferTimer > 0 &&
      this.coyoteTimer > 0 &&
      !this.holdingMap &&
      this.staminaCtrl.canJump()
    ) {
      this.vy = 5.4;
      this.isGrounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      jumpedThisFrame = true;
      this.audio.playJump();
    }

    const slope = moving
      ? getTerrainSlope(this.px, this.pz, this.saveState.seed, worldId)
      : 0;
    const stState = this.staminaCtrl.step({
      dt,
      moving,
      sprintingRequested,
      crouching: this.isCrouching,
      slope,
      jumpedThisFrame,
    });
    this.breathingState = stState.breathingState;
    this.isExhausted = stState.exhausted;

    this.audio.updateBreathingAudio(
      stState.breathingState,
      stState.breathingIntensity,
      stState.breathingIntervalSec,
    );

    const actuallySprinting =
      sprintingRequested && moving && !this.isCrouching && this.staminaCtrl.canSprint();

    const baseSpeed = this.isCrouching
      ? 2.2
      : actuallySprinting
        ? 6.6
        : this.holdingMap
          ? 2.85
          : 3.9;
    let horizSpeed = 0;

    if (moving) {
      _vForward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
      _vRight.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();
      const moveX = _vForward.x * forwardInput + _vRight.x * strafeInput;
      const moveZ = _vForward.z * forwardInput + _vRight.z * strafeInput;
      const len = Math.hypot(moveX, moveZ) || 1;
      const analogScale = Math.min(1, inputMag);

      const curSample = sampleTerrain(
        this.px,
        this.pz,
        this.saveState.seed,
        cabinCenter,
        worldId,
      );
      const onDock = this.landmarks.getWalkableHeightAt(this.px, this.pz) !== null;
      const waterDrag = !onDock && curSample.height < WATER_LEVEL ? 0.62 : 1.0;
      const step = baseSpeed * analogScale * waterDrag * dt;

      const tryX = this.px + (moveX / len) * step;
      const tryZ = this.pz + (moveZ / len) * step;

      if (!this.collidesWithWorld(tryX, this.py, this.pz)) {
        this.px = tryX;
      }
      if (!this.collidesWithWorld(this.px, this.py, tryZ)) {
        this.pz = tryZ;
      }
      horizSpeed = baseSpeed * analogScale * waterDrag;
    }

    this.vy -= 15.5 * dt;
    this.py += this.vy * dt;

    // Terrain + Cabin + Landmark Dock/Boardwalk floor elevation
    const ground = sampleTerrain(
      this.px,
      this.pz,
      this.saveState.seed,
      cabinCenter,
      worldId,
    );
    let floorY = Math.max(WATER_LEVEL - 0.5, ground.height);
    const cabinFloorY = this.cabin.getWalkableFloorY(this.px, this.pz);
    if (cabinFloorY !== null && cabinFloorY - this.py <= 0.45) {
      floorY = Math.max(floorY, cabinFloorY);
    }
    const landmarkFloorY = this.landmarks.getWalkableHeightAt(this.px, this.pz);
    if (landmarkFloorY !== null && landmarkFloorY - this.py <= 0.65) {
      floorY = Math.max(floorY, landmarkFloorY);
    }

    const insideCabin = this.cabin.isPointInside(this.px, this.pz);

    if (this.py <= floorY) {
      if (!this.isGrounded && this.vy < -3.2) {
        this.justLandedTimer = 0.24;
        this.audio.playLanding(
          insideCabin || cabinFloorY !== null || landmarkFloorY !== null
            ? 'wood'
            : ground.surface,
          insideCabin,
        );
      }
      this.py = floorY;
      this.vy = 0;
      this.isGrounded = true;
    } else {
      this.isGrounded = false;
    }

    if (this.justLandedTimer > 0) {
      this.justLandedTimer = Math.max(0, this.justLandedTimer - dt);
    }

    return { speed: horizSpeed, sprinting: actuallySprinting };
  }

  private collidesWithWorld(wx: number, wy: number, wz: number): boolean {
    if (this.cabin.collidesLocal(wx, wy, wz, 0.34, 1.55)) {
      return true;
    }
    const trees = this.chunkManager.getTreePositionsNear(wx, wz, 2.0);
    for (const tp of trees) {
      if (Math.hypot(wx - tp.x, wz - tp.z) < 0.54) {
        return true;
      }
    }
    return false;
  }

  private updateInteractionRaycast(): void {
    const lang = this.settings.gameplay.language;
    if (this.phase === 'boating') {
      this.currentTarget = {
        kind: 'boat',
        id: 'rowboat',
        label: lang === 'ar' ? 'النزول من القارب' : 'Disembark Rowboat',
        verb: lang === 'ar' ? 'خروج' : 'Exit',
      };
      return;
    }
    if (this.phase === 'fridge_peek') {
      _vRayOrigin.copy(this.camera.position);
      this.camera.getWorldDirection(_vRayDir);
      this.raycaster.set(_vRayOrigin, _vRayDir);
      this.raycaster.near = 0.08;
      this.raycaster.far = 2.2;

      const fridgeInteractables = this.cabin.interactables.filter(
        (i) =>
          (i.id === 'fridge_water' ||
            i.id === 'fridge_can' ||
            i.id === 'fridge_apple' ||
            i.id === 'fridge_fish_slot') &&
          i.mesh.visible &&
          (i.mesh.parent ? i.mesh.parent.visible : true),
      );
      const hits = this.raycaster.intersectObjects(
        fridgeInteractables.map((i) => i.mesh),
        true,
      );
      if (hits.length > 0) {
        const hitObj = hits[0].object;
        const found = fridgeInteractables.find(
          (item) =>
            item.mesh === hitObj ||
            item.mesh.children.includes(hitObj) ||
            hitObj.parent === item.mesh,
        );
        if (found) {
          this.currentTarget = {
            kind: 'cabin',
            id: found.id,
            label: lang === 'ar' ? found.labelAr : found.labelEn,
            verb: lang === 'ar' ? found.verbAr : found.verbEn,
            cabinInteractable: found,
          };
          return;
        }
      }
      this.currentTarget = null;
      return;
    }

    if (this.phase !== 'exploring') {
      this.currentTarget = null;
      return;
    }

    _vRayOrigin.copy(this.camera.position);
    this.camera.getWorldDirection(_vRayDir);
    this.raycaster.set(_vRayOrigin, _vRayDir);
    this.raycaster.near = 0.1;
    this.raycaster.far = 4.0;

    // 1. Cabin interactables (ignore interior fridge shelf items unless in fridge_peek)
    const cabinItems = this.cabin.interactables.filter(
      (i) =>
        i.id !== 'fridge_water' &&
        i.id !== 'fridge_can' &&
        i.id !== 'fridge_apple' &&
        i.id !== 'fridge_fish_slot',
    );
    const cabinMeshes = cabinItems.map((i) => i.mesh);
    const cabinHits = this.raycaster.intersectObjects(cabinMeshes, true);
    if (cabinHits.length > 0) {
      const hitObj = cabinHits[0].object;
      const found = cabinItems.find(
        (item) =>
          item.mesh === hitObj ||
          item.mesh.children.includes(hitObj) ||
          hitObj.parent === item.mesh,
      );
      if (found) {
        this.currentTarget = {
          kind: 'cabin',
          id: found.id,
          label: lang === 'ar' ? found.labelAr : found.labelEn,
          verb: lang === 'ar' ? found.verbAr : found.verbEn,
          cabinInteractable: found,
        };
        return;
      }
    }

    // 2. World Landmarks (Rod on pier, Crystal, Shards, Shrine, Relic, Chest, Monoliths)
    if (this.landmarks.interactables.length > 0) {
      const lmMeshes = this.landmarks.interactables.map((i) => i.mesh);
      const lmHits = this.raycaster.intersectObjects(lmMeshes, true);
      if (lmHits.length > 0) {
        const hitObj = lmHits[0].object;
        const found = this.landmarks.interactables.find(
          (item) =>
            item.mesh === hitObj ||
            item.mesh.children.includes(hitObj) ||
            hitObj.parent === item.mesh,
        );
        if (found) {
          this.currentTarget = {
            kind: 'landmark',
            id: found.id,
            label: lang === 'ar' ? found.labelAr : found.labelEn,
            verb: lang === 'ar' ? found.verbAr : found.verbEn,
            landmarkInteractable: found,
          };
          return;
        }
      }
    }

    // 3. Rowboat Boarding
    if (this.oceanBoat.isNearBoat(this.px, this.pz, 3.8)) {
      this.currentTarget = {
        kind: 'boat',
        id: 'rowboat',
        label: lang === 'ar' ? 'القارب الخشبي' : 'Wooden Rowboat',
        verb: lang === 'ar' ? 'ركوب' : 'Board',
      };
      return;
    }

    // 4. Chunk world pickups
    const worldItems = this.chunkManager.getActiveInteractables();
    const worldMeshes = worldItems.map((i) => i.mesh);
    const worldHits = this.raycaster.intersectObjects(worldMeshes, true);
    if (worldHits.length > 0) {
      const hitObj = worldHits[0].object;
      const found = worldItems.find(
        (item) =>
          item.mesh === hitObj ||
          item.mesh.children.includes(hitObj) ||
          hitObj.parent === item.mesh,
      );
      if (found) {
        this.currentTarget = {
          kind: 'world',
          id: found.id,
          label: lang === 'ar' ? found.labelAr : found.labelEn,
          verb: lang === 'ar' ? 'التقاط' : 'Pick up',
          worldInteractable: found,
        };
        return;
      }
    }

    this.currentTarget = null;
  }

  private handleInteract(): void {
    const lang = this.settings.gameplay.language;

    if (this.phase === 'fridge_peek') {
      if (!this.currentTarget) {
        this.updateInteractionRaycast();
      }
      const ci = this.currentTarget?.cabinInteractable;
      if (!ci) return;

      if (ci.id === 'cabin_fridge') {
        this.exitFridgePeek();
        return;
      }
      if (ci.id === 'fridge_water') {
        this.cabin.fridgeWaterAvailable = false;
        this.staminaCtrl.reset(Math.min(100, this.staminaCtrl.stamina + 30));
        this.audio.playCabinInteraction('faucet');
        this.showNotification(
          t(lang, 'شربت ماءً بارداً — انتعشت طاقتك.', 'Drank chilled water — stamina refreshed.'),
          3.2,
        );
        this.currentTarget = null;
        this.emitHudSnapshot();
        return;
      }
      if (ci.id === 'fridge_can') {
        this.cabin.fridgeCanAvailable = false;
        this.staminaCtrl.reset(Math.min(100, this.staminaCtrl.stamina + 40));
        this.audio.playCabinInteraction('pickup');
        this.showNotification(
          t(lang, 'تناولت طعاماً محفوظاً (+40 لياقة).', 'Ate preserved rations (+40 stamina).'),
          3.2,
        );
        this.currentTarget = null;
        this.emitHudSnapshot();
        return;
      }
      if (ci.id === 'fridge_apple') {
        this.cabin.fridgeAppleAvailable = false;
        this.staminaCtrl.reset(Math.min(100, this.staminaCtrl.stamina + 25));
        this.audio.playCabinInteraction('pickup');
        this.showNotification(
          t(lang, 'أكلت تفاحة طازجة (+25 لياقة).', 'Ate a crisp apple (+25 stamina).'),
          3.0,
        );
        this.currentTarget = null;
        this.emitHudSnapshot();
        return;
      }
      if (ci.id === 'fridge_fish_slot') {
        if (!this.storeVortexFishInFridge()) {
          this.showNotification(
            this.saveState.fridge.hasVortexFish
              ? t(
                  lang,
                  'سمكة الدوامة محفوظة بالداخل. اضغط Shift لإغلاق الثلاجة بإحكام.',
                  'The Vortex Fish is chilled inside. Press Shift to close the door firmly.',
                )
              : t(
                  lang,
                  'رف تبريد لحفظ الأسماك. اصطد سمكة الدوامة وأحضرها إلى هنا.',
                  'Chilled storage tray. Catch the Vortex Fish and bring it here.',
                ),
            3.5,
          );
        }
        return;
      }
      return;
    }

    if (this.phase === 'sitting') {
      this.phase = 'exploring';
      return;
    }
    if (this.phase === 'boating') {
      this.exitBoat();
      return;
    }
    if (!this.currentTarget) {
      this.updateInteractionRaycast();
    }
    if (!this.currentTarget || this.phase !== 'exploring') return;

    if (this.currentTarget.kind === 'boat') {
      this.oceanBoat.boat.occupied = true;
      this.phase = 'boating';
      this.holdingMap = false;
      this.mapZoomed = false;
      this.isCrouching = false;
      this.px = this.oceanBoat.boat.x;
      this.py = this.oceanBoat.boat.y + 0.36;
      this.pz = this.oceanBoat.boat.z;
      this.yaw = this.oceanBoat.boat.yaw;
      this.audio.playRowingSplash();
      this.showNotification(
        t(
          lang,
          'ركبت القارب! استخدم W/S/A/D للتجديف، G للصيد، و E للنزول.',
          'Boarded the boat! Use W/S/A/D to row, G to fish, and E to disembark.',
        ),
        4.5,
      );
      this.emitHudSnapshot();
      return;
    }

    if (this.currentTarget.kind === 'landmark' && this.currentTarget.landmarkInteractable) {
      this.executeLandmarkAction(this.currentTarget.landmarkInteractable);
      return;
    }

    if (this.currentTarget.kind === 'cabin' && this.currentTarget.cabinInteractable) {
      const ci = this.currentTarget.cabinInteractable;
      if (ci.id === 'cabin_bed') {
        const evalRes = evaluateBedSleepAction(
          this.saveState.currentWorldId,
          this.saveState.timeOfDay,
          this.saveState.questProgress,
          this.saveState.fridge,
        );
        this.activeBedPlan = computeBedSleepPlan(
          this.cabin.getBedDescriptor(),
          this.px,
          this.pz,
        );

        if (evalRes.reason === 'daytime_rest') {
          this.phase = 'resting_bed';
          this.restingBedTimer = 0;
          this.holdingMap = false;
          this.holdingRod = false;
          this.showNotification(t(lang, evalRes.hintAr, evalRes.hintEn), 4.8);
          return;
        }
        if (!evalRes.allowed) {
          this.activeBedPlan = null;
          this.audio.playCabinInteraction('chair');
          this.showNotification(t(lang, evalRes.hintAr, evalRes.hintEn), 4.8);
          return;
        }

        this.phase = 'sleeping_cinematic';
        this.sleepingTimer = 0;
        this.sleepShiftedThisCycle = false;
        this.holdingMap = false;
        this.holdingRod = false;
        this.mapZoomed = false;
        this.audio.playSleepWhispers();
        return;
      }

      if (ci.id === 'cabin_chair') {
        this.audio.playCabinInteraction('chair');
        const chair = this.cabin.getChairWorldTransform();
        this.yaw = chair.yaw;
        this.prevYaw = chair.yaw;
        this.phase = 'sitting';
        return;
      }

      if (ci.id === 'cabin_fridge') {
        this.phase = 'fridge_peek';
        this.holdingMap = false;
        this.holdingRod = false;
        this.mapZoomed = false;
        this.isCrouching = false;
        this.saveState.fridge.isOpen = true;
        this.cabin.syncVisualState(
          this.saveState.fridge,
          this.saveState.questProgress,
          this.saveState.completedWorlds,
        );
        this.audio.playFridgeDoorSfx(true);
        const peek = this.cabin.getFridgePeekPose();
        this.px = peek.x;
        this.py = peek.y;
        this.pz = peek.z;
        this.yaw = peek.yaw;
        this.prevYaw = peek.yaw;
        this.fridgePeekBaseYaw = peek.yaw;
        this.pitch = -0.18;
        this.currentTarget = null;
        this.showNotification(
          t(
            lang,
            'تصفح الرفوف بـ E، واضغط Shift لإغلاق الثلاجة.',
            'Aim and press E on items inside, or press Shift to close the fridge.',
          ),
          4.0,
        );
        this.emitHudSnapshot();
        return;
      }

      if (ci.id === 'cabin_notebook') {
        this.audio.playPaperRustle();
        this.callbacks.onOpenNotebook();
        return;
      }

      this.phase = 'interact_anim';
      this.interactTimer = 0;
      this.interactTriggered = false;
      this.pendingCabinItem = ci;
      return;
    }

    const wi = this.currentTarget.worldInteractable;
    if (!wi) return;
    this.phase = 'pickup_anim';
    this.pickupTimer = 0;
    this.pickupTriggered = false;
    this.pendingWorldItem = wi;
  }

  private executeCabinAction(ci: CabinInteractable): void {
    const lang = this.settings.gameplay.language;
    const id = ci.id;
    let soundKind: CabinInteractionSoundKind = 'door';

    if (id === 'cabin_door') {
      this.cabin.doorOpen = !this.cabin.doorOpen;
      this.audio.playDoorCreak(this.cabin.doorOpen, 'heavy');
      return;
    } else if (id === 'cabin_bath_door') {
      this.cabin.bathDoorOpen = !this.cabin.bathDoorOpen;
      this.audio.playDoorCreak(this.cabin.bathDoorOpen, 'light');
      return;
    } else if (id === 'cabin_lantern') {
      this.cabin.lanternOn = !this.cabin.lanternOn;
      soundKind = 'stove';
    } else if (id === 'cabin_drawer') {
      this.cabin.drawerOpen = !this.cabin.drawerOpen;
      soundKind = 'drawer';
      if (this.cabin.drawerOpen && !this.saveState.discoveredClues.includes('strange_key')) {
        this.saveState.discoveredClues.push('strange_key');
        this.saveState.inventory = addItemToInventory(
          this.saveState.inventory,
          'strange_key',
          1,
        );
        this.saveState.inventory = addItemToInventory(
          this.saveState.inventory,
          'pocket_lantern',
          1,
        );
        this.showNotification(
          t(
            lang,
            'وجدت داخل الدرج مفتاحاً حديدياً منقوشاً وفانوساً نُحاسياً!',
            'Inside the drawer you found an engraved iron key and a brass pocket lantern!',
          ),
          4.5,
        );
      }
    } else if (id === 'cabin_wardrobe') {
      this.cabin.wardrobeOpen = !this.cabin.wardrobeOpen;
      soundKind = 'wardrobe';
      this.audio.playCabinInteraction(soundKind, this.cabin.wardrobeOpen);
      return;
    } else if (id === 'cabin_chest') {
      this.cabin.chestOpen = !this.cabin.chestOpen;
      soundKind = 'chest';
    } else if (id === 'cabin_curtains') {
      this.cabin.curtainsClosed = !this.cabin.curtainsClosed;
      soundKind = 'curtain';
    } else if (id === 'cabin_stove') {
      this.cabin.stoveOn = !this.cabin.stoveOn;
      soundKind = 'stove';
      this.showNotification(
        this.cabin.stoveOn
          ? t(lang, 'أوقدت موقد المطبخ.', 'Lit the kitchen stove.')
          : t(lang, 'أطفأت موقد المطبخ.', 'Extinguished the kitchen stove.'),
        2.5,
      );
    } else if (id === 'cabin_faucet') {
      this.cabin.faucetOn = !this.cabin.faucetOn;
      soundKind = 'faucet';
    } else if (id === 'cabin_bath_faucet') {
      this.cabin.bathFaucetOn = !this.cabin.bathFaucetOn;
      soundKind = 'faucet';
    } else if (id === 'cabin_toilet_lid') {
      this.cabin.toiletLidOpen = !this.cabin.toiletLidOpen;
      soundKind = 'toilet_lid';
      this.audio.playCabinInteraction(soundKind, this.cabin.toiletLidOpen);
      return;
    } else if (id === 'cabin_clock') {
      soundKind = 'clock';
      this.showNotification(
        t(
          lang,
          'ساعة الحائط تدق بثبات... رغم أن لا أحد يبدل بطاريتها أو يملؤها.',
          'The wall clock keeps ticking steadily... though no one winds it.',
        ),
        4.0,
      );
    } else if (id === 'cabin_mirror') {
      soundKind = 'mirror';
      this.showNotification(
        t(
          lang,
          'تحدّق في المرآة... الملامح أمامك هي ملامحك، لكن شيئاً في العينين لا يخص هذا اليوم.',
          'You gaze into the mirror... the face is yours, yet something behind your eyes belongs to another night.',
        ),
        4.5,
      );
    } else if (id === 'cabin_corkboard') {
      soundKind = 'corkboard';
      this.showNotification(
        t(
          lang,
          'خرائط مشطوبة وصورة قديمة لشخصين يقفان أمام هذا الكوخ... متى التُقطت هذه الصورة؟',
          'Crossed-out maps and a faded sepia photo of two people standing outside this cabin... when was this taken?',
        ),
        4.8,
      );
    } else if (id === 'cabin_ledger') {
      this.cabin.ledgerTaken = true;
      this.saveState.questProgress.plainsLedgerRead = true;
      this.audio.playPaperRustle();
      this.collectNoteClue('note_cabin_ledger');
      this.saveNowQuiet();
      return;
    } else if (id === 'cabin_hearth_pedestal') {
      if (
        this.saveState.currentWorldId === 'frozen_valley' &&
        this.saveState.questProgress.frozenCrystalCollected &&
        !this.saveState.questProgress.frozenHearthPlaced
      ) {
        this.saveState.questProgress.frozenHearthPlaced = true;
        this.saveState.inventory = removeItemFromInventory(
          this.saveState.inventory,
          'glacial_crystal',
          1,
        );
        this.cabin.syncVisualState(
          this.saveState.fridge,
          this.saveState.questProgress,
          this.saveState.completedWorlds,
        );
        this.audio.playFishingSfx('catch');
        this.showNotification(
          t(
            lang,
            'تم تثبيت بلورة النواة الجليدية! الموقد مستقر ويمكنك النوم ليلاً.',
            'Glacial Core Crystal placed! The hearth is stabilized for tonight’s sleep.',
          ),
          4.5,
        );
        this.saveNowQuiet();
        return;
      }
      this.showNotification(
        t(
          lang,
          'قاعدة حجرية بجانب الموقد لحفظ بلورة النواة الجليدية.',
          'A stone pedestal beside the hearth crafted for a Glacial Core Crystal.',
        ),
        3.2,
      );
      soundKind = 'clock';
    } else if (id === 'cabin_astrolabe_spot') {
      if (
        this.saveState.currentWorldId === 'desert_silence' &&
        this.saveState.questProgress.desertRelicCollected &&
        !this.saveState.questProgress.desertDeskCalibrated
      ) {
        this.saveState.questProgress.desertDeskCalibrated = true;
        this.cabin.syncVisualState(
          this.saveState.fridge,
          this.saveState.questProgress,
          this.saveState.completedWorlds,
        );
        this.audio.playFishingSfx('catch');
        this.showNotification(
          t(
            lang,
            'تمت معايرة الإسطرلاب الرملي على طاولة الكوخ!',
            'Calibrated the Desert Astrolabe on the cabin study desk!',
          ),
          4.5,
        );
        this.saveNowQuiet();
        return;
      }
      this.showNotification(
        t(
          lang,
          'قاعدة معايرة فلكية على طاولة الدراسة.',
          'A brass calibration ring mounted on the study desk.',
        ),
        3.2,
      );
      soundKind = 'clock';
    }

    this.audio.playCabinInteraction(soundKind);
  }

  private executeLandmarkAction(lm: LandmarkInteractable): void {
    const lang = this.settings.gameplay.language;
    const id = lm.id;
    const cabinCenter = {
      x: this.cabin.group.position.x,
      z: this.cabin.group.position.z,
    };

    if (id === 'fishing_rod_pickup') {
      this.saveState.hasFishingRod = true;
      this.saveState.questProgress.vortexFishingRodTaken = true;
      this.saveState.inventory = addItemToInventory(this.saveState.inventory, 'fishing_rod', 1);
      this.holdingRod = true;
      this.holdingMap = false;
      this.audio.playCabinInteraction('pickup');
      this.showNotification(
        t(
          lang,
          'حصلت على صنارة الصيد! اركب القارب بجانب الرصيف وجدّف نحو الدوامة.',
          'Collected the Fishing Rod! Board the rowboat beside the dock and row toward the Vortex.',
        ),
        5.0,
      );
    } else if (id === 'frozen_crystal') {
      this.saveState.questProgress.frozenCrystalCollected = true;
      this.saveState.inventory = addItemToInventory(
        this.saveState.inventory,
        'glacial_crystal',
        1,
      );
      this.audio.playFishingSfx('catch');
      this.showNotification(
        t(
          lang,
          'استخرجت بلورة النواة الجليدية! أعدها إلى قاعدة موقد الكوخ.',
          'Collected the Glacial Core Crystal! Return and place it at the cabin hearth.',
        ),
        5.0,
      );
    } else if (id === 'forest_shard_1' || id === 'forest_shard_2' || id === 'forest_shard_3') {
      const num = id === 'forest_shard_1' ? 1 : id === 'forest_shard_2' ? 2 : 3;
      const itemKey = `key_shard_${num}`;
      if (!this.saveState.inventory.some((i) => i.id === itemKey)) {
        this.saveState.inventory = addItemToInventory(this.saveState.inventory, itemKey, 1);
        this.saveState.questProgress.forestKeyShards = Math.min(
          3,
          this.saveState.questProgress.forestKeyShards + 1,
        );
      }
      this.audio.playCabinInteraction('pickup');
      this.showNotification(
        t(
          lang,
          `عُثر على شظية المفتاح (${this.saveState.questProgress.forestKeyShards}/3).`,
          `Recovered Key Shard (${this.saveState.questProgress.forestKeyShards}/3).`,
        ),
        4.0,
      );
    } else if (id === 'forest_shrine') {
      if (this.saveState.questProgress.forestKeyShards < 3) {
        this.showNotification(
          t(
            lang,
            `المزار مغلق! تحتاج إلى جمع 3 شظايا مفتاح (${this.saveState.questProgress.forestKeyShards}/3).`,
            `Shrine is sealed! Gather all 3 Key Shards (${this.saveState.questProgress.forestKeyShards}/3).`,
          ),
          4.2,
        );
        return;
      }
      this.saveState.questProgress.forestShrineUnlocked = true;
      this.audio.playFishingSfx('catch');
      this.showNotification(
        t(
          lang,
          'انفتح المزار الحجري! عد إلى الكوخ ونم عند حلول الليل.',
          'The Forest Shrine unlocked! Return to the cabin and sleep at night.',
        ),
        4.8,
      );
    } else if (id === 'desert_relic') {
      this.saveState.questProgress.desertOasisReached = true;
      this.saveState.questProgress.desertRelicCollected = true;
      this.saveState.inventory = addItemToInventory(this.saveState.inventory, 'oasis_flask', 1);
      this.saveState.inventory = addItemToInventory(
        this.saveState.inventory,
        'desert_astrolabe',
        1,
      );
      this.audio.playFishingSfx('catch');
      this.showNotification(
        t(
          lang,
          'حصلت على قارورة الواحة وقطعة الإسطرلاب! عايره على طاولة الكوخ.',
          'Collected the Oasis Flask and Astrolabe Fragment! Calibrate it on the cabin desk.',
        ),
        5.0,
      );
    } else if (id === 'sunken_chest') {
      this.saveState.questProgress.sunkenChestRecovered = true;
      this.saveState.questProgress.sunkenLetterRead = true;
      this.saveState.inventory = addItemToInventory(
        this.saveState.inventory,
        'sunken_chest_artifact',
        1,
      );
      this.saveState.inventory = addItemToInventory(this.saveState.inventory, 'sunken_letter', 1);
      this.audio.playCabinInteraction('chest');
      this.collectNoteClue('note_sunken_letter');
    } else if (
      id === 'meadow_monolith_1' ||
      id === 'meadow_monolith_2' ||
      id === 'meadow_monolith_3'
    ) {
      this.saveState.questProgress.meadowMonolithsActivated = Math.min(
        3,
        this.saveState.questProgress.meadowMonolithsActivated + 1,
      );
      this.audio.playFishingSfx('catch');
      this.showNotification(
        t(
          lang,
          `تم تفعيل عمود الرصد (${this.saveState.questProgress.meadowMonolithsActivated}/3).`,
          `Survey Monolith activated (${this.saveState.questProgress.meadowMonolithsActivated}/3).`,
        ),
        4.2,
      );
    }

    this.landmarks.buildForWorld(
      this.saveState.currentWorldId,
      cabinCenter,
      this.saveState.questProgress,
    );
    this.saveNowQuiet();
    this.emitHudSnapshot();
  }

  private executeWorldPickup(wi: WorldInteractable): void {
    const lang = this.settings.gameplay.language;

    this.chunkManager.markCollected(wi.chunkKey, wi.id);
    if (!this.saveState.chunkStates[wi.chunkKey]) {
      this.saveState.chunkStates[wi.chunkKey] = { collectedIds: [] };
    }
    this.saveState.chunkStates[wi.chunkKey].collectedIds.push(wi.id);
    this.audio.playPaperRustle();

    if (wi.type === 'first_map') {
      this.saveState.hasMap = true;
      this.saveState.questProgress.plainsMapFound = true;
      this.saveState.inventory = addItemToInventory(
        this.saveState.inventory,
        'old_map',
        1,
      );
      this.saveState.storyStage = Math.max(this.saveState.storyStage, 1);
      if (!this.saveState.discoveredClues.includes('note_first_map')) {
        this.saveState.discoveredClues.push('note_first_map');
      }
      this.holdingMap = true;
      this.mapZoomed = false;
      this.showNotification(
        t(
          lang,
          'التقطت الخريطة الورقية! اضغط (M) لإخفائها أو إظهارها و(F) للتقريب.',
          'Picked up the folded map! Press (M) to toggle it and (F) to inspect closely.',
        ),
        5.5,
      );
    } else if (wi.noteId) {
      this.collectNoteClue(wi.noteId);
    }
    this.saveNowQuiet();
  }

  private collectNoteClue(noteId: string): void {
    if (!this.saveState.discoveredClues.includes(noteId)) {
      this.saveState.discoveredClues.push(noteId);
      const catalogKey = noteId === 'note_sunken_letter' ? 'sunken_letter' : noteId;
      this.saveState.inventory = addItemToInventory(
        this.saveState.inventory,
        catalogKey,
        1,
      );
    }
    const note = STORY_NOTES[noteId];
    if (note) {
      this.saveState.storyStage = Math.max(this.saveState.storyStage, note.clueOrder);
      this.callbacks.onOpenNote(noteId);
    }
  }

  private performMovingHouseShift(): void {
    const prevWorldId = this.saveState.currentWorldId;
    if (!this.saveState.completedWorlds.includes(prevWorldId)) {
      this.saveState.completedWorlds.push(prevWorldId);
    }

    const nextWorldId = getNextWorldId(prevWorldId);
    const def = WORLD_DEFS[nextWorldId];
    const nextShift = this.saveState.cabin.shiftCount + 1;

    if (!this.saveState.unlockedWorlds.includes(nextWorldId)) {
      this.saveState.unlockedWorlds.push(nextWorldId);
    }
    this.saveState.currentWorldId = nextWorldId;

    const off = def.layout.cabinOffset;
    const cabinCenter = { x: off.x, z: off.z };
    const terrain = sampleTerrain(off.x, off.z, this.saveState.seed, cabinCenter, nextWorldId);
    const cabinY = Math.max(WATER_LEVEL + 1.4, terrain.height);

    this.cabin.setPlacement(off.x, cabinY, off.z, off.yaw);
    this.cabin.syncVisualState(
      this.saveState.fridge,
      this.saveState.questProgress,
      this.saveState.completedWorlds,
    );

    this.chunkManager.setWorld(nextWorldId, cabinCenter);
    this.wildlife.setWorld(nextWorldId);
    this.oceanBoat.setWorld(nextWorldId);
    this.landmarks.buildForWorld(nextWorldId, cabinCenter, this.saveState.questProgress);

    this.saveState.cabin.shiftCount = nextShift;
    this.saveState.cabin.biomeAtLocation = def.defaultBiome;
    this.saveState.cabin.x = off.x;
    this.saveState.cabin.y = cabinY;
    this.saveState.cabin.z = off.z;
    this.saveState.cabin.yaw = off.yaw;
    this.saveState.cabin.history.push({
      shiftIndex: nextShift,
      worldId: nextWorldId,
      x: off.x,
      z: off.z,
      biome: def.defaultBiome,
      day: this.saveState.dayCount + 1,
    });

    const newBed = this.cabin.getBedDescriptor();
    const wakeRef = this.cabin.getBedWakeWorldTransform();
    this.activeBedPlan = computeBedSleepPlan(newBed, wakeRef.x, wakeRef.z);
    this.px = this.activeBedPlan.lieCenterX;
    this.py = this.activeBedPlan.lieCenterY;
    this.pz = this.activeBedPlan.lieCenterZ;
    this.yaw = this.activeBedPlan.lieHeadYaw;
    this.pitch = 0;

    this.saveState.dayCount += 1;
    this.saveState.timeOfDay = 6.75;
    this.saveState.weather = def.defaultWeather;
    this.saveState.season = def.defaultSeason;
    this.saveState.storyStage = Math.max(this.saveState.storyStage, def.index + 1);
    this.saveState.trail = [{ x: Math.round(off.x), z: Math.round(off.z) }];

    this.chunkManager.update(
      this.elapsed,
      this.px,
      this.pz,
      this.settings.graphics.viewDistance,
      this.settings.graphics.grassDensity,
      this.saveState.season,
      this.saveState.weather,
      0.35,
      0.85,
      0.52,
      true,
    );
  }

  private showNotification(text: string, duration = 4.0): void {
    this.notificationText = text;
    this.notificationTimer = duration;
  }

  private emitHudSnapshot(
    eyelidClose = 0,
    biome = this.saveState.cabin.biomeAtLocation,
    indoors = false,
  ): void {
    const worldId = this.saveState.currentWorldId;
    const lang = this.settings.gameplay.language;
    const s = sampleTerrain(
      this.px,
      this.pz,
      this.saveState.seed,
      { x: this.cabin.group.position.x, z: this.cabin.group.position.z },
      worldId,
    );
    const objStatus = getWorldObjectiveStatus(
      worldId,
      this.saveState.questProgress,
      this.saveState.fridge,
      lang,
    );

    const coldExposure =
      worldId === 'frozen_valley' && !indoors && !this.hasHeldLantern
        ? 0.72
        : this.saveState.season === 'winter' && !indoors
          ? 0.35
          : 0;
    const heatExposure =
      worldId === 'desert_silence' && !indoors && !isNightTimeForSleep(this.saveState.timeOfDay)
        ? 0.65
        : 0;

    this.callbacks.onHudUpdate({
      screen: this.screen,
      phase: this.phase,
      currentWorldId: worldId,
      worldTitle: objStatus.title,
      objectiveSummary: objStatus.summary,
      objectiveCompleted: objStatus.completed,
      timeOfDay: this.saveState.timeOfDay,
      timePeriod: getTimePeriod(this.saveState.timeOfDay),
      dayCount: this.saveState.dayCount,
      weather: this.saveState.weather,
      season: this.saveState.season,
      biome: s.biome ?? biome,
      stamina: Math.round(this.staminaCtrl.stamina),
      breathingState: this.breathingState,
      isExhausted: this.isExhausted,
      isSprinting:
        (this.keysHeld.has('ShiftLeft') ||
          this.keysHeld.has('ShiftRight') ||
          this.virtualSprint) &&
        this.staminaCtrl.canSprint() &&
        !this.holdingMap &&
        this.phase === 'exploring',
      isCrouching: this.isCrouching,
      hasMap: this.saveState.hasMap,
      hasFishingRod: this.saveState.hasFishingRod,
      holdingMap: this.holdingMap,
      holdingRod: this.holdingRod,
      mapZoomed: this.mapZoomed,
      indoors,
      onBoat: this.phase === 'boating',
      boatSpeed: Math.abs(this.oceanBoat.boat.speed),
      fishing: this.fishingCtrl.toHudState(lang),
      canSleepAtNight: isNightTimeForSleep(this.saveState.timeOfDay) && objStatus.completed,
      rainbowActive: this.rainbowActive,
      coldExposure,
      heatExposure,
      interactionPrompt: this.currentTarget?.label ?? null,
      interactionVerb: this.currentTarget?.verb ?? null,
      interactionKey: 'E',
      notificationText: this.notificationText,
      eyelidClose,
      pointerLocked: this.pointerLocked,
      fps: this.perfManager.currentFps,
      loadedChunks: this.chunkManager.getLoadedChunkCount(),
      storyStage: this.saveState.storyStage,
      discoveredCluesCount: this.saveState.discoveredClues.length,
      playerPos: { x: this.px, y: this.py, z: this.pz, yaw: this.yaw },
      cabinPos: {
        x: this.cabin.group.position.x,
        z: this.cabin.group.position.z,
        shiftCount: this.saveState.cabin.shiftCount,
      },
    });
  }

  public getSaveSnapshot(): SaveData {
    return this.exportSaveData();
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.cleanupListeners();
    if (typeof window !== 'undefined') {
      const w = window as unknown as { __cabinEngine?: GameEngine };
      if (w.__cabinEngine === this) delete w.__cabinEngine;
    }
    this.chunkManager.dispose();
    this.wildlife.dispose();
    this.oceanBoat.dispose();
    this.fishingVisual.dispose();
    this.landmarks.dispose();
    this.cabin.dispose();
    this.textures.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
