import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHUNK_SIZE,
  DEFAULT_SEED,
  FIRST_MAP_POS,
  INITIAL_CABIN_POS,
  SPAWN_POS,
  WATER_LEVEL,
  chunkKey,
  findNextCabinLocation,
  getTerrainSlope,
  sampleTerrain,
  worldToChunk,
} from './worldGen';
import {
  addItemToInventory,
  getTotalVolume,
  getTotalWeight,
  removeItemFromInventory,
} from './inventory';
import {
  DEFAULT_SETTINGS,
  createNewSaveData,
  parseSaveData,
  serializeSaveData,
} from './saveSystem';
import { formatClock, getTimePeriod } from './storyData';
import { generateTreeSpec } from './treeVariation';
import { computeBedSleepPlan, type BedDescriptor } from './bedSystem';
import { StaminaAndBreathingController, resolveControlMode } from './staminaBreathing';
import { FishingController } from './fishingSystem';
import {
  WORLD_ORDER,
  createInitialFridgeState,
  createInitialQuestProgress,
  evaluateBedSleepAction,
  getNextWorldId,
  isNightTimeForSleep,
  isWorldQuestComplete,
} from './worlds';
import {
  generateFoundationStonePlacements,
  generateLogJointPlacements,
  generateRoofShinglePlacements,
} from './cabinArchitecture';

test('worldGen deterministic terrain & safe spawn/map/cabin zones', () => {
  const s1 = sampleTerrain(SPAWN_POS.x, SPAWN_POS.z, DEFAULT_SEED);
  const s2 = sampleTerrain(SPAWN_POS.x, SPAWN_POS.z, DEFAULT_SEED);
  assert.equal(s1.height, s2.height);
  assert.equal(s1.biome, s2.biome);
  assert.ok(s1.height > WATER_LEVEL + 0.5, 'Spawn must be above water');

  const mapSpot = sampleTerrain(FIRST_MAP_POS.x, FIRST_MAP_POS.z, DEFAULT_SEED);
  assert.ok(mapSpot.height > WATER_LEVEL + 0.5, 'Map spot must be dry');

  const initCabin = sampleTerrain(
    INITIAL_CABIN_POS.x,
    INITIAL_CABIN_POS.z,
    DEFAULT_SEED,
    INITIAL_CABIN_POS,
  );
  assert.ok(initCabin.height > WATER_LEVEL + 1.0, 'Initial cabin must be on dry land');
});

test('worldGen geological terrain outputs soil patches, wetness, and diverse surfaces', () => {
  const heights: number[] = [];
  const surfaces = new Set<string>();
  let maxSoil = 0;
  let maxWet = 0;
  for (let x = -300; x <= 300; x += 15) {
    const sample = sampleTerrain(x, x * 0.6, DEFAULT_SEED);
    heights.push(sample.height);
    surfaces.add(sample.surface);
    if (sample.soilPatchFactor > maxSoil) maxSoil = sample.soilPatchFactor;
    if (sample.wetness > maxWet) maxWet = sample.wetness;
    assert.ok(sample.soilPatchFactor >= 0 && sample.soilPatchFactor <= 1);
    assert.ok(sample.wetness >= 0 && sample.wetness <= 1);
  }
  const span = Math.max(...heights) - Math.min(...heights);
  assert.ok(span > 4.0, `Expected natural elevation span > 4m, got ${span}`);
  assert.ok(maxSoil > 0.1, 'Expected soilPatchFactor variations across landscape');
  assert.ok(maxWet > 0.1, 'Expected wetness variations across landscape');
  assert.ok(surfaces.size >= 3, `Expected varied ground surfaces, saw ${[...surfaces].join(', ')}`);
});

