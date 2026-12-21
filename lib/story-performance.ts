import { adventureTopic } from './adventure-topics';
import { DRAMA_MAX_SCALE, DRAMA_MIN_SCALE, sceneTitle } from './drama';
import { STAGES, type CanvasNode, type Character, type DramaProject, type StoryCanvas } from './types';

export const PERFORMANCE_SCHEMA_VERSION = 1;
export const PERFORMANCE_HASH_VERSION = 'story-performance-v1';
export const FALLBACK_BACKGROUND = '/adventure/scene-rainforest.webp';

const SCENE_ASSET_MATCHERS: ReadonlyArray<{ pattern: RegExp; background: string }> = [
  { pattern: /\b(?:space|planet\w*|rocket\w*|star\w*|galaxy|moon|alien\w*|astronaut\w*|shuttle)\b/iu, background: '/adventure/scene-space.webp' },
  { pattern: /\b(?:ocean|sea|coral|whale\w*|shark\w*|dolphin\w*|submarine|reef|beach|island)\b/iu, background: '/adventure/scene-ocean.webp' },
  { pattern: /\b(?:polar|arctic|antarctic|penguin\w*|glacier|iceberg|igloo)\b/iu, background: '/adventure/scene-polar.webp' },
  { pattern: /\b(?:winter|snow\w*|frost\w*|sled\w*|blizzard|ski\w*)\b/iu, background: '/adventure/scene-winter.webp' },
  { pattern: /\b(?:river\w*|bridge\w*|wetland\w*|pond\w*|lake\w*|stream\w*|creek|lily|lotus|marsh|swamp)\b/iu, background: '/adventure/scene-wetlands.webp' },
  { pattern: /\b(?:museum|dinosaur\w*|fossil\w*|exhibit\w*|gallery|statue\w*)\b/iu, background: '/adventure/scene-museum.webp' },
  { pattern: /\b(?:farm\w*|barn|meadow|field\w*|orchard|chicken\w*|duck\w*)\b/iu, background: '/farm-home-background.webp' },
  { pattern: /\b(?:forest|jungle|rainforest|treehouse|woods|waterfall|vine\w*)\b/iu, background: '/adventure/scene-rainforest.webp' },
];

export function matchScenicAssetBackground(text: string, fallback = FALLBACK_BACKGROUND): string {
  const sample = text.trim();
  if (sample) {
    for (const entry of SCENE_ASSET_MATCHERS) {
      if (entry.pattern.test(sample)) return entry.background;
    }
  }
  return fallback;
}
export const MAX_DRAMA_ACTORS = 8;
export const MAX_STORY_ACTORS = 4;

export const AI_DIRECTOR_MAX_LINES = 100;
export const AI_DIRECTOR_MAX_LINE_CHARS = 900;
export const AI_DIRECTOR_MAX_TOTAL_CHARS = 16000;

export const PERFORMANCE_EMOTIONS = [
  'happy',
  'sad',
  'angry',
  'fearful',
  'surprised',
  'neutral',
] as const;
export type PerformanceEmotion = (typeof PERFORMANCE_EMOTIONS)[number];

export const PERFORMANCE_MOTIONS = [
  'none',
  'step_closer',
  'step_back',
  'enter_walk',
] as const;
export type PerformanceMotion = (typeof PERFORMANCE_MOTIONS)[number];

export type TheaterEmotionPose =
  | 'excited_hop'
  | 'sad_droop'
  | 'curious_lean'
  | 'tremble'
  | 'surprised_jolt'
  | 'idle_calm';

export type TheaterEmote = 'none' | 'sparkle' | 'sweat' | 'exclaim' | 'question' | 'heart' | 'ellipsis';

export type SubtitleMode = 'auto_smart' | 'narration_only';

export type CueDirection = {
  emotion: PerformanceEmotion;
  motion: PerformanceMotion;
  zoom: number;
};

export type PerformanceStoryInput = {
  id?: string;
  title?: string | null;
  sections?: unknown;
  content?: string | null;
  canvas?: Partial<Pick<StoryCanvas, 'nodes' | 'adventureTopic' | 'writingType' | 'drama'>> | unknown;
  characterIds?: string[] | null;
  characterSnapshots?: ReadonlyArray<Partial<Pick<Character, 'id' | 'name' | 'imageUrl' | 'spriteUrl'>>> | unknown;
};

export type PerformanceCharacterSource = Partial<Pick<Character, 'id' | 'name' | 'imageUrl' | 'spriteUrl'>>;

export type CanonicalActor = {
  id: string;
  label: string;
  sprite?: string;
  portrait?: string;
  cutout?: string;
  x: number;
  y: number;
  scale: number;
  flipped: boolean;
  slotIndex: number;
  isDramaLayout: boolean;
};

export type CanonicalProp = {
  id: string;
  label: string;
  source?: string;
};

export type CanonicalPanel = {
  cueId: string;
  sceneId: string;
  mode: 'story' | 'drama';
  caption: string;
  kind: 'dialogue' | 'thought' | 'narration';
  speakerId?: string;
  speakerLabel?: string;
  voice: number;
  sceneNumber: number;
  partIndex: number;
  sceneName: string;
  background: string;
  durationMs: number;
  cast: CanonicalActor[];
  props: CanonicalProp[];
  moving: boolean;
};

export type PerformanceActor = {
  id: string;
  name: string;
  cutout: string;
  x: number;
  y: number;
  scale: number;
  h: number;
  flipped: boolean;
  slotIndex: number;
  isDramaLayout: boolean;
  emotion: TheaterEmotionPose;
  emote: TheaterEmote;
  motion: PerformanceMotion;
};

export type PerformanceProp = {
  id: string;
  image?: string;
  caption: string;
  x: number;
  y: number;
  size: number;
  appearAt: number;
  glow: boolean;
  bob: boolean;
};

export type PerformanceScene = {
  id: string;
  sceneNumber: number;
  partIndex: number;
  name: string;
  mode: 'story' | 'drama';
  start: number;
  end: number;
  bg: string;
  shotType: 'establishing_wide' | 'two_shot_stage';
  lighting: 'daylight_crisp' | 'twilight_blue';
  transition: 'crossfade';
  fx: string[];
  kenBurns: { z0: number; z1: number; x0: number; x1: number; y0: number; y1: number };
  actors: PerformanceActor[];
  props: PerformanceProp[];
};

