import React from 'react';
import { t } from '../game/storyData';
import type { Language } from '../game/types';

interface TitleScreenProps {
  language: Language;
  hasSave: boolean;
  onNewGame: () => void;
  onContinue: () => void;
  onOpenSettings: () => void;
  onToggleLanguage: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  language,
  hasSave,
  onNewGame,
  onContinue,
  onOpenSettings,
  onToggleLanguage,
}) => {
  const isAr = language === 'ar';

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-12 pointer-events-none"
      style={{
        background: isAr
          ? 'linear-gradient(270deg, rgba(10,13,11,0.86) 0%, rgba(10,13,11,0.52) 48%, rgba(10,13,11,0.14) 100%)'
          : 'linear-gradient(90deg, rgba(10,13,11,0.86) 0%, rgba(10,13,11,0.52) 48%, rgba(10,13,11,0.14) 100%)',
      }}
    >
      {/* Top language toggle */}
      <div className="flex justify-end pointer-events-auto">
        <button
          type="button"
          onClick={onToggleLanguage}
          aria-label={isAr ? 'Switch to English' : 'التبديل إلى العربية'}
          className="px-3.5 py-2 text-xs font-medium tracking-wide text-[#e8e0cf] bg-[#141915]/85 border border-[#c9bea6]/25 rounded-md hover:bg-[#1e2620] transition-colors cursor-pointer"
        >
          {isAr ? 'EN' : 'عربي'}
        </button>
      </div>

      {/* Main Title Lockup & <= 3 Primary Actions anchored in calm negative space */}
      <div className="max-w-lg pointer-events-auto my-auto">
        <div className="flex items-center gap-4 mb-4">
          {/* Bespoke SVG Title Emblem (Cabin Silhouette + Compass Needle) */}
          <svg
            viewBox="0 0 116 64"
            className="w-28 h-14 text-[#e2d4b7] shrink-0"
            aria-hidden="true"
          >
            <path
              d="M8 46 L36 22 L64 46 M17 46 V58 H55 V46 M32 58 V41 H40 V58"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <line
              x1="4"
              y1="58"
              x2="112"
              y2="58"
              stroke="currentColor"
              strokeOpacity="0.35"
              strokeWidth="1"
            />
            <circle
              cx="90"
              cy="36"
              r="14"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.65"
              strokeWidth="1.4"
            />
            <path
              d="M90 18 L93.5 36 L90 54 L86.5 36 Z"
              fill="#d9a45b"
              fillOpacity="0.9"
            />
          </svg>
          <span className="font-display text-xs tracking-[0.28em] uppercase text-[#d9a45b]/90">
            The Shifting Cabin
          </span>
        </div>

        <h1 className="font-display text-4xl md:text-6xl font-semibold tracking-tight text-[#f4efe4] mb-3 leading-tight">
          {t(language, 'الكوخ المتنقل', 'The Shifting Cabin')}
        </h1>

        <p className="text-sm md:text-base text-[#cfc6b4] mb-8 max-w-md leading-relaxed">
          {t(
            language,
            'تستيقظ في أرض برية مجهولة بلا ذاكرة. استكشف العالم، واكتشف لماذا يغيّر الكوخ مكانه في كل مرة تنام فيها.',
            'Wake in an uncharted wilderness with no memory. Explore the living valley and uncover why the wooden cabin shifts across the world each time you sleep.',
          )}
        </p>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          {hasSave && (
            <button
              type="button"
              onClick={onContinue}
              className="px-6 py-3 text-sm font-semibold text-[#111512] bg-[#d9a45b] hover:bg-[#e4b36d] rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              {t(language, 'متابعة الرحلة', 'Continue')}
            </button>
          )}

          <button
            type="button"
            data-start="true"
            onClick={onNewGame}
            className={`px-6 py-3 text-sm font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              hasSave
                ? 'text-[#f0eadc] bg-[#1a211c]/90 border border-[#c9bea6]/30 hover:bg-[#252f28]'
                : 'text-[#111512] bg-[#d9a45b] hover:bg-[#e4b36d]'
            }`}
          >
            {t(language, 'لعبة جديدة', 'New Game')}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="px-5 py-3 text-sm font-medium text-[#e2d9c8] bg-[#131814]/80 border border-[#c9bea6]/20 hover:bg-[#1e2620] rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            {t(language, 'الإعدادات والتحكم', 'Settings & Controls')}
          </button>
        </div>
      </div>

      {/* Single flat borderless control hint line */}
      <div className="text-xs text-[#bdb39f]/85 tracking-wide pointer-events-none">
        {t(
          language,
          'WASD للحركة · Shift للجري · Space للقفز · C للانحناء · E للتفاعل · Tab الحقيبة · M الخريطة · Esc إيقاف',
          'WASD Move · Shift Sprint · Space Jump · C Crouch · E Interact · Tab Inventory · M Map · Esc Pause',
        )}
      </div>
    </div>
  );
};
