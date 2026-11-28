import * as THREE from 'three';
import type { BedSleepPlan } from './bedSystem';
import type { Language, PlayPhase, SurfaceType, TrailPoint, WorldId } from './types';
import { renderWorldParchmentMap } from './worldMapRenderer';

export interface CharacterAnimInput {
  dt: number;
  elapsed: number;
  phase: PlayPhase;
  wakingProgress: number; // 0..1 initial meadow waking cinematic
  sleepingProgress: number; // 0..1 bed sleeping cinematic
  wakeBedProgress: number; // 0..1 morning bed waking cinematic
  interactProgress: number; // 0..1 door/drawer/cabinet interact anim
  pickupProgress: number; // 0..1 item pickup bend & reach anim
  bedPlan: BedSleepPlan | null;
  speed: number; // horizontal m/s
  yawDelta: number; // rad/s turn rate for subtle torso counter-twist
  isSprinting: boolean;
  isCrouching: boolean;
  isGrounded: boolean;
  justLandedTimer: number;
  surface: SurfaceType;
  yaw: number;
  pitch: number;
  headBobbing: boolean;
  hasHeldLantern: boolean;
  holdingMap: boolean;
  mapZoomed: boolean;
  holdingRod?: boolean;
  fishingStage?: 'idle' | 'casting' | 'waiting' | 'bite' | 'reeling';
  boatSpeed?: number;
  boatSteer?: number;
  showHead?: boolean;
}

export interface CharacterCameraPose {
  eyeOffsetX: number;
  eyeOffsetY: number;
  eyeOffsetZ: number;
  addYaw: number;
  addPitch: number;
  addRoll: number;
  eyelidClose: number;
  overrideWorldPos?: { x: number; y: number; z: number; yaw: number };
}

export class FirstPersonCharacterRig {
  public readonly root = new THREE.Group();
  private readonly bodyPivot = new THREE.Group();
  private readonly pelvis = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly chestMesh: THREE.Mesh;
  private readonly collarMesh: THREE.Mesh;
  private readonly headGroup = new THREE.Group();

  private readonly leftShoulder = new THREE.Group();
  private readonly leftElbow = new THREE.Group();
  private readonly leftWrist = new THREE.Group();
  private readonly rightShoulder = new THREE.Group();
  private readonly rightElbow = new THREE.Group();
  private readonly rightWrist = new THREE.Group();

  private readonly leftHip = new THREE.Group();
  private readonly leftKnee = new THREE.Group();
  private readonly leftAnkle = new THREE.Group();
  private readonly rightHip = new THREE.Group();
  private readonly rightKnee = new THREE.Group();
  private readonly rightAnkle = new THREE.Group();

  // 3D Handheld Double-Leaf Map with live CanvasTexture
  private readonly heldMapGroup = new THREE.Group();
  private readonly mapLeftLeaf: THREE.Mesh;
  private readonly mapRightLeaf: THREE.Mesh;
  private readonly mapCanvas: HTMLCanvasElement | null = null;
  private readonly mapCtx: CanvasRenderingContext2D | null = null;
  private readonly mapTexture: THREE.CanvasTexture | null = null;
  private lastMapRedraw = -10;

  private readonly heldLanternGroup = new THREE.Group();
  private readonly heldRodGroup = new THREE.Group();
  private readonly contactShadow: THREE.Mesh;

  // Smooth damped animation channels
  private stridePhase = 0;
  private crouchBlend = 0;
  private speedBlend = 0;
  private mapBlend = 0;
  private mapZoomBlend = 0;
  private rodBlend = 0;
  private rowPhase = 0;
  private turnTwist = 0;
  private airBlend = 0;

