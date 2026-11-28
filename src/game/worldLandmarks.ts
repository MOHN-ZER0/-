import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';
import type { WorldId, WorldQuestProgress } from './types';
import { WATER_LEVEL, sampleTerrain } from './worldGen';
import { WORLD_DEFS } from './worlds';

export type LandmarkInteractableType =
  | 'fishing_rod_pickup'
  | 'frozen_crystal'
  | 'forest_shard_1'
  | 'forest_shard_2'
  | 'forest_shard_3'
  | 'forest_shrine'
  | 'desert_relic'
  | 'sunken_chest'
  | 'meadow_monolith_1'
  | 'meadow_monolith_2'
  | 'meadow_monolith_3';

export interface LandmarkInteractable {
  id: LandmarkInteractableType;
  mesh: THREE.Object3D;
  labelAr: string;
  labelEn: string;
  verbAr: string;
  verbEn: string;
}

export interface WalkablePlatformBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
}

export class WorldLandmarksSystem {
  public readonly group = new THREE.Group();
  public interactables: LandmarkInteractable[] = [];
  public platforms: WalkablePlatformBox[] = [];

  private readonly seed: number;
  private readonly textures: ProceduralTextureSet;
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly pulseMeshes: THREE.Mesh[] = [];
  private worldId: WorldId = 'plains_origin';

  constructor(scene: THREE.Scene, seed: number, textures: ProceduralTextureSet) {
    this.seed = seed;
    this.textures = textures;
    scene.add(this.group);
  }

