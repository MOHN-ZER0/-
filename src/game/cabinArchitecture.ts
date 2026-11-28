export interface StonePlacement {
  x: number;
  y: number;
  z: number;
  rotY: number;
  rotX: number;
  rotZ: number;
  sx: number;
  sy: number;
  sz: number;
  toneHash: number;
  mossFactor: number;
}

export interface LogJointPlacement {
  x: number;
  y: number;
  z: number;
  axis: 'x' | 'z';
  endSign: 1 | -1;
  toneHash: number;
}

export interface LogCourseSegment {
  x: number;
  y: number;
  z: number;
  length: number;
  axis: 'x' | 'z';
  radius: number;
}

export interface RoofShinglePlacement {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  sx: number;
  sy: number;
  sz: number;
  toneHash: number;
}

export interface RidgeTilePlacement {
  x: number;
  y: number;
  z: number;
  rotX: number;
  toneHash: number;
}

function hashInt(a: number, b: number, c = 0): number {
  let h = (a * 374761393 + b * 668265263 + c * 1274126177) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return (h ^ (h >> 16)) >>> 0;
}

function hash01(a: number, b: number, c = 0): number {
  return (hashInt(a, b, c) & 0xffff) / 0xffff;
}

/**
 * Generates staggered 3D fieldstone placements around:
 * - Main Cabin Foundation (skipping porch deck & annex join)
 * - Detached East Bathroom Annex Foundation
 * - 3 Porch Stone Piers
 * - Exterior Stone Chimney Shaft (skipping interior mantel/photo face Z = -2.84)
 */
