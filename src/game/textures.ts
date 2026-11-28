import * as THREE from 'three';

export interface ProceduralTextureSet {
  groundAlbedo: THREE.CanvasTexture;
  groundBump: THREE.CanvasTexture;
  woodAlbedo: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  woodNormal: THREE.CanvasTexture;
  woodRoughness: THREE.CanvasTexture;
  agedWoodAlbedo: THREE.CanvasTexture;
  agedWoodNormal: THREE.CanvasTexture;
  agedWoodRoughness: THREE.CanvasTexture;
  logEndAlbedo: THREE.CanvasTexture;
  logEndNormal: THREE.CanvasTexture;
  interiorFloorAlbedo: THREE.CanvasTexture;
  roofShingleAlbedo: THREE.CanvasTexture;
  roofShingleBump: THREE.CanvasTexture;
  roofShingleNormal: THREE.CanvasTexture;
  roofShingleRoughness: THREE.CanvasTexture;
  rugAlbedo: THREE.CanvasTexture;
  bathroomTileAlbedo: THREE.CanvasTexture;
  bathroomTileBump: THREE.CanvasTexture;
  corkboardAlbedo: THREE.CanvasTexture;
  quiltAlbedo: THREE.CanvasTexture;
  curtainAlbedo: THREE.CanvasTexture;
  barkAlbedo: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  stoneAlbedo: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  stoneNormal: THREE.CanvasTexture;
  stoneRoughness: THREE.CanvasTexture;
  leafClusterAlbedo: THREE.CanvasTexture;
  leafPineAlbedo: THREE.CanvasTexture;
  leafPalmAlbedo: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  clampEdge = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, anisotropy);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a tileable tangent-space Normal Map from a grayscale height canvas using
 * a 3x3 Sobel operator. Wrap coordinates when `!clampEdge` so tiled seams vanish.
 */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  clampEdge = false,
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;

  const [nCanvas, nCtx] = makeCanvas(w);
  const dstImg = nCtx.createImageData(w, h);
  const dst = dstImg.data;

  const lastX = w - 1;
  const lastY = h - 1;
  for (let y = 0; y < h; y++) {
    const ym1 = y > 0 ? y - 1 : clampEdge ? 0 : lastY;
    const yp1 = y < lastY ? y + 1 : clampEdge ? lastY : 0;
    const rowM1 = ym1 * w;
    const row0 = y * w;
    const rowP1 = yp1 * w;

    for (let x = 0; x < w; x++) {
      const xm1 = x > 0 ? x - 1 : clampEdge ? 0 : lastX;
      const xp1 = x < lastX ? x + 1 : clampEdge ? lastX : 0;

      const tl = src[(rowM1 + xm1) * 4] / 255;
      const t = src[(rowM1 + x) * 4] / 255;
      const tr = src[(rowM1 + xp1) * 4] / 255;
      const l = src[(row0 + xm1) * 4] / 255;
      const r = src[(row0 + xp1) * 4] / 255;
      const bl = src[(rowP1 + xm1) * 4] / 255;
      const b = src[(rowP1 + x) * 4] / 255;
      const br = src[(rowP1 + xp1) * 4] / 255;

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (row0 + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  nCtx.putImageData(dstImg, 0, 0);
  return configureTexture(nCanvas, false, anisotropy, repeatX, repeatY, clampEdge);
}

function drawBroadLeafCluster(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.clearRect(0, 0, size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;

  ctx.strokeStyle = 'rgba(72, 54, 34, 0.9)';
  ctx.lineWidth = 3;
  for (let b = 0; b < 6; b++) {
    const a = (b / 6) * Math.PI * 2 + 0.3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * size * 0.34, cy + Math.sin(a) * size * 0.34);
    ctx.stroke();
  }

  const leafCount = 74;
  for (let i = 0; i < leafCount; i++) {
    const r = ((i * 73) % 100) / 100;
    const t = ((i * 137) % 360) * (Math.PI / 180);
    const rad = Math.sqrt(r) * size * 0.36;
    const lx = cx + Math.cos(t) * rad;
    const ly = cy + Math.sin(t) * rad;
    const lw = 11 + (i % 6) * 2.5;
    const lh = 19 + (i % 5) * 3.5;

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(t + ((i % 7) - 3) * 0.25);
    const shade = Math.round(178 + (i % 7) * 11);
    ctx.fillStyle = `rgb(${shade}, ${Math.min(255, shade + 8)}, ${Math.max(145, shade - 8)})`;
    ctx.beginPath();
    ctx.moveTo(0, -lh * 0.55);
    ctx.quadraticCurveTo(lw * 0.72, -lh * 0.1, 0, lh * 0.55);
    ctx.quadraticCurveTo(-lw * 0.72, -lh * 0.1, 0, -lh * 0.55);
    ctx.fill();

    ctx.strokeStyle = 'rgba(245, 252, 238, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -lh * 0.4);
    ctx.lineTo(0, lh * 0.42);
    ctx.stroke();
    ctx.restore();
  }
}

function drawPineNeedleCluster(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.clearRect(0, 0, size, size);
  const cx = size * 0.5;

  ctx.strokeStyle = '#5c442d';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, size * 0.92);
  ctx.lineTo(cx, size * 0.14);
  ctx.stroke();

  for (let i = 0; i < 95; i++) {
    const frac = i / 95;
    const yBase = size * (0.86 - frac * 0.7);
    const spread = (1 - frac * 0.45) * size * 0.36;
    const side = i % 2 === 0 ? 1 : -1;
    const ang = side * (0.45 + ((i * 19) % 10) * 0.06);
    const tx = cx + Math.sin(ang) * spread;
    const ty = yBase - Math.cos(ang) * spread * 0.55;
    const shade = Math.round(165 + (i % 8) * 11);
    ctx.strokeStyle = `rgb(${shade}, ${Math.min(255, shade + 12)}, ${shade})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx, yBase);
    ctx.lineTo(tx, ty);
    ctx.stroke();
  }
}

function drawPalmFrondCluster(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.clearRect(0, 0, size, size);
  const cx = size * 0.5;
  ctx.strokeStyle = '#6c7a48';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, size * 0.96);
  ctx.quadraticCurveTo(cx, size * 0.45, cx, size * 0.06);
  ctx.stroke();

  for (let i = 0; i < 28; i++) {
    const frac = i / 28;
    const y = size * (0.9 - frac * 0.8);
    const len = Math.sin(frac * Math.PI * 0.92) * size * 0.42 + 12;
    const shade = Math.round(188 + (i % 5) * 12);
    ctx.fillStyle = `rgb(${shade}, ${Math.min(255, shade + 10)}, ${shade - 10})`;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx, y);
      ctx.quadraticCurveTo(cx + side * len * 0.55, y - 10, cx + side * len, y + 6);
      ctx.quadraticCurveTo(cx + side * len * 0.45, y + 4, cx, y + 4);
      ctx.fill();
    }
  }
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Ground micro-relief albedo & bump textures (soil clumps, pebbles, fibers)
  const [gaCanvas, gaCtx] = makeCanvas(256);
  const [gCanvas, gCtx] = makeCanvas(256);
  gaCtx.fillStyle = '#e5e9e0';
  gaCtx.fillRect(0, 0, 256, 256);
  gCtx.fillStyle = '#808080';
  gCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6500; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137 + Math.floor(i / 256) * 29) % 256;
    const v = 80 + ((i * 41) % 92);
    gCtx.fillStyle = `rgb(${v},${v},${v})`;
    gCtx.fillRect(x, y, 2, 2);

    const aShade = 186 + ((i * 53) % 66);
    if (i % 11 === 0) {
      gaCtx.fillStyle = `rgb(${aShade - 24}, ${aShade - 26}, ${aShade - 28})`;
      gaCtx.fillRect(x, y, 3, 2);
    } else if (i % 5 === 0) {
      gaCtx.fillStyle = `rgb(${aShade - 14}, ${aShade - 18}, ${aShade - 26})`;
      gaCtx.fillRect(x, y, 2, 2);
    } else {
      gaCtx.fillStyle = `rgb(${aShade - 4}, ${aShade}, ${aShade - 8})`;
      gaCtx.fillRect(x, y, 2, 2);
    }
  }
  const groundAlbedo = configureTexture(gaCanvas, true, maxAnisotropy, 16, 16);
  const groundBump = configureTexture(gCanvas, false, maxAnisotropy, 16, 16);

  // 2. Exterior Cabin Cedar Logs & Planks (256px Albedo + Height/Bump + Normal + Roughness)
  const wSize = 256;
  const [wCanvas, wCtx] = makeCanvas(wSize);
  const [wbCanvas, wbCtx] = makeCanvas(wSize);
  const [wrCanvas, wrCtx] = makeCanvas(wSize);
  wCtx.fillStyle = '#684a31';
  wCtx.fillRect(0, 0, wSize, wSize);
  wbCtx.fillStyle = '#909090';
  wbCtx.fillRect(0, 0, wSize, wSize);
  wrCtx.fillStyle = '#d6d6d6'; // Rough matte cedar ~0.84
  wrCtx.fillRect(0, 0, wSize, wSize);

  const plankCount = 6;
  const plankH = wSize / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const tone = ((p * 5) % 9) * 4 - 16;
    const baseR = 108 + tone;
    const baseG = 76 + Math.floor(tone * 0.78);
    const baseB = 50 + Math.floor(tone * 0.56);

    // Subtle vertical log curvature shading across each course
    const plankGrad = wCtx.createLinearGradient(0, y0, 0, y0 + plankH);
    plankGrad.addColorStop(0, `rgb(${baseR - 14}, ${baseG - 11}, ${baseB - 8})`);
    plankGrad.addColorStop(0.35, `rgb(${baseR + 10}, ${baseG + 8}, ${baseB + 5})`);
    plankGrad.addColorStop(0.75, `rgb(${baseR}, ${baseG}, ${baseB})`);
    plankGrad.addColorStop(1, `rgb(${baseR - 18}, ${baseG - 14}, ${baseB - 10})`);
    wCtx.fillStyle = plankGrad;
    wCtx.fillRect(0, y0 + 1, wSize, plankH - 2);

    const hGrad = wbCtx.createLinearGradient(0, y0, 0, y0 + plankH);
    hGrad.addColorStop(0, '#5a5a5a');
    hGrad.addColorStop(0.45, '#b8b8b8');
    hGrad.addColorStop(1, '#585858');
    wbCtx.fillStyle = hGrad;
    wbCtx.fillRect(0, y0 + 1, wSize, plankH - 2);

    // Wood grain streaks & weathering checks
    for (let s = 0; s < 28; s++) {
      const sy = y0 + 2 + ((s * 23 + p * 13) % Math.max(4, plankH - 5));
      const sx = (s * 67 + p * 41) % wSize;
      const len = 34 + ((s * 31) % 110);
      const alpha = 0.08 + (s % 5) * 0.035;
      wCtx.fillStyle = s % 3 === 0 ? `rgba(28,16,8,${alpha})` : `rgba(164,124,84,${alpha * 0.9})`;
      wCtx.fillRect(sx, sy, len, 1.5);
      if (sx + len > wSize) wCtx.fillRect(0, sy, sx + len - wSize, 1.5);

      wbCtx.fillStyle = s % 3 === 0 ? '#686868' : '#a8a8a8';
      wbCtx.fillRect(sx, sy, len, 1.2);
      wrCtx.fillStyle = s % 3 === 0 ? '#ededed' : '#c0c0c0';
      wrCtx.fillRect(sx, sy, len, 1.5);
    }

    // Resin knot whorls (1-2 per course)
    for (let k = 0; k < 2; k++) {
      const kx = ((p * 97 + k * 127 + 32) % (wSize - 36)) + 18;
      const ky = y0 + plankH * (0.3 + k * 0.36);
      wCtx.fillStyle = '#3c2514';
      wCtx.beginPath();
      wCtx.ellipse(kx, ky, 7, 3.5, 0.06, 0, Math.PI * 2);
      wCtx.fill();
      wCtx.strokeStyle = 'rgba(42,24,12,0.55)';
      wCtx.lineWidth = 1;
      wCtx.beginPath();
      wCtx.ellipse(kx, ky, 12, 5, 0.06, 0, Math.PI * 2);
      wCtx.stroke();

      wbCtx.fillStyle = '#4e4e4e';
      wbCtx.beginPath();
      wbCtx.ellipse(kx, ky, 7, 3.5, 0.06, 0, Math.PI * 2);
      wbCtx.fill();
      wrCtx.fillStyle = '#929292';
      wrCtx.beginPath();
      wrCtx.ellipse(kx, ky, 7.5, 4, 0.06, 0, Math.PI * 2);
      wrCtx.fill();
    }

    // Recessed chinking/joinery groove between courses
    wCtx.fillStyle = '#24180f';
    wCtx.fillRect(0, y0, wSize, 2);
    wbCtx.fillStyle = '#181818';
    wbCtx.fillRect(0, y0, wSize, 2);
    wrCtx.fillStyle = '#f2f2f2';
    wrCtx.fillRect(0, y0, wSize, 2);
  }
  const woodAlbedo = configureTexture(wCanvas, true, maxAnisotropy, 3, 3);
  const woodBump = configureTexture(wbCanvas, false, maxAnisotropy, 3, 3);
  const woodNormal = heightCanvasToNormalTexture(wbCanvas, 2.4, maxAnisotropy, 3, 3);
  const woodRoughness = configureTexture(wrCanvas, false, maxAnisotropy, 3, 3);

  // 2b. Weathered Aged Grey-Brown Log & Structural Timber (256px Albedo + Normal + Roughness)
  const [awCanvas, awCtx] = makeCanvas(wSize);
  const [awhCanvas, awhCtx] = makeCanvas(wSize);
  const [awrCanvas, awrCtx] = makeCanvas(wSize);
  awCtx.fillStyle = '#4d3e31';
  awCtx.fillRect(0, 0, wSize, wSize);
  awhCtx.fillStyle = '#848484';
  awhCtx.fillRect(0, 0, wSize, wSize);
  awrCtx.fillStyle = '#dedede';
  awrCtx.fillRect(0, 0, wSize, wSize);

  for (let i = 0; i < 850; i++) {
    const x = (i * 53) % wSize;
    const y = (i * 89) % wSize;
    const len = 18 + (i % 34);
    const h = i % 5 === 0 ? 2 : 1.5;
    const kind = i % 7;
    if (kind === 0) {
      awCtx.fillStyle = '#292018';
      awhCtx.fillStyle = '#262626';
      awrCtx.fillStyle = '#f4f4f4';
    } else if (kind === 1 || kind === 2) {
      awCtx.fillStyle = '#6c6054';
      awhCtx.fillStyle = '#aaaaaa';
      awrCtx.fillStyle = '#eaeaea';
    } else if (kind === 3) {
      awCtx.fillStyle = '#5a4533';
      awhCtx.fillStyle = '#929292';
      awrCtx.fillStyle = '#c8c8c8';
    } else {
      awCtx.fillStyle = '#43372c';
      awhCtx.fillStyle = '#747474';
      awrCtx.fillStyle = '#d6d6d6';
    }
    awCtx.fillRect(x, y, len, h);
    awhCtx.fillRect(x, y, len, h);
    awrCtx.fillRect(x, y, len, h);
  }
  for (let m = 0; m < 70; m++) {
    const mx = (m * 73) % wSize;
    const my = (m * 131) % wSize;
    awCtx.fillStyle = 'rgba(78, 92, 58, 0.28)';
    awCtx.fillRect(mx, my, 5 + (m % 6), 3 + (m % 4));
  }
  const agedWoodAlbedo = configureTexture(awCanvas, true, maxAnisotropy, 2, 2);
  const agedWoodNormal = heightCanvasToNormalTexture(awhCanvas, 2.5, maxAnisotropy, 2, 2);
  const agedWoodRoughness = configureTexture(awrCanvas, false, maxAnisotropy, 2, 2);

  // 2b-end. Log End-Grain Growth Rings & Radial Checks (128px Albedo + Normal)
  const leSize = 128;
  const [leCanvas, leCtx] = makeCanvas(leSize);
  const [lehCanvas, lehCtx] = makeCanvas(leSize);
  const lcx = leSize * 0.5;
  const lcy = leSize * 0.5;
  leCtx.fillStyle = '#3d2c1e';
  leCtx.fillRect(0, 0, leSize, leSize);
  lehCtx.fillStyle = '#505050';
  lehCtx.fillRect(0, 0, leSize, leSize);

  const radialGrad = leCtx.createRadialGradient(lcx, lcy, 2, lcx, lcy, lcx * 0.94);
  radialGrad.addColorStop(0, '#624127');
  radialGrad.addColorStop(0.45, '#8e6640');
  radialGrad.addColorStop(0.76, '#b48c5d');
  radialGrad.addColorStop(0.92, '#a37b4f');
  radialGrad.addColorStop(1, '#3b2b1d');
  leCtx.fillStyle = radialGrad;
  leCtx.beginPath();
  leCtx.arc(lcx, lcy, lcx * 0.96, 0, Math.PI * 2);
  leCtx.fill();

  lehCtx.fillStyle = '#9a9a9a';
  lehCtx.beginPath();
  lehCtx.arc(lcx, lcy, lcx * 0.94, 0, Math.PI * 2);
  lehCtx.fill();

  for (let r = 4; r < lcx * 0.92; r += 3.2) {
    leCtx.strokeStyle = r % 6.4 < 3.2 ? 'rgba(62, 39, 20, 0.52)' : 'rgba(92, 62, 34, 0.35)';
    leCtx.lineWidth = 1;
    lehCtx.strokeStyle = '#6c6c6c';
    lehCtx.lineWidth = 1;

    leCtx.beginPath();
    lehCtx.beginPath();
    for (let a = 0; a <= 24; a++) {
      const ang = (a / 24) * Math.PI * 2;
      const wobble = Math.sin(ang * 3 + r * 0.25) * 1.1;
      const px = lcx + Math.cos(ang) * (r + wobble);
      const py = lcy + Math.sin(ang) * (r + wobble);
      if (a === 0) {
        leCtx.moveTo(px, py);
        lehCtx.moveTo(px, py);
      } else {
        leCtx.lineTo(px, py);
        lehCtx.lineTo(px, py);
      }
    }
    leCtx.stroke();
    lehCtx.stroke();
  }

  for (const [ang, len] of [
    [0.42, 0.78],
    [2.35, 0.65],
    [4.1, 0.58],
    [5.4, 0.44],
  ] as const) {
    leCtx.strokeStyle = '#21150d';
    leCtx.lineWidth = 1.6;
    leCtx.beginPath();
    leCtx.moveTo(lcx + Math.cos(ang) * 2, lcy + Math.sin(ang) * 2);
    leCtx.lineTo(lcx + Math.cos(ang) * lcx * len, lcy + Math.sin(ang) * lcy * len);
    leCtx.stroke();

    lehCtx.strokeStyle = '#181818';
    lehCtx.lineWidth = 2;
    lehCtx.beginPath();
    lehCtx.moveTo(lcx + Math.cos(ang) * 2, lcy + Math.sin(ang) * 2);
    lehCtx.lineTo(lcx + Math.cos(ang) * lcx * len, lcy + Math.sin(ang) * lcy * len);
    lehCtx.stroke();
  }
  const logEndAlbedo = configureTexture(leCanvas, true, maxAnisotropy, 1, 1, true);
  const logEndNormal = heightCanvasToNormalTexture(lehCanvas, 2.2, maxAnisotropy, 1, 1, true);

  // 2c. Warm Honey Interior Plank Floor
  const [ifCanvas, ifCtx] = makeCanvas(256);
  ifCtx.fillStyle = '#7e5938';
  ifCtx.fillRect(0, 0, 256, 256);
  for (let p = 0; p < 10; p++) {
    const y0 = p * 25.6;
    const shade = ((p * 7) % 14) - 7;
    ifCtx.fillStyle = `rgb(${128 + shade}, ${92 + shade}, ${58 + Math.floor(shade * 0.7)})`;
    ifCtx.fillRect(0, y0 + 1, 256, 24);
    ifCtx.fillStyle = '#3a2716';
    ifCtx.fillRect(0, y0, 256, 1.5);
    const jointX = ((p * 97 + 43) % 220) + 18;
    ifCtx.fillRect(jointX, y0, 1.5, 25.6);
  }
  const interiorFloorAlbedo = configureTexture(ifCanvas, true, maxAnisotropy, 4, 4);

  // 2d. Weathered Slate & Cedar-Shake Roof Shingles (256px Albedo + Height/Bump + Normal + Roughness)
  const rsSize = 256;
  const [rsCanvas, rsCtx] = makeCanvas(rsSize);
  const [rsbCanvas, rsbCtx] = makeCanvas(rsSize);
  const [rsrCanvas, rsrCtx] = makeCanvas(rsSize);
  rsCtx.fillStyle = '#252728';
  rsCtx.fillRect(0, 0, rsSize, rsSize);
  rsbCtx.fillStyle = '#404040';
  rsbCtx.fillRect(0, 0, rsSize, rsSize);
  rsrCtx.fillStyle = '#dedede';
  rsrCtx.fillRect(0, 0, rsSize, rsSize);

  const rows = 8;
  const cols = 8;
  const rh = rsSize / rows;
  const cw = rsSize / cols;
  for (let r = 0; r < rows; r++) {
    const offset = ((r * 37) % 2 === 0 ? 0.48 : 0.18) * cw;
    for (let c = -1; c <= cols; c++) {
      const sx = c * cw + offset;
      const sy = r * rh;
      const hash = (r * 31 + (c + 2) * 47) & 255;
      const tone = (hash % 24) - 12;
      const cedarWarm = hash % 5 === 0 ? 11 : hash % 3 === 0 ? -5 : 4;
      const mossTint = hash % 11 === 0 ? 10 : 0;

      const topR = 52 + tone + cedarWarm;
      const topG = 53 + tone + Math.floor(cedarWarm * 0.6) + mossTint;
      const topB = 51 + tone;
      rsCtx.fillStyle = `rgb(${topR - 8}, ${topG - 8}, ${topB - 7})`;
      rsCtx.fillRect(sx + 1, sy + 1, cw - 2, rh * 0.5);
      rsCtx.fillStyle = `rgb(${topR + 8}, ${topG + 7}, ${topB + 6})`;
      rsCtx.fillRect(sx + 1, sy + rh * 0.5, cw - 2, rh * 0.5 - 2);

      rsbCtx.fillStyle = '#7a7a7a';
      rsbCtx.fillRect(sx + 1, sy + 1, cw - 2, rh * 0.55);
      rsbCtx.fillStyle = '#cfcfcf';
      rsbCtx.fillRect(sx + 1, sy + rh * 0.55, cw - 2, rh * 0.45 - 2);

      const rVal = mossTint > 0 ? 156 : 210 + (tone % 22);
      rsrCtx.fillStyle = `rgb(${rVal}, ${rVal}, ${rVal})`;
      rsrCtx.fillRect(sx + 1, sy + 1, cw - 2, rh - 2);

      for (let g = 0; g < 4; g++) {
        const gx = sx + 3 + ((g * 7 + hash) % Math.max(4, cw - 6));
        rsCtx.fillStyle = g % 2 === 0 ? 'rgba(20, 20, 18, 0.35)' : 'rgba(150, 146, 136, 0.22)';
        rsCtx.fillRect(gx, sy + 1, 1, rh - 3);
        rsbCtx.fillStyle = g % 2 === 0 ? '#505050' : '#d8d8d8';
        rsbCtx.fillRect(gx, sy + 1, 1, rh - 3);
      }

      if (hash % 4 === 0) {
        const mx = sx + 3 + (hash % 12);
        const my = sy + rh - 9;
        rsCtx.fillStyle = 'rgba(76, 98, 54, 0.58)';
        rsCtx.fillRect(mx, my, 7, 5);
        rsrCtx.fillStyle = '#9e9e9e';
        rsrCtx.fillRect(mx, my, 7, 5);
      }

      rsCtx.fillStyle = '#151718';
      rsCtx.fillRect(sx, sy + rh - 2, cw, 2);
      rsCtx.fillRect(sx, sy, 1.5, rh);
      rsbCtx.fillStyle = '#1a1a1a';
      rsbCtx.fillRect(sx, sy + rh - 2, cw, 2);
      rsbCtx.fillRect(sx, sy, 1.5, rh);
    }
  }
  const roofShingleAlbedo = configureTexture(rsCanvas, true, maxAnisotropy, 4, 4);
  const roofShingleBump = configureTexture(rsbCanvas, false, maxAnisotropy, 4, 4);
  const roofShingleNormal = heightCanvasToNormalTexture(rsbCanvas, 2.8, maxAnisotropy, 4, 4);
  const roofShingleRoughness = configureTexture(rsrCanvas, false, maxAnisotropy, 4, 4);

  // 2e. Woven Living Room Rug
  const [rgCanvas, rgCtx] = makeCanvas(256);
  rgCtx.fillStyle = '#6b2e26';
  rgCtx.fillRect(0, 0, 256, 256);
  rgCtx.strokeStyle = '#c2995b';
  rgCtx.lineWidth = 10;
  rgCtx.strokeRect(18, 18, 220, 220);
  rgCtx.strokeStyle = '#3b4a3d';
  rgCtx.lineWidth = 6;
  rgCtx.strokeRect(36, 36, 184, 184);
  for (let y = 54; y < 204; y += 28) {
    for (let x = 54; x < 204; x += 28) {
      rgCtx.fillStyle = (x + y) % 56 === 0 ? '#a97e48' : '#4f241e';
      rgCtx.fillRect(x, y, 14, 14);
    }
  }
  const rugAlbedo = configureTexture(rgCanvas, true, maxAnisotropy, 1, 1);

  // 2f. Bathroom Stone Slate Tiles (Albedo + Bump)
  const [btCanvas, btCtx] = makeCanvas(256);
  const [btbCanvas, btbCtx] = makeCanvas(256);
  btCtx.fillStyle = '#3c3e3b';
  btCtx.fillRect(0, 0, 256, 256);
  btbCtx.fillStyle = '#303030';
  btbCtx.fillRect(0, 0, 256, 256);
  const tileN = 4;
  const tileS = 256 / tileN;
  for (let ty = 0; ty < tileN; ty++) {
    for (let tx = 0; tx < tileN; tx++) {
      const x0 = tx * tileS;
      const y0 = ty * tileS;
      const tone = ((tx * 17 + ty * 29) % 22) - 11;
      const warm = (tx + ty) % 3 === 0 ? 8 : 0;
      btCtx.fillStyle = `rgb(${84 + tone + warm}, ${86 + tone + Math.floor(warm * 0.5)}, ${82 + tone})`;
      btCtx.fillRect(x0 + 3, y0 + 3, tileS - 6, tileS - 6);
      btbCtx.fillStyle = `rgb(${155 + tone * 2}, ${155 + tone * 2}, ${155 + tone * 2})`;
      btbCtx.fillRect(x0 + 3, y0 + 3, tileS - 6, tileS - 6);
      for (let s = 0; s < 35; s++) {
        const sx = x0 + 5 + ((s * 19 + tx * 11) % (tileS - 12));
        const sy = y0 + 5 + ((s * 31 + ty * 7) % (tileS - 12));
        btCtx.fillStyle = s % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(20,20,18,0.09)';
        btCtx.fillRect(sx, sy, 4, 3);
      }
    }
  }
  const bathroomTileAlbedo = configureTexture(btCanvas, true, maxAnisotropy, 3, 3);
  const bathroomTileBump = configureTexture(btbCanvas, false, maxAnisotropy, 3, 3);

  // 2g. Watcher's Wall Corkboard with Pinned Photos, Map Scraps & Old Two-Person Photograph
  const [cbCanvas, cbCtx] = makeCanvas(512);
  cbCtx.fillStyle = '#9b744b';
  cbCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4200; i++) {
    const x = (i * 67) % 512;
    const y = (i * 113 + Math.floor(i / 512) * 23) % 512;
    const v = ((i * 19) % 34) - 17;
    cbCtx.fillStyle = `rgb(${152 + v}, ${114 + v}, ${74 + Math.floor(v * 0.7)})`;
    cbCtx.fillRect(x, y, 3, 3);
  }
  cbCtx.save();
  cbCtx.translate(42, 46);
  cbCtx.rotate(-0.06);
  cbCtx.fillStyle = '#eadec2';
  cbCtx.fillRect(0, 0, 188, 155);
  cbCtx.strokeStyle = '#3b2e22';
  cbCtx.lineWidth = 2;
  cbCtx.beginPath();
  cbCtx.moveTo(16, 128);
  cbCtx.quadraticCurveTo(85, 92, 165, 32);
  cbCtx.stroke();
  cbCtx.strokeStyle = '#9b2922';
  cbCtx.beginPath();
  cbCtx.arc(112, 74, 24, 0, Math.PI * 2);
  cbCtx.stroke();
  cbCtx.fillStyle = '#b92b27';
  cbCtx.beginPath();
  cbCtx.arc(92, 10, 6, 0, Math.PI * 2);
  cbCtx.fill();
  cbCtx.restore();

  cbCtx.save();
  cbCtx.translate(278, 52);
  cbCtx.rotate(0.08);
  cbCtx.fillStyle = '#efe9dc';
  cbCtx.fillRect(0, 0, 175, 195);
  cbCtx.fillStyle = '#35493f';
  cbCtx.fillRect(14, 14, 147, 132);
  cbCtx.fillStyle = '#6f8578';
  cbCtx.fillRect(14, 14, 147, 52);
  cbCtx.fillStyle = '#18241d';
  for (let p = 0; p < 5; p++) {
    const px = 28 + p * 28;
    cbCtx.beginPath();
    cbCtx.moveTo(px, 144);
    cbCtx.lineTo(px + 12, 66 + (p % 2) * 14);
    cbCtx.lineTo(px + 24, 144);
    cbCtx.fill();
  }
  cbCtx.fillStyle = '#d1b052';
  cbCtx.beginPath();
  cbCtx.arc(88, 10, 6, 0, Math.PI * 2);
  cbCtx.fill();
  cbCtx.restore();

  cbCtx.save();
  cbCtx.translate(58, 258);
  cbCtx.rotate(0.04);
  cbCtx.fillStyle = '#e8dec6';
  cbCtx.fillRect(0, 0, 185, 205);
  cbCtx.fillStyle = '#5a4a38';
  cbCtx.fillRect(14, 14, 157, 148);
  cbCtx.fillStyle = '#8b7960';
  cbCtx.fillRect(14, 14, 157, 68);
  cbCtx.fillStyle = '#241c14';
  cbCtx.beginPath();
  cbCtx.arc(72, 92, 12, 0, Math.PI * 2);
  cbCtx.arc(112, 97, 11, 0, Math.PI * 2);
  cbCtx.fill();
  cbCtx.fillRect(58, 106, 28, 56);
  cbCtx.fillRect(99, 110, 26, 52);
  cbCtx.fillStyle = '#b92b27';
  cbCtx.beginPath();
  cbCtx.arc(92, 10, 6, 0, Math.PI * 2);
  cbCtx.fill();
  cbCtx.restore();

  cbCtx.save();
  cbCtx.translate(285, 285);
  cbCtx.rotate(-0.05);
  cbCtx.fillStyle = '#f2e8cc';
  cbCtx.fillRect(0, 0, 178, 165);
  cbCtx.strokeStyle = '#534538';
  cbCtx.lineWidth = 2;
  for (let line = 0; line < 7; line++) {
    cbCtx.beginPath();
    cbCtx.moveTo(18, 32 + line * 18);
    cbCtx.lineTo(156 - (line % 3) * 18, 32 + line * 18);
    cbCtx.stroke();
  }
  cbCtx.fillStyle = '#3d6ea8';
  cbCtx.beginPath();
  cbCtx.arc(88, 10, 6, 0, Math.PI * 2);
  cbCtx.fill();
  cbCtx.restore();

  cbCtx.strokeStyle = 'rgba(165, 34, 30, 0.8)';
  cbCtx.lineWidth = 2.2;
  cbCtx.beginPath();
  cbCtx.moveTo(134, 56);
  cbCtx.lineTo(366, 62);
  cbCtx.lineTo(150, 268);
  cbCtx.lineTo(372, 294);
  cbCtx.stroke();
  const corkboardAlbedo = configureTexture(cbCanvas, true, maxAnisotropy, 1, 1, true);

  // 2h. Woven Patchwork Quilt Blanket
  const [qlCanvas, qlCtx] = makeCanvas(256);
  qlCtx.fillStyle = '#5f372d';
  qlCtx.fillRect(0, 0, 256, 256);
  const qPalette = ['#68382c', '#45513f', '#806443', '#543e33'];
  for (let py = 0; py < 4; py++) {
    for (let px = 0; px < 4; px++) {
      qlCtx.fillStyle = qPalette[(px + py * 3) % qPalette.length];
      qlCtx.fillRect(px * 64 + 2, py * 64 + 2, 60, 60);
      qlCtx.strokeStyle = 'rgba(230, 210, 175, 0.2)';
      qlCtx.strokeRect(px * 64 + 6, py * 64 + 6, 52, 52);
    }
  }
  const quiltAlbedo = configureTexture(qlCanvas, true, maxAnisotropy, 1, 1);

  // 2i. Soft Linen Curtain Weave
  const [ctCanvas, ctCtx] = makeCanvas(128);
  ctCtx.fillStyle = '#735d49';
  ctCtx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 8) {
    ctCtx.fillStyle = x % 16 === 0 ? 'rgba(255,244,225,0.08)' : 'rgba(25,18,12,0.12)';
    ctCtx.fillRect(x, 0, 4, 128);
  }
  const curtainAlbedo = configureTexture(ctCanvas, true, maxAnisotropy, 2, 1);

  // 3. Sculpted Tree Bark with Deep Vertical Fissures & Knots
  const [bCanvas, bCtx] = makeCanvas(256);
  const [bbCanvas, bbCtx] = makeCanvas(256);
  bCtx.fillStyle = '#b8aa98';
  bCtx.fillRect(0, 0, 256, 256);
  bbCtx.fillStyle = '#888888';
  bbCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 620; i++) {
    const x = (i * 47) % 256;
    const y = (i * 89) % 256;
    const h = 18 + (i % 34);
    const w = 2 + (i % 4);
    const furrow = i % 3 === 0;
    bCtx.fillStyle = furrow ? '#6d5e4e' : i % 3 === 1 ? '#d4c8b8' : '#968775';
    bCtx.fillRect(x, y, w, h);
    bbCtx.fillStyle = furrow ? '#2e2e2e' : '#c6c6c6';
    bbCtx.fillRect(x, y, w, h);
  }
  const barkAlbedo = configureTexture(bCanvas, true, maxAnisotropy, 2, 3);
  const barkBump = configureTexture(bbCanvas, false, maxAnisotropy, 2, 3);

  // 4. Weathered Fieldstone Masonry (256px Albedo + Bump + Normal + Roughness)
  const stSize = 256;
  const [sCanvas, sCtx] = makeCanvas(stSize);
  const [sbCanvas, sbCtx] = makeCanvas(stSize);
  const [srCanvas, srCtx] = makeCanvas(stSize);
  sCtx.fillStyle = '#383834';
  sCtx.fillRect(0, 0, stSize, stSize);
  sbCtx.fillStyle = '#242424';
  sbCtx.fillRect(0, 0, stSize, stSize);
  srCtx.fillStyle = '#f2f2f2';
  srCtx.fillRect(0, 0, stSize, stSize);

  const stoneRows = 6;
  const stRowH = stSize / stoneRows;
  for (let sr = 0; sr < stoneRows; sr++) {
    let cursorX = -((sr * 23) % 36);
    let colIdx = 0;
    while (cursorX < stSize) {
      const hash = (sr * 53 + colIdx * 97 + 19) & 255;
      const stoneW = 34 + (hash % 22);
      const stoneH = stRowH - 3 - (hash % 3);
      const stoneY = sr * stRowH + 1.5 + ((hash % 3) - 1);
      const warmShift = hash % 3 === 0 ? 10 : hash % 3 === 1 ? -6 : 2;
      const baseV = 104 + (hash % 34);
      const rCol = baseV + warmShift;
      const gCol = baseV + Math.floor(warmShift * 0.5) + (hash % 7 === 0 ? 6 : 0);
      const bCol = baseV - Math.floor(warmShift * 0.6);

      // Fast crisp two-tone beveled fieldstone block
      sCtx.fillStyle = `rgb(${rCol - 18}, ${gCol - 18}, ${bCol - 16})`;
      sCtx.beginPath();
      sCtx.roundRect(cursorX + 1.5, stoneY, stoneW - 3, stoneH, 5);
      sCtx.fill();

      sCtx.fillStyle = `rgb(${rCol + 10}, ${gCol + 10}, ${bCol + 8})`;
      sCtx.beginPath();
      sCtx.roundRect(cursorX + 4, stoneY + 2, stoneW - 8, stoneH - 5, 4);
      sCtx.fill();

      sbCtx.fillStyle = '#7a7a7a';
      sbCtx.beginPath();
      sbCtx.roundRect(cursorX + 1.5, stoneY, stoneW - 3, stoneH, 5);
      sbCtx.fill();
      sbCtx.fillStyle = '#dcdcdc';
      sbCtx.beginPath();
      sbCtx.roundRect(cursorX + 4, stoneY + 2.5, stoneW - 8, stoneH - 6, 4);
      sbCtx.fill();

      const rRough = 175 + (hash % 55);
      srCtx.fillStyle = `rgb(${rRough}, ${rRough}, ${rRough})`;
      srCtx.beginPath();
      srCtx.roundRect(cursorX + 1.5, stoneY, stoneW - 3, stoneH, 5);
      srCtx.fill();

      if (hash % 5 === 0) {
        sCtx.fillStyle = 'rgba(72, 88, 52, 0.34)';
        sCtx.fillRect(cursorX + 4, stoneY + stoneH - 7, stoneW * 0.48, 4);
      }

      cursorX += stoneW;
      colIdx++;
    }
  }

  for (let i = 0; i < 1400; i++) {
    const x = (i * 59) % stSize;
    const y = (i * 97 + Math.floor(i / stSize) * 19) % stSize;
    const sz = 1 + (i % 2);
    sCtx.fillStyle = i % 2 === 0 ? 'rgba(235, 232, 224, 0.09)' : 'rgba(22, 22, 20, 0.14)';
    sCtx.fillRect(x, y, sz, sz);
    sbCtx.fillStyle = i % 2 === 0 ? 'rgba(220,220,220,0.16)' : 'rgba(30,30,30,0.22)';
    sbCtx.fillRect(x, y, sz, sz);
    srCtx.fillStyle = i % 4 === 0 ? 'rgba(130,130,130,0.35)' : 'rgba(235,235,235,0.18)';
    srCtx.fillRect(x, y, sz, sz);
  }

  const stoneAlbedo = configureTexture(sCanvas, true, maxAnisotropy, 2, 2);
  const stoneBump = configureTexture(sbCanvas, false, maxAnisotropy, 2, 2);
  const stoneNormal = heightCanvasToNormalTexture(sbCanvas, 2.8, maxAnisotropy, 2, 2);
  const stoneRoughness = configureTexture(srCanvas, false, maxAnisotropy, 2, 2);

  // 5. Botanical Alpha-Cutout Foliage Textures
  const [lcCanvas, lcCtx] = makeCanvas(256);
  drawBroadLeafCluster(lcCtx, 256);
  const leafClusterAlbedo = configureTexture(lcCanvas, true, maxAnisotropy, 1, 1, true);

  const [lpCanvas, lpCtx] = makeCanvas(256);
  drawPineNeedleCluster(lpCtx, 256);
  const leafPineAlbedo = configureTexture(lpCanvas, true, maxAnisotropy, 1, 1, true);

  const [palmCanvas, palmCtx] = makeCanvas(256);
  drawPalmFrondCluster(palmCtx, 256);
  const leafPalmAlbedo = configureTexture(palmCanvas, true, maxAnisotropy, 1, 1, true);

  // 6. Soft Radial Contact Shadow Disc
  const [cCanvas, cCtx] = makeCanvas(128);
  const grad = cCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.65)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(cCanvas);
  contactShadow.needsUpdate = true;

  return {
    groundAlbedo,
    groundBump,
    woodAlbedo,
    woodBump,
    woodNormal,
    woodRoughness,
    agedWoodAlbedo,
    agedWoodNormal,
    agedWoodRoughness,
    logEndAlbedo,
    logEndNormal,
    interiorFloorAlbedo,
    roofShingleAlbedo,
    roofShingleBump,
    roofShingleNormal,
    roofShingleRoughness,
    rugAlbedo,
    bathroomTileAlbedo,
    bathroomTileBump,
    corkboardAlbedo,
    quiltAlbedo,
    curtainAlbedo,
    barkAlbedo,
    barkBump,
    stoneAlbedo,
    stoneBump,
    stoneNormal,
    stoneRoughness,
    leafClusterAlbedo,
    leafPineAlbedo,
    leafPalmAlbedo,
    contactShadow,
    dispose: () => {
      groundAlbedo.dispose();
      groundBump.dispose();
      woodAlbedo.dispose();
      woodBump.dispose();
      woodNormal.dispose();
      woodRoughness.dispose();
      agedWoodAlbedo.dispose();
      agedWoodNormal.dispose();
      agedWoodRoughness.dispose();
      logEndAlbedo.dispose();
      logEndNormal.dispose();
      interiorFloorAlbedo.dispose();
      roofShingleAlbedo.dispose();
      roofShingleBump.dispose();
      roofShingleNormal.dispose();
      roofShingleRoughness.dispose();
      rugAlbedo.dispose();
      bathroomTileAlbedo.dispose();
      bathroomTileBump.dispose();
      corkboardAlbedo.dispose();
      quiltAlbedo.dispose();
      curtainAlbedo.dispose();
      barkAlbedo.dispose();
      barkBump.dispose();
      stoneAlbedo.dispose();
      stoneBump.dispose();
      stoneNormal.dispose();
      stoneRoughness.dispose();
      leafClusterAlbedo.dispose();
      leafPineAlbedo.dispose();
      leafPalmAlbedo.dispose();
      contactShadow.dispose();
    },
  };
}