  public buildForWorld(
    worldId: WorldId,
    cabinPos: { x: number; z: number },
    progress: WorldQuestProgress,
  ): void {
    this.clear();
    this.worldId = worldId;
    const def = WORLD_DEFS[worldId];

    const woodMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.agedWoodAlbedo,
      roughness: 0.88,
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.stoneAlbedo,
      bumpMap: this.textures.stoneBump,
      bumpScale: 0.04,
      roughness: 0.9,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc29748,
      roughness: 0.3,
      metalness: 0.85,
    });
    this.disposables.push(woodMat, stoneMat, brassMat);

    if (worldId === 'vortex_island') {
      const dock = def.layout.dockOffset ?? { x: 34, z: -36 };
      const pierY = WATER_LEVEL + 0.56;
      const pierGroup = new THREE.Group();
      pierGroup.position.set(dock.x, pierY, dock.z);
      pierGroup.rotation.y = -Math.PI * 0.25;

      const deckGeo = new THREE.BoxGeometry(2.6, 0.14, 11.5);
      const postGeo = new THREE.CylinderGeometry(0.11, 0.13, 2.2, 8);
      this.disposables.push(deckGeo, postGeo);

      const deck = new THREE.Mesh(deckGeo, woodMat);
      deck.castShadow = true;
      deck.receiveShadow = true;
      pierGroup.add(deck);

      for (let z = -4.5; z <= 4.5; z += 3.0) {
        for (const x of [-1.15, 1.15]) {
          const post = new THREE.Mesh(postGeo, woodMat);
          post.position.set(x, -0.55, z);
          pierGroup.add(post);
        }
      }

      // Pier lantern post
      const lanternStand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.4, 0.14), woodMat);
      lanternStand.position.set(1.1, 0.7, -4.6);
      const glow = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 8, 8),
        new THREE.MeshStandardMaterial({
          color: 0xffd28a,
          emissive: 0xff9b3d,
          emissiveIntensity: 2.0,
        }),
      );
      glow.position.set(1.1, 1.4, -4.6);
      pierGroup.add(lanternStand, glow);
      this.disposables.push(lanternStand.geometry, glow.geometry, glow.material as THREE.Material);
      this.group.add(pierGroup);

      // Axis-aligned approximate walkable dock platform bounds
      this.platforms.push({
        minX: dock.x - 4.8,
        maxX: dock.x + 4.8,
        minZ: dock.z - 4.8,
        maxZ: dock.z + 4.8,
        topY: pierY + 0.08,
      });

      // Fishing Rod leaning on pier stand if not yet taken
      if (!progress.vortexFishingRodTaken) {
        const rodGroup = new THREE.Group();
        const rodPos = def.layout.fishingRodOffset ?? { x: 33, z: -34 };
        const poleGeo = new THREE.CylinderGeometry(0.015, 0.028, 1.9, 6);
        const reelGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.04, 8);
        const poleMat = new THREE.MeshStandardMaterial({ color: 0x6b4728, roughness: 0.75 });
        const hitGeo = new THREE.BoxGeometry(0.9, 1.6, 0.9);
        const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
        this.disposables.push(poleGeo, reelGeo, poleMat, hitGeo, hitMat);

        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.y = 0.85;
        pole.rotation.z = 0.25;
        const reel = new THREE.Mesh(reelGeo, brassMat);
        reel.position.set(-0.08, 0.55, 0);
        reel.rotation.x = Math.PI / 2;
        const hit = new THREE.Mesh(hitGeo, hitMat);
        hit.position.y = 0.8;
        rodGroup.add(pole, reel, hit);
        rodGroup.position.set(rodPos.x, pierY + 0.08, rodPos.z);
        this.group.add(rodGroup);

        this.interactables.push({
          id: 'fishing_rod_pickup',
          mesh: rodGroup,
          labelAr: 'صنارة الصيد الخشبية',
          labelEn: 'Cedar Fishing Rod',
          verbAr: 'أخذ',
          verbEn: 'Take',
        });
      }
      return;
    }

    if (worldId === 'frozen_valley') {
      const cave = def.layout.primaryLandmarkOffset ?? { x: -58, z: -66 };
      const ch = sampleTerrain(cave.x, cave.z, this.seed, cabinPos, worldId).height;
      const iceMat = new THREE.MeshStandardMaterial({
        color: 0x77b9d9,
        roughness: 0.18,
        metalness: 0.12,
      });
      const caveGroup = new THREE.Group();
      caveGroup.position.set(cave.x, ch, cave.z);
      const archGeo = new THREE.TorusGeometry(3.2, 1.15, 8, 16, Math.PI);
      const backGeo = new THREE.DodecahedronGeometry(3.4, 1);
      const pedGeo = new THREE.CylinderGeometry(0.45, 0.65, 0.9, 8);
      this.disposables.push(iceMat, archGeo, backGeo, pedGeo);

      const arch = new THREE.Mesh(archGeo, iceMat);
      arch.position.y = 0.2;
      arch.castShadow = true;
      const backRock = new THREE.Mesh(backGeo, stoneMat);
      backRock.position.set(0, 1.4, -2.2);
      const pedestal = new THREE.Mesh(pedGeo, stoneMat);
      pedestal.position.set(0, 0.45, 0.4);
      caveGroup.add(arch, backRock, pedestal);

      if (!progress.frozenCrystalCollected) {
        const crysGeo = new THREE.OctahedronGeometry(0.36, 0);
        const crysMat = new THREE.MeshStandardMaterial({
          color: 0x74e8ff,
          emissive: 0x2699c9,
          emissiveIntensity: 1.6,
          roughness: 0.15,
        });
        this.disposables.push(crysGeo, crysMat);
        const crystal = new THREE.Mesh(crysGeo, crysMat);
        crystal.position.set(0, 1.25, 0.4);
        caveGroup.add(crystal);
        this.pulseMeshes.push(crystal);

        this.interactables.push({
          id: 'frozen_crystal',
          mesh: crystal,
          labelAr: 'بلورة النواة الجليدية',
          labelEn: 'Glacial Core Crystal',
          verbAr: 'استخراج',
          verbEn: 'Collect',
        });
      }
      this.group.add(caveGroup);
      return;
    }

    if (worldId === 'forgotten_forest') {
      const shards = def.layout.secondaryLandmarkOffsets ?? [];
      const pillarGeo = new THREE.BoxGeometry(0.75, 1.65, 0.75);
      const shardGeo = new THREE.OctahedronGeometry(0.24, 0);
      const shardMat = new THREE.MeshStandardMaterial({
        color: 0xd9a84e,
        emissive: 0x8f5b18,
        emissiveIntensity: 1.4,
        roughness: 0.28,
        metalness: 0.75,
      });
      this.disposables.push(pillarGeo, shardGeo, shardMat);

      shards.forEach((pos, idx) => {
        const sh = sampleTerrain(pos.x, pos.z, this.seed, cabinPos, worldId).height;
        const pillar = new THREE.Mesh(pillarGeo, stoneMat);
        pillar.position.set(pos.x, sh + 0.78, pos.z);
        pillar.castShadow = true;
        this.group.add(pillar);

        if (progress.forestKeyShards <= idx) {
          const shard = new THREE.Mesh(shardGeo, shardMat);
          shard.position.set(pos.x, sh + 1.85, pos.z);
          this.group.add(shard);
          this.pulseMeshes.push(shard);
          const id = `forest_shard_${idx + 1}` as LandmarkInteractableType;
          this.interactables.push({
            id,
            mesh: shard,
            labelAr: `شظية المفتاح (${idx + 1}/3)`,
            labelEn: `Ancient Key Shard (${idx + 1}/3)`,
            verbAr: 'جمع',
            verbEn: 'Collect',
          });
        }
      });

      // Sealed Forest Shrine
      const shrinePos = def.layout.primaryLandmarkOffset ?? { x: 64, z: 54 };
      const sth = sampleTerrain(shrinePos.x, shrinePos.z, this.seed, cabinPos, worldId).height;
      const shrineGroup = new THREE.Group();
      shrineGroup.position.set(shrinePos.x, sth, shrinePos.z);

      const baseGeo = new THREE.CylinderGeometry(2.6, 2.9, 0.45, 8);
      const gateGeo = new THREE.BoxGeometry(2.4, 2.8, 0.65);
      const sealGeo = new THREE.TorusGeometry(0.55, 0.08, 8, 18);
      const sealMat = new THREE.MeshStandardMaterial({
        color: progress.forestShrineUnlocked ? 0x5be38c : 0xc45e36,
        emissive: progress.forestShrineUnlocked ? 0x269955 : 0x73240c,
        emissiveIntensity: 1.5,
      });
      this.disposables.push(baseGeo, gateGeo, sealGeo, sealMat);

      const base = new THREE.Mesh(baseGeo, stoneMat);
      base.position.y = 0.22;
      const gate = new THREE.Mesh(gateGeo, stoneMat);
      gate.position.set(0, 1.5, -0.5);
      gate.castShadow = true;
      const seal = new THREE.Mesh(sealGeo, sealMat);
      seal.position.set(0, 1.5, -0.14);
      shrineGroup.add(base, gate, seal);
      this.group.add(shrineGroup);

      if (!progress.forestShrineUnlocked) {
        this.interactables.push({
          id: 'forest_shrine',
          mesh: seal,
          labelAr: 'المزار الغابي المغلق',
          labelEn: 'Sealed Forest Shrine',
          verbAr: 'فتح',
          verbEn: 'Unlock',
        });
      }
      return;
    }

    if (worldId === 'desert_silence') {
      const oasis = def.layout.primaryLandmarkOffset ?? { x: -72, z: 48 };
      const oh = sampleTerrain(oasis.x, oasis.z, this.seed, cabinPos, worldId).height;
      const sandMat = new THREE.MeshStandardMaterial({ color: 0xc2985c, roughness: 0.92 });
      const archGeo = new THREE.TorusGeometry(3.4, 0.72, 8, 16, Math.PI);
      const tableGeo = new THREE.BoxGeometry(1.1, 0.78, 0.8);
      this.disposables.push(sandMat, archGeo, tableGeo);

      const arch = new THREE.Mesh(archGeo, sandMat);
      arch.position.set(oasis.x + 7.5, Math.max(WATER_LEVEL + 0.5, oh) + 0.2, oasis.z);
      arch.rotation.y = 0.5;
      arch.castShadow = true;

      const altar = new THREE.Mesh(tableGeo, sandMat);
      altar.position.set(oasis.x + 8.5, Math.max(WATER_LEVEL + 0.6, oh) + 0.35, oasis.z + 1.8);
      this.group.add(arch, altar);

      if (!progress.desertRelicCollected) {
        const astroGeo = new THREE.TorusGeometry(0.24, 0.04, 8, 18);
        const flaskGeo = new THREE.CylinderGeometry(0.1, 0.14, 0.28, 10);
        const flaskMat = new THREE.MeshStandardMaterial({ color: 0x6e4728, roughness: 0.78 });
        this.disposables.push(astroGeo, flaskGeo, flaskMat);

        const relicGroup = new THREE.Group();
        const astro = new THREE.Mesh(astroGeo, brassMat);
        astro.rotation.x = Math.PI * 0.32;
        const flask = new THREE.Mesh(flaskGeo, flaskMat);
        flask.position.set(0.32, 0.05, 0);
        relicGroup.add(astro, flask);
        relicGroup.position.set(
          oasis.x + 8.5,
          Math.max(WATER_LEVEL + 0.6, oh) + 0.88,
          oasis.z + 1.8,
        );
        this.group.add(relicGroup);
        this.pulseMeshes.push(astro);

        this.interactables.push({
          id: 'desert_relic',
          mesh: relicGroup,
          labelAr: 'قارورة الواحة وقطعة الإسطرلاب',
          labelEn: 'Oasis Flask & Astrolabe Relic',
          verbAr: 'أخذ',
          verbEn: 'Collect',
        });
      }
      return;
    }

    if (worldId === 'sunken_coast') {
      const tower = def.layout.primaryLandmarkOffset ?? { x: 78, z: 74 };
      const dock = def.layout.dockOffset ?? { x: 26, z: 24 };

      // Walkable timber boardwalk leading toward the Submerged Tower
      const dx = tower.x - dock.x;
      const dz = tower.z - dock.z;
      const len = Math.hypot(dx, dz);
      const ang = Math.atan2(dx, dz);
      const boardY = WATER_LEVEL + 0.45;
      const segGeo = new THREE.BoxGeometry(2.1, 0.14, len - 6);
      this.disposables.push(segGeo);

      const boardwalk = new THREE.Mesh(segGeo, woodMat);
      boardwalk.position.set((dock.x + tower.x) * 0.5, boardY, (dock.z + tower.z) * 0.5);
      boardwalk.rotation.y = ang;
      boardwalk.receiveShadow = true;
      this.group.add(boardwalk);

      // Register stepped walkable platform boxes along boardwalk
      const steps = 10;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const px = dock.x + dx * t;
        const pz = dock.z + dz * t;
        this.platforms.push({
          minX: px - 2.2,
          maxX: px + 2.2,
          minZ: pz - 2.2,
          maxZ: pz + 2.2,
          topY: boardY + 0.08,
        });
      }

      // Submerged Stone Tower
      const towerGeo = new THREE.CylinderGeometry(2.5, 2.9, 5.2, 10);
      this.disposables.push(towerGeo);
      const towerMesh = new THREE.Mesh(towerGeo, stoneMat);
      towerMesh.position.set(tower.x, WATER_LEVEL + 1.4, tower.z);
      towerMesh.castShadow = true;
      this.group.add(towerMesh);

      if (!progress.sunkenChestRecovered) {
        const chestGeo = new THREE.BoxGeometry(0.68, 0.42, 0.46);
        this.disposables.push(chestGeo);
        const chest = new THREE.Mesh(chestGeo, brassMat);
        chest.position.set(tower.x - 1.8, boardY + 0.3, tower.z - 1.6);
        this.group.add(chest);
        this.pulseMeshes.push(chest);

        this.interactables.push({
          id: 'sunken_chest',
          mesh: chest,
          labelAr: 'الصندوق النحاسي المقاوم للماء',
          labelEn: 'Waterproof Brass Chest',
          verbAr: 'فتح وأخذ',
          verbEn: 'Recover',
        });
      }
      return;
    }

    if (worldId === 'endless_meadow') {
      const monoliths = def.layout.secondaryLandmarkOffsets ?? [];
      const obGeo = new THREE.BoxGeometry(0.95, 3.6, 0.95);
      const runeGeo = new THREE.OctahedronGeometry(0.32, 0);
      this.disposables.push(obGeo, runeGeo);

      monoliths.forEach((pos, idx) => {
        const mh = sampleTerrain(pos.x, pos.z, this.seed, cabinPos, worldId).height;
        const obelisk = new THREE.Mesh(obGeo, stoneMat);
        obelisk.position.set(pos.x, mh + 1.7, pos.z);
        obelisk.castShadow = true;
        this.group.add(obelisk);

        const active = progress.meadowMonolithsActivated > idx;
        const runeMat = new THREE.MeshStandardMaterial({
          color: active ? 0x6cf2a8 : 0x628099,
          emissive: active ? 0x2bbf73 : 0x1e384f,
          emissiveIntensity: active ? 2.0 : 0.7,
        });
        this.disposables.push(runeMat);
        const rune = new THREE.Mesh(runeGeo, runeMat);
        rune.position.set(pos.x, mh + 3.95, pos.z);
        this.group.add(rune);
        this.pulseMeshes.push(rune);

        if (!active) {
          this.interactables.push({
            id: `meadow_monolith_${idx + 1}` as LandmarkInteractableType,
            mesh: obelisk,
            labelAr: `عمود الرصد الحجري (${idx + 1}/3)`,
            labelEn: `Survey Monolith (${idx + 1}/3)`,
            verbAr: 'تفعيل',
            verbEn: 'Activate',
          });
        }
      });
    }
  }

  public getWalkableHeightAt(wx: number, wz: number): number | null {
    for (const p of this.platforms) {
      if (wx >= p.minX && wx <= p.maxX && wz >= p.minZ && wz <= p.maxZ) {
        return p.topY;
      }
    }
    return null;
  }

  public update(elapsed: number): void {
    for (let i = 0; i < this.pulseMeshes.length; i++) {
      const m = this.pulseMeshes[i];
      m.rotation.y = elapsed * 1.4 + i;
    }
  }

  public clear(): void {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.interactables = [];
    this.platforms = [];
    this.pulseMeshes.length = 0;
  }

  public dispose(): void {
    this.clear();
  }
}
