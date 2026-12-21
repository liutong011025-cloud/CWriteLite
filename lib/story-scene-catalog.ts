import type { AudioMood } from './story-performance';

export const SCENE_CATALOG_VERSION = 'v3-phase1';

export const SCENE_REALMS = ['outdoor', 'indoor', 'underwater', 'space'] as const;
export type SceneRealm = (typeof SCENE_REALMS)[number];

export const SCENE_TIMES_OF_DAY = ['day', 'sunset', 'night'] as const;
export type SceneTimeOfDay = (typeof SCENE_TIMES_OF_DAY)[number];

export const SCENE_WEATHERS = ['clear', 'cloudy', 'rain', 'storm', 'snow', 'fog'] as const;
export type SceneWeather = (typeof SCENE_WEATHERS)[number];

export const SCENE_ACCENTS = ['autumn_leaves', 'cherry_blossoms', 'fireflies'] as const;
export type SceneAccent = (typeof SCENE_ACCENTS)[number];

export type SceneCatalogCategory =
  | 'school'
  | 'nature'
  | 'coastal'
  | 'fantasy'
  | 'home'
  | 'adventure'
  | 'civic'
  | 'space';

export type SceneWindowRect = {
  /** Normalized left coordinate [0..1] */
  x: number;
  /** Normalized top coordinate [0..1] */
  y: number;
  /** Normalized width [0..1] */
  w: number;
  /** Normalized height [0..1] */
  h: number;
};

export type SceneWindowMask = {
  /** Primary normalized window opening in background image coordinates */
  windowRect: SceneWindowRect;
  /** Optional additional window pane openings in normalized coordinates */
  rects?: readonly SceneWindowRect[];
};

export type SceneCatalogEntry = {
  id: string;
  label: string;
  labelZh: string;
  category: SceneCatalogCategory;
  realm: SceneRealm;
  tags: readonly string[];
  keywords: {
    en: readonly string[];
    zh: readonly string[];
  };
  moods: readonly AudioMood[];
  keys: {
    day: string;
    sunset?: string;
    night?: string;
  };
  windowMask?: SceneWindowMask;
  allowedByTime: readonly SceneTimeOfDay[];
  accents: readonly SceneAccent[];
};

export type RankedSceneCandidate = {
  entry: SceneCatalogEntry;
  score: number;
  directKeywordScore: number;
  matchedTerms: string[];
};

/**
 * Unified v3 Scene Catalog (Phase 1):
 * - 6 newly illustrated 1080p WebP locations (4 outdoor x 3 lighting keys + 2 indoor with window masks)
 * - All 8 existing adventure/farm scenes preserved for 100% backward compatibility.
 */
