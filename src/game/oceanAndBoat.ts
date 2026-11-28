import * as THREE from 'three';
import type { WorldId } from './types';
import { WATER_LEVEL, sampleTerrain } from './worldGen';
import { WORLD_DEFS } from './worlds';

export interface BoatState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  occupied: boolean;
}

export class OceanAndBoatSystem {
  public readonly group = new THREE.Group();
  private readonly oceanMesh: THREE.Mesh;
  private readonly oceanMat: THREE.ShaderMaterial;

  // Giant 3D Ocean Vortex
  private readonly vortexGroup = new THREE.Group();
  private readonly vortexFunnel: THREE.Mesh;
  private readonly vortexRings: THREE.Mesh[] = [];
  private readonly vortexSpray: THREE.Points;
  private readonly vortexSprayPos: Float32Array;
  private vortexCenter = { x: 92, z: -96, radius: 22 };

  // Rowboat / Skiff
  public readonly boatGroup = new THREE.Group();
  private readonly oarLeft = new THREE.Group();
  private readonly oarRight = new THREE.Group();
  public boat: BoatState = {
    x: 38,
    y: WATER_LEVEL,
    z: -42,
    yaw: Math.PI * 0.75,
    speed: 0,
    occupied: false,
  };
  private rowCycle = 0;

  private active = false;
  private worldId: WorldId = 'plains_origin';
  private readonly seed: number;