export function generateFoundationStonePlacements(): StonePlacement[] {
  const stones: StonePlacement[] = [];

  const pushWallCourses = (
    axis: 'x' | 'z',
    fixedCoord: number,
    outwardSign: 1 | -1,
    startSpan: number,
    endSpan: number,
    yLevels: readonly number[],
    courseH: number,
    depth: number,
    seedBase: number,
  ): void => {
    for (let ci = 0; ci < yLevels.length; ci++) {
      const y = yLevels[ci];
      const stagger = (ci % 2) * 0.19;
      let cursor = startSpan + stagger * 0.45;
      let idx = 0;
      while (cursor < endSpan - 0.14) {
        const h0 = hash01(seedBase + ci * 31, idx, 1);
        const h1 = hash01(seedBase + ci * 31, idx, 2);
        const h2 = hash01(seedBase + ci * 31, idx, 3);
        const stoneLen = Math.min(0.3 + h0 * 0.22, endSpan - cursor);
        if (stoneLen < 0.14) break;

        const centerAlong = cursor + stoneLen * 0.5;
        const jOut = (h1 - 0.5) * 0.028;
        const x = axis === 'x' ? centerAlong : fixedCoord + outwardSign * (depth * 0.28 + jOut);
        const z = axis === 'z' ? centerAlong : fixedCoord + outwardSign * (depth * 0.28 + jOut);

        stones.push({
          x,
          y: y + (h2 - 0.5) * 0.016,
          z,
          rotY: axis === 'x' ? (h1 - 0.5) * 0.09 : Math.PI * 0.5 + (h1 - 0.5) * 0.09,
          rotX: (h2 - 0.5) * 0.06,
          rotZ: (h0 - 0.5) * 0.05,
          sx: stoneLen * 0.94,
          sy: courseH * (0.86 + h1 * 0.16),
          sz: depth * (0.88 + h2 * 0.24),
          toneHash: hashInt(seedBase, ci, idx),
          mossFactor: ci === 0 ? 0.85 : ci === 1 ? 0.35 : 0.05,
        });

        cursor += stoneLen + 0.018;
        idx++;
      }
    }
  };

  const foundY = [-0.66, -0.43, -0.2, 0.03] as const;
  // Main Foundation Back (Z = -3.56)
  pushWallCourses('x', -3.54, -1, -4.34, 4.34, foundY, 0.21, 0.15, 101);
  // Main Foundation Left (X = -4.36)
  pushWallCourses('z', -4.34, -1, -3.5, 3.5, foundY, 0.21, 0.15, 202);
  // Main Foundation Right (X = +4.36, north of East Annex Z < 0.32)
  pushWallCourses('z', 4.34, 1, -3.5, 0.28, foundY, 0.21, 0.15, 303);
  // Main Foundation Front Flanks (outside Porch Deck X in [-2.2, 2.2])
  pushWallCourses('x', 3.54, 1, -4.34, -2.24, foundY, 0.21, 0.15, 404);
  pushWallCourses('x', 3.54, 1, 2.24, 4.34, foundY, 0.21, 0.15, 505);

  // Detached East Bathroom Annex Foundation (X: 4.12..6.82, Z: 0.34..3.46)
  pushWallCourses('x', 0.35, -1, 4.38, 6.78, foundY, 0.21, 0.14, 606);
  pushWallCourses('x', 3.45, 1, 4.38, 6.78, foundY, 0.21, 0.14, 707);
  pushWallCourses('z', 6.8, 1, 0.38, 3.42, foundY, 0.21, 0.14, 808);

  // 3 Front Porch Stone Piers (X = -2.05, 0, 2.05; Z = 4.78)
  const pierY = [-0.52, -0.32, -0.12, 0.06] as const;
  for (let pi = 0; pi < 3; pi++) {
    const px = [-2.05, 0, 2.05][pi];
    for (let ci = 0; ci < pierY.length; ci++) {
      const py = pierY[ci];
      for (let side = 0; side < 4; side++) {
        const angle = side * (Math.PI * 0.5) + (ci % 2) * 0.18;
        const r = 0.135;
        stones.push({
          x: px + Math.cos(angle) * r,
          y: py,
          z: 4.78 + Math.sin(angle) * r,
          rotY: angle + Math.PI * 0.5,
          rotX: 0,
          rotZ: 0,
          sx: 0.24,
          sy: 0.18,
          sz: 0.12,
          toneHash: hashInt(900 + pi * 20, ci, side),
          mossFactor: ci === 0 ? 0.8 : 0.15,
        });
      }
    }
  }

  // Exterior Chimney Stack Masonry (center X = -0.64, Z = -3.42; spans X: -0.98..-0.30, Z: -3.78..-3.06)
  // Proud 26cm behind back wall & gable (Z = -3.52) and safely clear of roof ridge cap (X: -0.22..+0.22)!
  const chimneyLevels: number[] = [];
  for (let cy = 0.28; cy <= 5.76; cy += 0.23) {
    chimneyLevels.push(cy);
  }
  pushWallCourses('x', -3.78, -1, -1.0, -0.28, chimneyLevels, 0.21, 0.11, 1101);
  pushWallCourses('z', -0.98, -1, -3.78, -3.06, chimneyLevels, 0.21, 0.11, 1202);
  pushWallCourses('z', -0.3, 1, -3.78, -3.06, chimneyLevels, 0.21, 0.11, 1303);
  const upperChimneyLevels = chimneyLevels.filter((y) => y >= 4.72);
  pushWallCourses('x', -3.06, 1, -1.0, -0.28, upperChimneyLevels, 0.21, 0.11, 1404);

  return stones;
}

/**
 * Generates interlocking saddle-notched corner log joint stubs + full-length exterior
 * round-log relief courses (carefully routed around windows, doors, and the stone chimney).
 */