export const SCENE_CATALOG_V3: readonly SceneCatalogEntry[] = [
  // === Phase 1: 4 Outdoor Locations (1080p WebP x day/sunset/night) ===
  {
    id: 'school-playground',
    label: 'School Playground',
    labelZh: '校園操場',
    category: 'school',
    realm: 'outdoor',
    tags: ['school', 'playground', 'courtyard', 'recess', 'swings', 'campus', 'outdoor'],
    keywords: {
      en: [
        'playground',
        'schoolyard',
        'school yard',
        'recess',
        'swing',
        'swings',
        'slide',
        'courtyard',
        'campus',
        'basketball',
        'track',
        'field day',
        'school gate',
        'school',
      ],
      zh: ['校園', '操場', '學校', '遊樂場', '鞦韆', '滑梯', '課間', '小息', '運動場', '校門'],
    },
    moods: ['playful', 'gentle', 'triumphant'],
    keys: {
      day: '/scenes/v3/school-playground/day.webp',
      sunset: '/scenes/v3/school-playground/sunset.webp',
      night: '/scenes/v3/school-playground/night.webp',
    },
    allowedByTime: ['day', 'sunset', 'night'],
    accents: ['autumn_leaves', 'cherry_blossoms', 'fireflies'],
  },
  {
    id: 'enchanted-forest',
    label: 'Enchanted Forest Path',
    labelZh: '森林小徑',
    category: 'nature',
    realm: 'outdoor',
    tags: ['forest', 'woods', 'path', 'trees', 'enchanted', 'glade', 'nature', 'magic'],
    keywords: {
      en: [
        'enchanted forest',
        'forest',
        'woods',
        'woodland',
        'trail',
        'path',
        'oak',
        'glade',
        'clearing',
        'moss',
        'wildflower',
        'lantern',
        'trees',
        'grove',
      ],
      zh: ['森林', '小徑', '樹林', '魔法森林', '林間', '大樹', '草地', '林中', '樹下', '山林'],
    },
    moods: ['mysterious', 'gentle', 'playful', 'tense'],
    keys: {
      day: '/scenes/v3/enchanted-forest/day.webp',
      sunset: '/scenes/v3/enchanted-forest/sunset.webp',
      night: '/scenes/v3/enchanted-forest/night.webp',
    },
    allowedByTime: ['day', 'sunset', 'night'],
    accents: ['autumn_leaves', 'cherry_blossoms', 'fireflies'],
  },
  {
    id: 'sunny-beach',
    label: 'Sunny Beach & Lighthouse',
    labelZh: '海邊沙灘',
    category: 'coastal',
    realm: 'outdoor',
    tags: ['beach', 'sand', 'coast', 'seaside', 'shore', 'waves', 'palm', 'lighthouse', 'island'],
    keywords: {
      en: [
        'beach',
        'sand',
        'sandy',
        'seaside',
        'shore',
        'shoreline',
        'coast',
        'lighthouse',
        'palm',
        'seashell',
        'shell',
        'sandcastle',
        'waves',
        'island',
        'picnic by the sea',
      ],
      zh: ['海邊', '沙灘', '海灘', '海岸', '貝殼', '燈塔', '浪花', '海浪', '海風', '小島', '椰樹'],
    },
    moods: ['playful', 'gentle', 'triumphant'],
    keys: {
      day: '/scenes/v3/sunny-beach/day.webp',
      sunset: '/scenes/v3/sunny-beach/sunset.webp',
      night: '/scenes/v3/sunny-beach/night.webp',
    },
    allowedByTime: ['day', 'sunset', 'night'],
    accents: ['fireflies'],
  },
  {
    id: 'magic-castle',
    label: 'Magic Castle Courtyard',
    labelZh: '魔法城堡',
    category: 'fantasy',
    realm: 'outdoor',
    tags: ['castle', 'palace', 'kingdom', 'fairytale', 'magic', 'tower', 'courtyard', 'royal'],
    keywords: {
      en: [
        'castle',
        'palace',
        'kingdom',
        'fortress',
        'tower',
        'spire',
        'dragon',
        'knight',
        'princess',
        'prince',
        'king',
        'queen',
        'wizard',
        'magic',
        'fairytale',
        'throne',
      ],
      zh: ['城堡', '魔法城堡', '王宮', '皇宮', '王國', '公主', '王子', '騎士', '巫師', '高塔', '童話'],
    },
    moods: ['triumphant', 'mysterious', 'tense', 'playful'],
    keys: {
      day: '/scenes/v3/magic-castle/day.webp',
      sunset: '/scenes/v3/magic-castle/sunset.webp',
      night: '/scenes/v3/magic-castle/night.webp',
    },
    allowedByTime: ['day', 'sunset', 'night'],
    accents: ['autumn_leaves', 'cherry_blossoms', 'fireflies'],
  },

  // === Phase 1: 2 Indoor Locations (1080p WebP day base + normalized windowRect) ===
  {
    id: 'cozy-classroom',
    label: 'Cozy Classroom',
    labelZh: '溫馨教室',
    category: 'school',
    realm: 'indoor',
    tags: ['classroom', 'class', 'chalkboard', 'desk', 'teacher', 'study', 'lesson', 'indoor'],
    keywords: {
      en: [
        'classroom',
        'chalkboard',
        'blackboard',
        'desk',
        'desks',
        'teacher',
        'lesson',
        'homework',
        'classmate',
        'classmates',
        'study',
        'reading',
        'library',
        'bell',
        'quiz',
        'exam',
      ],
      zh: ['教室', '課室', '班房', '黑板', '課桌', '老師', '上課', '同學', '書桌', '功課', '圖書角'],
    },
    moods: ['gentle', 'playful', 'tense'],
    keys: {
      day: '/scenes/v3/cozy-classroom/day.webp',
    },
    windowMask: {
      windowRect: { x: 0.464, y: 0.158, w: 0.412, h: 0.348 },
    },
    allowedByTime: ['day', 'sunset', 'night'],
    accents: ['autumn_leaves', 'cherry_blossoms', 'fireflies'],
  },
  {
    id: 'storybook-bedroom',
    label: 'Storybook Bedroom',
    labelZh: '溫馨臥室',
    category: 'home',
    realm: 'indoor',
    tags: ['bedroom', 'room', 'home', 'bed', 'bedtime', 'pillow', 'cozy', 'window', 'indoor'],
    keywords: {
      en: [
        'bedroom',
        'bed',
        'bedtime',
        'pillow',
        'blanket',
        'quilt',
        'sleep',
        'asleep',
        'wake up',
        'woke up',
        'dream',
        'pajamas',
        'home',
        'room',
        'house',
        'window',
      ],
      zh: ['臥室', '睡房', '房間', '家裡', '家裏', '回家', '床上', '棉被', '枕頭', '睡覺', '睡前', '夢見', '窗邊', '窗外'],
    },
    moods: ['gentle', 'mysterious', 'playful'],
    keys: {
      day: '/scenes/v3/storybook-bedroom/day.webp',
    },
    windowMask: {
      windowRect: { x: 0.308, y: 0.114, w: 0.376, h: 0.39 },
    },
    allowedByTime: ['day', 'sunset', 'night'],
    accents: ['autumn_leaves', 'cherry_blossoms', 'fireflies'],
  },

  // === Legacy Adventure & Farm Scenes (Preserved for 100% backward compatibility) ===
  {
    id: 'rainforest',
    label: 'Rainforest & Treehouse',
    labelZh: '熱帶雨林與樹屋',
    category: 'nature',
    realm: 'outdoor',
    tags: ['rainforest', 'jungle', 'treehouse', 'waterfall', 'vines', 'tropical'],
    keywords: {
      en: ['rainforest', 'jungle', 'treehouse', 'waterfall', 'vine', 'vines', 'tropical', 'parrot', 'monkey'],
      zh: ['雨林', '熱帶雨林', '叢林', '樹屋', '瀑布', '藤蔓'],
    },
    moods: ['playful', 'mysterious', 'gentle'],
    keys: {
      day: '/adventure/scene-rainforest.webp',
    },
    allowedByTime: ['day', 'sunset', 'night'],
    accents: ['fireflies'],
  },
  {
    id: 'wetlands',
    label: 'Rivers & Wooden Bridge',
    labelZh: '河畔木橋與濕地',
    category: 'nature',
    realm: 'outdoor',
    tags: ['river', 'bridge', 'wetlands', 'pond', 'lake', 'lotus', 'stream', 'creek'],
    keywords: {
      en: ['river', 'bridge', 'wetland', 'wetlands', 'pond', 'lake', 'stream', 'creek', 'lily', 'lotus', 'marsh', 'swamp', 'boat'],
      zh: ['河流', '小河', '河邊', '木橋', '小橋', '濕地', '池塘', '湖邊', '蓮花', '溪流'],
    },
    moods: ['gentle', 'mysterious', 'playful'],
    keys: {
      day: '/adventure/scene-wetlands.webp',
    },
    allowedByTime: ['day', 'sunset', 'night'],
    accents: ['autumn_leaves', 'cherry_blossoms', 'fireflies'],
  },
  {
    id: 'ocean',
    label: 'Ocean & Coral Reef',
    labelZh: '深海珊瑚礁',
    category: 'coastal',
    realm: 'underwater',
    tags: ['ocean', 'sea', 'coral', 'whale', 'underwater', 'reef', 'submarine', 'dolphin'],
    keywords: {
      en: ['ocean', 'underwater', 'coral', 'reef', 'whale', 'shark', 'dolphin', 'submarine', 'mermaid', 'octopus', 'deep sea', 'sea'],
      zh: ['海洋', '海底', '深海', '珊瑚', '鯨魚', '海豚', '潛水艇', '美人魚', '魚群'],
    },
    moods: ['mysterious', 'gentle', 'playful'],
    keys: {
      day: '/adventure/scene-ocean.webp',
    },
    allowedByTime: ['day', 'night'],
    accents: [],
  },
  {
    id: 'space',
    label: 'Space & Alien Planets',
    labelZh: '外太空星球',
    category: 'space',
    realm: 'space',
    tags: ['space', 'planet', 'rocket', 'stars', 'galaxy', 'moon', 'alien', 'astronaut'],
    keywords: {
      en: ['space', 'planet', 'planets', 'rocket', 'stars', 'galaxy', 'moon', 'alien', 'aliens', 'astronaut', 'shuttle', 'spaceship', 'cosmos', 'orbit'],
      zh: ['太空', '宇宙', '星球', '火箭', '太空船', '銀河', '月球', '外星人', '宇航員', '星空'],
    },
    moods: ['mysterious', 'triumphant', 'tense'],
    keys: {
      day: '/adventure/scene-space.webp',
    },
    allowedByTime: ['night'],
    accents: [],
  },
  {
    id: 'polar',
    label: 'Polar Ice & Glacier',
    labelZh: '極地冰川',
    category: 'adventure',
    realm: 'outdoor',
    tags: ['polar', 'arctic', 'penguin', 'glacier', 'iceberg', 'igloo', 'ice'],
    keywords: {
      en: ['polar', 'arctic', 'antarctic', 'penguin', 'penguins', 'glacier', 'iceberg', 'igloo', 'aurora', 'seal'],
      zh: ['極地', '北極', '南極', '企鵝', '冰川', '冰山', '冰屋', '極光'],
    },
    moods: ['mysterious', 'gentle', 'triumphant'],
    keys: {
      day: '/adventure/scene-polar.webp',
    },
    allowedByTime: ['day', 'sunset', 'night'],
    accents: [],
  },
  {
    id: 'winter',
    label: 'Winter & Snowy Village',
    labelZh: '冬日雪村',
    category: 'adventure',
    realm: 'outdoor',
    tags: ['winter', 'snow', 'snowman', 'frost', 'sled', 'cold', 'village'],
    keywords: {
      en: ['winter', 'snow', 'snowy', 'snowman', 'frost', 'sled', 'blizzard', 'ski', 'snowball', 'fireplace', 'christmas'],
      zh: ['冬天', '冬日', '雪地', '雪人', '雪村', '下雪', '滑雪', '暴風雪', '冰天雪地'],
    },
    moods: ['gentle', 'playful', 'mysterious'],
    keys: {
      day: '/adventure/scene-winter.webp',
    },
    allowedByTime: ['day', 'sunset', 'night'],
    accents: ['fireflies'],
  },
  {
    id: 'museum',
    label: 'Earth & Dinosaur Museum',
    labelZh: '恐龍與自然博物館',
    category: 'civic',
    realm: 'indoor',
    tags: ['museum', 'dinosaur', 'fossil', 'gallery', 'exhibit', 'indoor'],
    keywords: {
      en: ['museum', 'dinosaur', 'dinosaurs', 'fossil', 'fossils', 'exhibit', 'gallery', 'statue', 'skeleton', 'artifact'],
      zh: ['博物館', '恐龍', '化石', '展覽', '展館', '畫廊', '雕像'],
    },
    moods: ['mysterious', 'playful', 'gentle'],
    keys: {
      day: '/adventure/scene-museum.webp',
    },
    allowedByTime: ['day', 'night'],
    accents: [],
  },
  {
    id: 'farm',
    label: 'Sunny Storybook Farm',
    labelZh: '陽光童話農場',
    category: 'nature',
    realm: 'outdoor',
    tags: ['farm', 'barn', 'meadow', 'field', 'village', 'cottage', 'orchard'],
    keywords: {
      en: ['farm', 'barn', 'meadow', 'field', 'orchard', 'chicken', 'duck', 'cow', 'sheep', 'harvest', 'cottage', 'village', 'garden'],
      zh: ['農場', '農莊', '田野', '穀倉', '果園', '村莊', '小鴨', '小雞', '花園', '牧場'],
    },
    moods: ['playful', 'gentle', 'triumphant'],
    keys: {
      day: '/farm-home-background.webp',
    },
    allowedByTime: ['day', 'sunset', 'night'],
    accents: ['autumn_leaves', 'cherry_blossoms', 'fireflies'],
  },
];

