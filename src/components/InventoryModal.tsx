import React, { useState } from 'react';
import {
  Anchor,
  BookOpen,
  Compass,
  Droplets,
  Fish,
  Flame,
  KeyRound,
  Map as MapIcon,
  Package,
  Snowflake,
  Trash2,
  X,
} from 'lucide-react';
import { getTotalVolume, getTotalWeight } from '../game/inventory';
import { t } from '../game/storyData';
import type { InventoryItem, Language } from '../game/types';

interface InventoryModalProps {
  language: Language;
  items: InventoryItem[];
  onUseItem: (id: string) => void;
  onDropItem: (id: string) => void;
  onClose: () => void;
}

const renderItemIcon = (iconKey: string) => {
  switch (iconKey) {
    case 'map':
      return <MapIcon className="w-5 h-5 text-[#d9a45b]" />;
    case 'note':
      return <BookOpen className="w-5 h-5 text-[#d7c49e]" />;
    case 'lantern':
      return <Flame className="w-5 h-5 text-[#e89d48]" />;
    case 'key':
      return <KeyRound className="w-5 h-5 text-[#b5c2cc]" />;
    case 'vortex_fish':
    case 'fish':
      return <Fish className="w-5 h-5 text-[#5ad2e8]" />;
    case 'rod':
      return <Anchor className="w-5 h-5 text-[#c99b56]" />;
    case 'crystal':
      return <Snowflake className="w-5 h-5 text-[#7fd2ff]" />;
    case 'flask':
      return <Droplets className="w-5 h-5 text-[#6ec2cf]" />;
    case 'astrolabe':
      return <Compass className="w-5 h-5 text-[#e6b85c]" />;
    default:
      return <Package className="w-5 h-5 text-[#9fb39f]" />;
  }
};

export const InventoryModal: React.FC<InventoryModalProps> = ({
  language,
  items,
  onUseItem,
  onDropItem,
  onClose,
}) => {
  const isAr = language === 'ar';
  const [selectedId, setSelectedId] = useState<string | null>(items[0]?.id ?? null);
  const selected = items.find((i) => i.id === selectedId) ?? items[0] ?? null;

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#070908]/80"
    >
      <div className="w-full max-w-3xl bg-[#111612] border border-[#c9bea6]/25 rounded-lg p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#c9bea6]/15 pb-3 mb-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#f0eadc]">
              {t(language, 'الحقيبة والمقتنيات', 'Inventory & Field Satchel')}
            </h2>
            <div className="flex items-center gap-3 text-xs text-[#b5ac99] mt-0.5 font-mono-num">
              <span>
                {t(language, 'الوزن:', 'Weight:')} {getTotalWeight(items)} kg
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {t(language, 'الحجم:', 'Volume:')} {getTotalVolume(items)} L
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {items.length} {t(language, 'عناصر', 'items')}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t(language, 'إغلاق الحقيبة', 'Close Inventory')}
            className="w-9 h-9 flex items-center justify-center rounded-md bg-[#1d241f] text-[#f0eadc] hover:bg-[#2a342c] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {items.length === 0 ? (
          <div className="py-14 text-center text-sm text-[#9c9482]">
            <Compass className="w-8 h-8 mx-auto mb-3 opacity-45" />
            {t(
              language,
              'حقيبتك فارغة حالياً. استكشف العالم والمنزل للعثور على الخريطة والأدلة.',
              'Your satchel is empty. Explore the wilderness and the cabin to gather clues and tools.',
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-5 gap-5">
            {/* Items List */}
            <div className="md:col-span-3 space-y-2 max-h-80 overflow-y-auto pr-1">
              {items.map((item) => {
                const active = selected?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full flex items-center justify-between p-3 rounded-md border text-start transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1d251f] border-[#d9a45b]/60'
                        : 'bg-[#151b17] border-[#c9bea6]/15 hover:bg-[#1a211c]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded bg-[#0c100d] flex items-center justify-center shrink-0">
                        {renderItemIcon(item.iconKey)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#f0eadc] truncate">
                          {isAr ? item.nameAr : item.nameEn}
                        </div>
                        <div className="text-xs text-[#a39a87] font-mono-num">
                          {item.weight} kg · {item.condition}%
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-mono-num text-[#d9a45b] px-2">
                      ×{item.quantity}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Selected Item Details */}
            {selected && (
              <div className="md:col-span-2 bg-[#161c18] border border-[#c9bea6]/15 rounded-md p-4 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-11 h-11 rounded bg-[#0d110e] flex items-center justify-center">
                      {renderItemIcon(selected.iconKey)}
                    </div>
                    <div>
                      <h3 className="text-base font-semibold text-[#f0eadc]">
                        {isAr ? selected.nameAr : selected.nameEn}
                      </h3>
                      <div className="text-xs text-[#b5ac99]">
                        {selected.category}
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-[#cfc6b4] leading-relaxed mb-4">
                    {isAr ? selected.descAr : selected.descEn}
                  </p>
                  <div className="grid grid-cols-2 gap-2 text-xs text-[#a39a87] font-mono-num border-t border-[#c9bea6]/10 pt-3">
                    <div>
                      {t(language, 'الوزن:', 'Weight:')} {selected.weight} kg
                    </div>
                    <div>
                      {t(language, 'الحجم:', 'Volume:')} {selected.volume} L
                    </div>
                    <div>
                      {t(language, 'الحالة:', 'Condition:')} {selected.condition}%
                    </div>
                    <div>
                      {t(language, 'الكمية:', 'Qty:')} {selected.quantity}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 mt-5">
                  {selected.usable && (
                    <button
                      type="button"
                      onClick={() => onUseItem(selected.id)}
                      className="flex-1 py-2 px-3 text-xs font-semibold bg-[#d9a45b] text-[#111512] hover:bg-[#e5b36b] rounded-md cursor-pointer"
                    >
                      {t(language, 'استخدام / فحص', 'Use / Inspect')}
                    </button>
                  )}
                  {selected.id !== 'old_map' && (
                    <button
                      type="button"
                      onClick={() => onDropItem(selected.id)}
                      aria-label={t(language, 'إسقاط العنصر', 'Drop Item')}
                      className="py-2 px-3 text-xs font-medium bg-[#271b19] text-[#e09d93] hover:bg-[#382522] rounded-md flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {t(language, 'إسقاط', 'Drop')}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
