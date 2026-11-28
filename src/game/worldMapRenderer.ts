import type { Language, TrailPoint, WorldId } from './types';
import { FIRST_MAP_POS, GIANT_TREE_POS, INITIAL_CABIN_POS, SPAWN_POS } from './worldGen';
import { WORLD_DEFS } from './worlds';

export interface WorldMapRenderParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  worldId: WorldId;
  language: Language;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  cabinX: number;
  cabinZ: number;
  trail: TrailPoint[];
  shiftCount: number;
  centeredOnPlayer: boolean;
}

export function renderWorldParchmentMap(params: WorldMapRenderParams): void {
  const {
    ctx,
    width: w,
    height: h,
    worldId,
    language,
    playerX,
    playerZ,
    playerYaw,
    cabinX,
    cabinZ,
    trail,
    shiftCount,
    centeredOnPlayer,
  } = params;
  const isAr = language === 'ar';

  // 1. Aged parchment base
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 36, w * 0.5, h * 0.5, w * 0.72);
  grad.addColorStop(0, '#e8d8b5');
  grad.addColorStop(0.75, '#d2bc91');
  grad.addColorStop(1, '#ae9063');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle parchment folds & foxing spots
  ctx.strokeStyle = 'rgba(72, 48, 25, 0.24)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.lineWidth = 1;
  ctx.strokeRect(16, 16, w - 32, h - 32);

  for (let i = 0; i < 32; i++) {
    ctx.fillStyle = 'rgba(92, 62, 32, 0.07)';
    ctx.beginPath();
    ctx.arc((i * 137) % w, (i * 89) % h, 2 + (i % 5), 0, Math.PI * 2);
    ctx.fill();
  }

  const def = WORLD_DEFS[worldId];
  const scale = centeredOnPlayer ? 0.9 : worldId === 'plains_origin' ? 1.1 : 1.75;
  const anchorX = centeredOnPlayer ? playerX : worldId === 'plains_origin' ? 95 : 22;
  const anchorZ = centeredOnPlayer ? playerZ : worldId === 'plains_origin' ? -95 : -18;

  const toPx = (wx: number, wz: number) => ({
    x: w * 0.5 + (wx - anchorX) * scale,
    y: h * 0.5 + (wz - anchorZ) * scale,
  });

  // 2. World-specific geographical ink sketches
  if (worldId === 'vortex_island') {
    // Ocean tint outside island coastline
    ctx.fillStyle = 'rgba(42, 92, 114, 0.26)';
    ctx.fillRect(16, 16, w - 32, h - 32);

    const islandCenter = toPx(4, -4);
    ctx.fillStyle = '#dfd0ab';
    ctx.strokeStyle = '#5c482d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(islandCenter.x, islandCenter.y, 56 * scale, 52 * scale, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Giant Swirling Vortex icon
    const vPt = toPx(
      def.layout.vortexOffset?.x ?? 92,
      def.layout.vortexOffset?.z ?? -96,
    );
    ctx.strokeStyle = '#18506b';
    ctx.lineWidth = 2;
    for (let s = 1; s <= 3; s++) {
      ctx.beginPath();
      ctx.arc(vPt.x, vPt.y, s * 8 * (centeredOnPlayer ? 0.85 : 1), s * 0.5, Math.PI * 1.65 + s * 0.5);
      ctx.stroke();
    }
    drawInkLabel(ctx, vPt.x, vPt.y + 22, isAr ? 'الدوامة' : 'Vortex', '#123e54');

    // Timber Dock marker
    const dPt = toPx(def.layout.dockOffset?.x ?? 34, def.layout.dockOffset?.z ?? -36);
    ctx.fillStyle = '#5a3a1e';
    ctx.fillRect(dPt.x - 5, dPt.y - 3, 10, 6);
    drawInkLabel(ctx, dPt.x, dPt.y - 8, isAr ? 'الرصيف والقارب' : 'Dock & Boat', '#4a2e16');
  } else if (worldId === 'frozen_valley') {
    const lakePt = toPx(-24, -28);
    ctx.fillStyle = 'rgba(130, 178, 206, 0.45)';
    ctx.strokeStyle = '#4e6f85';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(lakePt.x, lakePt.y, 26 * scale, 20 * scale, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const cavePt = toPx(
      def.layout.primaryLandmarkOffset?.x ?? -58,
      def.layout.primaryLandmarkOffset?.z ?? -66,
    );
    ctx.fillStyle = '#255c78';
    ctx.beginPath();
    ctx.arc(cavePt.x, cavePt.y, 7, 0, Math.PI * 2);
    ctx.fill();
    drawInkLabel(ctx, cavePt.x, cavePt.y - 10, isAr ? 'كهف الجليد' : 'Ice Cave', '#1c4459');
  } else if (worldId === 'forgotten_forest') {
    for (const [idx, sPos] of (def.layout.secondaryLandmarkOffsets ?? []).entries()) {
      const p = toPx(sPos.x, sPos.z);
      ctx.fillStyle = '#6f4c23';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fill();
      drawInkLabel(ctx, p.x, p.y - 8, isAr ? `شظية ${idx + 1}` : `Shard ${idx + 1}`, '#4e3315');
    }
    const shr = toPx(
      def.layout.primaryLandmarkOffset?.x ?? 64,
      def.layout.primaryLandmarkOffset?.z ?? 54,
    );
    ctx.strokeStyle = '#472a18';
    ctx.lineWidth = 2;
    ctx.strokeRect(shr.x - 7, shr.y - 7, 14, 14);
    drawInkLabel(ctx, shr.x, shr.y - 11, isAr ? 'المزار' : 'Shrine', '#3b2112');
  } else if (worldId === 'desert_silence') {
    const oasis = toPx(
      def.layout.primaryLandmarkOffset?.x ?? -72,
      def.layout.primaryLandmarkOffset?.z ?? 48,
    );
    ctx.fillStyle = 'rgba(54, 134, 142, 0.5)';
    ctx.beginPath();
    ctx.ellipse(oasis.x, oasis.y, 16, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    drawInkLabel(ctx, oasis.x, oasis.y - 14, isAr ? 'الواحة المخفية' : 'Hidden Oasis', '#225259');
  } else if (worldId === 'sunken_coast') {
    ctx.fillStyle = 'rgba(42, 82, 102, 0.24)';
    ctx.fillRect(16, 16, w - 32, h - 32);
    const tower = toPx(
      def.layout.primaryLandmarkOffset?.x ?? 78,
      def.layout.primaryLandmarkOffset?.z ?? 74,
    );
    ctx.fillStyle = '#3b4a52';
    ctx.beginPath();
    ctx.arc(tower.x, tower.y, 7, 0, Math.PI * 2);
    ctx.fill();
    drawInkLabel(ctx, tower.x, tower.y - 10, isAr ? 'البرج الغارق' : 'Sunken Tower', '#223038');
  } else if (worldId === 'endless_meadow') {
    for (const [idx, mPos] of (def.layout.secondaryLandmarkOffsets ?? []).entries()) {
      const mp = toPx(mPos.x, mPos.z);
      ctx.fillStyle = '#2d634a';
      ctx.beginPath();
      ctx.moveTo(mp.x, mp.y - 9);
      ctx.lineTo(mp.x + 6, mp.y + 5);
      ctx.lineTo(mp.x - 6, mp.y + 5);
      ctx.closePath();
      ctx.fill();
      drawInkLabel(ctx, mp.x, mp.y - 12, isAr ? `عمود ${idx + 1}` : `Monolith ${idx + 1}`, '#1d4734');
    }
  } else {
    // plains_origin classic trails & oak
    const pSpawn = toPx(SPAWN_POS.x, SPAWN_POS.z);
    const pMap = toPx(FIRST_MAP_POS.x, FIRST_MAP_POS.z);
    const pTree = toPx(GIANT_TREE_POS.x, GIANT_TREE_POS.z);
    const pInit = toPx(INITIAL_CABIN_POS.x, INITIAL_CABIN_POS.z);

    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = 'rgba(84, 51, 24, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(pSpawn.x, pSpawn.y);
    ctx.lineTo(pMap.x, pMap.y);
    ctx.lineTo(pTree.x, pTree.y);
    ctx.lineTo(pInit.x, pInit.y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#3b2816';
    ctx.beginPath();
    ctx.arc(pSpawn.x, pSpawn.y, 4, 0, Math.PI * 2);
    ctx.fill();
    drawInkLabel(ctx, pSpawn.x, pSpawn.y - 7, isAr ? 'البداية' : 'Start', '#3b2816');

    ctx.strokeStyle = '#2c4223';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(pTree.x, pTree.y, 6, 0, Math.PI * 2);
    ctx.stroke();
    drawInkLabel(ctx, pTree.x, pTree.y - 9, isAr ? 'الشجرة العتيقة' : 'Ancient Oak', '#2c4223');
  }

  // 3. Player charcoal exploration trail
  if (trail.length > 1) {
    ctx.strokeStyle = 'rgba(138, 42, 32, 0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    trail.forEach((pt, idx) => {
      const m = toPx(pt.x, pt.z);
      if (idx === 0) ctx.moveTo(m.x, m.y);
      else ctx.lineTo(m.x, m.y);
    });
    ctx.stroke();
  }

  // 4. Cabin Marker
  const rawCab = toPx(cabinX, cabinZ);
  const pad = 28;
  const cabX = Math.max(pad, Math.min(w - pad, rawCab.x));
  const cabY = Math.max(pad, Math.min(h - pad, rawCab.y));
  ctx.fillStyle = '#5e2c1c';
  ctx.beginPath();
  ctx.moveTo(cabX, cabY - 11);
  ctx.lineTo(cabX + 10, cabY);
  ctx.lineTo(cabX + 7, cabY);
  ctx.lineTo(cabX + 7, cabY + 9);
  ctx.lineTo(cabX - 7, cabY + 9);
  ctx.lineTo(cabX - 7, cabY);
  ctx.lineTo(cabX - 10, cabY);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#2d180e';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  drawInkLabel(ctx, cabX, cabY + 21, shiftCount > 0 ? (isAr ? 'الكوخ' : 'Cabin') : (isAr ? 'الكوخ' : 'Cabin'), '#3c2414');

  // 5. Compass Rose
  ctx.save();
  ctx.translate(w - 46, 48);
  ctx.strokeStyle = '#4a311d';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, 17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#7a2518';
  ctx.font = 'bold 11px serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', 0, -21);
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(4, 3);
  ctx.lineTo(0, 0);
  ctx.lineTo(-4, 3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 6. Player Heading Arrow
  const rawP = toPx(playerX, playerZ);
  const px = Math.max(22, Math.min(w - 22, rawP.x));
  const py = Math.max(22, Math.min(h - 22, rawP.y));
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-playerYaw);
  ctx.fillStyle = '#1b4731';
  ctx.strokeStyle = '#f8efd8';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(8, 8);
  ctx.lineTo(0, 4);
  ctx.lineTo(-8, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawInkLabel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  color: string,
): void {
  ctx.save();
  ctx.font = '600 12px serif';
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.fillText(text, x, y);
  ctx.restore();
}
