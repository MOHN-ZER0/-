import { hash2D } from './noise';
import type { BiomeId, SeasonType } from './types';

export type TreeSpecies =
  | 'pine'
  | 'oak'
  | 'birch'
  | 'ancient_sparse'
  | 'coastal_palm'
  | 'snow_spruce'
  | 'desert_acacia';

export type CrownShape =
  | 'conical'
  | 'broad'
  | 'tall_narrow'
  | 'irregular'
  | 'palm_frond'
  | 'umbrella';

export interface TreeSpec {
  treeSeed: number;
  species: TreeSpecies;
  crownShape: CrownShape;
  trunkArchetype: 0 | 1 | 2 | 3; // 0: straight, 1: leaning, 2: forked multi-trunk, 3: gnarled
  crownArchetype: 0 | 1 | 2 | 3 | 4 | 5; // 0: pine, 1: oak, 2: birch, 3: ancient, 4: palm, 5: acacia
  heightScale: number;
  widthScale: number;
  trunkThickness: number;
  leanX: number;
  leanZ: number;
  rotY: number;
  leafDensity: number; // 0.4 .. 1.0
  leafSize: number; // 0.75 .. 1.35
  trunkColorHex: number;
  leafColorHex: number;
}

const TRUNK_PALETTES: Record<TreeSpecies, number[]> = {
  pine: [0x4c3626, 0x5c4330, 0x6b4e38, 0x56463a, 0x735237],
  oak: [0x4a3728, 0x5e4935, 0x6b5845, 0x575049, 0x73553d],
  birch: [0xd2cab9, 0xc2b9a8, 0xe0d8c8, 0xb0a798, 0xc7beae],
  ancient_sparse: [0x443529, 0x544840, 0x625040, 0x4e4339],
  coastal_palm: [0x7d6548, 0x8d7456, 0x6e583e, 0x998061],
  snow_spruce: [0x3d3028, 0x4b3d33, 0x544841],
  desert_acacia: [0x6e543a, 0x7d6145, 0x5c4632],
};

const SPRING_SUMMER_LEAF_PALETTES: Record<TreeSpecies, number[]> = {
  pine: [0x2f6835, 0x38783e, 0x428443, 0x29592e, 0x4c8c49],
  oak: [0x3c7b30, 0x4b8f39, 0x5a9e42, 0x356e2b, 0x65a84a],
  birch: [0x629e40, 0x72ad49, 0x82b852, 0x568d37],
  ancient_sparse: [0x4c703b, 0x5a7d44, 0x66874a],
  coastal_palm: [0x498c35, 0x589d3e, 0x64a644, 0x3f7c2d],
  snow_spruce: [0x355c4c, 0x486e5f, 0x7c9894, 0x9bb3b0],
  desert_acacia: [0x677c35, 0x7a8d3e, 0x586b2d],
};

const AUTUMN_LEAF_PALETTES: Record<TreeSpecies, number[]> = {
  pine: [0x336332, 0x3c6d37, 0x4b7438],
  oak: [0xc45e29, 0xd9852f, 0xa23d20, 0xba712b, 0x825828],
  birch: [0xe3aa30, 0xd49027, 0xf0be3e, 0xc77b27],
  ancient_sparse: [0x9e592b, 0x85512c, 0xb07030],
  coastal_palm: [0x588a34, 0x6c993c],
  snow_spruce: [0x3b5c4d, 0x4d6b5e],
  desert_acacia: [0x787c35, 0x8d823b],
};

const WINTER_LEAF_PALETTES: Record<TreeSpecies, number[]> = {
  pine: [0x325241, 0x3e604f, 0x6b847c, 0x8ca39f],
  oak: [0x685c4f, 0x7a6c5e, 0x8d8277],
  birch: [0x89857c, 0x9f9b92, 0xb4b0a8],
  ancient_sparse: [0x64615b, 0x7a766e],
  coastal_palm: [0x4d7e39, 0x5c8b44],
  snow_spruce: [0x58786e, 0x8fa9a5, 0xb5cac7],
  desert_acacia: [0x68723d, 0x798047],
};