const ENTRY_BY_ID = new Map<string, SceneCatalogEntry>();
const ENTRY_BY_URL = new Map<string, SceneCatalogEntry>();
const ALL_CATALOG_URLS = new Set<string>();

for (const entry of SCENE_CATALOG_V3) {
  ENTRY_BY_ID.set(entry.id, entry);
  for (const url of [entry.keys.day, entry.keys.sunset, entry.keys.night]) {
    if (url) {
      ENTRY_BY_URL.set(url, entry);
      ALL_CATALOG_URLS.add(url);
    }
  }
}

export function getSceneCatalogEntryById(id: string | null | undefined): SceneCatalogEntry | undefined {
  if (!id) return undefined;
  return ENTRY_BY_ID.get(id.trim());
}

export function getSceneCatalogEntryByUrl(url: string | null | undefined): SceneCatalogEntry | undefined {
  if (!url) return undefined;
  return ENTRY_BY_URL.get(url.trim());
}

export function isValidSceneCatalogUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return ALL_CATALOG_URLS.has(url.trim());
}

export function resolveSceneKeyUrl(entry: SceneCatalogEntry, timeOfDay: SceneTimeOfDay): string {
  if (timeOfDay === 'night' && entry.keys.night) return entry.keys.night;
  if (timeOfDay === 'sunset' && entry.keys.sunset) return entry.keys.sunset;
  return entry.keys.day;
}