test('treeVariation generateTreeSpec is deterministic and produces varied trees', () => {
  const t1 = generateTreeSpec(DEFAULT_SEED, 4, -7, 'dense_forest', 'spring');
  const t2 = generateTreeSpec(DEFAULT_SEED, 4, -7, 'dense_forest', 'spring');
  assert.deepEqual(t1, t2);

  const speciesSet = new Set<string>();
  const trunkArchetypes = new Set<number>();
  const crownArchetypes = new Set<number>();
  const leafColors = new Set<number>();
  for (let i = 0; i < 40; i++) {
    const spec = generateTreeSpec(DEFAULT_SEED, i, i * 2 - 5, 'dense_forest', 'autumn');
    speciesSet.add(spec.species);
    trunkArchetypes.add(spec.trunkArchetype);
    crownArchetypes.add(spec.crownArchetype);
    leafColors.add(spec.leafColorHex);
  }
  assert.ok(speciesSet.size >= 3, 'Expected multiple tree species');
  assert.ok(trunkArchetypes.size >= 3, 'Expected multiple trunk archetypes');
  assert.ok(crownArchetypes.size >= 3, 'Expected multiple crown archetypes');
  assert.ok(leafColors.size >= 4, 'Expected multiple autumn foliage colors');
});

test('worldGen chunk coordinate mapping works across negative and positive coords', () => {
  assert.deepEqual(worldToChunk(0, 0), { cx: 0, cz: 0 });
  assert.deepEqual(worldToChunk(CHUNK_SIZE - 1, CHUNK_SIZE + 1), { cx: 0, cz: 1 });
  assert.deepEqual(worldToChunk(-1, -CHUNK_SIZE - 1), { cx: -1, cz: -2 });
  assert.equal(chunkKey(-1, 3), '-1,3');
});

test('worldGen diverse biomes appear across the procedural world', () => {
  const seenBiomes = new Set<string>();
  for (let x = -400; x <= 400; x += 40) {
    for (let z = -400; z <= 400; z += 40) {
      seenBiomes.add(sampleTerrain(x, z, DEFAULT_SEED).biome);
    }
  }
  assert.ok(seenBiomes.size >= 5, `Expected >=5 biomes, saw: ${[...seenBiomes].join(', ')}`);
});

test('findNextCabinLocation picks distant, dry, flat locations', () => {
  let prevX = INITIAL_CABIN_POS.x;
  let prevZ = INITIAL_CABIN_POS.z;

  for (let shift = 1; shift <= 4; shift++) {
    const next = findNextCabinLocation(DEFAULT_SEED, prevX, prevZ, shift);
    const dist = Math.hypot(next.x - prevX, next.z - prevZ);
    assert.ok(dist >= 200, `Shift ${shift} distance (${dist}) must be >= 200m`);
    assert.ok(next.y >= WATER_LEVEL + 1.4, `Shift ${shift} elevation (${next.y}) must be dry`);
    const slope = getTerrainSlope(next.x, next.z, DEFAULT_SEED);
    assert.ok(slope <= 0.35, `Shift ${shift} slope (${slope}) must be walkable`);
    prevX = next.x;
    prevZ = next.z;
  }
});

test('computeBedSleepPlan handles arbitrary bed orientations and bounds head/body inside mattress', () => {
  for (const yaw of [0, Math.PI * 0.5, -0.85, 2.3]) {
    const bed: BedDescriptor = {
      centerX: 12,
      floorY: 3.27,
      centerZ: -8,
      yaw,
      width: 1.36,
      length: 2.04,
      mattressTopY: 3.81,
      pillowLocalZ: -0.68,
      accessibleSides: ['right', 'foot'],
    };

    // Player standing near foot side
    const footPlan = computeBedSleepPlan(bed, 12 + Math.sin(yaw) * 2.2, -8 + Math.cos(yaw) * 2.2);
    assert.equal(footPlan.side, 'foot');
    assert.equal(footPlan.lieHeadYaw, yaw + Math.PI);
    assert.equal(footPlan.lieCenterY, bed.mattressTopY);

    // Verify lieCenter stays strictly inside bed outer footprint
    const dx = footPlan.lieCenterX - bed.centerX;
    const dz = footPlan.lieCenterZ - bed.centerZ;
    const localX = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    const localZ = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    assert.ok(localX >= footPlan.bedBoundsLocal.minX && localX <= footPlan.bedBoundsLocal.maxX);
    assert.ok(localZ >= footPlan.bedBoundsLocal.minZ && localZ <= footPlan.bedBoundsLocal.maxZ);

    // Verify blocked 'left' side is never chosen
    const leftTestPlan = computeBedSleepPlan(bed, 12 - Math.cos(yaw) * 3, -8 + Math.sin(yaw) * 3);
    assert.ok(leftTestPlan.side === 'right' || leftTestPlan.side === 'foot');
  }
});