export function generateLogJointPlacements(): {
  cornerJoints: LogJointPlacement[];
  wallCourses: LogCourseSegment[];
} {
  const cornerJoints: LogJointPlacement[] = [];
  const wallCourses: LogCourseSegment[] = [];

  // Main Cabin 4 Corners
  for (const sx of [-4.2, 4.2] as const) {
    for (const sz of [-3.4, 3.4] as const) {
      const endSignX: 1 | -1 = sx > 0 ? 1 : -1;
      const endSignZ: 1 | -1 = sz > 0 ? 1 : -1;
      let idx = 0;
      const skipXForAnnex = sx > 0 && sz > 0;
      for (let ly = 0.42; ly <= 3.04; ly += 0.28) {
        if (!skipXForAnnex) {
          cornerJoints.push({
            x: sx + endSignX * 0.18,
            y: ly,
            z: sz,
            axis: 'x',
            endSign: endSignX,
            toneHash: hashInt(sx > 0 ? 1 : 2, sz > 0 ? 3 : 4, idx),
          });
        }
        cornerJoints.push({
          x: sx,
          y: ly + 0.14,
          z: sz + endSignZ * 0.18,
          axis: 'z',
          endSign: endSignZ,
          toneHash: hashInt(sx > 0 ? 5 : 6, sz > 0 ? 7 : 8, idx + 50),
        });
        idx++;
      }
    }
  }

  // East Bathroom Annex 2 Outer Corners (strictly <= 2.42 so joints tuck cleanly under annex roof!)
  for (const sz of [0.45, 3.35] as const) {
    const endSignZ: 1 | -1 = sz > 1.9 ? 1 : -1;
    let idx = 0;
    for (let ly = 0.4; ly <= 2.38; ly += 0.28) {
      cornerJoints.push({
        x: 6.65 + 0.17,
        y: ly,
        z: sz,
        axis: 'x',
        endSign: 1,
        toneHash: hashInt(20, sz > 1.9 ? 1 : 2, idx),
      });
      cornerJoints.push({
        x: 6.65,
        y: ly + 0.14,
        z: sz + endSignZ * 0.17,
        axis: 'z',
        endSign: endSignZ,
        toneHash: hashInt(30, sz > 1.9 ? 1 : 2, idx + 40),
      });
      idx++;
    }
  }

  // Exterior Horizontal Round-Log Relief Courses along walls (avoiding windows, doors & chimney)
  const addSpan = (
    axis: 'x' | 'z',
    fixed: number,
    y: number,
    a: number,
    b: number,
    radius = 0.058,
  ): void => {
    const len = b - a;
    if (len < 0.2) return;
    wallCourses.push({
      x: axis === 'x' ? (a + b) * 0.5 : fixed,
      y,
      z: axis === 'z' ? (a + b) * 0.5 : fixed,
      length: len,
      axis,
      radius,
    });
  };

  for (let ly = 0.42; ly <= 3.04; ly += 0.28) {
    // Back Wall (Z = -3.53): proud stone chimney at [-1.04, -0.22], back window at [1.66, 3.24]
    addSpan('x', -3.53, ly, -4.08, -1.06);
    addSpan('x', -3.53, ly, -0.18, 1.62);
    addSpan('x', -3.53, ly, 3.28, 4.08);
    if (ly < 1.05 || ly > 2.48) {
      addSpan('x', -3.53, ly, 1.62, 3.28);
    }

    // Left Wall (X = -4.33): window at [-1.02, 0.62]
    addSpan('z', -4.33, ly + 0.14, -3.28, -1.06);
    addSpan('z', -4.33, ly + 0.14, 0.66, 3.28);
    if (ly + 0.14 < 1.05 || ly + 0.14 > 2.48) {
      addSpan('z', -4.33, ly + 0.14, -1.06, 0.66);
    }

    // Front Wall (Z = +3.53): left window [-3.12,-1.58], door [-0.72, 0.72], right window [2.02, 3.52]
    addSpan('x', 3.53, ly, -4.08, -3.16);
    addSpan('x', 3.53, ly, -1.54, -0.74);
    addSpan('x', 3.53, ly, 0.74, 1.98);
    addSpan('x', 3.53, ly, 3.56, 4.08);
    if (ly < 1.05 || ly > 2.48) {
      addSpan('x', 3.53, ly, -3.16, -1.54);
      addSpan('x', 3.53, ly, 1.98, 3.56);
    }

    // Right Main Wall North of Annex (X = +4.33): kitchen window at [-2.32, -0.88]
    addSpan('z', 4.33, ly + 0.14, -3.28, -2.36);
    addSpan('z', 4.33, ly + 0.14, -0.84, 0.34);
    if (ly + 0.14 < 1.12 || ly + 0.14 > 2.48) {
      addSpan('z', 4.33, ly + 0.14, -2.36, -0.84);
    }
  }

  // East Annex Exterior Horizontal Log Relief Courses (strictly below roof eave)
  for (let ly = 0.4; ly <= 2.38; ly += 0.28) {
    addSpan('x', 0.33, ly, 4.36, 6.52);
    addSpan('x', 3.47, ly, 4.36, 6.52);
    // East Annex Wall (X = 6.77): frosted window at [1.38, 2.42]
    addSpan('z', 6.77, ly + 0.14, 0.58, 1.35);
    addSpan('z', 6.77, ly + 0.14, 2.45, 3.22);
    if (ly + 0.14 < 1.32 || ly + 0.14 > 2.38) {
      addSpan('z', 6.77, ly + 0.14, 1.35, 2.45);
    }
  }

  return { cornerJoints, wallCourses };
}