export type PerformanceCue = {
  id: string;
  sceneId: string;
  start: number;
  end: number;
  durationMs: number;
  kind: 'dialogue' | 'thought' | 'narration';
  speakerId: string | null;
  actorId: string | null;
  speakerName: string | null;
  voice: number;
  caption: string;
  bubble: string | null;
  subtitle: string;
  emotion: PerformanceEmotion;
  motion: PerformanceMotion;
  zoom: number;
  acting: {
    emotion: TheaterEmotionPose;
    emote: TheaterEmote;
    motion: PerformanceMotion;
  };
};

export type PerformanceTimeline = {
  version: number;
  source: 'ai' | 'fallback';
  inputHash: string;
  title: string;
  author: string;
  titleKicker: string;
  mode: 'story' | 'drama';
  styleId: string;
  subtitleMode: SubtitleMode;
  titleBg: string;
  titleAct: { start: number; end: number };
  creditsAct: { start: number; end: number };
  totalDuration: number;
  creditsCast: Array<{ id: string; name: string; cutout: string }>;
  scenes: PerformanceScene[];
  cues: PerformanceCue[];
};

type CastMember = {
  id: string;
  label: string;
  sprite?: string;
  portrait?: string;
};

type StoryPart = { index: number; text: string };

const STORY_SLOT_PRESETS: readonly (readonly number[])[] = [
  [50],
  [31, 69],
  [22, 50, 78],
  [16, 39, 61, 84],
];

const travelWords =
  /\b(?:walk\w*|ran|run\w*|rush\w*|chase\w*|fli(?:es|ght)|flew|fly\w*|swam|swim\w*|danc\w*|jump\w*|climb\w*|escap\w*|roll\w*|dash\w*|cross\w*)\b/iu;