test('StaminaAndBreathingController tracks walk/sprint/jump/exhaustion and 5 breathing states', () => {
  const ctrl = new StaminaAndBreathingController();
  ctrl.reset(100);

  // Rest
  let st = ctrl.step({ dt: 0.1, moving: false, sprintingRequested: false, crouching: false, slope: 0, jumpedThisFrame: false });
  assert.equal(st.breathingState, 'rest');
  assert.equal(st.stamina, 100);

  // Normal flat walking does NOT drain stamina
  st = ctrl.step({ dt: 0.5, moving: true, sprintingRequested: false, crouching: false, slope: 0.05, jumpedThisFrame: false });
  assert.equal(st.breathingState, 'walk');
  assert.equal(st.stamina, 100);

  // Jumping drains stamina
  st = ctrl.step({ dt: 0.05, moving: true, sprintingRequested: false, crouching: false, slope: 0, jumpedThisFrame: true });
  assert.ok(st.stamina < 95);

  // Sustained sprinting drains stamina -> run -> panting -> exhausted
  for (let i = 0; i < 65; i++) {
    st = ctrl.step({ dt: 0.1, moving: true, sprintingRequested: true, crouching: false, slope: 0.1, jumpedThisFrame: false });
  }
  assert.ok(st.exhausted, 'Expected exhaustion after prolonged sprint');
  assert.equal(ctrl.canSprint(), false);

  // Stopping triggers recovery breathing and hysteresis until stamina >= 24
  st = ctrl.step({ dt: 0.5, moving: false, sprintingRequested: false, crouching: false, slope: 0, jumpedThisFrame: false });
  assert.equal(st.breathingState, 'recovery');
  assert.equal(st.exhausted, true);

  for (let i = 0; i < 30; i++) {
    st = ctrl.step({ dt: 0.1, moving: false, sprintingRequested: false, crouching: false, slope: 0, jumpedThisFrame: false });
  }
  assert.equal(st.exhausted, false);
  assert.equal(ctrl.canSprint(), true);
});

test('resolveControlMode respects explicit overrides and defaults cleanly', () => {
  assert.equal(resolveControlMode('pc'), 'pc');
  assert.equal(resolveControlMode('mobile'), 'mobile');
  assert.equal(resolveControlMode('auto'), 'pc'); // Node test env has no window -> 'pc'
});

test('inventory add, remove, weight & volume calculations', () => {
  let inv = addItemToInventory([], 'old_map', 1);
  inv = addItemToInventory(inv, 'pine_resin', 3);
  assert.equal(inv.length, 2);
  assert.equal(getTotalWeight(inv), 0.5);
  assert.equal(getTotalVolume(inv), 0.55);

  inv = removeItemFromInventory(inv, 'pine_resin', 2);
  assert.equal(inv.find((i) => i.id === 'pine_resin')?.quantity, 1);

  inv = removeItemFromInventory(inv, 'pine_resin', 1);
  assert.equal(inv.find((i) => i.id === 'pine_resin'), undefined);
});

test('saveSystem serialization roundtrip preserves state and default controlMode auto', () => {
  assert.equal(DEFAULT_SETTINGS.gameplay.controlMode, 'auto');
  assert.ok(DEFAULT_SETTINGS.gameplay.mobileControlsOpacity >= 0.3);
  assert.ok(DEFAULT_SETTINGS.gameplay.mobileControlsScale >= 0.75);

  const save = createNewSaveData();
  save.hasMap = true;
  save.dayCount = 3;
  save.cabin.shiftCount = 2;
  save.inventory = addItemToInventory(save.inventory, 'old_map', 1);

  const raw = serializeSaveData(save);
  const restored = parseSaveData(raw);
  assert.ok(restored !== null);
  assert.equal(restored.dayCount, 3);
  assert.equal(restored.hasMap, true);
  assert.equal(restored.cabin.shiftCount, 2);
  assert.equal(restored.inventory.length, 1);
  assert.equal(parseSaveData('invalid-json'), null);
});

