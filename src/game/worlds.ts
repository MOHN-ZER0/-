import type {
  BiomeId,
  FridgeState,
  Language,
  SeasonType,
  WeatherType,
  WorldId,
  WorldQuestProgress,
} from './types';

export const WORLD_ORDER: WorldId[] = [
  'plains_origin',
  'vortex_island',
  'frozen_valley',
  'forgotten_forest',
  'desert_silence',
  'sunken_coast',
  'endless_meadow',
];

export interface WorldLandmarkLayout {
  cabinOffset: { x: number; z: number; yaw: number };
  // Relative to cabin / world anchor (World 0 uses classic spawn->map->cabin layout)
  dockOffset?: { x: number; z: number };
  boatOffset?: { x: number; z: number };
  fishingRodOffset?: { x: number; z: number };
  vortexOffset?: { x: number; z: number; radius: number };
  primaryLandmarkOffset?: { x: number; z: number };
  secondaryLandmarkOffsets?: Array<{ x: number; z: number }>;
}

export interface WorldDefinition {
  id: WorldId;
  index: number;
  titleAr: string;
  titleEn: string;
  subtitleAr: string;
  subtitleEn: string;
  defaultBiome: BiomeId;
  defaultSeason: SeasonType;
  defaultWeather: WeatherType;
  notebookPageId: string;
  notebookTitleAr: string;
  notebookTitleEn: string;
  notebookBodyAr: string;
  notebookBodyEn: string;
  notebookTipAr: string;
  notebookTipEn: string;
  sketchType:
    | 'plains_cabin'
    | 'vortex_island'
    | 'frozen_cave'
    | 'forest_shrine'
    | 'desert_oasis'
    | 'sunken_tower'
    | 'meadow_monoliths';
  layout: WorldLandmarkLayout;
}

