import * as THREE from 'three';
import type { FishingHudState } from './types';

export type CatchSpecies = 'vortex_fish' | 'coastal_fish';

export interface FishingTickResult {
  caught?: CatchSpecies;
  escaped?: boolean;
  biteStarted?: boolean;
  castPlop?: boolean;
  reelTick?: boolean;
}

/**
 * Pure testable Fishing State Machine & Tension-Reel Logic.
 */
export class FishingController {
  public stage: FishingHudState['stage'] = 'idle';
  public tension = 0; // 0..100
  public reelProgress = 0; // 0..100
  public nearVortex = false;
  public stageTimer = 0;
  private fishPullWave = 0;
  private lastReelSoundAcc = 0;

  public startCast(nearVortex: boolean): void {
    this.stage = 'casting';
    this.stageTimer = 0.55;
    this.tension = 18;
    this.reelProgress = 0;
    this.nearVortex = nearVortex;
  }

  public cancel(): void {
    this.stage = 'idle';
    this.tension = 0;
    this.reelProgress = 0;
    this.stageTimer = 0;
  }

  public step(
    dt: number,
    reelingInput: boolean,
    nearVortexNow: boolean,
  ): FishingTickResult {
    this.nearVortex = nearVortexNow;
    const out: FishingTickResult = {};
    if (this.stage === 'idle') return out;

    this.stageTimer -= dt;
    this.fishPullWave += dt * 4.5;

    if (this.stage === 'casting') {
      if (this.stageTimer <= 0) {
        this.stage = 'waiting';
        // Faster bite when near the Giant Vortex so exploration stays rewarding
        this.stageTimer = nearVortexNow ? 1.8 : 2.6;
        out.castPlop = true;
      }
      return out;
    }

    if (this.stage === 'waiting') {
      if (this.stageTimer <= 0) {
        this.stage = 'bite';
        this.stageTimer = 3.2; // window to hook / reel
        out.biteStarted = true;
      }
      return out;
    }

    if (this.stage === 'bite') {
      if (reelingInput) {
        this.stage = 'reeling';
        this.tension = 28;
        this.reelProgress = 16;
        return out;
      }
      if (this.stageTimer <= 0) {
        this.cancel();
        out.escaped = true;
      }
      return out;
    }

    // Reeling minigame
    if (this.stage === 'reeling') {
      const surge = Math.sin(this.fishPullWave) * 0.5 + 0.5;
      if (reelingInput) {
        const gainRate = nearVortexNow ? 42 : 54;
        const tensionRise = 26 + surge * (nearVortexNow ? 26 : 16);
        this.reelProgress = Math.min(100, this.reelProgress + gainRate * dt);
        this.tension = Math.min(100, this.tension + tensionRise * dt);
        this.lastReelSoundAcc += dt;
        if (this.lastReelSoundAcc >= 0.14) {
          this.lastReelSoundAcc = 0;
          out.reelTick = true;
        }
      } else {
        // Easing off lets tension settle safely while fish drifts back slowly
        this.tension = Math.max(8, this.tension - 38 * dt);
        this.reelProgress = Math.max(0, this.reelProgress - 9 * dt);
      }

      if (this.tension >= 99.5) {
        this.cancel();
        out.escaped = true;
        return out;
      }

      if (this.reelProgress >= 100) {
        const caught: CatchSpecies = nearVortexNow ? 'vortex_fish' : 'coastal_fish';
        this.cancel();
        out.caught = caught;
        return out;
      }
    }

    return out;
  }

  public toHudState(lang: 'ar' | 'en'): FishingHudState {
    let statusText: string | null = null;
    if (this.stage === 'casting') {
      statusText = lang === 'ar' ? 'رمي الخيط في الماء...' : 'Casting line...';
    } else if (this.stage === 'waiting') {
      statusText = this.nearVortex
        ? lang === 'ar'
          ? 'قريب من الدوامة — انتظر اهتزاز الطفّاحة...'
          : 'Near the Vortex — watch the bobber...'
        : lang === 'ar'
          ? 'في انتظار السمك...'
          : 'Waiting for a bite...';
    } else if (this.stage === 'bite') {
      statusText = lang === 'ar' ? 'سمكة على الصنارة! اسحب الآن!' : 'BITE! Reel now!';
    } else if (this.stage === 'reeling') {
      statusText =
        this.tension > 78
          ? lang === 'ar'
            ? 'خفف السحب قليلاً — الخيط مشدود!'
            : 'Ease off slightly — high line tension!'
          : lang === 'ar'
            ? 'استمر في السحب!'
            : 'Keep reeling!';
    }

    return {
      active: this.stage !== 'idle',
      stage: this.stage,
      tension: Math.round(this.tension),
      reelProgress: Math.round(this.reelProgress),
      nearVortex: this.nearVortex,
      statusText,
    };
  }
}

export class FishingVisual3D {
  public readonly group = new THREE.Group();
  private readonly bobber: THREE.Mesh;
  private readonly line: THREE.Line;
  private readonly ring: THREE.Mesh;
  private readonly linePos = new Float32Array(6);

  public bobberWorldPos = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    scene.add(this.group);

    this.bobber = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xd94332, roughness: 0.45 }),
    );
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.068, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.5 }),
    );
    cap.position.y = 0.038;
    this.bobber.add(cap);

    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.14, 0.24, 18),
      new THREE.MeshBasicMaterial({
        color: 0xd8f3ff,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      }),
    );
    this.ring.rotation.x = -Math.PI / 2;

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(this.linePos, 3));
    this.line = new THREE.Line(
      lineGeo,
      new THREE.LineBasicMaterial({ color: 0xeaf4f8, transparent: true, opacity: 0.8 }),
    );
    this.line.frustumCulled = false;

    this.group.add(this.bobber, this.ring, this.line);
    this.group.visible = false;
  }

  public update(
    active: boolean,
    stage: FishingHudState['stage'],
    rodTipWorld: THREE.Vector3,
    targetWaterPos: THREE.Vector3,
    elapsed: number,
  ): void {
    this.group.visible = active;
    if (!active) return;

    this.bobberWorldPos.copy(targetWaterPos);
    const bob =
      stage === 'bite' || stage === 'reeling'
        ? Math.sin(elapsed * 18) * 0.12 - 0.06
        : Math.sin(elapsed * 3.2) * 0.04;
    this.bobber.position.set(
      this.bobberWorldPos.x,
      this.bobberWorldPos.y + bob,
      this.bobberWorldPos.z,
    );

    const ringScale =
      stage === 'bite' || stage === 'reeling'
        ? 1.2 + ((elapsed * 2.5) % 1) * 1.9
        : 1.0 + ((elapsed * 0.8) % 1) * 0.8;
    this.ring.position.set(
      this.bobberWorldPos.x,
      this.bobberWorldPos.y + 0.02,
      this.bobberWorldPos.z,
    );
    this.ring.scale.setScalar(ringScale);

    this.linePos[0] = rodTipWorld.x;
    this.linePos[1] = rodTipWorld.y;
    this.linePos[2] = rodTipWorld.z;
    this.linePos[3] = this.bobber.position.x;
    this.linePos[4] = this.bobber.position.y + 0.04;
    this.linePos[5] = this.bobber.position.z;
    this.line.geometry.attributes.position.needsUpdate = true;
  }

  public dispose(): void {
    this.bobber.geometry.dispose();
    (this.bobber.material as THREE.Material).dispose();
    this.ring.geometry.dispose();
    (this.ring.material as THREE.Material).dispose();
    this.line.geometry.dispose();
    (this.line.material as THREE.Material).dispose();
  }
}