export function normalizeSceneRealm(raw: unknown, fallback: SceneRealm = 'outdoor'): SceneRealm {
  if (typeof raw === 'string' && SCENE_REALMS.includes(raw as SceneRealm)) {
    return raw as SceneRealm;
  }
  return fallback;
}

export function normalizeSceneTimeOfDay(
  raw: unknown,
  fallback: SceneTimeOfDay = 'day',
): SceneTimeOfDay {
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase();
    if (SCENE_TIMES_OF_DAY.includes(lower as SceneTimeOfDay)) {
      return lower as SceneTimeOfDay;
    }
    if (lower === 'dawn' || lower === 'dusk' || lower === 'evening' || lower === 'twilight') {
      return 'sunset';
    }
    if (lower === 'midnight' || lower === 'moonlight') {
      return 'night';
    }
    if (lower === 'morning' || lower === 'noon' || lower === 'afternoon') {
      return 'day';
    }
  }
  return fallback;
}

export function normalizeSceneWeather(
  raw: unknown,
  fallback: SceneWeather = 'clear',
): SceneWeather {
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase();
    if (SCENE_WEATHERS.includes(lower as SceneWeather)) {
      return lower as SceneWeather;
    }
    if (lower === 'sunny' || lower === 'none') return 'clear';
    if (lower === 'rainy' || lower === 'drizzle') return 'rain';
    if (lower === 'thunder' || lower === 'thunderstorm' || lower === 'lightning') return 'storm';
    if (lower === 'snowy' || lower === 'blizzard') return 'snow';
    if (lower === 'mist' || lower === 'misty' || lower === 'foggy') return 'fog';
    if (lower === 'overcast') return 'cloudy';
  }
  return fallback;
}

