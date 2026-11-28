import * as THREE from 'three';
import type { TimePeriod, WildlifeSpecies, WorldId } from './types';
import { WATER_LEVEL, sampleTerrain } from './worldGen';

type AnimalState = 'wander' | 'graze' | 'flee' | 'rest' | 'fly' | 'stalk';

interface WildlifeActor {
  id: number;
  species: WildlifeSpecies;
  group: THREE.Group;
  legs: THREE.Object3D[];
  wings: THREE.Object3D[];
  head: THREE.Object3D;
  state: AnimalState;
  stateTimer: number;
  targetYaw: number;
  baseY: number;
  herdId: number;
}

interface SpeciesAssetCache {
  bodyGeo: THREE.BufferGeometry;
  skullGeo: THREE.BufferGeometry;
  snoutGeo: THREE.BufferGeometry;
  earGeo: THREE.BufferGeometry;
  tailGeo: THREE.BufferGeometry;
  legGeo: THREE.BufferGeometry;
  antlerGeo?: THREE.BufferGeometry;
  shadowGeo: THREE.BufferGeometry;
  bodyMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  antlerMat?: THREE.MeshStandardMaterial;
}

export class WildlifeSystem {
  public readonly group = new THREE.Group();
  private readonly actors: WildlifeActor[] = [];
  private readonly seed: number;
  private readonly contactShadowTex: THREE.Texture;
  private worldId: WorldId = 'plains_origin';
  private nextId = 1;
  private respawnTimer = 0;

  // Shared per-species geometries & materials (ZERO GPU memory leaks on spawn/despawn!)
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly birdBodyGeo: THREE.BufferGeometry;
  private readonly birdWingGeo: THREE.BufferGeometry;
  private readonly birdMat: THREE.MeshStandardMaterial;
  private readonly seabirdMat: THREE.MeshStandardMaterial;
  private readonly quadCaches = new Map<WildlifeSpecies, SpeciesAssetCache>();

  constructor(scene: THREE.Scene, seed: number, contactShadowTex: THREE.Texture) {
    this.seed = seed;
    this.contactShadowTex = contactShadowTex;
    scene.add(this.group);

    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.birdBodyGeo = new THREE.ConeGeometry(0.11, 0.4, 6);
    this.birdBodyGeo.rotateX(Math.PI / 2);
    this.birdWingGeo = new THREE.BoxGeometry(0.46, 0.02, 0.17);
    this.birdMat = new THREE.MeshStandardMaterial({ color: 0x3a424d, roughness: 0.75 });
    this.seabirdMat = new THREE.MeshStandardMaterial({ color: 0xedf2f5, roughness: 0.72 });

    this.initSpeciesCache('deer', 0x8c643e, 0x5c4028, 0.44, 0.48, 1.15, 0.68, true, false);
    this.initSpeciesCache('rabbit', 0x9e9284, 0xd8cfc4, 0.18, 0.18, 0.32, 0.12, false, false);
    this.initSpeciesCache('squirrel', 0x7a4724, 0x522d14, 0.14, 0.14, 0.24, 0.1, false, true);
    this.initSpeciesCache('fox', 0xb85224, 0x261d19, 0.28, 0.28, 0.68, 0.32, false, true);
    this.initSpeciesCache('wolf', 0x5c6066, 0x3b3f45, 0.38, 0.42, 0.98, 0.52, false, true);
    this.initSpeciesCache('bear', 0x3a2a1e, 0x261a12, 0.78, 0.72, 1.55, 0.56, false, false);
  }

