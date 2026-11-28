import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Circle,
  Lock,
  Pause,
  Play,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { t } from '../game/storyData';
import type {
  AudioSettings,
  FridgeState,
  Language,
  WorldId,
  WorldQuestProgress,
} from '../game/types';
import {
  ArabicNotebookNarrator,
  type VoiceNarratorState,
} from '../game/voiceNarrator';
import {
  WORLD_DEFS,
  WORLD_ORDER,
  getWorldObjectiveStatus,
  type WorldDefinition,
} from '../game/worlds';

interface NotebookModalProps {
  language: Language;
  currentWorldId: WorldId;
  unlockedWorlds: WorldId[];
  completedWorlds: WorldId[];
  readNotebookPages: string[];
  questProgress: WorldQuestProgress;
  fridge: FridgeState;
  audioSettings: AudioSettings;
  narrator: ArabicNotebookNarrator;
  onMarkPageRead: (pageId: string) => void;
  onRevealTruth: () => void;
  onClose: () => void;
}

const ChapterSketch: React.FC<{ sketchType: WorldDefinition['sketchType'] }> = ({
  sketchType,
}) => {
  const stroke = '#3b2816';
  switch (sketchType) {
    case 'plains_cabin':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-28" aria-hidden="true">
          <path d="M12 88 Q60 72 110 84 T170 78" fill="none" stroke={stroke} strokeWidth="1.8" />
          <rect x="64" y="48" width="52" height="34" fill="none" stroke={stroke} strokeWidth="2" />
          <path d="M56 48 L90 22 L124 48" fill="none" stroke={stroke} strokeWidth="2.2" />
          <rect x="84" y="62" width="12" height="20" fill="none" stroke={stroke} strokeWidth="1.6" />
          <path d="M104 28 V18 H112 V34" fill="none" stroke={stroke} strokeWidth="1.6" />
        </svg>
      );
    case 'vortex_island':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-28" aria-hidden="true">
          <path d="M14 70 Q50 56 84 68" fill="none" stroke={stroke} strokeWidth="2" />
          <path d="M102 62 C136 56 154 78 128 88 C108 94 94 78 112 72 C122 68 132 76 122 81" fill="none" stroke="#1f5d6b" strokeWidth="2.2" />
          <path d="M46 78 L66 78 L62 86 L50 86 Z" fill="none" stroke={stroke} strokeWidth="1.6" />
          <path d="M120 44 Q134 38 144 46" fill="none" stroke="#1f5d6b" strokeWidth="1.8" />
          <circle cx="136" cy="44" r="1.8" fill="#1f5d6b" />
        </svg>
      );
    case 'frozen_cave':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-28" aria-hidden="true">
          <path d="M18 88 L56 26 L90 54 L126 22 L164 88 Z" fill="none" stroke={stroke} strokeWidth="1.8" />
          <path d="M72 88 Q90 48 108 88" fill="none" stroke="#2c5f8a" strokeWidth="2" />
          <polygon points="90,56 97,70 90,82 83,70" fill="rgba(68,148,210,0.28)" stroke="#2c5f8a" strokeWidth="1.8" />
        </svg>
      );
    case 'forest_shrine':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-28" aria-hidden="true">
          <path d="M30 88 V36 M150 88 V36" stroke={stroke} strokeWidth="2.4" />
          <path d="M62 88 V44 H118 V88" fill="none" stroke={stroke} strokeWidth="2" />
          <path d="M54 44 L90 22 L126 44" fill="none" stroke={stroke} strokeWidth="2" />
          <circle cx="90" cy="64" r="8" fill="none" stroke="#2f6642" strokeWidth="1.8" />
        </svg>
      );
    case 'desert_oasis':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-28" aria-hidden="true">
          <path d="M10 82 Q55 56 104 78 T172 72" fill="none" stroke="#8a5f2a" strokeWidth="1.8" />
          <ellipse cx="90" cy="84" rx="28" ry="8" fill="rgba(46,128,150,0.22)" stroke="#2d6978" strokeWidth="1.6" />
          <circle cx="132" cy="34" r="11" fill="none" stroke="#8a5f2a" strokeWidth="1.8" />
          <path d="M132 19 V49 M117 34 H147" stroke="#8a5f2a" strokeWidth="1.4" />
        </svg>
      );
    case 'sunken_tower':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-28" aria-hidden="true">
          <path d="M12 74 Q45 68 74 74 T168 74" fill="none" stroke="#285870" strokeWidth="2" />
          <rect x="74" y="30" width="32" height="58" fill="none" stroke={stroke} strokeWidth="2" />
          <path d="M70 30 H110 M78 22 V30 M90 22 V30 M102 22 V30" stroke={stroke} strokeWidth="1.8" />
          <rect x="85" y="48" width="10" height="14" fill="none" stroke={stroke} strokeWidth="1.5" />
        </svg>
      );
    case 'meadow_monoliths':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-28" aria-hidden="true">
          <rect x="34" y="42" width="14" height="44" fill="none" stroke={stroke} strokeWidth="1.8" />
          <rect x="83" y="28" width="14" height="58" fill="none" stroke={stroke} strokeWidth="1.8" />
          <rect x="132" y="42" width="14" height="44" fill="none" stroke={stroke} strokeWidth="1.8" />
          <path d="M41 34 L90 18 L139 34" fill="none" stroke="#2e7c54" strokeDasharray="3 3" strokeWidth="1.6" />
        </svg>
      );
  }
};