export function generateTreeSpec(
  worldSeed: number,
  ix: number,
  iz: number,
  biome: BiomeId,
  season: SeasonType,
): TreeSpec {
  const r0 = hash2D(ix * 13 + 7, iz * 29 + 11, worldSeed + 511);
  const r1 = hash2D(ix * 31 + 3, iz * 17 + 19, worldSeed + 617);
  const r2 = hash2D(ix * 43 + 17, iz * 53 + 23, worldSeed + 727);
  const r3 = hash2D(ix * 61 + 29, iz * 37 + 41, worldSeed + 839);
  const r4 = hash2D(ix * 79 + 5, iz * 71 + 13, worldSeed + 947);
  const r5 = hash2D(ix * 97 + 1, iz * 89 + 3, worldSeed + 1021);

  let species: TreeSpecies = 'oak';
  if (biome === 'ocean_coast') {
    species = r0 < 0.62 ? 'coastal_palm' : r0 < 0.86 ? 'oak' : 'pine';
  } else if (biome === 'frozen_tundra') {
    species = r0 < 0.82 ? 'snow_spruce' : 'pine';
  } else if (biome === 'arid_desert') {
    species = r0 < 0.65 ? 'coastal_palm' : 'desert_acacia';
  } else if (biome === 'sunken_ruins') {
    species = r0 < 0.55 ? 'ancient_sparse' : r0 < 0.85 ? 'pine' : 'birch';
  } else if (biome === 'dense_forest') {
    species = r0 < 0.56 ? 'pine' : r0 < 0.84 ? 'oak' : r0 < 0.95 ? 'birch' : 'ancient_sparse';
  } else if (biome === 'hills' || biome === 'rocky_area') {
    species = r0 < 0.7 ? 'pine' : r0 < 0.9 ? 'ancient_sparse' : 'birch';
  } else if (biome === 'abandoned_area') {
    species = r0 < 0.45 ? 'ancient_sparse' : r0 < 0.78 ? 'pine' : 'oak';
  } else if (biome === 'valley' || biome === 'river' || biome === 'lake') {
    species = r0 < 0.42 ? 'birch' : r0 < 0.8 ? 'oak' : 'pine';
  } else {
    species = r0 < 0.48 ? 'oak' : r0 < 0.76 ? 'birch' : 'pine';
  }

  let crownShape: CrownShape = 'broad';
  let crownArchetype: 0 | 1 | 2 | 3 | 4 | 5 = 1;
  if (species === 'coastal_palm') {
    crownShape = 'palm_frond';
    crownArchetype = 4;
  } else if (species === 'desert_acacia') {
    crownShape = 'umbrella';
    crownArchetype = 5;
  } else if (species === 'pine' || species === 'snow_spruce') {
    crownShape = r1 < 0.55 ? 'tall_narrow' : 'conical';
    crownArchetype = 0;
  } else if (species === 'oak') {
    crownShape = r1 < 0.6 ? 'broad' : 'irregular';
    crownArchetype = r1 < 0.65 ? 1 : 3;
  } else if (species === 'birch') {
    crownShape = r1 < 0.5 ? 'tall_narrow' : 'irregular';
    crownArchetype = 2;
  } else {
    crownShape = 'irregular';
    crownArchetype = 3;
  }

  const trunkArchetype: 0 | 1 | 2 | 3 =
    species === 'pine' || species === 'snow_spruce'
      ? r2 < 0.72
        ? 0
        : 1
      : species === 'coastal_palm'
        ? 1
        : r2 < 0.35
          ? 0
          : r2 < 0.6
            ? 1
            : r2 < 0.82
              ? 2
              : 3;

  const heightScale =
    species === 'pine' || species === 'snow_spruce'
      ? 0.95 + r3 * 0.85
      : species === 'coastal_palm'
        ? 1.05 + r3 * 0.65
        : species === 'birch'
          ? 0.85 + r3 * 0.6
          : 0.78 + r3 * 0.68;
  const widthScale =
    crownShape === 'broad' || crownShape === 'umbrella'
      ? 1.05 + r4 * 0.52
      : crownShape === 'tall_narrow'
        ? 0.72 + r4 * 0.3
        : 0.86 + r4 * 0.44;
  const trunkThickness =
    (0.8 + r5 * 0.5) * (species === 'birch' || species === 'coastal_palm' ? 0.74 : 1.0);

  const leanMag =
    species === 'coastal_palm'
      ? 0.14 + r4 * 0.14
      : trunkArchetype === 1 || trunkArchetype === 3
        ? 0.08 + r4 * 0.1
        : 0.02;
  const leanAngle = r5 * Math.PI * 2;

  const trunkPal = TRUNK_PALETTES[species];
  const trunkColorHex = trunkPal[Math.floor(r2 * trunkPal.length) % trunkPal.length];

  const leafPal =
    season === 'autumn'
      ? AUTUMN_LEAF_PALETTES[species]
      : season === 'winter'
        ? WINTER_LEAF_PALETTES[species]
        : SPRING_SUMMER_LEAF_PALETTES[species];
  const leafColorHex = leafPal[Math.floor(r5 * leafPal.length) % leafPal.length];

  return {
    treeSeed: Math.floor(r0 * 1_000_000),
    species,
    crownShape,
    trunkArchetype,
    crownArchetype,
    heightScale,
    widthScale,
    trunkThickness,
    leanX: Math.cos(leanAngle) * leanMag,
    leanZ: Math.sin(leanAngle) * leanMag,
    rotY: r1 * Math.PI * 2,
    leafDensity: species === 'ancient_sparse' ? 0.55 + r3 * 0.25 : 0.72 + r4 * 0.28,
    leafSize: 0.88 + r2 * 0.42,
    trunkColorHex,
    leafColorHex,
  };
}