test('storyData time periods and clock formatting', () => {
  assert.equal(getTimePeriod(5.5), 'sunrise');
  assert.equal(getTimePeriod(12.5), 'noon');
  assert.equal(getTimePeriod(18.0), 'sunset');
  assert.equal(getTimePeriod(23.0), 'night');
  assert.equal(formatClock(8.5), '08:30');
});

test('worlds progression, day/night sleep gating, and Vortex Island fridge door rules', () => {
  assert.equal(WORLD_ORDER.length, 7);
  assert.equal(getNextWorldId('plains_origin'), 'vortex_island');
  assert.equal(getNextWorldId('endless_meadow'), 'plains_origin');

  assert.equal(isNightTimeForSleep(12.0), false);
  assert.equal(isNightTimeForSleep(18.5), false);
  assert.equal(isNightTimeForSleep(21.0), true);
  assert.equal(isNightTimeForSleep(3.0), true);

  const q = createInitialQuestProgress();
  const f = createInitialFridgeState();

  // Daytime always triggers daytime_rest even when quest is complete
  q.plainsCabinEntered = true;
  q.plainsLedgerRead = true;
  const dayRes = evaluateBedSleepAction('plains_origin', 13.0, q, f);
  assert.equal(dayRes.allowed, false);
  assert.equal(dayRes.reason, 'daytime_rest');

  // Nighttime allows shift once plains ledger is read
  const nightPlains = evaluateBedSleepAction('plains_origin', 22.0, q, f);
  assert.equal(nightPlains.allowed, true);
  assert.equal(nightPlains.reason, 'ok');

  // Vortex Island: fish caught + stored, but fridge still OPEN -> must fail until door is closed
  q.vortexFishCaught = true;
  q.vortexFishStoredInFridge = true;
  f.hasVortexFish = true;
  f.isOpen = true;
  assert.equal(isWorldQuestComplete('vortex_island', q, f), false);
  const openFridgeRes = evaluateBedSleepAction('vortex_island', 22.0, q, f);
  assert.equal(openFridgeRes.allowed, false);
  assert.equal(openFridgeRes.reason, 'quest_incomplete');

  // Closing the fridge door completes Vortex Island and allows sleep shift
  f.isOpen = false;
  assert.equal(isWorldQuestComplete('vortex_island', q, f), true);
  const closedFridgeRes = evaluateBedSleepAction('vortex_island', 22.0, q, f);
  assert.equal(closedFridgeRes.allowed, true);
});

test('FishingController casts, bites, reels in Vortex Fish, and snaps on over-tension', () => {
  const fc = new FishingController();
  fc.startCast(true);
  assert.equal(fc.stage, 'casting');

  // Advance through cast + wait -> bite
  let gotBite = false;
  for (let i = 0; i < 40; i++) {
    const res = fc.step(0.1, false, true);
    if (res.biteStarted) gotBite = true;
  }
  assert.ok(gotBite, 'Expected fish bite near vortex');
  assert.equal(fc.stage, 'bite');

  // Hook & pulse-reel with pauses so tension stays safe until catch
  let caughtSpecies: string | undefined;
  for (let i = 0; i < 60; i++) {
    const shouldPull = fc.tension < 72;
    const res = fc.step(0.1, shouldPull, true);
    if (res.caught) {
      caughtSpecies = res.caught;
      break;
    }
  }
  assert.equal(caughtSpecies, 'vortex_fish');
  assert.equal(fc.stage, 'idle');

  // Verify holding too long without easing snaps the line (escaped = true)
  const fcSnap = new FishingController();
  fcSnap.startCast(true);
  for (let i = 0; i < 30; i++) fcSnap.step(0.1, false, true);
  let escaped = false;
  for (let i = 0; i < 50; i++) {
    const res = fcSnap.step(0.1, true, true);
    if (res.escaped) {
      escaped = true;
      break;
    }
  }
  assert.ok(escaped, 'Expected over-tension to snap the line');
});

test('sampleTerrain produces dry central island surrounded by ocean on vortex_island', () => {
  const center = sampleTerrain(0, 0, DEFAULT_SEED, { x: 0, z: 0 }, 'vortex_island');
  assert.ok(center.height > WATER_LEVEL + 1.0, 'Island center must be dry land');
  const outerOcean = sampleTerrain(92, -96, DEFAULT_SEED, { x: 0, z: 0 }, 'vortex_island');
  assert.ok(outerOcean.height < WATER_LEVEL - 0.5, 'Vortex basin must be submerged under water');
});

