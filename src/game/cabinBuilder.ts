import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { BedDescriptor } from './bedSystem';
import {
  generateFoundationStonePlacements,
  generateLogJointPlacements,
  generateRoofShinglePlacements,
} from './cabinArchitecture';
import type { ProceduralTextureSet } from './textures';
import type { FridgeState, WorldId, WorldQuestProgress } from './types';

function createFieldstoneGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Bevel corners & edges inward to dress rectangular stock into organic hand-laid fieldstone
    const ax = Math.abs(x);
    const ay = Math.abs(y);
    const az = Math.abs(z);
    if (ax > 0.3 && ay > 0.3) {
      x *= 0.86;
      y *= 0.88;
    }
    if (ax > 0.3 && az > 0.3) {
      x *= 0.88;
      z *= 0.85;
    }
    if (ay > 0.3 && az > 0.3) {
      y *= 0.88;
      z *= 0.86;
    }
    // Subtle deterministic facet irregularity
    const n = Math.sin(x * 7.3 + y * 5.9 + z * 8.7) * 0.045;
    x += Math.sign(x) * n * 0.6;
    y += Math.sign(y) * n * 0.4;
    z += Math.sign(z) * n * 0.85;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createNotchedLogStubGeometry(): THREE.LatheGeometry {
  // Open-ended log barrel along +Y [-0.26 .. +0.285] with saddle-notch waist and axe-chamfered tip
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.114, -0.26),
    new THREE.Vector2(0.115, -0.15),
    new THREE.Vector2(0.098, -0.09), // Saddle notch waist where cross-log locks in
    new THREE.Vector2(0.116, -0.03),
    new THREE.Vector2(0.114, 0.12),
    new THREE.Vector2(0.111, 0.225),
    new THREE.Vector2(0.092, 0.285), // Axe-cut chamfered tip
  ];
  return new THREE.LatheGeometry(profile, 14);
}

function createWeatheredShingleGeometry(): THREE.BufferGeometry {
  // Tapered split-cedar / slate shingle: thick butt edge at x = -0.5, thin upper lap at x = +0.5
  const x0 = -0.5;
  const x1 = 0.5;
  const z0 = -0.5;
  const z1 = 0.5;
  const hButt = 0.032;
  const hTop = 0.007;

  // Slightly notched lower corners for hand-split weathered look
  const positions = new Float32Array([
    // Top face (0,1,2,3)
    x0, hButt, z0,
    x1, hTop, z0,
    x1, hTop, z1,
    x0, hButt, z1,
    // Bottom face (4,5,6,7)
    x0, 0, z0,
    x1, 0, z0,
    x1, 0, z1,
    x0, 0, z1,
  ]);
  const indices = [
    // Top
    0, 2, 1, 0, 3, 2,
    // Bottom
    4, 5, 6, 4, 6, 7,
    // Front butt edge (-X)
    0, 4, 7, 0, 7, 3,
    // Back upper edge (+X)
    1, 2, 6, 1, 6, 5,
    // Left edge (-Z)
    0, 1, 5, 0, 5, 4,
    // Right edge (+Z)
    3, 7, 6, 3, 6, 2,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  // Planar UVs aligned to shingle grain (scaled into ~0.18 tile window of shingle sheet)
  const uvs = new Float32Array([
    0.04, 0.04,
    0.04, 0.22,
    0.20, 0.22,
    0.20, 0.04,
    0.04, 0.04,
    0.04, 0.22,
    0.20, 0.22,
    0.20, 0.04,
  ]);
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function createRidgeCapGeometry(roofAngle: number): THREE.ExtrudeGeometry {
  const span = 0.22;
  const drop = Math.tan(roofAngle) * span;
  const thick = 0.036;
  const shape = new THREE.Shape();
  shape.moveTo(-span, -drop);
  shape.lineTo(0, 0);
  shape.lineTo(span, -drop);
  shape.lineTo(span, -drop + thick);
  shape.lineTo(0, thick + 0.01);
  shape.lineTo(-span, -drop + thick);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.17);
  return geo;
}

export type CabinInteractableId =
  | 'cabin_door'
  | 'cabin_bath_door'
  | 'cabin_bed'
  | 'cabin_drawer'
  | 'cabin_wardrobe'
  | 'cabin_chest'
  | 'cabin_lantern'
  | 'cabin_curtains'
  | 'cabin_chair'
  | 'cabin_ledger'
  | 'cabin_stove'
  | 'cabin_faucet'
  | 'cabin_bath_faucet'
  | 'cabin_toilet_lid'
  | 'cabin_clock'
  | 'cabin_mirror'
  | 'cabin_corkboard'
  | 'cabin_fridge'
  | 'fridge_water'
  | 'fridge_can'
  | 'fridge_apple'
  | 'fridge_fish_slot'
  | 'cabin_notebook'
  | 'cabin_hearth_pedestal'
  | 'cabin_astrolabe_spot';

export interface CabinInteractable {
  id: CabinInteractableId;
  mesh: THREE.Object3D;
  labelAr: string;
  labelEn: string;
  verbAr: string;
  verbEn: string;
}

export interface LocalBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  tag?: 'door' | 'bath_door' | 'static';
}

export interface MovableProp {
  id: string;
  mesh: THREE.Object3D;
  lx: number;
  ly: number;
  lz: number;
  vx: number;
  vy: number;
  vz: number;
  halfW: number;
  halfH: number;
  halfD: number;
}

export class MysteriousCabin {
  public readonly group = new THREE.Group();
  public readonly interactables: CabinInteractable[] = [];
  public readonly localColliders: LocalBox[] = [];
  public readonly movableProps: MovableProp[] = [];

  private readonly doorPivot = new THREE.Group();
  private readonly bathDoorPivot = new THREE.Group();
  private readonly toiletLidPivot = new THREE.Group();
  private readonly drawerGroup = new THREE.Group();
  private readonly wardrobeDoorL = new THREE.Group();
  private readonly wardrobeDoorR = new THREE.Group();
  private readonly chestLidPivot = new THREE.Group();
  private readonly clockMinHand = new THREE.Group();
  private readonly clockHourHand = new THREE.Group();
  private readonly porchLanternPivot = new THREE.Group();
  private readonly curtainsLeft: THREE.Mesh[] = [];
  private readonly curtainsRight: THREE.Mesh[] = [];

  private readonly porchLight: THREE.PointLight;
  private readonly lanternLight: THREE.PointLight;
  private readonly lanternFlame: THREE.Mesh;
  private readonly candleFlame: THREE.Mesh;
  private readonly hearthLight: THREE.PointLight;
  private readonly hearthEmbers: THREE.Mesh;
  private readonly hearthFlames: THREE.Mesh[] = [];
  private readonly stoveFlame: THREE.Mesh;
  private readonly faucetStream: THREE.Mesh;
  private readonly bathFaucetStream: THREE.Mesh;
  private readonly bathLight: THREE.PointLight;
  private readonly ledgerMesh: THREE.Mesh;

  private readonly fridgeDoorPivot = new THREE.Group();
  private readonly fridgeLight: THREE.PointLight;
  private readonly fridgeFishMesh = new THREE.Group();
  private readonly fridgeWaterMesh = new THREE.Group();
  private readonly fridgeCanMesh = new THREE.Group();
  private readonly fridgeAppleMesh = new THREE.Group();

  private readonly mirrorReflector: Reflector;
  private readonly notebookGroup = new THREE.Group();
  private readonly hearthCrystalMesh = new THREE.Group();
  private readonly astrolabeMesh = new THREE.Group();
  private readonly trophyTokens: Partial<Record<WorldId, THREE.Mesh>> = {};

  private doorAngle = 0;
  private bathDoorAngle = 0;
  private toiletLidAngle = 0;
  private drawerOffset = 0;
  private wardrobeAngle = 0;
  private chestAngle = 0;
  private curtainSlide = 0;
  private fridgeDoorAngle = 0;

  public doorOpen = false;
  public bathDoorOpen = false;
  public toiletLidOpen = false;
  public drawerOpen = false;
  public wardrobeOpen = false;
  public chestOpen = false;
  public curtainsClosed = false;
  public fridgeOpen = false;
  public hasVortexFishInFridge = false;
  public lanternOn = true;
  public stoveOn = false;
  public faucetOn = false;
  public bathFaucetOn = false;
  public ledgerTaken = false;
  public fridgeWaterAvailable = true;
  public fridgeCanAvailable = true;
  public fridgeAppleAvailable = true;

  // Main cabin footprint: X in [-4.2, 4.2], Z in [-3.4, 3.4]
  // Detached East bathroom annex: X in [4.2, 6.65], Z in [0.45, 3.35]
  public readonly width = 8.4;
  public readonly depth = 6.8;

  private readonly _invQuat = new THREE.Quaternion();
  private readonly _tmpVec = new THREE.Vector3();

