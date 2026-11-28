import type { BiomeId, Language, SeasonType, TimePeriod, WeatherType } from './types';

export interface StoryNote {
  id: string;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  clueOrder: number;
}

export const STORY_NOTES: Record<string, StoryNote> = {
  note_first_map: {
    id: 'note_first_map',
    clueOrder: 1,
    titleAr: 'قصاصة الخريطة الملطخة بالرماد',
    titleEn: 'Charred Map Scrap',
    bodyAr:
      'الورقة ترتجف كأن الحبر لم يجفّ بعد. على الخط الفاصل بين التلال رُسم كوخٌ وحيد بمدخنةٍ صامتة، وفي أسفل الهامش كُتب بخطٍ مضطرب: "لا تصغِ لنداء الغابة بعد الغروب... فقط ابحث عن الضوء الدافئ قبل أن ينساك الظلام."',
    bodyEn:
      'The parchment feels strangely damp, as though inked only hours ago. Between faint contour lines stands a lone timber cabin, and along the torn margin a hurried hand warns: "Do not trust the horizon after dusk... find the warm window before night forgets your name."',
  },
  note_cabin_ledger: {
    id: 'note_cabin_ledger',
    clueOrder: 2,
    titleAr: 'دفتر المراقب الأول',
    titleEn: 'The First Caretaker Ledger',
    bodyAr:
      'الليلة السابعة: أغلقتُ القفل من الداخل قبل أن أغفو، ورائحة الصنوبر المحترق كانت تملأ الصدر. حين استيقظت لم أسمع صرير الأخشاب، لكن صوت الموج حلّ محل العشب خلف النافذة. هذا الكوخ لا يسير على الأرض... إنه يبدّل العالم عندما تنغلق أجفانك ليلاً.',
    bodyEn:
      'Night 7: I bolted the latch from inside before my eyes grew heavy, the smell of cedar ash still lingering in the room. When morning came, the floorboards had never creaked—yet pine and mist had swallowed the plains beyond the glass. The cabin never moves; it trades the world outside while you sleep.',
  },
  note_compass_calibration: {
    id: 'note_compass_calibration',
    clueOrder: 3,
    titleAr: 'هوامش القياس الممزقة',
    titleEn: 'Torn Calibration Margin',
    bodyAr:
      'الإبرة تدور ببطء كلما ابتعدت عن الساحل أو اقتربت من الموقد. الجليد والغابة والرمال ليست أماكن متباعدة على الخريطة... إنها طبقات ذكرى واحدة تتناوب حول جدران هذا الكوخ.',
    bodyEn:
      'The brass needle slows near the hearth and shivers near open water. Frost, forest, and sand are not distant points upon a map—they are layers of a single memory revolving quietly around these timber walls.',
  },
  note_abandoned_survey: {
    id: 'note_abandoned_survey',
    clueOrder: 4,
    titleAr: 'تقرير البعثة المفقودة',
    titleEn: 'Lost Survey Fragment',
    bodyAr:
      'أوتاد الحجارة غُرست هنا كي نثبت الحدود، لكن كل صباح كان يعيد ترتيب الأشجار خلف ظهورنا. أحدنا علّق صورة قديمة على لوحة المكتب واختفى عند الفجر... قال إنه يتذكر الوجه الآخر في الصورة فقط عندما يسكت المطر.',
    bodyEn:
      'We drove these stone markers to anchor the ridge, yet every dawn rearranged the treeline behind our backs. One of us pinned an old photograph to the cabin corkboard and vanished before sunrise—claiming he could only remember the second face when the rain stopped.',
  },
  note_giant_tree: {
    id: 'note_giant_tree',
    clueOrder: 5,
    titleAr: 'ندبة الشجرة العتيقة',
    titleEn: 'Scar on the Ancient Oak',
    bodyAr:
      'داخل اللحاء المتشقق حُفرت أحرف قديمة كأن أظافر بشرية نقشتها على عجل: "البيت يختبر صدق بقائك... لا تترك باب المبرّد مفتوحاً، ولا تنم وفي يدك أثرٌ لم يُغلق بعد."',
    bodyEn:
      'Carved deep within the gnarled bark, unsteady letters read: "The house weighs what you leave unfinished... never leave cold doors unlatched at midnight, nor lie down while a witness remains unplaced."',
  },
  note_sunken_letter: {
    id: 'note_sunken_letter',
    clueOrder: 6,
    titleAr: 'الرسالة الغارقة المختومة',
    titleEn: 'The Sealed Sunken Letter',
    bodyAr:
      'الورق مالح وبارد كأعماق المدّ: "إن كنت تقرأ هذه الكلمات فقد جمعت شواهد الغياب كلها. الشخص الثاني في الصورة المعلّقة على حائط الكوخ لم يغادر المكان... بل كان ينتظر أن تتذكر لماذا أوصدت الباب أول مرة."',
    bodyEn:
      'Salt crusts the wax seal: "If you are reading this, you have gathered every witness left across the tides and frost. The second figure in the photograph on your cabin wall never walked away—they have been waiting for you to remember why you locked the door."',
  },
};

