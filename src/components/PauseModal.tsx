import React from 'react';
import { t } from '../game/storyData';
import type { Language } from '../game/types';

interface PauseModalProps {
  language: Language;
  dayCount: number;
  shiftCount: number;
  cluesCount: number;
  onResume: () => void;
  onSave: () => void;
  onOpenSettings: () => void;
  onReturnToTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  language,
  dayCount,
  shiftCount,
  cluesCount,
  onResume,
  onSave,
  onOpenSettings,
  onReturnToTitle,
}) => {
  const isAr = language === 'ar';

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#070908]/80"
    >
      <div className="w-full max-w-sm bg-[#111612] border border-[#c9bea6]/25 rounded-lg p-6 shadow-2xl">
        <h2 className="font-display text-3xl font-semibold text-[#f0eadc] mb-1">
          {t(language, 'توقف مؤقت', 'Paused')}
        </h2>
        <div className="flex items-center gap-2 text-xs text-[#b5ac99] mb-6 font-mono-num">
          <span>
            {t(language, `اليوم ${dayCount}`, `Day ${dayCount}`)}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {t(language, `${shiftCount} انتقالات`, `${shiftCount} shifts`)}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {t(language, `${cluesCount} أدلة`, `${cluesCount} clues`)}
          </span>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 px-4 text-sm font-semibold bg-[#d9a45b] text-[#111512] hover:bg-[#e5b36b] rounded-md cursor-pointer"
          >
            {t(language, 'استئناف اللعب', 'Resume')}
          </button>
          <button
            type="button"
            onClick={onSave}
            className="w-full py-2.5 px-4 text-sm font-medium bg-[#18201a] text-[#e8e0cf] border border-[#c9bea6]/20 hover:bg-[#232d25] rounded-md cursor-pointer"
          >
            {t(language, 'حفظ التقدم يدوياً', 'Save Game')}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full py-2.5 px-4 text-sm font-medium bg-[#18201a] text-[#e8e0cf] border border-[#c9bea6]/20 hover:bg-[#232d25] rounded-md cursor-pointer"
          >
            {t(language, 'الإعدادات', 'Settings')}
          </button>
          <button
            type="button"
            onClick={onReturnToTitle}
            className="w-full py-2.5 px-4 text-sm font-medium bg-[#221918] text-[#e2b6af] border border-[#c9bea6]/15 hover:bg-[#2e211f] rounded-md cursor-pointer"
          >
            {t(language, 'القائمة الرئيسية', 'Main Menu')}
          </button>
        </div>
      </div>
    </div>
  );
};