  private initSpeciesCache(
    species: WildlifeSpecies,
    bodyColor: number,
    accentColor: number,
    bw: number,
    bh: number,
    bl: number,
    legH: number,
    antlers: boolean,
    bushyTail: boolean,
  ): void {
    const legGeo = new THREE.CylinderGeometry(bw * 0.12, bw * 0.09, legH, 6);
    legGeo.translate(0, -legH / 2, 0);

    const cache: SpeciesAssetCache = {
      bodyGeo: new THREE.BoxGeometry(bw, bh, bl),
      skullGeo: new THREE.BoxGeometry(bw * 0.65, bh * 0.6, bl * 0.32),
      snoutGeo: new THREE.BoxGeometry(bw * 0.4, bh * 0.35, bl * 0.2),
      earGeo: new THREE.ConeGeometry(bw * 0.12, bh * 0.35, 4),
      tailGeo: new THREE.BoxGeometry(bw * 0.22, bh * 0.22, bushyTail ? bl * 0.45 : bl * 0.18),
      legGeo,
      shadowGeo: new THREE.CircleGeometry(
        species === 'bear' ? 0.85 : species === 'deer' ? 0.55 : 0.3,
        12,
      ),
      bodyMat: new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.88 }),
      accentMat: new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.9 }),
    };

    if (antlers) {
      cache.antlerGeo = new THREE.CylinderGeometry(0.02, 0.03, 0.42, 5);
      cache.antlerMat = new THREE.MeshStandardMaterial({ color: 0xc2b295, roughness: 0.78 });
    }
    this.quadCaches.set(species, cache);
  }

  public setWorld(worldId: WorldId): void {
    this.worldId = worldId;
    this.clearActors();
  }

  public clearActors(): void {
    for (const a of this.actors) {
      this.group.remove(a.group);
    }
    this.actors.length = 0;
  }

  public update(
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    playerSpeed: number,
    period: TimePeriod,
    budgetScale: number,
    cabinPos: { x: number; z: number },
  ): void {
    const targetCount = Math.max(6, Math.round(18 * budgetScale));
    this.respawnTimer -= dt;

    for (let i = this.actors.length - 1; i >= 0; i--) {
      const a = this.actors[i];
      const dist = Math.hypot(a.group.position.x - playerX, a.group.position.z - playerZ);
      if (dist > 85) {
        this.group.remove(a.group);
        this.actors.splice(i, 1);
      }
    }

    if (this.actors.length < targetCount && this.respawnTimer <= 0) {
      this.respawnTimer = 0.42;
      this.spawnNearPlayer(playerX, playerZ, cabinPos);
    }

    const isNight = period === 'night' || period === 'evening';
    for (const actor of this.actors) {
      this.updateActorAI(actor, dt, elapsed, playerX, playerZ, playerSpeed, isNight, cabinPos);
    }
  }

  private spawnNearPlayer(
    playerX: number,
    playerZ: number,
    cabinPos: { x: number; z: number },
  ): void {
    const angle = Math.random() * Math.PI * 2;
    const dist = 20 + Math.random() * 44;
    const wx = playerX + Math.cos(angle) * dist;
    const wz = playerZ + Math.sin(angle) * dist;

    if (Math.hypot(wx - cabinPos.x, wz - cabinPos.z) < 9) return;
    const s = sampleTerrain(wx, wz, this.seed, cabinPos, this.worldId);

    // Seabirds soar even above coastal water!
    if ((this.worldId === 'vortex_island' || this.worldId === 'sunken_coast') && s.height < WATER_LEVEL + 0.4) {
      const bird = this.createActor('seabird', wx, Math.max(WATER_LEVEL + 1, s.height), wz, this.nextId);
      this.actors.push(bird);
      this.group.add(bird.group);
      return;
    }

    if (s.height < WATER_LEVEL + 0.5) return;

    let species: WildlifeSpecies = 'rabbit';
    const r = Math.random();
    if (this.worldId === 'vortex_island' || this.worldId === 'sunken_coast') {
      species = r < 0.55 ? 'seabird' : r < 0.85 ? 'rabbit' : 'fox';
    } else if (this.worldId === 'frozen_valley') {
      species = r < 0.45 ? 'wolf' : r < 0.78 ? 'rabbit' : r < 0.92 ? 'deer' : 'bird';
    } else if (this.worldId === 'desert_silence') {
      species = r < 0.55 ? 'bird' : r < 0.85 ? 'fox' : 'rabbit';
    } else if (s.biome === 'open_grasslands' || s.biome === 'small_meadow' || s.biome === 'flower_fields') {
      species = r < 0.38 ? 'deer' : r < 0.72 ? 'rabbit' : r < 0.9 ? 'bird' : 'fox';
    } else if (s.biome === 'dense_forest' || s.biome === 'abandoned_area') {
      species = r < 0.28 ? 'squirrel' : r < 0.54 ? 'deer' : r < 0.75 ? 'fox' : r < 0.9 ? 'wolf' : 'bear';
    } else if (s.biome === 'hills' || s.biome === 'rocky_area') {
      species = r < 0.45 ? 'bird' : r < 0.75 ? 'wolf' : 'bear';
    } else {
      species = r < 0.45 ? 'bird' : r < 0.8 ? 'deer' : 'fox';
    }

    const count = species === 'deer' && Math.random() < 0.65 ? 2 : 1;
    const herdId = this.nextId;
    for (let k = 0; k < count; k++) {
      const ox = wx + k * 2.8;
      const oz = wz + k * 2.1;
      const sh = sampleTerrain(ox, oz, this.seed, cabinPos, this.worldId).height;
      if (species !== 'seabird' && species !== 'bird' && sh < WATER_LEVEL + 0.5) continue;
      const actor = this.createActor(species, ox, sh, oz, herdId);
      this.actors.push(actor);
      this.group.add(actor.group);
    }
  }

  private updateActorAI(
    a: WildlifeActor,
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    playerSpeed: number,
    isNight: boolean,
    cabinPos: { x: number; z: number },
  ): void {
    const pos = a.group.position;
    const dxP = pos.x - playerX;
    const dzP = pos.z - playerZ;
    const distToPlayer = Math.hypot(dxP, dzP);
    const alertRadius = playerSpeed > 4.8 ? 17 : 10;

    a.stateTimer -= dt;

    if (a.species === 'bird' || a.species === 'seabird') {
      a.targetYaw += dt * (a.species === 'seabird' ? 0.35 : 0.55);
      const flySpeed = a.species === 'seabird' ? 5.6 : 4.6;
      pos.x += Math.sin(a.targetYaw) * flySpeed * dt;
      pos.z += Math.cos(a.targetYaw) * flySpeed * dt;
      const gh = sampleTerrain(pos.x, pos.z, this.seed, cabinPos, this.worldId).height;
      pos.y = Math.max(Math.max(WATER_LEVEL, gh) + 4.5, a.baseY + Math.sin(elapsed * 1.3 + a.id) * 1.1);
      a.group.rotation.y = a.targetYaw;
      if (a.wings.length >= 2) {
        const flap = Math.sin(elapsed * (a.species === 'seabird' ? 7.5 : 11) + a.id) * 0.58;
        a.wings[0].rotation.z = flap;
        a.wings[1].rotation.z = -flap;
      }
      return;
    }

    const isPrey = a.species === 'deer' || a.species === 'rabbit' || a.species === 'squirrel' || a.species === 'fox';
    if (isPrey && distToPlayer < alertRadius) {
      a.state = 'flee';
      a.stateTimer = 2.6;
      a.targetYaw = Math.atan2(dxP, dzP);
    } else if ((a.species === 'wolf' || a.species === 'bear') && distToPlayer < 26 && distToPlayer > 8) {
      a.state = 'stalk';
    } else if (a.stateTimer <= 0) {
      if (isNight && isPrey && Math.random() < 0.65) {
        a.state = 'rest';
        a.stateTimer = 4 + Math.random() * 5;
      } else {
        a.state = Math.random() < 0.45 ? 'graze' : 'wander';
        a.stateTimer = 2.5 + Math.random() * 4.5;
        a.targetYaw += (Math.random() - 0.5) * 2.4;
      }
    }

    let moveSpeed = 0;
    if (a.state === 'flee') moveSpeed = a.species === 'deer' ? 6.4 : 4.8;
    else if (a.state === 'wander') moveSpeed = a.species === 'bear' ? 1.4 : 1.9;
    else if (a.state === 'stalk') {
      moveSpeed = 2.1;
      a.targetYaw = Math.atan2(-dxP, -dzP) + 0.75;
    }

    const diff = Math.atan2(
      Math.sin(a.targetYaw - a.group.rotation.y),
      Math.cos(a.targetYaw - a.group.rotation.y),
    );
    a.group.rotation.y += diff * Math.min(1, dt * 5);

    if (moveSpeed > 0.05) {
      const nx = pos.x + Math.sin(a.group.rotation.y) * moveSpeed * dt;
      const nz = pos.z + Math.cos(a.group.rotation.y) * moveSpeed * dt;
      const nextSample = sampleTerrain(nx, nz, this.seed, cabinPos, this.worldId);
      const distCabin = Math.hypot(nx - cabinPos.x, nz - cabinPos.z);
      if (nextSample.height > WATER_LEVEL + 0.25 && distCabin > 4.8) {
        pos.x = nx;
        pos.z = nz;
        pos.y = THREE.MathUtils.damp(pos.y, nextSample.height, 14, dt);
      } else {
        a.targetYaw += Math.PI * 0.75;
      }
    }

    if (a.state === 'rest') {
      a.group.scale.y = THREE.MathUtils.damp(a.group.scale.y, 0.72, 6, dt);
      a.head.rotation.x = THREE.MathUtils.damp(a.head.rotation.x, 0.35, 4, dt);
    } else {
      a.group.scale.y = THREE.MathUtils.damp(a.group.scale.y, 1.0, 6, dt);
      if (moveSpeed > 0.1) {
        const gait = Math.sin(elapsed * moveSpeed * 3.8 + a.id);
        for (let i = 0; i < a.legs.length; i++) {
          a.legs[i].rotation.x = gait * (i % 2 === 0 ? 0.52 : -0.52);
        }
        a.head.rotation.x = Math.sin(elapsed * 3 + a.id) * 0.08;
      } else if (a.state === 'graze') {
        a.head.rotation.x = 0.55 + Math.sin(elapsed * 4 + a.id) * 0.12;
        for (const l of a.legs) l.rotation.x = THREE.MathUtils.damp(l.rotation.x, 0, 8, dt);
      }
    }
  }

  private createActor(
    species: WildlifeSpecies,
    x: number,
    y: number,
    z: number,
    herdId: number,
  ): WildlifeActor {
    const group = new THREE.Group();
    const legs: THREE.Object3D[] = [];
    const wings: THREE.Object3D[] = [];
    const head = new THREE.Group();

    if (species === 'bird' || species === 'seabird') {
      const mat = species === 'seabird' ? this.seabirdMat : this.birdMat;
      const body = new THREE.Mesh(this.birdBodyGeo, mat);
      if (species === 'seabird') body.scale.setScalar(1.35);
      group.add(body);
      for (const sx of [-1, 1]) {
        const wing = new THREE.Mesh(this.birdWingGeo, mat);
        wing.position.set(sx * (species === 'seabird' ? 0.28 : 0.21), 0, 0);
        if (species === 'seabird') wing.scale.set(1.4, 1, 1.15);
        group.add(wing);
        wings.push(wing);
      }
    } else {
      const cache = this.quadCaches.get(species)!;
      const specs = {
        deer: { bw: 0.44, bh: 0.48, bl: 1.15, legH: 0.68 },
        rabbit: { bw: 0.18, bh: 0.18, bl: 0.32, legH: 0.12 },
        squirrel: { bw: 0.14, bh: 0.14, bl: 0.24, legH: 0.1 },
        fox: { bw: 0.28, bh: 0.28, bl: 0.68, legH: 0.32 },
        wolf: { bw: 0.38, bh: 0.42, bl: 0.98, legH: 0.52 },
        bear: { bw: 0.78, bh: 0.72, bl: 1.55, legH: 0.56 },
      }[species];

      const shadow = new THREE.Mesh(cache.shadowGeo, this.shadowMat);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.02;
      group.add(shadow);

      const body = new THREE.Mesh(cache.bodyGeo, cache.bodyMat);
      body.position.y = specs.legH + specs.bh * 0.5;
      body.castShadow = true;
      group.add(body);

      head.position.set(0, specs.legH + specs.bh * 0.82, specs.bl * 0.52);
      const skull = new THREE.Mesh(cache.skullGeo, cache.bodyMat);
      skull.position.z = specs.bl * 0.12;
      const snout = new THREE.Mesh(cache.snoutGeo, cache.accentMat);
      snout.position.set(0, -specs.bh * 0.1, specs.bl * 0.28);
      head.add(skull, snout);

      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(cache.earGeo, cache.accentMat);
        ear.position.set(sx * specs.bw * 0.22, specs.bh * 0.4, 0.02);
        head.add(ear);
      }

      if (cache.antlerGeo && cache.antlerMat) {
        for (const sx of [-1, 1]) {
          const ant = new THREE.Mesh(cache.antlerGeo, cache.antlerMat);
          ant.position.set(sx * 0.14, specs.bh * 0.55, 0);
          ant.rotation.z = sx * -0.4;
          head.add(ant);
        }
      }
      group.add(head);

      const tail = new THREE.Mesh(cache.tailGeo, cache.accentMat);
      tail.position.set(0, specs.legH + specs.bh * 0.65, -specs.bl * 0.58);
      tail.rotation.x = -0.35;
      group.add(tail);

      for (const lx of [-specs.bw * 0.34, specs.bw * 0.34]) {
        for (const lz of [-specs.bl * 0.36, specs.bl * 0.36]) {
          const leg = new THREE.Mesh(cache.legGeo, cache.accentMat);
          leg.position.set(lx, specs.legH, lz);
          group.add(leg);
          legs.push(leg);
        }
      }
    }

    const baseY =
      species === 'bird' || species === 'seabird'
        ? Math.max(WATER_LEVEL + 2, y) + 10 + Math.random() * 7
        : y;
    group.position.set(x, baseY, z);

    return {
      id: this.nextId++,
      species,
      group,
      legs,
      wings,
      head,
      state: species === 'bird' || species === 'seabird' ? 'fly' : 'wander',
      stateTimer: 2 + Math.random() * 4,
      targetYaw: Math.random() * Math.PI * 2,
      baseY,
      herdId,
    };
  }

  public dispose(): void {
    this.clearActors();
    this.shadowMat.dispose();
    this.birdBodyGeo.dispose();
    this.birdWingGeo.dispose();
    this.birdMat.dispose();
    this.seabirdMat.dispose();
    for (const c of this.quadCaches.values()) {
      c.bodyGeo.dispose();
      c.skullGeo.dispose();
      c.snoutGeo.dispose();
      c.earGeo.dispose();
      c.tailGeo.dispose();
      c.legGeo.dispose();
      c.shadowGeo.dispose();
      c.antlerGeo?.dispose();
      c.bodyMat.dispose();
      c.accentMat.dispose();
      c.antlerMat?.dispose();
    }
    this.quadCaches.clear();
  }
}