export const WORLD_DEFS: Record<WorldId, WorldDefinition> = {
  plains_origin: {
    id: 'plains_origin',
    index: 0,
    titleAr: 'السهول الأولى',
    titleEn: 'The First Plains',
    subtitleAr: 'حيث استيقظت بلا ذاكرة',
    subtitleEn: 'Where you woke without memory',
    defaultBiome: 'open_grasslands',
    defaultSeason: 'spring',
    defaultWeather: 'sunny',
    notebookPageId: 'nb_plains_origin',
    notebookTitleAr: 'الورقة الأولى: ظلّ السهول والمأوى',
    notebookTitleEn: 'Entry I: Meadow Fog & Warm Timber',
    notebookBodyAr:
      'لا أذكر متى لمست قدماي هذا العشب، لكن السقف الخشبي بين التلال بدا وكأنه ينتظر عودتي. على زاوية المكتب دفترٌ مبلل الحواف لا يزال حبره يحذر من النوم قبل سقوط الظلام؛ في النهار يهدأ النبض فقط، أما الليل فله حسابٌ آخر.',
    notebookBodyEn:
      'I cannot recall how my boots met this grass, yet the shingled roof between the ridges looked as though it had waited years for me. On the corner desk lies a damp ledger warning never to cross nightfall without reading what was left behind.',
    notebookTipAr: 'أثرٌ في الزاوية... والليل يكشف ما تخفيه الجدران.',
    notebookTipEn: 'A trace upon the corner desk... and night reveals what timber hides.',
    sketchType: 'plains_cabin',
    layout: {
      cabinOffset: { x: 196, z: -204, yaw: Math.PI * 0.75 },
    },
  },
  vortex_island: {
    id: 'vortex_island',
    index: 1,
    titleAr: 'جزيرة الدوامة',
    titleEn: 'Vortex Island',
    subtitleAr: 'جزيرة محاطة ببحر هائج ودوامة عملاقة',
    subtitleEn: 'An island ringed by open ocean and a roaring vortex',
    defaultBiome: 'ocean_coast',
    defaultSeason: 'summer',
    defaultWeather: 'sunny',
    notebookPageId: 'nb_vortex_island',
    notebookTitleAr: 'الورقة الثانية: هدير الملح والباب البارد',
    notebookTitleEn: 'Entry II: Salt Roar & The Cold Door',
    notebookBodyAr:
      'المطر استُبدل بملوحة بحرٍ لا شاطئ له، وجنوب شرق الرصيف الخشبي تبتلع دوامة صاخبة زبد الأمواج. الصيادون القدامى كانوا يتركون قصباتهم قرب القارب، ويحفظون صيد الدوامة خلف الباب المعدني البارد في المطبخ — شرط ألا يُترك مشقوقاً حين يغلق الليل أجفانك.',
    notebookBodyEn:
      'The quiet meadow surrendered to salt wind and a roaring chasm southeast of the timber pier. Old hands left a rod by the boat and kept whatever surfaced from the swirl behind the cold enamel door in the kitchen—never once leaving that door unsealed after dark.',
    notebookTipAr: 'همسة الماء عند الدوامة... وبرد المطبخ يطلب إغلاقاً محكماً.',
    notebookTipEn: 'Listen where the swirl pulls... and seal the kitchen chill before sleep.',
    sketchType: 'vortex_island',
    layout: {
      cabinOffset: { x: 0, z: 0, yaw: Math.PI * 0.25 },
      dockOffset: { x: 34, z: -36 },
      fishingRodOffset: { x: 33, z: -34 },
      boatOffset: { x: 38, z: -42 },
      vortexOffset: { x: 92, z: -96, radius: 22 },
    },
  },
  frozen_valley: {
    id: 'frozen_valley',
    index: 2,
    titleAr: 'الوادي المتجمد',
    titleEn: 'Frozen Valley',
    subtitleAr: 'جليد أزرق وبحيرة متجمدة وكهف بلوري',
    subtitleEn: 'Frozen lake, snow-laden spruce, and an ice sanctuary',
    defaultBiome: 'frozen_tundra',
    defaultSeason: 'winter',
    defaultWeather: 'snow',
    notebookPageId: 'nb_frozen_valley',
    notebookTitleAr: 'الورقة الثالثة: صقيع الزجاج وجمر الموقد',
    notebookTitleEn: 'Entry III: Frosted Glass & Ember Stone',
    notebookBodyAr:
      'النوافذ تئن تحت ثلج لم أره يتساقط. خلف البحيرة المتجمدة ينام تجويف أزرق يحتفظ بنبض جليدي قديم؛ وحين يبرد جمر الموقد وتغزوه العتمة، لا يهدأ البيت إلا ببلورة تستقر على القاعدة الحجرية بجانب النار.',
    notebookBodyEn:
      'Frost crept across the panes while I slept. Beyond the frozen basin lies a blue hollow humming with ancient cold; when the cabin hearth threatens to die out, only the heart of that ice resting beside the flames can steady the room.',
    notebookTipAr: 'نورٌ أزرق خلف البحيرة المتجمدة يهدّئ حجر الموقد.',
    notebookTipEn: 'A pale blue pulse beyond the frozen lake belongs beside the hearth.',
    sketchType: 'frozen_cave',
    layout: {
      cabinOffset: { x: 0, z: 0, yaw: Math.PI * 0.5 },
      primaryLandmarkOffset: { x: -58, z: -66 }, // Ice Cave Sanctuary
    },
  },
  forgotten_forest: {
    id: 'forgotten_forest',
    index: 3,
    titleAr: 'الغابة المنسية',
    titleEn: 'Forgotten Forest',
    subtitleAr: 'أشجار عتيقة وأطلال ومزار حجري مغلق',
    subtitleEn: 'Ancient towering trees, bridges, and a sealed stone shrine',
    defaultBiome: 'dense_forest',
    defaultSeason: 'autumn',
    defaultWeather: 'fog',
    notebookPageId: 'nb_forgotten_forest',
    notebookTitleAr: 'الورقة الرابعة: أنفاس الضباب والأعمدة المكسورة',
    notebookTitleEn: 'Entry IV: Moss, Mist & Three Teeth of Iron',
    notebookBodyAr:
      'الضباب هنا كثيف لدرجة أن الأشجار تبدو كأشباح تهمس بأسماء منسية. بين الأعمدة الحجرية المبعثرة في الغابة تركت البعثة ثلاثة أجزاء معدنية لقفل مزارٍ عتيق لم يُفتح منذ سنوات... كأن الغابة نفسها تحرس سراً دفيناً.',
    notebookBodyEn:
      'The fog clings so thick the pines look like figures watching from the ridge. Among moss-eaten pillars scattered through the trees lie three broken teeth of an old lock—all guarding a silent stone shrine that refuses to open until dusk.',
    notebookTipAr: 'ثلاثة أجزاء صامتة وسط الضباب توقظ المزار الحجري.',
    notebookTipEn: 'Three forgotten fragments in the mist answer to a sealed shrine.',
    sketchType: 'forest_shrine',
    layout: {
      cabinOffset: { x: 0, z: 0, yaw: 0.3 },
      primaryLandmarkOffset: { x: 64, z: 54 }, // Sealed Forest Shrine
      secondaryLandmarkOffsets: [
        { x: -46, z: -38 },
        { x: 52, z: -42 },
        { x: -34, z: 62 },
      ],
    },
  },
  desert_silence: {
    id: 'desert_silence',
    index: 4,
    titleAr: 'صحراء الصمت',
    titleEn: 'Desert of Silence',
    subtitleAr: 'كثبان ذهبية وواحة مخفية وآثار مدفونة',
    subtitleEn: 'Golden wind dunes, buried sandstone arches, and a hidden oasis',
    defaultBiome: 'arid_desert',
    defaultSeason: 'summer',
    defaultWeather: 'windy',
    notebookPageId: 'nb_desert_silence',
    notebookTitleAr: 'الورقة الخامسة: عطش الكثبان وحلقة النحاس',
    notebookTitleEn: 'Entry V: Dune Whisper & Brass Ring',
    notebookBodyAr:
      'الريح تنثر الرمل على عتبة الكوخ وتدفن خطوات الأمس خلال دقائق. بعيداً عن الشمس اللاهبة تتجمع بقايا واحة صامتة حول قوسٍ حجري مدفون — تحت ظله ينتظر أثرٌ نحاسي قديم لا يكتمل دورانُه إلا على طاولة المراقب.',
    notebookBodyEn:
      'Dry wind sweeps sand beneath the doorframe and erases footsteps in minutes. Far across the dunes, a quiet oasis lingers under a buried sandstone arch—hiding a brass relic whose rings only align back upon the watcher’s desk.',
    notebookTipAr: 'قوس الرمال والواحة يحملان ما ينقص طاولة الزاوية.',
    notebookTipEn: 'The oasis arch holds the brass piece missing from the corner desk.',
    sketchType: 'desert_oasis',
    layout: {
      cabinOffset: { x: 0, z: 0, yaw: -0.4 },
      primaryLandmarkOffset: { x: -72, z: 48 }, // Hidden Oasis & Sandstone Arch
    },
  },
  sunken_coast: {
    id: 'sunken_coast',
    index: 5,
    titleAr: 'الساحل الغارق',
    titleEn: 'Sunken Coast',
    subtitleAr: 'أطلال مغمورة وممرات خشبية وبرج غارق',
    subtitleEn: 'Flooded ruins, boardwalks, and the submerged stone tower',
    defaultBiome: 'sunken_ruins',
    defaultSeason: 'autumn',
    defaultWeather: 'rain',
    notebookPageId: 'nb_sunken_coast',
    notebookTitleAr: 'الورقة السادسة: خطوات الخشب الغارق والسرّ المختوم',
    notebookTitleEn: 'Entry VI: Drowned Boardwalks & Wax Seal',
    notebookBodyAr:
      'المدّ العالي ابتلع الطرقات القديمة وبقيت ألواح الخشب تطفو كأضلاعٍ مكسورة نحو برجٍ حجري غارق. هناك صندوقٌ نحاسي مقاوم للملح ما زال يحفظ رسالة مختومة عن الشخصين اللذين تظهر صورتهما على جدار هذا الكوخ.',
    notebookBodyEn:
      'Rising water claimed the old road, leaving splintered boardwalks pointing toward a half-drowned tower. Within its walls waits a salt-scarred brass box holding a sealed confession about the two figures pinned above your desk.',
    notebookTipAr: 'البرج الغارق يخفي الحبر الذي فُسّر به سر الصورة القديمة.',
    notebookTipEn: 'The drowned tower guards the sealed letter behind the cabin photograph.',
    sketchType: 'sunken_tower',
    layout: {
      cabinOffset: { x: 0, z: 0, yaw: Math.PI * 0.8 },
      dockOffset: { x: 26, z: 24 },
      boatOffset: { x: 30, z: 29 },
      primaryLandmarkOffset: { x: 78, z: 74 }, // Submerged Tower
    },
  },
  endless_meadow: {
    id: 'endless_meadow',
    index: 6,
    titleAr: 'المرج اللانهائي',
    titleEn: 'The Endless Meadow',
    subtitleAr: 'سهل أخضر واسع يحمل حقيقة الكوخ',
    subtitleEn: 'Rolling green plains holding the final truth of the cabin',
    defaultBiome: 'flower_fields',
    defaultSeason: 'spring',
    defaultWeather: 'sunny',
    notebookPageId: 'nb_endless_meadow',
    notebookTitleAr: 'الورقة السابعة: عودة المرج واعتراف الذاكرة',
    notebookTitleEn: 'Entry VII: The Returning Meadow',
    notebookBodyAr:
      'عاد العشب الأخضر أخيراً، لكن السكون أثقل من ذي قبل. ثلاثة أعمدة حجرية تنبض عبر الأفق كأوتارٍ مشدودة بين ما حدث وما هربتَ من تذكره. عندما توقظها جميعاً، افتح الصفحات الأخيرة هنا لتعرف لماذا بقي الكوخ صامتاً.',
    notebookBodyEn:
      'Green grass returns, yet the stillness weighs heavier than frost or tide. Three standing stones hum across the horizon like drawn threads between what happened and what you buried. Wake all three, then open these final pages.',
    notebookTipAr: 'الأعمدة الثلاثة في الأفق... ثم الحقيقة في نهاية هذا الدفتر.',
    notebookTipEn: 'Three waking stones upon the plain... then the last page of this book.',
    sketchType: 'meadow_monoliths',
    layout: {
      cabinOffset: { x: 0, z: 0, yaw: Math.PI * 0.75 },
      secondaryLandmarkOffsets: [
        { x: -64, z: -48 },
        { x: 68, z: -56 },
        { x: 14, z: 78 },
      ],
    },
  },
};