  constructor(scene: THREE.Scene, seed: number) {
    this.seed = seed;
    scene.add(this.group);

    // 1. Animated Gerstner-like Custom Shader Ocean
    const oceanGeo = new THREE.PlaneGeometry(520, 520, 72, 72);
    oceanGeo.rotateX(-Math.PI / 2);

    this.oceanMat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uSunIntensity: { value: 1.0 },
        uVortexCenter: { value: new THREE.Vector2(92, -96) },
        uVortexRadius: { value: 22.0 },
        uVortexActive: { value: 1.0 },
        uFogColor: { value: new THREE.Color(0x7cb1d9) },
        uFogDensity: { value: 0.0065 },
      },
      vertexShader: `
        uniform float uTime;
        uniform vec2 uVortexCenter;
        uniform float uVortexRadius;
        uniform float uVortexActive;
        varying vec3 vWorldPos;
        varying float vWaveH;
        varying float vFoam;

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float w1 = sin(wp.x * 0.14 + uTime * 1.45) * cos(wp.z * 0.11 + uTime * 1.15) * 0.18;
          float w2 = sin((wp.x * 0.6 + wp.z * 0.8) * 0.28 - uTime * 2.1) * 0.08;
          float wave = w1 + w2;
          float foam = 0.0;

          if (uVortexActive > 0.5) {
            float dv = length(wp.xz - uVortexCenter);
            if (dv < uVortexRadius * 1.6) {
              float pull = 1.0 - smoothstep(2.0, uVortexRadius * 1.5, dv);
              wave -= pull * 3.8;
              foam = pull;
            }
          }

          wp.y += wave;
          vWorldPos = wp.xyz;
          vWaveH = wave;
          vFoam = foam;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uSunIntensity;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying vec3 vWorldPos;
        varying float vWaveH;
        varying float vFoam;

        void main() {
          vec3 deepCol = vec3(0.05, 0.21, 0.34);
          vec3 shallowCol = vec3(0.11, 0.44, 0.53);
          float crest = clamp((vWaveH + 0.22) * 2.1, 0.0, 1.0);
          vec3 waterCol = mix(deepCol, shallowCol, crest) * (0.28 + uSunIntensity * 0.72);

          // Organic multi-directional shimmering wave ripples + subtle grazing sheen
          float r1 = sin(vWorldPos.x * 0.42 + vWorldPos.z * 0.31 + uTime * 1.95);
          float r2 = sin(vWorldPos.x * 0.27 - vWorldPos.z * 0.49 - uTime * 1.45);
          float spec = pow(max(0.0, (r1 + r2) * 0.5), 4.0);
          float viewDist = length(cameraPosition - vWorldPos);
          float fresnel = smoothstep(12.0, 120.0, viewDist) * 0.14;
          waterCol += vec3(0.55, 0.76, 0.84) * (spec * 0.18 + fresnel) * uSunIntensity;

          // Vortex swirl foam highlights
          float swirlFoam = smoothstep(0.22, 0.82, vFoam) * (0.55 + 0.45 * sin(vWorldPos.x * 0.7 + vWorldPos.z * 0.7 - uTime * 4.0));
          waterCol = mix(waterCol, vec3(0.84, 0.94, 0.97), swirlFoam * 0.72);

          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
          vec3 finalCol = mix(waterCol, uFogColor, clamp(fogFactor, 0.0, 1.0));
          gl_FragColor = vec4(finalCol, 0.9);
        }
      `,
    });

    this.oceanMesh = new THREE.Mesh(oceanGeo, this.oceanMat);
    this.oceanMesh.position.set(0, WATER_LEVEL, 0);
    this.group.add(this.oceanMesh);

    // 2. Giant 3D Ocean Vortex (funnel + swirling foam rings + mist spray)
    const funnelGeo = new THREE.ConeGeometry(16.5, 8.5, 36, 1, true);
    funnelGeo.rotateX(Math.PI);
    const funnelMat = new THREE.MeshStandardMaterial({
      color: 0x0e4459,
      emissive: 0x072636,
      emissiveIntensity: 0.55,
      roughness: 0.22,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
    });
    this.vortexFunnel = new THREE.Mesh(funnelGeo, funnelMat);
    this.vortexFunnel.position.y = -5.55;
    this.vortexGroup.add(this.vortexFunnel);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xcbeff7,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (let r = 0; r < 5; r++) {
      const rad = 5.5 + r * 3.1;
      const ringGeo = new THREE.RingGeometry(rad, rad + 0.85, 36, 1, 0, Math.PI * 1.45);
      ringGeo.rotateX(-Math.PI / 2);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = -2.2 + r * 0.55;
      ring.rotation.y = r * 1.1;
      this.vortexGroup.add(ring);
      this.vortexRings.push(ring);
    }

    const sprayCount = 180;
    const sprayGeo = new THREE.BufferGeometry();
    this.vortexSprayPos = new Float32Array(sprayCount * 3);
    for (let i = 0; i < sprayCount; i++) {
      const a = (i / sprayCount) * Math.PI * 2;
      const rr = 6 + (i % 15) * 1.1;
      this.vortexSprayPos[i * 3] = Math.cos(a) * rr;
      this.vortexSprayPos[i * 3 + 1] = 0.2 + (i % 6) * 0.55;
      this.vortexSprayPos[i * 3 + 2] = Math.sin(a) * rr;
    }
    sprayGeo.setAttribute('position', new THREE.BufferAttribute(this.vortexSprayPos, 3));
    this.vortexSpray = new THREE.Points(
      sprayGeo,
      new THREE.PointsMaterial({
        color: 0xe6f8ff,
        size: 0.35,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      }),
    );
    this.vortexGroup.add(this.vortexSpray);
    this.vortexGroup.position.set(this.vortexCenter.x, WATER_LEVEL, this.vortexCenter.z);
    this.group.add(this.vortexGroup);

    // 3. Detailed Wooden Rowboat / Skiff
    this.buildBoatMesh();
    this.group.add(this.boatGroup);

    this.group.visible = false;
  }

  private buildBoatMesh(): void {
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.82 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x3b2616, roughness: 0.88 });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc29748,
      roughness: 0.3,
      metalness: 0.85,
    });

    const keel = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.24, 3.3), hullMat);
    keel.position.y = 0.12;
    keel.castShadow = true;

    const prow = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.1, 4), hullMat);
    prow.rotation.x = -Math.PI / 2;
    prow.rotation.z = Math.PI / 4;
    prow.scale.set(1.0, 1.0, 0.48);
    prow.position.set(0, 0.25, -2.1);

    for (const sx of [-0.66, 0.66]) {
      const gunwale = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 3.35), trimMat);
      gunwale.position.set(sx, 0.36, 0);
      gunwale.castShadow = true;
      this.boatGroup.add(gunwale);
    }
    const transom = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.44, 0.12), trimMat);
    transom.position.set(0, 0.36, 1.62);

    // 2 Rowing thwarts (benches)
    for (const bz of [-0.55, 0.65]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.06, 0.32), hullMat);
      seat.position.set(0, 0.34, bz);
      this.boatGroup.add(seat);
    }

    // Small bow lantern bracket
    const bowLantern = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 8, 8),
      new THREE.MeshStandardMaterial({
        color: 0xffd28a,
        emissive: 0xff9b3d,
        emissiveIntensity: 1.4,
      }),
    );
    bowLantern.position.set(0, 0.56, -1.65);

    // Animated Oars
    const makeOar = (side: -1 | 1, pivot: THREE.Group) => {
      pivot.position.set(side * 0.72, 0.46, 0.1);
      const lock = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 6), brassMat);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.85, 6), trimMat);
      shaft.rotation.z = side * Math.PI * 0.45;
      shaft.position.set(side * 0.55, -0.08, 0);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.02, 0.16), hullMat);
      blade.position.set(side * 1.4, -0.2, 0);
      blade.rotation.z = side * -0.15;
      pivot.add(lock, shaft, blade);
      this.boatGroup.add(pivot);
    };
    makeOar(-1, this.oarLeft);
    makeOar(1, this.oarRight);

    this.boatGroup.add(keel, prow, transom, bowLantern);
  }

  public setWorld(worldId: WorldId): void {
    this.worldId = worldId;
    this.boat.occupied = false;
    this.boat.speed = 0;
    const def = WORLD_DEFS[worldId];

    if (worldId === 'vortex_island' || worldId === 'sunken_coast') {
      this.active = true;
      this.group.visible = true;
      const bo = def.layout.boatOffset ?? { x: 38, z: -42 };
      this.boat.x = bo.x;
      this.boat.z = bo.z;
      this.boat.y = WATER_LEVEL;
      this.boat.yaw = worldId === 'vortex_island' ? -Math.PI * 0.75 : -Math.PI * 0.25;

      const hasVortex = Boolean(def.layout.vortexOffset);
      this.vortexGroup.visible = hasVortex;
      this.oceanMat.uniforms.uVortexActive.value = hasVortex ? 1.0 : 0.0;
      if (def.layout.vortexOffset) {
        this.vortexCenter = def.layout.vortexOffset;
        this.vortexGroup.position.set(this.vortexCenter.x, WATER_LEVEL, this.vortexCenter.z);
        this.oceanMat.uniforms.uVortexCenter.value.set(
          this.vortexCenter.x,
          this.vortexCenter.z,
        );
        this.oceanMat.uniforms.uVortexRadius.value = this.vortexCenter.radius;
      }
    } else {
      this.active = false;
      this.group.visible = false;
    }
  }

  public isOceanActive(): boolean {
    return this.active;
  }

  public getVortexWorldPos(): { x: number; y: number; z: number } | null {
    if (!this.active || !this.vortexGroup.visible) return null;
    return { x: this.vortexCenter.x, y: WATER_LEVEL, z: this.vortexCenter.z };
  }

  public getDistanceToVortex(x: number, z: number): number {
    if (!this.active || !this.vortexGroup.visible) return 9999;
    return Math.hypot(x - this.vortexCenter.x, z - this.vortexCenter.z);
  }

  public isNearBoat(px: number, pz: number, maxDist = 3.2): boolean {
    if (!this.active) return false;
    return Math.hypot(px - this.boat.x, pz - this.boat.z) <= maxDist;
  }

  public getWaveHeight(x: number, z: number, elapsed: number): number {
    const w1 = Math.sin(x * 0.14 + elapsed * 1.45) * Math.cos(z * 0.11 + elapsed * 1.15) * 0.16;
    const w2 = Math.sin((x * 0.6 + z * 0.8) * 0.28 - elapsed * 2.1) * 0.06;
    return WATER_LEVEL + w1 + w2;
  }

  public update(
    dt: number,
    elapsed: number,
    sunIntensity: number,
    fogColor: THREE.Color,
    fogDensity: number,
    throttle: number,
    steer: number,
    onRowStroke?: () => void,
  ): void {
    if (!this.active) return;

    this.oceanMat.uniforms.uTime.value = elapsed;
    this.oceanMat.uniforms.uSunIntensity.value = Math.max(0.18, Math.min(1.2, sunIntensity));
    this.oceanMat.uniforms.uFogColor.value.copy(fogColor);
    this.oceanMat.uniforms.uFogDensity.value = fogDensity;

    // Animate 3D Giant Vortex
    if (this.vortexGroup.visible) {
      this.vortexFunnel.rotation.y -= dt * 1.45;
      for (let i = 0; i < this.vortexRings.length; i++) {
        this.vortexRings[i].rotation.y -= dt * (2.6 - i * 0.3);
      }
      this.vortexSpray.rotation.y -= dt * 1.85;
    }

    // Update Boat Controls & Buoyancy Physics
    if (this.boat.occupied) {
      const targetSpeed = throttle * 7.8;
      this.boat.speed = THREE.MathUtils.damp(this.boat.speed, targetSpeed, 3.2, dt);
      const turnRate = 1.45 * (0.45 + 0.55 * Math.min(1, Math.abs(this.boat.speed) / 4));
      this.boat.yaw += steer * turnRate * dt;

      if (Math.abs(throttle) > 0.1 || Math.abs(steer) > 0.1) {
        const prevCycle = Math.floor(this.rowCycle / (Math.PI * 2));
        this.rowCycle += dt * (4.2 + Math.abs(this.boat.speed) * 0.45);
        if (Math.floor(this.rowCycle / (Math.PI * 2)) !== prevCycle) {
          onRowStroke?.();
        }
      }
    } else {
      this.boat.speed = THREE.MathUtils.damp(this.boat.speed, 0, 2.5, dt);
    }

    const fwdX = -Math.sin(this.boat.yaw);
    const fwdZ = -Math.cos(this.boat.yaw);
    const nextX = this.boat.x + fwdX * this.boat.speed * dt;
    const nextZ = this.boat.z + fwdZ * this.boat.speed * dt;

    // Prevent grounding deep onto island shore or getting sucked inside center of vortex
    const terrainSample = sampleTerrain(nextX, nextZ, this.seed, { x: 0, z: 0 }, this.worldId);
    const distVortex = this.getDistanceToVortex(nextX, nextZ);

    if (terrainSample.height < WATER_LEVEL - 0.15 && distVortex > 17.5) {
      this.boat.x = nextX;
      this.boat.z = nextZ;
    } else {
      this.boat.speed *= -0.25;
      // Gentle vortex outer current push if brushing vortex funnel
      if (distVortex <= 17.5 && distVortex > 0.1) {
        const pushX = (nextX - this.vortexCenter.x) / distVortex;
        const pushZ = (nextZ - this.vortexCenter.z) / distVortex;
        this.boat.x += pushX * 2.0 * dt;
        this.boat.z += pushZ * 2.0 * dt;
      }
    }

    // Buoyancy heave, pitch & roll
    const waveH = this.getWaveHeight(this.boat.x, this.boat.z, elapsed);
    const waveFwd = this.getWaveHeight(this.boat.x + fwdX * 1.4, this.boat.z + fwdZ * 1.4, elapsed);
    const sideX = Math.cos(this.boat.yaw);
    const sideZ = -Math.sin(this.boat.yaw);
    const waveSide = this.getWaveHeight(this.boat.x + sideX * 0.8, this.boat.z + sideZ * 0.8, elapsed);

    this.boat.y = THREE.MathUtils.damp(this.boat.y, waveH - 0.04, 8, dt);
    this.boatGroup.position.set(this.boat.x, this.boat.y, this.boat.z);
    this.boatGroup.rotation.y = this.boat.yaw;
    this.boatGroup.rotation.x = THREE.MathUtils.damp(
      this.boatGroup.rotation.x,
      (waveFwd - waveH) * 0.22 - (this.boat.speed / 8) * 0.04,
      6,
      dt,
    );
    this.boatGroup.rotation.z = THREE.MathUtils.damp(
      this.boatGroup.rotation.z,
      (waveH - waveSide) * 0.26 + steer * 0.06,
      6,
      dt,
    );

    // Oar rowing motion
    const rowSweep = Math.sin(this.rowCycle) * (this.boat.occupied ? 0.55 : 0.05);
    const rowDip = Math.cos(this.rowCycle) * (this.boat.occupied ? 0.24 : 0);
    this.oarLeft.rotation.y = rowSweep;
    this.oarLeft.rotation.z = rowDip;
    this.oarRight.rotation.y = -rowSweep;
    this.oarRight.rotation.z = -rowDip;
  }

  public getDisembarkSpot(): { x: number; y: number; z: number } {
    // Try port/starboard/shore around boat
    for (const angOff of [Math.PI * 0.5, -Math.PI * 0.5, 0, Math.PI]) {
      const ang = this.boat.yaw + angOff;
      for (const dist of [2.4, 3.5]) {
        const tx = this.boat.x + Math.sin(ang) * dist;
        const tz = this.boat.z + Math.cos(ang) * dist;
        const h = sampleTerrain(tx, tz, this.seed, { x: 0, z: 0 }, this.worldId).height;
        if (h > WATER_LEVEL - 0.2) {
          return { x: tx, y: h, z: tz };
        }
      }
    }
    // Dock fallback on Vortex Island
    const dock = WORLD_DEFS[this.worldId].layout.dockOffset;
    if (dock) {
      return { x: dock.x, y: WATER_LEVEL + 0.58, z: dock.z };
    }
    return { x: this.boat.x, y: WATER_LEVEL + 0.4, z: this.boat.z };
  }

  public dispose(): void {
    this.oceanMesh.geometry.dispose();
    this.oceanMat.dispose();
    this.vortexFunnel.geometry.dispose();
    (this.vortexFunnel.material as THREE.Material).dispose();
    for (const r of this.vortexRings) r.geometry.dispose();
    this.vortexSpray.geometry.dispose();
    (this.vortexSpray.material as THREE.Material).dispose();
  }
}