export const BIOME_LABELS: Record<BiomeId, { ar: string; en: string }> = {
  open_grasslands: { ar: 'سهول عشبية واسعة', en: 'Open Grasslands' },
  dense_forest: { ar: 'غابة كثيفة', en: 'Dense Forest' },
  small_meadow: { ar: 'مرج صغير وسط الغابة', en: 'Forest Meadow' },
  flower_fields: { ar: 'حقول الأزهار', en: 'Flower Fields' },
  hills: { ar: 'تلال ومرتفعات', en: 'High Hills' },
  river: { ar: 'ضفاف النهر', en: 'Riverbank' },
  lake: { ar: 'شاطئ البحيرة', en: 'Lakeshore' },
  rocky_area: { ar: 'منطقة صخرية', en: 'Rocky Outcrops' },
  valley: { ar: 'وادي ضبابي', en: 'Misty Valley' },
  abandoned_area: { ar: 'أطلال مهجورة', en: 'Abandoned Ruins' },
  ocean_coast: { ar: 'ساحل جزيرة الدوامة', en: 'Vortex Island Coast' },
  frozen_tundra: { ar: 'الوادي المتجمد', en: 'Frozen Valley' },
  arid_desert: { ar: 'صحراء الصمت', en: 'Desert of Silence' },
  sunken_ruins: { ar: 'الساحل الغارق', en: 'Sunken Coastal Ruins' },
};

export const TIME_PERIOD_LABELS: Record<TimePeriod, { ar: string; en: string }> = {
  sunrise: { ar: 'الشروق', en: 'Sunrise' },
  morning: { ar: 'الصباح', en: 'Morning' },
  noon: { ar: 'الظهيرة', en: 'Noon' },
  afternoon: { ar: 'العصر', en: 'Afternoon' },
  sunset: { ar: 'الغروب', en: 'Sunset' },
  evening: { ar: 'المساء', en: 'Evening' },
  night: { ar: 'الليل', en: 'Night' },
};

export const WEATHER_LABELS: Record<WeatherType, { ar: string; en: string }> = {
  sunny: { ar: 'صحو', en: 'Sunny' },
  cloudy: { ar: 'غائم', en: 'Cloudy' },
  rain: { ar: 'مطر خفيف', en: 'Light Rain' },
  heavy_rain: { ar: 'مطر غزير', en: 'Heavy Rain' },
  fog: { ar: 'ضباب كثيف', en: 'Dense Fog' },
  storm: { ar: 'عاصفة رعدية', en: 'Thunderstorm' },
  snow: { ar: 'تساقط ثلوج', en: 'Snowfall' },
  windy: { ar: 'رياح قوية', en: 'Windy' },
};

export const SEASON_LABELS: Record<SeasonType, { ar: string; en: string }> = {
  spring: { ar: 'الربيع', en: 'Spring' },
  summer: { ar: 'الصيف', en: 'Summer' },
  autumn: { ar: 'الخريف', en: 'Autumn' },
  winter: { ar: 'الشتاء', en: 'Winter' },
};

export function getTimePeriod(hour: number): TimePeriod {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5 && h < 7) return 'sunrise';
  if (h >= 7 && h < 11.5) return 'morning';
  if (h >= 11.5 && h < 14) return 'noon';
  if (h >= 14 && h < 17.5) return 'afternoon';
  if (h >= 17.5 && h < 19.5) return 'sunset';
  if (h >= 19.5 && h < 21.5) return 'evening';
  return 'night';
}

export function formatClock(hour: number): string {
  const h = Math.floor(((hour % 24) + 24) % 24);
  const m = Math.floor((hour - Math.floor(hour)) * 60) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function t(lang: Language, ar: string, en: string): string {
  return lang === 'ar' ? ar : en;
}
