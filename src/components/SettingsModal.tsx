import React, { useState } from 'react';
import { X } from 'lucide-react';
import { getPresetGraphics } from '../game/perfManager';
import { resolveControlMode } from '../game/staminaBreathing';
import { t } from '../game/storyData';
import type { AllSettings } from '../game/types';

interface SettingsModalProps {
  settings: AllSettings;
  onChange: (next: AllSettings) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onChange,
  onClose,
}) => {
  const [tab, setTab] = useState<'graphics' | 'audio' | 'controls'>('graphics');
  const lang = settings.gameplay.language;
  const isAr = lang === 'ar';
  const resolved = resolveControlMode(settings.gameplay.controlMode);

  const setGraphics = (patch: Partial<AllSettings['graphics']>) => {
    onChange({
      ...settings,
      graphics: { ...settings.graphics, ...patch, preset: patch.preset ?? 'custom' },
    });
  };

  const applyPreset = (preset: 'low' | 'medium' | 'high' | 'ultra') => {
    onChange({
      ...settings,
      graphics: getPresetGraphics(preset),
    });
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#070908]/85"
    >
      <div className="w-full max-w-2xl bg-[#111612] border border-[#c9bea6]/25 rounded-lg p-6 shadow-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#c9bea6]/15 pb-3 mb-4">
          <h2 className="font-display text-2xl font-semibold text-[#f0eadc]">
            {t(lang, 'الإعدادات', 'Settings')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(lang, 'إغلاق الإعدادات', 'Close Settings')}
            className="w-9 h-9 flex items-center justify-center rounded-md bg-[#1d241f] text-[#f0eadc] hover:bg-[#2a342c] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 p-1 bg-[#181e19] rounded-md mb-5">
          {(['graphics', 'audio', 'controls'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`flex-1 py-2 px-3 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                tab === k
                  ? 'bg-[#d9a45b] text-[#111512]'
                  : 'text-[#cfc6b4] hover:text-white'
              }`}
            >
              {k === 'graphics'
                ? t(lang, 'الرسومات والأداء', 'Graphics & Performance')
                : k === 'audio'
                  ? t(lang, 'الصوت واللعب', 'Audio & Gameplay')
                  : t(lang, 'التحكم', 'Controls')}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="overflow-y-auto space-y-4 pr-1 text-sm">
          {tab === 'graphics' && (
            <>
              <div>
                <div className="text-xs text-[#b5ac99] mb-2">
                  {t(lang, 'مستوى الجودة العام', 'Quality Preset')}
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {(['low', 'medium', 'high', 'ultra'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => applyPreset(p)}
                      className={`py-2 text-xs font-semibold rounded border cursor-pointer capitalize ${
                        settings.graphics.preset === p
                          ? 'bg-[#d9a45b] text-[#111512] border-[#d9a45b]'
                          : 'bg-[#171d18] text-[#e2d9c8] border-[#c9bea6]/20 hover:bg-[#222a24]'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-xs text-[#b5ac99] block mb-1">
                    {t(lang, 'دقة العرض', 'Resolution Scale')} (
                    {Math.round(settings.graphics.resolutionScale * 100)}%)
                  </span>
                  <input
                    type="range"
                    min={0.5}
                    max={1}
                    step={0.05}
                    value={settings.graphics.resolutionScale}
                    onChange={(e) =>
                      setGraphics({ resolutionScale: Number(e.target.value) })
                    }
                    className="w-full accent-[#d9a45b]"
                  />
                </label>

                <label className="block">
                  <span className="text-xs text-[#b5ac99] block mb-1">
                    {t(lang, 'مسافة الرؤية (الشنكات)', 'View Distance (Chunks)')} (
                    {settings.graphics.viewDistance})
                  </span>
                  <input
                    type="range"
                    min={2}
                    max={5}
                    step={1}
                    value={settings.graphics.viewDistance}
                    onChange={(e) =>
                      setGraphics({ viewDistance: Number(e.target.value) })
                    }
                    className="w-full accent-[#d9a45b]"
                  />
                </label>

                <label className="block">
                  <span className="text-xs text-[#b5ac99] block mb-1">
                    {t(lang, 'كثافة الأعشاب', 'Grass Density')} (
                    {Math.round(settings.graphics.grassDensity * 100)}%)
                  </span>
                  <input
                    type="range"
                    min={0.25}
                    max={1}
                    step={0.05}
                    value={settings.graphics.grassDensity}
                    onChange={(e) =>
                      setGraphics({ grassDensity: Number(e.target.value) })
                    }
                    className="w-full accent-[#d9a45b]"
                  />
                </label>

                <label className="block">
                  <span className="text-xs text-[#b5ac99] block mb-1">
                    {t(lang, 'جودة الظلال', 'Shadow Quality')}
                  </span>
                  <select
                    value={settings.graphics.shadowQuality}
                    onChange={(e) =>
                      setGraphics({
                        shadowQuality: e.target.value as AllSettings['graphics']['shadowQuality'],
                      })
                    }
                    className="w-full bg-[#171d18] border border-[#c9bea6]/20 rounded px-3 py-1.5 text-xs text-[#f0eadc]"
                  >
                    <option value="off">Off</option>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs text-[#b5ac99] block mb-1">
                    {t(lang, 'جودة الخامات', 'Texture Quality')}
                  </span>
                  <select
                    value={settings.graphics.textureQuality}
                    onChange={(e) =>
                      setGraphics({
                        textureQuality: e.target.value as AllSettings['graphics']['textureQuality'],
                      })
                    }
                    className="w-full bg-[#171d18] border border-[#c9bea6]/20 rounded px-3 py-1.5 text-xs text-[#f0eadc]"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs text-[#b5ac99] block mb-1">
                    {t(lang, 'حد الإطارات FPS', 'FPS Limit')}
                  </span>
                  <select
                    value={settings.graphics.fpsLimit}
                    onChange={(e) =>
                      setGraphics({
                        fpsLimit: Number(e.target.value) as AllSettings['graphics']['fpsLimit'],
                      })
                    }
                    className="w-full bg-[#171d18] border border-[#c9bea6]/20 rounded px-3 py-1.5 text-xs text-[#f0eadc]"
                  >
                    <option value={30}>30 FPS</option>
                    <option value={60}>60 FPS</option>
                    <option value={120}>120 FPS</option>
                    <option value={0}>Unlimited</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2">
                {(
                  [
                    ['antiAliasing', t(lang, 'مانع التعرج AA', 'Anti-Aliasing')],
                    ['vsync', 'VSync'],
                    ['motionBlur', t(lang, 'ضبابية الحركة', 'Motion Blur')],
                    ['ambientOcclusion', 'Ambient Occlusion'],
                    ['autoOptimize', t(lang, 'تحسين الأداء التلقائي', 'Auto Performance Scaling')],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between bg-[#171d18] border border-[#c9bea6]/15 rounded px-3 py-2 text-xs cursor-pointer"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={settings.graphics[key]}
                      onChange={(e) => setGraphics({ [key]: e.target.checked })}
                      className="accent-[#d9a45b]"
                    />
                  </label>
                ))}
              </div>
            </>
          )}

          {tab === 'audio' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-xs text-[#b5ac99] block mb-1">
                    {t(lang, 'الصوت الرئيسي', 'Master Volume')} (
                    {Math.round(settings.audio.masterVolume * 100)}%)
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.audio.masterVolume}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        audio: { ...settings.audio, masterVolume: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-[#d9a45b]"
                  />
                </label>

                <label className="block">
                  <span className="text-xs text-[#b5ac99] block mb-1">
                    {t(lang, 'أصوات البيئة', 'Ambient Volume')} (
                    {Math.round(settings.audio.ambientVolume * 100)}%)
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.audio.ambientVolume}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        audio: { ...settings.audio, ambientVolume: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-[#d9a45b]"
                  />
                </label>

                <label className="block">
                  <span className="text-xs text-[#b5ac99] block mb-1">
                    {t(lang, 'المؤثرات الصوتية', 'SFX Volume')} (
                    {Math.round(settings.audio.sfxVolume * 100)}%)
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.audio.sfxVolume}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        audio: { ...settings.audio, sfxVolume: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-[#d9a45b]"
                  />
                </label>

                <label className="block">
                  <span className="text-xs text-[#b5ac99] block mb-1">
                    {t(lang, 'حساسية الماوس', 'Mouse Sensitivity')} (
                    {settings.gameplay.mouseSensitivity.toFixed(1)})
                  </span>
                  <input
                    type="range"
                    min={0.3}
                    max={2.0}
                    step={0.1}
                    value={settings.gameplay.mouseSensitivity}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        gameplay: {
                          ...settings.gameplay,
                          mouseSensitivity: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full accent-[#d9a45b]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center justify-between bg-[#171d18] border border-[#c9bea6]/15 rounded px-3 py-2 text-xs cursor-pointer">
                  <span>{t(lang, 'اهتزاز الرأس أثناء المشي (Head Bobbing)', 'Head Bobbing')}</span>
                  <input
                    type="checkbox"
                    checked={settings.gameplay.headBobbing}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        gameplay: { ...settings.gameplay, headBobbing: e.target.checked },
                      })
                    }
                    className="accent-[#d9a45b]"
                  />
                </label>

                <label className="flex items-center justify-between bg-[#171d18] border border-[#c9bea6]/15 rounded px-3 py-2 text-xs cursor-pointer">
                  <span>{t(lang, 'اللغة / Language', 'Language')}</span>
                  <select
                    value={settings.gameplay.language}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        gameplay: {
                          ...settings.gameplay,
                          language: e.target.value as 'ar' | 'en',
                        },
                      })
                    }
                    className="bg-[#111612] border border-[#c9bea6]/20 rounded px-2 py-1 text-xs"
                  >
                    <option value="ar">العربية</option>
                    <option value="en">English</option>
                  </select>
                </label>
              </div>

              {/* Notebook Voice Narration Settings */}
              <div className="bg-[#151b16] border border-[#c9bea6]/15 rounded-md p-3 space-y-3">
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span className="font-semibold text-[#e8e0cf]">
                    {t(lang, 'القراءة الصوتية لدفتر المراقب (صوت رجولي)', 'Notebook Voice Narration')}
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.audio.notebookVoiceEnabled}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        audio: { ...settings.audio, notebookVoiceEnabled: e.target.checked },
                      })
                    }
                    className="accent-[#d9a45b]"
                  />
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="text-xs text-[#b5ac99] block mb-1">
                      {t(lang, 'مستوى صوت السرد', 'Voice Volume')} (
                      {Math.round(settings.audio.notebookVoiceVolume * 100)}%)
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={settings.audio.notebookVoiceVolume}
                      onChange={(e) =>
                        onChange({
                          ...settings,
                          audio: { ...settings.audio, notebookVoiceVolume: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-[#d9a45b]"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-[#b5ac99] block mb-1">
                      {t(lang, 'سرعة القراءة', 'Voice Speed')} (
                      {settings.audio.notebookVoiceSpeed.toFixed(2)}x)
                    </span>
                    <input
                      type="range"
                      min={0.7}
                      max={1.4}
                      step={0.05}
                      value={settings.audio.notebookVoiceSpeed}
                      onChange={(e) =>
                        onChange({
                          ...settings,
                          audio: { ...settings.audio, notebookVoiceSpeed: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-[#d9a45b]"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {tab === 'controls' && (
            <div className="space-y-4">
              {/* CONTROL MODE (AUTO DETECT | PC CONTROLS | MOBILE CONTROLS) */}
              <div>
                <div className="flex items-center justify-between text-xs text-[#b5ac99] mb-2">
                  <span className="font-semibold text-[#e8e0cf]">
                    {t(lang, 'وضع التحكم — CONTROL MODE', 'CONTROL MODE')}
                  </span>
                  <span className="text-[11px] text-[#d9a45b]">
                    {t(lang, 'الوضع النشط:', 'Active:')}{' '}
                    {resolved === 'mobile'
                      ? t(lang, 'الموبايل', 'MOBILE')
                      : t(lang, 'الكمبيوتر', 'PC')}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['auto', 'pc', 'mobile'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      data-testid={`settings-control-${m}`}
                      onClick={() =>
                        onChange({
                          ...settings,
                          gameplay: { ...settings.gameplay, controlMode: m },
                        })
                      }
                      className={`py-2.5 px-2 text-xs font-semibold rounded-md border cursor-pointer transition-colors ${
                        settings.gameplay.controlMode === m
                          ? 'bg-[#d9a45b] text-[#111512] border-[#d9a45b]'
                          : 'bg-[#171d18] text-[#e2d9c8] border-[#c9bea6]/20 hover:bg-[#222a24]'
                      }`}
                    >
                      {m === 'auto'
                        ? t(lang, 'كشف تلقائي (Auto)', 'AUTO DETECT')
                        : m === 'pc'
                          ? t(lang, 'الكمبيوتر (PC)', 'PC CONTROLS')
                          : t(lang, 'الموبايل (Mobile)', 'MOBILE CONTROLS')}
                    </button>
                  ))}
                </div>
              </div>

              {/* Mobile Touch Customization */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#151b16] border border-[#c9bea6]/15 rounded-md p-3">
                <label className="block">
                  <span className="text-xs text-[#b5ac99] block mb-1">
                    {t(lang, 'شفافية أزرار الموبايل', 'Mobile Controls Opacity')} (
                    {Math.round(settings.gameplay.mobileControlsOpacity * 100)}%)
                  </span>
                  <input
                    type="range"
                    min={0.3}
                    max={1.0}
                    step={0.05}
                    value={settings.gameplay.mobileControlsOpacity}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        gameplay: {
                          ...settings.gameplay,
                          mobileControlsOpacity: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full accent-[#d9a45b]"
                  />
                </label>

                <label className="block">
                  <span className="text-xs text-[#b5ac99] block mb-1">
                    {t(lang, 'حجم أزرار الموبايل', 'Mobile Controls Size')} (
                    {Math.round(settings.gameplay.mobileControlsScale * 100)}%)
                  </span>
                  <input
                    type="range"
                    min={0.75}
                    max={1.35}
                    step={0.05}
                    value={settings.gameplay.mobileControlsScale}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        gameplay: {
                          ...settings.gameplay,
                          mobileControlsScale: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full accent-[#d9a45b]"
                  />
                </label>
              </div>

              {/* PC Keybindings Reference */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {[
                  ['W / S / A / D', t(lang, 'التحرك وتجديف القارب', 'Move / Row Boat')],
                  ['Mouse', t(lang, 'تدوير الكاميرا والرأس', 'Look Around')],
                  ['Shift', t(lang, 'الجري السريع', 'Sprint')],
                  ['Space', t(lang, 'القفز / سحب الصنارة', 'Jump / Reel Fishing Line')],
                  ['Ctrl / C', t(lang, 'الانحناء', 'Crouch')],
                  ['E', t(lang, 'التفاعل / ركوب ونزول القارب', 'Interact / Board & Exit Boat')],
                  ['J', t(lang, 'فتح دفتر المراقب الجلدي', 'Open Leather Notebook')],
                  ['G', t(lang, 'الصنارة / رمي خيط الصيد', 'Fishing Rod / Cast')],
                  ['M', t(lang, 'إخراج / طي الخريطة ثلاثية الأبعاد', 'Hold / Stow 3D Map')],
                  ['F', t(lang, 'تقريب الخريطة / سحب الصنارة', 'Zoom Map / Reel Fish')],
                  ['Tab', t(lang, 'فتح الحقيبة', 'Open Inventory')],
                  ['Esc', t(lang, 'قائمة الإيقاف المؤقت', 'Pause Menu')],
                ].map(([key, action]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between bg-[#171d18] border border-[#c9bea6]/15 rounded px-3 py-2.5"
                  >
                    <span className="text-[#e8e0cf]">{action}</span>
                    <span className="font-mono-num text-[#d9a45b]">{key}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
