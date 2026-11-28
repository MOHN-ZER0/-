import * as THREE from 'three';
import { fbm2D, hash2D } from './noise';
import type { ProceduralTextureSet } from './textures';
import { generateTreeSpec } from './treeVariation';
import type { BiomeId, ChunkModifiedState, SeasonType, SurfaceType, WeatherType, WorldId } from './types';
import {
  CHUNK_SIZE,
  FIRST_MAP_POS,
  GIANT_TREE_POS,
  WATER_LEVEL,
  chunkKey,
  sampleTerrain,
  worldToChunk,
  type TerrainSample,
} from './worldGen';

export interface WorldInteractable {
  id: string;
  chunkKey: string;
  type: 'first_map' | 'mystery_note' | 'giant_tree' | 'resin';
  noteId?: string;
  itemId?: string;
  mesh: THREE.Object3D;
  labelAr: string;
  labelEn: string;
}

interface LoadedChunk {
  cx: number;
  cz: number;
  key: string;
  lodLevel: 'near' | 'mid' | 'far';
  group: THREE.Group;
  waterMesh: THREE.Mesh | null;
  interactables: WorldInteractable[];
  treePositions: Array<{ x: number; y: number; z: number }>;
  disposables: Array<{ dispose: () => void }>;
}

const SEGMENTS = 20; // 21x21 cached height/climate grid per 48m chunk
const VERTS = SEGMENTS + 1;

function mergeGeoParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertexOffset = 0;

  for (const part of parts) {
    const pos = part.attributes.position;
    const norm = part.attributes.normal;
    const uv = part.attributes.uv;
    const idx = part.index;

    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      if (norm) normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
      else normals.push(0, 1, 0);
      if (uv) uvs.push(uv.getX(i), uv.getY(i));
      else uvs.push(0, 0);
    }

    if (idx) {
      for (let i = 0; i < idx.count; i++) {
        indices.push(idx.getX(i) + vertexOffset);
      }
    } else {
      for (let i = 0; i < pos.count; i++) {
        indices.push(i + vertexOffset);
      }
    }
    vertexOffset += pos.count;
    part.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  out.setIndex(indices);
  return out;
}

/**
 * Compact flat transform + color bucket to avoid thousands of Matrix4.clone() / Color.clone() allocations.
 */
class FlatInstanceBucket {
  public mats: number[] = [];
  public cols: number[] = [];
  public count = 0;

  public push(mat: THREE.Matrix4, col: THREE.Color): void {
    const e = mat.elements;
    for (let i = 0; i < 16; i++) this.mats.push(e[i]);
    this.cols.push(col.r, col.g, col.b);
    this.count++;
  }

  public commit(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    castShadow: boolean,
    receiveShadow: boolean,
    group: THREE.Group,
    disposables: Array<{ dispose: () => void }>,
  ): THREE.InstancedMesh | null {
    if (this.count === 0) return null;
    const im = new THREE.InstancedMesh(geo, mat, this.count);
    im.castShadow = castShadow;
    im.receiveShadow = receiveShadow;
    const mArr = im.instanceMatrix.array as Float32Array;
    mArr.set(this.mats);
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) {
      const cArr = im.instanceColor.array as Float32Array;
      cArr.set(this.cols);
      im.instanceColor.needsUpdate = true;
    } else {
      im.instanceColor = new THREE.InstancedBufferAttribute(
        new Float32Array(this.cols),
        3,
      );
    }
    im.computeBoundingSphere();
    group.add(im);
    disposables.push(im);
    return im;
  }
}

export class InfiniteChunkManager {
  public readonly worldGroup = new THREE.Group();
  private readonly chunks = new Map<string, LoadedChunk>();
  private readonly pendingQueue: Array<{
    cx: number;
    cz: number;
    distSq: number;
    lod: 'near' | 'mid' | 'far';
  }> = [];

  private readonly seed: number;
  private readonly textures: ProceduralTextureSet;
  private cabinPos: { x: number; z: number } | null = null;
  private chunkStates: Record<string, ChunkModifiedState>;
  private worldId: WorldId = 'plains_origin';

  // Shared Terrain & Water Materials
  private readonly terrainMat: THREE.MeshStandardMaterial;
  private readonly waterMat: THREE.MeshStandardMaterial;
  private readonly iceMat: THREE.MeshStandardMaterial;

  // Multi-layered 3D Carpet Grass Geometries (Short, Medium, Tall)
  private readonly grassGeos: [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry];
  private readonly grassMat: THREE.MeshStandardMaterial;

  // Sculpted Bark Trunks + Botanical Alpha-Cutout Leaf-Card Crowns
  private readonly trunkGeos: THREE.BufferGeometry[];
  private readonly trunkMat: THREE.MeshStandardMaterial;
  // 0: pine, 1: broad oak, 2: slender birch, 3: ancient sparse, 4: coastal palm, 5: desert acacia
  private readonly crownGeosHigh: THREE.BufferGeometry[];
  private readonly crownGeoLow: THREE.BufferGeometry;
  private readonly broadFoliageMat: THREE.MeshStandardMaterial;
  private readonly pineFoliageMat: THREE.MeshStandardMaterial;
  private readonly palmFoliageMat: THREE.MeshStandardMaterial;
  private readonly lowFoliageMat: THREE.MeshStandardMaterial;

  // Realistic Multi-Species Flowers & Ferns
  private readonly flowerGeos: THREE.BufferGeometry[];
  private readonly flowerMat: THREE.MeshStandardMaterial;

  // Ground Realism Details
  private readonly rockGeo: THREE.BufferGeometry;
  private readonly rockMat: THREE.MeshStandardMaterial;
  private readonly pebbleGeo: THREE.BufferGeometry;
  private readonly rootGeo: THREE.BufferGeometry;
  private readonly twigGeo: THREE.BufferGeometry;
  private readonly twigMat: THREE.MeshStandardMaterial;
  private readonly fallenLeafGeo: THREE.BufferGeometry;
  private readonly fallenLeafMat: THREE.MeshStandardMaterial;
  private readonly footprintGeo: THREE.BufferGeometry;
  private readonly footprintMat: THREE.MeshBasicMaterial;