/**
 * Generates true 3D layered, overlapping weathered shingle placements across:
 * - Main Gable Left & Right Slopes (cutting cleanly around stone chimney!)
 * - East Annex Shed Roof
 * - Front Porch Awning
 * Plus stepped V-shaped Ridge Cap tiles along the main ridge.
 */
export function generateRoofShinglePlacements(): {
  shingles: RoofShinglePlacement[];
  ridgeTiles: RidgeTilePlacement[];
} {
  const shingles: RoofShinglePlacement[] = [];
  const ridgeTiles: RidgeTilePlacement[] = [];

  const roofAngle = Math.atan2(1.86, 4.32); // ~0.4066 rad
  const halfSlopeLen = Math.hypot(4.88, 2.1); // ~5.313m
  const cosA = Math.cos(roofAngle);
  const sinA = Math.sin(roofAngle);

  // Helper to populate a sloped rectangular roof plane defined by center, local axes, and spans
  const populateSlope = (
    cx: number,
    cy: number,
    cz: number,
    // Unit vector pointing UP the slope (eave -> ridge)
    upX: number,
    upY: number,
    upZ: number,
    // Unit vector pointing ALONG the roof course (e.g., +Z or +X)
    alongX: number,
    alongY: number,
    alongZ: number,
    // Unit outward roof normal
    normX: number,
    normY: number,
    normZ: number,
    baseRotX: number,
    baseRotY: number,
    baseRotZ: number,
    slopeLen: number,
    alongLen: number,
    deckHalfThick: number,
    seedBase: number,
    skipFn?: (wx: number, wy: number, wz: number) => boolean,
  ): void => {
    const courseSpacing = 0.24;
    const shingleNominalW = 0.26;
    const numCourses = Math.floor((slopeLen - 0.18) / courseSpacing);

    for (let c = 0; c < numCourses; c++) {
      // Go from eave (-slopeLen/2) up toward ridge (+slopeLen/2)
      const s = -slopeLen * 0.5 + 0.14 + c * courseSpacing;
      const stagger = ((c * 37) % 2 === 0 ? 0.45 : 0.15) * shingleNominalW;
      let u = -alongLen * 0.5 + 0.08 + stagger * 0.4;
      let col = 0;

      while (u < alongLen * 0.5 - 0.08) {
        const h0 = hash01(seedBase + c * 43, col, 1);
        const h1 = hash01(seedBase + c * 43, col, 2);
        const h2 = hash01(seedBase + c * 43, col, 3);
        const w = Math.min(shingleNominalW * (0.82 + h0 * 0.34), alongLen * 0.5 - 0.05 - u);
        if (w < 0.1) break;

        const uCenter = u + w * 0.5;
        // Lift slightly by alternating course & curl so every overlapping shingle edge catches sunlight
        const lift = deckHalfThick + 0.014 + (c % 2) * 0.004 + h1 * 0.004;

        const wx = cx + upX * s + alongX * uCenter + normX * lift;
        const wy = cy + upY * s + alongY * uCenter + normY * lift;
        const wz = cz + upZ * s + alongZ * uCenter + normZ * lift;

        if (!skipFn || !skipFn(wx, wy, wz)) {
          shingles.push({
            x: wx,
            y: wy,
            z: wz,
            rotX: baseRotX + (h2 - 0.5) * 0.045,
            rotY: baseRotY + (h1 - 0.5) * 0.035,
            rotZ: baseRotZ + (h0 - 0.5) * 0.03,
            sx: 0.30 * (0.94 + h1 * 0.12), // Up-slope shingle length
            sy: 1.0,
            sz: w - 0.012, // Leave realistic ~1.2cm keyway gap between adjacent shakes
            toneHash: hashInt(seedBase, c, col),
          });
        }

        u += w;
        col++;
      }
    }
  };

  // 1. Main Left Roof Slope (center (-2.36, 4.10, 0), rotZ = +roofAngle)
  // Local +X = (cosA, sinA, 0) [up-slope from left eave to ridge!]
  // Local +Y = (-sinA, cosA, 0) [outward normal]
  // Local +Z = (0, 0, 1) [along roof]
  populateSlope(
    -2.36,
    4.1,
    0,
    cosA,
    sinA,
    0,
    0,
    0,
    1,
    -sinA,
    cosA,
    0,
    0,
    0,
    roofAngle + 0.032, // Pitch lower butt slightly outward for layered overlap!
    halfSlopeLen,
    7.62,
    0.06,
    2001,
    (wx, _wy, wz) => wx > -1.08 && wx < -0.2 && wz > -3.84 && wz < -2.98,
  );

  // 2. Main Right Roof Slope (center (+2.36, 4.10, 0), rotZ = -roofAngle)
  // Up-slope from right eave to ridge is local -X: (-cosA, sinA, 0)!
  // Outward normal is (sinA, cosA, 0).
  populateSlope(
    2.36,
    4.1,
    0,
    -cosA,
    sinA,
    0,
    0,
    0,
    1,
    sinA,
    cosA,
    0,
    0,
    Math.PI, // Flip shingle so thick butt edge faces +X eave!
    roofAngle + 0.032,
    halfSlopeLen,
    7.62,
    0.06,
    3002,
  );

  // 3. East Annex Shed Roof (center (5.60, 2.98, 1.90), rotZ = -annexRoofSlope)
  // Up-slope from East eave toward main wall is (-cosB, sinB, 0)
  const annexSlope = Math.atan2(0.46, 2.75);
  const cosB = Math.cos(annexSlope);
  const sinB = Math.sin(annexSlope);
  populateSlope(
    5.6,
    2.98,
    1.9,
    -cosB,
    sinB,
    0,
    0,
    0,
    1,
    sinB,
    cosB,
    0,
    0,
    Math.PI,
    annexSlope + 0.03,
    3.04,
    3.52,
    0.05,
    4003,
  );

  // 4. Front Porch Awning Roof (center (0, 2.94, 4.22), rotX = +0.20)
  // Up-slope from front edge (+Z) back to wall (-Z) is (0, sin(0.2), -cos(0.2))
  // Outward normal is (0, cos(0.2), sin(0.2))
  const pSlope = 0.2;
  const cosP = Math.cos(pSlope);
  const sinP = Math.sin(pSlope);
  populateSlope(
    0,
    2.94,
    4.22,
    0,
    sinP,
    -cosP,
    1,
    0,
    0,
    0,
    cosP,
    sinP,
    0,
    Math.PI * 0.5, // Orient shingle so thick butt faces +Z front porch edge!
    pSlope + 0.032,
    1.84,
    4.54,
    0.05,
    5004,
  );

  // 5. Stepped Overlapping V-Ridge Cap Tiles along main peak (Z: -3.72..3.72)
  const ridgeCount = 26;
  for (let i = 0; i < ridgeCount; i++) {
    const z = -3.68 + (i / (ridgeCount - 1)) * 7.36;
    ridgeTiles.push({
      x: 0,
      y: 5.175 + (i % 2) * 0.008,
      z,
      rotX: -0.045,
      toneHash: hashInt(6000, i, 7),
    });
  }

  return { shingles, ridgeTiles };
}