const dramaticWords = /\b(?:storm|dark|afraid|scared|night|alone|lost|shadow|thunder|monster)\b/iu;
const happyWords = /\b(?:happy|glad|smile\w*|laugh\w*|yay|hurray|wonderful|celebrat\w*|excited|joy\w*|cheer\w*|love\w*|great|awesome)\b/iu;
const sadWords = /\b(?:sad|cry|cried|crying|tears?|sorry|alone|miss(?:ed|ing)?|lost|sigh\w*|lonely|hurt|weep\w*)\b/iu;
const angryWords = /\b(?:angry|mad|furious|shout\w*|yell\w*|stop|unfair|glare\w*|roar\w*|grump\w*)\b/iu;
const fearfulWords = /\b(?:afraid|scared|fear\w*|dark|storm|monster|hide|hid|trembl\w*|shiver\w*|nervous|danger\w*)\b/iu;
const surprisedWords = /\b(?:surpris\w*|wow|whoa|gasp\w*|suddenly|amazing|discover\w*|shock\w*|incredible|what\?!)\b/iu;

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function finiteNumber(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function sanitizeImageSource(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const source = value.trim();
  if (!source) return undefined;
  if (
    /^\/(?![\\/])/.test(source) ||
    /^https?:\/\//i.test(source) ||
    /^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(source)
  ) {
    return source;
  }
  return undefined;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function normalizedWords(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function mentions(text: string, label: string): boolean {
  const name = normalizedWords(label);
  if (!name || /^[a-z]$/.test(name)) return false;
  return /\p{Script=Han}/u.test(name)
    ? text.includes(name)
    : ` ${text} `.includes(` ${name} `);
}

function lastMentionPosition(text: string, label: string): number {
  const name = normalizedWords(label);
  if (!name || /^[a-z]$/.test(name)) return -1;
  if (/\p{Script=Han}/u.test(name)) return text.lastIndexOf(name);
  return ` ${text} `.lastIndexOf(` ${name} `);
}

function firstMentionPosition(text: string, label: string): number {
  const name = normalizedWords(label);
  if (!name || /^[a-z]$/.test(name)) return -1;
  if (/\p{Script=Han}/u.test(name)) return text.indexOf(name);
  return ` ${text} `.indexOf(` ${name} `);
}

function resolveQuoteSpeaker(cast: CastMember[], before: string, after: string): CastMember | undefined {
  const beforeWindow = before.slice(-48);
  let bestBefore: { member: CastMember; pos: number } | null = null;
  for (const member of cast) {
    const pos = lastMentionPosition(beforeWindow, member.label);
    if (pos >= 0 && (!bestBefore || pos > bestBefore.pos)) {
      bestBefore = { member, pos };
    }
  }
  if (bestBefore) return bestBefore.member;

  const afterWindow = after.slice(0, 48);
  let bestAfter: { member: CastMember; pos: number } | null = null;
  for (const member of cast) {
    const pos = firstMentionPosition(afterWindow, member.label);
    if (pos >= 0 && (!bestAfter || pos < bestAfter.pos)) {
      bestAfter = { member, pos };
    }
  }
  if (bestAfter) return bestAfter.member;

  return cast.length === 1 ? cast[0] : undefined;
}

export function captionsFor(text: string): string[] {
  const plainText = text
    .replace(/[*_]{1,3}([^*_]+)[*_]{1,3}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plainText) return [];

  const limit = 180;
  const captions: string[] = [];
  let remaining = plainText;
  while (remaining.length > limit) {
    const windowText = remaining.slice(0, limit + 1);
    const sentence = Math.max(
      windowText.lastIndexOf('. '),
      windowText.lastIndexOf('! '),
      windowText.lastIndexOf('? '),
      windowText.lastIndexOf('。'),
      windowText.lastIndexOf('！'),
      windowText.lastIndexOf('？'),
    );
    const boundary = sentence >= 55 ? sentence + 1 : windowText.lastIndexOf(' ');
    const split =
      boundary >= 55
        ? boundary
        : /[\uD800-\uDBFF]/.test(remaining[limit - 1])
          ? limit - 1
          : limit;
    captions.push(remaining.slice(0, split).trim());
    remaining = remaining.slice(split).trim();
  }
  if (remaining) captions.push(remaining);
  return captions;
}

export function extractStoryParts(story: PerformanceStoryInput): StoryPart[] {
  const parts = Array.isArray(story.sections)
    ? story.sections.flatMap((section, index) =>
        typeof section === 'string' && section.trim() ? [{ index, text: section.trim() }] : [],
      )
    : [];
  if (!parts.length && typeof story.content === 'string' && story.content.trim()) {
    return [{ index: 0, text: story.content.trim() }];
  }
  return parts;
}

function extractCanvas(story: PerformanceStoryInput): {
  nodes: CanvasNode[];
  adventureTopic?: string;
  writingType?: 'story' | 'drama';
  drama?: DramaProject;
} {
  const raw = asRecord(story.canvas);
  const nodes = Array.isArray(raw.nodes) ? (raw.nodes as CanvasNode[]) : [];
  const topic = typeof raw.adventureTopic === 'string' ? raw.adventureTopic : undefined;
  const writingType = raw.writingType === 'drama' ? 'drama' : raw.writingType === 'story' ? 'story' : undefined;
  const drama = raw.drama && typeof raw.drama === 'object' ? (raw.drama as DramaProject) : undefined;
  return { nodes, adventureTopic: topic, writingType, drama };
}

export function isPlayablePerformanceStory(story: PerformanceStoryInput): boolean {
  const canvas = extractCanvas(story);
  const hasDramaContent = Boolean(
    canvas.drama?.scenes?.some(
      (scene) =>
        scene?.sceneDescription?.trim() ||
        scene?.settingDescription?.trim() ||
        scene?.notes?.trim() ||
        scene?.lines?.some((line) => line?.text?.trim()),
    ),
  );
  return hasDramaContent || extractStoryParts(story).length > 0;
}

function resolveCanonicalCast(
  story: PerformanceStoryInput,
  dbChars: ReadonlyArray<PerformanceCharacterSource> = [],
): CastMember[] {
  const canvas = extractCanvas(story);
  const snapshots: PerformanceCharacterSource[] = Array.isArray(story.characterSnapshots)
    ? (story.characterSnapshots as PerformanceCharacterSource[])
    : [];
  const dbById = new Map<string, PerformanceCharacterSource>();
  for (const ch of dbChars) {
    if (ch?.id && typeof ch.id === 'string') {
      dbById.set(ch.id, ch);
    }
  }

  const cast: CastMember[] = [];
  const byId = new Map<string, CastMember>();

  const upsert = (entry: PerformanceCharacterSource) => {
    const id = typeof entry?.id === 'string' ? entry.id.trim() : '';
    const label = typeof entry?.name === 'string' ? entry.name.trim() : '';
    if (!id) return;
    const sprite = sanitizeImageSource(entry.spriteUrl);
    const portrait = sanitizeImageSource(entry.imageUrl);
    const existing = byId.get(id);
    if (existing) {
      if (!existing.label && label) existing.label = label;
      existing.sprite ||= sprite;
      existing.portrait ||= portrait;
    } else if (label) {
      const member: CastMember = { id, label, sprite, portrait };
      byId.set(id, member);
      cast.push(member);
    }
  };

  for (const snap of snapshots) {
    const id = typeof snap?.id === 'string' ? snap.id.trim() : '';
    const db = id ? dbById.get(id) : undefined;
    upsert({
      id,
      name: (typeof snap?.name === 'string' && snap.name.trim()) || db?.name || '',
      spriteUrl: sanitizeImageSource(snap?.spriteUrl) || sanitizeImageSource(db?.spriteUrl),
      imageUrl: sanitizeImageSource(snap?.imageUrl) || sanitizeImageSource(db?.imageUrl),
    });
  }

  for (const ch of dbChars) {
    upsert(ch);
  }

  for (const node of canvas.nodes) {
    if (node?.type !== 'character') continue;
    const id = (node.characterId || node.id || '').trim();
    if (!id) continue;
    const portrait = sanitizeImageSource(node.imageUrl);
    const existing = byId.get(id);
    if (existing) {
      existing.portrait ||= portrait;
    } else if (node.label?.trim()) {
      const member: CastMember = { id, label: node.label.trim(), portrait };
      byId.set(id, member);
      cast.push(member);
    }
  }

  return cast;
}

function storySlotX(totalActors: number, slotIndex: number): number {
  const count = clamp(totalActors, 1, STORY_SLOT_PRESETS.length);
  const preset = STORY_SLOT_PRESETS[count - 1];
  return preset[clamp(slotIndex, 0, preset.length - 1)];
}

/**
 * Pure TypeScript SHA-256 so server and client compute identical hashes
 * without requiring node:crypto in client bundles.
 */
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

/**
 * Derive canonical panels from a saved Story (Story or Drama mode).
 * - Drama mode preserves ALL up to 8 actors with exact bottom-center x/y, scale, and flipped.
 * - Story mode assigns STABLE character slots per scene in canonical cast order so
 *   speaking characters NEVER teleport to slot 0 (x=31%).
 */
export function buildCanonicalPanels(
  story: PerformanceStoryInput,
  dbChars: ReadonlyArray<PerformanceCharacterSource> = [],
): CanonicalPanel[] {
  const canvas = extractCanvas(story);
  const cast = resolveCanonicalCast(story, dbChars);
  const castIndex = new Map(cast.map((member, idx) => [member.id, idx]));

  const settings = canvas.nodes
    .filter((node) => node?.type === 'setting')
    .map((node) => ({
      id: node.id,
      label: node.label || '',
      source: sanitizeImageSource(node.imageUrl),
    }))
    .filter((asset) => Boolean(asset.source));

  const props = canvas.nodes
    .filter((node) => node?.type === 'object')
    .map((node) => ({
      id: node.id,
      label: node.label || '',
      source: sanitizeImageSource(node.imageUrl),
    }))
    .filter((asset) => Boolean(asset.source || asset.label));

  const explicitTopicBg = adventureTopic(canvas.adventureTopic)?.background;
  const defaultSettingBg = settings.at(-1)?.source || explicitTopicBg;

  const dramaScenes = canvas.drama?.scenes ?? [];
  if (dramaScenes.length > 0) {
    const dramaPanels: CanonicalPanel[] = [];
    let cueCounter = 0;

    for (let sceneIdx = 0; sceneIdx < dramaScenes.length; sceneIdx++) {
      const scene = dramaScenes[sceneIdx];
      if (!scene) continue;
      const sceneId = `scene-${sceneIdx}`;
      const name = sceneTitle(sceneIdx, scene.name || `Scene ${sceneIdx + 1}`);
      const sceneHintText = [
        scene.name,
        scene.settingDescription,
        scene.sceneDescription,
        scene.backgroundPrompt,
      ]
        .filter(Boolean)
        .join(' ');
      const bg =
        sanitizeImageSource(scene.backgroundImageUrl) ||
        defaultSettingBg ||
        matchScenicAssetBackground(sceneHintText);

      // Preserve ALL up to 8 Drama actors with exact bottom-center x/y, scale, flipped
      const sceneActors: CanonicalActor[] = [];
      const seenActorIds = new Set<string>();
      for (const rawActor of (scene.actors ?? []).slice(0, MAX_DRAMA_ACTORS)) {
        if (!rawActor?.characterId || seenActorIds.has(rawActor.characterId)) continue;
        const member = cast.find((c) => c.id === rawActor.characterId);
        if (!member) continue;
        seenActorIds.add(member.id);
        const slotIndex = sceneActors.length;
        const x = clamp(finiteNumber(rawActor.x, 50), 2, 98);
        const y = clamp(finiteNumber(rawActor.y, 88), 5, 96);
        const scale = clamp(finiteNumber(rawActor.scale, 1), DRAMA_MIN_SCALE, DRAMA_MAX_SCALE);
        sceneActors.push({
          id: member.id,
          label: member.label,
          sprite: member.sprite,
          portrait: member.portrait,
          cutout: member.sprite || member.portrait,
          x,
          y,
          scale,
          flipped: Boolean(rawActor.flipped),
          slotIndex,
          isDramaLayout: true,
        });
      }

      const description =
        scene.sceneDescription?.trim() ||
        scene.settingDescription?.trim() ||
        scene.notes?.trim() ||
        '';
      const rawLines = [
        ...(description ? [{ text: description, kind: 'action' as const, characterId: '' }] : []),
        ...(Array.isArray(scene.lines) ? scene.lines : []),
      ];

      for (const line of rawLines) {
        const lineText = typeof line?.text === 'string' ? line.text : '';
        const isAction = line?.kind === 'action';
        const speaker = isAction
          ? undefined
          : cast.find((member) => member.id === line?.characterId);
        const lineKind: CanonicalPanel['kind'] =
          isAction || !speaker ? 'narration' : line.kind === 'thought' ? 'thought' : 'dialogue';

        // Keep all Drama actors in their exact positions; if a speaker wasn't placed in scene.actors, append cleanly without shifting existing actors
        let panelCast = sceneActors;
        if (speaker && !sceneActors.some((a) => a.id === speaker.id) && sceneActors.length < MAX_DRAMA_ACTORS) {
          const slotIdx = sceneActors.length;
          panelCast = [
            ...sceneActors,
            {
              id: speaker.id,
              label: speaker.label,
              sprite: speaker.sprite,
              portrait: speaker.portrait,
              cutout: speaker.sprite || speaker.portrait,
              x: 50,
              y: 88,
              scale: 1,
              flipped: false,
              slotIndex: slotIdx,
              isDramaLayout: true,
            },
          ];
        }

        for (const caption of captionsFor(lineText)) {
          const speakerCastIdx = speaker ? (castIndex.get(speaker.id) ?? 0) + 1 : 0;
          dramaPanels.push({
            cueId: `cue-${cueCounter++}`,
            sceneId,
            mode: 'drama',
            caption,
            kind: lineKind,
            speakerId: speaker?.id,
            speakerLabel: speaker?.label,
            voice: speakerCastIdx,
            sceneNumber: sceneIdx + 1,
            partIndex: sceneIdx,
            sceneName: name,
            background: bg,
            durationMs: Math.max(4200, 1600 + Array.from(caption).length * 72),
            cast: panelCast,
            props: [],
            moving: travelWords.test(caption),
          });
        }
      }
    }

    if (dramaPanels.length > 0) {
      return dramaPanels;
    }
  }

  // Story mode: compute stable character slots per scene in canonical cast order
  const parts = extractStoryParts(story);
  const storyPanels: CanonicalPanel[] = [];
  let cueCounter = 0;

  for (let sceneIdx = 0; sceneIdx < parts.length; sceneIdx++) {
    const { index: partIndex, text } = parts[sceneIdx];
    const sceneId = `scene-${sceneIdx}`;
    const sceneName = STAGES[partIndex] || `Scene ${sceneIdx + 1}`;
    const sceneText = normalizedWords(text);
    const setting = settings.find((asset) => mentions(sceneText, asset.label));
    const bg = setting?.source || defaultSettingBg || matchScenicAssetBackground(text);

    const segments = text.split(/(\u201c[^\u201d]+\u201d|"[^"]+")/g);
    const parsedEntries: Array<{ caption: string; speaker?: CastMember }> = [];

    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i];
      const before = normalizedWords(segments[i - 1] || '');
      const after = normalizedWords(segments[i + 1] || '');
      const speaker = i % 2 === 1 ? resolveQuoteSpeaker(cast, before, after) : undefined;
      const content = speaker ? segment.slice(1, -1) : segment;
      for (const caption of captionsFor(content)) {
        parsedEntries.push({ caption, speaker });
      }
    }

    // Collect stable scene cast: all speakers in this scene + mentioned characters (or full cast fallback),
    // STRICTLY sorted in canonical cast order so speaking characters NEVER jump to slot 0 (x=31%).
    const mentioned = cast.filter((member) => mentions(sceneText, member.label));
    const speakersInScene = parsedEntries
      .map((entry) => entry.speaker)
      .filter((member): member is CastMember => Boolean(member));
    const pool = Array.from(
      new Set([...speakersInScene, ...(mentioned.length ? mentioned : cast)]),
    )
      .sort((a, b) => (castIndex.get(a.id) ?? 0) - (castIndex.get(b.id) ?? 0))
      .slice(0, MAX_STORY_ACTORS);

    const stableSceneActors: CanonicalActor[] = pool.map((member, slotIdx) => {
      const x = storySlotX(pool.length, slotIdx);
      return {
        id: member.id,
        label: member.label,
        sprite: member.sprite,
        portrait: member.portrait,
        cutout: member.sprite || member.portrait,
        x,
        y: 87,
        scale: 1,
        flipped: x >= 50,
        slotIndex: slotIdx,
        isDramaLayout: false,
      };
    });

    for (const { caption, speaker } of parsedEntries) {
      const panelText = normalizedWords(caption);
      const speakerCastIdx = speaker ? (castIndex.get(speaker.id) ?? 0) + 1 : 0;
      storyPanels.push({
        cueId: `cue-${cueCounter++}`,
        sceneId,
        mode: 'story',
        caption,
        kind: speaker ? 'dialogue' : 'narration',
        speakerId: speaker?.id,
        speakerLabel: speaker?.label,
        voice: speakerCastIdx,
        sceneNumber: sceneIdx + 1,
        partIndex,
        sceneName,
        background: bg,
        durationMs: Math.max(4200, 1600 + Array.from(caption).length * 72),
        cast: stableSceneActors,
        props: props.filter((prop) => mentions(panelText, prop.label)).slice(0, 2),
        moving: travelWords.test(caption),
      });
    }
  }

  return storyPanels;
}

/**
 * Compute deterministic SHA-256 input hash over stable scene/text/cast/asset inputs.
 * Explicitly excludes volatile fields (`stage`, `status`, `updatedAt`, `activeSection`, `activeScene`, `pin`, etc.).
 */
export function computeStoryPerformanceHash(
  story: PerformanceStoryInput,
  dbChars: ReadonlyArray<PerformanceCharacterSource> = [],
): string {
  const panels = buildCanonicalPanels(story, dbChars);
  const canvas = extractCanvas(story);
  const canonicalPayload = {
    v: PERFORMANCE_HASH_VERSION,
    schema: PERFORMANCE_SCHEMA_VERSION,
    title: (story.title || '').trim(),
    mode: panels[0]?.mode ?? (canvas.writingType === 'drama' ? 'drama' : 'story'),
    topic: canvas.adventureTopic || '',
    panels: panels.map((panel) => ({
      cueId: panel.cueId,
      sceneId: panel.sceneId,
      mode: panel.mode,
      kind: panel.kind,
      caption: panel.caption,
      speakerId: panel.speakerId ?? null,
      voice: panel.voice,
      sceneNumber: panel.sceneNumber,
      partIndex: panel.partIndex,
      sceneName: panel.sceneName,
      background: panel.background,
      durationMs: panel.durationMs,
      cast: panel.cast.map((actor) => ({
        id: actor.id,
        label: actor.label,
        cutout: actor.cutout ?? '',
        x: Math.round(actor.x * 100) / 100,
        y: Math.round(actor.y * 100) / 100,
        scale: Math.round(actor.scale * 1000) / 1000,
        flipped: actor.flipped,
        slotIndex: actor.slotIndex,
        isDramaLayout: actor.isDramaLayout,
      })),
      props: panel.props.map((prop) => ({
        id: prop.id,
        label: prop.label,
        source: prop.source ?? '',
      })),
    })),
  };

  return sha256Hex(JSON.stringify(canonicalPayload));
}

export function emotionToTheaterActing(
  emotion: PerformanceEmotion,
  motion: PerformanceMotion,
): { emotion: TheaterEmotionPose; emote: TheaterEmote; motion: PerformanceMotion } {
  switch (emotion) {
    case 'happy':
      return { emotion: 'excited_hop', emote: 'sparkle', motion };
    case 'sad':
      return { emotion: 'sad_droop', emote: 'sweat', motion };
    case 'angry':
      return { emotion: 'curious_lean', emote: 'exclaim', motion };
    case 'fearful':
      return { emotion: 'tremble', emote: 'sweat', motion };
    case 'surprised':
      return { emotion: 'surprised_jolt', emote: 'exclaim', motion };
    default:
      return { emotion: 'idle_calm', emote: 'none', motion };
  }
}

export function sanitizeCueDirection(raw: unknown): CueDirection {
  if (Array.isArray(raw)) {
    const [emotion, motion, zoom] = raw;
    return {
      emotion: PERFORMANCE_EMOTIONS.includes(emotion as PerformanceEmotion)
        ? (emotion as PerformanceEmotion)
        : 'neutral',
      motion: PERFORMANCE_MOTIONS.includes(motion as PerformanceMotion)
        ? (motion as PerformanceMotion)
        : 'none',
      zoom: clamp(finiteNumber(zoom, 1.05), 1.02, 1.12),
    };
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    return {
      emotion: PERFORMANCE_EMOTIONS.includes(obj.emotion as PerformanceEmotion)
        ? (obj.emotion as PerformanceEmotion)
        : 'neutral',
      motion: PERFORMANCE_MOTIONS.includes(obj.motion as PerformanceMotion)
        ? (obj.motion as PerformanceMotion)
        : 'none',
      zoom: clamp(finiteNumber(obj.zoom, 1.05), 1.02, 1.12),
    };
  }
  return { emotion: 'neutral', motion: 'none', zoom: 1.05 };
}

export function withinAiDirectorLimits(lines: readonly string[]): boolean {
  if (!lines.length || lines.length > AI_DIRECTOR_MAX_LINES) return false;
  let total = 0;
  for (const line of lines) {
    if (typeof line !== 'string' || line.length > AI_DIRECTOR_MAX_LINE_CHARS) return false;
    total += line.length;
    if (total > AI_DIRECTOR_MAX_TOTAL_CHARS) return false;
  }
  return true;
}

/**
 * Deterministic rule-based fallback director so timeouts, upstream failures,
 * stale claims, or oversized stories still produce a clean, expressive timeline.
 */
export function buildFallbackDirections(panels: ReadonlyArray<CanonicalPanel>): CueDirection[] {
  const seenSpeakers = new Set<string>();
  return panels.map((panel, index) => {
    const text = panel.caption;
    let emotion: PerformanceEmotion = 'neutral';
    if (surprisedWords.test(text) || /\?!|!\?/.test(text)) {
      emotion = 'surprised';
    } else if (fearfulWords.test(text)) {
      emotion = 'fearful';
    } else if (angryWords.test(text)) {
      emotion = 'angry';
    } else if (sadWords.test(text)) {
      emotion = 'sad';
    } else if (happyWords.test(text) || (panel.kind === 'dialogue' && text.includes('!'))) {
      emotion = 'happy';
    }

    const actorKey = panel.speakerId || panel.cast[0]?.id || '';
    const firstAppearance = actorKey !== '' && !seenSpeakers.has(actorKey);
    if (actorKey) seenSpeakers.add(actorKey);

    let motion: PerformanceMotion = 'none';
    if (firstAppearance || panel.moving) {
      motion = 'enter_walk';
    } else if ((emotion === 'fearful' || emotion === 'sad') && index % 2 === 1) {
      motion = 'step_back';
    } else if (
      panel.kind === 'dialogue' &&
      (emotion === 'happy' || emotion === 'angry' || emotion === 'surprised') &&
      index % 3 === 1
    ) {
      motion = 'step_closer';
    }

    let zoom = 1.04;
    if (index === 0) {
      zoom = 1.03;
    } else if (emotion === 'surprised' || emotion === 'angry') {
      zoom = 1.1;
    } else if (panel.kind === 'dialogue' || panel.kind === 'thought') {
      zoom = 1.07;
    } else if (emotion === 'fearful' || emotion === 'sad') {
      zoom = 1.08;
    }

    return { emotion, motion, zoom };
  });
}

export function buildPerformanceTimeline(params: {
  story: PerformanceStoryInput;
  panels: ReadonlyArray<CanonicalPanel>;
  directions?: ReadonlyArray<CueDirection>;
  source: 'ai' | 'fallback';
  inputHash: string;
  author?: string;
}): PerformanceTimeline {
  const { story, panels, source, inputHash, author = '' } = params;
  const fallbackDirs = buildFallbackDirections(panels);
  const directions = panels.map((_, i) =>
    params.directions?.[i] ? sanitizeCueDirection(params.directions[i]) : fallbackDirs[i],
  );

  const titleDuration = 3.2;
  const creditsDuration = 4.2;
  let cursorTime = titleDuration;

  const scenes: PerformanceScene[] = [];
  const cues: PerformanceCue[] = [];
  const creditsCastMap = new Map<string, { id: string; name: string; cutout: string }>();

  // Group consecutive panels belonging to the same sceneId so characters remain continuously staged
  // across multi-line dialogue scenes without resetting entry animations on every line.
  const sceneGroups: Array<{
    sceneId: string;
    items: Array<{ panel: CanonicalPanel; direction: CueDirection; panelIndex: number }>;
  }> = [];

  for (let i = 0; i < panels.length; i++) {
    const panel = panels[i];
    const direction = directions[i];
    const lastGroup = sceneGroups.at(-1);
    if (lastGroup && lastGroup.sceneId === panel.sceneId) {
      lastGroup.items.push({ panel, direction, panelIndex: i });
    } else {
      sceneGroups.push({
        sceneId: panel.sceneId,
        items: [{ panel, direction, panelIndex: i }],
      });
    }
  }

  for (let groupIdx = 0; groupIdx < sceneGroups.length; groupIdx++) {
    const group = sceneGroups[groupIdx];
    const firstPanel = group.items[0].panel;
    const sceneStart = cursorTime;
    const sceneCues: PerformanceCue[] = [];
    const sceneActorMap = new Map<string, CanonicalActor>();
    const scenePropMap = new Map<string, CanonicalProp>();

    let maxZoom = 1.04;
    let isDramatic = false;

    for (const { panel, direction } of group.items) {
      const cueDurationSec = Math.max(2.2, panel.durationMs / 1000);
      const cueStart = cursorTime;
      const cueEnd = cueStart + cueDurationSec;
      cursorTime = cueEnd;

      maxZoom = Math.max(maxZoom, direction.zoom);
      if (dramaticWords.test(panel.caption) || direction.emotion === 'fearful') {
        isDramatic = true;
      }

      for (const actor of panel.cast) {
        if (!sceneActorMap.has(actor.id)) {
          sceneActorMap.set(actor.id, actor);
        }
        if (actor.cutout && !creditsCastMap.has(actor.id)) {
          creditsCastMap.set(actor.id, {
            id: actor.id,
            name: actor.label,
            cutout: actor.cutout,
          });
        }
      }
      for (const prop of panel.props) {
        if (!scenePropMap.has(prop.id)) {
          scenePropMap.set(prop.id, prop);
        }
      }

      const acting = emotionToTheaterActing(direction.emotion, direction.motion);
      const hasBubble = Boolean(panel.speakerId && (panel.kind === 'dialogue' || panel.kind === 'thought'));
      sceneCues.push({
        id: panel.cueId,
        sceneId: group.sceneId,
        start: Number(cueStart.toFixed(3)),
        end: Number(cueEnd.toFixed(3)),
        durationMs: Math.round(cueDurationSec * 1000),
        kind: panel.kind,
        speakerId: panel.speakerId ?? null,
        actorId: panel.speakerId ?? null,
        speakerName: panel.speakerLabel ?? null,
        voice: panel.voice,
        caption: panel.caption,
        bubble: hasBubble ? panel.caption : null,
        subtitle: hasBubble
          ? `${panel.speakerLabel}: “${panel.caption}”`
          : panel.caption,
        emotion: direction.emotion,
        motion: direction.motion,
        zoom: Number(direction.zoom.toFixed(3)),
        acting,
      });
    }

    const sceneActorsList = Array.from(sceneActorMap.values());
    const actors: PerformanceActor[] = sceneActorsList.map((actor) => {
      const actorCue = sceneCues.find((c) => c.speakerId === actor.id) ?? sceneCues[0];
      const baseHeight = actor.isDramaLayout
        ? Math.round(clamp(380 * actor.scale, 120, 680))
        : sceneActorsList.length > 2
          ? 345
          : 408;
      return {
        id: actor.id,
        name: actor.label,
        cutout: actor.cutout ?? '',
        x: actor.x,
        y: actor.y,
        scale: actor.scale,
        h: baseHeight,
        flipped: actor.flipped,
        slotIndex: actor.slotIndex,
        isDramaLayout: actor.isDramaLayout,
        emotion: actorCue?.acting.emotion ?? 'idle_calm',
        emote: actorCue?.acting.emote ?? 'none',
        motion: actorCue?.speakerId === actor.id ? actorCue.motion : 'none',
      };
    });

    const props: PerformanceProp[] = Array.from(scenePropMap.values()).slice(0, 2).map((prop, i) => ({
      id: prop.id,
      image: prop.source,
      caption: prop.label,
      x: 42 + i * 18,
      y: 44,
      size: 150,
      appearAt: 0.35,
      glow: true,
      bob: true,
    }));

    scenes.push({
      id: group.sceneId,
      sceneNumber: firstPanel.sceneNumber,
      partIndex: firstPanel.partIndex,
      name: firstPanel.sceneName,
      mode: firstPanel.mode,
      start: Number(sceneStart.toFixed(3)),
      end: Number(cursorTime.toFixed(3)),
      bg: firstPanel.background,
      shotType: !firstPanel.cast[0]?.isDramaLayout && actors.length === 2 ? 'two_shot_stage' : 'establishing_wide',
      lighting: isDramatic ? 'twilight_blue' : 'daylight_crisp',
      transition: 'crossfade',
      fx: isDramatic ? ['fireflies'] : ['sun_motes'],
      kenBurns: {
        z0: 1.01,
        z1: Number(clamp(maxZoom, 1.02, 1.12).toFixed(3)),
        x0: 0,
        x1: groupIdx % 2 === 0 ? -10 : 10,
        y0: 0,
        y1: 0,
      },
      actors,
      props,
    });

    cues.push(...sceneCues);
  }

  const totalDuration = Number((cursorTime + creditsDuration).toFixed(3));
  const titleBg = panels[0]?.background || FALLBACK_BACKGROUND;

  return {
    version: PERFORMANCE_SCHEMA_VERSION,
    source,
    inputHash,
    title: (story.title || '').trim() || 'Untitled Story',
    author: author.trim(),
    titleKicker: 'ANIMATED STORY THEATER',
    mode: panels[0]?.mode ?? 'story',
    styleId: 'watercolor_storybook',
    subtitleMode: 'auto_smart',
    titleBg,
    titleAct: { start: 0, end: titleDuration },
    creditsAct: { start: Number(cursorTime.toFixed(3)), end: totalDuration },
    totalDuration,
    creditsCast: Array.from(creditsCastMap.values()).slice(0, MAX_DRAMA_ACTORS),
    scenes,
    cues,
  };
}

/**
 * Shared bubble vs subtitle resolution rule for `subtitleMode: "auto_smart"`.
 * Guarantees speech/thought bubbles are never duplicated by bottom subtitles.
 */
export function resolveCueCaptionDisplay(
  cue: Pick<PerformanceCue, 'kind' | 'bubble' | 'subtitle' | 'speakerName'> | null | undefined,
  subtitleMode: SubtitleMode = 'auto_smart',
): { showBubble: boolean; showSubtitle: boolean } {
  if (!cue) return { showBubble: false, showSubtitle: false };
  const showBubble = Boolean(cue.bubble && cue.bubble.trim());
  if (!cue.subtitle || !cue.subtitle.trim()) {
    return { showBubble, showSubtitle: false };
  }
  if (subtitleMode === 'auto_smart') {
    return { showBubble, showSubtitle: !showBubble };
  }
  if (subtitleMode === 'narration_only') {
    return { showBubble, showSubtitle: cue.kind === 'narration' };
  }
  return { showBubble, showSubtitle: !showBubble };
}

/**
 * Validates and normalizes a persisted or API-returned PerformanceTimeline.
 * Returns null if the object is malformed.
 */
export function validatePerformanceTimeline(raw: unknown): PerformanceTimeline | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.version !== 'number' || !Number.isInteger(obj.version) || obj.version < 1) return null;
  if (obj.source !== 'ai' && obj.source !== 'fallback') return null;
  if (typeof obj.inputHash !== 'string' || !obj.inputHash.trim()) return null;
  if (!Array.isArray(obj.scenes) || !Array.isArray(obj.cues) || obj.cues.length === 0) return null;

  const titleAct = asRecord(obj.titleAct);
  const creditsAct = asRecord(obj.creditsAct);
  const totalDuration = finiteNumber(obj.totalDuration, 0);
  if (totalDuration <= 0) return null;

  const scenes: PerformanceScene[] = [];
  for (const rawScene of obj.scenes) {
    if (!rawScene || typeof rawScene !== 'object' || Array.isArray(rawScene)) return null;
    const sc = rawScene as Record<string, unknown>;
    if (typeof sc.id !== 'string' || !sc.id) return null;
    const start = finiteNumber(sc.start, -1);
    const end = finiteNumber(sc.end, -1);
    if (start < 0 || end <= start) return null;

    const rawActors = Array.isArray(sc.actors) ? sc.actors : [];
    const actors: PerformanceActor[] = [];
    for (const rawActor of rawActors.slice(0, MAX_DRAMA_ACTORS)) {
      if (!rawActor || typeof rawActor !== 'object' || Array.isArray(rawActor)) continue;
      const a = rawActor as Record<string, unknown>;
      if (typeof a.id !== 'string' || !a.id) continue;
      const motion = PERFORMANCE_MOTIONS.includes(a.motion as PerformanceMotion)
        ? (a.motion as PerformanceMotion)
        : 'none';
      actors.push({
        id: a.id,
        name: typeof a.name === 'string' ? a.name : '',
        cutout: sanitizeImageSource(a.cutout) ?? '',
        x: clamp(finiteNumber(a.x, 50), 2, 98),
        y: clamp(finiteNumber(a.y, 87), 5, 96),
        scale: clamp(finiteNumber(a.scale, 1), DRAMA_MIN_SCALE, DRAMA_MAX_SCALE),
        h: clamp(finiteNumber(a.h, 380), 120, 680),
        flipped: Boolean(a.flipped),
        slotIndex: Math.max(0, Math.floor(finiteNumber(a.slotIndex, actors.length))),
        isDramaLayout: Boolean(a.isDramaLayout),
        emotion: (typeof a.emotion === 'string' ? a.emotion : 'idle_calm') as TheaterEmotionPose,
        emote: (typeof a.emote === 'string' ? a.emote : 'none') as TheaterEmote,
        motion,
      });
    }

    const kb = asRecord(sc.kenBurns);
    const rawProps = Array.isArray(sc.props) ? sc.props : [];
    const props: PerformanceProp[] = rawProps
      .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
      .slice(0, 4)
      .map((p, i) => ({
        id: typeof p.id === 'string' ? p.id : `prop-${i}`,
        image: sanitizeImageSource(p.image),
        caption: typeof p.caption === 'string' ? p.caption : '',
        x: clamp(finiteNumber(p.x, 50), 10, 90),
        y: clamp(finiteNumber(p.y, 44), 10, 85),
        size: clamp(finiteNumber(p.size, 150), 64, 260),
        appearAt: clamp(finiteNumber(p.appearAt, 0.35), 0, 5),
        glow: p.glow !== false,
        bob: p.bob !== false,
      }));

    scenes.push({
      id: sc.id,
      sceneNumber: Math.max(1, Math.floor(finiteNumber(sc.sceneNumber, scenes.length + 1))),
      partIndex: Math.max(0, Math.floor(finiteNumber(sc.partIndex, scenes.length))),
      name: typeof sc.name === 'string' ? sc.name : '',
      mode: sc.mode === 'drama' ? 'drama' : 'story',
      start,
      end,
      bg: sanitizeImageSource(sc.bg) || FALLBACK_BACKGROUND,
      shotType: sc.shotType === 'two_shot_stage' ? 'two_shot_stage' : 'establishing_wide',
      lighting: sc.lighting === 'twilight_blue' ? 'twilight_blue' : 'daylight_crisp',
      transition: 'crossfade',
      fx: Array.isArray(sc.fx) ? sc.fx.filter((f): f is string => typeof f === 'string') : ['sun_motes'],
      kenBurns: {
        z0: clamp(finiteNumber(kb.z0, 1.01), 1.0, 1.15),
        z1: clamp(finiteNumber(kb.z1, 1.05), 1.0, 1.15),
        x0: clamp(finiteNumber(kb.x0, 0), -40, 40),
        x1: clamp(finiteNumber(kb.x1, 0), -40, 40),
        y0: clamp(finiteNumber(kb.y0, 0), -30, 30),
        y1: clamp(finiteNumber(kb.y1, 0), -30, 30),
      },
      actors,
      props,
    });
  }

  const cues: PerformanceCue[] = [];
  for (const rawCue of obj.cues) {
    if (!rawCue || typeof rawCue !== 'object' || Array.isArray(rawCue)) return null;
    const c = rawCue as Record<string, unknown>;
    if (typeof c.id !== 'string' || !c.id || typeof c.sceneId !== 'string' || !c.sceneId) return null;
    const start = finiteNumber(c.start, -1);
    const end = finiteNumber(c.end, -1);
    if (start < 0 || end <= start) return null;
    const emotion = PERFORMANCE_EMOTIONS.includes(c.emotion as PerformanceEmotion)
      ? (c.emotion as PerformanceEmotion)
      : 'neutral';
    const motion = PERFORMANCE_MOTIONS.includes(c.motion as PerformanceMotion)
      ? (c.motion as PerformanceMotion)
      : 'none';
    const zoom = clamp(finiteNumber(c.zoom, 1.05), 1.02, 1.12);
    const speakerId = typeof c.speakerId === 'string' && c.speakerId ? c.speakerId : null;
    const caption = typeof c.caption === 'string' ? c.caption : '';
    const kind = c.kind === 'dialogue' || c.kind === 'thought' ? c.kind : 'narration';

    cues.push({
      id: c.id,
      sceneId: c.sceneId,
      start,
      end,
      durationMs: Math.max(1000, Math.round(finiteNumber(c.durationMs, (end - start) * 1000))),
      kind,
      speakerId,
      actorId: speakerId,
      speakerName: typeof c.speakerName === 'string' && c.speakerName ? c.speakerName : null,
      voice: Math.max(0, Math.floor(finiteNumber(c.voice, 0))),
      caption,
      bubble: typeof c.bubble === 'string' && c.bubble.trim() ? c.bubble : null,
      subtitle: typeof c.subtitle === 'string' ? c.subtitle : caption,
      emotion,
      motion,
      zoom,
      acting: emotionToTheaterActing(emotion, motion),
    });
  }

  const rawCast = Array.isArray(obj.creditsCast) ? obj.creditsCast : [];
  const creditsCast = rawCast
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, MAX_DRAMA_ACTORS)
    .map((item, idx) => ({
      id: typeof item.id === 'string' ? item.id : `cast-${idx}`,
      name: typeof item.name === 'string' ? item.name : '',
      cutout: sanitizeImageSource(item.cutout) ?? '',
    }))
    .filter((item) => Boolean(item.cutout));

  return {
    version: obj.version,
    source: obj.source,
    inputHash: obj.inputHash,
    title: typeof obj.title === 'string' && obj.title.trim() ? obj.title : 'Untitled Story',
    author: typeof obj.author === 'string' ? obj.author : '',
    titleKicker: typeof obj.titleKicker === 'string' ? obj.titleKicker : 'ANIMATED STORY THEATER',
    mode: obj.mode === 'drama' ? 'drama' : 'story',
    styleId: typeof obj.styleId === 'string' ? obj.styleId : 'watercolor_storybook',
    // Enforce auto_smart so bubbles and subtitles never duplicate
    subtitleMode: obj.subtitleMode === 'narration_only' ? 'narration_only' : 'auto_smart',
    titleBg: sanitizeImageSource(obj.titleBg) || scenes[0]?.bg || FALLBACK_BACKGROUND,
    titleAct: {
      start: Math.max(0, finiteNumber(titleAct.start, 0)),
      end: Math.max(0.5, finiteNumber(titleAct.end, 3.2)),
    },
    creditsAct: {
      start: Math.max(0, finiteNumber(creditsAct.start, Math.max(0, totalDuration - 4.2))),
      end: Math.max(0.5, finiteNumber(creditsAct.end, totalDuration)),
    },
    totalDuration,
    creditsCast,
    scenes,
    cues,
  };
}