export function normalizeSceneAccents(raw: unknown): SceneAccent[] {
  if (!Array.isArray(raw)) return [];
  const out: SceneAccent[] = [];
  const seen = new Set<SceneAccent>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const normalized = item.trim().toLowerCase() as SceneAccent;
    if (SCENE_ACCENTS.includes(normalized) && !seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
      if (out.length >= 2) break;
    }
  }
  return out;
}

/**
 * Enforces physical realm rules for weather:
 * - underwater & space: NEVER allow precipitation, clouds, or fog (always 'clear')
 * - indoor WITHOUT windowMask: NEVER allow precipitation or outdoor clouds/fog inside a closed room ('clear')
 * - indoor WITH windowMask: weather is permitted because the renderer clips it strictly to the window pane!
 * - outdoor: all 6 weathers allowed.
 */
export function sanitizeWeatherForRealm(
  weather: SceneWeather,
  realm: SceneRealm,
  hasWindowMask: boolean,
): SceneWeather {
  if (realm === 'underwater' || realm === 'space') {
    return 'clear';
  }
  if (realm === 'indoor' && !hasWindowMask) {
    return 'clear';
  }
  return weather;
}

/**
 * Enforces physical realm rules for seasonal accents:
 * - underwater & space: no leaves, cherry blossoms, or outdoor fireflies
 * - indoor WITHOUT windowMask: never autumn leaves or cherry blossoms inside a closed room
 * - indoor WITH windowMask: accents allowed (clipped strictly to window pane by renderer)
 */
