import React, { useRef, useState } from 'react';
import {
  Anchor,
  ArrowDown,
  ArrowUp,
  Fish,
  Hand,
  Map as MapIcon,
  Search,
  Zap,
} from 'lucide-react';
import { t } from '../game/storyData';
import type { FishingHudState, Language } from '../game/types';

interface MobileControlsProps {
  language: Language;
  opacity: number;
  scale: number;
  isCrouching: boolean;
  isSprinting: boolean;
  hasMap: boolean;
  hasFishingRod: boolean;
  holdingMap: boolean;
  holdingRod: boolean;
  mapZoomed: boolean;
  onBoat: boolean;
  fridgePeek?: boolean;
  fishing: FishingHudState;
  interactionPrompt: string | null;
  onMove: (dx: number, dy: number) => void;
  onLook: (deltaYaw: number, deltaPitch: number) => void;
  onJump: () => void;
  onSprintChange: (active: boolean) => void;
  onCrouchToggle: () => void;
  onInteract: () => void;
  onExitFridgePeek?: () => void;
  onToggleMap: () => void;
  onToggleMapZoom: () => void;
  onCastOrReel: () => void;
  onFishingReelChange: (active: boolean) => void;
}

export const MobileControls: React.FC<MobileControlsProps> = ({
  language,
  opacity,
  scale,
  isCrouching,
  isSprinting,
  hasMap,
  hasFishingRod,
  holdingMap,
  holdingRod,
  mapZoomed,
  onBoat,
  fridgePeek = false,
  fishing,
  interactionPrompt,
  onMove,
  onLook,
  onJump,
  onSprintChange,
  onCrouchToggle,
  onInteract,
  onExitFridgePeek,
  onToggleMap,
  onToggleMapZoom,
  onCastOrReel,
  onFishingReelChange,
}) => {
  const isAr = language === 'ar';

  const joystickBaseRef = useRef<HTMLDivElement | null>(null);
  const joyPointerIdRef = useRef<number | null>(null);
  const [thumbOffset, setThumbOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const lookPointerIdRef = useRef<number | null>(null);
  const lastLookPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const updateJoystickFromPointer = (clientX: number, clientY: number) => {
    const base = joystickBaseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxRadius = rect.width * 0.36;

    const rawDx = clientX - cx;
    const rawDy = clientY - cy;
    const dist = Math.hypot(rawDx, rawDy);
    const clampedDist = Math.min(dist, maxRadius);
    const angle = Math.atan2(rawDy, rawDx);

    const clampedX = Math.cos(angle) * clampedDist;
    const clampedY = Math.sin(angle) * clampedDist;

    setThumbOffset({
      x: clampedX / scale,
      y: clampedY / scale,
    });

    const normX = maxRadius > 0 ? clampedX / maxRadius : 0;
    const normY = maxRadius > 0 ? -clampedY / maxRadius : 0;
    onMove(normX, normY);
  };

  const resetJoystick = () => {
    joyPointerIdRef.current = null;
    setThumbOffset({ x: 0, y: 0 });
    onMove(0, 0);
  };

  const handleJoyPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (joyPointerIdRef.current !== null) return;
    joyPointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateJoystickFromPointer(e.clientX, e.clientY);
  };

  const handleJoyPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoystickFromPointer(e.clientX, e.clientY);
  };

  const handleJoyPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resetJoystick();
  };

  const handleLookPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerIdRef.current !== null) return;
    lookPointerIdRef.current = e.pointerId;
    lastLookPosRef.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleLookPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerIdRef.current !== e.pointerId) return;
    const dx = e.clientX - lastLookPosRef.current.x;
    const dy = e.clientY - lastLookPosRef.current.y;
    lastLookPosRef.current = { x: e.clientX, y: e.clientY };
    onLook(dx * 0.0042, dy * 0.0038);
  };

  const handleLookPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerIdRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    lookPointerIdRef.current = null;
  };

  const showFishBtn = hasFishingRod && (holdingRod || onBoat || fishing.active);

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      data-testid="mobile-controls"
      className="fixed inset-0 z-[15] pointer-events-none select-none"
    >
      {/* Fullscreen Touch-Look Drag Zone */}
      <div
        data-testid="mobile-look-pad"
        onPointerDown={handleLookPointerDown}
        onPointerMove={handleLookPointerMove}
        onPointerUp={handleLookPointerUp}
        onPointerCancel={handleLookPointerUp}
        className="fixed inset-0 z-[12] pointer-events-auto touch-none"
      />

      {/* Fixed Bottom-Left Virtual Joystick */}
      <div
        className="fixed bottom-6 left-5 z-[18] pointer-events-auto touch-none"
        style={{
          opacity,
          transform: `scale(${scale})`,
          transformOrigin: 'bottom left',
        }}
      >
        <div
          ref={joystickBaseRef}
          data-testid="mobile-joystick"
          onPointerDown={handleJoyPointerDown}
          onPointerMove={handleJoyPointerMove}
          onPointerUp={handleJoyPointerUp}
          onPointerCancel={handleJoyPointerUp}
          className="relative w-28 h-28 rounded-full border border-[#e8e0cf]/30 flex items-center justify-center touch-none shadow-lg"
          style={{ backgroundColor: 'rgba(13, 17, 14, 0.58)' }}
        >
          <div className="w-16 h-16 rounded-full border border-[#e8e0cf]/15 pointer-events-none" />
          <div
            className="absolute w-11 h-11 rounded-full bg-[#d9a45b]/90 border-2 border-[#f4efe4]/85 shadow-md pointer-events-none transition-transform duration-75"
            style={{
              transform: `translate(${thumbOffset.x}px, ${thumbOffset.y}px)`,
            }}
          />
        </div>
      </div>

      {/* Semi-Transparent Action Cluster (Bottom-Right) */}
      <div
        className="fixed bottom-6 right-5 z-[18] pointer-events-auto flex flex-col items-end gap-2.5 touch-none"
        style={{
          opacity,
          transform: `scale(${scale})`,
          transformOrigin: 'bottom right',
        }}
      >
        {/* Quick Tool Row: Fishing / Map / Zoom */}
        {(hasMap || showFishBtn) && (
          <div className="flex items-center gap-2">
            {showFishBtn && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="mobile-btn-fish"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.blur();
                  if (fishing.stage === 'bite' || fishing.stage === 'reeling') {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    onFishingReelChange(true);
                  } else {
                    onCastOrReel();
                  }
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  onFishingReelChange(false);
                }}
                onPointerCancel={(e) => {
                  e.stopPropagation();
                  onFishingReelChange(false);
                }}
                className={`px-3 h-12 rounded-2xl border flex items-center justify-center gap-1.5 text-[11px] font-semibold transition-transform active:scale-95 touch-none cursor-pointer ${
                  fishing.stage === 'bite' || fishing.stage === 'reeling'
                    ? 'border-[#7be2f5] text-[#07181d] bg-[#52d1a2]'
                    : fishing.active
                      ? 'border-[#7be2f5] text-[#07181d] bg-[#46b8cf]'
                      : 'border-[#e8e0cf]/30 text-[#f0eadc]'
                }`}
                style={
                  fishing.active ? undefined : { backgroundColor: 'rgba(13, 17, 14, 0.56)' }
                }
              >
                <Fish className="w-4 h-4" />
                <span>
                  {fishing.stage === 'bite' || fishing.stage === 'reeling'
                    ? t(language, 'اسحب!', 'Reel!')
                    : fishing.active
                      ? t(language, 'إلغاء', 'Cancel')
                      : t(language, 'رمي', 'Cast')}
                </span>
              </button>
            )}

            {hasMap && holdingMap && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="mobile-btn-map-zoom"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.blur();
                  onToggleMapZoom();
                }}
                className={`w-12 h-12 rounded-2xl border flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-transform active:scale-95 touch-none cursor-pointer ${
                  mapZoomed
                    ? 'border-[#e7b76d] text-[#111512] bg-[#d9a45b]'
                    : 'border-[#e8e0cf]/30 text-[#f0eadc]'
                }`}
                style={mapZoomed ? undefined : { backgroundColor: 'rgba(13, 17, 14, 0.56)' }}
              >
                <Search className="w-4 h-4" />
                <span>{t(language, 'تقريب', 'Zoom')}</span>
              </button>
            )}

            {hasMap && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="mobile-btn-map"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.blur();
                  onToggleMap();
                }}
                className={`w-12 h-12 rounded-2xl border flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-transform active:scale-95 touch-none cursor-pointer ${
                  holdingMap
                    ? 'border-[#e7b76d] text-[#111512] bg-[#d9a45b]'
                    : 'border-[#e8e0cf]/30 text-[#f0eadc]'
                }`}
                style={holdingMap ? undefined : { backgroundColor: 'rgba(13, 17, 14, 0.56)' }}
              >
                <MapIcon className="w-4 h-4" />
                <span>{t(language, 'خريطة', 'Map')}</span>
              </button>
            )}
          </div>
        )}

        {/* Top Action Row: Interact / Disembark & Sprint */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            tabIndex={-1}
            data-testid="mobile-btn-interact"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              onInteract();
            }}
            className={`w-14 h-14 rounded-full border flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-transform active:scale-95 touch-none cursor-pointer ${
              onBoat
                ? 'border-[#7be2f5] text-[#07181d] bg-[#46b8cf]'
                : interactionPrompt
                  ? 'border-[#e7b76d] text-[#111512] bg-[#d9a45b]'
                  : 'border-[#e8e0cf]/30 text-[#f0eadc]'
            }`}
            style={
              onBoat || interactionPrompt
                ? undefined
                : { backgroundColor: 'rgba(13, 17, 14, 0.58)' }
            }
          >
            {onBoat ? <Anchor className="w-4 h-4" /> : <Hand className="w-4 h-4" />}
            <span>
              {onBoat ? t(language, 'نزول', 'Exit') : t(language, 'تفاعل', 'Use')}
            </span>
          </button>

          {fridgePeek && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="mobile-btn-close-fridge"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                onExitFridgePeek?.();
              }}
              className="px-3.5 h-14 rounded-full border border-[#8bd2ec]/70 text-[#09181c] bg-[#6dc6e6] flex items-center justify-center text-xs font-bold transition-transform active:scale-95 touch-none cursor-pointer"
            >
              {t(language, 'إغلاق الثلاجة', 'Close Fridge')}
            </button>
          )}

          {!onBoat && !fridgePeek && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="mobile-btn-sprint"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                e.currentTarget.setPointerCapture(e.pointerId);
                onSprintChange(true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                onSprintChange(false);
              }}
              onPointerCancel={(e) => {
                e.stopPropagation();
                onSprintChange(false);
              }}
              className={`w-14 h-14 rounded-full border flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-transform active:scale-95 touch-none cursor-pointer ${
                isSprinting
                  ? 'border-[#e7b76d] text-[#111512] bg-[#d9a45b]'
                  : 'border-[#e8e0cf]/30 text-[#f0eadc]'
              }`}
              style={
                isSprinting ? undefined : { backgroundColor: 'rgba(13, 17, 14, 0.58)' }
              }
            >
              <Zap className="w-4 h-4" />
              <span>{t(language, 'جري', 'Sprint')}</span>
            </button>
          )}
        </div>

        {/* Bottom Action Row: Crouch & Jump (hidden while seated in boat or peeking in fridge) */}
        {!onBoat && !fridgePeek && (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              tabIndex={-1}
              data-testid="mobile-btn-crouch"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                onCrouchToggle();
              }}
              className={`w-14 h-14 rounded-full border flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-transform active:scale-95 touch-none cursor-pointer ${
                isCrouching
                  ? 'border-[#e7b76d] text-[#111512] bg-[#d9a45b]'
                  : 'border-[#e8e0cf]/30 text-[#f0eadc]'
              }`}
              style={
                isCrouching ? undefined : { backgroundColor: 'rgba(13, 17, 14, 0.58)' }
              }
            >
              <ArrowDown className="w-4 h-4" />
              <span>{t(language, 'انحناء', 'Crouch')}</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="mobile-btn-jump"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                onJump();
              }}
              className="w-16 h-16 rounded-full border border-[#e8e0cf]/40 text-[#f0eadc] active:bg-[#d9a45b] active:text-[#111512] active:scale-95 flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-transform touch-none cursor-pointer"
              style={{ backgroundColor: 'rgba(16, 21, 17, 0.62)' }}
            >
              <ArrowUp className="w-5 h-5" />
              <span>{t(language, 'قفز', 'Jump')}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