export function createInitialQuestProgress(): WorldQuestProgress {
  return {
    plainsMapFound: false,
    plainsCabinEntered: false,
    plainsLedgerRead: false,

    vortexFishingRodTaken: false,
    vortexBoatUsed: false,
    vortexFishCaught: false,
    vortexFishStoredInFridge: false,

    frozenCrystalCollected: false,
    frozenHearthPlaced: false,

    forestKeyShards: 0,
    forestShrineUnlocked: false,

    desertOasisReached: false,
    desertRelicCollected: false,
    desertDeskCalibrated: false,

    sunkenChestRecovered: false,
    sunkenLetterRead: false,

    meadowMonolithsActivated: 0,
    meadowTruthRevealed: false,
  };
}

export function createInitialFridgeState(): FridgeState {
  return {
    isOpen: false,
    storedItemIds: [],
    hasVortexFish: false,
  };
}

export function isNightTimeForSleep(timeOfDay: number): boolean {
  const h = ((timeOfDay % 24) + 24) % 24;
  return h >= 19.5 || h < 6.0;
}

export function getNextWorldId(current: WorldId): WorldId {
  const idx = WORLD_ORDER.indexOf(current);
  if (idx < 0) return 'vortex_island';
  return WORLD_ORDER[(idx + 1) % WORLD_ORDER.length];
}