export function sanitizeAccentsForRealm(
  accents: readonly SceneAccent[],
  realm: SceneRealm,
  hasWindowMask: boolean,
  allowedAccents?: readonly SceneAccent[],
): SceneAccent[] {
  if (realm === 'underwater' || realm === 'space') {
    return [];
  }
  const allowedSet = allowedAccents ? new Set(allowedAccents) : null;
  const out: SceneAccent[] = [];
  for (const accent of accents) {
    if (realm === 'indoor' && !hasWindowMask && accent !== 'fireflies') {
      continue;
    }
    if (allowedSet && !allowedSet.has(accent)) {
      continue;
    }
    if (!out.includes(accent)) {
      out.push(accent);
      if (out.length >= 2) break;
    }
  }
  return out;
}

export function sanitizeTimeOfDayForEntry(
  timeOfDay: SceneTimeOfDay,
  entry?: SceneCatalogEntry,
): SceneTimeOfDay {
  if (!entry || entry.allowedByTime.length === 0) return timeOfDay;
  if (entry.allowedByTime.includes(timeOfDay)) return timeOfDay;
  return entry.allowedByTime[0];
}

export function sanitizeWindowMask(raw: unknown): SceneWindowMask | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const rec = raw as Record<string, unknown>;
  const parseRect = (v: unknown): SceneWindowRect | null => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const r = v as Record<string, unknown>;
    const x = Number(r.x);
    const y = Number(r.y);
    const w = Number(r.w);
    const h = Number(r.h);
    if (![x, y, w, h].every(Number.isFinite)) return null;
    if (w <= 0.01 || h <= 0.01) return null;
    const cx = Math.max(0, Math.min(0.99, x));
    const cy = Math.max(0, Math.min(0.99, y));
    const cw = Math.max(0.01, Math.min(1 - cx, w));
    const ch = Math.max(0.01, Math.min(1 - cy, h));
    return { x: cx, y: cy, w: cw, h: ch };
  };

  const primary = parseRect(rec.windowRect);
  if (!primary) return undefined;
  const extras = Array.isArray(rec.rects)
    ? rec.rects.map(parseRect).filter((r): r is SceneWindowRect => Boolean(r))
    : undefined;
  return extras && extras.length > 0
    ? { windowRect: primary, rects: extras }
    : { windowRect: primary };
}

// === Bilingual (EN + ZH) Text Inference Helpers ===

const NIGHT_PATTERN =
  /\b(?:night|midnight|moon|moonlight|starry|stars|bedtime|darkness|dark|owl|sleep|asleep|lullaby)\b|夜晚|晚上|夜裡|夜裏|深夜|黑夜|月光|月亮|星空|睡前|入夜|午夜/iu;
const SUNSET_PATTERN =
  /\b(?:sunset|dusk|evening|twilight|golden hour|sundown|afternoon glow|orange sky|dawn|sunrise)\b|黃昏|夕陽|傍晚|日落|晚霞|落日|餘暉|余晖|黎明|日出/iu;
const DAY_PATTERN =
  /\b(?:morning|noon|midday|sunny|daytime|bright sky|sunshine|afternoon)\b|白天|早上|上午|中午|正午|晴天|陽光|阳光|清晨/iu;

