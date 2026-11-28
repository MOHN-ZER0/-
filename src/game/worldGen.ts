import { fbm2D, hash2D, ridgeNoise2D, smoothstep } from './noise';
import type { BiomeId, SurfaceType, WorldId } from './types';

export const CHUNK_SIZE = 48; // meters per chunk edge
export const WATER_LEVEL = -1.2;
export const DEFAULT_SEED = 847291;

export interface TerrainSample {
  height: number;
  moisture: number;
  temperature: number;
  riverFactor: number; // 0..1 (1 = river bed)
  lakeFactor: number; // 0..1 (1 = lake basin)
  abandonedFactor: number; // 0..1
  soilPatchFactor: number; // 0..1 (exposed natural soil / earth pockets)
  wetness: number; // 0..1 (damp soil near water or hollows)
  biome: BiomeId;
  surface: SurfaceType;
  treeDensity: number;
  grassDensity: number;
  flowerDensity: number;
  rockDensity: number;
}

export function worldToChunk(x: number, z: number): { cx: number; cz: number } {
  return {
    cx: Math.floor(x / CHUNK_SIZE),
    cz: Math.floor(z / CHUNK_SIZE),
  };
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export const SPAWN_POS = { x: 0, z: 0 };
export const FIRST_MAP_POS = { x: 24, z: -34 };
export const GIANT_TREE_POS = { x: 74, z: -82 };
export const INITIAL_CABIN_POS = { x: 196, z: -204 };

function dist2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

// Compute multi-layered non-dome geological elevation
function computeGeologicalElevation(x: number, z: number, seed: number): {
  height: number;
  macro: number;
  ridgeMask: number;
  hollow: number;
} {
  const warp1X = fbm2D(x * 0.0028, z * 0.0028, seed + 17, 3) * 38;
  const warp1Z = fbm2D(x * 0.0028 + 11.7, z * 0.0028 - 6.3, seed + 53, 3) * 38;
  const wx = x + warp1X;
  const wz = z + warp1Z;

  const macro = fbm2D(wx * 0.0019, wz * 0.0019, seed + 101, 4);
  const plainsEase = Math.sign(macro) * Math.pow(Math.abs(macro), 1.45) * 14.5;

  const angle = 0.62;
  const rx = wx * Math.cos(angle) - wz * Math.sin(angle);
  const rz = wx * Math.sin(angle) + wz * Math.cos(angle);
  const ridgeMask = smoothstep(-0.08, 0.42, macro + fbm2D(wx * 0.0031, wz * 0.0031, seed + 157, 2) * 0.35);
  const elongatedRidge = ridgeNoise2D(rx * 0.0022, rz * 0.0064, seed + 203, 3);
  const crossFlank = fbm2D(rx * 0.0052 + 7.1, rz * 0.0033 - 3.9, seed + 241, 3);
  const hillLift = ridgeMask * (elongatedRidge * 12.5 + Math.max(0, crossFlank) * 4.5);

  const hollowRaw = fbm2D(wx * 0.0095 - 4.2, wz * 0.0095 + 8.6, seed + 283, 2);
  const hollow = hollowRaw < -0.18 ? smoothstep(-0.18, -0.58, hollowRaw) * 2.2 : 0;

  const micro = fbm2D(x * 0.022, z * 0.022, seed + 307, 2) * 0.42;

  const height = plainsEase + hillLift - hollow + micro + 1.2;
  return { height, macro, ridgeMask, hollow };
}

export function sampleTerrain(
  x: number,
  z: number,
  seed: number = DEFAULT_SEED,
  cabinFlattenPos?: { x: number; z: number } | null,
  worldId: WorldId = 'plains_origin',
): TerrainSample {
  if (worldId !== 'plains_origin') {
    return sampleThemedWorldTerrain(x, z, seed, cabinFlattenPos ?? null, worldId);
  }

  const geo = computeGeologicalElevation(x, z, seed);
  let height = geo.height;

  const cWarpX = fbm2D(x * 0.003, z * 0.003, seed + 389, 2) * 22;
  const cWarpZ = fbm2D(x * 0.003 + 5.1, z * 0.003 - 9.2, seed + 397, 2) * 22;
  const wx = x + cWarpX;
  const wz = z + cWarpZ;

  const moisture = fbm2D(wx * 0.0034 + 31.2, wz * 0.0034 - 17.8, seed + 409, 3) * 0.5 + 0.5;
  const temperature = fbm2D(wx * 0.0029 - 22.1, wz * 0.0029 + 44.5, seed + 503, 3) * 0.5 + 0.5;

  const riverNoise = Math.abs(fbm2D(wx * 0.0021 + 5.7, wz * 0.0021 - 8.3, seed + 613, 3));
  const riverFactor = 1 - smoothstep(0.015, 0.062, riverNoise);

  const lakeRaw = Math.max(0, -geo.macro - 0.14) * (moisture > 0.46 ? 1 : 0);
  const lakeFactor = smoothstep(0.02, 0.22, lakeRaw);

  const distFromOrigin = Math.hypot(x, z);
  const abandonField = fbm2D(x * 0.0058, z * 0.0058, seed + 719, 2);
  const abandonedFactor =
    distFromOrigin > 130 ? smoothstep(0.45, 0.62, abandonField) : 0;

  if (riverFactor > 0.001) {
    const riverBed = WATER_LEVEL - 1.3;
    height = height * (1 - riverFactor * 0.9) + riverBed * (riverFactor * 0.9);
  }

  if (lakeFactor > 0.001) {
    const lakeBed = WATER_LEVEL - 2.3;
    height = height * (1 - lakeFactor * 0.85) + lakeBed * (lakeFactor * 0.85);
  }

  const dSpawn = dist2D(x, z, SPAWN_POS.x, SPAWN_POS.z);
  const dMap = dist2D(x, z, FIRST_MAP_POS.x, FIRST_MAP_POS.z);
  const dInitCabin = dist2D(x, z, INITIAL_CABIN_POS.x, INITIAL_CABIN_POS.z);

  if (dSpawn < 48) {
    const t = 1 - smoothstep(16, 48, dSpawn);
    height = height * (1 - t) + 1.35 * t;
  }
  if (dMap < 24) {
    const t = 1 - smoothstep(8, 24, dMap);
    height = height * (1 - t) + 1.65 * t;
  }
  if (dInitCabin < 30) {
    const t = 1 - smoothstep(11, 30, dInitCabin);
    height = height * (1 - t) + 3.0 * t;
  }

  if (cabinFlattenPos) {
    const dc = dist2D(x, z, cabinFlattenPos.x, cabinFlattenPos.z);
    if (dc < 18) {
      const centerGeo = computeGeologicalElevation(cabinFlattenPos.x, cabinFlattenPos.z, seed);
      const targetH = Math.max(WATER_LEVEL + 1.6, centerGeo.height);
      const blend = 1 - smoothstep(9.5, 18, dc);
      height = height * (1 - blend) + targetH * blend;
    }
  }

  const soilNoise = fbm2D(x * 0.042 + 12.1, z * 0.042 - 7.4, seed + 823, 2);
  const soilPatchFactor = smoothstep(0.22, 0.56, soilNoise);
  const wetness = Math.max(
    smoothstep(WATER_LEVEL + 1.6, WATER_LEVEL - 0.1, height),
    riverFactor * 0.85,
    lakeFactor * 0.85,
    geo.hollow * 0.35,
  );

  let biome: BiomeId = 'open_grasslands';
  if (lakeFactor > 0.45 && height < WATER_LEVEL + 0.4) {
    biome = 'lake';
  } else if (riverFactor > 0.45 && height < WATER_LEVEL + 0.6) {
    biome = 'river';
  } else if (abandonedFactor > 0.5) {
    biome = 'abandoned_area';
  } else if (height > 11.2) {
    biome = geo.ridgeMask > 0.72 && soilPatchFactor > 0.45 ? 'rocky_area' : 'hills';
  } else if (geo.macro < -0.2 && height >= WATER_LEVEL + 0.25) {
    biome = 'valley';
  } else if (moisture > 0.55) {
    const meadowPocket = fbm2D(x * 0.02, z * 0.02, seed + 881, 2);
    biome = meadowPocket > 0.26 ? 'small_meadow' : 'dense_forest';
  } else if (temperature > 0.54 && moisture > 0.42) {
    biome = 'flower_fields';
  } else if (geo.ridgeMask > 0.78 && height > 6.5) {
    biome = 'rocky_area';
  } else {
    biome = 'open_grasslands';
  }

  let surface: SurfaceType = 'grass';
  if (height < WATER_LEVEL - 0.1) {
    surface = 'water';
  } else if (height < WATER_LEVEL + 0.42 || riverFactor > 0.36 || lakeFactor > 0.36) {
    surface = soilPatchFactor > 0.45 ? 'gravel' : 'mud';
  } else if (biome === 'rocky_area' || height > 15.2) {
    surface = soilPatchFactor > 0.48 ? 'stone' : 'rock';
  } else if (soilPatchFactor > 0.44) {
    surface = height > 8.5 ? 'gravel' : 'dirt';
  }

  const densities = getBiomeDensities(biome);

  return {
    height,
    moisture,
    temperature,
    riverFactor,
    lakeFactor,
    abandonedFactor,
    soilPatchFactor,
    wetness,
    biome,
    surface,
    ...densities,
  };
}

function sampleThemedWorldTerrain(
  x: number,
  z: number,
  seed: number,
  cabinPos: { x: number; z: number } | null,
  worldId: WorldId,
): TerrainSample {
  const cx = cabinPos?.x ?? 0;
  const cz = cabinPos?.z ?? 0;
  const dCabin = dist2D(x, z, cx, cz);
  const micro = fbm2D(x * 0.024, z * 0.024, seed + 401, 2) * 0.48;
  const soilNoise = fbm2D(x * 0.045 + 14.3, z * 0.045 - 8.1, seed + 823, 2);
  const soilPatchFactor = smoothstep(0.24, 0.58, soilNoise);

  if (worldId === 'vortex_island') {
    // Organic sculpted island centered near (0,0), sandy shoreline at r=48..60m, ocean beyond
    const angleNoise = fbm2D(x * 0.015, z * 0.015, seed + 91, 3) * 14;
    const r = Math.hypot(x - 4, z + 4) + angleNoise;
    const islandDrop = smoothstep(38, 66, r);
    const hill = Math.max(0, fbm2D(x * 0.012, z * 0.012, seed + 137, 3)) * 5.2 * (1 - islandDrop);
    let height = 2.6 + hill + micro * (1 - islandDrop * 0.6) - islandDrop * 7.8;

    // Dock cove gentle slope at (34, -36)
    const dDock = dist2D(x, z, 34, -36);
    if (dDock < 14) {
      const t = 1 - smoothstep(4, 14, dDock);
      height = height * (1 - t) + (WATER_LEVEL + 0.15) * t;
    }

    // Cabin plateau
    if (dCabin < 19) {
      const t = 1 - smoothstep(9.5, 19, dCabin);
      height = height * (1 - t) + 2.6 * t;
    }

    const isUnderwater = height < WATER_LEVEL - 0.05;
    const isBeach = !isUnderwater && height < WATER_LEVEL + 1.05;
    const surface: SurfaceType = isUnderwater
      ? 'water'
      : isBeach
        ? 'sand'
        : soilPatchFactor > 0.52
          ? 'dirt'
          : 'grass';
    const biome: BiomeId = isBeach || isUnderwater ? 'ocean_coast' : 'ocean_coast';
    const wetness = smoothstep(WATER_LEVEL + 1.4, WATER_LEVEL - 0.2, height);
    return {
      height,
      moisture: 0.72,
      temperature: 0.68,
      riverFactor: 0,
      lakeFactor: isUnderwater ? 1 : 0,
      abandonedFactor: 0,
      soilPatchFactor,
      wetness,
      biome,
      surface,
      treeDensity: isBeach || isUnderwater ? 0.03 : 0.34,
      grassDensity: isBeach || isUnderwater ? 0.08 : 0.85,
      flowerDensity: isBeach || isUnderwater ? 0.02 : 0.36,
      rockDensity: isBeach ? 0.38 : 0.14,
    };
  }

  if (worldId === 'frozen_valley') {
    const ridge = ridgeNoise2D(x * 0.008, z * 0.008, seed + 711, 3) * 14;
    const valley = fbm2D(x * 0.0045, z * 0.0045, seed + 733, 3) * 6;
    let height = 2.0 + valley + ridge * smoothstep(22, 90, dCabin) + micro;

    // Frozen lake basin centered at (-24, -28)
    const dLake = dist2D(x, z, -24, -28);
    const lakeFactor = 1 - smoothstep(14, 28, dLake);
    if (lakeFactor > 0.01) {
      height = height * (1 - lakeFactor) + (WATER_LEVEL + 0.02) * lakeFactor;
    }

    // Ice cave approach plateau (-58, -66)
    const dCave = dist2D(x, z, -58, -66);
    if (dCave < 16) {
      const t = 1 - smoothstep(6, 16, dCave);
      height = height * (1 - t) + 3.2 * t;
    }

    if (dCabin < 18) {
      const t = 1 - smoothstep(9.5, 18, dCabin);
      height = height * (1 - t) + 2.4 * t;
    }

    const isIce = lakeFactor > 0.52;
    const surface: SurfaceType = isIce
      ? 'ice'
      : height > 10.5
        ? 'rock'
        : 'snow';
    return {
      height,
      moisture: 0.55,
      temperature: 0.12,
      riverFactor: 0,
      lakeFactor,
      abandonedFactor: 0,
      soilPatchFactor: soilPatchFactor * 0.35,
      wetness: isIce ? 0.8 : 0.15,
      biome: 'frozen_tundra',
      surface,
      treeDensity: isIce ? 0 : 0.42,
      grassDensity: isIce ? 0 : 0.18,
      flowerDensity: 0,
      rockDensity: height > 8 ? 0.52 : 0.22,
    };
  }

  if (worldId === 'forgotten_forest') {
    const undulation = fbm2D(x * 0.006, z * 0.006, seed + 523, 3) * 5.2;
    let height = 2.2 + undulation + micro;
    const riverNoise = Math.abs(fbm2D(x * 0.0055 + 4.1, z * 0.0055 - 2.9, seed + 613, 2));
    const riverFactor = 1 - smoothstep(0.02, 0.075, riverNoise);
    if (riverFactor > 0.01 && dCabin > 16) {
      height = height * (1 - riverFactor * 0.85) + (WATER_LEVEL - 0.9) * (riverFactor * 0.85);
    }
    if (dCabin < 18) {
      const t = 1 - smoothstep(9.5, 18, dCabin);
      height = height * (1 - t) + 2.2 * t;
    }
    // Flatten Shrine & 3 Ruin pillars
    const shrineD = dist2D(x, z, 64, 54);
    if (shrineD < 14) {
      const t = 1 - smoothstep(6, 14, shrineD);
      height = height * (1 - t) + 2.8 * t;
    }
    const surface: SurfaceType =
      height < WATER_LEVEL - 0.1
        ? 'water'
        : height < WATER_LEVEL + 0.4
          ? 'mud'
          : soilPatchFactor > 0.42
            ? 'dirt'
            : 'grass';
    return {
      height,
      moisture: 0.84,
      temperature: 0.46,
      riverFactor,
      lakeFactor: 0,
      abandonedFactor: 0.4,
      soilPatchFactor,
      wetness: riverFactor * 0.8,
      biome: 'dense_forest',
      surface,
      treeDensity: shrineD < 10 ? 0.04 : 0.86,
      grassDensity: 0.78,
      flowerDensity: 0.34,
      rockDensity: 0.25,
    };
  }

  if (worldId === 'desert_silence') {
    // Wind-rippled sand dunes
    const duneWave = Math.sin((x * 0.055 + z * 0.032) + fbm2D(x * 0.012, z * 0.012, seed + 31, 2) * 3.2);
    const duneBase = fbm2D(x * 0.004, z * 0.004, seed + 88, 3) * 6.5;
    let height = 2.2 + duneBase + duneWave * 2.1 + micro * 0.4;

    // Hidden Oasis basin at (-72, 48)
    const dOasis = dist2D(x, z, -72, 48);
    const oasisMask = 1 - smoothstep(10, 26, dOasis);
    if (oasisMask > 0.01) {
      const poolDrop = dOasis < 8.5 ? WATER_LEVEL - 0.75 : WATER_LEVEL + 0.55;
      height = height * (1 - oasisMask) + poolDrop * oasisMask;
    }

    if (dCabin < 18) {
      const t = 1 - smoothstep(9.5, 18, dCabin);
      height = height * (1 - t) + 2.3 * t;
    }

    const inPool = dOasis < 8.5 && height < WATER_LEVEL;
    const isOasisEdge = dOasis < 20 && !inPool;
    const surface: SurfaceType = inPool
      ? 'water'
      : isOasisEdge
        ? 'grass'
        : soilPatchFactor > 0.65
          ? 'gravel'
          : 'sand';

    return {
      height,
      moisture: isOasisEdge ? 0.75 : 0.08,
      temperature: 0.92,
      riverFactor: 0,
      lakeFactor: inPool ? 1 : 0,
      abandonedFactor: 0,
      soilPatchFactor: isOasisEdge ? 0.2 : 0.72,
      wetness: isOasisEdge ? 0.55 : 0,
      biome: 'arid_desert',
      surface,
      treeDensity: isOasisEdge ? 0.58 : 0.03,
      grassDensity: isOasisEdge ? 0.85 : 0.05,
      flowerDensity: isOasisEdge ? 0.42 : 0.01,
      rockDensity: isOasisEdge ? 0.18 : 0.24,
    };
  }

  if (worldId === 'sunken_coast') {
    const shoal = fbm2D(x * 0.014, z * 0.014, seed + 211, 3) * 2.4;
    let height = -0.35 + shoal + micro * 0.4;
    if (dCabin < 19) {
      const t = 1 - smoothstep(9.5, 19, dCabin);
      height = height * (1 - t) + 1.35 * t;
    }
    const dTower = dist2D(x, z, 78, 74);
    if (dTower < 12) {
      const t = 1 - smoothstep(5, 12, dTower);
      height = height * (1 - t) + (WATER_LEVEL + 0.25) * t;
    }
    const underwater = height < WATER_LEVEL - 0.05;
    const surface: SurfaceType = underwater
      ? 'water'
      : height < WATER_LEVEL + 0.45
        ? 'mud'
        : 'stone';
    return {
      height,
      moisture: 0.92,
      temperature: 0.48,
      riverFactor: 0,
      lakeFactor: underwater ? 1 : 0,
      abandonedFactor: 0.75,
      soilPatchFactor: 0.45,
      wetness: 0.9,
      biome: 'sunken_ruins',
      surface,
      treeDensity: underwater ? 0 : 0.22,
      grassDensity: underwater ? 0 : 0.55,
      flowerDensity: underwater ? 0 : 0.16,
      rockDensity: 0.48,
    };
  }

  // endless_meadow (World 6)
  const rolling = fbm2D(x * 0.0032, z * 0.0032, seed + 991, 3) * 4.5;
  let height = 2.0 + rolling + micro * 0.55;
  if (dCabin < 18) {
    const t = 1 - smoothstep(9.5, 18, dCabin);
    height = height * (1 - t) + 2.2 * t;
  }
  return {
    height,
    moisture: 0.62,
    temperature: 0.58,
    riverFactor: 0,
    lakeFactor: 0,
    abandonedFactor: 0,
    soilPatchFactor: soilPatchFactor * 0.45,
    wetness: 0.18,
    biome: 'flower_fields',
    surface: soilPatchFactor > 0.62 ? 'dirt' : 'grass',
    treeDensity: 0.16,
    grassDensity: 0.98,
    flowerDensity: 0.95,
    rockDensity: 0.09,
  };
}

function getBiomeDensities(biome: BiomeId): {
  treeDensity: number;
  grassDensity: number;
  flowerDensity: number;
  rockDensity: number;
} {
  switch (biome) {
    case 'open_grasslands':
      return { treeDensity: 0.11, grassDensity: 0.92, flowerDensity: 0.34, rockDensity: 0.08 };
    case 'dense_forest':
      return { treeDensity: 0.88, grassDensity: 0.58, flowerDensity: 0.16, rockDensity: 0.18 };
    case 'small_meadow':
      return { treeDensity: 0.06, grassDensity: 0.98, flowerDensity: 0.58, rockDensity: 0.06 };
    case 'flower_fields':
      return { treeDensity: 0.08, grassDensity: 0.9, flowerDensity: 0.96, rockDensity: 0.06 };
    case 'hills':
      return { treeDensity: 0.34, grassDensity: 0.65, flowerDensity: 0.16, rockDensity: 0.38 };
    case 'rocky_area':
      return { treeDensity: 0.08, grassDensity: 0.26, flowerDensity: 0.05, rockDensity: 0.88 };
    case 'valley':
      return { treeDensity: 0.36, grassDensity: 0.84, flowerDensity: 0.38, rockDensity: 0.16 };
    case 'river':
    case 'lake':
      return { treeDensity: 0.2, grassDensity: 0.58, flowerDensity: 0.28, rockDensity: 0.44 };
    case 'abandoned_area':
      return { treeDensity: 0.26, grassDensity: 0.54, flowerDensity: 0.08, rockDensity: 0.48 };
    case 'ocean_coast':
      return { treeDensity: 0.34, grassDensity: 0.85, flowerDensity: 0.36, rockDensity: 0.22 };
    case 'frozen_tundra':
      return { treeDensity: 0.42, grassDensity: 0.18, flowerDensity: 0, rockDensity: 0.28 };
    case 'arid_desert':
      return { treeDensity: 0.05, grassDensity: 0.08, flowerDensity: 0.02, rockDensity: 0.24 };
    case 'sunken_ruins':
      return { treeDensity: 0.22, grassDensity: 0.55, flowerDensity: 0.16, rockDensity: 0.48 };
  }
}

export function getTerrainSlope(
  x: number,
  z: number,
  seed: number = DEFAULT_SEED,
  worldId: WorldId = 'plains_origin',
): number {
  const eps = 2.0;
  const hL = sampleTerrain(x - eps, z, seed, null, worldId).height;
  const hR = sampleTerrain(x + eps, z, seed, null, worldId).height;
  const hD = sampleTerrain(x, z - eps, seed, null, worldId).height;
  const hU = sampleTerrain(x, z + eps, seed, null, worldId).height;
  const dx = (hR - hL) / (2 * eps);
  const dz = (hU - hD) / (2 * eps);
  return Math.hypot(dx, dz);
}

const TARGET_BIOME_SEQUENCE: BiomeId[] = [
  'open_grasslands',
  'dense_forest',
  'lake',
  'hills',
  'abandoned_area',
  'flower_fields',
  'valley',
  'rocky_area',
];

export interface CabinPlacement {
  x: number;
  y: number;
  z: number;
  yaw: number;
  biome: BiomeId;
}

export function findNextCabinLocation(
  seed: number,
  currentX: number,
  currentZ: number,
  nextShiftIndex: number,
): CabinPlacement {
  const desiredBiome =
    TARGET_BIOME_SEQUENCE[nextShiftIndex % TARGET_BIOME_SEQUENCE.length];

  let bestScore = -Infinity;
  let best: CabinPlacement = {
    x: currentX + 260,
    y: 3,
    z: currentZ - 180,
    yaw: 0,
    biome: 'open_grasslands',
  };

  for (let i = 0; i < 72; i++) {
    const r1 = hash2D(nextShiftIndex * 19 + i, i * 7 + 3, seed + 911);
    const r2 = hash2D(i * 13 + 5, nextShiftIndex * 29 + i, seed + 997);
    const angle = r1 * Math.PI * 2;
    const dist = 230 + r2 * 190;
    const cx = Math.round(currentX + Math.cos(angle) * dist);
    const cz = Math.round(currentZ + Math.sin(angle) * dist);

    const sample = sampleTerrain(cx, cz, seed, { x: cx, z: cz });
    if (sample.height < WATER_LEVEL + 1.5) continue;

    const slope = getTerrainSlope(cx, cz, seed);
    if (slope > 0.32) continue;

    let biomeScore = 0;
    if (desiredBiome === 'lake') {
      const nearWater =
        sampleTerrain(cx + 22, cz, seed).height < WATER_LEVEL ||
        sampleTerrain(cx - 22, cz, seed).height < WATER_LEVEL ||
        sampleTerrain(cx, cz + 22, seed).height < WATER_LEVEL ||
        sampleTerrain(cx, cz - 22, seed).height < WATER_LEVEL;
      biomeScore = nearWater ? 40 : sample.moisture * 10;
    } else if (sample.biome === desiredBiome) {
      biomeScore = 35;
    } else if (
      desiredBiome === 'abandoned_area' &&
      (sample.biome === 'valley' || sample.biome === 'dense_forest')
    ) {
      biomeScore = 18;
    }

    const flatnessScore = (0.35 - slope) * 30;
    const elevationBonus =
      desiredBiome === 'hills' ? Math.max(0, sample.height - 6) * 2 : 0;
    const score = biomeScore + flatnessScore + elevationBonus;

    if (score > bestScore) {
      bestScore = score;
      const yaw = hash2D(cx, cz, seed + 333) * Math.PI * 2;
      best = {
        x: cx,
        y: sample.height,
        z: cz,
        yaw,
        biome: sample.biome,
      };
    }
  }

  return best;
}