  // Shared Wind & Player Proximity Bend Uniforms
  private readonly windUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.35 },
    uWindDir: { value: new THREE.Vector2(0.85, 0.52) },
    uPlayerPos: { value: new THREE.Vector3(0, 0, 0) },
  };

  private currentSeason: SeasonType = 'spring';
  public lastBuildMs = 0;

  // Scratch objects reused inside buildChunk
  private readonly dummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();
  private readonly tmpLitterColor = new THREE.Color();
  private readonly tmpBrown = new THREE.Color(0x4f3822);

  constructor(
    scene: THREE.Scene,
    seed: number,
    textures: ProceduralTextureSet,
    chunkStates: Record<string, ChunkModifiedState>,
    cabinPos: { x: number; z: number },
    initialWorldId: WorldId = 'plains_origin',
  ) {
    this.seed = seed;
    this.textures = textures;
    this.chunkStates = chunkStates;
    this.cabinPos = cabinPos;
    this.worldId = initialWorldId;
    scene.add(this.worldGroup);

    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: textures.groundAlbedo,
      bumpMap: textures.groundBump,
      bumpScale: 0.14,
      roughness: 0.94,
      metalness: 0.02,
    });

    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x264b59,
      roughness: 0.14,
      metalness: 0.18,
      transparent: true,
      opacity: 0.84,
    });

    this.iceMat = new THREE.MeshStandardMaterial({
      color: 0x9ec9dc,
      roughness: 0.12,
      metalness: 0.16,
      transparent: true,
      opacity: 0.9,
    });

    // Dense Carpet Multi-Blade Grass Patches (10, 12, 14 curved blades per cluster)
    this.grassGeos = [
      this.createGrassLayerGeo(0.24, 0.030, 10),
      this.createGrassLayerGeo(0.42, 0.038, 12),
      this.createGrassLayerGeo(0.70, 0.046, 14),
    ];
    this.grassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.injectWindShader(this.grassMat, 0.34, 1.35, 2.2, true);

    // 4 Sculpted Trunk Archetypes with Buttress Flare & Branches
    this.trunkGeos = [
      this.createTrunkArchetype(0),
      this.createTrunkArchetype(1),
      this.createTrunkArchetype(2),
      this.createTrunkArchetype(3),
    ];
    this.trunkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.barkAlbedo,
      bumpMap: textures.barkBump,
      bumpScale: 0.065,
      roughness: 0.92,
      metalness: 0.01,
    });
    this.injectWindShader(this.trunkMat, 0.032, 0.14, 0.85, false);

    // Botanical Leaf-Card Crowns (Alpha-Tested Foliage Sprigs -> natural silhouettes, fast GPU!)
    this.crownGeosHigh = [
      this.createPineLeafCardCrown(),
      this.createBroadLeafCardCrown(1.0, 18),
      this.createSlenderLeafCardCrown(),
      this.createBroadLeafCardCrown(0.78, 12),
      this.createPalmFrondCrown(),
      this.createUmbrellaAcaciaCrown(),
    ];
    this.crownGeoLow = this.createLowLodCrown();

    this.broadFoliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.leafClusterAlbedo,
      alphaTest: 0.42,
      roughness: 0.82,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.injectWindShader(this.broadFoliageMat, 0.18, 0.24, 1.55, false);

    this.pineFoliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.leafPineAlbedo,
      alphaTest: 0.38,
      roughness: 0.84,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.injectWindShader(this.pineFoliageMat, 0.14, 0.22, 1.35, false);

    this.palmFoliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.leafPalmAlbedo,
      alphaTest: 0.38,
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.injectWindShader(this.palmFoliageMat, 0.24, 0.28, 1.65, false);

    this.lowFoliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.0,
    });

    // 4 Distinct Wildflower / Fern Geometries
    this.flowerGeos = [
      this.createDaisyFlowerGeo(),
      this.createSpikeFlowerGeo(),
      this.createCupFlowerGeo(),
      this.createFernGeo(),
    ];
    this.flowerMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.74,
      side: THREE.DoubleSide,
    });
    this.injectWindShader(this.flowerMat, 0.36, 1.55, 2.4, true);

    this.rockGeo = new THREE.DodecahedronGeometry(0.65, 1);
    this.rockGeo.scale(1.18, 0.74, 0.96);
    this.rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.stoneAlbedo,
      bumpMap: textures.stoneBump,
      bumpScale: 0.045,
      roughness: 0.89,
      metalness: 0.04,
    });

    this.pebbleGeo = new THREE.DodecahedronGeometry(0.11, 0);
    this.pebbleGeo.scale(1.2, 0.55, 0.95);

    this.rootGeo = new THREE.CylinderGeometry(0.045, 0.115, 1.4, 6);
    this.rootGeo.rotateZ(Math.PI * 0.42);
    this.rootGeo.translate(0.55, 0.06, 0);

    this.twigGeo = new THREE.CylinderGeometry(0.02, 0.038, 0.88, 5);
    this.twigGeo.rotateZ(Math.PI / 2);
    this.twigGeo.translate(0, 0.03, 0);
    this.twigMat = new THREE.MeshStandardMaterial({
      color: 0x4b3826,
      roughness: 0.92,
    });

    this.fallenLeafGeo = new THREE.CircleGeometry(1.4, 7);
    this.fallenLeafGeo.rotateX(-Math.PI / 2);
    this.fallenLeafMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

    this.footprintGeo = new THREE.PlaneGeometry(0.14, 0.28);
    this.footprintGeo.rotateX(-Math.PI / 2);
    this.footprintMat = new THREE.MeshBasicMaterial({
      color: 0x2a2118,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
  }

  private createGrassLayerGeo(
    baseHeight: number,
    baseWidth: number,
    bladeCount: number,
  ): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    for (let b = 0; b < bladeCount; b++) {
      const ang = (b / bladeCount) * Math.PI * 2 + b * 0.618;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const spread = 0.08 + (b % 4) * 0.06;
      const ox = Math.cos(ang + 1.2) * spread;
      const oz = Math.sin(ang + 1.2) * spread;

      const w = baseWidth * (0.76 + (b % 3) * 0.16);
      const h = baseHeight * (0.68 + ((b * 7) % 5) * 0.15);
      const lean = 0.08 + (b % 3) * 0.05;
      const baseIdx = b * 6;

      positions.push(ox - w * cos, 0, oz - w * sin);
      positions.push(ox + w * cos, 0, oz + w * sin);
      positions.push(
        ox - w * 0.52 * cos + lean * 0.38 * sin,
        h * 0.52,
        oz - w * 0.52 * sin + lean * 0.38 * cos,
      );
      positions.push(
        ox + w * 0.52 * cos + lean * 0.38 * sin,
        h * 0.52,
        oz + w * 0.52 * sin + lean * 0.38 * cos,
      );
      positions.push(ox + lean * sin, h, oz + lean * cos);
      positions.push(ox + lean * sin + 0.005, h, oz + lean * cos + 0.005);

      // Upward-blended foliage normals keep every blade warmly lit from sky/sun without harsh dark facets
      for (let k = 0; k < 6; k++) normals.push(sin * 0.12, 0.985, cos * 0.12);

      colors.push(0.56, 0.64, 0.45);
      colors.push(0.56, 0.64, 0.45);
      colors.push(0.84, 0.90, 0.72);
      colors.push(0.84, 0.90, 0.72);
      colors.push(1.0, 1.0, 0.90);
      colors.push(1.0, 1.0, 0.90);

      indices.push(baseIdx, baseIdx + 1, baseIdx + 2);
      indices.push(baseIdx + 1, baseIdx + 3, baseIdx + 2);
      indices.push(baseIdx + 2, baseIdx + 3, baseIdx + 4);
      indices.push(baseIdx + 3, baseIdx + 5, baseIdx + 4);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    return geo;
  }

  private createTrunkArchetype(type: 0 | 1 | 2 | 3): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    if (type === 0) {
      // Straight conifer/spruce trunk + flared buttress + upper limbs
      const main = new THREE.CylinderGeometry(0.11, 0.29, 4.4, 8);
      main.translate(0, 2.2, 0);
      parts.push(main);
      const flare = new THREE.CylinderGeometry(0.26, 0.42, 0.65, 8);
      flare.translate(0, 0.32, 0);
      parts.push(flare);
      const b1 = new THREE.CylinderGeometry(0.035, 0.085, 1.35, 5);
      b1.rotateZ(0.88);
      b1.translate(0.48, 3.1, 0.1);
      const b2 = new THREE.CylinderGeometry(0.03, 0.075, 1.15, 5);
      b2.rotateZ(-0.92);
      b2.rotateY(0.8);
      b2.translate(-0.42, 2.65, -0.18);
      parts.push(b1, b2);
    } else if (type === 1) {
      // Gently curving / leaning branchless trunk (ideal for coastal palms & leaning trees)
      const low = new THREE.CylinderGeometry(0.17, 0.26, 2.2, 8);
      low.rotateZ(0.08);
      low.translate(-0.08, 1.1, 0);
      const high = new THREE.CylinderGeometry(0.10, 0.17, 2.3, 8);
      high.rotateZ(-0.08);
      high.translate(-0.04, 3.2, 0.02);
      parts.push(low, high);
    } else if (type === 2) {
      // Multi-trunk forked birch/oak
      const base = new THREE.CylinderGeometry(0.24, 0.36, 1.4, 8);
      base.translate(0, 0.7, 0);
      const stemA = new THREE.CylinderGeometry(0.1, 0.18, 2.9, 6);
      stemA.rotateZ(0.28);
      stemA.translate(-0.42, 2.5, 0.08);
      const stemB = new THREE.CylinderGeometry(0.09, 0.17, 2.7, 6);
      stemB.rotateZ(-0.24);
      stemB.rotateX(0.14);
      stemB.translate(0.36, 2.4, -0.14);
      parts.push(base, stemA, stemB);
    } else {
      // Gnarled ancient trunk with heavy crooked limbs
      const main = new THREE.CylinderGeometry(0.18, 0.38, 3.6, 8);
      main.rotateZ(0.1);
      main.translate(-0.1, 1.8, 0);
      const limb1 = new THREE.CylinderGeometry(0.05, 0.12, 1.85, 5);
      limb1.rotateZ(-0.98);
      limb1.translate(0.68, 2.55, 0.22);
      const limb2 = new THREE.CylinderGeometry(0.04, 0.1, 1.55, 5);
      limb2.rotateZ(0.88);
      limb2.rotateY(0.9);
      limb2.translate(-0.58, 2.85, -0.32);
      const limb3 = new THREE.CylinderGeometry(0.04, 0.09, 1.35, 5);
      limb3.rotateX(0.9);
      limb3.translate(0.1, 3.1, 0.52);
      parts.push(main, limb1, limb2, limb3);
    }
    return mergeGeoParts(parts);
  }

  private createPineLeafCardCrown(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    // Layered radiating pine bough sprays (replaces solid green cones!)
    const tiers = [
      { y: 2.25, r: 1.55, count: 6, tilt: 0.42 },
      { y: 3.15, r: 1.25, count: 6, tilt: 0.38 },
      { y: 4.05, r: 0.92, count: 5, tilt: 0.34 },
      { y: 4.85, r: 0.58, count: 4, tilt: 0.26 },
    ];
    for (let ti = 0; ti < tiers.length; ti++) {
      const t = tiers[ti];
      for (let i = 0; i < t.count; i++) {
        const a = (i / t.count) * Math.PI * 2 + ti * 0.55;
        const card = new THREE.PlaneGeometry(t.r * 1.45, t.r * 1.35);
        card.rotateX(-Math.PI * t.tilt);
        card.translate(0, t.y, t.r * 0.48);
        card.rotateY(a);
        parts.push(card);
      }
    }
    return mergeGeoParts(parts);
  }

  private createBroadLeafCardCrown(scale: number, cardCount: number): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < cardCount; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / cardCount);
      const theta = i * 2.39996; // golden angle distribution
      const rad = (0.75 + (i % 3) * 0.38) * scale;
      const cx = Math.sin(phi) * Math.cos(theta) * rad * 1.15;
      const cy = 4.35 + Math.cos(phi) * rad * 0.72 + (i % 2) * 0.2;
      const cz = Math.sin(phi) * Math.sin(theta) * rad * 1.15;

      const cardSize = (1.65 + (i % 4) * 0.25) * scale;
      const card = new THREE.PlaneGeometry(cardSize, cardSize);
      card.rotateY(theta + (i % 3) * 0.5);
      card.rotateX((i % 2 === 0 ? 1 : -1) * (0.35 + (i % 3) * 0.22));
      card.translate(cx, cy, cz);
      parts.push(card);
    }
    return mergeGeoParts(parts);
  }

  private createSlenderLeafCardCrown(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 14; i++) {
      const t = i / 14;
      const a = i * 2.39996;
      const rad = (0.55 + Math.sin(t * Math.PI) * 0.45);
      const card = new THREE.PlaneGeometry(1.45, 1.55);
      card.rotateY(a);
      card.rotateX(0.32 * (i % 2 === 0 ? 1 : -1));
      card.translate(Math.cos(a) * rad, 3.0 + t * 2.6, Math.sin(a) * rad);
      parts.push(card);
    }
    return mergeGeoParts(parts);
  }

  private createPalmFrondCrown(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    const frondCount = 9;
    for (let i = 0; i < frondCount; i++) {
      const a = (i / frondCount) * Math.PI * 2 + (i % 2) * 0.15;
      const frond = new THREE.PlaneGeometry(1.25, 2.35, 1, 2);
      // Arch the frond outward & drooping at tip
      const pos = frond.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const y = pos.getY(v); // -1.175 .. +1.175
        const t = (y + 1.175) / 2.35;
        pos.setZ(v, t * 2.1);
        pos.setY(v, Math.sin(t * Math.PI * 0.8) * 0.68 - t * t * 0.65);
      }
      frond.computeVertexNormals();
      frond.rotateY(a);
      frond.translate(0, 4.25, 0);
      parts.push(frond);
    }
    return mergeGeoParts(parts);
  }

  private createUmbrellaAcaciaCrown(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = 0.7 + (i % 3) * 0.58;
      const card = new THREE.PlaneGeometry(2.1, 1.75);
      card.rotateX(-Math.PI * 0.44);
      card.rotateZ((i % 2 === 0 ? 1 : -1) * 0.15);
      card.translate(Math.cos(a) * r, 4.45 + (i % 2) * 0.25, Math.sin(a) * r);
      parts.push(card);
    }
    return mergeGeoParts(parts);
  }

  private createLowLodCrown(): THREE.BufferGeometry {
    const c = new THREE.ConeGeometry(1.55, 3.3, 5, 1);
    c.translate(0, 3.9, 0);
    return c;
  }

  private createDaisyFlowerGeo(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    const stem = new THREE.CylinderGeometry(0.012, 0.016, 0.28, 4);
    stem.translate(0, 0.14, 0);
    parts.push(stem);
    for (let p = 0; p < 6; p++) {
      const a = (p / 6) * Math.PI * 2;
      const petal = new THREE.PlaneGeometry(0.055, 0.11);
      petal.rotateX(-Math.PI * 0.38);
      petal.rotateY(a);
      petal.translate(Math.sin(a) * 0.055, 0.29, Math.cos(a) * 0.055);
      parts.push(petal);
    }
    return mergeGeoParts(parts);
  }

  private createSpikeFlowerGeo(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    const stem = new THREE.CylinderGeometry(0.014, 0.02, 0.48, 4);
    stem.translate(0, 0.24, 0);
    parts.push(stem);
    for (let t = 0; t < 4; t++) {
      const bell = new THREE.ConeGeometry(0.048 - t * 0.007, 0.08, 5);
      bell.translate((t % 2 === 0 ? 1 : -1) * 0.02, 0.28 + t * 0.065, 0);
      parts.push(bell);
    }
    return mergeGeoParts(parts);
  }

  private createCupFlowerGeo(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    const stem = new THREE.CylinderGeometry(0.013, 0.018, 0.34, 4);
    stem.rotateZ(0.09);
    stem.translate(-0.01, 0.17, 0);
    parts.push(stem);
    const cup = new THREE.ConeGeometry(0.095, 0.11, 6, 1, true);
    cup.rotateX(Math.PI);
    cup.translate(-0.02, 0.35, 0);
    parts.push(cup);
    return mergeGeoParts(parts);
  }

  private createFernGeo(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    for (let f = 0; f < 5; f++) {
      const a = (f / 5) * Math.PI * 2;
      const frond = new THREE.PlaneGeometry(0.14, 0.44, 1, 2);
      frond.rotateX(-Math.PI * 0.34);
      frond.translate(0, 0.16, 0.14);
      frond.rotateY(a);
      parts.push(frond);
    }
    return mergeGeoParts(parts);
  }

  private injectWindShader(
    mat: THREE.MeshStandardMaterial,
    amp: number,
    heightScale: number,
    freqScale: number,
    playerInteract: boolean,
  ): void {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.windUniforms.uTime;
      shader.uniforms.uWindStrength = this.windUniforms.uWindStrength;
      shader.uniforms.uWindDir = this.windUniforms.uWindDir;
      shader.uniforms.uPlayerPos = this.windUniforms.uPlayerPos;
      shader.vertexShader =
        `
        uniform float uTime;
        uniform float uWindStrength;
        uniform vec2 uWindDir;
        uniform vec3 uPlayerPos;
      ` + shader.vertexShader;

      const playerPushCode = playerInteract
        ? `
        #ifdef USE_INSTANCING
          vec2 pDelta = instWorld.xz - uPlayerPos.xz;
          float pDist = length(pDelta);
          if (pDist < 1.35 && pDist > 0.02) {
            float push = (1.0 - pDist / 1.35) * swayWeight * 0.42;
            vec2 pushDir = pDelta / pDist;
            transformed.x += pushDir.x * push;
            transformed.z += pushDir.y * push;
            transformed.y -= push * 0.3;
          }
        #endif
        `
        : '';

      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float swayWeight = clamp(position.y * ${heightScale.toFixed(2)}, 0.0, 1.6);
        #ifdef USE_INSTANCING
          vec4 instWorld = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float phase = instWorld.x * 0.42 + instWorld.z * 0.31;
        #else
          float phase = position.x * 0.42 + position.z * 0.31;
        #endif
        float tWind = uTime * ${freqScale.toFixed(2)};
        float gust = sin(tWind * (0.9 + uWindStrength * 0.85) + phase) * 0.65
                   + sin(tWind * 1.85 + phase * 1.9) * 0.35;
        float bend = gust * swayWeight * uWindStrength * ${amp.toFixed(3)};
        transformed.x += uWindDir.x * bend;
        transformed.z += uWindDir.y * bend;
        ${playerPushCode}
        `,
      );
    };
  }

  public setWorld(worldId: WorldId, cabinPos: { x: number; z: number }): void {
    this.worldId = worldId;
    this.cabinPos = cabinPos;
    for (const key of Array.from(this.chunks.keys())) {
      this.unloadChunk(key);
    }
  }

  public setCabinPosition(x: number, z: number): void {
    this.cabinPos = { x, z };
    const { cx, cz } = worldToChunk(x, z);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const key = chunkKey(cx + dx, cz + dz);
        if (this.chunks.has(key)) {
          this.unloadChunk(key);
        }
      }
    }
  }

  public syncChunkStates(states: Record<string, ChunkModifiedState>): void {
    this.chunkStates = states;
  }

  public update(
    elapsed: number,
    playerX: number,
    playerZ: number,
    viewRadius: number,
    grassScale: number,
    season: SeasonType,
    weather: WeatherType,
    windStrength: number,
    windDirX: number,
    windDirZ: number,
    preloadImmediate = false,
  ): void {
    this.windUniforms.uTime.value = elapsed;
    this.windUniforms.uWindStrength.value = windStrength;
    this.windUniforms.uWindDir.value.set(windDirX, windDirZ);
    this.windUniforms.uPlayerPos.value.set(playerX, 0, playerZ);

    const isRain = weather === 'rain' || weather === 'heavy_rain' || weather === 'storm';
    this.terrainMat.roughness = isRain ? 0.58 : 0.93;
    this.terrainMat.metalness = isRain ? 0.1 : 0.02;

    if (season !== this.currentSeason) {
      this.currentSeason = season;
      for (const key of Array.from(this.chunks.keys())) {
        this.unloadChunk(key);
      }
    }

    const { cx: pcx, cz: pcz } = worldToChunk(playerX, playerZ);
    const radius = Math.max(2, Math.round(viewRadius));

    for (const [key, chunk] of this.chunks) {
      const dist = Math.max(Math.abs(chunk.cx - pcx), Math.abs(chunk.cz - pcz));
      if (dist > radius + 1) {
        this.unloadChunk(key);
      }
    }

    this.pendingQueue.length = 0;
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const key = chunkKey(cx, cz);
        const distSq = dx * dx + dz * dz;
        const lod: 'near' | 'mid' | 'far' = distSq <= 2 ? 'near' : distSq <= 5 ? 'mid' : 'far';
        const existing = this.chunks.get(key);
        if (!existing) {
          this.pendingQueue.push({ cx, cz, distSq, lod });
        } else if (existing.lodLevel !== lod && !preloadImmediate) {
          // Smoothly upgrade/downgrade LOD when moving between rings (limit 1 rebuild per frame)
          if (existing.lodLevel === 'far' && lod === 'near') {
            this.unloadChunk(key);
            this.pendingQueue.push({ cx, cz, distSq, lod });
          }
        }
      }
    }
    this.pendingQueue.sort((a, b) => a.distSq - b.distSq);

    const budget = preloadImmediate ? Math.min(2, this.pendingQueue.length) : 1;
    for (let i = 0; i < budget; i++) {
      const item = this.pendingQueue[i];
      if (!item) break;
      const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
      this.buildChunk(item.cx, item.cz, item.lod, grassScale);
      if (typeof performance !== 'undefined') {
        this.lastBuildMs = Number((performance.now() - t0).toFixed(2));
      }
    }
  }

  private buildChunk(
    cx: number,
    cz: number,
    lod: 'near' | 'mid' | 'far',
    grassScale: number,
  ): void {
    const key = chunkKey(cx, cz);
    if (this.chunks.has(key)) return;

    const isFarLOD = lod === 'far';
    const isNearLOD = lod === 'near';

    const group = new THREE.Group();
    const disposables: Array<{ dispose: () => void }> = [];
    const interactables: WorldInteractable[] = [];
    const treePositions: Array<{ x: number; y: number; z: number }> = [];
    const rockPositions: Array<{ x: number; y: number; z: number; r: number }> = [];

    const x0 = cx * CHUNK_SIZE;
    const z0 = cz * CHUNK_SIZE;
    const collected = new Set(this.chunkStates[key]?.collectedIds ?? []);

    // 1. Sample terrain ONCE on the 21x21 chunk grid (eliminates ~80% of fbm2D calls!)
    const vertexCount = VERTS * VERTS;
    const gridSamples = new Array<TerrainSample>(vertexCount);
    const gridHeight = new Float32Array(vertexCount);
    const positions = new Float32Array(vertexCount * 3);
    const colors = new Float32Array(vertexCount * 3);
    const uvs = new Float32Array(vertexCount * 2);
    const indices: number[] = [];

    let hasWater = false;
    let hasIce = false;

    for (let iz = 0; iz <= SEGMENTS; iz++) {
      for (let ix = 0; ix <= SEGMENTS; ix++) {
        const wx = x0 + (ix / SEGMENTS) * CHUNK_SIZE;
        const wz = z0 + (iz / SEGMENTS) * CHUNK_SIZE;
        const sample = sampleTerrain(wx, wz, this.seed, this.cabinPos, this.worldId);
        if (sample.surface === 'ice') hasIce = true;
        else if (sample.height < WATER_LEVEL + 0.35) hasWater = true;

        const idx = iz * VERTS + ix;
        gridSamples[idx] = sample;
        gridHeight[idx] = sample.height;

        positions[idx * 3] = wx;
        positions[idx * 3 + 1] = sample.height;
        positions[idx * 3 + 2] = wz;

        uvs[idx * 2] = ix / SEGMENTS;
        uvs[idx * 2 + 1] = iz / SEGMENTS;

        this.pickTerrainColor(
          sample.biome,
          sample.surface,
          sample.height,
          sample.soilPatchFactor,
          sample.wetness,
          this.tmpColor,
        );
        colors[idx * 3] = this.tmpColor.r;
        colors[idx * 3 + 1] = this.tmpColor.g;
        colors[idx * 3 + 2] = this.tmpColor.b;
      }
    }

    // Bilinear height + nearest cached TerrainSample lookup inside chunk [0..1]
    const sampleCached = (rx: number, rz: number): { height: number; sample: TerrainSample } => {
      const fx = Math.max(0, Math.min(SEGMENTS - 0.0001, rx * SEGMENTS));
      const fz = Math.max(0, Math.min(SEGMENTS - 0.0001, rz * SEGMENTS));
      const ix0 = Math.floor(fx);
      const iz0 = Math.floor(fz);
      const tx = fx - ix0;
      const tz = fz - iz0;
      const i00 = iz0 * VERTS + ix0;
      const i10 = i00 + 1;
      const i01 = i00 + VERTS;
      const i11 = i01 + 1;
      const h0 = gridHeight[i00] * (1 - tx) + gridHeight[i10] * tx;
      const h1 = gridHeight[i01] * (1 - tx) + gridHeight[i11] * tx;
      const height = h0 * (1 - tz) + h1 * tz;
      const nearIdx = (tz >= 0.5 ? iz0 + 1 : iz0) * VERTS + (tx >= 0.5 ? ix0 + 1 : ix0);
      return { height, sample: gridSamples[nearIdx] };
    };

    for (let iz = 0; iz < SEGMENTS; iz++) {
      for (let ix = 0; ix < SEGMENTS; ix++) {
        const a = iz * VERTS + ix;
        const b = a + 1;
        const c = (iz + 1) * VERTS + ix;
        const d = c + 1;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    const terrainGeo = new THREE.BufferGeometry();
    terrainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    terrainGeo.setIndex(indices);
    terrainGeo.computeVertexNormals();
    disposables.push(terrainGeo);

    const terrainMesh = new THREE.Mesh(terrainGeo, this.terrainMat);
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);

    // 2. Water / Frozen Ice Plane (skip chunk water mesh in worlds driven by global OceanAndBoatSystem when far underwater)
    let waterMesh: THREE.Mesh | null = null;
    if ((hasWater || hasIce) && this.worldId !== 'vortex_island') {
      const waterGeo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, 1, 1);
      waterGeo.rotateX(-Math.PI / 2);
      waterMesh = new THREE.Mesh(waterGeo, hasIce ? this.iceMat : this.waterMat);
      waterMesh.position.set(x0 + CHUNK_SIZE / 2, WATER_LEVEL, z0 + CHUNK_SIZE / 2);
      waterMesh.receiveShadow = true;
      disposables.push(waterGeo);
      group.add(waterMesh);
    }

    const isNearCabin = (wx: number, wz: number) =>
      this.cabinPos ? Math.hypot(wx - this.cabinPos.x, wz - this.cabinPos.z) < 10.4 : false;

    // 3. Rocks
    const rockBucket = new FlatInstanceBucket();
    const maxRocks = isFarLOD ? 5 : 14;
    for (let i = 0; i < maxRocks; i++) {
      const rx = hash2D(cx * 73 + i, cz * 89 + i, this.seed + 313);
      const rz = hash2D(cx * 29 + i, cz * 67 + i, this.seed + 337);
      const wx = x0 + rx * CHUNK_SIZE;
      const wz = z0 + rz * CHUNK_SIZE;
      if (isNearCabin(wx, wz)) continue;
      const { height, sample: s } = sampleCached(rx, rz);
      if (height < WATER_LEVEL - 0.1) continue;
      if (hash2D(i * 11, cx + cz, this.seed + 353) > s.rockDensity * 0.85) continue;

      const sc = 0.45 + rx * 1.15;
      this.dummy.position.set(wx, height - sc * 0.22, wz);
      this.dummy.rotation.set(rx * 0.4, rz * Math.PI * 2, rx * 0.3);
      this.dummy.scale.set(sc, sc * 0.78, sc * (0.85 + rz * 0.3));
      this.dummy.updateMatrix();

      const shade = 0.68 + rz * 0.34;
      this.tmpColor.setRGB(shade, shade, shade * 0.97);
      rockBucket.push(this.dummy.matrix, this.tmpColor);
      rockPositions.push({ x: wx, y: height, z: wz, r: sc * 0.75 });
    }

    // 4. Sculpted Seeded Trees + Alpha-Tested Botanical Foliage Cards
    const trunkBuckets = [
      new FlatInstanceBucket(),
      new FlatInstanceBucket(),
      new FlatInstanceBucket(),
      new FlatInstanceBucket(),
    ];
    const crownBuckets = [
      new FlatInstanceBucket(),
      new FlatInstanceBucket(),
      new FlatInstanceBucket(),
      new FlatInstanceBucket(),
      new FlatInstanceBucket(),
      new FlatInstanceBucket(),
    ];
    const crownLowBucket = new FlatInstanceBucket();
    const leafLitterBucket = new FlatInstanceBucket();
    const rootBucket = new FlatInstanceBucket();
    const pebbleBucket = new FlatInstanceBucket();

    for (let i = 0; i < 34; i++) {
      const rx = hash2D(cx * 37 + i, cz * 53 + i, this.seed + 11);
      const rz = hash2D(cx * 61 + i, cz * 19 + i, this.seed + 29);
      const wx = x0 + rx * CHUNK_SIZE;
      const wz = z0 + rz * CHUNK_SIZE;
      if (isNearCabin(wx, wz)) continue;
      if (
        this.worldId === 'plains_origin' &&
        Math.hypot(wx - GIANT_TREE_POS.x, wz - GIANT_TREE_POS.z) < 9.5
      ) {
        continue;
      }

      const { height, sample: s } = sampleCached(rx, rz);
      if (height < WATER_LEVEL + 0.65) continue;

      const chance = hash2D(i * 13, cx * 71 + cz * 17, this.seed + 43);
      if (chance > s.treeDensity * 0.72) continue;

      const spec = generateTreeSpec(
        this.seed,
        cx * 100 + i,
        cz * 100 + i,
        s.biome,
        this.currentSeason,
      );

      this.dummy.position.set(wx, height - 0.14, wz);
      this.dummy.rotation.set(spec.leanX, spec.rotY, spec.leanZ);
      this.dummy.scale.set(spec.trunkThickness, spec.heightScale, spec.trunkThickness);
      this.dummy.updateMatrix();
      this.tmpColor.setHex(spec.trunkColorHex);
      trunkBuckets[spec.trunkArchetype].push(this.dummy.matrix, this.tmpColor);

      this.dummy.position.set(wx, height - 0.14, wz);
      this.dummy.rotation.set(spec.leanX, spec.rotY, spec.leanZ);
      this.dummy.scale.set(
        spec.widthScale * spec.leafSize,
        spec.heightScale * (0.92 + spec.leafDensity * 0.16),
        spec.widthScale * spec.leafSize,
      );
      this.dummy.updateMatrix();

      this.tmpColor.setHex(spec.leafColorHex);
      if (isFarLOD) {
        crownLowBucket.push(this.dummy.matrix, this.tmpColor);
      } else {
        crownBuckets[spec.crownArchetype].push(this.dummy.matrix, this.tmpColor);

        if (isNearLOD) {
          this.dummy.position.set(wx, height + 0.025, wz);
          this.dummy.rotation.set(0, spec.rotY, 0);
          this.dummy.scale.setScalar(spec.widthScale * 1.1);
          this.dummy.updateMatrix();
          this.tmpLitterColor.copy(this.tmpColor).lerp(this.tmpBrown, 0.55);
          leafLitterBucket.push(this.dummy.matrix, this.tmpLitterColor);

          if (spec.trunkThickness > 0.9 && spec.species !== 'coastal_palm') {
            this.tmpColor.setHex(spec.trunkColorHex);
            for (let rt = 0; rt < 3; rt++) {
              this.dummy.position.set(wx, height - 0.02, wz);
              this.dummy.rotation.set(0, spec.rotY + (rt / 3) * Math.PI * 2 + 0.3, 0);
              this.dummy.scale.setScalar(spec.trunkThickness * 0.85);
              this.dummy.updateMatrix();
              rootBucket.push(this.dummy.matrix, this.tmpColor);
            }
          }
        }
      }

      treePositions.push({ x: wx, y: height, z: wz });
    }

    // 5. Dense Multi-Tier Carpet Grass (strictly near/mid rings — 0 grass in far chunks!)
    const grassBuckets = [
      new FlatInstanceBucket(),
      new FlatInstanceBucket(),
      new FlatInstanceBucket(),
    ];
    const maxGrass = isFarLOD ? 0 : Math.round((isNearLOD ? 920 : 280) * grassScale);

    for (let i = 0; i < maxGrass; i++) {
      const rx = hash2D(cx * 97 + i, cz * 31 + i, this.seed + 107);
      const rz = hash2D(cx * 41 + i, cz * 83 + i, this.seed + 131);
      const wx = x0 + rx * CHUNK_SIZE;
      const wz = z0 + rz * CHUNK_SIZE;
      if (isNearCabin(wx, wz)) continue;

      const { height, sample: s } = sampleCached(rx, rz);
      if (
        height < WATER_LEVEL + 0.25 ||
        s.surface === 'rock' ||
        s.surface === 'sand' ||
        s.surface === 'ice'
      ) {
        continue;
      }

      const clumpMask = fbm2D(wx * 0.085, wz * 0.085, this.seed + 457, 2) * 0.5 + 0.5;
      const nearTree = treePositions.some((tp) => Math.hypot(tp.x - wx, tp.z - wz) < 2.0);
      const nearRock = rockPositions.some((rp) => Math.hypot(rp.x - wx, rp.z - wz) < rp.r + 0.85);

      let effDensity = s.grassDensity * (0.55 + clumpMask * 0.8);
      effDensity *= 1 - s.soilPatchFactor * 0.72;
      if (nearTree) effDensity *= 0.52;
      if (nearRock) effDensity = Math.max(effDensity, 0.9);

      if (hash2D(i * 17, cx + cz * 23, this.seed + 157) > effDensity) continue;

      const hRoll = hash2D(i * 23, cx * 11 + cz, this.seed + 601);
      let layer: 0 | 1 | 2 = 1;
      if (s.wetness > 0.45 || clumpMask > 0.72) {
        layer = hRoll > 0.45 ? 2 : 1;
      } else if (s.soilPatchFactor > 0.3 || s.biome === 'hills') {
        layer = hRoll > 0.65 ? 1 : 0;
      } else {
        layer = hRoll < 0.32 ? 0 : hRoll < 0.8 ? 1 : 2;
      }

      const sc = 0.82 + hash2D(i, cx * 3, this.seed + 193) * 0.68;
      this.dummy.position.set(wx, height - 0.03, wz);
      this.dummy.rotation.set(0, rx * Math.PI * 2, 0);
      this.dummy.scale.set(sc * (0.95 + rz * 0.4), sc, sc * (0.95 + rx * 0.4));
      this.dummy.updateMatrix();

      this.pickGrassColor(this.tmpColor, rx, s.wetness, s.biome);
      grassBuckets[layer].push(this.dummy.matrix, this.tmpColor);
    }

    // 6. Wildflowers, Ferns, Twigs & Pebbles (Near ring only!)
    const flowerBuckets = [
      new FlatInstanceBucket(),
      new FlatInstanceBucket(),
      new FlatInstanceBucket(),
      new FlatInstanceBucket(),
    ];
    const twigMats: number[] = [];

    if (isNearLOD && this.currentSeason !== 'winter') {
      for (let i = 0; i < 95; i++) {
        const rx = hash2D(cx * 113 + i, cz * 47 + i, this.seed + 211);
        const rz = hash2D(cx * 59 + i, cz * 101 + i, this.seed + 229);
        const wx = x0 + rx * CHUNK_SIZE;
        const wz = z0 + rz * CHUNK_SIZE;
        if (isNearCabin(wx, wz)) continue;

        const { height, sample: s } = sampleCached(rx, rz);
        if (
          height < WATER_LEVEL + 0.45 ||
          s.surface === 'rock' ||
          s.surface === 'sand' ||
          s.surface === 'ice'
        ) {
          continue;
        }

        const nearRock = rockPositions.some((rp) => Math.hypot(rp.x - wx, rp.z - wz) < rp.r + 0.95);
        const nearTree = treePositions.some((tp) => Math.hypot(tp.x - wx, tp.z - wz) < 3.2);
        const clusterRoll = fbm2D(wx * 0.11, wz * 0.11, this.seed + 773, 2);

        const spawnChance = nearRock
          ? 0.84
          : Math.min(1, s.flowerDensity * (clusterRoll > 0.05 ? 1.1 : 0.42));
        if (hash2D(i * 7, cx * 19 + cz, this.seed + 251) > spawnChance) continue;

        let speciesIdx: 0 | 1 | 2 | 3 = 0;
        if (nearRock || nearTree || s.biome === 'dense_forest') {
          speciesIdx = rx < 0.72 ? 3 : 1;
        } else {
          speciesIdx = rx < 0.4 ? 0 : rx < 0.72 ? 1 : 2;
        }

        const clusterSize = clusterRoll > 0.22 && speciesIdx !== 3 ? 2 : 1;
        for (let k = 0; k < clusterSize; k++) {
          const fx = wx + (k === 0 ? 0 : (rx - 0.5) * 0.75);
          const fz = wz + (k === 0 ? 0 : (rz - 0.5) * 0.75);
          const frx = Math.max(0, Math.min(0.999, (fx - x0) / CHUNK_SIZE));
          const frz = Math.max(0, Math.min(0.999, (fz - z0) / CHUNK_SIZE));
          const fh = sampleCached(frx, frz).height;

          const fScale = 0.85 + hash2D(i + k * 5, cx, this.seed + 887) * 0.72;
          this.dummy.position.set(fx, fh - 0.01, fz);
          this.dummy.rotation.set(0, (rx + k * 0.37) * Math.PI * 2, 0);
          this.dummy.scale.set(fScale, fScale * (0.9 + rz * 0.45), fScale);
          this.dummy.updateMatrix();

          this.pickFlowerColor(speciesIdx, this.tmpColor, rz + k * 0.2);
          flowerBuckets[speciesIdx].push(this.dummy.matrix, this.tmpColor);
        }
      }

      for (let i = 0; i < 12; i++) {
        const rx = hash2D(cx * 131 + i, cz * 43 + i, this.seed + 401);
        const rz = hash2D(cx * 83 + i, cz * 127 + i, this.seed + 419);
        const wx = x0 + rx * CHUNK_SIZE;
        const wz = z0 + rz * CHUNK_SIZE;
        const { height, sample: s } = sampleCached(rx, rz);
        if (height < WATER_LEVEL + 0.4 || s.treeDensity < 0.22) continue;
        this.dummy.position.set(wx, height + 0.02, wz);
        this.dummy.rotation.set(0, rx * Math.PI * 2, 0);
        this.dummy.scale.setScalar(0.75 + rz * 0.65);
        this.dummy.updateMatrix();
        for (let m = 0; m < 16; m++) twigMats.push(this.dummy.matrix.elements[m]);
      }

      for (let i = 0; i < 28; i++) {
        const rx = hash2D(cx * 149 + i, cz * 67 + i, this.seed + 521);
        const rz = hash2D(cx * 71 + i, cz * 163 + i, this.seed + 547);
        const wx = x0 + rx * CHUNK_SIZE;
        const wz = z0 + rz * CHUNK_SIZE;
        if (isNearCabin(wx, wz)) continue;
        const { height, sample: s } = sampleCached(rx, rz);
        if (height < WATER_LEVEL + 0.15) continue;
        if (
          s.surface !== 'gravel' &&
          s.surface !== 'dirt' &&
          s.surface !== 'stone' &&
          s.surface !== 'rock' &&
          s.surface !== 'sand'
        ) {
          if (hash2D(i * 19, cx + cz, this.seed + 563) > 0.28) continue;
        }
        const ps = 0.65 + rx * 1.15;
        this.dummy.position.set(wx, height + 0.01, wz);
        this.dummy.rotation.set(rx * 0.4, rz * Math.PI * 2, rz * 0.3);
        this.dummy.scale.set(ps, ps, ps * (0.85 + rx * 0.3));
        this.dummy.updateMatrix();
        const shade = 0.62 + rz * 0.34;
        this.tmpColor.setRGB(shade, shade * 0.98, shade * 0.94);
        pebbleBucket.push(this.dummy.matrix, this.tmpColor);
      }
    }

    // 7. Commit InstancedMeshes with strict shadow LOD (shadows only in near ring!)
    for (let tIdx = 0; tIdx < 4; tIdx++) {
      trunkBuckets[tIdx].commit(
        this.trunkGeos[tIdx],
        this.trunkMat,
        isNearLOD,
        true,
        group,
        disposables,
      );
    }

    if (isFarLOD) {
      crownLowBucket.commit(this.crownGeoLow, this.lowFoliageMat, false, false, group, disposables);
    } else {
      const crownMats = [
        this.pineFoliageMat,
        this.broadFoliageMat,
        this.broadFoliageMat,
        this.broadFoliageMat,
        this.palmFoliageMat,
        this.broadFoliageMat,
      ];
      for (let cIdx = 0; cIdx < 6; cIdx++) {
        crownBuckets[cIdx].commit(
          this.crownGeosHigh[cIdx],
          crownMats[cIdx],
          isNearLOD,
          true,
          group,
          disposables,
        );
      }
    }

    for (let gIdx = 0; gIdx < 3; gIdx++) {
      grassBuckets[gIdx].commit(
        this.grassGeos[gIdx],
        this.grassMat,
        false,
        true,
        group,
        disposables,
      );
    }

    for (let fIdx = 0; fIdx < 4; fIdx++) {
      flowerBuckets[fIdx].commit(
        this.flowerGeos[fIdx],
        this.flowerMat,
        false,
        false,
        group,
        disposables,
      );
    }

    leafLitterBucket.commit(
      this.fallenLeafGeo,
      this.fallenLeafMat,
      false,
      true,
      group,
      disposables,
    );
    rockBucket.commit(this.rockGeo, this.rockMat, isNearLOD, true, group, disposables);
    rootBucket.commit(this.rootGeo, this.trunkMat, false, true, group, disposables);
    pebbleBucket.commit(this.pebbleGeo, this.rockMat, false, true, group, disposables);

    if (twigMats.length > 0) {
      const twigCount = twigMats.length / 16;
      const twigMesh = new THREE.InstancedMesh(this.twigGeo, this.twigMat, twigCount);
      (twigMesh.instanceMatrix.array as Float32Array).set(twigMats);
      twigMesh.instanceMatrix.needsUpdate = true;
      twigMesh.computeBoundingSphere();
      group.add(twigMesh);
      disposables.push(twigMesh);
    }

    // 8. World 0 Story Landmarks (First Map, Giant Oak, Ruins)
    if (this.worldId === 'plains_origin') {
      const mapChunk = worldToChunk(FIRST_MAP_POS.x, FIRST_MAP_POS.z);
      if (cx === mapChunk.cx && cz === mapChunk.cz) {
        const mapH = sampleTerrain(
          FIRST_MAP_POS.x,
          FIRST_MAP_POS.z,
          this.seed,
          this.cabinPos,
          this.worldId,
        ).height;
        const stumpGeo = new THREE.CylinderGeometry(0.42, 0.52, 0.56, 10);
        const stump = new THREE.Mesh(stumpGeo, this.trunkMat);
        stump.position.set(FIRST_MAP_POS.x, mapH + 0.24, FIRST_MAP_POS.z);
        stump.castShadow = true;
        disposables.push(stumpGeo);
        group.add(stump);

        for (let f = 0; f < 6; f++) {
          const fx = FIRST_MAP_POS.x - 4.5 + f * 0.72;
          const fz = FIRST_MAP_POS.z + 4.5 - f * 0.72 + (f % 2 === 0 ? 0.14 : -0.14);
          const fh = sampleTerrain(fx, fz, this.seed, this.cabinPos, this.worldId).height;
          const fp = new THREE.Mesh(this.footprintGeo, this.footprintMat);
          fp.position.set(fx, fh + 0.025, fz);
          fp.rotation.y = -Math.PI * 0.25;
          group.add(fp);
        }

        if (!collected.has('first_map')) {
          const mapGroup = new THREE.Group();
          const paperGeo = new THREE.BoxGeometry(0.36, 0.025, 0.28);
          const paperMat = new THREE.MeshStandardMaterial({ color: 0xe2d0a8, roughness: 0.85 });
          const paper = new THREE.Mesh(paperGeo, paperMat);
          const inkGeo = new THREE.BoxGeometry(0.24, 0.03, 0.02);
          const inkMat = new THREE.MeshStandardMaterial({ color: 0x3b2818, roughness: 0.9 });
          const inkLine = new THREE.Mesh(inkGeo, inkMat);
          const hitGeo = new THREE.BoxGeometry(0.68, 0.28, 0.68);
          const hitMat = new THREE.MeshBasicMaterial({
            transparent: true,
            opacity: 0,
            depthWrite: false,
          });
          const hitBox = new THREE.Mesh(hitGeo, hitMat);
          disposables.push(paperGeo, paperMat, inkGeo, inkMat, hitGeo, hitMat);
          mapGroup.add(paper, inkLine, hitBox);
          mapGroup.position.set(FIRST_MAP_POS.x, mapH + 0.53, FIRST_MAP_POS.z);
          mapGroup.rotation.y = 0.45;
          group.add(mapGroup);

          interactables.push({
            id: 'first_map',
            chunkKey: key,
            type: 'first_map',
            itemId: 'old_map',
            noteId: 'note_first_map',
            mesh: mapGroup,
            labelAr: 'التقاط الخريطة الورقية القديمة',
            labelEn: 'Pick up Old Folded Map',
          });
        }
      }

      const giantChunk = worldToChunk(GIANT_TREE_POS.x, GIANT_TREE_POS.z);
      if (cx === giantChunk.cx && cz === giantChunk.cz) {
        const gh = sampleTerrain(
          GIANT_TREE_POS.x,
          GIANT_TREE_POS.z,
          this.seed,
          this.cabinPos,
          this.worldId,
        ).height;
        const giantGroup = this.buildGiantAncientTree(gh, collected.has('giant_tree_note'), disposables);
        giantGroup.position.set(GIANT_TREE_POS.x, gh, GIANT_TREE_POS.z);
        group.add(giantGroup);

        if (!collected.has('giant_tree_note')) {
          const plaque = giantGroup.getObjectByName('tree_inscription');
          if (plaque) {
            interactables.push({
              id: 'giant_tree_note',
              chunkKey: key,
              type: 'giant_tree',
              itemId: 'note_giant_tree',
              noteId: 'note_giant_tree',
              mesh: plaque,
              labelAr: 'فحص النقش على الشجرة العتيقة',
              labelEn: 'Inspect Ancient Oak Inscription',
            });
          }
        }
      }

      const centerSample = sampleCached(0.5, 0.5).sample;
      if (centerSample.biome === 'abandoned_area' && centerSample.height > WATER_LEVEL + 0.8) {
        const rx = x0 + CHUNK_SIZE * 0.5;
        const rz = z0 + CHUNK_SIZE * 0.5;
        const rh = centerSample.height;

        const w1Geo = new THREE.BoxGeometry(3.6, 1.35, 0.45);
        const w2Geo = new THREE.BoxGeometry(0.45, 1.05, 2.8);
        disposables.push(w1Geo, w2Geo);
        const ruinWall1 = new THREE.Mesh(w1Geo, this.rockMat);
        ruinWall1.position.set(rx - 1.4, rh + 0.55, rz);
        ruinWall1.rotation.y = 0.2;
        ruinWall1.castShadow = isNearLOD;

        const ruinWall2 = new THREE.Mesh(w2Geo, this.rockMat);
        ruinWall2.position.set(rx + 1.2, rh + 0.42, rz - 0.8);
        ruinWall2.rotation.y = -0.15;
        ruinWall2.castShadow = isNearLOD;

        group.add(ruinWall1, ruinWall2);

        const noteId = (cx + cz) % 2 === 0 ? 'note_abandoned_survey' : 'note_compass_calibration';
        const pickupKey = `ruin_note_${key}`;
        if (!collected.has(pickupKey)) {
          const nGeo = new THREE.BoxGeometry(0.28, 0.02, 0.22);
          const nMat = new THREE.MeshStandardMaterial({ color: 0xe3d2ad, roughness: 0.85 });
          disposables.push(nGeo, nMat);
          const noteMesh = new THREE.Mesh(nGeo, nMat);
          noteMesh.position.set(rx, rh + 0.25, rz + 0.6);
          group.add(noteMesh);
          interactables.push({
            id: pickupKey,
            chunkKey: key,
            type: 'mystery_note',
            itemId: noteId,
            noteId,
            mesh: noteMesh,
            labelAr: 'قراءة التقرير المهجور',
            labelEn: 'Inspect Abandoned Note',
          });
        }
      }
    }

    this.worldGroup.add(group);
    this.chunks.set(key, {
      cx,
      cz,
      key,
      lodLevel: lod,
      group,
      waterMesh,
      interactables,
      treePositions,
      disposables,
    });
  }

  private buildGiantAncientTree(
    groundH: number,
    alreadyInspected: boolean,
    disposables: Array<{ dispose: () => void }>,
  ): THREE.Group {
    const g = new THREE.Group();
    const trunkGeo = new THREE.CylinderGeometry(1.1, 1.75, 9.5, 12);
    const trunk = new THREE.Mesh(trunkGeo, this.trunkMat);
    trunk.position.y = 4.6;
    trunk.castShadow = true;
    disposables.push(trunkGeo);
    g.add(trunk);

    const rootGeo = new THREE.CylinderGeometry(0.25, 0.48, 2.8, 7);
    disposables.push(rootGeo);
    for (let r = 0; r < 5; r++) {
      const ang = (r / 5) * Math.PI * 2;
      const root = new THREE.Mesh(rootGeo, this.trunkMat);
      root.position.set(Math.cos(ang) * 1.4, 0.55, Math.sin(ang) * 1.4);
      root.rotation.z = Math.cos(ang) * 0.7;
      root.rotation.x = -Math.sin(ang) * 0.7;
      g.add(root);
    }

    // Lush layered foliage canopy instead of solid blobs
    const foliageMat = new THREE.MeshStandardMaterial({
      color:
        this.currentSeason === 'autumn'
          ? 0xc46428
          : this.currentSeason === 'winter'
            ? 0x73857e
            : 0x3b7834,
      map: this.textures.leafClusterAlbedo,
      alphaTest: 0.4,
      roughness: 0.84,
      side: THREE.DoubleSide,
    });
    const cardGeo = new THREE.PlaneGeometry(5.6, 5.2);
    disposables.push(foliageMat, cardGeo);
    for (let c = 0; c < 18; c++) {
      const phi = Math.acos(1 - (2 * (c + 0.5)) / 18);
      const theta = c * 2.39996;
      const card = new THREE.Mesh(cardGeo, foliageMat);
      card.position.set(
        Math.sin(phi) * Math.cos(theta) * 3.1,
        10.2 + Math.cos(phi) * 2.4,
        Math.sin(phi) * Math.sin(theta) * 3.1,
      );
      card.rotation.set((c % 3) * 0.35, theta, 0);
      card.castShadow = true;
      g.add(card);
    }

    if (!alreadyInspected && groundH > -50) {
      const pGeo = new THREE.BoxGeometry(0.55, 0.4, 0.14);
      const pMat = new THREE.MeshStandardMaterial({ color: 0x3b2a19, roughness: 0.9 });
      disposables.push(pGeo, pMat);
      const plaque = new THREE.Mesh(pGeo, pMat);
      plaque.name = 'tree_inscription';
      plaque.position.set(0, 1.45, 1.48);
      g.add(plaque);
    }
    return g;
  }

  private pickTerrainColor(
    biome: BiomeId,
    surface: SurfaceType,
    height: number,
    soilPatchFactor: number,
    wetness: number,
    out: THREE.Color,
  ): void {
    if (surface === 'sand') {
      out.setHex(biome === 'arid_desert' ? 0xd9ba7c : 0xd6c396);
      return;
    }
    if (surface === 'snow') {
      out.setHex(0xdfe8f0);
      return;
    }
    if (surface === 'ice') {
      out.setHex(0x8bb9cf);
      return;
    }
    if (this.currentSeason === 'winter' && biome !== 'ocean_coast' && height > WATER_LEVEL + 0.3) {
      out.setHex(surface === 'rock' || surface === 'stone' ? 0x7b838a : 0xdde6ee);
      return;
    }
    if (surface === 'mud' || surface === 'water') {
      out.setHex(0x4a3d2e);
      return;
    }
    if (surface === 'gravel') {
      out.setHex(0x6d675c);
      return;
    }
    if (surface === 'dirt') {
      out.setHex(0x5a4733);
      return;
    }
    if (surface === 'rock' || surface === 'stone') {
      out.setHex(0x6b6d67);
      return;
    }

    if (this.currentSeason === 'autumn') {
      out.setHex(biome === 'dense_forest' ? 0x524628 : 0x735e2f);
    } else if (biome === 'dense_forest') {
      out.setHex(0x2d4825);
    } else if (biome === 'flower_fields' || biome === 'small_meadow') {
      out.setHex(0x426930);
    } else if (biome === 'ocean_coast') {
      out.setHex(0x4a7335);
    } else if (biome === 'abandoned_area' || biome === 'sunken_ruins') {
      out.setHex(0x474f37);
    } else {
      out.setHex(0x3a5d2c);
    }

    if (soilPatchFactor > 0.05) {
      this.tmpLitterColor.setHex(0x5b4a36);
      out.lerp(this.tmpLitterColor, soilPatchFactor * 0.68);
    }
    if (wetness > 0.1) {
      this.tmpLitterColor.setHex(0x322b20);
      out.lerp(this.tmpLitterColor, wetness * 0.42);
    }
  }

  private pickGrassColor(
    out: THREE.Color,
    seedVal: number,
    wetness: number,
    biome: string,
  ): void {
    if (this.currentSeason === 'winter' && biome !== 'ocean_coast') {
      out.setHex(0x9eab9f);
      return;
    }
    if (this.currentSeason === 'autumn' && biome !== 'ocean_coast') {
      const autPal = [0x8c6d2c, 0x735c24, 0x997932, 0x625725];
      out.setHex(autPal[Math.floor(seedVal * autPal.length) % autPal.length]);
      return;
    }
    if (biome === 'hills' || biome === 'rocky_area') {
      const hillPal = [0x455c27, 0x52692e, 0x3b4f21, 0x5d6e34];
      out.setHex(hillPal[Math.floor(seedVal * hillPal.length) % hillPal.length]);
    } else if (wetness > 0.35) {
      const wetPal = [0x224a1b, 0x2a5721, 0x326326, 0x1e4018];
      out.setHex(wetPal[Math.floor(seedVal * wetPal.length) % wetPal.length]);
    } else {
      const lushPal = [0x2c5220, 0x366126, 0x3f6e2b, 0x487830, 0x284a1d];
      out.setHex(lushPal[Math.floor(seedVal * lushPal.length) % lushPal.length]);
    }
  }

  private pickFlowerColor(speciesIdx: 0 | 1 | 2 | 3, out: THREE.Color, seedVal: number): void {
    if (speciesIdx === 3) {
      const pal = [0x264f21, 0x2f5e27, 0x396b2c, 0x21451c];
      out.setHex(pal[Math.floor(seedVal * pal.length) % pal.length]);
    } else if (speciesIdx === 0) {
      const pal = [0xf5efe0, 0xebd060, 0xf2df96, 0xebe4d1];
      out.setHex(pal[Math.floor(seedVal * pal.length) % pal.length]);
    } else if (speciesIdx === 1) {
      const pal = [0x887dc4, 0x7189c9, 0xa288c9, 0x6273b5];
      out.setHex(pal[Math.floor(seedVal * pal.length) % pal.length]);
    } else {
      const pal = [0xc94a42, 0xdb6e48, 0xc95f7b, 0xdf9443];
      out.setHex(pal[Math.floor(seedVal * pal.length) % pal.length]);
    }
  }

  private unloadChunk(key: string): void {
    const chunk = this.chunks.get(key);
    if (!chunk) return;
    this.worldGroup.remove(chunk.group);
    for (const d of chunk.disposables) d.dispose();
    this.chunks.delete(key);
  }

  public getActiveInteractables(): WorldInteractable[] {
    const result: WorldInteractable[] = [];
    for (const chunk of this.chunks.values()) {
      for (const item of chunk.interactables) {
        if (item.mesh.visible) result.push(item);
      }
    }
    return result;
  }

  public markCollected(chunkKeyStr: string, id: string): void {
    const chunk = this.chunks.get(chunkKeyStr);
    if (chunk) {
      const found = chunk.interactables.find((i) => i.id === id);
      if (found) found.mesh.visible = false;
    }
  }

  public getTreePositionsNear(
    x: number,
    z: number,
    radius: number,
  ): Array<{ x: number; y: number; z: number }> {
    const out: Array<{ x: number; y: number; z: number }> = [];
    const rSq = radius * radius;
    for (const chunk of this.chunks.values()) {
      for (const tp of chunk.treePositions) {
        const dx = tp.x - x;
        const dz = tp.z - z;
        if (dx * dx + dz * dz <= rSq) out.push(tp);
      }
    }
    return out;
  }

  public getLoadedChunkCount(): number {
    return this.chunks.size;
  }

  public dispose(): void {
    for (const key of Array.from(this.chunks.keys())) {
      this.unloadChunk(key);
    }
    this.terrainMat.dispose();
    this.waterMat.dispose();
    this.iceMat.dispose();
    for (const g of this.grassGeos) g.dispose();
    this.grassMat.dispose();
    for (const g of this.trunkGeos) g.dispose();
    this.trunkMat.dispose();
    for (const g of this.crownGeosHigh) g.dispose();
    this.crownGeoLow.dispose();
    this.broadFoliageMat.dispose();
    this.pineFoliageMat.dispose();
    this.palmFoliageMat.dispose();
    this.lowFoliageMat.dispose();
    for (const g of this.flowerGeos) g.dispose();
    this.flowerMat.dispose();
    this.rockGeo.dispose();
    this.rockMat.dispose();
    this.pebbleGeo.dispose();
    this.rootGeo.dispose();
    this.twigGeo.dispose();
    this.twigMat.dispose();
    this.fallenLeafGeo.dispose();
    this.fallenLeafMat.dispose();
    this.footprintGeo.dispose();
    this.footprintMat.dispose();
  }
}