export function inferTimeOfDayFromText(
  text: string,
  fallback: SceneTimeOfDay = 'day',
): SceneTimeOfDay {
  const sample = text.trim();
  if (!sample) return fallback;
  if (NIGHT_PATTERN.test(sample)) return 'night';
  if (SUNSET_PATTERN.test(sample)) return 'sunset';
  if (DAY_PATTERN.test(sample)) return 'day';
  return fallback;
}

const STORM_PATTERN =
  /\b(?:storm|stormy|thunder|thunderstorm|lightning|tempest|gale)\b|暴風雨|暴风雨|雷雨|打雷|閃電|闪电|雷鳴|雷鸣/iu;
const RAIN_PATTERN =
  /\b(?:rain|rainy|raining|rained|drizzle|shower|puddle|puddles|umbrella|raindrops|downpour)\b|下雨|雨天|雨滴|雨水|大雨|小雨|細雨|细雨|雨傘|雨伞|水窪|水洼/iu;
const SNOW_PATTERN =
  /\b(?:snow|snowy|snowing|snowflake|snowflakes|blizzard|snowman|frost|snowfall|winter)\b|下雪|雪花|大雪|白雪|積雪|积雪|雪人|暴風雪|暴风雪|冬雪/iu;
const FOG_PATTERN =
  /\b(?:fog|foggy|mist|misty|haze|hazy)\b|大霧|大雾|霧氣|雾气|迷霧|迷雾|薄霧|薄雾/iu;
const CLOUDY_PATTERN =
  /\b(?:cloud|cloudy|clouds|overcast|grey sky|gray sky)\b|多雲|多云|陰天|阴天|烏雲|乌云|雲層|云层/iu;

export function inferWeatherFromText(text: string): SceneWeather {
  const sample = text.trim();
  if (!sample) return 'clear';
  if (STORM_PATTERN.test(sample)) return 'storm';
  if (RAIN_PATTERN.test(sample)) return 'rain';
  if (SNOW_PATTERN.test(sample)) return 'snow';
  if (FOG_PATTERN.test(sample)) return 'fog';
  if (CLOUDY_PATTERN.test(sample)) return 'cloudy';
  return 'clear';
}

const AUTUMN_PATTERN =
  /\b(?:autumn|fall leaves|falling leaves|maple|maple leaf|crisp leaves|october|november)\b|秋天|秋日|楓葉|枫叶|落葉|落叶|秋風|秋风/iu;
const CHERRY_PATTERN =
  /\b(?:cherry blossom|cherry blossoms|sakura|spring petals|pink petals|blossoms)\b|櫻花|樱花|花瓣|春風|春风|春天/iu;
const FIREFLY_PATTERN =
  /\b(?:firefl\w*|glowworm|magic\w*|lantern\w*|sparkl\w*|enchant\w*|fairy light)\b|螢火蟲|萤火虫|魔法|發光|发光|燈籠|灯笼|星火/iu;

export function inferAccentsFromText(
  text: string,
  timeOfDay: SceneTimeOfDay,
): SceneAccent[] {
  const accents: SceneAccent[] = [];
  if (AUTUMN_PATTERN.test(text)) accents.push('autumn_leaves');
  if (CHERRY_PATTERN.test(text)) accents.push('cherry_blossoms');
  if (FIREFLY_PATTERN.test(text) || (timeOfDay === 'night' && accents.length === 0)) {
    accents.push('fireflies');
  }
  return accents.slice(0, 2);
}

// === Stage 1: Bilingual EN/ZH Retrieval + Semantic Continuity Ranking ===

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchEnglishKeyword(lowerText: string, keyword: string): boolean {
  const clean = keyword.trim().toLowerCase();
  if (!clean) return false;
  // Multi-word phrases match directly on word boundaries; single words allow simple plural/suffix matching
  if (clean.includes(' ')) {
    return new RegExp(`\\b${escapeRegExp(clean)}\\b`, 'iu').test(lowerText);
  }
  return new RegExp(`\\b${escapeRegExp(clean)}(?:s|es|ed|ing)?\\b`, 'iu').test(lowerText);
}

