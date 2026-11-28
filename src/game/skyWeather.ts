import * as THREE from 'three';
import type { SeasonType, WeatherType, WorldId } from './types';

export interface SkyWeatherState {
  timeOfDay: number; // 0..24
  weather: WeatherType;
  season: SeasonType;
  windStrength: number; // 0.1..1.5
  windDirX: number;
  windDirZ: number;
  fogColor: THREE.Color;
  fogDensity: number;
  lightningFlash: number;
  rainbowActive: boolean;
}

const PRECIP_COUNT = 700;
const LEAF_COUNT = 160;
const CLOUD_COUNT = 24;
const STAR_COUNT = 520;

export class SkyAndWeatherSystem {
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly fog: THREE.FogExp2;
  public readonly skyColor = new THREE.Color(0x87b7d8);

  private readonly sunDisc: THREE.Mesh;
  private readonly moonDisc: THREE.Mesh;
  private readonly stars: THREE.Points;
  private readonly cloudsGroup = new THREE.Group();
  private readonly cloudMeshes: Array<{ mesh: THREE.Object3D; speed: number; offset: number }> = [];
  private readonly cloudMat: THREE.MeshStandardMaterial;
  private readonly horizonSkirt: THREE.Mesh;
  private readonly rainbowMesh: THREE.Mesh;
  private readonly rainbowMat: THREE.ShaderMaterial;

  private readonly precipPoints: THREE.Points;
  private readonly precipPositions: Float32Array;
  private readonly leafMesh: THREE.InstancedMesh;
  private readonly leafData: Array<{
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    rot: number;
  }> = [];

  private readonly dummy = new THREE.Object3D();
  private lightningTimer = 14;
  private currentFlash = 0;

  // Smoothed weather blend scalars + Post-Rain Rainbow timer
  private rainBlend = 0;
  private snowBlend = 0;
  private fogBlend = 0;
  private cloudOpacity = 0.55;
  private rainbowTimer = 0;
  private wasRaining = false;
  public windStrength = 0.35;
  public windDirX = 0.85;
  public windDirZ = 0.52;

  // Hoisted scratch objects (zero per-frame allocations!)
  private readonly scratchSunPos = new THREE.Vector3();
  private readonly scratchDaySky = new THREE.Color(0x7cb1d9);
  private readonly scratchSunsetSky = new THREE.Color(0xd6855c);
  private readonly scratchNightSky = new THREE.Color(0x0c1322);
  private readonly scratchStormTint = new THREE.Color(0x4f5a63);
  private readonly scratchFlashColor = new THREE.Color(0xdbe8ff);
  private readonly scratchSunColor = new THREE.Color(0xfff1d6);
  private readonly scratchWarmSun = new THREE.Color(0xff8e4f);
  private readonly scratchSkyHemi = new THREE.Color();
  private readonly scratchNightHemi = new THREE.Color(0x1f2d47);
  private readonly scratchGroundHemi = new THREE.Color();
  private readonly scratchNightGround = new THREE.Color(0x121814);
  private readonly scratchWinterGround = new THREE.Color(0x8c9aa6);
  private readonly scratchAutumnGround = new THREE.Color(0x6b4728);
  private readonly scratchDesertGround = new THREE.Color(0xc29e65);
  private readonly scratchWorldSkyTint = new THREE.Color();
  private readonly scratchSkirtTint = new THREE.Color(0x2f432b);

