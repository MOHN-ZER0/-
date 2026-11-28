export type BedSide = 'left' | 'right' | 'foot';

export interface BedDescriptor {
  // World position of bed floor center
  centerX: number;
  floorY: number;
  centerZ: number;
  // Yaw of bed: +local Z points from headboard toward foot of bed
  yaw: number;
  width: number; // X extent (meters)
  length: number; // Z extent (meters)
  mattressTopY: number; // absolute world Y of mattress surface
  pillowLocalZ: number; // local Z of pillow center (negative = headboard side)
  accessibleSides: BedSide[]; // sides not blocked by walls/furniture
}

export interface BedSleepPlan {
  side: BedSide;
  approachX: number;
  approachY: number;
  approachZ: number;
  approachYaw: number; // facing the bed edge before turning to sit
  sitEdgeX: number;
  sitEdgeY: number;
  sitEdgeZ: number;
  sitOutwardYaw: number; // facing outward from mattress edge when sitting
  lieCenterX: number;
  lieCenterY: number;
  lieCenterZ: number;
  lieHeadYaw: number; // character yaw so head rests on pillow and feet point to foot-end
  bedBoundsLocal: { minX: number; maxX: number; minZ: number; maxZ: number };
}

function localToWorld(
  bed: BedDescriptor,
  lx: number,
  lz: number,
): { x: number; z: number } {
  const cos = Math.cos(bed.yaw);
  const sin = Math.sin(bed.yaw);
  // Three.js Y rotation: x' = x*cos + z*sin, z' = -x*sin + z*cos
  return {
    x: bed.centerX + lx * cos + lz * sin,
    z: bed.centerZ - lx * sin + lz * cos,
  };
}

function worldToLocal(
  bed: BedDescriptor,
  wx: number,
  wz: number,
): { x: number; z: number } {
  const dx = wx - bed.centerX;
  const dz = wz - bed.centerZ;
  const cos = Math.cos(bed.yaw);
  const sin = Math.sin(bed.yaw);
  return {
    x: dx * cos - dz * sin,
    z: dx * sin + dz * cos,
  };
}

/**
 * Computes an obstacle-free, mattress-bounded sleep & wake plan for ANY bed
 * given its dimensions, orientation, accessible sides, and player approach position.
 */
export function computeBedSleepPlan(
  bed: BedDescriptor,
  playerX: number,
  playerZ: number,
): BedSleepPlan {
  const localP = worldToLocal(bed, playerX, playerZ);
  const sides = bed.accessibleSides.length > 0 ? bed.accessibleSides : (['right'] as BedSide[]);

  const halfW = bed.width * 0.5;
  const halfL = bed.length * 0.5;
  const standClearance = 0.42;

  const sideCandidates: Record<
    BedSide,
    { standLx: number; standLz: number; sitLx: number; sitLz: number; faceInYaw: number; faceOutYaw: number }
  > = {
    right: {
      standLx: halfW + standClearance,
      standLz: clamp(localP.z, -halfL * 0.25, halfL * 0.45),
      sitLx: halfW - 0.24,
      sitLz: 0.1,
      faceInYaw: bed.yaw + Math.PI * 0.5, // looking -localX into bed
      faceOutYaw: bed.yaw - Math.PI * 0.5, // looking +localX away from bed
    },
    left: {
      standLx: -(halfW + standClearance),
      standLz: clamp(localP.z, -halfL * 0.25, halfL * 0.45),
      sitLx: -(halfW - 0.24),
      sitLz: 0.1,
      faceInYaw: bed.yaw - Math.PI * 0.5, // looking +localX into bed
      faceOutYaw: bed.yaw + Math.PI * 0.5, // looking -localX away from bed
    },
    foot: {
      standLx: clamp(localP.x, -halfW * 0.3, halfW * 0.3),
      standLz: halfL + standClearance,
      sitLx: 0,
      sitLz: halfL - 0.26,
      faceInYaw: bed.yaw, // looking -localZ toward headboard
      faceOutYaw: bed.yaw + Math.PI, // looking +localZ away from foot
    },
  };

  let chosenSide: BedSide = sides[0];
  let bestDistSq = Infinity;
  for (const s of sides) {
    const c = sideCandidates[s];
    const dSq = (localP.x - c.standLx) ** 2 + (localP.z - c.standLz) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      chosenSide = s;
    }
  }

  const chosen = sideCandidates[chosenSide];
  const approachW = localToWorld(bed, chosen.standLx, chosen.standLz);
  const sitW = localToWorld(bed, chosen.sitLx, chosen.sitLz);

  // Character rig lies back with rotation.x = -PI/2 around bodyPivot:
  // when character yaw = bed.yaw, -Z forward tilts to +Y (standing) and when lying back (-PI/2 around X),
  // head moves toward +localZ (relative to character), so to place HEAD at pillowLocalZ (-Z in bed local),
  // character yaw must be bed.yaw + Math.PI (facing toward foot-end +localZ when standing, so lying back puts head on -localZ pillow!).
  // Feet stay strictly inside mattress foot edge (length ~1.65m body fit inside 2.04m mattress).
  const lieLocalZ = clamp(bed.pillowLocalZ + 0.88, -halfL + 0.72, halfL - 0.92);
  const lieW = localToWorld(bed, 0, lieLocalZ);

  return {
    side: chosenSide,
    approachX: approachW.x,
    approachY: bed.floorY,
    approachZ: approachW.z,
    approachYaw: chosen.faceInYaw,
    sitEdgeX: sitW.x,
    sitEdgeY: bed.mattressTopY,
    sitEdgeZ: sitW.z,
    sitOutwardYaw: chosen.faceOutYaw,
    lieCenterX: lieW.x,
    lieCenterY: bed.mattressTopY,
    lieCenterZ: lieW.z,
    lieHeadYaw: bed.yaw + Math.PI,
    bedBoundsLocal: {
      minX: -halfW,
      maxX: halfW,
      minZ: -halfL,
      maxZ: halfL,
    },
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