export function isWorldQuestComplete(
  worldId: WorldId,
  progress: WorldQuestProgress,
  fridge?: FridgeState,
): boolean {
  switch (worldId) {
    case 'plains_origin':
      return progress.plainsCabinEntered && progress.plainsLedgerRead;
    case 'vortex_island': {
      const storedAndClosed =
        progress.vortexFishStoredInFridge &&
        (!fridge || (fridge.hasVortexFish && !fridge.isOpen));
      return progress.vortexFishCaught && storedAndClosed;
    }
    case 'frozen_valley':
      return progress.frozenCrystalCollected && progress.frozenHearthPlaced;
    case 'forgotten_forest':
      return progress.forestKeyShards >= 3 && progress.forestShrineUnlocked;
    case 'desert_silence':
      return progress.desertRelicCollected && progress.desertDeskCalibrated;
    case 'sunken_coast':
      return progress.sunkenChestRecovered && progress.sunkenLetterRead;
    case 'endless_meadow':
      return progress.meadowMonolithsActivated >= 3 && progress.meadowTruthRevealed;
  }
}

export interface BedSleepEvaluation {
  allowed: boolean;
  reason: 'daytime_rest' | 'quest_incomplete' | 'ok';
  hintAr: string;
  hintEn: string;
}

export function evaluateBedSleepAction(
  worldId: WorldId,
  timeOfDay: number,
  progress: WorldQuestProgress,
  fridge?: FridgeState,
): BedSleepEvaluation {
  if (!isNightTimeForSleep(timeOfDay)) {
    return {
      allowed: false,
      reason: 'daytime_rest',
      hintAr:
        'يمكنك الاستراحة فقط الآن — النوم والانتقال بين العوالم لا يحدثان إلا في الليل.',
      hintEn:
        'You can only rest for a moment in daylight — sleep and cabin shifting happen only at night.',
    };
  }

  if (!isWorldQuestComplete(worldId, progress, fridge)) {
    switch (worldId) {
      case 'plains_origin':
        return {
          allowed: false,
          reason: 'quest_incomplete',
          hintAr: 'اقرأ دفتر المراقب على الطاولة أولاً قبل النوم.',
          hintEn: 'Read the Caretaker Ledger on the study table before going to sleep.',
        };
      case 'vortex_island':
        if (!progress.vortexFishCaught) {
          return {
            allowed: false,
            reason: 'quest_incomplete',
            hintAr: 'لم تصطد سمكة الدوامة بعد! خذ الصنارة واركب القارب نحو الدوامة.',
            hintEn: 'You have not caught the Vortex Fish yet! Take the rod and row near the vortex.',
          };
        }
        if (!progress.vortexFishStoredInFridge || !fridge?.hasVortexFish) {
          return {
            allowed: false,
            reason: 'quest_incomplete',
            hintAr: 'ضع سمكة الدوامة داخل ثلاجة الكوخ أولاً قبل النوم.',
            hintEn: 'Store the Vortex Fish inside the cabin refrigerator before sleeping.',
          };
        }
        return {
          allowed: false,
          reason: 'quest_incomplete',
          hintAr: 'أغلق باب الثلاجة بإحكام بعد وضع السمكة قبل النوم.',
          hintEn: 'Close the refrigerator door firmly after storing the fish.',
        };
      case 'frozen_valley':
        return {
          allowed: false,
          reason: 'quest_incomplete',
          hintAr: 'اجمع بلورة النواة الجليدية من الكهف وضعها عند موقد الكوخ أولاً.',
          hintEn: 'Retrieve the Glacial Core Crystal and place it at the cabin hearth first.',
        };
      case 'forgotten_forest':
        return {
          allowed: false,
          reason: 'quest_incomplete',
          hintAr: 'اجمع الشظايا الثلاث وافتح المزار الحجري في الغابة قبل النوم.',
          hintEn: 'Collect all 3 Key Shards and unlock the Forest Shrine before sleeping.',
        };
      case 'desert_silence':
        return {
          allowed: false,
          reason: 'quest_incomplete',
          hintAr: 'اجلب قطعة الإسطرلاب من الواحة وعايرها على طاولة الكوخ أولاً.',
          hintEn: 'Bring the Astrolabe Relic from the Hidden Oasis and calibrate it on the desk first.',
        };
      case 'sunken_coast':
        return {
          allowed: false,
          reason: 'quest_incomplete',
          hintAr: 'استعد الصندوق من البرج الغارق واقرأ الرسالة المختومة أولاً.',
          hintEn: 'Recover the Brass Chest from the Submerged Tower and read the Sunken Letter first.',
        };
      case 'endless_meadow':
        return {
          allowed: false,
          reason: 'quest_incomplete',
          hintAr: 'فعّل الأعمدة الثلاثة واقرأ الحقيقة الأخيرة في الدفتر أولاً.',
          hintEn: 'Activate all 3 Survey Monoliths and read the final truth in the notebook first.',
        };
    }
  }

  return {
    allowed: true,
    reason: 'ok',
    hintAr: 'اكتملت مهمة هذا العالم. استعد للنوم والانتقال...',
    hintEn: 'World objective complete. Sleeping to shift the cabin...',
  };
}