  constructor(scene: THREE.Scene, isSoftwareGl: boolean) {
    this.fog = new THREE.FogExp2(0x9fb8c9, 0.0085);
    scene.fog = this.fog;
    scene.background = this.skyColor;

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.1);
    this.sunLight.castShadow = !isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    const d = 38;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 180;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.sunLight.shadow.camera.layers.enable(1);
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0x8ec5ea, 0x3b482e, 0.72);
    scene.add(this.hemiLight);

    this.sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(14, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff3c8, fog: false, depthWrite: false }),
    );
    scene.add(this.sunDisc);

    this.moonDisc = new THREE.Mesh(
      new THREE.CircleGeometry(8.5, 24),
      new THREE.MeshBasicMaterial({ color: 0xd9e6f7, fog: false, depthWrite: false }),
    );
    scene.add(this.moonDisc);

    // Night Starfield
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(STAR_COUNT * 3);
    for (let i = 0; i < STAR_COUNT; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.15 + Math.random() * 0.85);
      const r = 240;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({
        color: 0xeaf2ff,
        size: 1.5,
        transparent: true,
        opacity: 0,
        fog: false,
        depthWrite: false,
      }),
    );
    scene.add(this.stars);

    // Clouds
    const puffGeo = new THREE.DodecahedronGeometry(9, 1);
    this.cloudMat = new THREE.MeshStandardMaterial({
      color: 0xf4f6f8,
      roughness: 1,
      metalness: 0,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    for (let i = 0; i < CLOUD_COUNT; i++) {
      const cluster = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(puffGeo, this.cloudMat);
        puff.position.set((p - 1) * 9, (p % 2) * 1.8, (p % 2 === 0 ? 1 : -1) * 2.5);
        puff.scale.set(1.25 - p * 0.15, 0.32, 0.85);
        cluster.add(puff);
      }
      const angle = (i / CLOUD_COUNT) * Math.PI * 2;
      const dist = 65 + (i % 5) * 34;
      cluster.position.set(
        Math.cos(angle) * dist,
        66 + (i % 4) * 6,
        Math.sin(angle) * dist,
      );
      this.cloudsGroup.add(cluster);
      this.cloudMeshes.push({ mesh: cluster, speed: 1.2 + (i % 4) * 0.45, offset: i * 17 });
    }
    scene.add(this.cloudsGroup);

    // Post-Rain Rainbow Arch
    const rainbowGeo = new THREE.RingGeometry(135, 162, 48, 1, 0, Math.PI);
    this.rainbowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
      uniforms: {
        uOpacity: { value: 0 },
      },
      vertexShader: `
        varying vec2 vPos;
        void main() {
          vPos = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec2 vPos;
        void main() {
          float r = length(vPos);
          float t = clamp((r - 135.0) / 27.0, 0.0, 1.0);
          float bandFade = sin(t * 3.14159265);
          float endFade = smoothstep(0.0, 25.0, vPos.y);
          vec3 col = mix(vec3(0.45, 0.35, 0.92), vec3(0.2, 0.78, 0.95), smoothstep(0.0, 0.32, t));
          col = mix(col, vec3(0.35, 0.88, 0.42), smoothstep(0.28, 0.56, t));
          col = mix(col, vec3(0.98, 0.84, 0.25), smoothstep(0.54, 0.78, t));
          col = mix(col, vec3(0.95, 0.35, 0.28), smoothstep(0.75, 1.0, t));
          gl_FragColor = vec4(col, bandFade * endFade * uOpacity * 0.36);
        }
      `,
    });
    this.rainbowMesh = new THREE.Mesh(rainbowGeo, this.rainbowMat);
    this.rainbowMesh.visible = false;
    scene.add(this.rainbowMesh);

    // Seamless Distant Horizon Valley Skirt
    const skirtGeo = new THREE.RingGeometry(74, 440, 48);
    skirtGeo.rotateX(-Math.PI / 2);
    const skirtMat = new THREE.MeshBasicMaterial({
      color: 0x3b4d37,
      fog: true,
    });
    this.horizonSkirt = new THREE.Mesh(skirtGeo, skirtMat);
    this.horizonSkirt.position.y = -0.35;
    scene.add(this.horizonSkirt);

    // Precipitation particles
    const precipGeo = new THREE.BufferGeometry();
    this.precipPositions = new Float32Array(PRECIP_COUNT * 3);
    for (let i = 0; i < PRECIP_COUNT; i++) {
      this.precipPositions[i * 3] = (Math.random() - 0.5) * 44;
      this.precipPositions[i * 3 + 1] = Math.random() * 24;
      this.precipPositions[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    precipGeo.setAttribute('position', new THREE.BufferAttribute(this.precipPositions, 3));
    this.precipPoints = new THREE.Points(
      precipGeo,
      new THREE.PointsMaterial({
        color: 0xcfe2f5,
        size: 0.14,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    this.precipPoints.frustumCulled = false;
    scene.add(this.precipPoints);

    // Pooled Falling Leaves
    const leafGeo = new THREE.PlaneGeometry(0.14, 0.09);
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0xc2843e,
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    this.leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, LEAF_COUNT);
    this.leafMesh.frustumCulled = false;
    for (let i = 0; i < LEAF_COUNT; i++) {
      this.leafData.push({
        x: (Math.random() - 0.5) * 38,
        y: Math.random() * 14,
        z: (Math.random() - 0.5) * 38,
        vx: (Math.random() - 0.5) * 0.6,
        vy: -0.6 - Math.random() * 0.7,
        vz: (Math.random() - 0.5) * 0.6,
        rot: Math.random() * Math.PI * 2,
      });
    }
    scene.add(this.leafMesh);
  }

  public update(
    dt: number,
    elapsed: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    timeOfDay: number,
    weather: WeatherType,
    season: SeasonType,
    worldId: WorldId = 'plains_origin',
    onThunder?: () => void,
  ): SkyWeatherState {
    const isRainingNow = weather === 'rain' || weather === 'heavy_rain' || weather === 'storm';
    if (this.wasRaining && !isRainingNow && (weather === 'sunny' || weather === 'cloudy')) {
      this.rainbowTimer = 42; // Spawn rainbow for ~42 seconds after rain clears
    }
    this.wasRaining = isRainingNow;
    if (this.rainbowTimer > 0) {
      this.rainbowTimer = Math.max(0, this.rainbowTimer - dt);
    }

    const targetRain =
      weather === 'rain' ? 0.5 : weather === 'heavy_rain' || weather === 'storm' ? 1.0 : 0;
    const targetSnow = weather === 'snow' ? 1.0 : 0;
    const targetFog =
      weather === 'fog'
        ? 1.0
        : weather === 'storm' || weather === 'heavy_rain'
          ? 0.58
          : weather === 'rain' || weather === 'snow'
            ? 0.4
            : worldId === 'desert_silence'
              ? 0.24
              : 0.1;
    const targetWind =
      weather === 'storm'
        ? 1.35
        : weather === 'windy'
          ? 1.15
          : weather === 'heavy_rain'
            ? 0.85
            : 0.32;

    this.rainBlend = THREE.MathUtils.damp(this.rainBlend, targetRain, 0.8, dt);
    this.snowBlend = THREE.MathUtils.damp(this.snowBlend, targetSnow, 0.8, dt);
    this.fogBlend = THREE.MathUtils.damp(this.fogBlend, targetFog, 0.7, dt);
    this.windStrength = THREE.MathUtils.damp(this.windStrength, targetWind, 0.9, dt);

    this.currentFlash = Math.max(0, this.currentFlash - dt * 3.5);
    if (weather === 'storm') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 9 + Math.random() * 14;
        this.currentFlash = 1.0;
        onThunder?.();
      }
    }

    const dayAngle = ((timeOfDay - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(dayAngle);
    const sunX = Math.cos(dayAngle) * 0.85;
    const sunZ = -0.52;

    this.scratchSunPos.set(sunX, sunY, sunZ).normalize();
    this.sunLight.position.set(
      playerX + this.scratchSunPos.x * 75,
      playerY + Math.max(8, this.scratchSunPos.y * 75),
      playerZ + this.scratchSunPos.z * 75,
    );
    this.sunLight.target.position.set(playerX, playerY, playerZ);
    this.sunLight.target.updateMatrixWorld();

    this.sunDisc.position.set(
      playerX + this.scratchSunPos.x * 230,
      playerY + this.scratchSunPos.y * 230,
      playerZ + this.scratchSunPos.z * 230,
    );
    this.sunDisc.lookAt(playerX, playerY, playerZ);
    this.sunDisc.visible = sunY > -0.12;

    this.moonDisc.position.set(
      playerX - this.scratchSunPos.x * 220,
      playerY - this.scratchSunPos.y * 220,
      playerZ - this.scratchSunPos.z * 220,
    );
    this.moonDisc.lookAt(playerX, playerY, playerZ);
    this.moonDisc.visible = sunY < 0.15;

    const daylight = THREE.MathUtils.clamp((sunY + 0.18) / 0.55, 0, 1);
    const golden = Math.exp(-Math.pow((sunY - 0.06) / 0.16, 2));

    this.skyColor.copy(this.scratchNightSky).lerp(this.scratchDaySky, daylight);
    if (worldId === 'vortex_island') {
      this.scratchWorldSkyTint.setHex(0x6ebbd8);
      this.skyColor.lerp(this.scratchWorldSkyTint, daylight * 0.35);
    } else if (worldId === 'desert_silence') {
      this.scratchWorldSkyTint.setHex(0xdfba82);
      this.skyColor.lerp(this.scratchWorldSkyTint, daylight * 0.45);
    } else if (worldId === 'frozen_valley') {
      this.scratchWorldSkyTint.setHex(0xb4cadc);
      this.skyColor.lerp(this.scratchWorldSkyTint, daylight * 0.38);
    }
    this.skyColor.lerp(this.scratchSunsetSky, golden * 0.65);

    const overcast = Math.max(this.rainBlend * 0.65, this.fogBlend * 0.45);
    this.skyColor.lerp(this.scratchStormTint, overcast * daylight);
    if (this.currentFlash > 0.05) {
      this.skyColor.lerp(this.scratchFlashColor, this.currentFlash * 0.5);
    }

    this.scratchSunColor.setHex(0xfff1d6).lerp(this.scratchWarmSun, golden * 0.8);
    if (sunY < -0.05) {
      this.sunLight.color.setHex(0x88aadd);
      this.sunLight.intensity = 0.34 + this.currentFlash * 2.2;
    } else {
      this.sunLight.color.copy(this.scratchSunColor);
      this.sunLight.intensity =
        (0.35 + daylight * 1.95) * (1 - overcast * 0.55) + this.currentFlash * 2.5;
    }

    this.scratchSkyHemi.setHex(0x8ac2e8).lerp(this.scratchNightHemi, 1 - daylight);
    this.scratchGroundHemi.setHex(0x3f4c2f).lerp(this.scratchNightGround, 1 - daylight);
    if (worldId === 'desert_silence') {
      this.scratchGroundHemi.lerp(this.scratchDesertGround, 0.55);
    } else if (season === 'winter' || worldId === 'frozen_valley') {
      this.scratchGroundHemi.lerp(this.scratchWinterGround, 0.55);
    } else if (season === 'autumn') {
      this.scratchGroundHemi.lerp(this.scratchAutumnGround, 0.45);
    }
    this.hemiLight.color.copy(this.scratchSkyHemi);
    this.hemiLight.groundColor.copy(this.scratchGroundHemi);
    this.hemiLight.intensity = 0.34 + daylight * 0.5;

    this.fog.color.copy(this.skyColor);
    const baseFog =
      worldId === 'vortex_island'
        ? 0.0056 + (1 - daylight) * 0.0038
        : 0.0082 + (1 - daylight) * 0.0045;
    this.fog.density = baseFog + this.fogBlend * 0.02;

    this.horizonSkirt.visible = worldId !== 'vortex_island' && worldId !== 'sunken_coast';
    this.horizonSkirt.position.set(playerX, -0.35, playerZ);
    const skMat = this.horizonSkirt.material as THREE.MeshBasicMaterial;
    skMat.color.copy(this.skyColor).lerp(this.scratchGroundHemi, 0.28);

    // Rainbow arch opposing the sun after rain
    const rainbowFade =
      this.rainbowTimer > 0 && daylight > 0.25 && !isRainingNow
        ? Math.min(1, this.rainbowTimer / 6, (42 - this.rainbowTimer) / 4 + 0.2) * daylight
        : 0;
    this.rainbowMesh.visible = rainbowFade > 0.02;
    if (this.rainbowMesh.visible) {
      this.rainbowMat.uniforms.uOpacity.value = rainbowFade;
      this.rainbowMesh.position.set(
        playerX - this.scratchSunPos.x * 165,
        playerY - 12,
        playerZ - this.scratchSunPos.z * 165,
      );
      this.rainbowMesh.lookAt(playerX, playerY, playerZ);
    }

    const starMat = this.stars.material as THREE.PointsMaterial;
    starMat.opacity = THREE.MathUtils.clamp((0.25 - daylight) * 3.2, 0, 0.85) * (1 - overcast);
    this.stars.position.set(playerX, playerY, playerZ);

    this.cloudsGroup.position.set(playerX, 0, playerZ);
    this.cloudOpacity = THREE.MathUtils.damp(
      this.cloudOpacity,
      weather === 'sunny' ? 0.32 : 0.72,
      0.5,
      dt,
    );
    for (const c of this.cloudMeshes) {
      c.mesh.position.x += c.speed * this.windStrength * dt;
      if (c.mesh.position.x > 190) c.mesh.position.x = -190;
    }
    this.cloudMat.opacity = this.cloudOpacity * (0.35 + daylight * 0.65);

    const precipActive = Math.max(this.rainBlend, this.snowBlend);
    const pMat = this.precipPoints.material as THREE.PointsMaterial;
    pMat.opacity = precipActive * 0.75;
    pMat.size = this.snowBlend > this.rainBlend ? 0.22 : 0.12;
    pMat.color.setHex(this.snowBlend > this.rainBlend ? 0xf2f7ff : 0xc6dcf2);
    this.precipPoints.visible = precipActive > 0.03;

    if (this.precipPoints.visible) {
      const fallSpeed = this.snowBlend > this.rainBlend ? 3.4 : 18.0;
      const driftX = this.windDirX * this.windStrength * (this.snowBlend > 0.3 ? 1.8 : 2.5);
      const driftZ = this.windDirZ * this.windStrength * (this.snowBlend > 0.3 ? 1.8 : 2.5);
      for (let i = 0; i < PRECIP_COUNT; i++) {
        let px = this.precipPositions[i * 3] + driftX * dt;
        let py = this.precipPositions[i * 3 + 1] - fallSpeed * dt;
        let pz = this.precipPositions[i * 3 + 2] + driftZ * dt;
        if (py < 0) {
          py = 22 + Math.random() * 4;
          px = (Math.random() - 0.5) * 44;
          pz = (Math.random() - 0.5) * 44;
        }
        this.precipPositions[i * 3] = px;
        this.precipPositions[i * 3 + 1] = py;
        this.precipPositions[i * 3 + 2] = pz;
      }
      this.precipPoints.position.set(playerX, Math.max(0, playerY - 1), playerZ);
      this.precipPoints.geometry.attributes.position.needsUpdate = true;
    }

    const leafIntensity =
      worldId === 'desert_silence' || worldId === 'frozen_valley'
        ? 0
        : season === 'autumn'
          ? 1.0
          : season === 'winter'
            ? 0.1
            : 0.45;
    this.leafMesh.visible = leafIntensity > 0.15;
    if (this.leafMesh.visible) {
      const activeCount = Math.floor(LEAF_COUNT * leafIntensity);
      this.leafMesh.count = activeCount;
      const lMat = this.leafMesh.material as THREE.MeshStandardMaterial;
      lMat.color.setHex(season === 'autumn' ? 0xc46b2b : 0x6f9446);
      for (let i = 0; i < activeCount; i++) {
        const l = this.leafData[i];
        l.x += (l.vx + this.windDirX * this.windStrength * 1.4) * dt;
        l.y += l.vy * dt;
        l.z += (l.vz + this.windDirZ * this.windStrength * 1.4) * dt;
        l.rot += dt * 1.8;
        if (l.y < 0) {
          l.y = 11 + Math.random() * 5;
          l.x = (Math.random() - 0.5) * 34;
          l.z = (Math.random() - 0.5) * 34;
        }
        this.dummy.position.set(playerX + l.x, playerY + l.y - 1.5, playerZ + l.z);
        this.dummy.rotation.set(l.rot, l.rot * 0.7, Math.sin(elapsed + i) * 0.8);
        this.dummy.updateMatrix();
        this.leafMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.leafMesh.instanceMatrix.needsUpdate = true;
    }

    return {
      timeOfDay,
      weather,
      season,
      windStrength: this.windStrength,
      windDirX: this.windDirX,
      windDirZ: this.windDirZ,
      fogColor: this.fog.color,
      fogDensity: this.fog.density,
      lightningFlash: this.currentFlash,
      rainbowActive: this.rainbowMesh.visible,
    };
  }
}