/**
 * Deterministic Stage-1 bilingual (EN + ZH) scene matcher with semantic continuity.
 * Scores all v3 catalog entries and returns the Top-K (default 4) candidates
 * for Stage-2 single-call AI Director selection.
 */
export function rankSceneCandidatesForScene(params: {
  sceneText: string;
  sceneName?: string;
  title?: string;
  previousLocationId?: string | null;
  topK?: number;
}): RankedSceneCandidate[] {
  const topK = Math.max(1, Math.min(SCENE_CATALOG_V3.length, params.topK ?? 4));
  const primarySample = `${params.sceneName ?? ''} ${params.sceneText ?? ''}`.trim();
  const lowerPrimary = primarySample.toLowerCase();
  const lowerTitle = (params.title ?? '').trim().toLowerCase();
  const prevEntry = getSceneCatalogEntryById(params.previousLocationId);

  const rawScored: RankedSceneCandidate[] = SCENE_CATALOG_V3.map((entry) => {
    let directKeywordScore = 0;
    let titleBonus = 0;
    const matchedTerms: string[] = [];

    for (const kw of entry.keywords.en) {
      if (matchEnglishKeyword(lowerPrimary, kw)) {
        // Multi-word or specific phrase gets higher precision score
        directKeywordScore += kw.includes(' ') ? 6.5 : 4.2;
        matchedTerms.push(kw);
      } else if (lowerTitle && matchEnglishKeyword(lowerTitle, kw)) {
        titleBonus += 1.4;
      }
    }

    for (const kw of entry.keywords.zh) {
      if (primarySample.includes(kw)) {
        directKeywordScore += kw.length >= 3 ? 6.5 : 4.8;
        matchedTerms.push(kw);
      } else if (params.title && params.title.includes(kw)) {
        titleBonus += 1.6;
      }
    }

    for (const tag of entry.tags) {
      if (!matchedTerms.includes(tag) && matchEnglishKeyword(lowerPrimary, tag)) {
        directKeywordScore += 1.8;
        matchedTerms.push(tag);
      }
    }

    return {
      entry,
      score: directKeywordScore + Math.min(titleBonus, 3.6),
      directKeywordScore,
      matchedTerms,
    };
  });

  const maxDirectScore = Math.max(0, ...rawScored.map((s) => s.directKeywordScore));
  const hasExplicitNewLocation = maxDirectScore >= 4.0;

  const finalScored = rawScored.map((item) => {
    let continuityBonus = 0;
    if (prevEntry) {
      if (item.entry.id === prevEntry.id) {
        // Carry strong continuity when current scene does not name a new location;
        // still keep previous location in Top-4 as a coherent anchor when transitioning.
        continuityBonus = hasExplicitNewLocation ? 1.2 : 6.0;
      } else if (item.entry.category === prevEntry.category) {
        continuityBonus = 0.6;
      }
    }
    return {
      ...item,
      score: Number((item.score + continuityBonus).toFixed(2)),
    };
  });

  finalScored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return SCENE_CATALOG_V3.indexOf(a.entry) - SCENE_CATALOG_V3.indexOf(b.entry);
  });

  return finalScored.slice(0, topK);
}

/**
 * Deterministic fallback best location match for a scene text (EN/ZH),
 * supporting optional semantic continuity from the previous scene.
 */
export function matchBestSceneEntry(
  text: string,
  options?: {
    sceneName?: string;
    title?: string;
    previousLocationId?: string | null;
    fallbackLocationId?: string;
  },
): SceneCatalogEntry {
  const ranked = rankSceneCandidatesForScene({
    sceneText: text,
    sceneName: options?.sceneName,
    title: options?.title,
    previousLocationId: options?.previousLocationId,
    topK: 4,
  });
  if (ranked[0] && ranked[0].score > 0) {
    return ranked[0].entry;
  }
  const prev = getSceneCatalogEntryById(options?.previousLocationId);
  if (prev) return prev;
  return (
    getSceneCatalogEntryById(options?.fallbackLocationId ?? 'enchanted-forest') ??
    SCENE_CATALOG_V3[0]
  );
}