export interface WorldObjectiveChecklistItem {
  label: string;
  done: boolean;
}

export interface WorldObjectiveSummary {
  title: string;
  summary: string;
  completed: boolean;
  checklist: WorldObjectiveChecklistItem[];
}

export function getWorldObjectiveStatus(
  worldId: WorldId,
  progress: WorldQuestProgress,
  fridge: FridgeState,
  lang: Language,
): WorldObjectiveSummary {
  const def = WORLD_DEFS[worldId];
  const title = lang === 'ar' ? def.titleAr : def.titleEn;
  const completed = isWorldQuestComplete(worldId, progress, fridge);

  let checklist: WorldObjectiveChecklistItem[] = [];
  let summary = '';

  switch (worldId) {
    case 'plains_origin':
      checklist = [
        {
          label: lang === 'ar' ? 'العثور على الخريطة القديمة' : 'Find the Old Paper Map',
          done: progress.plainsMapFound,
        },
        {
          label: lang === 'ar' ? 'دخول الكوخ الخشبي' : 'Enter the Wooden Cabin',
          done: progress.plainsCabinEntered,
        },
        {
          label: lang === 'ar' ? 'قراءة دفتر المراقب على الطاولة' : 'Read the Caretaker Ledger',
          done: progress.plainsLedgerRead,
        },
      ];
      summary = completed
        ? lang === 'ar'
          ? 'نم على السرير ليلاً للانتقال إلى العالم التالي'
          : 'Sleep in the bed at night to shift worlds'
        : checklist.find((c) => !c.done)?.label ?? '';
      break;

    case 'vortex_island':
      checklist = [
        {
          label: lang === 'ar' ? 'أخذ صنارة الصيد من الرصيف' : 'Take the Fishing Rod at the dock',
          done: progress.vortexFishingRodTaken,
        },
        {
          label: lang === 'ar' ? 'التجديف بالقارب قرب الدوامة' : 'Row the Boat near the Giant Vortex',
          done: progress.vortexBoatUsed,
        },
        {
          label: lang === 'ar' ? 'اصطياد سمكة الدوامة' : 'Catch the Vortex Fish',
          done: progress.vortexFishCaught,
        },
        {
          label:
            lang === 'ar'
              ? 'وضع السمكة في الثلاجة وإغلاق بابها'
              : 'Store fish in the Fridge & close door',
          done:
            progress.vortexFishStoredInFridge &&
            fridge.hasVortexFish &&
            !fridge.isOpen,
        },
      ];
      summary = completed
        ? lang === 'ar'
          ? 'سمكة الدوامة محفوظة في الثلاجة — نم ليلاً للانتقال'
          : 'Vortex Fish stored safely — sleep at night to shift'
        : checklist.find((c) => !c.done)?.label ?? '';
      break;

    case 'frozen_valley':
      checklist = [
        {
          label:
            lang === 'ar'
              ? 'استخراج البلورة من كهف الجليد'
              : 'Collect Glacial Core Crystal in Ice Cave',
          done: progress.frozenCrystalCollected,
        },
        {
          label:
            lang === 'ar'
              ? 'تثبيت البلورة عند موقد الكوخ'
              : 'Place Crystal at Cabin Hearth',
          done: progress.frozenHearthPlaced,
        },
      ];
      summary = completed
        ? lang === 'ar'
          ? 'الموقد مستقر — نم ليلاً للانتقال'
          : 'Hearth stabilized — sleep at night to shift'
        : checklist.find((c) => !c.done)?.label ?? '';
      break;

    case 'forgotten_forest':
      checklist = [
        {
          label:
            lang === 'ar'
              ? `جمع شظايا المفتاح (${progress.forestKeyShards}/3)`
              : `Collect Key Shards (${progress.forestKeyShards}/3)`,
          done: progress.forestKeyShards >= 3,
        },
        {
          label:
            lang === 'ar'
              ? 'فتح المزار الحجري المغلق'
              : 'Unlock the Sealed Forest Shrine',
          done: progress.forestShrineUnlocked,
        },
      ];
      summary = completed
        ? lang === 'ar'
          ? 'انفتح المزار — نم ليلاً داخل الكوخ'
          : 'Shrine unlocked — sleep at night inside the cabin'
        : checklist.find((c) => !c.done)?.label ?? '';
      break;

    case 'desert_silence':
      checklist = [
        {
          label:
            lang === 'ar'
              ? 'الوصول إلى الواحة وأخذ الإسطرلاب'
              : 'Reach Hidden Oasis & collect Astrolabe',
          done: progress.desertRelicCollected,
        },
        {
          label:
            lang === 'ar'
              ? 'معايرة الإسطرلاب على طاولة الكوخ'
              : 'Calibrate Astrolabe on Cabin Desk',
          done: progress.desertDeskCalibrated,
        },
      ];
      summary = completed
        ? lang === 'ar'
          ? 'تمت المعايرة — نم ليلاً للانتقال'
          : 'Calibrated — sleep at night to shift'
        : checklist.find((c) => !c.done)?.label ?? '';
      break;

    case 'sunken_coast':
      checklist = [
        {
          label:
            lang === 'ar'
              ? 'استعادة الصندوق من البرج الغارق'
              : 'Recover Brass Chest at Submerged Tower',
          done: progress.sunkenChestRecovered,
        },
        {
          label:
            lang === 'ar'
              ? 'قراءة الرسالة الغارقة المختومة'
              : 'Read the Sealed Sunken Letter',
          done: progress.sunkenLetterRead,
        },
      ];
      summary = completed
        ? lang === 'ar'
          ? 'قرأت الرسالة — نم ليلاً للانتقال'
          : 'Letter read — sleep at night to shift'
        : checklist.find((c) => !c.done)?.label ?? '';
      break;

    case 'endless_meadow':
      checklist = [
        {
          label:
            lang === 'ar'
              ? `تفعيل الأعمدة الثلاثة (${progress.meadowMonolithsActivated}/3)`
              : `Activate Survey Monoliths (${progress.meadowMonolithsActivated}/3)`,
          done: progress.meadowMonolithsActivated >= 3,
        },
        {
          label:
            lang === 'ar'
              ? 'كشف الحقيقة الأخيرة في الدفتر'
              : 'Reveal the Final Truth in Notebook',
          done: progress.meadowTruthRevealed,
        },
      ];
      summary = completed
        ? lang === 'ar'
          ? 'اكتملت الحقيقة — يمكنك النوم وقتما تشاء'
          : 'The truth is revealed — sleep whenever night falls'
        : checklist.find((c) => !c.done)?.label ?? '';
      break;
  }

  return { title, summary, completed, checklist };
}
