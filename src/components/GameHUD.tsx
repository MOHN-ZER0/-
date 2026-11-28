import React from 'react';
import {
  Anchor,
  Backpack,
  BookOpen,
  CheckCircle2,
  Fish,
  Map as MapIcon,
  Pause,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  BIOME_LABELS,
  SEASON_LABELS,
  TIME_PERIOD_LABELS,
  WEATHER_LABELS,
  formatClock,
  t,
} from '../game/storyData';
import type { HudSnapshot, Language } from '../game/types';

interface GameHUDProps {
  hud: HudSnapshot;
  language: Language;
  muted: boolean;
  resolvedControlMode: 'pc' | 'mobile';
  onToggleMap: () => void;
  onToggleMapZoom?: () => void;
  onToggleRod: () => void;
  onOpenNotebook: () => void;
  onOpenInventory: () => void;
  onOpenSettings: () => void;
  onPause: () => void;
  onToggleMute: () => void;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  language,
  muted,
  resolvedControlMode,
  onToggleMap,
  onToggleRod,
  onOpenNotebook,
  onOpenInventory,
  onOpenSettings,
  onPause,
  onToggleMute,
}) => {
  const isAr = language === 'ar';
  const biomeLabel = BIOME_LABELS[hud.biome]?.[language] ?? hud.biome;
  const periodLabel = TIME_PERIOD_LABELS[hud.timePeriod]?.[language] ?? hud.timePeriod;
  const weatherLabel = WEATHER_LABELS[hud.weather]?.[language] ?? hud.weather;
  const seasonLabel = SEASON_LABELS[hud.season]?.[language] ?? hud.season;

  const showStaminaBar =
    hud.stamina < 99 || hud.isSprinting || hud.isExhausted || hud.isCrouching;
  const barColor = hud.isExhausted
    ? '#cf5842'
    : hud.breathingState === 'panting'
      ? '#dfa04a'
      : '#c99b56';

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-20 pointer-events-none select-none"
    >
      {/* Eyelid / Waking & Sleeping Transition Vignette */}
      {hud.eyelidClose > 0.01 && (
        <div
          className="fixed inset-0 bg-[#050605] transition-opacity duration-100 pointer-events-none"
          style={{ opacity: Math.min(1, hud.eyelidClose) }}
        />
      )}

      {/* Top Row: Atmosphere + Active Objective Readout & Compact Utility Icons */}
      <div className="flex items-start justify-between gap-2 p-2.5 sm:p-4 md:p-6">
        <div className="flex flex-col gap-1.5 min-w-0 max-w-[66vw] sm:max-w-sm">
          <div
            className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-[11px] sm:text-xs text-[#e8e0cf] border border-[#c9bea6]/15"
            style={{ backgroundColor: 'rgba(13, 17, 14, 0.76)' }}
          >
            <div className="flex items-center gap-1.5 sm:gap-2 font-medium whitespace-nowrap">
              <span className="font-mono-num text-[#d9a45b] text-xs sm:text-sm">
                {formatClock(hud.timeOfDay)}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {t(language, `اليوم ${hud.dayCount}`, `Day ${hud.dayCount}`)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{periodLabel}</span>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] text-[#bdb39f] mt-0.5 truncate">
              <span className="text-[#dfd1b5] font-medium">{hud.worldTitle}</span>
              <span aria-hidden="true">·</span>
              <span>{biomeLabel}</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="hidden sm:inline">{weatherLabel}</span>
              <span aria-hidden="true" className="hidden md:inline">·</span>
              <span className="hidden md:inline">{seasonLabel}</span>
            </div>
            {hud.objectiveSummary && (
              <div
                data-testid="hud-objective"
                className={`mt-1 pt-1 border-t border-[#c9bea6]/12 flex items-center gap-1.5 text-[10px] sm:text-[11px] leading-snug ${
                  hud.objectiveCompleted ? 'text-[#7cd99b]' : 'text-[#e3c38a]'
                }`}
              >
                {hud.objectiveCompleted && (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#7cd99b]" />
                )}
                <span className="truncate">{hud.objectiveSummary}</span>
              </div>
            )}
          </div>

          {resolvedControlMode === 'mobile' && showStaminaBar && (
            <div
              data-testid="stamina-hud"
              className="px-3 py-1.5 rounded-lg border border-[#c9bea6]/15 w-fit min-w-[146px]"
              style={{ backgroundColor: 'rgba(13, 17, 14, 0.74)' }}
            >
              <div className="flex items-center justify-between text-[11px] text-[#bdb39f] mb-1">
                <span>
                  {hud.isExhausted
                    ? t(language, 'منهك', 'Exhausted')
                    : t(language, 'اللياقة', 'Stamina')}
                </span>
                <span className="font-mono-num">{hud.stamina}%</span>
              </div>
              <div className="w-32 h-1.5 bg-[#252c27] rounded-full overflow-hidden">
                <div
                  className="h-full transition-all duration-150 rounded-full"
                  style={{ width: `${hud.stamina}%`, backgroundColor: barColor }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Compact Top-Right Utility Buttons */}
        <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto shrink-0">
          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-btn-notebook"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenNotebook();
            }}
            aria-label={t(language, 'دفتر المراقب', 'Open Leather Notebook')}
            title={`${t(language, 'دفتر المراقب', 'Notebook')} (J)`}
            className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-lg bg-[#0f1411]/80 border border-[#c9bea6]/20 text-[#e8e0cf] hover:bg-[#1d251f] transition-colors cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>

          {hud.hasFishingRod && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-btn-rod"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleRod();
              }}
              aria-label={t(language, 'صنارة الصيد', 'Toggle Fishing Rod')}
              title={`${t(language, 'صنارة الصيد', 'Fishing Rod')} (G)`}
              className={`w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                hud.holdingRod
                  ? 'bg-[#46b8cf] border-[#7be2f5] text-[#09181c]'
                  : 'bg-[#0f1411]/80 border-[#c9bea6]/20 text-[#e8e0cf] hover:bg-[#1d251f]'
              }`}
            >
              <Fish className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          )}

          {hud.hasMap && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-btn-map"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMap();
              }}
              aria-label={t(language, 'إظهار أو إخفاء الخريطة', 'Toggle Handheld Map')}
              title={`${t(language, 'الخريطة اليدوية', 'Handheld Map')} (M)`}
              className={`w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                hud.holdingMap
                  ? 'bg-[#d9a45b] border-[#e7b76d] text-[#111512]'
                  : 'bg-[#0f1411]/80 border-[#c9bea6]/20 text-[#e8e0cf] hover:bg-[#1d251f]'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-btn-inventory"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenInventory();
            }}
            aria-label={t(language, 'الحقيبة', 'Open Inventory')}
            title={`${t(language, 'الحقيبة', 'Inventory')} (Tab)`}
            className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-lg bg-[#0f1411]/80 border border-[#c9bea6]/20 text-[#e8e0cf] hover:bg-[#1d251f] transition-colors cursor-pointer"
          >
            <Backpack className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={t(language, 'كتم الصوت', 'Toggle Mute')}
            className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-lg bg-[#0f1411]/80 border border-[#c9bea6]/20 text-[#e8e0cf] hover:bg-[#1d251f] transition-colors cursor-pointer"
          >
            {muted ? (
              <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenSettings();
            }}
            aria-label={t(language, 'الإعدادات', 'Settings')}
            className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-lg bg-[#0f1411]/80 border border-[#c9bea6]/20 text-[#e8e0cf] hover:bg-[#1d251f] transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label={t(language, 'إيقاف مؤقت', 'Pause')}
            title={`${t(language, 'إيقاف مؤقت', 'Pause')} (Esc)`}
            className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-lg bg-[#0f1411]/80 border border-[#c9bea6]/20 text-[#e8e0cf] hover:bg-[#1d251f] transition-colors cursor-pointer"
          >
            <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
        </div>
      </div>

      {/* Center Reticle & Refined Interaction Prompt */}
      {(hud.phase === 'exploring' ||
        hud.phase === 'boating' ||
        hud.phase === 'fridge_peek') && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center pointer-events-none">
          <div
            className={`w-1.5 h-1.5 rounded-full transition-transform duration-150 ${
              hud.interactionPrompt
                ? 'bg-[#e7b76d] scale-150 shadow-[0_0_8px_rgba(231,183,109,0.65)]'
                : 'bg-[#f4efe4]/65'
            }`}
          />
          {hud.interactionPrompt && (
            <div
              data-testid="interaction-prompt"
              className="mt-4 px-3.5 py-2 rounded-lg text-xs font-medium text-[#f4efe4] border border-[#d9a45b]/45 flex items-center gap-2 whitespace-nowrap shadow-xl"
              style={{ backgroundColor: 'rgba(13, 17, 14, 0.88)' }}
            >
              <span className="font-mono-num text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#d9a45b] text-[#111512]">
                {hud.interactionKey}
              </span>
              {hud.interactionVerb && (
                <span className="text-[#d9a45b]">{hud.interactionVerb}</span>
              )}
              <span className="text-[#f4efe4]">{hud.interactionPrompt}</span>
            </div>
          )}
        </div>
      )}

      {/* Fishing Minigame Tension & Reel HUD */}
      {hud.fishing.active && (
        <div
          data-testid="fishing-hud"
          className="fixed left-1/2 top-[60%] -translate-x-1/2 w-[260px] sm:w-[300px] px-4 py-3 rounded-xl border border-[#7be2f5]/40 text-[#eef8fb] shadow-xl pointer-events-none"
          style={{ backgroundColor: 'rgba(10, 22, 27, 0.88)' }}
        >
          <div className="flex items-center justify-between text-xs font-semibold mb-2">
            <span className="flex items-center gap-1.5 text-[#7be2f5]">
              <Fish className="w-4 h-4" />
              {hud.fishing.statusText}
            </span>
            {hud.fishing.nearVortex && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#184854] text-[#9deeff]">
                {t(language, 'نطاق الدوامة', 'Vortex Zone')}
              </span>
            )}
          </div>

          {(hud.fishing.stage === 'bite' || hud.fishing.stage === 'reeling') && (
            <div className="space-y-2">
              <div>
                <div className="flex justify-between text-[10px] text-[#b4d6e0] mb-0.5">
                  <span>{t(language, 'تقدم السحب', 'Reel Progress')}</span>
                  <span className="font-mono-num">{hud.fishing.reelProgress}%</span>
                </div>
                <div className="h-2 rounded-full bg-[#173038] overflow-hidden">
                  <div
                    className="h-full bg-[#52d1a2] transition-all duration-75"
                    style={{ width: `${hud.fishing.reelProgress}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[10px] text-[#b4d6e0] mb-0.5">
                  <span>{t(language, 'شد الخيط', 'Line Tension')}</span>
                  <span className="font-mono-num">{hud.fishing.tension}%</span>
                </div>
                <div className="h-2 rounded-full bg-[#173038] overflow-hidden">
                  <div
                    className="h-full transition-all duration-75"
                    style={{
                      width: `${hud.fishing.tension}%`,
                      backgroundColor: hud.fishing.tension > 78 ? '#e05846' : '#e6b25c',
                    }}
                  />
                </div>
              </div>

              {resolvedControlMode === 'pc' && (
                <div className="text-[10px] text-center text-[#9fd3e0] pt-0.5">
                  {t(
                    language,
                    'اضغط باستمرار Space أو F للسحب',
                    'Hold Space or F to reel in',
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Atmospheric Narrative / Discovery Notification */}
      {hud.notificationText && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-md px-4 py-2 rounded-lg text-xs sm:text-sm text-center text-[#f4efe4] border border-[#c9bea6]/25 shadow-lg pointer-events-none ${
            resolvedControlMode === 'mobile' ? 'top-20 sm:top-auto sm:bottom-24' : 'bottom-24'
          }`}
          style={{ backgroundColor: 'rgba(14, 18, 15, 0.88)' }}
        >
          {hud.notificationText}
        </div>
      )}

      {/* Boat Rowing Helper Badge (PC) */}
      {resolvedControlMode === 'pc' && hud.onBoat && !hud.fishing.active && (
        <div
          data-testid="boat-hud-hint"
          className="fixed bottom-5 right-5 z-20 pointer-events-none flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#7be2f5]/35 text-[11px] text-[#e8f6fa]"
          style={{ backgroundColor: 'rgba(10, 22, 27, 0.84)' }}
        >
          <Anchor className="w-3.5 h-3.5 text-[#7be2f5]" />
          <span>
            {hud.hasFishingRod
              ? t(
                  language,
                  'W/S/A/D: تجديف · G: صيد · E: نزول',
                  'W/S/A/D: Row · G: Fish · E: Disembark',
                )
              : t(language, 'W/S/A/D: تجديف · E: نزول', 'W/S/A/D: Row · E: Disembark')}
          </span>
        </div>
      )}

      {/* Fridge Peek Helper Badge (PC) */}
      {resolvedControlMode === 'pc' && hud.phase === 'fridge_peek' && (
        <div
          data-testid="fridge-peek-hint"
          className="fixed bottom-5 right-5 z-20 pointer-events-none flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#8bd2ec]/40 text-[11px] text-[#e8f6fa]"
          style={{ backgroundColor: 'rgba(10, 22, 27, 0.86)' }}
        >
          <span>
            {t(
              language,
              'E: استخدام محتوى الرف · Shift: إغلاق الثلاجة والخروج',
              'E: Use Shelf Item · Shift: Close Fridge & Step Back',
            )}
          </span>
        </div>
      )}

      {/* Handheld Map Subtle Helper Badge (PC only) */}
      {resolvedControlMode === 'pc' && hud.holdingMap && !hud.onBoat && (
        <div
          data-testid="handheld-map-hint"
          className="fixed bottom-5 right-5 z-20 pointer-events-none flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#d9a45b]/30 text-[11px] text-[#e8e0cf]"
          style={{ backgroundColor: 'rgba(13, 17, 14, 0.82)' }}
        >
          <span>
            {t(
              language,
              'M: طيّ الخريطة · F: تقريب / إبعاد',
              'M: Stow Map · F: Zoom In / Out',
            )}
          </span>
        </div>
      )}

      {/* PC Stamina & Crouch Status */}
      {resolvedControlMode === 'pc' && showStaminaBar && (
        <div
          data-testid="stamina-hud"
          className="fixed bottom-5 left-5 px-3.5 py-2 rounded-lg border border-[#c9bea6]/20 min-w-[158px] pointer-events-none"
          style={{ backgroundColor: 'rgba(13, 17, 14, 0.78)' }}
        >
          <div className="flex items-center justify-between text-[11px] text-[#bdb39f] mb-1.5">
            <span>
              {hud.isExhausted
                ? t(language, 'منهك — التقط أنفاسك', 'Exhausted — Catch Breath')
                : hud.breathingState === 'panting'
                  ? t(language, 'تنفس سريع', 'Heavy Breathing')
                  : t(language, 'اللياقة', 'Stamina')}
            </span>
            <span className="font-mono-num text-[#e8e0cf]">{hud.stamina}%</span>
          </div>
          <div className="w-36 h-1.5 bg-[#252c27] rounded-full overflow-hidden">
            <div
              className="h-full transition-all duration-150 rounded-full"
              style={{ width: `${hud.stamina}%`, backgroundColor: barColor }}
            />
          </div>
          {hud.isCrouching && (
            <div className="text-[11px] text-[#d9a45b] mt-1">
              {t(language, 'وضع الانحناء', 'Crouching')}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
