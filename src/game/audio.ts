import type {
  AudioSettings,
  BreathingState,
  SurfaceType,
  TimePeriod,
  WeatherType,
} from './types';

export type CabinInteractionSoundKind =
  | 'door'
  | 'fridge'
  | 'drawer'
  | 'wardrobe'
  | 'chest'
  | 'curtain'
  | 'faucet'
  | 'stove'
  | 'pickup'
  | 'chair'
  | 'clock'
  | 'mirror'
  | 'toilet_lid'
  | 'corkboard';

export class SpatialAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private riverPanner: PannerNode | null = null;
  private riverGain: GainNode | null = null;
  private hearthPanner: PannerNode | null = null;
  private hearthGain: GainNode | null = null;
  private vortexPanner: PannerNode | null = null;
  private vortexGain: GainNode | null = null;
  private oceanGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private initialized = false;
  private settings: AudioSettings;
  private lastBirdTime = 0;
  private lastCricketTime = 0;
  private lastMusicTime = 0;
  private lastFootstepTime = 0;
  private lastRowTime = 0;
  private lastClockTickSec = -1;

  // Non-overlapping Two-Phase Breathing State Machine
  private breathActiveUntil = 0;
  private nextBreathReadyAt = 0;

  constructor(settings: AudioSettings) {
    this.settings = settings;
  }

  public initOnGesture(): void {
    if (this.initialized || typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.ambientGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.ambientGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Shared velvety pink/brown noise buffer (3 seconds)
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 3;
      this.noiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.025;
        b1 = 0.985 * b1 + white * 0.03;
        b2 = 0.95 * b2 + white * 0.045;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.08) * 1.35));
      }

      // Wind loop
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = this.noiseBuffer;
      windSrc.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 320;
      this.windFilter.Q.value = 1.4;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.07;
      windSrc.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.ambientGain);
      windSrc.start();

      // Rain loop (outdoor crisp vs indoor wooden roof resonance)
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = this.noiseBuffer;
      rainSrc.loop = true;
      this.rainFilter = this.ctx.createBiquadFilter();
      this.rainFilter.type = 'bandpass';
      this.rainFilter.frequency.value = 1750;
      this.rainFilter.Q.value = 0.65;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainSrc.connect(this.rainFilter);
      this.rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.ambientGain);
      rainSrc.start();

      // Spatial river loop
      const riverSrc = this.ctx.createBufferSource();
      riverSrc.buffer = this.noiseBuffer;
      riverSrc.loop = true;
      const riverFilter = this.ctx.createBiquadFilter();
      riverFilter.type = 'bandpass';
      riverFilter.frequency.value = 680;
      riverFilter.Q.value = 0.7;
      this.riverGain = this.ctx.createGain();
      this.riverGain.gain.value = 0;
      this.riverPanner = this.ctx.createPanner();
      this.riverPanner.panningModel = 'HRTF';
      this.riverPanner.distanceModel = 'inverse';
      this.riverPanner.refDistance = 4;
      this.riverPanner.maxDistance = 48;
      riverSrc.connect(riverFilter);
      riverFilter.connect(this.riverGain);
      this.riverGain.connect(this.riverPanner);
      this.riverPanner.connect(this.ambientGain);
      riverSrc.start();

      // Spatial hearth fireplace loop
      const hearthSrc = this.ctx.createBufferSource();
      hearthSrc.buffer = this.noiseBuffer;
      hearthSrc.loop = true;
      const hearthFilter = this.ctx.createBiquadFilter();
      hearthFilter.type = 'lowpass';
      hearthFilter.frequency.value = 390;
      this.hearthGain = this.ctx.createGain();
      this.hearthGain.gain.value = 0;
      this.hearthPanner = this.ctx.createPanner();
      this.hearthPanner.panningModel = 'HRTF';
      this.hearthPanner.distanceModel = 'inverse';
      this.hearthPanner.refDistance = 2.2;
      this.hearthPanner.maxDistance = 12;
      hearthSrc.connect(hearthFilter);
      hearthFilter.connect(this.hearthGain);
      this.hearthGain.connect(this.hearthPanner);
      this.hearthPanner.connect(this.ambientGain);
      hearthSrc.start();

      // Ocean surf loop (for Vortex Island & Sunken Coast)
      const oceanSrc = this.ctx.createBufferSource();
      oceanSrc.buffer = this.noiseBuffer;
      oceanSrc.loop = true;
      const oceanFilter = this.ctx.createBiquadFilter();
      oceanFilter.type = 'lowpass';
      oceanFilter.frequency.value = 520;
      this.oceanGain = this.ctx.createGain();
      this.oceanGain.gain.value = 0;
      oceanSrc.connect(oceanFilter);
      oceanFilter.connect(this.oceanGain);
      this.oceanGain.connect(this.ambientGain);
      oceanSrc.start();

      // Spatial Giant Vortex deep rumble
      const vortexSrc = this.ctx.createBufferSource();
      vortexSrc.buffer = this.noiseBuffer;
      vortexSrc.loop = true;
      const vortexFilter = this.ctx.createBiquadFilter();
      vortexFilter.type = 'lowpass';
      vortexFilter.frequency.value = 210;
      this.vortexGain = this.ctx.createGain();
      this.vortexGain.gain.value = 0;
      this.vortexPanner = this.ctx.createPanner();
      this.vortexPanner.panningModel = 'HRTF';
      this.vortexPanner.distanceModel = 'inverse';
      this.vortexPanner.refDistance = 14;
      this.vortexPanner.maxDistance = 135;
      vortexSrc.connect(vortexFilter);
      vortexFilter.connect(this.vortexGain);
      this.vortexGain.connect(this.vortexPanner);
      this.vortexPanner.connect(this.ambientGain);
      vortexSrc.start();

      this.initialized = true;
      this.applySettings(this.settings);
    } catch {
      // Audio blocked or unsupported
    }
  }

  public applySettings(settings: AudioSettings): void {
    this.settings = settings;
    if (!this.ctx || !this.masterGain || !this.ambientGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const master = settings.muted ? 0 : settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(master, now, 0.05);
    this.ambientGain.gain.setTargetAtTime(settings.ambientVolume, now, 0.08);
    this.sfxGain.gain.setTargetAtTime(settings.sfxVolume, now, 0.05);
  }

  public setPaused(paused: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = paused || this.settings.muted ? 0 : this.settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(target, now, 0.06);
  }

  public updateEnvironment(params: {
    nowSec: number;
    listenerX: number;
    listenerY: number;
    listenerZ: number;
    forwardX: number;
    forwardZ: number;
    weather: WeatherType;
    period: TimePeriod;
    windStrength: number;
    indoors: boolean;
    nearWaterDist: number;
    waterDirX: number;
    waterDirZ: number;
    oceanActive?: boolean;
    vortexPos?: { x: number; y: number; z: number } | null;
  }): void {
    if (!this.ctx || !this.initialized) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    const indoorMuffle = params.indoors ? 0.34 : 1.0;

    const listener = this.ctx.listener;
    if (listener.positionX) {
      listener.positionX.setValueAtTime(params.listenerX, now);
      listener.positionY.setValueAtTime(params.listenerY, now);
      listener.positionZ.setValueAtTime(params.listenerZ, now);
      listener.forwardX.setValueAtTime(params.forwardX, now);
      listener.forwardY.setValueAtTime(0, now);
      listener.forwardZ.setValueAtTime(params.forwardZ, now);
      listener.upX.setValueAtTime(0, now);
      listener.upY.setValueAtTime(1, now);
      listener.upZ.setValueAtTime(0, now);
    }

    if (this.windGain && this.windFilter) {
      const gust =
        0.8 + 0.35 * Math.sin(params.nowSec * 0.43) + 0.15 * Math.sin(params.nowSec * 1.1);
      const targetWind = (0.04 + params.windStrength * 0.15) * gust * indoorMuffle;
      this.windGain.gain.setTargetAtTime(targetWind, now, 0.25);
      this.windFilter.frequency.setTargetAtTime(
        params.indoors ? 185 : 270 + params.windStrength * 240 * gust,
        now,
        0.25,
      );
    }

    if (this.rainGain && this.rainFilter) {
      let targetRain = 0;
      if (params.weather === 'rain') targetRain = 0.13;
      else if (params.weather === 'heavy_rain' || params.weather === 'storm') targetRain = 0.28;
      this.rainFilter.frequency.setTargetAtTime(params.indoors ? 620 : 1750, now, 0.3);
      this.rainGain.gain.setTargetAtTime(
        targetRain * (params.indoors ? 0.54 : 1),
        now,
        0.4,
      );
    }

    if (this.riverGain && this.riverPanner) {
      const dist = Math.max(2, params.nearWaterDist);
      const active = dist < 44 ? Math.max(0, 1 - dist / 44) * 0.22 : 0;
      this.riverGain.gain.setTargetAtTime(active * indoorMuffle, now, 0.25);
      this.riverPanner.positionX.setValueAtTime(params.listenerX + params.waterDirX * dist, now);
      this.riverPanner.positionY.setValueAtTime(params.listenerY - 1, now);
      this.riverPanner.positionZ.setValueAtTime(params.listenerZ + params.waterDirZ * dist, now);
    }

    if (this.oceanGain) {
      const surfMod = 0.72 + 0.28 * Math.sin(params.nowSec * 0.45);
      const oceanTarget = params.oceanActive ? 0.14 * surfMod * indoorMuffle : 0;
      this.oceanGain.gain.setTargetAtTime(oceanTarget, now, 0.35);
    }

    if (this.vortexGain && this.vortexPanner) {
      if (params.vortexPos) {
        const dV = Math.hypot(
          params.listenerX - params.vortexPos.x,
          params.listenerZ - params.vortexPos.z,
        );
        const roar = dV < 130 ? Math.pow(Math.max(0, 1 - dV / 130), 1.35) * 0.42 : 0;
        this.vortexGain.gain.setTargetAtTime(roar * indoorMuffle, now, 0.25);
        this.vortexPanner.positionX.setValueAtTime(params.vortexPos.x, now);
        this.vortexPanner.positionY.setValueAtTime(params.vortexPos.y, now);
        this.vortexPanner.positionZ.setValueAtTime(params.vortexPos.z, now);
      } else {
        this.vortexGain.gain.setTargetAtTime(0, now, 0.3);
      }
    }

    const isDay =
      params.period === 'sunrise' ||
      params.period === 'morning' ||
      params.period === 'noon' ||
      params.period === 'afternoon';
    if (
      isDay &&
      !params.indoors &&
      params.weather !== 'storm' &&
      params.weather !== 'heavy_rain' &&
      params.weather !== 'snow' &&
      params.nowSec - this.lastBirdTime > 4.5 + Math.random() * 6
    ) {
      this.lastBirdTime = params.nowSec;
      this.playBirdChirp(params.listenerX, params.listenerY, params.listenerZ);
    }

    const isNight = params.period === 'evening' || params.period === 'night';
    if (
      isNight &&
      !params.indoors &&
      params.weather !== 'snow' &&
      params.weather !== 'storm' &&
      params.nowSec - this.lastCricketTime > 2.2 + Math.random() * 3.5
    ) {
      this.lastCricketTime = params.nowSec;
      this.playCricket(params.listenerX, params.listenerY, params.listenerZ);
    }

    if (params.nowSec - this.lastMusicTime > 28 + Math.random() * 14) {
      this.lastMusicTime = params.nowSec;
      this.playAmbientChord(isNight);
    }
  }

  public updateCabinSpatialLoops(params: {
    nowSec: number;
    indoors: boolean;
    hearthX: number;
    hearthY: number;
    hearthZ: number;
    clockX: number;
    clockY: number;
    clockZ: number;
    distToCabin: number;
  }): void {
    if (!this.ctx || !this.initialized) return;
    const now = this.ctx.currentTime;

    if (this.hearthGain && this.hearthPanner) {
      const fireVol =
        params.distToCabin < 14
          ? (params.indoors ? 0.16 : 0.05) * Math.max(0, 1 - params.distToCabin / 14)
          : 0;
      this.hearthGain.gain.setTargetAtTime(fireVol, now, 0.25);
      this.hearthPanner.positionX.setValueAtTime(params.hearthX, now);
      this.hearthPanner.positionY.setValueAtTime(params.hearthY, now);
      this.hearthPanner.positionZ.setValueAtTime(params.hearthZ, now);

      if (params.indoors && Math.random() < 0.035 && this.noiseBuffer && this.ambientGain) {
        const pop = this.ctx.createBufferSource();
        pop.buffer = this.noiseBuffer;
        const pf = this.ctx.createBiquadFilter();
        pf.type = 'bandpass';
        pf.frequency.value = 1800 + Math.random() * 1200;
        const pg = this.ctx.createGain();
        pg.gain.setValueAtTime(0.001, now);
        pg.gain.linearRampToValueAtTime(0.045, now + 0.005);
        pg.gain.exponentialRampToValueAtTime(0.0005, now + 0.05);
        pop.connect(pf);
        pf.connect(pg);
        pg.connect(this.ambientGain);
        pop.start(now, Math.random(), 0.06);
      }
    }

    const wholeSec = Math.floor(params.nowSec);
    if (params.indoors && wholeSec !== this.lastClockTickSec && this.ambientGain) {
      this.lastClockTickSec = wholeSec;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const panner = this.ctx.createPanner();
      panner.positionX.setValueAtTime(params.clockX, now);
      panner.positionY.setValueAtTime(params.clockY, now);
      panner.positionZ.setValueAtTime(params.clockZ, now);
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(wholeSec % 2 === 0 ? 1180 : 940, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.028, now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
      osc.connect(gain);
      gain.connect(panner);
      panner.connect(this.ambientGain);
      osc.start(now);
      osc.stop(now + 0.04);
    }
  }

  /**
   * Natural Two-Phase Soft-Formant Breathing:
   * Soft nasal inhale -> tiny pause -> warm low-pass chest exhale (zero harsh metallic buzz, zero overlap).
   */
  public updateBreathingAudio(
    state: BreathingState,
    intensity: number,
    intervalSec: number,
  ): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    if (now < this.breathActiveUntil || now < this.nextBreathReadyAt) return;
    if (state === 'rest' && intensity < 0.14) return;

    const jitter = 0.92 + Math.random() * 0.16;
    const inhaleDur =
      (state === 'panting' ? 0.24 : state === 'sleeping' ? 0.65 : 0.34) * jitter;
    const pauseDur = state === 'panting' ? 0.04 : 0.1;
    const exhaleDur =
      (state === 'panting'
        ? 0.28
        : state === 'recovery'
          ? 0.62
          : state === 'sleeping'
            ? 0.85
            : state === 'run'
              ? 0.38
              : 0.45) * jitter;

    const basePeak =
      state === 'panting'
        ? 0.068 + intensity * 0.048
        : state === 'recovery'
          ? 0.055 + intensity * 0.045
          : state === 'sleeping'
            ? 0.025
            : state === 'run'
              ? 0.038 + intensity * 0.028
              : 0.015 + intensity * 0.012;

    // Phase 1: Soft nasal inhale (warm dual lowpass + subtle chest resonance)
    const inSrc = this.ctx.createBufferSource();
    inSrc.buffer = this.noiseBuffer;
    const inLp = this.ctx.createBiquadFilter();
    inLp.type = 'lowpass';
    inLp.frequency.value = (state === 'panting' ? 760 : 460) * jitter;
    inLp.Q.value = 0.7;
    const inHp = this.ctx.createBiquadFilter();
    inHp.type = 'highpass';
    inHp.frequency.value = 140;
    const inGain = this.ctx.createGain();
    inGain.gain.setValueAtTime(0.0005, now);
    inGain.gain.linearRampToValueAtTime(basePeak * 0.75, now + inhaleDur * 0.45);
    inGain.gain.exponentialRampToValueAtTime(0.0005, now + inhaleDur);
    inSrc.connect(inLp);
    inLp.connect(inHp);
    inHp.connect(inGain);
    inGain.connect(this.sfxGain);
    inSrc.start(now, Math.random() * 1.4, inhaleDur + 0.02);

    // Phase 2: Deeper soft chest exhale
    const exStart = now + inhaleDur + pauseDur;
    const exSrc = this.ctx.createBufferSource();
    exSrc.buffer = this.noiseBuffer;
    const exLp = this.ctx.createBiquadFilter();
    exLp.type = 'lowpass';
    exLp.frequency.value = (state === 'panting' ? 620 : 340) * jitter;
    exLp.Q.value = 0.6;
    const exGain = this.ctx.createGain();
    exGain.gain.setValueAtTime(0.0005, exStart);
    exGain.gain.linearRampToValueAtTime(basePeak, exStart + exhaleDur * 0.28);
    exGain.gain.exponentialRampToValueAtTime(0.0005, exStart + exhaleDur);
    exSrc.connect(exLp);
    exLp.connect(exGain);
    exGain.connect(this.sfxGain);
    exSrc.start(exStart, Math.random() * 1.4, exhaleDur + 0.02);

    const totalDur = inhaleDur + pauseDur + exhaleDur;
    this.breathActiveUntil = now + totalDur + 0.08;
    this.nextBreathReadyAt = now + Math.max(totalDur + 0.12, intervalSec * jitter);
  }

  public playFootstep(
    surface: SurfaceType,
    mode: 'walk' | 'sprint' | 'crouch',
    indoors = false,
  ): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    if (now - this.lastFootstepTime < 0.16) return;
    this.lastFootstepTime = now;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    const pitchScale = 0.9 + Math.random() * 0.18;
    src.playbackRate.value = pitchScale;

    let vol = mode === 'sprint' ? 0.23 : mode === 'crouch' ? 0.07 : 0.14;
    let stepDur = 0.14;

    if (surface === 'grass') {
      filter.type = 'bandpass';
      filter.frequency.value = 1150 * pitchScale;
      filter.Q.value = 1.1;
    } else if (surface === 'sand') {
      filter.type = 'bandpass';
      filter.frequency.value = 1480 * pitchScale;
      filter.Q.value = 0.85;
      vol *= 0.9;
      stepDur = 0.19;
    } else if (surface === 'ice') {
      filter.type = 'bandpass';
      filter.frequency.value = 2650 * pitchScale;
      filter.Q.value = 2.0;
      vol *= 1.1;
      stepDur = 0.08;
    } else if (surface === 'dirt') {
      filter.type = 'lowpass';
      filter.frequency.value = 540 * pitchScale;
      vol *= 0.95;
    } else if (surface === 'gravel') {
      filter.type = 'bandpass';
      filter.frequency.value = 2150 * pitchScale;
      filter.Q.value = 0.8;
      vol *= 1.15;
      stepDur = 0.18;
    } else if (surface === 'rock' || surface === 'stone') {
      filter.type = 'bandpass';
      filter.frequency.value = 920 * pitchScale;
      filter.Q.value = 1.6;
      vol *= 1.25;
      stepDur = 0.09;
    } else if (surface === 'wood') {
      filter.type = 'lowpass';
      filter.frequency.value = indoors ? 410 * pitchScale : 510 * pitchScale;
      vol *= indoors ? 1.28 : 1.15;
      stepDur = 0.11;
    } else if (surface === 'snow') {
      filter.type = 'bandpass';
      filter.frequency.value = 1550 * pitchScale;
      filter.Q.value = 1.4;
      stepDur = 0.19;
    } else if (surface === 'water') {
      filter.type = 'bandpass';
      filter.frequency.value = 1750 * pitchScale;
      vol *= 1.35;
      stepDur = 0.24;
    } else {
      filter.type = 'lowpass';
      filter.frequency.value = 620 * pitchScale;
      stepDur = 0.2;
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + stepDur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now, Math.random() * 1.5, stepDur + 0.02);
  }

  public playJump(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340, now);
    filter.frequency.exponentialRampToValueAtTime(760, now + 0.14);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now, Math.random(), 0.18);
  }

  public playLanding(surface: SurfaceType, indoors = false): void {
    this.playFootstep(surface, 'sprint', indoors);
  }

  public playCabinInteraction(kind: CabinInteractionSoundKind, stateActive?: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    if (kind === 'door') {
      this.playDoorCreak(Boolean(stateActive), 'heavy');
      return;
    }
    if (kind === 'fridge') {
      this.playFridgeDoorSfx(Boolean(stateActive));
      return;
    }
    if (kind === 'pickup') {
      this.playPaperRustle();
      return;
    }

    if (kind === 'drawer' || kind === 'wardrobe' || kind === 'chest' || kind === 'chair') {
      if (kind === 'wardrobe') {
        this.playDoorCreak(Boolean(stateActive), 'light');
        return;
      }
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(kind === 'chest' ? 110 : 155, now);
      osc.frequency.exponentialRampToValueAtTime(82, now + 0.22);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.13, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.28);
      return;
    }

    if (kind === 'toilet_lid') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(stateActive ? 220 : 165, now);
      osc.frequency.exponentialRampToValueAtTime(stateActive ? 140 : 88, now + 0.14);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.18);
      return;
    }

    if (kind === 'corkboard') {
      this.playPaperRustle();
      return;
    }

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = kind === 'faucet' ? 'bandpass' : 'highpass';
      filter.frequency.value = kind === 'faucet' ? 1600 : kind === 'curtain' ? 1900 : 950;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(kind === 'faucet' ? 0.16 : 0.12, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (kind === 'faucet' ? 0.52 : 0.28));
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      src.start(now, Math.random(), kind === 'faucet' ? 0.55 : 0.3);
    }
  }

  /**
   * Realistic Multi-Stage Wooden Door SFX:
   * 1) Brass handle metallic click
   * 2) Filtered wood hinge friction pulses
   * 3) Frame close thud when shutting
   */
  public playDoorCreak(opening: boolean, weight: 'heavy' | 'light' = 'heavy'): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // 1. Metallic handle/latch click
    const latch = this.ctx.createOscillator();
    const latchG = this.ctx.createGain();
    latch.type = 'triangle';
    latch.frequency.setValueAtTime(opening ? 920 : 720, now);
    latch.frequency.exponentialRampToValueAtTime(260, now + 0.045);
    latchG.gain.setValueAtTime(0.001, now);
    latchG.gain.linearRampToValueAtTime(0.12, now + 0.004);
    latchG.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    latch.connect(latchG);
    latchG.connect(this.sfxGain);
    latch.start(now);
    latch.stop(now + 0.06);

    // 2. Wooden hinge grain friction (short warm resonant pulses, NOT bare sawtooth!)
    const pulseCount = weight === 'heavy' ? 4 : 2;
    for (let p = 0; p < pulseCount; p++) {
      const t0 = now + 0.05 + p * 0.065;
      const friction = this.ctx.createBufferSource();
      friction.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = (opening ? 290 + p * 35 : 390 - p * 32) + Math.random() * 25;
      bp.Q.value = 6.5;
      const fg = this.ctx.createGain();
      fg.gain.setValueAtTime(0.0008, t0);
      fg.gain.linearRampToValueAtTime(0.065, t0 + 0.016);
      fg.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.06);
      friction.connect(bp);
      bp.connect(fg);
      fg.connect(this.sfxGain);
      friction.start(t0, Math.random() * 1.2, 0.07);
    }

    // 3. Solid wooden frame thud on close
    if (!opening) {
      const thudT = now + 0.28;
      const thud = this.ctx.createOscillator();
      const thudG = this.ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(weight === 'heavy' ? 98 : 135, thudT);
      thud.frequency.exponentialRampToValueAtTime(38, thudT + 0.11);
      thudG.gain.setValueAtTime(0.001, thudT);
      thudG.gain.linearRampToValueAtTime(weight === 'heavy' ? 0.24 : 0.14, thudT + 0.008);
      thudG.gain.exponentialRampToValueAtTime(0.001, thudT + 0.14);
      thud.connect(thudG);
      thudG.connect(this.sfxGain);
      thud.start(thudT);
      thud.stop(thudT + 0.15);
    }
  }

  public playFridgeDoorSfx(opening: boolean): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Rubber gasket suction pop + soft cool airflow
    const pop = this.ctx.createOscillator();
    const popG = this.ctx.createGain();
    pop.type = 'sine';
    pop.frequency.setValueAtTime(opening ? 190 : 140, now);
    pop.frequency.exponentialRampToValueAtTime(opening ? 88 : 55, now + 0.12);
    popG.gain.setValueAtTime(0.001, now);
    popG.gain.linearRampToValueAtTime(opening ? 0.16 : 0.22, now + 0.01);
    popG.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    pop.connect(popG);
    popG.connect(this.sfxGain);
    pop.start(now);
    pop.stop(now + 0.15);

    if (opening) {
      const air = this.ctx.createBufferSource();
      air.buffer = this.noiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.value = 620;
      const ag = this.ctx.createGain();
      ag.gain.setValueAtTime(0.001, now);
      ag.gain.linearRampToValueAtTime(0.04, now + 0.05);
      ag.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      air.connect(lp);
      lp.connect(ag);
      ag.connect(this.sfxGain);
      air.start(now, Math.random(), 0.48);
    }
  }

  public playRowingSplash(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    if (now - this.lastRowTime < 0.55) return;
    this.lastRowTime = now;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(920, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.34);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now, Math.random(), 0.4);
  }

  public playFishingSfx(event: 'cast' | 'plop' | 'bite' | 'reel' | 'catch'): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    if (event === 'cast' && this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(750, now);
      bp.frequency.exponentialRampToValueAtTime(1900, now + 0.18);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.14, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      src.start(now, Math.random(), 0.24);
      return;
    }

    if (event === 'plop' || event === 'bite') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(event === 'bite' ? 520 : 280, now);
      osc.frequency.exponentialRampToValueAtTime(event === 'bite' ? 880 : 120, now + 0.14);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(event === 'bite' ? 0.22 : 0.16, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.18);
      return;
    }

    if (event === 'reel') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1150 + Math.random() * 180, now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.06, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.04);
      return;
    }

    if (event === 'catch') {
      const notes = [392.0, 493.88, 587.33];
      notes.forEach((f, idx) => {
        const t0 = now + idx * 0.09;
        const osc = this.ctx!.createOscillator();
        const g = this.ctx!.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t0);
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.14, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.35);
        osc.connect(g);
        g.connect(this.sfxGain!);
        osc.start(t0);
        osc.stop(t0 + 0.38);
      });
    }
  }

  public playPaperRustle(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2400;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now, Math.random() * 1.2, 0.3);
  }

  public playSleepWhispers(): void {
    if (!this.ctx || !this.ambientGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Layered wind-whisper drift + low harmonic hum during cabin world shift
    for (let i = 0; i < 3; i++) {
      const t0 = now + i * 0.72;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(520 + i * 190, t0);
      bp.frequency.exponentialRampToValueAtTime(280 + i * 110, t0 + 1.15);
      bp.Q.value = 4.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, t0);
      g.gain.linearRampToValueAtTime(0.085, t0 + 0.35);
      g.gain.exponentialRampToValueAtTime(0.0005, t0 + 1.25);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.ambientGain);
      src.start(t0, Math.random() * 1.1, 1.3);
    }
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(73.4, now + 2.6);
    og.gain.setValueAtTime(0.0005, now);
    og.gain.linearRampToValueAtTime(0.06, now + 0.9);
    og.gain.exponentialRampToValueAtTime(0.0005, now + 2.8);
    osc.connect(og);
    og.connect(this.ambientGain);
    osc.start(now);
    osc.stop(now + 2.9);
  }

  public playThunder(): void {
    if (!this.ctx || !this.ambientGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(220, now);
    filter.frequency.exponentialRampToValueAtTime(65, now + 2.4);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.45, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 2.8);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ambientGain);
    src.start(now, 0, 2.9);
  }

  private playBirdChirp(lx: number, ly: number, lz: number): void {
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const panner = this.ctx.createPanner();
    const angle = Math.random() * Math.PI * 2;
    const dist = 10 + Math.random() * 18;
    panner.positionX.setValueAtTime(lx + Math.cos(angle) * dist, now);
    panner.positionY.setValueAtTime(ly + 4 + Math.random() * 5, now);
    panner.positionZ.setValueAtTime(lz + Math.sin(angle) * dist, now);

    const base = 2100 + Math.random() * 1100;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.35, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(base * 0.9, now + 0.16);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.05, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(panner);
    panner.connect(this.ambientGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  private playCricket(lx: number, ly: number, lz: number): void {
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const panner = this.ctx.createPanner();
    const angle = Math.random() * Math.PI * 2;
    const dist = 6 + Math.random() * 12;
    panner.positionX.setValueAtTime(lx + Math.cos(angle) * dist, now);
    panner.positionY.setValueAtTime(ly, now);
    panner.positionZ.setValueAtTime(lz + Math.sin(angle) * dist, now);

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(4100 + Math.random() * 350, now);

    gain.gain.setValueAtTime(0.001, now);
    for (let i = 0; i < 3; i++) {
      const t0 = now + i * 0.06;
      gain.gain.linearRampToValueAtTime(0.022, t0 + 0.015);
      gain.gain.linearRampToValueAtTime(0.001, t0 + 0.045);
    }

    osc.connect(gain);
    gain.connect(panner);
    panner.connect(this.ambientGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  private playAmbientChord(isNight: boolean): void {
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const notes = isNight ? [146.83, 220, 261.63] : [174.61, 261.63, 329.63];
    for (const freq of notes) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.022, now + 2.5);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 7.5);
      osc.connect(gain);
      gain.connect(this.ambientGain);
      osc.start(now);
      osc.stop(now + 7.8);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}