test('cabin terrain plateau supports protruding East bathroom annex cleanly', () => {
  const cabinCenter = INITIAL_CABIN_POS;
  const centerH = sampleTerrain(cabinCenter.x, cabinCenter.z, DEFAULT_SEED, cabinCenter).height;
  const annexEastH = sampleTerrain(
    cabinCenter.x + 6.65,
    cabinCenter.z + 1.9,
    DEFAULT_SEED,
    cabinCenter,
  ).height;
  assert.ok(
    Math.abs(annexEastH - centerH) < 0.08,
    `Expected annex foundation to rest on flat plateau (delta=${Math.abs(annexEastH - centerH)})`,
  );
});

test('cabinArchitecture generates 3D fieldstones without blocking porch deck or interior', () => {
  const stones = generateFoundationStonePlacements();
  assert.ok(stones.length > 250, `Expected > 250 sculpted fieldstones, got ${stones.length}`);

  for (const s of stones) {
    // Foundation stones (y < 0.2) must never intrude inside main room or annex room
    if (s.y < 0.2) {
      const inMain = Math.abs(s.x) < 4.2 && Math.abs(s.z) < 3.4;
      const inAnnex = s.x > 4.2 && s.x < 6.65 && s.z > 0.45 && s.z < 3.35;
      assert.equal(inMain, false, `Stone (${s.x}, ${s.y}, ${s.z}) intrudes into main floor`);
      assert.equal(inAnnex, false, `Stone (${s.x}, ${s.y}, ${s.z}) intrudes into annex floor`);
    }
    // No stone may block front porch stairs (Z > 4.88, |X| < 1.2)
    assert.equal(
      s.z > 4.95 && Math.abs(s.x) < 1.2,
      false,
      `Stone (${s.x}, ${s.z}) blocks front porch stairs`,
    );
  }
});

test('cabinArchitecture keeps log joints clear of annex roof and front doorway', () => {
  const { cornerJoints, wallCourses } = generateLogJointPlacements();
  assert.ok(cornerJoints.length >= 90, 'Expected rich corner log joinery count');
  assert.ok(wallCourses.length >= 60, 'Expected wall log relief courses');

  // East Annex corner joints must tuck cleanly below annex eaves (y <= 2.55)
  const annexJoints = cornerJoints.filter((j) => j.x > 5.5);
  assert.ok(annexJoints.length >= 24);
  for (const aj of annexJoints) {
    assert.ok(aj.y <= 2.55, `Annex log joint at y=${aj.y} exceeds eave clearance`);
  }

  // No wall log relief segment may block the front doorway (Z > 3.4, |X| < 0.65, Y < 2.45)
  for (const seg of wallCourses) {
    if (seg.axis === 'x' && seg.z > 3.4 && seg.y < 2.45) {
      const minX = seg.x - seg.length * 0.5;
      const maxX = seg.x + seg.length * 0.5;
      const overlapsDoor = maxX > -0.62 && minX < 0.62;
      assert.equal(overlapsDoor, false, `Front wall log at y=${seg.y} overlaps doorway`);
    }
  }
});

test('cabinArchitecture generates layered 3D roof shingles cleanly clear of stone chimney', () => {
  const { shingles, ridgeTiles } = generateRoofShinglePlacements();
  assert.ok(shingles.length > 1000, `Expected > 1000 3D roof shingles, got ${shingles.length}`);
  assert.ok(ridgeTiles.length >= 20, 'Expected stepped ridge cap tiles');

  for (const sh of shingles) {
    // Main left roof shingles must never clip through stone chimney shaft
    if (sh.y > 3.2) {
      const insideChimney = sh.x > -1.04 && sh.x < -0.24 && sh.z > -3.8 && sh.z < -3.02;
      assert.equal(
        insideChimney,
        false,
        `Roof shingle at (${sh.x.toFixed(2)}, ${sh.y.toFixed(2)}, ${sh.z.toFixed(2)}) overlaps chimney`,
      );
    }
  }
});