export const NotebookModal: React.FC<NotebookModalProps> = ({
  language,
  currentWorldId,
  unlockedWorlds,
  completedWorlds,
  readNotebookPages,
  questProgress,
  fridge,
  audioSettings,
  narrator,
  onMarkPageRead,
  onRevealTruth,
  onClose,
}) => {
  const isAr = language === 'ar';
  const [selectedWorldId, setSelectedWorldId] = useState<WorldId>(currentWorldId);
  const [voiceState, setVoiceState] = useState<VoiceNarratorState>(() =>
    narrator.getState(),
  );

  useEffect(() => {
    const unsub = narrator.subscribe(setVoiceState);
    return () => {
      unsub();
      narrator.stop();
    };
  }, [narrator]);

  const activeDef = WORLD_DEFS[selectedWorldId];
  const isUnlocked =
    unlockedWorlds.includes(selectedWorldId) || selectedWorldId === currentWorldId;

  // Auto-read ONLY once for unread pages when voice narration is enabled
  useEffect(() => {
    if (!isUnlocked) return;
    const pageId = activeDef.notebookPageId;
    if (!readNotebookPages.includes(pageId)) {
      if (audioSettings.notebookVoiceEnabled && !audioSettings.muted) {
        const spokenText = isAr
          ? `${activeDef.notebookTitleAr}. ${activeDef.notebookBodyAr}`
          : `${activeDef.notebookTitleEn}. ${activeDef.notebookBodyEn}`;
        narrator.speak(pageId, spokenText, language, audioSettings);
      }
      onMarkPageRead(pageId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWorldId, isUnlocked]);

  const objectiveStatus = getWorldObjectiveStatus(
    selectedWorldId,
    questProgress,
    fridge,
    language,
  );

  const handleManualSpeak = () => {
    const spokenText = isAr
      ? `${activeDef.notebookTitleAr}. ${activeDef.notebookBodyAr}`
      : `${activeDef.notebookTitleEn}. ${activeDef.notebookBodyEn}`;
    if (voiceState.speaking && voiceState.activePageId === activeDef.notebookPageId) {
      narrator.pauseOrResume();
    } else {
      narrator.speak(activeDef.notebookPageId, spokenText, language, {
        ...audioSettings,
        notebookVoiceEnabled: true,
        muted: false,
      });
    }
  };

  const canRevealFinalTruth =
    selectedWorldId === 'endless_meadow' &&
    currentWorldId === 'endless_meadow' &&
    questProgress.meadowMonolithsActivated >= 3 &&
    !questProgress.meadowTruthRevealed;

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      data-testid="notebook-modal"
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-5 bg-[#070908]/84"
    >
      <div className="w-full max-w-4xl bg-[#3c2717] border-2 border-[#6e4b2d] rounded-xl p-2 sm:p-3 shadow-2xl max-h-[92vh] flex flex-col">
        {/* Leather Journal Header */}
        <div className="flex items-center justify-between px-3 py-2 text-[#f0dec0] border-b border-[#6e4b2d]/60 mb-2">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-[#e2b46b]" />
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold leading-tight">
                {t(language, 'دفتر المراقب الجلدي', 'The Caretaker Leather Notebook')}
              </h2>
              <p className="text-[11px] text-[#cbb696]">
                {t(
                  language,
                  'سجل العوالم السبعة والمهمات الحية',
                  'Chronicle of the Seven Shifting Worlds',
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="notebook-close-btn"
            onClick={() => {
              narrator.stop();
              onClose();
            }}
            aria-label={t(language, 'إغلاق الدفتر', 'Close Notebook')}
            className="w-9 h-9 flex items-center justify-center rounded-md bg-[#2a1b10] text-[#f0dec0] hover:bg-[#4e3420] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Chapter Index Ribbon */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 px-1">
          {WORLD_ORDER.map((wId, idx) => {
            const unlocked = unlockedWorlds.includes(wId) || wId === currentWorldId;
            const completed = completedWorlds.includes(wId);
            const selected = selectedWorldId === wId;
            return (
              <button
                key={wId}
                type="button"
                disabled={!unlocked}
                onClick={() => setSelectedWorldId(wId)}
                className={`px-2.5 py-1.5 rounded text-xs font-medium whitespace-nowrap flex items-center gap-1.5 border transition-colors ${
                  selected
                    ? 'bg-[#e7d4af] text-[#281a0d] border-[#f4e4c4] cursor-pointer font-bold'
                    : unlocked
                      ? 'bg-[#2a1b10] text-[#dfcca9] border-[#6e4b2d]/60 hover:bg-[#382416] cursor-pointer'
                      : 'bg-[#1e130b] text-[#7c6a53] border-[#4b3320]/40 cursor-not-allowed'
                }`}
              >
                <span className="font-mono-num">{idx + 1}.</span>
                <span>
                  {unlocked
                    ? isAr
                      ? WORLD_DEFS[wId].titleAr
                      : WORLD_DEFS[wId].titleEn
                    : '???'}
                </span>
                {!unlocked ? (
                  <Lock className="w-3 h-3 opacity-60" />
                ) : completed ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#3b7e48]" />
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Open Two-Page Paper Spread */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-0.5 bg-[#8a6d49] rounded-lg overflow-y-auto flex-1 border border-[#6e4b2d]">
          {/* Left Page: Story Entry + Hand-Drawn Sketch */}
          <div className="bg-[#e8d9bc] text-[#2c1e11] p-5 sm:p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 border-b border-[#9e815a]/40 pb-2 mb-3">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6e5234]">
                  {isAr ? activeDef.titleAr : activeDef.titleEn}
                </span>
                <span className="text-[11px] font-mono-num text-[#6e5234]">
                  {t(language, `الفصل ${activeDef.index + 1}`, `Ch. ${activeDef.index + 1}`)}
                </span>
              </div>

              <h3 className="font-display text-xl sm:text-2xl font-bold mb-3">
                {isAr ? activeDef.notebookTitleAr : activeDef.notebookTitleEn}
              </h3>

              <p className="font-display text-base sm:text-lg leading-relaxed text-[#332314] mb-4">
                {isAr ? activeDef.notebookBodyAr : activeDef.notebookBodyEn}
              </p>

              {selectedWorldId === 'endless_meadow' &&
                questProgress.meadowTruthRevealed && (
                  <div className="p-3.5 rounded-md bg-[#d8c49e] border border-[#7c5d37] text-sm font-medium text-[#271a0e] mb-4">
                    {t(
                      language,
                      'الحقيقة الأخيرة: الكوخ لم يكن يسجنك — بل كان يحتفظ بذكرياتك المبعثرة عبر السبعة عوالم حتى استعدت قدرتك على التذكر. لقد اكتملت الدائرة.',
                      'The Final Truth: The cabin never trapped you—it gathered the scattered fragments of your memory across seven worlds until you could remember who you are. The circle is complete.',
                    )}
                  </div>
                )}
            </div>

            <div className="border-t border-[#9e815a]/40 pt-3 mt-2">
              <div className="bg-[#dfd0b1] border border-[#b0946c]/50 rounded p-2">
                <ChapterSketch sketchType={activeDef.sketchType} />
              </div>
            </div>
          </div>

          {/* Right Page: Voice Narration Controls + Live Checklist */}
          <div className="bg-[#e2d2b2] text-[#2c1e11] p-5 sm:p-6 flex flex-col justify-between">
            <div>
              {/* Arabic Male Voice Narration Player */}
              <div className="rounded-lg bg-[#d5c19b] border border-[#967750]/60 p-3.5 mb-5">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2">
                    <Volume2 className="w-4 h-4 text-[#4a321a]" />
                    <span className="text-xs font-bold text-[#352210]">
                      {t(
                        language,
                        'السرد الصوتي الهادئ (صوت رجولي)',
                        'Calm Narrator Voice',
                      )}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#5e4429]">
                    {voiceState.speaking
                      ? voiceState.paused
                        ? t(language, 'متوقف مؤقتاً', 'Paused')
                        : t(language, 'جاري القراءة...', 'Speaking...')
                      : readNotebookPages.includes(activeDef.notebookPageId)
                        ? t(language, 'تمت قراءته', 'Read')
                        : t(language, 'جديد', 'Unread')}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="notebook-voice-play"
                    onClick={handleManualSpeak}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#362312] text-[#f2e5cb] hover:bg-[#4c331c] text-xs font-semibold cursor-pointer"
                  >
                    {voiceState.speaking && !voiceState.paused ? (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        <span>{t(language, 'إيقاف مؤقت', 'Pause')}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>
                          {voiceState.speaking && voiceState.paused
                            ? t(language, 'استئناف', 'Resume')
                            : t(language, 'استماع للنص', 'Listen')}
                        </span>
                      </>
                    )}
                  </button>

                  {voiceState.speaking && (
                    <button
                      type="button"
                      onClick={() => narrator.stop()}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#b89f78] text-[#281a0d] hover:bg-[#a68c64] text-xs font-semibold cursor-pointer"
                    >
                      <Square className="w-3 h-3" />
                      <span>{t(language, 'إيقاف', 'Stop')}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Mission Checklist */}
              <h4 className="text-sm font-bold text-[#352210] mb-2.5">
                {t(language, 'مهام هذا العالم', 'World Objectives')}
              </h4>
              <div className="space-y-2 mb-4">
                {objectiveStatus.checklist.map((item, idx) => (
                  <div
                    key={idx}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded border text-xs sm:text-sm ${
                      item.done
                        ? 'bg-[#cde0c4] border-[#6b9464] text-[#1e3a1c]'
                        : 'bg-[#d9c8a7] border-[#a58a63]/60 text-[#332314]'
                    }`}
                  >
                    {item.done ? (
                      <CheckCircle2 className="w-4 h-4 text-[#2b6b32] shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-[#705535] shrink-0" />
                    )}
                    <span className={item.done ? 'line-through opacity-85' : 'font-medium'}>
                      {item.label}
                    </span>
                  </div>
                ))}
              </div>

              <div className="p-3 rounded bg-[#d7c49e] border border-[#967750]/50 text-xs text-[#3b2917]">
                <span className="font-bold">
                  {t(language, 'ملاحظة المراقب:', 'Field Tip:')}{' '}
                </span>
                {isAr ? activeDef.notebookTipAr : activeDef.notebookTipEn}
              </div>

              {canRevealFinalTruth && (
                <button
                  type="button"
                  data-testid="notebook-reveal-truth-btn"
                  onClick={onRevealTruth}
                  className="mt-4 w-full py-2.5 px-4 rounded-md bg-[#2b5d3f] text-[#f4efe4] hover:bg-[#37754f] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {t(language, 'كشف الحقيقة الأخيرة', 'Reveal the Final Truth')}
                  </span>
                </button>
              )}
            </div>

            <div className="pt-4 mt-4 border-t border-[#9e815a]/40 flex justify-between items-center text-[11px] text-[#5c4329]">
              <span>
                {t(
                  language,
                  'النوم والانتقال يعملان ليلاً فقط بعد إتمام المهمة.',
                  'Sleeping & cabin shifting occur only at night once complete.',
                )}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