  constructor(contactShadowTex: THREE.Texture) {
    this.root.add(this.bodyPivot);

    // Calibrated PBR clothing & skin materials
    const jacketMat = new THREE.MeshStandardMaterial({
      color: 0x3f4a3c,
      roughness: 0.86,
      metalness: 0.04,
    });
    const jacketTrimMat = new THREE.MeshStandardMaterial({
      color: 0x2d352b,
      roughness: 0.9,
      metalness: 0.03,
    });
    const sweaterMat = new THREE.MeshStandardMaterial({
      color: 0xb5a88f,
      roughness: 0.94,
      metalness: 0.0,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: 0x2b2722,
      roughness: 0.85,
      metalness: 0.03,
    });
    const bootLeatherMat = new THREE.MeshStandardMaterial({
      color: 0x261a13,
      roughness: 0.56,
      metalness: 0.08,
    });
    const bootSoleMat = new THREE.MeshStandardMaterial({
      color: 0x12100f,
      roughness: 0.88,
      metalness: 0.02,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xd1a283,
      roughness: 0.64,
      metalness: 0.02,
    });
    const strapMat = new THREE.MeshStandardMaterial({
      color: 0x4b3321,
      roughness: 0.52,
      metalness: 0.14,
    });
    const buckleMat = new THREE.MeshStandardMaterial({
      color: 0xc2994a,
      roughness: 0.3,
      metalness: 0.85,
    });

    // Soft grounded contact shadow
    this.contactShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.46, 24),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
      }),
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.018;
    this.root.add(this.contactShadow);

    // 1. Pelvis + Belt + Brass Buckle (y = 0.91, shifted back so steep downward pitch never clips torso)
    this.pelvis.position.set(0, 0.91, 0.075);
    this.bodyPivot.add(this.pelvis);

    const hipMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.165, 0.17, 0.17, 12),
      pantsMat,
    );
    hipMesh.scale.set(1.12, 1, 0.72);
    hipMesh.castShadow = true;
    const belt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.172, 0.172, 0.042, 12),
      strapMat,
    );
    belt.scale.set(1.13, 1, 0.74);
    belt.position.y = 0.065;
    const buckle = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.048, 0.02),
      buckleMat,
    );
    buckle.position.set(0, 0.065, -0.125);
    this.pelvis.add(hipMesh, belt, buckle);

    // 2. Layered Torso (y = 0.99, set back +0.085 so camera near plane clears chest when looking down)
    this.torso.position.set(0, 0.99, 0.085);
    this.bodyPivot.add(this.torso);

    this.chestMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.195, 0.165, 0.48, 12),
      jacketMat,
    );
    this.chestMesh.scale.set(1.12, 1, 0.68);
    this.chestMesh.position.set(0, 0.24, 0);
    this.chestMesh.castShadow = true;
    this.torso.add(this.chestMesh);

    // Jacket front zipper lapel, pockets, collar & leather field strap
    const lapelL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.03), jacketTrimMat);
    lapelL.position.set(-0.045, 0.25, -0.122);
    const lapelR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.03), jacketTrimMat);
    lapelR.position.set(0.045, 0.25, -0.122);
    this.collarMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.105, 0.125, 0.085, 12),
      sweaterMat,
    );
    this.collarMesh.position.set(0, 0.5, 0.01);
    this.collarMesh.castShadow = true;
    this.collarMesh.layers.set(1);

    const packStrap = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.49, 0.25),
      strapMat,
    );
    packStrap.position.set(0.105, 0.24, 0);
    packStrap.rotation.z = -0.18;
    const pocketL = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.11, 0.025), jacketTrimMat);
    pocketL.position.set(-0.11, 0.13, -0.118);
    const pocketR = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.11, 0.025), jacketTrimMat);
    pocketR.position.set(0.11, 0.13, -0.118);
    this.torso.add(lapelL, lapelR, this.collarMesh, packStrap, pocketL, pocketR);

    // 3. Detailed Sculpted Head (assigned to Layer 1 so FP camera skips it while Mirror Reflector + Shadows render it!)
    this.headGroup.position.set(0, 0.6, -0.01);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.064, 0.1, 12), skinMat);
    neck.position.y = -0.055;
    neck.castShadow = true;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 16), skinMat);
    skull.scale.set(0.88, 1.05, 0.96);
    skull.castShadow = true;

    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, 0.115), skinMat);
    jaw.position.set(0, -0.062, -0.032);
    jaw.rotation.x = 0.18;
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.038, 0.034), skinMat);
    nose.position.set(0, -0.008, -0.105);

    const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xefede8, roughness: 0.3 });
    const irisMat = new THREE.MeshStandardMaterial({ color: 0x2f3b38, roughness: 0.2 });
    const browMat = new THREE.MeshStandardMaterial({ color: 0x241a13, roughness: 0.9 });
    for (const side of [-1, 1]) {
      const eyeW = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), eyeWhiteMat);
      eyeW.scale.set(1.15, 0.75, 0.7);
      eyeW.position.set(side * 0.035, 0.016, -0.095);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 8, 8), irisMat);
      iris.position.set(side * 0.035, 0.016, -0.104);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.009, 0.016), browMat);
      brow.position.set(side * 0.035, 0.034, -0.098);
      brow.rotation.z = side * -0.08;
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), skinMat);
      ear.scale.set(0.42, 0.95, 0.72);
      ear.position.set(side * 0.096, -0.006, 0.006);
      this.headGroup.add(eyeW, iris, brow, ear);
    }

    const mouth = new THREE.Mesh(
      new THREE.BoxGeometry(0.036, 0.007, 0.012),
      new THREE.MeshStandardMaterial({ color: 0x8f5b4c, roughness: 0.75 }),
    );
    mouth.position.set(0, -0.052, -0.092);

    const hairMat = new THREE.MeshStandardMaterial({ color: 0x241b15, roughness: 0.88 });
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.118, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
      hairMat,
    );
    hair.position.set(0, 0.016, 0.014);
    hair.rotation.x = -0.24;
    hair.castShadow = true;
    const hairBack = new THREE.Mesh(new THREE.CylinderGeometry(0.102, 0.09, 0.095, 12), hairMat);
    hairBack.position.set(0, -0.015, 0.035);
    const hairFringe = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.032, 0.055), hairMat);
    hairFringe.position.set(0, 0.068, -0.072);
    hairFringe.rotation.x = 0.25;

    this.headGroup.add(neck, skull, jaw, nose, mouth, hair, hairBack, hairFringe);
    this.headGroup.traverse((child) => {
      child.layers.set(1);
    });
    this.torso.add(this.headGroup);

    // 4. Articulated Arms (Shoulder -> Upper Arm -> Elbow -> Forearm + Cuff -> Wrist -> Hand)
    this.leftShoulder.position.set(-0.245, 0.44, 0);
    this.torso.add(this.leftShoulder);
    this.buildArm(this.leftShoulder, this.leftElbow, this.leftWrist, jacketMat, jacketTrimMat, skinMat, -1);

    this.rightShoulder.position.set(0.245, 0.44, 0);
    this.torso.add(this.rightShoulder);
    this.buildArm(this.rightShoulder, this.rightElbow, this.rightWrist, jacketMat, jacketTrimMat, skinMat, 1);

    // 5. 3D Handheld Folded Map (Double-Leaf Parchment + Wooden Map Rods + Live CanvasTexture)
    if (typeof document !== 'undefined') {
      this.mapCanvas = document.createElement('canvas');
      this.mapCanvas.width = 512;
      this.mapCanvas.height = 384;
      this.mapCtx = this.mapCanvas.getContext('2d');
      this.mapTexture = new THREE.CanvasTexture(this.mapCanvas);
      this.mapTexture.colorSpace = THREE.SRGBColorSpace;
    }

    const mapMat = new THREE.MeshStandardMaterial({
      color: 0xf4ebd2,
      map: this.mapTexture ?? undefined,
      roughness: 0.88,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const rodMat = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.78 });

    // Split into left and right hinged leaves for realistic V-fold crease
    const leftMapGeo = new THREE.PlaneGeometry(0.18, 0.24);
    leftMapGeo.translate(-0.09, 0, 0);
    this.mapLeftLeaf = new THREE.Mesh(leftMapGeo, mapMat);
    this.mapLeftLeaf.rotation.y = 0.14;

    const rightMapGeo = new THREE.PlaneGeometry(0.18, 0.24);
    rightMapGeo.translate(0.09, 0, 0);
    this.mapRightLeaf = new THREE.Mesh(rightMapGeo, mapMat);
    this.mapRightLeaf.rotation.y = -0.14;

    // Fix UVs on left & right halves so one continuous map spans both leaves
    const lUv = this.mapLeftLeaf.geometry.attributes.uv;
    for (let i = 0; i < lUv.count; i++) {
      lUv.setX(i, lUv.getX(i) * 0.5);
    }
    const rUv = this.mapRightLeaf.geometry.attributes.uv;
    for (let i = 0; i < rUv.count; i++) {
      rUv.setX(i, 0.5 + rUv.getX(i) * 0.5);
    }

    const leftRod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.26, 8), rodMat);
    leftRod.position.set(-0.18, 0, 0.012);
    const rightRod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.26, 8), rodMat);
    rightRod.position.set(0.18, 0, 0.012);

    this.heldMapGroup.add(this.mapLeftLeaf, this.mapRightLeaf, leftRod, rightRod);
    this.heldMapGroup.position.set(0, 0.36, -0.35);
    this.heldMapGroup.rotation.set(-0.48, 0, 0);
    this.heldMapGroup.visible = false;
    this.torso.add(this.heldMapGroup);

    // 6. Optional Pocket Lantern in left hand
    const lanternBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.048, 0.115, 8),
      buckleMat,
    );
    const lanternGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 8, 8),
      new THREE.MeshStandardMaterial({
        color: 0xffd28a,
        emissive: 0xff9b3d,
        emissiveIntensity: 1.6,
      }),
    );
    this.heldLanternGroup.add(lanternBody, lanternGlow);
    this.heldLanternGroup.position.set(0, -0.07, -0.05);
    this.heldLanternGroup.visible = false;
    this.leftWrist.add(this.heldLanternGroup);

    // 6B. 3D Handheld Fishing Rod attached to right wrist
    const rodCorkMat = new THREE.MeshStandardMaterial({ color: 0x8f6b47, roughness: 0.85 });
    const rodShaftMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1c, roughness: 0.45, metalness: 0.15 });
    const corkGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.016, 0.24, 8), rodCorkMat);
    corkGrip.rotation.x = Math.PI / 2;
    corkGrip.position.set(0, -0.05, -0.06);
    const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.032, 10), buckleMat);
    reel.rotation.z = Math.PI / 2;
    reel.position.set(0.018, -0.068, -0.13);
    const rodShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.012, 1.35, 8), rodShaftMat);
    rodShaft.rotation.x = Math.PI / 2;
    rodShaft.position.set(0, -0.05, -0.78);
    this.heldRodGroup.add(corkGrip, reel, rodShaft);
    this.heldRodGroup.visible = false;
    this.rightWrist.add(this.heldRodGroup);

    // 7. Articulated Legs (Hip -> Thigh -> Knee -> Calf -> Ankle -> Detailed Boot)
    this.leftHip.position.set(-0.115, 0.86, 0.065);
    this.bodyPivot.add(this.leftHip);
    this.buildLeg(this.leftHip, this.leftKnee, this.leftAnkle, pantsMat, bootLeatherMat, bootSoleMat);

    this.rightHip.position.set(0.115, 0.86, 0.065);
    this.bodyPivot.add(this.rightHip);
    this.buildLeg(this.rightHip, this.rightKnee, this.rightAnkle, pantsMat, bootLeatherMat, bootSoleMat);
  }

  private buildArm(
    shoulder: THREE.Group,
    elbow: THREE.Group,
    wrist: THREE.Group,
    jacketMat: THREE.Material,
    cuffMat: THREE.Material,
    skinMat: THREE.Material,
    sideSign: -1 | 1,
  ): void {
    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.064, 10, 10), jacketMat);
    shoulder.add(shoulderCap);

    const upperArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.056, 0.048, 0.27, 10),
      jacketMat,
    );
    upperArm.position.set(0, -0.135, 0);
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    elbow.position.set(0, -0.27, 0);
    shoulder.add(elbow);

    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 8), jacketMat);
    elbow.add(elbowJoint);

    const forearm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.046, 0.037, 0.24, 10),
      jacketMat,
    );
    forearm.position.set(0, -0.12, 0);
    elbow.add(forearm);

    const cuff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.041, 0.04, 0.036, 10),
      cuffMat,
    );
    cuff.position.set(0, -0.23, 0);
    elbow.add(cuff);

    wrist.position.set(0, -0.255, 0);
    elbow.add(wrist);

    const hand = this.buildHand(skinMat, sideSign);
    wrist.add(hand);
  }

  private buildHand(skinMat: THREE.Material, sideSign: -1 | 1): THREE.Group {
    const hand = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.082, 0.028), skinMat);
    palm.position.y = -0.04;
    hand.add(palm);

    for (let f = -1.5; f <= 1.5; f += 1) {
      const len = f === -0.5 || f === 0.5 ? 0.058 : 0.048;
      const finger = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0075, 0.0065, len, 6),
        skinMat,
      );
      finger.position.set(f * 0.015, -0.082 - len * 0.45, 0);
      finger.rotation.x = 0.14;
      hand.add(finger);
    }

    const thumb = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0085, 0.0075, 0.044, 6),
      skinMat,
    );
    thumb.position.set(-sideSign * 0.038, -0.045, -0.012);
    thumb.rotation.z = sideSign * 0.55;
    thumb.rotation.x = -0.25;
    hand.add(thumb);
    return hand;
  }

  private buildLeg(
    hip: THREE.Group,
    knee: THREE.Group,
    ankle: THREE.Group,
    pantsMat: THREE.Material,
    bootLeatherMat: THREE.Material,
    bootSoleMat: THREE.Material,
  ): void {
    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.076, 0.06, 0.43, 10),
      pantsMat,
    );
    thigh.position.set(0, -0.215, 0);
    thigh.castShadow = true;
    hip.add(thigh);

    knee.position.set(0, -0.43, 0);
    hip.add(knee);

    const kneePad = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), pantsMat);
    knee.add(kneePad);

    const calf = new THREE.Mesh(
      new THREE.CylinderGeometry(0.058, 0.046, 0.34, 10),
      pantsMat,
    );
    calf.position.set(0, -0.17, 0);
    calf.castShadow = true;
    knee.add(calf);

    ankle.position.set(0, -0.35, 0);
    knee.add(ankle);

    // Sculpted Hiking Boot (shaft + vamp + toe cap + lugged sole)
    const bootShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.054, 0.12, 10),
      bootLeatherMat,
    );
    bootShaft.position.set(0, -0.01, 0);
    const vamp = new THREE.Mesh(new THREE.BoxGeometry(0.096, 0.058, 0.205), bootLeatherMat);
    vamp.position.set(0, -0.052, -0.042);
    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), bootLeatherMat);
    toeCap.scale.set(1.0, 0.56, 1.15);
    toeCap.position.set(0, -0.058, -0.13);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.104, 0.022, 0.232), bootSoleMat);
    sole.position.set(0, -0.082, -0.046);
    vamp.castShadow = true;
    ankle.add(bootShaft, vamp, toeCap, sole);
  }

  public getRodTipWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.heldRodGroup.updateWorldMatrix(true, false);
    out.set(0, -0.05, -1.45);
    return this.heldRodGroup.localToWorld(out);
  }

  public updateMapCanvas(
    worldId: WorldId,
    language: Language,
    playerX: number,
    playerZ: number,
    playerYaw: number,
    cabinX: number,
    cabinZ: number,
    trail: TrailPoint[],
    shiftCount: number,
    elapsed: number,
  ): void {
    if (!this.mapCtx || !this.mapTexture || !this.mapCanvas) return;
    if (elapsed - this.lastMapRedraw < 0.25) return;
    this.lastMapRedraw = elapsed;

    renderWorldParchmentMap({
      ctx: this.mapCtx,
      width: this.mapCanvas.width,
      height: this.mapCanvas.height,
      worldId,
      language,
      playerX,
      playerZ,
      playerYaw,
      cabinX,
      cabinZ,
      trail,
      shiftCount,
      centeredOnPlayer: true,
    });
    this.mapTexture.needsUpdate = true;
  }

  public update(input: CharacterAnimInput): CharacterCameraPose {
    const { dt, elapsed, phase } = input;
    this.root.rotation.y = input.yaw;
    // Always keep head & collar visible for Layer 1 (Mirror Reflector + Shadows); main camera masks Layer 1 in FP
    this.headGroup.visible = true;
    this.collarMesh.visible = true;

    // Smoothly blend 3D map reveal & zoom
    this.mapBlend = THREE.MathUtils.damp(this.mapBlend, input.holdingMap ? 1 : 0, 10, dt);
    this.mapZoomBlend = THREE.MathUtils.damp(
      this.mapZoomBlend,
      input.holdingMap && input.mapZoomed ? 1 : 0,
      10,
      dt,
    );
    this.heldMapGroup.visible = this.mapBlend > 0.03;

    const foldAngle = 0.45 * (1 - this.mapBlend) + 0.12 * this.mapBlend;
    this.mapLeftLeaf.rotation.y = foldAngle;
    this.mapRightLeaf.rotation.y = -foldAngle;

    this.rodBlend = THREE.MathUtils.damp(
      this.rodBlend,
      input.holdingRod && !input.holdingMap ? 1 : 0,
      11,
      dt,
    );
    this.heldRodGroup.visible =
      this.rodBlend > 0.05 &&
      (phase === 'exploring' || phase === 'fishing' || phase === 'boating');

    this.heldLanternGroup.visible =
      input.hasHeldLantern &&
      !input.holdingMap &&
      !input.holdingRod &&
      (phase === 'exploring' || phase === 'interact_anim');

    const breathRate = input.isSprinting ? 3.5 : phase === 'resting_bed' ? 1.45 : 1.9;
    const breath = Math.sin(elapsed * breathRate);
    this.chestMesh.scale.set(
      1.12 + breath * 0.012,
      1,
      0.68 + breath * 0.022,
    );

    // =========================================================================
    // 1. INITIAL MEADOW WAKING CINEMATIC (0..1)
    // =========================================================================
    if (phase === 'waking_cinematic') {
      const p = THREE.MathUtils.clamp(input.wakingProgress, 0, 1);
      this.contactShadow.visible = false;

      const standCurve = THREE.MathUtils.smoothstep(p, 0.52, 0.92);
      this.bodyPivot.rotation.set(
        THREE.MathUtils.lerp(-Math.PI * 0.48, 0, standCurve),
        0,
        0,
      );
      this.bodyPivot.position.y = THREE.MathUtils.lerp(0.14, 0, standCurve);

      const handUp =
        THREE.MathUtils.smoothstep(p, 0.18, 0.36) *
        (1 - THREE.MathUtils.smoothstep(p, 0.48, 0.65));
      const pushUp =
        THREE.MathUtils.smoothstep(p, 0.5, 0.65) *
        (1 - THREE.MathUtils.smoothstep(p, 0.78, 0.95));

      this.rightShoulder.rotation.set(
        1.4 * handUp + 0.9 * pushUp,
        -0.25 * handUp,
        -0.18 * handUp,
      );
      this.rightElbow.rotation.set(1.25 * handUp + 0.5 * pushUp, 0, 0);
      this.rightWrist.rotation.set(0, 0, 0);

      this.leftShoulder.rotation.set(0.85 * pushUp + 0.1 * breath, 0, 0.15);
      this.leftElbow.rotation.set(0.6 * pushUp + 0.2, 0, 0);
      this.leftWrist.rotation.set(0, 0, 0);

      this.leftHip.rotation.set(0.2 * (1 - standCurve), 0, 0);
      this.rightHip.rotation.set(0.25 * (1 - standCurve), 0, 0);
      this.leftKnee.rotation.set(-0.35 * (1 - standCurve), 0, 0);
      this.rightKnee.rotation.set(-0.4 * (1 - standCurve), 0, 0);
      this.leftAnkle.rotation.set(0, 0, 0);
      this.rightAnkle.rotation.set(0, 0, 0);

      let eyelid = 1 - THREE.MathUtils.smoothstep(p, 0.05, 0.32);
      if (p > 0.25 && p < 0.34) {
        eyelid = Math.max(eyelid, Math.sin(((p - 0.25) / 0.09) * Math.PI) * 0.65);
      }

      const headTurn =
        p < 0.25
          ? Math.sin(p * 18) * 0.18
          : p > 0.78
            ? Math.sin(((p - 0.78) / 0.22) * Math.PI * 2) * 0.45
            : 0;
      const headPitch =
        p < 0.48
          ? THREE.MathUtils.lerp(0.6, 0.15, p / 0.48)
          : THREE.MathUtils.lerp(0.15, 0.0, (p - 0.48) / 0.52);

      return {
        eyeOffsetX: 0,
        eyeOffsetY: THREE.MathUtils.lerp(0.26, 1.62, standCurve),
        eyeOffsetZ: THREE.MathUtils.lerp(0.45, -0.09, standCurve),
        addYaw: headTurn,
        addPitch: headPitch,
        addRoll: (1 - standCurve) * 0.08 * Math.sin(p * 12),
        eyelidClose: eyelid,
      };
    }

    // =========================================================================
    // 2. GENERALIZED BED SLEEPING CINEMATIC (Approach -> Sit Edge -> Swing -> Lie)
    // =========================================================================
    if (phase === 'sleeping_cinematic' && input.bedPlan) {
      const plan = input.bedPlan;
      const p = THREE.MathUtils.clamp(input.sleepingProgress, 0, 1);
      this.contactShadow.visible = false;

      // Stages: 0..0.22 walk to side approach -> 0.22..0.46 sit on mattress edge -> 0.46..0.75 lift legs & lie back -> 0.75..1.0 deep sleep
      let wx = plan.approachX;
      let wy = plan.approachY;
      let wz = plan.approachZ;
      let wyaw = plan.approachYaw;

      const sitT = THREE.MathUtils.smoothstep(p, 0.18, 0.44);
      const lieT = THREE.MathUtils.smoothstep(p, 0.46, 0.78);

      if (p < 0.22) {
        const walkT = THREE.MathUtils.smoothstep(p, 0, 0.22);
        wx = THREE.MathUtils.lerp(this.root.position.x, plan.approachX, walkT);
        wy = plan.approachY;
        wz = THREE.MathUtils.lerp(this.root.position.z, plan.approachZ, walkT);
        wyaw = lerpAngle(this.root.rotation.y, plan.approachYaw, walkT);
      } else if (p < 0.46) {
        wx = THREE.MathUtils.lerp(plan.approachX, plan.sitEdgeX, sitT);
        wy = THREE.MathUtils.lerp(plan.approachY, plan.sitEdgeY - 0.52, sitT);
        wz = THREE.MathUtils.lerp(plan.approachZ, plan.sitEdgeZ, sitT);
        wyaw = lerpAngle(plan.approachYaw, plan.sitOutwardYaw, sitT);
      } else {
        wx = THREE.MathUtils.lerp(plan.sitEdgeX, plan.lieCenterX, lieT);
        wy = THREE.MathUtils.lerp(plan.sitEdgeY - 0.52, plan.lieCenterY + 0.14, lieT);
        wz = THREE.MathUtils.lerp(plan.sitEdgeZ, plan.lieCenterZ, lieT);
        wyaw = lerpAngle(plan.sitOutwardYaw, plan.lieHeadYaw, lieT);
      }

      // Apply seated knee bend during sitT then straighten onto mattress during lieT
      const sitPose = sitT * (1 - lieT);
      this.bodyPivot.rotation.set(-Math.PI * 0.47 * lieT, 0, 0);
      this.bodyPivot.position.y = 0;

      this.leftHip.rotation.set(1.28 * sitPose + 0.08 * lieT, 0, 0.04);
      this.rightHip.rotation.set(1.28 * sitPose + 0.08 * lieT, 0, -0.04);
      this.leftKnee.rotation.set(-1.32 * sitPose - 0.12 * lieT, 0, 0);
      this.rightKnee.rotation.set(-1.32 * sitPose - 0.12 * lieT, 0, 0);

      this.leftShoulder.rotation.set(0.35 * sitPose + 0.15 * lieT, 0, 0.14);
      this.rightShoulder.rotation.set(0.35 * sitPose + 0.15 * lieT, 0, -0.14);
      this.leftElbow.rotation.set(0.55 * sitPose + 0.25 * lieT, 0, 0);
      this.rightElbow.rotation.set(0.55 * sitPose + 0.25 * lieT, 0, 0);

      const eyeClose = THREE.MathUtils.smoothstep(p, 0.62, 0.92);
      const eyeY = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(1.58, 1.24, sitT),
        0.24,
        lieT,
      );
      const eyeZ = THREE.MathUtils.lerp(-0.08, 0.52, lieT);

      return {
        eyeOffsetX: 0,
        eyeOffsetY: eyeY,
        eyeOffsetZ: eyeZ,
        addYaw: 0,
        addPitch: THREE.MathUtils.lerp(0, 0.55, lieT) * (1 - eyeClose * 0.3),
        addRoll: lieT * 0.06,
        eyelidClose: eyeClose,
        overrideWorldPos: { x: wx, y: wy, z: wz, yaw: wyaw },
      };
    }

    // =========================================================================
    // 3. MORNING BED WAKING CINEMATIC (Stir -> Open Eyes -> Sit Edge -> Stand)
    // =========================================================================
    if (phase === 'waking_bed_cinematic' && input.bedPlan) {
      const plan = input.bedPlan;
      const p = THREE.MathUtils.clamp(input.wakeBedProgress, 0, 1);
      this.contactShadow.visible = false;

      const sitUpT = THREE.MathUtils.smoothstep(p, 0.22, 0.56);
      const standUpT = THREE.MathUtils.smoothstep(p, 0.62, 0.96);

      let wx = THREE.MathUtils.lerp(plan.lieCenterX, plan.sitEdgeX, sitUpT);
      let wy = THREE.MathUtils.lerp(plan.lieCenterY + 0.14, plan.sitEdgeY - 0.52, sitUpT);
      let wz = THREE.MathUtils.lerp(plan.lieCenterZ, plan.sitEdgeZ, sitUpT);
      let wyaw = lerpAngle(plan.lieHeadYaw, plan.sitOutwardYaw, sitUpT);

      if (standUpT > 0.001) {
        wx = THREE.MathUtils.lerp(plan.sitEdgeX, plan.approachX, standUpT);
        wy = THREE.MathUtils.lerp(plan.sitEdgeY - 0.52, plan.approachY, standUpT);
        wz = THREE.MathUtils.lerp(plan.sitEdgeZ, plan.approachZ, standUpT);
      }

      const lieRest = 1 - sitUpT;
      const sitPose = sitUpT * (1 - standUpT);
      this.bodyPivot.rotation.set(-Math.PI * 0.47 * lieRest, 0, 0);
      this.bodyPivot.position.y = 0;

      this.leftHip.rotation.set(1.28 * sitPose, 0, 0.04);
      this.rightHip.rotation.set(1.28 * sitPose, 0, -0.04);
      this.leftKnee.rotation.set(-1.32 * sitPose, 0, 0);
      this.rightKnee.rotation.set(-1.32 * sitPose, 0, 0);

      // Gentle hand rub / push off bed
      const handStir = Math.sin(p * Math.PI * 2) * 0.35 * (1 - standUpT);
      this.leftShoulder.rotation.set(0.35 + handStir * 0.5, 0, 0.12);
      this.rightShoulder.rotation.set(0.45 + handStir, 0, -0.12);
      this.leftElbow.rotation.set(0.6, 0, 0);
      this.rightElbow.rotation.set(0.85, 0, 0);

      let eyeClose = 1 - THREE.MathUtils.smoothstep(p, 0.06, 0.34);
      if (p > 0.24 && p < 0.33) {
        eyeClose = Math.max(eyeClose, Math.sin(((p - 0.24) / 0.09) * Math.PI) * 0.45);
      }

      const lookOutYaw =
        p > 0.45 && p < 0.85
          ? Math.sin(((p - 0.45) / 0.4) * Math.PI) * 0.28
          : 0;

      return {
        eyeOffsetX: 0,
        eyeOffsetY: THREE.MathUtils.lerp(
          0.26,
          THREE.MathUtils.lerp(1.24, 1.62, standUpT),
          sitUpT,
        ),
        eyeOffsetZ: THREE.MathUtils.lerp(0.5, -0.09, sitUpT),
        addYaw: lookOutYaw,
        addPitch: THREE.MathUtils.lerp(0.42, 0, sitUpT),
        addRoll: lieRest * 0.05,
        eyelidClose: eyeClose,
        overrideWorldPos: { x: wx, y: wy, z: wz, yaw: wyaw },
      };
    }

    this.contactShadow.visible = input.isGrounded;

    // =========================================================================
    // 4. SITTING ON WOODEN CHAIR OR DAYTIME BED-EDGE REST
    // =========================================================================
    if (phase === 'sitting' || phase === 'resting_bed') {
      this.bodyPivot.rotation.set(0, 0, 0);
      this.bodyPivot.position.y = phase === 'resting_bed' ? -0.32 : -0.35;
      this.torso.rotation.x = phase === 'resting_bed' ? -0.08 + breath * 0.02 : 0;
      this.leftHip.rotation.set(1.32, 0, 0.04);
      this.rightHip.rotation.set(1.32, 0, -0.04);
      this.leftKnee.rotation.set(-1.32, 0, 0);
      this.rightKnee.rotation.set(-1.32, 0, 0);
      this.leftAnkle.rotation.set(0, 0, 0);
      this.rightAnkle.rotation.set(0, 0, 0);
      this.leftShoulder.rotation.set(0.42, 0, 0.1);
      this.rightShoulder.rotation.set(0.42, 0, -0.1);
      this.leftElbow.rotation.set(0.72, 0, 0);
      this.rightElbow.rotation.set(0.72, 0, 0);

      const bedPose = phase === 'resting_bed' && input.bedPlan
        ? {
            x: input.bedPlan.sitEdgeX,
            y: input.bedPlan.sitEdgeY - 0.52,
            z: input.bedPlan.sitEdgeZ,
            yaw: input.bedPlan.sitOutwardYaw,
          }
        : undefined;

      return {
        eyeOffsetX: 0,
        eyeOffsetY: 1.24 + breath * 0.008,
        eyeOffsetZ: -0.08,
        addYaw: 0,
        addPitch: phase === 'resting_bed' ? -0.06 : 0,
        addRoll: 0,
        eyelidClose: phase === 'resting_bed' ? Math.max(0, Math.sin(elapsed * 1.1) * 0.18) : 0,
        overrideWorldPos: bedPose,
      };
    }

    // =========================================================================
    // 4A. PHYSICAL REFRIGERATOR PEEK POSE (Lean In Toward Open Shelves)
    // =========================================================================
    if (phase === 'fridge_peek') {
      this.bodyPivot.rotation.set(0, 0, 0);
      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, -0.07, 10, dt);
      this.torso.rotation.x = THREE.MathUtils.damp(this.torso.rotation.x, -0.21 + breath * 0.01, 10, dt);
      this.torso.rotation.y = THREE.MathUtils.damp(this.torso.rotation.y, 0.04, 10, dt);

      this.leftHip.rotation.x = THREE.MathUtils.damp(this.leftHip.rotation.x, 0.14, 10, dt);
      this.rightHip.rotation.x = THREE.MathUtils.damp(this.rightHip.rotation.x, 0.1, 10, dt);
      this.leftKnee.rotation.x = THREE.MathUtils.damp(this.leftKnee.rotation.x, -0.24, 10, dt);
      this.rightKnee.rotation.x = THREE.MathUtils.damp(this.rightKnee.rotation.x, -0.18, 10, dt);

      this.leftShoulder.rotation.set(
        THREE.MathUtils.damp(this.leftShoulder.rotation.x, 0.88, 10, dt),
        THREE.MathUtils.damp(this.leftShoulder.rotation.y, 0.18, 10, dt),
        THREE.MathUtils.damp(this.leftShoulder.rotation.z, 0.24, 10, dt),
      );
      this.leftElbow.rotation.x = THREE.MathUtils.damp(this.leftElbow.rotation.x, 0.62, 10, dt);

      this.rightShoulder.rotation.set(
        THREE.MathUtils.damp(this.rightShoulder.rotation.x, 0.94, 10, dt),
        THREE.MathUtils.damp(this.rightShoulder.rotation.y, -0.28, 10, dt),
        THREE.MathUtils.damp(this.rightShoulder.rotation.z, -0.2, 10, dt),
      );
      this.rightElbow.rotation.x = THREE.MathUtils.damp(this.rightElbow.rotation.x, 0.48, 10, dt);

      return {
        eyeOffsetX: 0,
        eyeOffsetY: 1.46 + breath * 0.005,
        eyeOffsetZ: -0.27,
        addYaw: 0,
        addPitch: -0.08,
        addRoll: 0,
        eyelidClose: 0,
      };
    }

    // =========================================================================
    // 4B. ROWING WOODEN BOAT
    // =========================================================================
    if (phase === 'boating') {
      const boatSpeed = Math.abs(input.boatSpeed ?? 0);
      if (boatSpeed > 0.15) {
        this.rowPhase += dt * (2.6 + boatSpeed * 0.45);
      } else {
        this.rowPhase = THREE.MathUtils.damp(this.rowPhase, Math.round(this.rowPhase / (Math.PI * 2)) * Math.PI * 2, 4, dt);
      }
      const rowWave = Math.sin(this.rowPhase);
      const rowLift = Math.cos(this.rowPhase);
      const activeRow = Math.min(1, boatSpeed / 2.0);

      this.bodyPivot.rotation.set(0, 0, 0);
      this.bodyPivot.position.y = -0.34;
      this.torso.rotation.x = -0.06 + rowWave * 0.14 * activeRow;
      this.torso.rotation.y = THREE.MathUtils.clamp((input.boatSteer ?? 0) * 0.12, -0.18, 0.18);

      this.leftHip.rotation.set(1.22, 0, 0.08);
      this.rightHip.rotation.set(1.22, 0, -0.08);
      this.leftKnee.rotation.set(-1.26, 0, 0);
      this.rightKnee.rotation.set(-1.26, 0, 0);
      this.leftAnkle.rotation.set(0, 0, 0);
      this.rightAnkle.rotation.set(0, 0, 0);

      this.leftShoulder.rotation.set(0.68 + rowWave * 0.36 * activeRow, 0.16, 0.22);
      this.rightShoulder.rotation.set(0.68 + rowWave * 0.36 * activeRow, -0.16, -0.22);
      this.leftElbow.rotation.set(0.62 - rowLift * 0.22 * activeRow, 0, 0);
      this.rightElbow.rotation.set(0.62 - rowLift * 0.22 * activeRow, 0, 0);

      return {
        eyeOffsetX: 0,
        eyeOffsetY: 1.24 + rowLift * 0.014 * activeRow + breath * 0.004,
        eyeOffsetZ: -0.08,
        addYaw: 0,
        addPitch: rowWave * 0.02 * activeRow,
        addRoll: -(input.boatSteer ?? 0) * 0.025,
        eyelidClose: 0,
      };
    }

    // =========================================================================
    // 5. EXPLORING, INTERACT ANIM, PICKUP ANIM & 3D HANDHELD MAP
    // =========================================================================
    this.bodyPivot.rotation.set(0, 0, 0);
    const targetCrouch = input.isCrouching ? 1 : 0;
    this.crouchBlend = THREE.MathUtils.damp(this.crouchBlend, targetCrouch, 10, dt);
    this.speedBlend = THREE.MathUtils.damp(this.speedBlend, input.speed, 11, dt);
    this.turnTwist = THREE.MathUtils.damp(
      this.turnTwist,
      THREE.MathUtils.clamp(input.yawDelta * 0.04, -0.18, 0.18),
      10,
      dt,
    );
    this.airBlend = THREE.MathUtils.damp(this.airBlend, input.isGrounded ? 0 : 1, 12, dt);

    const surfaceFreqMul =
      input.surface === 'mud' || input.surface === 'water'
        ? 0.85
        : input.surface === 'rock' || input.surface === 'stone'
          ? 1.08
          : 1.0;

    if (this.speedBlend > 0.14 && input.isGrounded) {
      this.stridePhase += dt * this.speedBlend * 1.9 * surfaceFreqMul;
    } else {
      this.stridePhase = THREE.MathUtils.damp(
        this.stridePhase,
        Math.round(this.stridePhase / Math.PI) * Math.PI,
        6.5,
        dt,
      );
    }

    const moveFactor = THREE.MathUtils.clamp(this.speedBlend / 5.4, 0, 1.3);
    const swing = Math.sin(this.stridePhase) * 0.56 * moveFactor;
    const kneeFlexL = Math.max(0, -Math.sin(this.stridePhase)) * 0.72 * moveFactor;
    const kneeFlexR = Math.max(0, Math.sin(this.stridePhase)) * 0.72 * moveFactor;

    // Pickup & Interact curves
    const pickupArc =
      phase === 'pickup_anim'
        ? Math.sin(THREE.MathUtils.clamp(input.pickupProgress, 0, 1) * Math.PI)
        : 0;
    const interactArc =
      phase === 'interact_anim'
        ? Math.sin(THREE.MathUtils.clamp(input.interactProgress, 0, 1) * Math.PI)
        : 0;

    const crouchHip = this.crouchBlend * 0.58 + pickupArc * 0.42;
    const crouchKnee = -this.crouchBlend * 1.05 - pickupArc * 0.65;
    const landSquash =
      input.justLandedTimer > 0
        ? Math.sin((input.justLandedTimer / 0.24) * Math.PI) * 0.22
        : 0;

    // Legs blended between ground stride and jump pose
    const targetLHip =
      this.airBlend * 0.46 + (1 - this.airBlend) * (swing + crouchHip + landSquash * 0.5);
    const targetRHip =
      this.airBlend * -0.24 + (1 - this.airBlend) * (-swing + crouchHip + landSquash * 0.5);
    const targetLKnee =
      this.airBlend * -0.68 + (1 - this.airBlend) * (-kneeFlexL + crouchKnee - landSquash);
    const targetRKnee =
      this.airBlend * -0.34 + (1 - this.airBlend) * (-kneeFlexR + crouchKnee - landSquash);

    this.leftHip.rotation.x = THREE.MathUtils.damp(this.leftHip.rotation.x, targetLHip, 14, dt);
    this.rightHip.rotation.x = THREE.MathUtils.damp(this.rightHip.rotation.x, targetRHip, 14, dt);
    this.leftKnee.rotation.x = THREE.MathUtils.damp(this.leftKnee.rotation.x, targetLKnee, 14, dt);
    this.rightKnee.rotation.x = THREE.MathUtils.damp(this.rightKnee.rotation.x, targetRKnee, 14, dt);
    this.leftAnkle.rotation.x = THREE.MathUtils.damp(
      this.leftAnkle.rotation.x,
      Math.max(-0.25, -swing * 0.32),
      12,
      dt,
    );
    this.rightAnkle.rotation.x = THREE.MathUtils.damp(
      this.rightAnkle.rotation.x,
      Math.max(-0.25, swing * 0.32),
      12,
      dt,
    );

    // Torso lean & natural turn twist
    const targetTorsoX =
      -0.055 * moveFactor -
      0.16 * this.crouchBlend -
      0.32 * pickupArc +
      breath * 0.015;
    this.torso.rotation.x = THREE.MathUtils.damp(this.torso.rotation.x, targetTorsoX, 10, dt);
    this.torso.rotation.y = this.turnTwist;
    this.bodyPivot.position.y =
      -this.crouchBlend * 0.42 - pickupArc * 0.24 - landSquash * 0.16;

    // Arm blending (normal locomotion vs 3D map hold vs interact/pickup reach)
    const armSwing = swing * 0.72;
    const lanternRaise = input.hasHeldLantern && !input.holdingMap ? 0.65 : 0;

    let lShoulderX = -armSwing + lanternRaise - (input.hasHeldLantern ? 0.14 : 0.30);
    let lShoulderY = 0;
    let lShoulderZ = (input.hasHeldLantern ? 0.07 : 0.02) + breath * 0.01;
    let lElbowX = (input.hasHeldLantern ? 0.65 : 0.06) + Math.max(0, -armSwing) * 0.22;

    let rShoulderX = armSwing - 0.30;
    let rShoulderY = 0;
    let rShoulderZ = -0.02 - breath * 0.01;
    let rElbowX = 0.06 + Math.max(0, armSwing) * 0.22;
    let rWristZ = 0;

    // Blend toward 3D Handheld Map grip with gentle hand sway
    if (this.mapBlend > 0.01) {
      const swayX = Math.sin(this.stridePhase) * 0.015 * moveFactor + breath * 0.008;
      const swayY = Math.cos(this.stridePhase * 0.5) * 0.01 * moveFactor;

      const mapPoseLShX = 0.92 + 0.22 * this.mapZoomBlend + swayX;
      const mapPoseRShX = 0.92 + 0.22 * this.mapZoomBlend + swayX;
      const mapPoseElbX = 0.84 + 0.18 * this.mapZoomBlend;

      lShoulderX = THREE.MathUtils.lerp(lShoulderX, mapPoseLShX, this.mapBlend);
      lShoulderY = THREE.MathUtils.lerp(lShoulderY, 0.26, this.mapBlend);
      lShoulderZ = THREE.MathUtils.lerp(lShoulderZ, 0.22, this.mapBlend);
      lElbowX = THREE.MathUtils.lerp(lElbowX, mapPoseElbX, this.mapBlend);

      rShoulderX = THREE.MathUtils.lerp(rShoulderX, mapPoseRShX, this.mapBlend);
      rShoulderY = THREE.MathUtils.lerp(rShoulderY, -0.26, this.mapBlend);
      rShoulderZ = THREE.MathUtils.lerp(rShoulderZ, -0.22, this.mapBlend);
      rElbowX = THREE.MathUtils.lerp(rElbowX, mapPoseElbX, this.mapBlend);

      // Position & tilt the 3D map cleanly in eye-chest view without clipping camera
      const zDist = THREE.MathUtils.lerp(-0.46, -0.37, this.mapZoomBlend) + swayY;
      const yPos = THREE.MathUtils.lerp(0.39, 0.49, this.mapZoomBlend) + swayX * 0.5;
      this.heldMapGroup.position.set(swayY * 0.4, yPos, zDist);
      this.heldMapGroup.rotation.set(
        THREE.MathUtils.lerp(-0.56, -0.28, this.mapZoomBlend) + swayX,
        0,
        swayY * 0.8,
      );
      const scaleM = THREE.MathUtils.lerp(0.35, 1.0, this.mapBlend);
      this.heldMapGroup.scale.setScalar(scaleM);
    }

    // Blend toward 3D Handheld Fishing Rod grip & cast/reel animation
    if (this.rodBlend > 0.01) {
      const stage = input.fishingStage ?? 'idle';
      let rodShX = 0.72 + breath * 0.02;
      let rodElbX = 0.45;
      if (stage === 'casting') {
        rodShX = 1.28 + Math.sin(elapsed * 14) * 0.35;
        rodElbX = 0.25;
      } else if (stage === 'waiting') {
        rodShX = 0.85 + Math.sin(elapsed * 2.1) * 0.03;
        rodElbX = 0.48;
      } else if (stage === 'bite' || stage === 'reeling') {
        rodShX = 0.98 + Math.sin(elapsed * 11) * 0.09;
        rodElbX = 0.68;
      }
      rShoulderX = THREE.MathUtils.lerp(rShoulderX, rodShX, this.rodBlend);
      rShoulderY = THREE.MathUtils.lerp(rShoulderY, -0.08, this.rodBlend);
      rShoulderZ = THREE.MathUtils.lerp(rShoulderZ, -0.08, this.rodBlend);
      rElbowX = THREE.MathUtils.lerp(rElbowX, rodElbX, this.rodBlend);
    }

    // Reach & grasp overrides
    if (interactArc > 0.01) {
      rShoulderX = THREE.MathUtils.lerp(rShoulderX, 1.25, interactArc);
      rShoulderY = THREE.MathUtils.lerp(rShoulderY, -0.18, interactArc);
      rElbowX = THREE.MathUtils.lerp(rElbowX, 0.45, interactArc);
      rWristZ = Math.sin(input.interactProgress * Math.PI * 2) * 0.45 * interactArc;
    } else if (pickupArc > 0.01) {
      rShoulderX = THREE.MathUtils.lerp(rShoulderX, 1.05, pickupArc);
      rShoulderY = THREE.MathUtils.lerp(rShoulderY, -0.12, pickupArc);
      rElbowX = THREE.MathUtils.lerp(rElbowX, 0.25, pickupArc);
    }

    this.leftShoulder.rotation.set(
      THREE.MathUtils.damp(this.leftShoulder.rotation.x, lShoulderX, 14, dt),
      THREE.MathUtils.damp(this.leftShoulder.rotation.y, lShoulderY, 14, dt),
      THREE.MathUtils.damp(this.leftShoulder.rotation.z, lShoulderZ, 14, dt),
    );
    this.leftElbow.rotation.x = THREE.MathUtils.damp(this.leftElbow.rotation.x, lElbowX, 14, dt);

    this.rightShoulder.rotation.set(
      THREE.MathUtils.damp(this.rightShoulder.rotation.x, rShoulderX, 14, dt),
      THREE.MathUtils.damp(this.rightShoulder.rotation.y, rShoulderY, 14, dt),
      THREE.MathUtils.damp(this.rightShoulder.rotation.z, rShoulderZ, 14, dt),
    );
    this.rightElbow.rotation.x = THREE.MathUtils.damp(this.rightElbow.rotation.x, rElbowX, 14, dt);
    this.rightWrist.rotation.z = THREE.MathUtils.damp(this.rightWrist.rotation.z, rWristZ, 16, dt);

    // Camera eye position & gentle organic bobbing + landing dip + pickup glance down
    const bobAmp = input.headBobbing && input.isGrounded ? 0.03 * moveFactor : 0;
    const bobY = Math.abs(Math.sin(this.stridePhase)) * bobAmp + breath * 0.005;
    const bobX = Math.cos(this.stridePhase) * bobAmp * 0.42;
    const roll = input.headBobbing ? Math.cos(this.stridePhase) * 0.0075 * moveFactor : 0;

    return {
      eyeOffsetX: bobX,
      eyeOffsetY:
        1.62 - this.crouchBlend * 0.46 - pickupArc * 0.28 - landSquash * 0.14 + bobY,
      eyeOffsetZ: -0.145 - this.crouchBlend * 0.06 - pickupArc * 0.08,
      addYaw: 0,
      addPitch:
        -pickupArc * 0.48 +
        this.mapBlend * (this.mapZoomBlend * -0.14 - 0.18),
      addRoll: roll,
      eyelidClose: 0,
    };
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}
