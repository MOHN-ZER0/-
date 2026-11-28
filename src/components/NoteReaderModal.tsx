import React from 'react';
import { X } from 'lucide-react';
import { STORY_NOTES, t } from '../game/storyData';
import type { Language } from '../game/types';

interface NoteReaderModalProps {
  language: Language;
  noteId: string;
  onClose: () => void;
}

export const NoteReaderModal: React.FC<NoteReaderModalProps> = ({
  language,
  noteId,
  onClose,
}) => {
  const note = STORY_NOTES[noteId];
  const isAr = language === 'ar';

  if (!note) return null;

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#070908]/82"
    >
      <div className="max-w-lg w-full bg-[#dfd0b1] text-[#281c10] rounded-lg p-7 shadow-2xl border-2 border-[#7e6440]">
        <div className="flex items-start justify-between gap-4 border-b border-[#856b46]/35 pb-3 mb-4">
          <h2 className="font-display text-2xl font-bold">
            {isAr ? note.titleAr : note.titleEn}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(language, 'إغلاق الرسالة', 'Close Note')}
            className="w-8 h-8 flex items-center justify-center rounded bg-[#cdb991] hover:bg-[#bfa77b] text-[#281c10] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="font-display text-lg leading-relaxed whitespace-pre-line mb-6">
          {isAr ? note.bodyAr : note.bodyEn}
        </p>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs font-semibold bg-[#322314] text-[#f3e8d2] rounded hover:bg-[#46311d] cursor-pointer"
          >
            {t(language, 'طيّ الورقة', 'Fold Paper')}
          </button>
        </div>
      </div>
    </div>
  );
};