  constructor(textures: ProceduralTextureSet, isSoftwareGl: boolean) {
    // =========================================================================
    // ARCHITECTURAL PBR MATERIALS (Albedo + Tangent Normal + Linear Roughness)
    // =========================================================================
    const sidingMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.woodAlbedo,
      normalMap: textures.woodNormal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: textures.woodRoughness,
      roughness: 0.96,
      metalness: 0.03,
    });
    const agedTimberMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.agedWoodAlbedo,
      normalMap: textures.agedWoodNormal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: textures.agedWoodRoughness,
      roughness: 1.0,
      metalness: 0.04,
    });
    const logJointInstMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.agedWoodAlbedo,
      normalMap: textures.agedWoodNormal,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: textures.agedWoodRoughness,
      roughness: 1.0,
      metalness: 0.04,
    });
    const logEndMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.logEndAlbedo,
      normalMap: textures.logEndNormal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 0.88,
      metalness: 0.02,
    });
    const interiorFloorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.interiorFloorAlbedo,
      bumpMap: textures.woodBump,
      bumpScale: 0.025,
      roughness: 0.72,
      metalness: 0.04,
    });
    const bathroomTileMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.bathroomTileAlbedo,
      bumpMap: textures.bathroomTileBump,
      bumpScale: 0.035,
      roughness: 0.52,
      metalness: 0.08,
    });
    const darkWalnutMat = new THREE.MeshStandardMaterial({
      color: 0x352519,
      normalMap: textures.woodNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.76,
      metalness: 0.05,
    });
    const interiorWainscotMat = new THREE.MeshStandardMaterial({
      color: 0x7e6d58,
      bumpMap: textures.woodBump,
      bumpScale: 0.018,
      roughness: 0.88,
      metalness: 0.02,
    });
    const roofShingleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.roofShingleAlbedo,
      normalMap: textures.roofShingleNormal,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: textures.roofShingleRoughness,
      roughness: 1.0,
      metalness: 0.05,
    });
    const roofShakeInstMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.roofShingleAlbedo,
      normalMap: textures.roofShingleNormal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: textures.roofShingleRoughness,
      roughness: 1.0,
      metalness: 0.05,
    });
    const underlaymentMat = new THREE.MeshStandardMaterial({
      color: 0x1e2022,
      roughness: 0.94,
      metalness: 0.04,
    });
    const flashingMetalMat = new THREE.MeshStandardMaterial({
      color: 0x52575c,
      roughness: 0.42,
      metalness: 0.78,
      side: THREE.DoubleSide,
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.stoneAlbedo,
      normalMap: textures.stoneNormal,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: textures.stoneRoughness,
      roughness: 1.0,
      metalness: 0.04,
    });
    const mortarMat = new THREE.MeshStandardMaterial({
      color: 0x3a3934,
      normalMap: textures.stoneNormal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.96,
      metalness: 0.02,
    });
    const chinkingMat = new THREE.MeshStandardMaterial({
      color: 0x9b8f7a,
      roughness: 0.95,
      metalness: 0.01,
    });
    const terracottaMat = new THREE.MeshStandardMaterial({
      color: 0x7c4532,
      roughness: 0.85,
      metalness: 0.03,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc29748,
      roughness: 0.28,
      metalness: 0.88,
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x24272a,
      roughness: 0.46,
      metalness: 0.8,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xd8dde2,
      roughness: 0.16,
      metalness: 0.9,
    });
    const ceramicMat = new THREE.MeshStandardMaterial({
      color: 0xe9e7df,
      roughness: 0.2,
      metalness: 0.05,
    });
    const mattressMat = new THREE.MeshStandardMaterial({
      color: 0xded5c3,
      roughness: 0.92,
    });
    const quiltMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.quiltAlbedo,
      roughness: 0.94,
    });
    const curtainMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.curtainAlbedo,
      roughness: 0.93,
    });
    const rugMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.rugAlbedo,
      roughness: 0.95,
    });
    const corkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.corkboardAlbedo,
      roughness: 0.88,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xd9edf2,
      roughness: 0.1,
      metalness: 0.06,
      transparent: true,
      opacity: isSoftwareGl ? 0.34 : 0.44,
      transmission: isSoftwareGl ? 0 : 0.72,
      ior: 1.5,
      depthWrite: false,
    });
    const frostedGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xd8e8ee,
      roughness: 0.78,
      metalness: 0.04,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });

    // =========================================================================
    // 1. SCULPTED 3D STONE MASONRY FOUNDATIONS (Main Cabin + Annex + Piers)
    // =========================================================================
    // Recessed Mortar Cores + Beveled Cut-Stone Sill Plinth Ledges
    const mainFoundationCore = new THREE.Mesh(
      new THREE.BoxGeometry(8.64, 1.06, 7.04),
      mortarMat,
    );
    mainFoundationCore.position.set(0, -0.33, 0);
    mainFoundationCore.receiveShadow = true;
    mainFoundationCore.castShadow = true;
    this.group.add(mainFoundationCore);

    // Beveled Stone Plinth Cap Ledge along North, West, East (north of annex), and Front Flanks
    const capBack = new THREE.Mesh(new THREE.BoxGeometry(8.84, 0.08, 0.16), stoneMat);
    capBack.position.set(0, 0.2, -3.52);
    const capLeft = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 7.16), stoneMat);
    capLeft.position.set(-4.34, 0.2, 0);
    const capRightNorth = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 3.92), stoneMat);
    capRightNorth.position.set(4.34, 0.2, -1.62);
    const capFrontL = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.16), stoneMat);
    capFrontL.position.set(-3.32, 0.2, 3.52);
    const capFrontR = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.16), stoneMat);
    capFrontR.position.set(3.32, 0.2, 3.52);
    this.group.add(capBack, capLeft, capRightNorth, capFrontL, capFrontR);

    // Protruding Stone Foundation Mortar Core + Sill Cap for East Bathroom Annex
    const annexFoundationCore = new THREE.Mesh(
      new THREE.BoxGeometry(2.64, 1.06, 3.06),
      mortarMat,
    );
    annexFoundationCore.position.set(5.47, -0.33, 1.9);
    annexFoundationCore.receiveShadow = true;
    annexFoundationCore.castShadow = true;
    this.group.add(annexFoundationCore);

    const annexCapN = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.08, 0.16), stoneMat);
    annexCapN.position.set(5.55, 0.2, 0.36);
    const annexCapS = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.08, 0.16), stoneMat);
    annexCapS.position.set(5.55, 0.2, 3.44);
    const annexCapE = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 3.22), stoneMat);
    annexCapE.position.set(6.78, 0.2, 1.9);
    this.group.add(annexCapN, annexCapS, annexCapE);

    // Front Porch Deck (flush at y = 0.24, Z: 3.4..4.95)
    const porchDeck = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.2, 1.56),
      agedTimberMat,
    );
    porchDeck.position.set(0, 0.14, 4.18);
    porchDeck.receiveShadow = true;
    porchDeck.castShadow = true;
    this.group.add(porchDeck);

    // Porch stone piers underneath (mortar core + beveled stone plinth cap; stones instanced below)
    for (const px of [-2.05, 0, 2.05]) {
      const pierCore = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.72, 0.28), mortarMat);
      pierCore.position.set(px, -0.26, 4.78);
      const pierCap = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.07, 0.4), stoneMat);
      pierCap.position.set(px, 0.12, 4.78);
      this.group.add(pierCore, pierCap);
    }

    // 3 Walkable Front Porch Steps (Z: 4.96 .. 5.95)
    const step1 = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.36), agedTimberMat);
    step1.position.set(0, 0.1, 5.14);
    const step2 = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.36), agedTimberMat);
    step2.position.set(0, 0.03, 5.48);
    const step3 = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 0.34), stoneMat);
    step3.position.set(0, -0.04, 5.8);
    step1.receiveShadow = step2.receiveShadow = step3.receiveShadow = true;
    this.group.add(step1, step2, step3);

    // Instanced Sculpted 3D Fieldstones across Main Foundation, Annex, Porch Piers & Chimney
    const stonePlacements = generateFoundationStonePlacements();
    const fieldstoneGeo = createFieldstoneGeometry();
    const stoneInstanced = new THREE.InstancedMesh(fieldstoneGeo, stoneMat, stonePlacements.length);
    stoneInstanced.castShadow = true;
    stoneInstanced.receiveShadow = true;
    const stoneDummy = new THREE.Object3D();
    const stoneColor = new THREE.Color();
    for (let i = 0; i < stonePlacements.length; i++) {
      const sp = stonePlacements[i];
      stoneDummy.position.set(sp.x, sp.y, sp.z);
      stoneDummy.rotation.set(sp.rotX, sp.rotY, sp.rotZ);
      stoneDummy.scale.set(sp.sx, sp.sy, sp.sz);
      stoneDummy.updateMatrix();
      stoneInstanced.setMatrixAt(i, stoneDummy.matrix);

      // Subtle mineral tint + lower-course mossy ground patina
      const v = 0.88 + ((sp.toneHash % 24) / 100);
      const warm = sp.toneHash % 3 === 0 ? 0.05 : -0.02;
      const moss = sp.mossFactor * 0.09;
      stoneColor.setRGB(
        Math.min(1.15, v + warm - moss * 0.7),
        Math.min(1.15, v + moss * 0.45),
        Math.min(1.15, v - warm * 0.8 - moss),
      );
      stoneInstanced.setColorAt(i, stoneColor);
    }
    stoneInstanced.instanceMatrix.needsUpdate = true;
    if (stoneInstanced.instanceColor) stoneInstanced.instanceColor.needsUpdate = true;
    stoneInstanced.computeBoundingSphere();
    this.group.add(stoneInstanced);

    // Porch Railings (left & right of stairs) + Porch Roof Posts
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.68, 0.18), agedTimberMat);
      post.position.set(side * 2.04, 1.58, 4.84);
      post.castShadow = true;
      this.group.add(post);

      const railTop = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.08, 0.1), agedTimberMat);
      railTop.position.set(side * 1.56, 1.08, 4.84);
      this.group.add(railTop);
      for (const bx of [1.22, 1.56, 1.88]) {
        const baluster = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.82, 0.06), agedTimberMat);
        baluster.position.set(side * bx, 0.66, 4.84);
        this.group.add(baluster);
      }
      this.localColliders.push({
        minX: side === -1 ? -2.2 : 1.0,
        maxX: side === -1 ? -1.0 : 2.2,
        minY: 0.24,
        maxY: 1.5,
        minZ: 4.74,
        maxZ: 4.96,
      });

      const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 1.44), agedTimberMat);
      sideRail.position.set(side * 2.04, 1.08, 4.12);
      this.group.add(sideRail);
      for (const bz of [3.75, 4.12, 4.48]) {
        const baluster = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.82, 0.06), agedTimberMat);
        baluster.position.set(side * 2.04, 0.66, bz);
        this.group.add(baluster);
      }
      this.localColliders.push({
        minX: side * 2.04 - 0.1,
        maxX: side * 2.04 + 0.1,
        minY: 0.24,
        maxY: 1.5,
        minZ: 3.4,
        maxZ: 4.9,
      });
    }

    // =========================================================================
    // 2. FLOORS & CEILING JOISTS (Main Wood Floor + Annex Stone Tile Floor)
    // =========================================================================
    const mainFloor = new THREE.Mesh(
      new THREE.BoxGeometry(8.16, 0.06, 6.56),
      interiorFloorMat,
    );
    mainFloor.position.set(0, 0.24, 0);
    mainFloor.receiveShadow = true;
    this.group.add(mainFloor);

    // Detached East Bathroom Annex Tile Floor (X: 4.16..6.56, Z: 0.54..3.26 -> top y = 0.27)
    const bathFloor = new THREE.Mesh(
      new THREE.BoxGeometry(2.42, 0.06, 2.74),
      bathroomTileMat,
    );
    bathFloor.position.set(5.36, 0.24, 1.9);
    bathFloor.receiveShadow = true;
    this.group.add(bathFloor);

    // Exposed interior ceiling joists
    for (const bz of [-2.2, -0.75, 0.7, 2.15]) {
      const joist = new THREE.Mesh(
        new THREE.BoxGeometry(8.14, 0.14, 0.14),
        agedTimberMat,
      );
      joist.position.set(0, 3.12, bz);
      this.group.add(joist);
    }
    const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 6.6), agedTimberMat);
    ridgeBeam.position.set(0, 4.86, 0);
    this.group.add(ridgeBeam);

    // =========================================================================
    // 3. MAIN CABIN EXTERIOR WALLS + WINDOWS + PROTRUDING LOG CORNERS
    // =========================================================================
    // Back Wall (Z = -3.40) with Window at X = +2.45
    this.addExactWall(-4.2, 1.725, 0.24, 3.19, -3.52, -3.28, sidingMat);
    this.addExactWall(3.175, 4.2, 0.24, 3.19, -3.52, -3.28, sidingMat);
    this.addExactWall(1.725, 3.175, 0.24, 1.175, -3.52, -3.28, sidingMat);
    this.addExactWall(1.725, 3.175, 2.325, 3.19, -3.52, -3.28, sidingMat);
    this.addWindowAssembly(2.45, 1.75, -3.4, 1.45, 1.15, 0, agedTimberMat, glassMat, curtainMat, true);

    // Front Wall (Z = +3.40)
    // Left Front Window X: -3.05 .. -1.65
    // Front Doorway X: -0.62 .. +0.62
    // Right Watcher Desk Window X: +2.10 .. +3.45 (large study window with curtains!)
    this.addExactWall(-4.2, -3.05, 0.24, 3.19, 3.28, 3.52, sidingMat);
    this.addExactWall(-3.05, -1.65, 0.24, 1.175, 3.28, 3.52, sidingMat);
    this.addExactWall(-3.05, -1.65, 2.325, 3.19, 3.28, 3.52, sidingMat);
    this.addExactWall(-1.65, -0.62, 0.24, 3.19, 3.28, 3.52, sidingMat);
    this.addExactWall(-0.62, 0.62, 2.47, 3.19, 3.28, 3.52, sidingMat);
    this.addExactWall(0.62, 2.1, 0.24, 3.19, 3.28, 3.52, sidingMat);
    this.addExactWall(2.1, 3.45, 0.24, 1.175, 3.28, 3.52, sidingMat);
    this.addExactWall(2.1, 3.45, 2.325, 3.19, 3.28, 3.52, sidingMat);
    this.addExactWall(3.45, 4.2, 0.24, 3.19, 3.28, 3.52, sidingMat);
    this.addWindowAssembly(-2.35, 1.75, 3.4, 1.4, 1.15, Math.PI, agedTimberMat, glassMat, curtainMat, true);
    this.addWindowAssembly(2.775, 1.75, 3.4, 1.35, 1.15, Math.PI, agedTimberMat, glassMat, curtainMat, true);

    // Left Wall (X = -4.20) with Bedroom/Living Window at Z: -0.95 .. +0.55
    this.addExactWall(-4.32, -4.08, 0.24, 3.19, -3.28, -0.95, sidingMat);
    this.addExactWall(-4.32, -4.08, 0.24, 1.175, -0.95, 0.55, sidingMat);
    this.addExactWall(-4.32, -4.08, 2.325, 3.19, -0.95, 0.55, sidingMat);
    this.addExactWall(-4.32, -4.08, 0.24, 3.19, 0.55, 3.28, sidingMat);
    this.addWindowAssembly(-4.2, 1.75, -0.2, 1.5, 1.15, Math.PI / 2, agedTimberMat, glassMat, curtainMat, true);

    // Right Main Wall (X = +4.20):
    // - Kitchen Window (Z: -2.25..-0.95)
    // - Solid Wall behind Fridge & Corkboard
    // - Bathroom Annex Doorway (Z: 1.05..1.95, y: 0.27..2.35)
    this.addExactWall(4.08, 4.32, 0.24, 3.19, -3.28, -2.25, sidingMat);
    this.addExactWall(4.08, 4.32, 0.24, 1.25, -2.25, -0.95, sidingMat);
    this.addExactWall(4.08, 4.32, 2.35, 3.19, -2.25, -0.95, sidingMat);
    this.addExactWall(4.08, 4.32, 0.24, 3.19, -0.95, 1.05, sidingMat);
    this.addExactWall(4.08, 4.32, 2.35, 3.19, 1.05, 1.95, sidingMat);
    this.addExactWall(4.08, 4.32, 0.24, 3.19, 1.95, 3.28, sidingMat);
    this.addWindowAssembly(4.2, 1.8, -1.6, 1.3, 1.1, -Math.PI / 2, agedTimberMat, glassMat, curtainMat, true);

    // Heavy Timber Sill Beams & Top Wall Plates + Forged-Iron Corner Brackets
    for (const sx of [-4.2, 4.2]) {
      for (const sz of [-3.4, 3.4]) {
        const cornerPost = new THREE.Mesh(new THREE.BoxGeometry(0.27, 3.02, 0.27), agedTimberMat);
        cornerPost.position.set(sx, 1.72, sz);
        cornerPost.castShadow = true;
        this.group.add(cornerPost);

        // Forged-iron corner strap brackets & rivets at base and top plate
        for (const by of [0.34, 3.06]) {
          const strap = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.3), ironMat);
          strap.position.set(sx, by, sz);
          this.group.add(strap);
        }
      }
    }

    // Composite Interlocking Saddle-Notched Log Corner Joints + Growth-Ring End-Grain Caps
    const { cornerJoints, wallCourses } = generateLogJointPlacements();
    const notchedLogGeo = createNotchedLogStubGeometry();
    const logEndCapGeo = new THREE.CircleGeometry(0.092, 14);
    const logStubsInst = new THREE.InstancedMesh(
      notchedLogGeo,
      logJointInstMat,
      cornerJoints.length,
    );
    logStubsInst.castShadow = true;
    logStubsInst.receiveShadow = true;
    const logCapsInst = new THREE.InstancedMesh(logEndCapGeo, logEndMat, cornerJoints.length);
    logCapsInst.receiveShadow = true;

    const logDummy = new THREE.Object3D();
    const capDummy = new THREE.Object3D();
    const logColor = new THREE.Color();
    for (let i = 0; i < cornerJoints.length; i++) {
      const lj = cornerJoints[i];
      logDummy.position.set(lj.x, lj.y, lj.z);
      if (lj.axis === 'x') {
        logDummy.rotation.set(0, 0, lj.endSign > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);
        capDummy.position.set(lj.x + lj.endSign * 0.286, lj.y, lj.z);
        capDummy.rotation.set(0, lj.endSign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, 0);
      } else {
        logDummy.rotation.set(lj.endSign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, 0, 0);
        capDummy.position.set(lj.x, lj.y, lj.z + lj.endSign * 0.286);
        capDummy.rotation.set(0, lj.endSign > 0 ? 0 : Math.PI, 0);
      }
      logDummy.scale.setScalar(1);
      capDummy.scale.setScalar(1);
      logDummy.updateMatrix();
      capDummy.updateMatrix();
      logStubsInst.setMatrixAt(i, logDummy.matrix);
      logCapsInst.setMatrixAt(i, capDummy.matrix);

      const shade = 0.86 + ((lj.toneHash % 22) / 100);
      logColor.setRGB(shade * 1.04, shade * 0.99, shade * 0.94);
      logStubsInst.setColorAt(i, logColor);
    }
    logStubsInst.instanceMatrix.needsUpdate = true;
    if (logStubsInst.instanceColor) logStubsInst.instanceColor.needsUpdate = true;
    logStubsInst.computeBoundingSphere();
    logCapsInst.instanceMatrix.needsUpdate = true;
    logCapsInst.computeBoundingSphere();
    this.group.add(logStubsInst, logCapsInst);

    // Exterior Horizontal Round-Log Relief Courses + Lime Chinking Seams (InstancedMesh)
    const wallLogGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
    const chinkGeo = new THREE.BoxGeometry(1, 0.022, 0.035);
    const wallLogsInst = new THREE.InstancedMesh(wallLogGeo, agedTimberMat, wallCourses.length);
    wallLogsInst.castShadow = true;
    wallLogsInst.receiveShadow = true;
    const chinkInst = new THREE.InstancedMesh(chinkGeo, chinkingMat, wallCourses.length);
    for (let i = 0; i < wallCourses.length; i++) {
      const seg = wallCourses[i];
      logDummy.position.set(seg.x, seg.y, seg.z);
      if (seg.axis === 'x') {
        logDummy.rotation.set(0, 0, Math.PI * 0.5);
        capDummy.rotation.set(0, 0, 0);
      } else {
        logDummy.rotation.set(Math.PI * 0.5, 0, 0);
        capDummy.rotation.set(0, Math.PI * 0.5, 0);
      }
      logDummy.scale.set(seg.radius, seg.length, seg.radius);
      logDummy.updateMatrix();
      wallLogsInst.setMatrixAt(i, logDummy.matrix);

      capDummy.position.set(seg.x, seg.y - seg.radius * 0.95, seg.z);
      capDummy.scale.set(seg.length, 1, 1);
      capDummy.updateMatrix();
      chinkInst.setMatrixAt(i, capDummy.matrix);
    }
    wallLogsInst.instanceMatrix.needsUpdate = true;
    wallLogsInst.computeBoundingSphere();
    chinkInst.instanceMatrix.needsUpdate = true;
    chinkInst.computeBoundingSphere();
    this.group.add(wallLogsInst, chinkInst);

    // =========================================================================
    // 4. HINGED FRONT DOOR + IRON STRAP HINGES & BRASS HANDLES
    // =========================================================================
    for (const dx of [-0.66, 0.66]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.24, 0.28), agedTimberMat);
      jamb.position.set(dx, 1.38, 3.4);
      this.group.add(jamb);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.1, 0.3), agedTimberMat);
    lintel.position.set(0, 2.48, 3.4);
    this.group.add(lintel);

    this.doorPivot.position.set(-0.6, 0.27, 3.4);
    this.group.add(this.doorPivot);

    const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.18, 0.08), sidingMat);
    doorLeaf.position.set(0.6, 1.09, 0);
    doorLeaf.castShadow = true;
    doorLeaf.receiveShadow = true;
    this.doorPivot.add(doorLeaf);

    const braceTop = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.12, 0.1), agedTimberMat);
    braceTop.position.set(0.6, 1.88, 0);
    const braceBot = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.12, 0.1), agedTimberMat);
    braceBot.position.set(0.6, 0.35, 0);
    this.doorPivot.add(braceTop, braceBot);

    for (const hy of [0.42, 1.72]) {
      const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.1), ironMat);
      hinge.position.set(0.16, hy, 0);
      this.doorPivot.add(hinge);
    }
    for (const hz of [0.065, -0.065]) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.02), ironMat);
      plate.position.set(1.08, 1.02, hz * 0.78);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), brassMat);
      knob.position.set(1.08, 1.02, hz);
      this.doorPivot.add(plate, knob);
    }

    this.interactables.push({
      id: 'cabin_door',
      mesh: doorLeaf,
      labelAr: 'الباب الرئيسي',
      labelEn: 'Front Door',
      verbAr: 'فتح / إغلاق',
      verbEn: 'Open / Close',
    });

    // =========================================================================
    // 5. GABLED 3D SHINGLED ROOF, RIDGE CAPS, BARGEBOARDS, FLASHING & GUTTERS
    // =========================================================================
    const roofAngle = Math.atan2(1.86, 4.32); // ~0.4066 rad
    const halfSlopeLen = Math.hypot(4.88, 2.1);

    // Waterproof solid dark underlayment sheathing deck (supports layered 3D shingles with zero light leaks)
    const leftRoof = new THREE.Mesh(
      new THREE.BoxGeometry(halfSlopeLen, 0.12, 7.64),
      underlaymentMat,
    );
    leftRoof.position.set(-2.36, 4.1, 0);
    leftRoof.rotation.z = roofAngle;
    leftRoof.castShadow = true;
    leftRoof.receiveShadow = true;

    const rightRoof = new THREE.Mesh(
      new THREE.BoxGeometry(halfSlopeLen, 0.12, 7.64),
      underlaymentMat,
    );
    rightRoof.position.set(2.36, 4.1, 0);
    rightRoof.rotation.z = -roofAngle;
    rightRoof.castShadow = true;
    rightRoof.receiveShadow = true;

    const ridgeSubCap = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 7.68), underlaymentMat);
    ridgeSubCap.position.set(0, 5.1, 0);
    this.group.add(leftRoof, rightRoof, ridgeSubCap);

    // Gable Bargeboards (front & back fascia trim framing overhangs) + Eave Gutters & Downspouts
    for (const gz of [-3.81, 3.81]) {
      const bargeL = new THREE.Mesh(new THREE.BoxGeometry(halfSlopeLen + 0.04, 0.17, 0.06), agedTimberMat);
      bargeL.position.set(-2.36, 4.09, gz);
      bargeL.rotation.z = roofAngle;
      const bargeR = new THREE.Mesh(new THREE.BoxGeometry(halfSlopeLen + 0.04, 0.17, 0.06), agedTimberMat);
      bargeR.position.set(2.36, 4.09, gz);
      bargeR.rotation.z = -roofAngle;
      this.group.add(bargeL, bargeR);
    }

    // Half-round galvanized zinc eave gutters + corner downspouts to stone splash pads
    for (const side of [-1, 1] as const) {
      const gutterX = side * 4.86;
      const gLen = side === -1 ? 7.72 : 3.96; // Right gutter stops cleanly before East Annex roof
      const gCenterZ = side === -1 ? 0 : -1.88;
      const gutterGeo = new THREE.CylinderGeometry(
        0.055,
        0.055,
        gLen,
        8,
        1,
        false,
        -Math.PI * 0.5,
        Math.PI,
      );
      gutterGeo.rotateX(Math.PI * 0.5);
      const gutter = new THREE.Mesh(gutterGeo, flashingMetalMat);
      gutter.position.set(gutterX, 2.98, gCenterZ);
      this.group.add(gutter);

      const dsZ = -3.45;
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 2.96, 8), flashingMetalMat);
      pipe.position.set(side * 4.54, 1.5, dsZ);
      const elbow = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.07, 0.07), flashingMetalMat);
      elbow.position.set(side * 4.7, 2.96, dsZ);
      elbow.rotation.z = side * -0.18;
      const splash = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.36), stoneMat);
      splash.position.set(side * 4.62, 0.02, dsZ - 0.08);
      this.group.add(pipe, elbow, splash);
    }

    // Exposed Underside Roof Rafters (visible from interior & under eaves!)
    const rafterGeo = new THREE.BoxGeometry(halfSlopeLen - 0.16, 0.13, 0.11);
    for (const rz of [-3.65, -2.4, -1.2, 0, 1.2, 2.4, 3.65]) {
      const rL = new THREE.Mesh(rafterGeo, agedTimberMat);
      rL.position.set(-2.36, 3.98, rz);
      rL.rotation.z = roofAngle;
      const rR = new THREE.Mesh(rafterGeo, agedTimberMat);
      rR.position.set(2.36, 3.98, rz);
      rR.rotation.z = -roofAngle;
      this.group.add(rL, rR);
    }

    // Gable Triangles
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-4.32, 0);
    gableShape.lineTo(4.32, 0);
    gableShape.lineTo(0, 1.86);
    gableShape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.24, bevelEnabled: false });
    const frontGable = new THREE.Mesh(gableGeo, sidingMat);
    frontGable.position.set(0, 3.19, 3.28);
    const backGable = new THREE.Mesh(gableGeo, sidingMat);
    backGable.position.set(0, 3.19, -3.52);
    this.group.add(frontGable, backGable);

    // Front Porch Awning Sheathing + Exposed Porch Rafters + Fascia
    const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(4.56, 0.1, 1.86), underlaymentMat);
    porchRoof.position.set(0, 2.94, 4.22);
    porchRoof.rotation.x = 0.2;
    porchRoof.castShadow = true;
    const porchFascia = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.12, 0.05), agedTimberMat);
    porchFascia.position.set(0, 2.75, 5.14);
    this.group.add(porchRoof, porchFascia);
    for (const prx of [-1.9, -0.95, 0, 0.95, 1.9]) {
      const pRaf = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 1.78), agedTimberMat);
      pRaf.position.set(prx, 2.83, 4.22);
      pRaf.rotation.x = 0.2;
      this.group.add(pRaf);
    }

    // Instanced Layered 3D Weathered Roof Shingles + Stepped Ridge Cap Tiles
    const { shingles, ridgeTiles } = generateRoofShinglePlacements();
    const shingleGeo = createWeatheredShingleGeometry();
    const shingleInst = new THREE.InstancedMesh(shingleGeo, roofShakeInstMat, shingles.length);
    shingleInst.castShadow = true;
    shingleInst.receiveShadow = true;
    const shDummy = new THREE.Object3D();
    const shColor = new THREE.Color();
    for (let i = 0; i < shingles.length; i++) {
      const sh = shingles[i];
      shDummy.position.set(sh.x, sh.y, sh.z);
      shDummy.rotation.set(sh.rotX, sh.rotY, sh.rotZ);
      shDummy.scale.set(sh.sx, sh.sy, sh.sz);
      shDummy.updateMatrix();
      shingleInst.setMatrixAt(i, shDummy.matrix);

      // Authentic weathered silver-cedar / charcoal slate / lichen palette
      const h = sh.toneHash;
      const base = 0.8 + ((h % 28) / 100);
      const warm = h % 5 === 0 ? 0.09 : h % 3 === 0 ? -0.04 : 0.02;
      const moss = h % 11 === 0 ? 0.07 : 0;
      shColor.setRGB(
        Math.min(1.18, base + warm - moss * 0.5),
        Math.min(1.18, base + warm * 0.35 + moss * 0.5),
        Math.min(1.18, base - warm * 0.6 - moss * 0.7),
      );
      shingleInst.setColorAt(i, shColor);
    }
    shingleInst.instanceMatrix.needsUpdate = true;
    if (shingleInst.instanceColor) shingleInst.instanceColor.needsUpdate = true;
    shingleInst.computeBoundingSphere();
    this.group.add(shingleInst);

    const ridgeCapGeo = createRidgeCapGeometry(roofAngle);
    const ridgeInst = new THREE.InstancedMesh(ridgeCapGeo, roofShingleMat, ridgeTiles.length);
    ridgeInst.castShadow = true;
    ridgeInst.receiveShadow = true;
    for (let i = 0; i < ridgeTiles.length; i++) {
      const rt = ridgeTiles[i];
      shDummy.position.set(rt.x, rt.y, rt.z);
      shDummy.rotation.set(rt.rotX, 0, 0);
      shDummy.scale.setScalar(1);
      shDummy.updateMatrix();
      ridgeInst.setMatrixAt(i, shDummy.matrix);
    }
    ridgeInst.instanceMatrix.needsUpdate = true;
    ridgeInst.computeBoundingSphere();
    this.group.add(ridgeInst);

    // Wind-Swaying Hanging Porch Lantern
    const porchHook = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.24), ironMat);
    porchHook.position.set(1.05, 2.86, 3.66);
    this.group.add(porchHook);

    this.porchLanternPivot.position.set(1.05, 2.84, 3.74);
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 6), ironMat);
    chain.position.y = -0.12;
    const pLanternTop = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.08, 8), ironMat);
    pLanternTop.position.y = -0.25;
    const pLanternGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.065, 0.16, 8),
      new THREE.MeshStandardMaterial({
        color: 0xffe49c,
        emissive: 0xffa63d,
        emissiveIntensity: 1.85,
        roughness: 0.2,
      }),
    );
    pLanternGlass.position.y = -0.35;
    const pLanternBot = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.05, 0.04, 8), ironMat);
    pLanternBot.position.y = -0.44;
    this.porchLight = new THREE.PointLight(0xffb45c, 1.25, 7.5, 1.8);
    this.porchLight.position.set(0, -0.36, 0);
    this.porchLanternPivot.add(chain, pLanternTop, pLanternGlass, pLanternBot, this.porchLight);
    this.group.add(this.porchLanternPivot);

    // =========================================================================
    // 6. DETACHED-ANNEX BATHROOM (East Side Extension: X 4.20..6.65, Z 0.45..3.35)
    // =========================================================================
    // Annex North Wall (Z = 0.45, X: 4.20..6.65)
    this.addExactWall(4.2, 6.76, 0.24, 2.88, 0.34, 0.56, sidingMat);
    // Annex South Wall (Z = 3.35, X: 4.20..6.65)
    this.addExactWall(4.2, 6.76, 0.24, 2.88, 3.24, 3.46, sidingMat);
    // Annex East Wall (X = 6.65, Z: 0.45..3.35) with Frosted Window (Z: 1.45..2.35, y: 1.45..2.28)
    this.addExactWall(6.54, 6.76, 0.24, 2.74, 0.45, 1.45, sidingMat);
    this.addExactWall(6.54, 6.76, 0.24, 1.45, 1.45, 2.35, sidingMat);
    this.addExactWall(6.54, 6.76, 2.28, 2.74, 1.45, 2.35, sidingMat);
    this.addExactWall(6.54, 6.76, 0.24, 2.74, 2.35, 3.35, sidingMat);
    this.addWindowAssembly(6.65, 1.86, 1.9, 0.9, 0.83, -Math.PI / 2, agedTimberMat, frostedGlassMat, curtainMat, false);

    // Annex Corner Posts + Forged-Iron Brackets (log joints instanced above, tucked below annex eaves)
    for (const sz of [0.45, 3.35]) {
      const aPost = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.46, 0.26), agedTimberMat);
      aPost.position.set(6.65, 1.47, sz);
      aPost.castShadow = true;
      const aStrapBot = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.06, 0.29), ironMat);
      aStrapBot.position.set(6.65, 0.33, sz);
      const aStrapTop = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.06, 0.29), ironMat);
      aStrapTop.position.set(6.65, 2.55, sz);
      this.group.add(aPost, aStrapBot, aStrapTop);
    }

    // Annex Pitched Shed Roof Sheathing + Zinc Wall Flashing + Eave Gutter + Exposed Rafters
    const annexRoofSlope = Math.atan2(0.46, 2.75);
    const annexRoof = new THREE.Mesh(
      new THREE.BoxGeometry(3.06, 0.1, 3.54),
      underlaymentMat,
    );
    annexRoof.position.set(5.6, 2.98, 1.9);
    annexRoof.rotation.z = -annexRoofSlope;
    annexRoof.castShadow = true;
    annexRoof.receiveShadow = true;

    const annexWallFlashing = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.16, 3.56),
      flashingMetalMat,
    );
    annexWallFlashing.position.set(4.32, 3.23, 1.9);
    annexWallFlashing.rotation.z = -0.35;

    const annexGutterGeo = new THREE.CylinderGeometry(
      0.048,
      0.048,
      3.56,
      8,
      1,
      false,
      -Math.PI * 0.5,
      Math.PI,
    );
    annexGutterGeo.rotateX(Math.PI * 0.5);
    const annexGutter = new THREE.Mesh(annexGutterGeo, flashingMetalMat);
    annexGutter.position.set(7.12, 2.68, 1.9);
    const annexPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 2.66, 8), flashingMetalMat);
    annexPipe.position.set(6.88, 1.35, 0.3);
    const annexElbow = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.06), flashingMetalMat);
    annexElbow.position.set(7.0, 2.66, 0.3);
    annexElbow.rotation.z = -0.18;
    const annexSplash = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.32), stoneMat);
    annexSplash.position.set(6.95, 0.02, 0.24);
    this.group.add(annexRoof, annexWallFlashing, annexGutter, annexPipe, annexElbow, annexSplash);

    // Annex Interior Ceiling / Underside Rafters
    for (const arz of [0.68, 1.28, 1.9, 2.52, 3.12]) {
      const aRaf = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.1, 0.1), agedTimberMat);
      aRaf.position.set(5.54, 2.88, arz);
      aRaf.rotation.z = -annexRoofSlope;
      this.group.add(aRaf);
    }

    // Interior Bathroom Wainscoting panels (avoid Z-fighting with outer siding at inner faces)
    const bathNorthWain = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.15, 0.025), interiorWainscotMat);
    bathNorthWain.position.set(5.38, 0.85, 0.575);
    const bathSouthWain = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.15, 0.025), interiorWainscotMat);
    bathSouthWain.position.set(5.38, 0.85, 3.225);
    this.group.add(bathNorthWain, bathSouthWain);

    // Hinged Bathroom Door (pivots at (4.20, 0.27, 1.05), leaf extends +Z to 1.95; opens +PI*0.48 into annex North side)
    for (const dz of [1.02, 1.98]) {
      const bJamb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.12, 0.06), agedTimberMat);
      bJamb.position.set(4.2, 1.33, dz);
      this.group.add(bJamb);
    }
    this.bathDoorPivot.position.set(4.2, 0.27, 1.05);
    this.group.add(this.bathDoorPivot);
    const bathDoorLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.06, 0.9), agedTimberMat);
    bathDoorLeaf.position.set(0, 1.03, 0.45);
    bathDoorLeaf.castShadow = true;
    const bathKnob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), brassMat);
    bathKnob.position.set(-0.05, 0.98, 0.8);
    const bathKnobIn = bathKnob.clone();
    bathKnobIn.position.x = 0.05;
    this.bathDoorPivot.add(bathDoorLeaf, bathKnob, bathKnobIn);

    this.interactables.push({
      id: 'cabin_bath_door',
      mesh: bathDoorLeaf,
      labelAr: 'باب الحمام',
      labelEn: 'Bathroom Door',
      verbAr: 'فتح / إغلاق',
      verbEn: 'Open / Close',
    });

    // Bathroom Warm Overhead Sconce Light
    const bathBulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 10, 8),
      new THREE.MeshStandardMaterial({
        color: 0xffe8ba,
        emissive: 0xffbf66,
        emissiveIntensity: 1.5,
      }),
    );
    bathBulb.position.set(5.45, 2.74, 1.9);
    this.bathLight = new THREE.PointLight(0xffdfb0, 1.15, 5.5, 1.6);
    this.bathLight.position.set(5.45, 2.55, 1.9);
    this.group.add(bathBulb, this.bathLight);

    // =========================================================================
    // 6B. DETACHED BATHROOM FIXTURES (Toilet + Lid, Washbasin + Faucet, Reflector Mirror)
    // =========================================================================
    // Detailed 3D Toilet (X = 5.95, Z = 0.92, facing -X)
    const toiletPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.34, 14), ceramicMat);
    toiletPedestal.position.set(5.88, 0.44, 0.92);
    const toiletBowlRim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.045, 10, 18), ceramicMat);
    toiletBowlRim.rotation.x = Math.PI / 2;
    toiletBowlRim.scale.set(1.22, 1.0, 0.95);
    toiletBowlRim.position.set(5.84, 0.63, 0.92);
    const toiletWater = new THREE.Mesh(
      new THREE.CircleGeometry(0.12, 12),
      new THREE.MeshStandardMaterial({ color: 0x5ea2b8, roughness: 0.15, metalness: 0.1 }),
    );
    toiletWater.rotation.x = -Math.PI / 2;
    toiletWater.position.set(5.84, 0.56, 0.92);
    const toiletTank = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.46, 0.42), ceramicMat);
    toiletTank.position.set(6.24, 0.8, 0.92);
    const toiletTankCap = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.04, 0.45), ceramicMat);
    toiletTankCap.position.set(6.24, 1.04, 0.92);
    const flushHandle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.08), chromeMat);
    flushHandle.position.set(6.14, 0.97, 0.72);
    this.group.add(toiletPedestal, toiletBowlRim, toiletWater, toiletTank, toiletTankCap, flushHandle);

    // Toggleable Hinged Toilet Lid
    this.toiletLidPivot.position.set(6.05, 0.675, 0.92);
    const toiletLid = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.03, 14), ceramicMat);
    toiletLid.scale.set(1.18, 1, 0.92);
    toiletLid.position.set(-0.2, 0.015, 0);
    this.toiletLidPivot.add(toiletLid);
    this.group.add(this.toiletLidPivot);
    this.addStaticCollider(5.58, 6.54, 0.27, 1.15, 0.62, 1.25);

    this.interactables.push({
      id: 'cabin_toilet_lid',
      mesh: toiletLid,
      labelAr: 'غطاء المرحاض',
      labelEn: 'Toilet Lid',
      verbAr: 'فتح / إغلاق',
      verbEn: 'Open / Close',
    });

    // Washbasin Vanity + Ceramic Sink + Interactive Chrome Faucet (X = 6.18, Z = 2.68)
    const washCabinet = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.82, 0.76), darkWalnutMat);
    washCabinet.position.set(6.22, 0.68, 2.68);
    const washCounter = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.05, 0.8), ceramicMat);
    washCounter.position.set(6.2, 1.11, 2.68);
    const washBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.14, 0.14, 16), ceramicMat);
    washBowl.position.set(6.15, 1.14, 2.68);
    const washDrain = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.02, 8), chromeMat);
    washDrain.position.set(6.15, 1.09, 2.68);
    const bathFaucetBase = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.17, 10), chromeMat);
    bathFaucetBase.position.set(6.38, 1.21, 2.68);
    const bathFaucetSpout = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.026, 0.028), chromeMat);
    bathFaucetSpout.position.set(6.3, 1.29, 2.68);
    this.bathFaucetStream = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.015, 0.18, 6),
      new THREE.MeshStandardMaterial({ color: 0x99d9ef, transparent: true, opacity: 0.76 }),
    );
    this.bathFaucetStream.position.set(6.24, 1.19, 2.68);
    this.bathFaucetStream.visible = false;
    const soapBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.025, 0.1),
      new THREE.MeshStandardMaterial({ color: 0xdccaa4, roughness: 0.55 }),
    );
    soapBar.position.set(6.24, 1.15, 2.95);
    this.group.add(
      washCabinet,
      washCounter,
      washBowl,
      washDrain,
      bathFaucetBase,
      bathFaucetSpout,
      this.bathFaucetStream,
      soapBar,
    );
    this.addStaticCollider(5.84, 6.54, 0.27, 1.25, 2.24, 3.12);

    this.interactables.push({
      id: 'cabin_bath_faucet',
      mesh: bathFaucetBase,
      labelAr: 'صنبور المغسلة',
      labelEn: 'Bathroom Faucet',
      verbAr: 'فتح / إغلاق',
      verbEn: 'Turn On / Off',
    });

    // Towel Rail & Hanging Cloth Towel on North Annex Wall (X = 4.95, Z = 0.60)
    const towelBar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.52, 8), chromeMat);
    towelBar.rotation.z = Math.PI / 2;
    towelBar.position.set(4.95, 1.38, 0.62);
    const towel = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.48, 0.035),
      new THREE.MeshStandardMaterial({ color: 0xc4baa3, roughness: 0.94 }),
    );
    towel.position.set(4.95, 1.16, 0.63);
    this.group.add(towelBar, towel);

    // REAL-TIME PLANAR REFLECTION MIRROR (Reflector) on East Annex Wall (X = 6.48, Y = 1.68, Z = 2.68)
    const mirrorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.82, 0.64), darkWalnutMat);
    mirrorFrame.position.set(6.5, 1.68, 2.68);
    this.group.add(mirrorFrame);

    this.mirrorReflector = new Reflector(new THREE.PlaneGeometry(0.54, 0.72), {
      clipBias: 0.003,
      textureWidth: isSoftwareGl ? 256 : 512,
      textureHeight: isSoftwareGl ? 256 : 512,
      color: 0x9ea8aa,
      multisample: isSoftwareGl ? 0 : 2,
    });
    this.mirrorReflector.position.set(6.47, 1.68, 2.68);
    this.mirrorReflector.rotation.y = -Math.PI / 2;

    // Enable Layer 1 on the Reflector's internal reflection camera so player head/face/collar reflect cleanly
    const origMirrorOnBeforeRender = this.mirrorReflector.onBeforeRender;
    this.mirrorReflector.onBeforeRender = (
      renderer,
      scene,
      camera,
      geometry,
      material,
      group,
    ) => {
      this.mirrorReflector.getReflectionCamera(camera).layers.enable(1);
      origMirrorOnBeforeRender.call(
        this.mirrorReflector,
        renderer,
        scene,
        camera,
        geometry,
        material,
        group,
      );
    };
    this.mirrorReflector.visible = false;
    this.group.add(this.mirrorReflector);

    this.interactables.push({
      id: 'cabin_mirror',
      mesh: this.mirrorReflector,
      labelAr: 'مرآة الحمام',
      labelEn: 'Bathroom Mirror',
      verbAr: 'تأمل',
      verbEn: 'Inspect',
    });

    // =========================================================================
    // 7. STONE FIREPLACE, ANIMATED FLAMES, CONTINUOUS CHIMNEY, FIREWOOD & AXE
    // =========================================================================
    const hearthBase = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.14, 0.88), stoneMat);
    hearthBase.position.set(-0.35, 0.34, -2.95);
    const hearthSlabLip = new THREE.Mesh(new THREE.BoxGeometry(1.71, 0.05, 0.94), stoneMat);
    hearthSlabLip.position.set(-0.35, 0.39, -2.93);
    const fireboxBack = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.45, 0.42), stoneMat);
    fireboxBack.position.set(-0.35, 1.08, -3.12);
    const fireboxL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.2, 0.42), stoneMat);
    fireboxL.position.set(-0.96, 0.96, -2.85);
    const fireboxR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.2, 0.42), stoneMat);
    fireboxR.position.set(0.26, 0.96, -2.85);
    const mantel = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.12, 0.56), darkWalnutMat);
    mantel.position.set(-0.35, 1.56, -2.96);
    // Proud exterior chimney stack (X = -0.64, Z = -3.42) clears back wall/gable and main ridge cap
    const chimneyCore = new THREE.Mesh(new THREE.BoxGeometry(0.68, 5.68, 0.72), mortarMat);
    chimneyCore.position.set(-0.64, 3.08, -3.42);
    chimneyCore.castShadow = true;
    // Interior mantel upper stonework face stays smooth & flush behind framed photos
    const chimneyInteriorFace = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.9, 0.06), stoneMat);
    chimneyInteriorFace.position.set(-0.35, 2.55, -2.88);
    const chimneyCrownLower = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.1, 0.84), stoneMat);
    chimneyCrownLower.position.set(-0.64, 5.88, -3.42);
    const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.11, 0.94), stoneMat);
    chimneyCap.position.set(-0.64, 5.97, -3.42);
    const fluePotL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.24, 12), terracottaMat);
    fluePotL.position.set(-0.8, 6.13, -3.42);
    const fluePotR = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.24, 12), terracottaMat);
    fluePotR.position.set(-0.48, 6.13, -3.42);
    // Weathered zinc flashing collar where chimney pierces the North roof slope
    const chimneyFlashing = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, 0.9), flashingMetalMat);
    chimneyFlashing.position.set(-0.64, 4.86, -3.42);
    chimneyFlashing.rotation.z = roofAngle;
    this.group.add(
      hearthBase,
      hearthSlabLip,
      fireboxBack,
      fireboxL,
      fireboxR,
      mantel,
      chimneyCore,
      chimneyInteriorFace,
      chimneyCrownLower,
      chimneyCap,
      fluePotL,
      fluePotR,
      chimneyFlashing,
    );

    // Charred firewood inside firebox
    for (const [fx, ry] of [[-0.44, 0.2], [-0.26, -0.25]] as const) {
      const fLog = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.44, 7), darkWalnutMat);
      fLog.rotation.z = Math.PI / 2;
      fLog.rotation.y = ry;
      fLog.position.set(fx, 0.46, -2.84);
      this.group.add(fLog);
    }

    this.hearthEmbers = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 10, 8),
      new THREE.MeshStandardMaterial({
        color: 0xff8b3d,
        emissive: 0xff5a1f,
        emissiveIntensity: 2.0,
      }),
    );
    this.hearthEmbers.scale.set(1.4, 0.45, 0.9);
    this.hearthEmbers.position.set(-0.35, 0.45, -2.84);
    this.group.add(this.hearthEmbers);

    // 3 Dynamic Animated Flame Tongues inside Hearth
    for (let i = 0; i < 3; i++) {
      const flameMat = new THREE.MeshBasicMaterial({
        color: i === 1 ? 0xffe48c : 0xff7b24,
        transparent: true,
        opacity: 0.86,
      });
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.08 - i * 0.012, 0.28 + (i === 1 ? 0.08 : 0), 7), flameMat);
      flame.position.set(-0.46 + i * 0.11, 0.58, -2.84 + (i === 1 ? 0.02 : -0.02));
      this.group.add(flame);
      this.hearthFlames.push(flame);
    }

    this.hearthLight = new THREE.PointLight(0xff8e3c, 2.0, 9.0, 1.7);
    this.hearthLight.position.set(-0.35, 0.84, -2.52);
    this.group.add(this.hearthLight);

    // Stacked Firewood Logs + Resting Small Axe next to fireplace (X = 0.72, Z = -3.02)
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3 - (row % 2); col++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.42, 7), agedTimberMat);
        log.rotation.x = Math.PI / 2;
        log.position.set(0.58 + col * 0.13 + (row % 2) * 0.06, 0.34 + row * 0.1, -3.02);
        this.group.add(log);
      }
    }
    const axeGroup = new THREE.Group();
    axeGroup.position.set(0.95, 0.56, -2.92);
    axeGroup.rotation.z = -0.35;
    axeGroup.rotation.y = 0.25;
    const axeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.56, 7), agedTimberMat);
    const axeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.03), ironMat);
    axeBlade.position.set(-0.05, 0.23, 0);
    axeGroup.add(axeHandle, axeBlade);
    this.group.add(axeGroup);

    this.addStaticCollider(-1.2, 0.52, 0.27, 2.2, -3.35, -2.52);

    // =========================================================================
    // 8. LIVING, SLEEPING & WATCHER'S STUDY CORNERS (Main Room)
    // =========================================================================
    // A. NW Sleeping Corner: Wooden Bed (-2.85, 0.27, -2.08) + 2 Pillows + Quilted Blanket
    const bedGroup = new THREE.Group();
    bedGroup.position.set(-2.85, 0.27, -2.08);
    const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.26, 2.06), darkWalnutMat);
    bedFrame.position.y = 0.25;
    bedFrame.castShadow = true;
    for (const lx of [-0.62, 0.62]) {
      for (const lz of [-0.96, 0.96]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.24, 0.09), darkWalnutMat);
        leg.position.set(lx, 0.12, lz);
        bedGroup.add(leg);
      }
    }
    const headboard = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.96, 0.1), darkWalnutMat);
    headboard.position.set(0, 0.58, -0.98);
    const footboard = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.48, 0.08), darkWalnutMat);
    footboard.position.set(0, 0.32, 0.99);
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.2, 1.88), mattressMat);
    mattress.position.y = 0.44;
    const quilt = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.23, 1.34), quiltMat);
    quilt.position.set(0, 0.46, 0.25);
    const quiltFold = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.05, 0.14), mattressMat);
    quiltFold.position.set(0, 0.56, -0.39);
    const pillowL = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.13, 0.34), mattressMat);
    pillowL.position.set(-0.3, 0.59, -0.68);
    pillowL.rotation.y = 0.08;
    const pillowR = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.13, 0.34), mattressMat);
    pillowR.position.set(0.3, 0.59, -0.66);
    pillowR.rotation.y = -0.1;
    bedGroup.add(bedFrame, headboard, footboard, mattress, quilt, quiltFold, pillowL, pillowR);
    this.group.add(bedGroup);
    this.addStaticCollider(-3.55, -2.14, 0.27, 1.25, -3.15, -1.03);

    this.interactables.push({
      id: 'cabin_bed',
      mesh: mattress,
      labelAr: 'النوم في السرير',
      labelEn: 'Sleep in Bed',
      verbAr: 'نوم',
      verbEn: 'Sleep',
    });

    // Nightstand + Reading Book + Glowing Candle + Vintage Alarm Clock (-1.75, 0.27, -2.92)
    const nightstand = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.58, 0.46), darkWalnutMat);
    nightstand.position.set(-1.75, 0.56, -2.92);
    const book1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.04, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x5c342b, roughness: 0.88 }),
    );
    book1.position.set(-1.82, 0.87, -2.92);
    book1.rotation.y = 0.22;
    const candleWax = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.032, 0.11, 8),
      ceramicMat,
    );
    candleWax.position.set(-1.6, 0.905, -2.98);
    this.candleFlame = new THREE.Mesh(
      new THREE.SphereGeometry(0.018, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffd066 }),
    );
    this.candleFlame.position.set(-1.6, 0.98, -2.98);
    const alarmClockBody = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.035, 12), brassMat);
    alarmClockBody.rotation.x = Math.PI / 2;
    alarmClockBody.position.set(-1.64, 0.895, -2.8);
    this.group.add(nightstand, book1, candleWax, this.candleFlame, alarmClockBody);
    this.addStaticCollider(-2.02, -1.48, 0.27, 0.95, -3.18, -2.66);

    // Woven Floor Rug (-1.1, 0.275, 0.5)
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.8), rugMat);
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(-1.1, 0.276, 0.5);
    rug.receiveShadow = true;
    this.group.add(rug);

    // Comfortable Wooden Armchair (-1.65, 0.27, 1.35) angled toward fireplace
    const armchair = this.buildArmchair(darkWalnutMat, quiltMat);
    armchair.position.set(-1.65, 0.27, 1.35);
    armchair.rotation.y = 0.38;
    this.group.add(armchair);
    this.addStaticCollider(-2.02, -1.28, 0.27, 1.15, 0.98, 1.72);

    // SW Wooden Wardrobe (-3.68, 0.27, 1.95) with rail, coat, shirt, trousers, boots, toolbox
    const wardrobeGroup = new THREE.Group();
    wardrobeGroup.position.set(-3.68, 0.27, 1.95);
    const wBody = new THREE.Mesh(new THREE.BoxGeometry(0.62, 2.02, 1.24), darkWalnutMat);
    wBody.position.set(-0.04, 1.01, 0);
    const wRail = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.08, 8), ironMat);
    wRail.rotation.x = Math.PI / 2;
    wRail.position.set(0.04, 1.76, 0);
    const hangCoat = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.78, 0.36),
      new THREE.MeshStandardMaterial({ color: 0x3b4838, roughness: 0.9 }),
    );
    hangCoat.position.set(0.04, 1.36, -0.25);
    const hangShirt = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.62, 0.32),
      new THREE.MeshStandardMaterial({ color: 0x734232, roughness: 0.88 }),
    );
    hangShirt.position.set(0.04, 1.42, 0.22);
    const foldedTrousers = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.12, 0.38),
      new THREE.MeshStandardMaterial({ color: 0x2c333b, roughness: 0.9 }),
    );
    foldedTrousers.position.set(0.04, 0.56, -0.25);
    const toolbox = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.16, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x6b2f24, roughness: 0.65, metalness: 0.45 }),
    );
    toolbox.position.set(0.05, 0.18, 0.28);
    const wShelf = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 1.12), agedTimberMat);
    wShelf.position.set(0.02, 0.48, 0);
    wardrobeGroup.add(wBody, wRail, hangCoat, hangShirt, foldedTrousers, toolbox, wShelf);

    this.wardrobeDoorL.position.set(0.28, 1.01, -0.6);
    const wdL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.9, 0.58), sidingMat);
    wdL.position.set(0, 0, 0.29);
    const wKnobL = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), brassMat);
    wKnobL.position.set(0.03, 0, 0.52);
    this.wardrobeDoorL.add(wdL, wKnobL);

    this.wardrobeDoorR.position.set(0.28, 1.01, 0.6);
    const wdR = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.9, 0.58), sidingMat);
    wdR.position.set(0, 0, -0.29);
    const wKnobR = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), brassMat);
    wKnobR.position.set(0.03, 0, -0.52);
    this.wardrobeDoorR.add(wdR, wKnobR);

    wardrobeGroup.add(this.wardrobeDoorL, this.wardrobeDoorR);
    this.group.add(wardrobeGroup);
    this.addStaticCollider(-4.06, -3.32, 0.27, 2.3, 1.28, 2.62);

    this.interactables.push({
      id: 'cabin_wardrobe',
      mesh: wdL,
      labelAr: 'خزانة الملابس',
      labelEn: 'Wardrobe',
      verbAr: 'فتح / إغلاق',
      verbEn: 'Open / Close',
    });

    // Storage Chest (-3.62, 0.27, 0.45)
    const chestBase = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.42, 0.92), agedTimberMat);
    chestBase.position.set(-3.62, 0.48, 0.45);
    this.chestLidPivot.position.set(-3.88, 0.69, 0.45);
    const chestLid = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.94), darkWalnutMat);
    chestLid.position.set(0.26, 0.04, 0);
    const chestLatch = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 0.08), brassMat);
    chestLatch.position.set(0.54, 0, 0);
    this.chestLidPivot.add(chestLid, chestLatch);
    this.group.add(chestBase, this.chestLidPivot);
    this.addStaticCollider(-3.95, -3.32, 0.27, 0.85, -0.05, 0.95);

    this.interactables.push({
      id: 'cabin_chest',
      mesh: chestLid,
      labelAr: 'صندوق التخزين',
      labelEn: 'Storage Chest',
      verbAr: 'فتح / إغلاق',
      verbEn: 'Open / Close',
    });

    // =========================================================================
    // 8B. SE WATCHER'S STUDY CORNER (X = 2.72, Z = 2.75) + WALL CORKBOARD
    // =========================================================================
    const deskGroup = new THREE.Group();
    deskGroup.position.set(2.72, 0.27, 2.75);
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.07, 0.84), sidingMat);
    deskTop.position.y = 0.75;
    deskTop.castShadow = true;
    deskGroup.add(deskTop);
    for (const lx of [-0.62, 0.62]) {
      for (const lz of [-0.34, 0.34]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.75, 0.07), darkWalnutMat);
        leg.position.set(lx, 0.375, lz);
        deskGroup.add(leg);
      }
    }
    this.group.add(deskGroup);
    this.addStaticCollider(1.98, 3.46, 0.27, 1.15, 2.3, 3.2);

    // Oil Lantern on Watcher Desk (3.22, 1.09, 2.88)
    const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.06, 12), brassMat);
    lanternBase.position.set(3.22, 1.09, 2.88);
    const lanternCage = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.17, 8, 1, true), glassMat);
    lanternCage.position.set(3.22, 1.2, 2.88);
    this.lanternFlame = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xffd382, emissive: 0xff9b2f, emissiveIntensity: 2.3 }),
    );
    this.lanternFlame.position.set(3.22, 1.17, 2.88);
    const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.08, 12), brassMat);
    lanternCap.position.set(3.22, 1.32, 2.88);
    this.group.add(lanternBase, lanternCage, this.lanternFlame, lanternCap);

    this.lanternLight = new THREE.PointLight(0xffb45c, 2.9, 12, 1.6);
    this.lanternLight.position.set(3.0, 1.35, 2.65);
    this.group.add(this.lanternLight);

    this.interactables.push({
      id: 'cabin_lantern',
      mesh: lanternBase,
      labelAr: 'المصباح الزيتي',
      labelEn: 'Oil Lantern',
      verbAr: 'تشغيل / إطفاء',
      verbEn: 'Toggle',
    });

    // Old Caretaker Ledger + Loose Papers + Mug on Desk
    this.ledgerMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.04, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x5f3822, roughness: 0.85 }),
    );
    this.ledgerMesh.position.set(2.42, 1.08, 2.68);
    this.ledgerMesh.rotation.y = 0.25;
    const deskPaper = new THREE.Mesh(
      new THREE.PlaneGeometry(0.22, 0.28),
      new THREE.MeshStandardMaterial({ color: 0xe6dbc0, roughness: 0.92 }),
    );
    deskPaper.rotation.x = -Math.PI / 2;
    deskPaper.rotation.z = -0.18;
    deskPaper.position.set(2.74, 1.06, 2.72);
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.09, 10), ceramicMat);
    mug.position.set(3.16, 1.1, 2.55);
    this.group.add(this.ledgerMesh, deskPaper, mug);

    this.interactables.push({
      id: 'cabin_ledger',
      mesh: this.ledgerMesh,
      labelAr: 'دفتر المراقب القديم',
      labelEn: 'Caretaker Ledger',
      verbAr: 'قراءة',
      verbEn: 'Read',
    });

    // Persistent Leather Notebook on Desk (2.14, 1.08, 2.8)
    this.notebookGroup.position.set(2.14, 1.08, 2.8);
    this.notebookGroup.rotation.y = 0.22;
    const nbCover = new THREE.Mesh(
      new THREE.BoxGeometry(0.25, 0.034, 0.32),
      new THREE.MeshStandardMaterial({ color: 0x3b2214, roughness: 0.78 }),
    );
    const nbPages = new THREE.Mesh(
      new THREE.BoxGeometry(0.225, 0.026, 0.295),
      new THREE.MeshStandardMaterial({ color: 0xe9ddc1, roughness: 0.92 }),
    );
    nbPages.position.set(0.008, 0.002, 0);
    const nbClasp = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.038, 0.045), brassMat);
    nbClasp.position.set(0.125, 0.004, 0);
    const nbRibbon = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, 0.005, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x8f2424, roughness: 0.85 }),
    );
    nbRibbon.position.set(0.03, 0.019, 0.15);
    this.notebookGroup.add(nbCover, nbPages, nbClasp, nbRibbon);
    this.group.add(this.notebookGroup);

    this.interactables.push({
      id: 'cabin_notebook',
      mesh: nbCover,
      labelAr: 'دفتر الملاحظات الجلدي',
      labelEn: 'Leather Notebook',
      verbAr: 'فتح وقراءة',
      verbEn: 'Open & Read',
    });

    // Study Desk Astrolabe Calibration Spot (2.94, 1.065, 2.6)
    const astroPlate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.12, 0.015, 14),
      brassMat,
    );
    astroPlate.position.set(2.94, 1.065, 2.6);
    this.group.add(astroPlate);

    this.astrolabeMesh.position.set(2.94, 1.18, 2.6);
    const astroRing1 = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.01, 8, 20), brassMat);
    const astroRing2 = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.008, 8, 18), brassMat);
    astroRing2.rotation.y = Math.PI * 0.4;
    const astroCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xffe49c, emissive: 0xd49b2f, emissiveIntensity: 0.9 }),
    );
    this.astrolabeMesh.add(astroRing1, astroRing2, astroCore);
    this.astrolabeMesh.visible = false;
    this.group.add(this.astrolabeMesh);

    this.interactables.push({
      id: 'cabin_astrolabe_spot',
      mesh: astroPlate,
      labelAr: 'منصة معايرة الإسطرلاب',
      labelEn: 'Astrolabe Calibration Stand',
      verbAr: 'معايرة',
      verbEn: 'Calibrate',
    });

    // Wall Corkboard on East Main Wall beside Study Desk (X = 4.05, Y = 1.66, Z = 2.65)
    const corkFrame = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.82, 1.16), darkWalnutMat);
    corkFrame.position.set(4.06, 1.66, 2.65);
    const corkFace = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.72), corkMat);
    corkFace.rotation.y = -Math.PI / 2;
    corkFace.position.set(4.035, 1.66, 2.65);
    this.group.add(corkFrame, corkFace);

    this.interactables.push({
      id: 'cabin_corkboard',
      mesh: corkFace,
      labelAr: 'لوحة الملاحظات والصور',
      labelEn: 'Corkboard & Photos',
      verbAr: 'تأمل',
      verbEn: 'Inspect',
    });

    // Wooden Desk Chair (2.72, 0.27, 1.92) facing +Z toward desk
    const chair = this.buildChair(darkWalnutMat);
    chair.position.set(2.72, 0.27, 1.92);
    chair.rotation.y = Math.PI;
    this.group.add(chair);
    this.interactables.push({
      id: 'cabin_chair',
      mesh: chair,
      labelAr: 'الكرسي الخشبي',
      labelEn: 'Wooden Chair',
      verbAr: 'جلوس',
      verbEn: 'Sit Down',
    });

    // Hearth Crystal Pedestal (beside fireplace at 0.58, 0.42, -2.55)
    const pedestalStone = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.22, 8), stoneMat);
    pedestalStone.position.set(0.58, 0.38, -2.55);
    const pedestalRing = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.03, 12), brassMat);
    pedestalRing.position.set(0.58, 0.5, -2.55);
    this.group.add(pedestalStone, pedestalRing);

    this.hearthCrystalMesh.position.set(0.58, 0.66, -2.55);
    const crystalCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.12, 0),
      new THREE.MeshStandardMaterial({
        color: 0x8ae8ff,
        emissive: 0x2ca8e0,
        emissiveIntensity: 1.4,
        roughness: 0.15,
        metalness: 0.12,
      }),
    );
    crystalCore.scale.set(0.75, 1.45, 0.75);
    this.hearthCrystalMesh.add(crystalCore);
    this.hearthCrystalMesh.visible = false;
    this.group.add(this.hearthCrystalMesh);

    this.interactables.push({
      id: 'cabin_hearth_pedestal',
      mesh: pedestalStone,
      labelAr: 'قاعدة الموقد البلورية',
      labelEn: 'Hearth Crystal Pedestal',
      verbAr: 'تثبيت البلورة',
      verbEn: 'Place Crystal',
    });

    // Mantel World Token Keepsakes (-0.35, 1.66, -2.85)
    const tokenSpecs: Array<[WorldId, number, number]> = [
      ['vortex_island', -0.78, 0x2b85b3],
      ['frozen_valley', -0.62, 0x7bd8ff],
      ['forgotten_forest', -0.46, 0x628c45],
      ['desert_silence', -0.24, 0xd4a448],
      ['sunken_coast', -0.08, 0x3f6b70],
      ['endless_meadow', 0.08, 0x9bd178],
    ];
    for (const [wId, tx, color] of tokenSpecs) {
      const tok = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.042, 0),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.25,
          roughness: 0.35,
          metalness: 0.4,
        }),
      );
      tok.position.set(tx, 1.66, -2.85);
      tok.visible = false;
      this.group.add(tok);
      this.trophyTokens[wId] = tok;
    }

    // Chest of Drawers beside living wall (-2.65, 0.27, 2.96)
    const chestDrawersBody = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.92, 0.5), darkWalnutMat);
    chestDrawersBody.position.set(-2.65, 0.73, 2.96);
    this.drawerGroup.position.set(-2.65, 0.95, 2.96);
    const drawerFace = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.22, 0.44), sidingMat);
    const dKnob = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), brassMat);
    dKnob.position.set(0, 0, -0.24);
    this.drawerGroup.add(drawerFace, dKnob);
    this.group.add(chestDrawersBody, this.drawerGroup);
    this.addStaticCollider(-3.16, -2.14, 0.27, 1.25, 2.68, 3.26);

    this.interactables.push({
      id: 'cabin_drawer',
      mesh: drawerFace,
      labelAr: 'درج الطاولة',
      labelEn: 'Drawer',
      verbAr: 'فتح / إغلاق',
      verbEn: 'Open / Close',
    });

    // Wall Clock on Left Wall (-4.06, 2.15, 1.25)
    const clockBody = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 16), darkWalnutMat);
    clockBody.rotation.z = Math.PI / 2;
    clockBody.position.set(-4.06, 2.15, 1.25);
    const clockFace = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.065, 16), mattressMat);
    clockFace.rotation.z = Math.PI / 2;
    clockFace.position.set(-4.055, 2.15, 1.25);
    this.clockHourHand.position.set(-4.015, 2.15, 1.25);
    const hHand = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.08, 0.015), ironMat);
    hHand.position.y = 0.035;
    this.clockHourHand.add(hHand);
    this.clockMinHand.position.set(-4.01, 2.15, 1.25);
    const mHand = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.12, 0.012), ironMat);
    mHand.position.y = 0.05;
    this.clockMinHand.add(mHand);
    this.group.add(clockBody, clockFace, this.clockHourHand, this.clockMinHand);

    this.interactables.push({
      id: 'cabin_clock',
      mesh: clockFace,
      labelAr: 'ساعة الحائط',
      labelEn: 'Wall Clock',
      verbAr: 'فحص',
      verbEn: 'Inspect',
    });

    // Old Framed Photographs above Mantel (mounted flush on chimney front face Z=-2.85)
    for (const [fx, fy, fz] of [
      [-0.55, 1.98, -2.84],
      [-0.1, 2.04, -2.84],
    ] as const) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.4, 0.03), darkWalnutMat);
      frame.position.set(fx, fy, fz);
      const photo = new THREE.Mesh(
        new THREE.PlaneGeometry(0.24, 0.32),
        new THREE.MeshStandardMaterial({ color: 0x9b8e78, roughness: 0.9 }),
      );
      photo.position.z = 0.018;
      frame.add(photo);
      this.group.add(frame);
    }

    // Old Boots & Backpack beside Front Door (-1.15, 0.27, 2.98)
    for (const bx of [-1.05, -1.2]) {
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.24), darkWalnutMat);
      boot.position.set(bx, 0.35, 3.04);
      this.group.add(boot);
    }
    const oldPack = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.42, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x4f4330, roughness: 0.92 }),
    );
    oldPack.position.set(-1.55, 0.48, 3.05);
    oldPack.rotation.x = -0.15;
    this.group.add(oldPack);

    // =========================================================================
    // 9. KITCHENETTE (X 1.55..4.05, Z -3.25..-2.48) + 3D STOCKED REFRIGERATOR
    // =========================================================================
    const counterBase = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.85, 0.62), darkWalnutMat);
    counterBase.position.set(2.45, 0.695, -2.95);
    const counterTop = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.66), agedTimberMat);
    counterTop.position.set(2.45, 1.15, -2.95);
    this.group.add(counterBase, counterTop);

    // Kitchen Sink & Brass Faucet
    const sinkBasin = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.42), ceramicMat);
    sinkBasin.position.set(1.98, 1.16, -2.95);
    const faucetPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.22, 8), brassMat);
    faucetPipe.position.set(1.98, 1.29, -3.14);
    const faucetSpout = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.14), brassMat);
    faucetSpout.position.set(1.98, 1.38, -3.07);
    this.faucetStream = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.016, 0.2, 6),
      new THREE.MeshStandardMaterial({ color: 0x99d6ea, transparent: true, opacity: 0.72 }),
    );
    this.faucetStream.position.set(1.98, 1.27, -3.01);
    this.faucetStream.visible = false;
    this.group.add(sinkBasin, faucetPipe, faucetSpout, this.faucetStream);

    this.interactables.push({
      id: 'cabin_faucet',
      mesh: faucetPipe,
      labelAr: 'صنبور المطبخ',
      labelEn: 'Kitchen Faucet',
      verbAr: 'فتح / إغلاق',
      verbEn: 'Turn On / Off',
    });

    // Cast-Iron Wood Stove & Cooking Pot (X = 3.68, Z = -2.85)
    const stoveBody = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.86, 0.68), ironMat);
    stoveBody.position.set(3.68, 0.7, -2.85);
    const stovePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.1, 10), ironMat);
    stovePipe.position.set(3.72, 2.18, -2.92);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.16, 12), ironMat);
    pot.position.set(3.64, 1.21, -2.85);
    this.stoveFlame = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xff9f40, emissive: 0xff5a18, emissiveIntensity: 1.8 }),
    );
    this.stoveFlame.position.set(3.68, 0.78, -2.55);
    this.stoveFlame.visible = false;
    this.group.add(stoveBody, stovePipe, pot, this.stoveFlame);

    this.interactables.push({
      id: 'cabin_stove',
      mesh: stoveBody,
      labelAr: 'موقد الطبخ',
      labelEn: 'Cast-Iron Stove',
      verbAr: 'إشعال / إطفاء',
      verbEn: 'Toggle',
    });

    // Kitchen Wall Shelves + Plates + Jars above Fridge (X = 3.94, Z = -0.45)
    const kitchenShelf = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 1.15), sidingMat);
    kitchenShelf.position.set(3.94, 2.18, -0.45);
    this.group.add(kitchenShelf);
    for (let p = 0; p < 4; p++) {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.02, 12), ceramicMat);
      plate.rotation.z = Math.PI / 2 - 0.15;
      plate.position.set(3.97, 2.29, -0.82 + p * 0.11);
      this.group.add(plate);
    }
    for (const [jz, jc] of [[-0.28, 0x3b6e4c], [-0.12, 0x8f4328], [0.02, 0x5c7542]] as const) {
      const jar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 0.13, 8),
        new THREE.MeshStandardMaterial({ color: jc, roughness: 0.35 }),
      );
      jar.position.set(3.93, 2.26, jz);
      this.group.add(jar);
    }
    const cup1 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.09, 10), ceramicMat);
    cup1.position.set(2.65, 1.22, -2.85);
    const bottle1 = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.22, 8), glassMat);
    bottle1.position.set(2.92, 1.29, -2.98);
    this.group.add(cup1, bottle1);

    this.addStaticCollider(1.5, 4.08, 0.27, 1.25, -3.28, -2.48);

    // =========================================================================
    // 9B. STOCKED 3D PHYSICAL REFRIGERATOR (X = 3.70, Z = -0.45, facing -X)
    // =========================================================================
    const fridgeEnamelMat = new THREE.MeshStandardMaterial({
      color: 0xd8dfd9,
      roughness: 0.3,
      metalness: 0.14,
    });
    const fridgeInnerMat = new THREE.MeshStandardMaterial({
      color: 0xdfe8ec,
      roughness: 0.4,
      metalness: 0.05,
    });
    const shelfWireMat = new THREE.MeshStandardMaterial({
      color: 0xbac2c7,
      roughness: 0.3,
      metalness: 0.72,
    });

    const fridgeGroup = new THREE.Group();
    fridgeGroup.position.set(3.7, 0.27, -0.45);

    const fBack = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.66, 0.68), fridgeEnamelMat);
    fBack.position.set(0.3, 0.83, 0);
    const fSideL = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.66, 0.05), fridgeEnamelMat);
    fSideL.position.set(0.02, 0.83, -0.315);
    const fSideR = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.66, 0.05), fridgeEnamelMat);
    fSideR.position.set(0.02, 0.83, 0.315);
    const fBottom = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.68), fridgeEnamelMat);
    fBottom.position.set(0.02, 0.04, 0);
    const fTop = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.68), fridgeEnamelMat);
    fTop.position.set(0.02, 1.62, 0);
    const fInnerBack = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.5, 0.58), fridgeInnerMat);
    fInnerBack.position.set(0.26, 0.83, 0);
    fridgeGroup.add(fBack, fSideL, fSideR, fBottom, fTop, fInnerBack);

    // 3 Wire Shelves inside
    for (const sy of [0.5, 0.92, 1.32]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.018, 0.56), shelfWireMat);
      shelf.position.set(0.01, sy, 0);
      fridgeGroup.add(shelf);
    }

    // Bottom shelf provisions (milk & pickled jar)
    const milkBottle = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.044, 0.2, 10), ceramicMat);
    milkBottle.position.set(0.04, 0.61, -0.14);
    const coldJar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.12, 8),
      new THREE.MeshStandardMaterial({ color: 0x628c6e, roughness: 0.35 }),
    );
    coldJar.position.set(-0.02, 0.57, 0.14);
    fridgeGroup.add(milkBottle, coldJar);

    // Interactive Top-Shelf Water Bottle (fridge_water)
    this.fridgeWaterMesh.position.set(-0.04, 1.43, -0.15);
    const wbBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.038, 0.19, 10),
      new THREE.MeshStandardMaterial({ color: 0x7fd2ee, transparent: true, opacity: 0.78, roughness: 0.12 }),
    );
    const wbCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.03, 8),
      new THREE.MeshStandardMaterial({ color: 0x1d4f7a, roughness: 0.35 }),
    );
    wbCap.position.y = 0.11;
    this.fridgeWaterMesh.add(wbBody, wbCap);
    fridgeGroup.add(this.fridgeWaterMesh);
    this.interactables.push({
      id: 'fridge_water',
      mesh: wbBody,
      labelAr: 'زجاجة ماء باردة',
      labelEn: 'Chilled Water Bottle',
      verbAr: 'شرب',
      verbEn: 'Drink',
    });

    // Interactive Top-Shelf Canned Provisions (fridge_can)
    this.fridgeCanMesh.position.set(-0.05, 1.39, 0.14);
    const canBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.12, 12),
      new THREE.MeshStandardMaterial({ color: 0xc24938, roughness: 0.38, metalness: 0.45 }),
    );
    const canLabel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.046, 0.046, 0.07, 12),
      new THREE.MeshStandardMaterial({ color: 0xe6d5b2, roughness: 0.7 }),
    );
    this.fridgeCanMesh.add(canBody, canLabel);
    fridgeGroup.add(this.fridgeCanMesh);
    this.interactables.push({
      id: 'fridge_can',
      mesh: canBody,
      labelAr: 'علبة طعام محفوظ',
      labelEn: 'Preserved Ration Can',
      verbAr: 'تناول',
      verbEn: 'Eat',
    });

    // Interactive Middle-Shelf Fresh Apple (fridge_apple)
    this.fridgeAppleMesh.position.set(-0.07, 0.98, 0.17);
    const appleBody = new THREE.Mesh(
      new THREE.SphereGeometry(0.046, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xb82e2a, roughness: 0.32 }),
    );
    const appleStem = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.005, 0.03, 5), darkWalnutMat);
    appleStem.position.y = 0.05;
    this.fridgeAppleMesh.add(appleBody, appleStem);
    fridgeGroup.add(this.fridgeAppleMesh);
    this.interactables.push({
      id: 'fridge_apple',
      mesh: appleBody,
      labelAr: 'تفاحة طازجة',
      labelEn: 'Crisp Apple',
      verbAr: 'تناول',
      verbEn: 'Eat',
    });

    // Middle Shelf Fish Storage Tray (fridge_fish_slot) + Vortex Fish 3D mesh
    const fishTray = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.025, 0.28),
      new THREE.MeshStandardMaterial({ color: 0xb8ccd4, roughness: 0.3 }),
    );
    fishTray.position.set(-0.02, 0.945, -0.06);
    fridgeGroup.add(fishTray);

    this.fridgeFishMesh.position.set(0.0, 1.0, -0.06);
    const fBodyMat = new THREE.MeshStandardMaterial({
      color: 0x3596b8,
      emissive: 0x165e7d,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.25,
    });
    const fishBody = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), fBodyMat);
    fishBody.scale.set(0.7, 0.62, 2.05);
    const fishTail = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.11, 5), fBodyMat);
    fishTail.rotation.x = Math.PI / 2;
    fishTail.scale.set(0.35, 1, 1);
    fishTail.position.set(0, 0, -0.17);
    const fishFin = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.08, 4), fBodyMat);
    fishFin.position.set(0, 0.055, -0.02);
    this.fridgeFishMesh.add(fishBody, fishTail, fishFin);
    this.fridgeFishMesh.visible = false;
    fridgeGroup.add(this.fridgeFishMesh);

    this.interactables.push({
      id: 'fridge_fish_slot',
      mesh: fishTray,
      labelAr: 'رف حفظ السمك',
      labelEn: 'Chilled Fish Tray',
      verbAr: 'وضع / فحص',
      verbEn: 'Store / Inspect',
    });

    // Interior cool PointLight
    this.fridgeLight = new THREE.PointLight(0xd2f1ff, 0, 2.8, 2);
    this.fridgeLight.position.set(-0.05, 1.42, 0);
    fridgeGroup.add(this.fridgeLight);

    // Hinged Fridge Door (hinge at (-0.29, 0.83, -0.32), swings cleanly open toward -Z)
    this.fridgeDoorPivot.position.set(-0.29, 0.83, -0.32);
    const fDoorLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.64, 0.68), fridgeEnamelMat);
    fDoorLeaf.position.set(0, 0, 0.32);
    fDoorLeaf.castShadow = true;
    const fGasket = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 1.58, 0.62),
      new THREE.MeshStandardMaterial({ color: 0xaeb5b0, roughness: 0.85 }),
    );
    fGasket.position.set(0.035, 0, 0.32);
    const fHandle = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.34, 0.03), chromeMat);
    fHandle.position.set(-0.048, 0.14, 0.56);
    const fEmblem = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.04, 0.12), chromeMat);
    fEmblem.position.set(-0.032, 0.52, 0.32);
    this.fridgeDoorPivot.add(fDoorLeaf, fGasket, fHandle, fEmblem);
    fridgeGroup.add(this.fridgeDoorPivot);

    this.group.add(fridgeGroup);
    this.addStaticCollider(3.34, 4.08, 0.27, 2.05, -0.82, -0.06);

    this.interactables.push({
      id: 'cabin_fridge',
      mesh: fDoorLeaf,
      labelAr: 'ثلاجة المطبخ',
      labelEn: 'Kitchen Refrigerator',
      verbAr: 'فحص / فتح',
      verbEn: 'Inspect / Open',
    });

    // =========================================================================
    // 10. MOVABLE PHYSICS PROPS (Pushable Crate & Stool with Gravity)
    // =========================================================================
    const crateMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.46), agedTimberMat);
    crateMesh.castShadow = true;
    crateMesh.receiveShadow = true;
    this.group.add(crateMesh);
    this.movableProps.push({
      id: 'wooden_crate',
      mesh: crateMesh,
      lx: -0.95,
      ly: 0.27,
      lz: 2.35,
      vx: 0,
      vy: 0,
      vz: 0,
      halfW: 0.23,
      halfH: 0.22,
      halfD: 0.23,
    });

    const stoolMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.44, 10), darkWalnutMat);
    stoolMesh.castShadow = true;
    this.group.add(stoolMesh);
    this.movableProps.push({
      id: 'kitchen_stool',
      mesh: stoolMesh,
      lx: 2.15,
      ly: 0.27,
      lz: -1.65,
      vx: 0,
      vy: 0,
      vz: 0,
      halfW: 0.21,
      halfH: 0.22,
      halfD: 0.21,
    });
  }

  private addExactWall(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    minZ: number,
    maxZ: number,
    mat: THREE.Material,
  ): void {
    const w = maxX - minX;
    const h = maxY - minY;
    const d = maxZ - minZ;
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(cx, cy, cz);
    m.castShadow = true;
    m.receiveShadow = true;
    this.group.add(m);
    this.addStaticCollider(minX, maxX, minY, maxY, minZ, maxZ);
  }

  private addStaticCollider(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    minZ: number,
    maxZ: number,
  ): void {
    this.localColliders.push({ minX, maxX, minY, maxY, minZ, maxZ, tag: 'static' });
  }

  private addWindowAssembly(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rotY: number,
    frameMat: THREE.Material,
    glassMat: THREE.Material,
    curtainMat: THREE.Material,
    hasCurtains: boolean,
  ): void {
    const winGroup = new THREE.Group();
    winGroup.position.set(x, y, z);
    winGroup.rotation.y = rotY;

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.08, h - 0.08), glassMat);
    winGroup.add(glass);

    const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.05, h, 0.07), frameMat);
    const mullionH = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, 0.07), frameMat);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.06, 0.34), frameMat);
    sill.position.y = -h / 2;
    const headTrim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.07, 0.3), frameMat);
    headTrim.position.y = h / 2;
    winGroup.add(mullionV, mullionH, sill, headTrim);

    for (const sx of [-1, 1]) {
      const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.28, h, 0.04), frameMat);
      shutter.position.set(sx * (w / 2 + 0.16), 0, -0.14);
      winGroup.add(shutter);
    }

    if (hasCurtains) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, w + 0.34, 6), frameMat);
      rod.rotation.z = Math.PI / 2;
      rod.position.set(0, h / 2 + 0.08, 0.17);
      winGroup.add(rod);

      const cLeft = new THREE.Mesh(new THREE.BoxGeometry(0.32, h + 0.18, 0.03), curtainMat);
      cLeft.position.set(-w / 2 + 0.08, -0.02, 0.17);
      const cRight = new THREE.Mesh(new THREE.BoxGeometry(0.32, h + 0.18, 0.03), curtainMat);
      cRight.position.set(w / 2 - 0.08, -0.02, 0.17);
      winGroup.add(cLeft, cRight);
      this.curtainsLeft.push(cLeft);
      this.curtainsRight.push(cRight);

      this.interactables.push({
        id: 'cabin_curtains',
        mesh: cLeft,
        labelAr: 'الستائر',
        labelEn: 'Window Curtains',
        verbAr: 'سحب / فتح',
        verbEn: 'Open / Close',
      });
    }

    this.group.add(winGroup);
  }

  private buildChair(mat: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.46), mat);
    seat.position.y = 0.46;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.5, 0.06), mat);
    back.position.set(0, 0.74, 0.2);
    g.add(seat, back);
    for (const lx of [-0.19, 0.19]) {
      for (const lz of [-0.19, 0.19]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.46, 0.05), mat);
        leg.position.set(lx, 0.23, lz);
        g.add(leg);
      }
    }
    return g;
  }

  private buildArmchair(woodMat: THREE.Material, cushionMat: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.16, 0.66), woodMat);
    base.position.y = 0.24;
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.12, 0.56), cushionMat);
    cushion.position.y = 0.38;
    const backCushion = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.48, 0.12), cushionMat);
    backCushion.position.set(0, 0.64, -0.24);
    backCushion.rotation.x = -0.12;
    g.add(base, cushion, backCushion);
    for (const ax of [-0.31, 0.31]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.64), woodMat);
      arm.position.set(ax, 0.46, 0);
      g.add(arm);
    }
    return g;
  }

  public setPlacement(x: number, y: number, z: number, yaw: number): void {
    this.group.position.set(x, y, z);
    this.group.rotation.y = yaw;
    this.group.updateMatrixWorld(true);
    this._invQuat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -yaw);
  }

  public worldToLocal(wx: number, wy: number, wz: number): { lx: number; ly: number; lz: number } {
    this._tmpVec.set(
      wx - this.group.position.x,
      wy - this.group.position.y,
      wz - this.group.position.z,
    );
    this._tmpVec.applyQuaternion(this._invQuat);
    return { lx: this._tmpVec.x, ly: this._tmpVec.y, lz: this._tmpVec.z };
  }

  public isPointInside(wx: number, wz: number): boolean {
    const { lx, lz } = this.worldToLocal(wx, 0, wz);
    const inMain = Math.abs(lx) < 4.12 && Math.abs(lz) < 3.32;
    const inAnnex = lx >= 4.08 && lx <= 6.56 && lz >= 0.52 && lz <= 3.28;
    return inMain || inAnnex;
  }

  public getWalkableFloorY(wx: number, wz: number): number | null {
    const { lx, lz } = this.worldToLocal(wx, 0, wz);
    const base = this.group.position.y;
    // Main cabin floor
    if (Math.abs(lx) <= 4.18 && Math.abs(lz) <= 3.38) {
      return base + 0.27;
    }
    // Detached East bathroom annex floor
    if (lx > 4.08 && lx <= 6.58 && lz >= 0.45 && lz <= 3.35) {
      return base + 0.27;
    }
    // Front porch deck
    if (Math.abs(lx) <= 2.2 && lz > 3.38 && lz <= 4.96) {
      return base + 0.24;
    }
    // Front 3 steps
    if (Math.abs(lx) <= 1.08 && lz > 4.96 && lz <= 5.98) {
      if (lz <= 5.32) return base + 0.16;
      if (lz <= 5.66) return base + 0.09;
      return base + 0.01;
    }
    return null;
  }

  public collidesLocal(wx: number, wy: number, wz: number, radius = 0.34, playerHeight = 1.55): boolean {
    const { lx, ly, lz } = this.worldToLocal(wx, wy, wz);
    if (lx < -4.7 || lx > 7.1 || lz < -3.8 || lz > 5.3) return false;

    for (const box of this.localColliders) {
      if (
        lx + radius > box.minX &&
        lx - radius < box.maxX &&
        lz + radius > box.minZ &&
        lz - radius < box.maxZ &&
        ly + playerHeight > box.minY + 0.05 &&
        ly < box.maxY
      ) {
        return true;
      }
    }

    // Closed front door
    if (!this.doorOpen && Math.abs(lx) < 0.62 && Math.abs(lz - 3.4) < 0.16 + radius && ly < 2.45) {
      return true;
    }
    // Closed bathroom annex door (X = 4.20, Z in [1.05, 1.95])
    if (
      !this.bathDoorOpen &&
      Math.abs(lx - 4.2) < 0.14 + radius &&
      lz > 1.05 &&
      lz < 1.95 &&
      ly < 2.35
    ) {
      return true;
    }

    return false;
  }

  public getChairWorldTransform(): { x: number; y: number; z: number; yaw: number } {
    const local = new THREE.Vector3(2.72, 0.27, 1.92);
    local.applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.group.rotation.y);
    local.add(this.group.position);
    return { x: local.x, y: local.y, z: local.z, yaw: this.group.rotation.y + Math.PI };
  }

  public getFridgePeekPose(): { x: number; y: number; z: number; yaw: number } {
    const local = new THREE.Vector3(2.56, 0.27, -0.45);
    local.applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.group.rotation.y);
    local.add(this.group.position);
    return {
      x: local.x,
      y: local.y,
      z: local.z,
      yaw: this.group.rotation.y - Math.PI * 0.5,
    };
  }

  public getBedDescriptor(): BedDescriptor {
    const worldCenter = new THREE.Vector3(-2.85, 0.27, -2.08);
    worldCenter.applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.group.rotation.y);
    worldCenter.add(this.group.position);
    return {
      centerX: worldCenter.x,
      floorY: worldCenter.y,
      centerZ: worldCenter.z,
      yaw: this.group.rotation.y,
      width: 1.36,
      length: 2.04,
      mattressTopY: worldCenter.y + 0.54,
      pillowLocalZ: -0.68,
      accessibleSides: ['right', 'foot'],
    };
  }

  public getBedWakeWorldTransform(): { x: number; y: number; z: number; yaw: number } {
    const local = new THREE.Vector3(-1.72, 0.27, -1.85);
    local.applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.group.rotation.y);
    local.add(this.group.position);
    return {
      x: local.x,
      y: local.y,
      z: local.z,
      yaw: this.group.rotation.y + Math.PI * 0.5,
    };
  }

  public updatePhysicsAndAnimations(
    dt: number,
    elapsed: number,
    timeOfDay: number,
    playerWx: number,
    playerWy: number,
    playerWz: number,
  ): void {
    const distSqToCabin =
      (playerWx - this.group.position.x) ** 2 + (playerWz - this.group.position.z) ** 2;
    this.mirrorReflector.visible = distSqToCabin < 324;

    // 1. Hinged Front Door, Bathroom Annex Door & Toilet Lid
    this.doorAngle = THREE.MathUtils.damp(this.doorAngle, this.doorOpen ? -Math.PI * 0.48 : 0, 7.5, dt);
    this.doorPivot.rotation.y = this.doorAngle;

    this.bathDoorAngle = THREE.MathUtils.damp(
      this.bathDoorAngle,
      this.bathDoorOpen ? Math.PI * 0.48 : 0,
      7.5,
      dt,
    );
    this.bathDoorPivot.rotation.y = this.bathDoorAngle;

    this.toiletLidAngle = THREE.MathUtils.damp(
      this.toiletLidAngle,
      this.toiletLidOpen ? -Math.PI * 0.52 : 0,
      8.5,
      dt,
    );
    this.toiletLidPivot.rotation.z = this.toiletLidAngle;

    // 2. Drawer, Wardrobe Doors, Storage Chest Lid, Curtains
    this.drawerOffset = THREE.MathUtils.damp(this.drawerOffset, this.drawerOpen ? 0.34 : 0, 9, dt);
    this.drawerGroup.position.z = 2.96 - this.drawerOffset;

    this.wardrobeAngle = THREE.MathUtils.damp(
      this.wardrobeAngle,
      this.wardrobeOpen ? Math.PI * 0.46 : 0,
      7,
      dt,
    );
    this.wardrobeDoorL.rotation.y = this.wardrobeAngle;
    this.wardrobeDoorR.rotation.y = -this.wardrobeAngle;

    this.chestAngle = THREE.MathUtils.damp(this.chestAngle, this.chestOpen ? 1.15 : 0, 7, dt);
    this.chestLidPivot.rotation.z = this.chestAngle;

    this.curtainSlide = THREE.MathUtils.damp(this.curtainSlide, this.curtainsClosed ? 0.24 : 0, 6, dt);
    for (const cl of this.curtainsLeft) cl.scale.x = 1 + this.curtainSlide * 2.5;
    for (const cr of this.curtainsRight) cr.scale.x = 1 + this.curtainSlide * 2.5;

    this.fridgeDoorAngle = THREE.MathUtils.damp(
      this.fridgeDoorAngle,
      this.fridgeOpen ? -Math.PI * 0.64 : 0,
      8.5,
      dt,
    );
    this.fridgeDoorPivot.rotation.y = this.fridgeDoorAngle;
    this.fridgeLight.intensity = THREE.MathUtils.damp(
      this.fridgeLight.intensity,
      this.fridgeOpen ? 1.7 : 0,
      10,
      dt,
    );
    this.fridgeFishMesh.visible = this.hasVortexFishInFridge;
    this.fridgeWaterMesh.visible = this.fridgeWaterAvailable;
    this.fridgeCanMesh.visible = this.fridgeCanAvailable;
    this.fridgeAppleMesh.visible = this.fridgeAppleAvailable;

    if (this.astrolabeMesh.visible) {
      this.astrolabeMesh.rotation.y = elapsed * 0.55;
    }
    if (this.hearthCrystalMesh.visible) {
      this.hearthCrystalMesh.rotation.y = elapsed * 0.7;
      this.hearthCrystalMesh.position.y = 0.66 + Math.sin(elapsed * 2.2) * 0.018;
    }

    // 3. Wall Clock Hands & Wind-Swaying Porch Lantern
    const minuteAngle = -((timeOfDay % 1) * Math.PI * 2);
    const hourAngle = -(((timeOfDay % 12) / 12) * Math.PI * 2);
    this.clockMinHand.rotation.x = minuteAngle;
    this.clockHourHand.rotation.x = hourAngle;

    this.porchLanternPivot.rotation.z = Math.sin(elapsed * 1.45) * 0.05 + Math.sin(elapsed * 2.7) * 0.02;
    this.porchLanternPivot.rotation.x = Math.cos(elapsed * 1.15) * 0.035;
    const isDarkish = timeOfDay < 6.4 || timeOfDay > 17.5;
    this.porchLight.intensity = isDarkish ? 1.45 + Math.sin(elapsed * 8.1) * 0.1 : 0.45;

    // 4. Ledger visibility, Lantern, Candle, Hearth Flames & Faucets
    this.ledgerMesh.visible = !this.ledgerTaken;
    this.stoveFlame.visible = this.stoveOn;
    this.faucetStream.visible = this.faucetOn;
    this.bathFaucetStream.visible = this.bathFaucetOn;
    if (this.faucetOn) {
      this.faucetStream.scale.set(1 + Math.sin(elapsed * 24) * 0.1, 1, 1 + Math.cos(elapsed * 22) * 0.1);
    }
    if (this.bathFaucetOn) {
      this.bathFaucetStream.scale.set(1 + Math.sin(elapsed * 26) * 0.1, 1, 1 + Math.cos(elapsed * 20) * 0.1);
    }

    if (this.lanternOn) {
      const flicker = 1 + Math.sin(elapsed * 9.3) * 0.06 + Math.sin(elapsed * 17.1) * 0.04;
      this.lanternLight.intensity = 2.9 * flicker;
      this.lanternFlame.visible = true;
    } else {
      this.lanternLight.intensity = 0;
      this.lanternFlame.visible = false;
    }

    this.candleFlame.scale.setScalar(0.92 + Math.sin(elapsed * 14.3) * 0.16);

    const hearthFlicker = 0.85 + Math.sin(elapsed * 7.2) * 0.12 + Math.cos(elapsed * 13.4) * 0.08;
    this.hearthLight.intensity = 2.0 * hearthFlicker;
    this.hearthEmbers.scale.setScalar(0.96 + hearthFlicker * 0.06);
    for (let i = 0; i < this.hearthFlames.length; i++) {
      const f = this.hearthFlames[i];
      const wave = Math.sin(elapsed * (8.5 + i * 2.3) + i * 1.4);
      f.scale.set(1 + wave * 0.14, 0.88 + wave * 0.24, 1 - wave * 0.1);
      f.rotation.z = wave * 0.12;
    }

    // 5. Proximity-Gated Bathroom Planar Mirror Reflection
    const { lx: plx, ly: ply, lz: plz } = this.worldToLocal(playerWx, playerWy, playerWz);
    const nearBath = plx > 1.8 && Math.hypot(plx - 5.2, plz - 1.9) < 7.5;
    this.mirrorReflector.visible = nearBath;
    this.bathLight.intensity = nearBath ? 1.15 : 0.35;

    // 6. Movable Physics Props
    for (const prop of this.movableProps) {
      const dx = prop.lx - plx;
      const dz = prop.lz - plz;
      const dist = Math.hypot(dx, dz);
      const minSep = 0.38 + prop.halfW;
      if (dist < minSep && dist > 0.001 && Math.abs(prop.ly - ply) < 0.8) {
        const push = (minSep - dist) * 5.2;
        prop.vx += (dx / dist) * push;
        prop.vz += (dz / dist) * push;
      }

      prop.vy -= 14.0 * dt;
      const nextLx = prop.lx + prop.vx * dt;
      const nextLz = prop.lz + prop.vz * dt;
      const nextLy = prop.ly + prop.vy * dt;

      if (!this.collidesLocalBoxSimple(nextLx, prop.ly, prop.lz, prop.halfW)) {
        prop.lx = THREE.MathUtils.clamp(nextLx, -3.75, 3.75);
      } else {
        prop.vx *= -0.2;
      }
      if (!this.collidesLocalBoxSimple(prop.lx, prop.ly, nextLz, prop.halfD)) {
        prop.lz = THREE.MathUtils.clamp(nextLz, -2.95, 2.95);
      } else {
        prop.vz *= -0.2;
      }

      const floorY = 0.27;
      if (nextLy <= floorY) {
        prop.ly = floorY;
        prop.vy = 0;
      } else {
        prop.ly = nextLy;
      }

      prop.vx *= Math.exp(-7.5 * dt);
      prop.vz *= Math.exp(-7.5 * dt);
      prop.mesh.position.set(prop.lx, prop.ly + prop.halfH, prop.lz);
    }
  }

  public syncVisualState(
    fridge: FridgeState,
    quest: WorldQuestProgress,
    completedWorlds: WorldId[],
  ): void {
    this.fridgeOpen = fridge.isOpen;
    this.hasVortexFishInFridge = fridge.hasVortexFish;
    this.fridgeFishMesh.visible = fridge.hasVortexFish;
    this.hearthCrystalMesh.visible = quest.frozenHearthPlaced;
    this.astrolabeMesh.visible = quest.desertDeskCalibrated;
    for (const [wId, tok] of Object.entries(this.trophyTokens)) {
      if (tok) {
        tok.visible = completedWorlds.includes(wId as WorldId);
      }
    }
  }

  private collidesLocalBoxSimple(lx: number, ly: number, lz: number, r: number): boolean {
    for (const box of this.localColliders) {
      if (
        lx + r > box.minX &&
        lx - r < box.maxX &&
        lz + r > box.minZ &&
        lz - r < box.maxZ &&
        ly + 0.4 > box.minY &&
        ly < box.maxY
      ) {
        return true;
      }
    }
    return false;
  }

  public dispose(): void {
    this.mirrorReflector.dispose();
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry && !disposedGeos.has(obj.geometry)) {
          obj.geometry.dispose();
          disposedGeos.add(obj.geometry);
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && !disposedMats.has(m)) {
            m.dispose();
            disposedMats.add(m);
          }
        }
      }
    });
  }
}
