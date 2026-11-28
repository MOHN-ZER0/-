import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { t } from '../game/storyData';
import type { Language, TrailPoint, WorldId } from '../game/types';
import { renderWorldParchmentMap } from '../game/worldMapRenderer';
import { WORLD_DEFS } from '../game/worlds';

interface PaperMapModalProps {
  language: Language;
  worldId: WorldId;
  playerPos: { x: number; z: number; yaw: number };
  cabinPos: { x: number; z: number; shiftCount: number };
  trail: TrailPoint[];
  onClose: () => void;
}

export const PaperMapModal: React.FC<PaperMapModalProps> = ({
  language,
  worldId,
  playerPos,
  cabinPos,
  trail,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isAr = language === 'ar';
  const worldDef = WORLD_DEFS[worldId];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderWorldParchmentMap({
      ctx,
      width: canvas.width,
      height: canvas.height,
      worldId,
      language,
      playerX: playerPos.x,
      playerZ: playerPos.z,
      playerYaw: playerPos.yaw,
      cabinX: cabinPos.x,
      cabinZ: cabinPos.z,
      trail,
      shiftCount: cabinPos.shiftCount,
      centeredOnPlayer: false,
    });
  }, [worldId, language, playerPos, cabinPos, trail]);

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#070908]/80"
    >
      <div className="relative max-w-2xl w-full bg-[#1a1612] border border-[#c9bea6]/30 rounded-lg p-5 shadow-2xl">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#efe3ca]">
              {isAr ? worldDef.titleAr : worldDef.titleEn} —{' '}
              {t(language, 'الخريطة الورقية', 'Parchment Map')}
            </h2>
            <p className="text-xs text-[#bcae93]">
              {isAr ? worldDef.subtitleAr : worldDef.subtitleEn}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(language, 'إغلاق الخريطة', 'Close Map')}
            className="w-9 h-9 flex items-center justify-center rounded-md bg-[#2a231b] text-[#efe3ca] hover:bg-[#3a3025] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <canvas
          ref={canvasRef}
          width={640}
          height={420}
          className="w-full h-auto rounded border border-[#7c6645]/60 block"
        />
      </div>
    </div>
  );
};
