import { DRAMA_ACTOR_WIDTH } from './drama';
import {
  FALLBACK_BACKGROUND,
  resolveCueCaptionDisplay,
  sanitizeAccentsForRealm,
  sanitizeWeatherForRealm,
  type ActorReaction,
  type LightingMood,
  type PerformanceActor,
  type PerformanceCue,
  type PerformanceProp,
  type PerformanceScene,
  type PerformanceTimeline,
  type SceneAccent,
  type SceneRealm,
  type SceneTimeOfDay,
  type SceneWeather,
  type SceneWindowMask,
  type SceneWindowRect,
  type TheaterEmote,
  type TheaterEmotionPose,
} from './story-performance';

export const CANVAS_1080P = { width: 1920, height: 1080 } as const;
export const CANVAS_720P = { width: 1280, height: 720 } as const;

export const CANVAS_WIDTH = CANVAS_1080P.width;
export const CANVAS_HEIGHT = CANVAS_1080P.height;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
const easeOutBack = (t: number) => {
  const x = clamp(t, 0, 1) - 1;
  const c = 1.70158;
  return 1 + (c + 1) * x * x * x + c * x * x;
};

/**
 * Proportional UI/FX scale factor relative to the 720p baseline (1.0 at 1280x720, 1.5 at 1920x1080).
 * Keeps typography, bubbles, particles, stroke widths, and camera offsets visually identical across 720p and 1080p.
 */
export function computeRendererScale(width: number, height: number): number {
  const safeW = Number.isFinite(width) && width > 0 ? width : CANVAS_WIDTH;
  const safeH = Number.isFinite(height) && height > 0 ? height : CANVAS_HEIGHT;
  return Math.min(safeW / CANVAS_720P.width, safeH / CANVAS_720P.height);
}

export type RendererMetrics = {
  scale: number;
  bubbleFontSize: number;
  bubbleHeaderFontSize: number;
  bubbleLineHeight: number;
  bubbleMaxTextWidth: number;
  subtitleFontSize: number;
  subtitleLineHeight: number;
  sceneBadgeFontSize: number;
  actorNameFontSize: number;
  titleFontSize: number;
  creditsTitleFontSize: number;
  rainLineWidth: number;
  snowBaseRadius: number;
};

export function getRendererMetrics(width: number, height: number): RendererMetrics {
  const s = computeRendererScale(width, height);
  return {
    scale: s,
    bubbleFontSize: Math.round(20 * s),
    bubbleHeaderFontSize: Math.round(16 * s),
    bubbleLineHeight: Math.round(26 * s),
    bubbleMaxTextWidth: Math.min(430 * s, width * 0.38),
    subtitleFontSize: Math.round(22 * s),
    subtitleLineHeight: Math.round(30 * s),
    sceneBadgeFontSize: Math.round(16 * s),
    actorNameFontSize: Math.round(15 * s),
    titleFontSize: Math.round(44 * s),
    creditsTitleFontSize: Math.round(46 * s),
    rainLineWidth: Number((1.8 * s).toFixed(2)),
    snowBaseRadius: Number((3.4 * s).toFixed(2)),
  };
}

/**
 * Pure deterministic hash returning a uniform value in [0, 1) from (seed, index, salt).
 * Guarantees live playback, scrubbing, and 1080p MP4 export match frame-for-frame with zero flicker.
 */
export function deterministicHash(seed: number, index: number, salt = 0): number {
  let h =
    ((seed | 0) ^
      Math.imul((index | 0) + 1, 0x9e3779b1) ^
      Math.imul((salt | 0) + 1, 0x85ebca6b)) >>>
    0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Deterministic damped lightning flash intensity in [0, 0.55] for `storm` weather.
 * Smooth exponential decay avoids harsh strobing while feeling dramatic and cinematic.
 */
export function computeStormLightningIntensity(seed: number, time: number): number {
  const cycle = 4.6;
  const phaseOffset = deterministicHash(seed, 0, 91) * cycle;
  const shifted = Math.max(0, time) + phaseOffset;
  const cycleIndex = Math.floor(shifted / cycle);
  const localT = shifted - cycleIndex * cycle;
  const triggerAt = 0.6 + deterministicHash(seed, cycleIndex, 92) * 2.2;
  const dt = localT - triggerAt;
  if (dt < 0 || dt > 0.65) return 0;
  const attack = smooth(clamp(dt / 0.035, 0, 1));
  const primary = Math.exp(-dt * 7.8);
  const echoDt = dt - 0.14;
  const echo = echoDt > 0 ? 0.45 * Math.exp(-echoDt * 12) : 0;
  return clamp(attack * (primary + echo) * 0.52, 0, 0.55);
}

export type WeatherRenderPlan = {
  effectiveWeather: SceneWeather;
  effectiveAccents: SceneAccent[];
  realm: SceneRealm;
  clippedToWindow: boolean;
  precipitationEnabled: boolean;
  lightningIntensity: number;
  rainStreakCount: number;
  rippleCount: number;
  snowFlakeCount: number;
  fogLayerCount: number;
  accentParticleCounts: Record<SceneAccent, number>;
};

/**
 * Pure deterministic weather/accent render plan enforcing realm rules so tests and
 * the Canvas2D renderer share the exact same physical constraints.
 */
export function computeWeatherStateAtTime(params: {
  weather: SceneWeather;
  realm: SceneRealm;
  hasWindowMask: boolean;
  timeOfDay: SceneTimeOfDay;
  accents: readonly SceneAccent[];
  seed: number;
  time: number;
}): WeatherRenderPlan {
  const { realm, hasWindowMask, seed, time } = params;
  const effectiveWeather = sanitizeWeatherForRealm(params.weather, realm, hasWindowMask);
  const effectiveAccents = sanitizeAccentsForRealm(params.accents, realm, hasWindowMask);
  const clippedToWindow = realm === 'indoor' && hasWindowMask;
  const precipitationEnabled = realm === 'outdoor' || clippedToWindow;

  const isStorm = precipitationEnabled && effectiveWeather === 'storm';
  const isRain = precipitationEnabled && (effectiveWeather === 'rain' || effectiveWeather === 'storm');
  const isSnow = precipitationEnabled && effectiveWeather === 'snow';
  const isFog = precipitationEnabled && effectiveWeather === 'fog';

  const windowFactor = clippedToWindow ? 0.55 : 1;
  const rainStreakCount = isRain ? Math.round((isStorm ? 140 : 92) * windowFactor) : 0;
  const rippleCount = isRain && realm === 'outdoor' ? (isStorm ? 26 : 16) : 0;
  const snowFlakeCount = isSnow ? Math.round(96 * windowFactor) : 0;
  const fogLayerCount = isFog ? 4 : 0;
  const lightningIntensity = isStorm ? computeStormLightningIntensity(seed, time) : 0;

  return {
    effectiveWeather,
    effectiveAccents,
    realm,
    clippedToWindow,
    precipitationEnabled,
    lightningIntensity,
    rainStreakCount,
    rippleCount,
    snowFlakeCount,
    fogLayerCount,
    accentParticleCounts: {
      autumn_leaves: effectiveAccents.includes('autumn_leaves') ? Math.round(24 * windowFactor) : 0,
      cherry_blossoms: effectiveAccents.includes('cherry_blossoms') ? Math.round(28 * windowFactor) : 0,
      fireflies: effectiveAccents.includes('fireflies') ? Math.round(22 * windowFactor) : 0,
    },
  };
}

export type CameraTransform = {
  zoom: number;
  panX: number; // px in canvas space
  panY: number; // px in canvas space
  shakeX: number; // px
  shakeY: number; // px
};

/**
 * Maps external HTTPS asset URLs to our safe same-origin proxy so Canvas2D
 * playback and `canvas.captureStream()` export never taint the canvas.
 */
export function resolveCanvasAssetUrl(rawUrl: string): string {
  const url = (rawUrl || '').trim();
  if (!url) return '';
  if (url.startsWith('/') && !url.startsWith('//')) return url;
  if (/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(url)) return url;
  if (/^https:\/\//i.test(url)) {
    if (typeof window !== 'undefined') {
      try {
        const parsed = new URL(url);
        if (parsed.origin === window.location.origin) return url;
      } catch {
        return '';
      }
    }
    return `/api/story-theater/asset?url=${encodeURIComponent(url)}`;
  }
  return '';
}

export function collectTimelineAssetUrls(timeline: PerformanceTimeline): string[] {
  const urls = new Set<string>();
  urls.add(FALLBACK_BACKGROUND);
  if (timeline.titleBg) urls.add(timeline.titleBg);
  for (const scene of timeline.scenes) {
    if (scene.bg) urls.add(scene.bg);
    for (const actor of scene.actors) {
      if (actor.cutout) urls.add(actor.cutout);
    }
    for (const prop of scene.props) {
      if (prop.image) urls.add(prop.image);
    }
  }
  for (const cast of timeline.creditsCast) {
    if (cast.cutout) urls.add(cast.cutout);
  }
  return Array.from(urls);
}

function loadSingleImage(rawUrl: string): Promise<HTMLImageElement | null> {
  const resolved = resolveCanvasAssetUrl(rawUrl);
  if (!resolved) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = resolved;
  });
}

export async function loadTimelineAssets(
  timeline: PerformanceTimeline,
  signal?: AbortSignal,
): Promise<Map<string, HTMLImageElement>> {
  const urls = collectTimelineAssetUrls(timeline);
  const assets = new Map<string, HTMLImageElement>();
  const results = await Promise.all(
    urls.map(async (url) => {
      if (signal?.aborted) return [url, null] as const;
      const img = await loadSingleImage(url);
      return [url, img] as const;
    }),
  );
  for (const [url, img] of results) {
    if (img) assets.set(url, img);
  }
  return assets;
}

export function computeStageCursorTimings(timeline: PerformanceTimeline): {
  starts: number[];
  durations: number[];
} {
  const starts: number[] = [timeline.titleAct.start];
  const durations: number[] = [Math.max(0.5, timeline.titleAct.end - timeline.titleAct.start)];
  for (const cue of timeline.cues) {
    starts.push(cue.start);
    durations.push(Math.max(0.5, cue.end - cue.start));
  }
  starts.push(timeline.creditsAct.start);
  durations.push(Math.max(0.5, timeline.creditsAct.end - timeline.creditsAct.start));
  return { starts, durations };
}

function findSceneAt(timeline: PerformanceTimeline, t: number): { scene: PerformanceScene; index: number } {
  const scenes = timeline.scenes;
  for (let i = 0; i < scenes.length; i++) {
    if (t >= scenes[i].start && (t < scenes[i].end || i === scenes.length - 1)) {
      return { scene: scenes[i], index: i };
    }
  }
  if (scenes.length && t < scenes[0].start) return { scene: scenes[0], index: 0 };
  return { scene: scenes[scenes.length - 1], index: Math.max(0, scenes.length - 1) };
}

function findActiveCueAt(timeline: PerformanceTimeline, t: number): { cue: PerformanceCue | null; index: number } {
  for (let i = 0; i < timeline.cues.length; i++) {
    const cue = timeline.cues[i];
    if (t >= cue.start && t <= cue.end) return { cue, index: i };
  }
  return { cue: null, index: -1 };
}

function cueTargetCamera(
  scene: PerformanceScene,
  cue: PerformanceCue | null,
  w: number,
  h: number,
): { zoom: number; panX: number; panY: number } {
  if (!cue) {
    return { zoom: scene.kenBurns.z0, panX: 0, panY: 0 };
  }
  const s = computeRendererScale(w, h);
  const zoom = clamp(cue.cameraZoom || cue.zoom || 1.05, 1.0, 1.38);
  const rawPanX = (cue.cameraPanX / 100) * w;
  const rawPanY = (cue.cameraPanY / 100) * h;
  // Clamp pan strictly within zoom slack so the scene background NEVER reveals empty edges!
  const maxPanX = Math.max(0, ((zoom - 1) * w) / 2 - 4 * s);
  const maxPanY = Math.max(0, ((zoom - 1) * h) / 2 - 4 * s);
  return {
    zoom,
    panX: clamp(rawPanX, -maxPanX, maxPanX),
    panY: clamp(rawPanY, -maxPanY, maxPanY),
  };
}

/**
 * Pure deterministic camera transform for smooth pan, close-up framing,
 * subtle Ken Burns drift, and damped impact/subtle camera shake.
 */
export function computeCameraTransform(
  timeline: PerformanceTimeline,
  scene: PerformanceScene,
  activeCue: PerformanceCue | null,
  activeCueIndex: number,
  t: number,
  w: number,
  h: number,
): CameraTransform {
  const s = computeRendererScale(w, h);
  const localT = Math.max(0, t - scene.start);
  const sceneDur = Math.max(0.1, scene.end - scene.start);
  const sceneProgress = clamp(localT / sceneDur, 0, 1);
  if (timeline.narrativeStyle === 'scenic' || timeline.narrativeStyle === 'monologue') {
    const progress = smooth(sceneProgress);
    const scenic = timeline.narrativeStyle === 'scenic';
    return {
      zoom: 1.04 + progress * (scenic ? 0.06 : 0.02),
      panX: scenic ? (progress - 0.5) * w * 0.03 : 0,
      panY: 0,
      shakeX: 0,
      shakeY: 0,
    };
  }

  const curTarget = cueTargetCamera(scene, activeCue, w, h);
  const prevCue =
    activeCueIndex > 0 && timeline.cues[activeCueIndex - 1]?.sceneId === scene.id
      ? timeline.cues[activeCueIndex - 1]
      : null;
  const prevTarget = prevCue
    ? cueTargetCamera(scene, prevCue, w, h)
    : { zoom: scene.kenBurns.z0, panX: 0, panY: 0 };

  const cueElapsed = activeCue ? Math.max(0, t - activeCue.start) : localT;
  const easeP = smooth(clamp(cueElapsed / 0.58, 0, 1));

  // Gentle continuous Ken Burns breath on top of smooth cue camera easing
  const kbZoomDrift = lerp(0, 0.025, sceneProgress);
  const kbPanDriftX = lerp(scene.kenBurns.x0, scene.kenBurns.x1, sceneProgress) * 0.4 * s;

  const zoom = clamp(lerp(prevTarget.zoom, curTarget.zoom, easeP) + kbZoomDrift, 1.0, 1.42);
  const maxPanX = Math.max(0, ((zoom - 1) * w) / 2 - 2 * s);
  const maxPanY = Math.max(0, ((zoom - 1) * h) / 2 - 2 * s);

  const panX = clamp(lerp(prevTarget.panX, curTarget.panX, easeP) + kbPanDriftX, -maxPanX, maxPanX);
  const panY = clamp(lerp(prevTarget.panY, curTarget.panY, easeP), -maxPanY, maxPanY);

  let shakeX = 0;
  let shakeY = 0;
  const shakeMode = activeCue?.cameraShake ?? 'none';
  if (shakeMode === 'impact' && cueElapsed < 0.55) {
    const env = Math.exp(-cueElapsed * 6.2) * smooth(clamp(cueElapsed / 0.04, 0, 1));
    shakeX = Math.sin(cueElapsed * 44) * 7.5 * s * env;
    shakeY = Math.cos(cueElapsed * 37) * 4.5 * s * env;
  } else if (shakeMode === 'subtle') {
    shakeX = Math.sin(t * 21) * 1.8 * s;
    shakeY = Math.cos(t * 17) * 1.1 * s;
  }

  shakeX = clamp(shakeX, -maxPanX - panX, maxPanX - panX);
  shakeY = clamp(shakeY, -maxPanY - panY, maxPanY - panY);
  return { zoom, panX, panY, shakeX, shakeY };
}

function projectWorldToScreen(
  wx: number,
  wy: number,
  cam: CameraTransform,
  w: number,
  h: number,
): { sx: number; sy: number } {
  return {
    sx: (wx - w / 2) * cam.zoom + w / 2 + cam.panX + cam.shakeX,
    sy: (wy - h / 2) * cam.zoom + h / 2 + cam.panY + cam.shakeY,
  };
}

function speakingWeight(actorId: string, scene: PerformanceScene, timeline: PerformanceTimeline, t: number): number {
  let maxW = 0;
  for (const cue of timeline.cues) {
    if (cue.sceneId !== scene.id || cue.speakerId !== actorId) continue;
    if (t < cue.start || t > cue.end + 0.24) continue;
    const up = smooth(clamp((t - cue.start) / 0.2, 0, 1));
    const down = t <= cue.end ? 1 : smooth(clamp(1 - (t - cue.end) / 0.24, 0, 1));
    const w = up * down;
    if (w > maxW) maxW = w;
  }
  return maxW;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | undefined,
  w: number,
  h: number,
  zoom: number,
  panX: number,
  panY: number,
  alpha = 1,
) {
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  if (!img || !img.naturalWidth || !img.naturalHeight) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#5a7662');
    grad.addColorStop(1, '#364d3e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    return;
  }
  const scaleCover = Math.max(w / img.naturalWidth, h / img.naturalHeight) * zoom;
  const dw = img.naturalWidth * scaleCover;
  const dh = img.naturalHeight * scaleCover;
  const dx = (w - dw) / 2 + panX;
  const dy = (h - dh) / 2 + panY;
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

// === Deterministic 6-Weather + 3-Seasonal-Accent Canvas2D Engine ===

type RegionBox = { x: number; y: number; w: number; h: number };

function drawCloudyOverlay(
  ctx: CanvasRenderingContext2D,
  region: RegionBox,
  seed: number,
  t: number,
  s: number,
  timeOfDay: SceneTimeOfDay,
  isStorm: boolean,
) {
  const { x, y, w, h } = region;
  const wash = ctx.createLinearGradient(x, y, x, y + h);
  if (isStorm) {
    wash.addColorStop(0, 'rgba(22, 34, 58, 0.38)');
    wash.addColorStop(0.55, 'rgba(30, 44, 68, 0.22)');
    wash.addColorStop(1, 'rgba(20, 30, 48, 0.14)');
  } else if (timeOfDay === 'night') {
    wash.addColorStop(0, 'rgba(30, 42, 74, 0.24)');
    wash.addColorStop(1, 'rgba(20, 30, 56, 0.08)');
  } else {
    wash.addColorStop(0, 'rgba(148, 168, 192, 0.24)');
    wash.addColorStop(0.5, 'rgba(170, 185, 202, 0.10)');
    wash.addColorStop(1, 'rgba(170, 185, 202, 0)');
  }
  ctx.fillStyle = wash;
  ctx.fillRect(x, y, w, h);

  const cloudCount = isStorm ? 7 : 5;
  for (let i = 0; i < cloudCount; i++) {
    const speed = (10 + deterministicHash(seed, i, 11) * 16) * s;
    const rawX = deterministicHash(seed, i, 12) * (w + 360 * s) + t * speed;
    const cx = x + (rawX % (w + 360 * s)) - 180 * s;
    const cy = y + (0.08 + deterministicHash(seed, i, 13) * 0.26) * h;
    const rx = (110 + deterministicHash(seed, i, 14) * 130) * s;
    const ry = rx * 0.34;
    const grad = ctx.createRadialGradient(cx, cy, rx * 0.12, cx, cy, rx);
    if (isStorm) {
      grad.addColorStop(0, 'rgba(42, 54, 78, 0.34)');
      grad.addColorStop(1, 'rgba(42, 54, 78, 0)');
    } else if (timeOfDay === 'sunset') {
      grad.addColorStop(0, 'rgba(232, 180, 168, 0.24)');
      grad.addColorStop(1, 'rgba(232, 180, 168, 0)');
    } else {
      grad.addColorStop(0, 'rgba(218, 228, 240, 0.28)');
      grad.addColorStop(1, 'rgba(218, 228, 240, 0)');
    }
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawFogLayers(
  ctx: CanvasRenderingContext2D,
  region: RegionBox,
  seed: number,
  t: number,
  s: number,
  timeOfDay: SceneTimeOfDay,
  layerCount: number,
) {
  const { x, y, w, h } = region;
  const veil = ctx.createLinearGradient(x, y, x, y + h);
  const rgb = timeOfDay === 'night' ? '176, 196, 224' : timeOfDay === 'sunset' ? '248, 224, 210' : '236, 242, 248';
  veil.addColorStop(0, `rgba(${rgb}, 0.14)`);
  veil.addColorStop(0.55, `rgba(${rgb}, 0.24)`);
  veil.addColorStop(1, `rgba(${rgb}, 0.36)`);
  ctx.fillStyle = veil;
  ctx.fillRect(x, y, w, h);

  for (let i = 0; i < layerCount; i++) {
    const dir = i % 2 === 0 ? 1 : -1;
    const speed = (14 + deterministicHash(seed, i, 21) * 18) * s;
    const span = w + 480 * s;
    const offset = (((deterministicHash(seed, i, 22) * span + t * speed * dir) % span) + span) % span;
    const cx = x + offset - 240 * s;
    const cy = y + (0.45 + (i / Math.max(1, layerCount)) * 0.45) * h;
    const rx = (220 + deterministicHash(seed, i, 23) * 200) * s;
    const ry = rx * 0.28;
    const g = ctx.createRadialGradient(cx, cy, rx * 0.1, cx, cy, rx);
    g.addColorStop(0, `rgba(${rgb}, 0.32)`);
    g.addColorStop(0.6, `rgba(${rgb}, 0.14)`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawRainAndStorm(
  ctx: CanvasRenderingContext2D,
  region: RegionBox,
  seed: number,
  t: number,
  s: number,
  timeOfDay: SceneTimeOfDay,
  plan: WeatherRenderPlan,
  isStorm: boolean,
  includeRipples: boolean,
) {
  const { x, y, w, h } = region;

  // Low atmospheric rain mist
  const mist = ctx.createLinearGradient(x, y + h * 0.55, x, y + h);
  mist.addColorStop(0, 'rgba(180, 206, 226, 0)');
  mist.addColorStop(1, isStorm ? 'rgba(148, 174, 206, 0.26)' : 'rgba(198, 218, 234, 0.20)');
  ctx.fillStyle = mist;
  ctx.fillRect(x, y + h * 0.55, w, h * 0.45);

  const windSlope = isStorm ? -0.28 : -0.17;
  const count = plan.rainStreakCount;
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const depth = 0.45 + deterministicHash(seed, i, 31) * 0.55; // 0.45 far .. 1.0 near
    const speedY = (isStorm ? 780 : 620) * (0.7 + depth * 0.55) * s;
    const length = (isStorm ? 34 : 26) * depth * s;
    const periodH = h + length * 2;
    const rawY = deterministicHash(seed, i, 32) * periodH + t * speedY;
    const py = y + (rawY % periodH) - length;
    const baseX = deterministicHash(seed, i, 33) * (w + 180 * s) - 60 * s;
    const driftX = (rawY % periodH) * windSlope;
    const px = x + (((baseX + driftX) % (w + 180 * s)) + (w + 180 * s)) % (w + 180 * s) - 90 * s;

    const alpha = (isStorm ? 0.34 : 0.28) * depth;
    ctx.strokeStyle =
      timeOfDay === 'night'
        ? `rgba(196, 222, 255, ${alpha.toFixed(3)})`
        : `rgba(224, 238, 252, ${alpha.toFixed(3)})`;
    ctx.lineWidth = (isStorm ? 2.1 : 1.7) * depth * s;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + length * windSlope, py + length);
    ctx.stroke();
  }
  ctx.restore();

  // Ground splash ripples (outdoor foreground only)
  if (includeRipples && plan.rippleCount > 0) {
    ctx.save();
    for (let i = 0; i < plan.rippleCount; i++) {
      const cycleDur = 0.55 + deterministicHash(seed, i, 41) * 0.45;
      const offset = deterministicHash(seed, i, 42) * cycleDur;
      const phase = ((t + offset) % cycleDur) / cycleDur; // 0..1
      const cycleIdx = Math.floor((t + offset) / cycleDur);
      const rx = x + (0.06 + deterministicHash(seed, i * 17 + cycleIdx, 43) * 0.88) * w;
      const ry = y + (0.79 + deterministicHash(seed, i * 17 + cycleIdx, 44) * 0.17) * h;
      const radiusX = (4 + phase * 18) * s;
      const radiusY = radiusX * 0.28;
      const alpha = (1 - phase) * (isStorm ? 0.48 : 0.36);

      ctx.strokeStyle = `rgba(224, 240, 255, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.4 * s;
      ctx.beginPath();
      ctx.ellipse(rx, ry, radiusX, radiusY, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Damped storm lightning flash & distant bolt silhouette
  if (isStorm && plan.lightningIntensity > 0.01) {
    const flash = plan.lightningIntensity;
    ctx.save();
    ctx.fillStyle = `rgba(232, 244, 255, ${(flash * 0.62).toFixed(3)})`;
    ctx.fillRect(x, y, w, h);

    if (flash > 0.2) {
      const boltX = x + (0.2 + deterministicHash(seed, Math.floor(t / 4.6), 49) * 0.6) * w;
      const boltTop = y + h * 0.02;
      const boltLen = h * 0.38;
      ctx.strokeStyle = `rgba(255, 255, 255, ${clamp(flash * 1.4, 0, 0.85).toFixed(3)})`;
      ctx.lineWidth = 2.6 * s;
      ctx.beginPath();
      ctx.moveTo(boltX, boltTop);
      ctx.lineTo(boltX - 16 * s, boltTop + boltLen * 0.32);
      ctx.lineTo(boltX + 10 * s, boltTop + boltLen * 0.56);
      ctx.lineTo(boltX - 12 * s, boltTop + boltLen);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawSnowflakes(
  ctx: CanvasRenderingContext2D,
  region: RegionBox,
  seed: number,
  t: number,
  s: number,
  flakeCount: number,
) {
  const { x, y, w, h } = region;
  ctx.save();
  for (let i = 0; i < flakeCount; i++) {
    const depth = 0.45 + deterministicHash(seed, i, 51) * 0.55;
    const fallSpeed = (44 + deterministicHash(seed, i, 52) * 58) * depth * s;
    const swayAmp = (12 + deterministicHash(seed, i, 53) * 24) * depth * s;
    const swayFreq = 0.7 + deterministicHash(seed, i, 54) * 1.1;
    const phase = deterministicHash(seed, i, 55) * Math.PI * 2;

    const spanY = h + 24 * s;
    const py = y + ((deterministicHash(seed, i, 56) * spanY + t * fallSpeed) % spanY) - 12 * s;
    const baseX = deterministicHash(seed, i, 57) * w;
    const px = x + (((baseX + Math.sin(t * swayFreq + phase) * swayAmp + t * 14 * s) % w) + w) % w;
    const r = (2.1 + depth * 3.1) * s;
    const alpha = 0.45 + depth * 0.42;

    const g = ctx.createRadialGradient(px, py, 0, px, py, r * 1.45);
    g.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
    g.addColorStop(0.6, `rgba(236, 246, 255, ${(alpha * 0.75).toFixed(3)})`);
    g.addColorStop(1, 'rgba(236, 246, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, r * 1.45, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSeasonalAccents(
  ctx: CanvasRenderingContext2D,
  region: RegionBox,
  seed: number,
  t: number,
  s: number,
  plan: WeatherRenderPlan,
) {
  const { x, y, w, h } = region;

  // 1. Autumn leaves
  const leafCount = plan.accentParticleCounts.autumn_leaves;
  if (leafCount > 0) {
    const palette = ['#d97706', '#c2410c', '#b91c1c', '#eab308', '#9a3412'];
    ctx.save();
    for (let i = 0; i < leafCount; i++) {
      const depth = 0.55 + deterministicHash(seed, i, 61) * 0.45;
      const fallSpeed = (34 + deterministicHash(seed, i, 62) * 32) * depth * s;
      const windX = (28 + deterministicHash(seed, i, 63) * 26) * depth * s;
      const spanY = h + 40 * s;
      const spanX = w + 80 * s;
      const py = y + ((deterministicHash(seed, i, 64) * spanY + t * fallSpeed) % spanY) - 20 * s;
      const px =
        x +
        (((deterministicHash(seed, i, 65) * spanX +
          t * windX +
          Math.sin(t * 1.5 + i * 1.9) * 26 * s) %
          spanX) +
          spanX) %
          spanX -
        40 * s;
      const rot = deterministicHash(seed, i, 66) * Math.PI * 2 + t * (1.2 + (i % 3) * 0.4);
      const tumble = 0.45 + 0.55 * Math.cos(t * 2.4 + i);
      const rx = 8.5 * depth * s;
      const ry = 4.6 * depth * s;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.scale(1, tumble);
      ctx.fillStyle = palette[i % palette.length];
      ctx.globalAlpha = 0.86;
      ctx.beginPath();
      ctx.moveTo(-rx, 0);
      ctx.quadraticCurveTo(0, -ry * 1.4, rx, 0);
      ctx.quadraticCurveTo(0, ry * 1.4, -rx, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // 2. Cherry blossoms
  const petalCount = plan.accentParticleCounts.cherry_blossoms;
  if (petalCount > 0) {
    const palette = ['#fbcfe8', '#f9a8d4', '#fde2e4', '#fff1f2'];
    ctx.save();
    for (let i = 0; i < petalCount; i++) {
      const depth = 0.5 + deterministicHash(seed, i, 71) * 0.5;
      const fallSpeed = (28 + deterministicHash(seed, i, 72) * 28) * depth * s;
      const windX = (36 + deterministicHash(seed, i, 73) * 30) * depth * s;
      const spanY = h + 32 * s;
      const spanX = w + 64 * s;
      const py = y + ((deterministicHash(seed, i, 74) * spanY + t * fallSpeed) % spanY) - 16 * s;
      const px =
        x +
        (((deterministicHash(seed, i, 75) * spanX +
          t * windX +
          Math.sin(t * 1.9 + i * 2.3) * 22 * s) %
          spanX) +
          spanX) %
          spanX -
        32 * s;
      const rot = deterministicHash(seed, i, 76) * Math.PI * 2 + t * (1.6 + (i % 4) * 0.35);
      const tumble = 0.4 + 0.6 * Math.cos(t * 2.9 + i * 1.3);
      const r = 6.2 * depth * s;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.scale(1, tumble);
      ctx.fillStyle = palette[i % palette.length];
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.ellipse(0, 0, r, r * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // 3. Fireflies
  const fireflyCount = plan.accentParticleCounts.fireflies;
  if (fireflyCount > 0) {
    ctx.save();
    for (let i = 0; i < fireflyCount; i++) {
      const fSeed = i * 1.6180339 + deterministicHash(seed, i, 81) * 10;
      const fx = x + (0.06 + (Math.sin(fSeed * 3.1 + t * 0.36) * 0.44 + 0.44)) * w;
      const fy = y + (0.14 + (Math.cos(fSeed * 2.7 + t * 0.28) * 0.36 + 0.36)) * h;
      const pulse = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * 2.6 + fSeed * 4));
      const haloR = (8.5 + (i % 3) * 3) * s;
      const halo = ctx.createRadialGradient(fx, fy, 0, fx, fy, haloR);
      halo.addColorStop(0, `rgba(255, 252, 210, ${(0.88 * pulse).toFixed(3)})`);
      halo.addColorStop(0.4, `rgba(253, 224, 71, ${(0.45 * pulse).toFixed(3)})`);
      halo.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(fx, fy, haloR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawRealmAmbientMotes(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  realm: SceneRealm,
  lighting: LightingMood,
  seed: number,
  t: number,
  s: number,
) {
  ctx.save();
  if (realm === 'underwater') {
    // Gentle rising underwater bubbles & subtle aqua shimmer (never rain/snow!)
    for (let i = 0; i < 20; i++) {
      const depth = 0.5 + deterministicHash(seed, i, 101) * 0.5;
      const speed = (24 + deterministicHash(seed, i, 102) * 32) * depth * s;
      const span = h + 30 * s;
      const py = h - (((deterministicHash(seed, i, 103) * span + t * speed) % span) - 15 * s);
      const px =
        deterministicHash(seed, i, 104) * w + Math.sin(t * 1.4 + i) * 12 * s;
      const r = (3.2 + depth * 4.5) * s;
      ctx.strokeStyle = 'rgba(214, 246, 255, 0.42)';
      ctx.fillStyle = 'rgba(214, 246, 255, 0.14)';
      ctx.lineWidth = 1.2 * s;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (realm === 'space') {
    // Twinkling deterministic starlight motes (never rain/snow!)
    for (let i = 0; i < 26; i++) {
      const px = deterministicHash(seed, i, 111) * w;
      const py = deterministicHash(seed, i, 112) * h * 0.85;
      const pulse = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * (1.8 + (i % 4) * 0.6) + i * 2.1));
      const r = (1.6 + (i % 3) * 0.9) * s;
      ctx.fillStyle = `rgba(244, 247, 255, ${(0.72 * pulse).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (lighting === 'warm_sunlight' || lighting === 'neutral') {
    // Subtle storybook sun motes
    for (let i = 0; i < 12; i++) {
      const mSeed = i * 1.6180339 + deterministicHash(seed, i, 121);
      const mx = (Math.sin(mSeed * 7.1 + t * 0.18) * 0.46 + 0.5) * w;
      const my = (Math.cos(mSeed * 5.3 + t * 0.14) * 0.4 + 0.45) * h;
      const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.2 + mSeed * 4));
      const r = 3.8 * s * (0.7 + (i % 3) * 0.25);
      ctx.fillStyle = `rgba(255, 250, 224, ${(0.28 * pulse).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function windowMaskRects(mask: SceneWindowMask): SceneWindowRect[] {
  return mask.rects && mask.rects.length > 0
    ? [mask.windowRect, ...mask.rects]
    : [mask.windowRect];
}

/**
 * Renders outdoor sky lighting (`day`/`sunset`/`night`), weather (`rain`/`storm`/`snow`/`fog`/`cloudy`),
 * and seasonal accents STRICTLY clipped to the indoor window opening — NEVER raining inside the room!
 * Also adds a gentle interior light spill from the window onto the room.
 */
function drawIndoorWindowEffects(
  ctx: CanvasRenderingContext2D,
  scene: PerformanceScene,
  plan: WeatherRenderPlan,
  w: number,
  h: number,
  t: number,
  s: number,
) {
  if (!scene.windowMask) return;
  const rects = windowMaskRects(scene.windowMask);
  const primary = scene.windowMask.windowRect;
  const winBox: RegionBox = {
    x: primary.x * w,
    y: primary.y * h,
    w: primary.w * w,
    h: primary.h * h,
  };

  // 1. Clipped outdoor view strictly inside window panes
  ctx.save();
  ctx.beginPath();
  for (const r of rects) {
    ctx.rect(r.x * w, r.y * h, r.w * w, r.h * h);
  }
  ctx.clip();

  // Outdoor timeOfDay sky transformation seen through the window
  if (scene.timeOfDay === 'sunset') {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    const mult = ctx.createLinearGradient(winBox.x, winBox.y, winBox.x, winBox.y + winBox.h);
    mult.addColorStop(0, '#c08497');
    mult.addColorStop(0.5, '#f6a874');
    mult.addColorStop(1, '#f4c089');
    ctx.fillStyle = mult;
    ctx.fillRect(winBox.x, winBox.y, winBox.w, winBox.h);
    ctx.restore();

    const glow = ctx.createRadialGradient(
      winBox.x + winBox.w * 0.55,
      winBox.y + winBox.h * 0.72,
      winBox.w * 0.05,
      winBox.x + winBox.w * 0.55,
      winBox.y + winBox.h * 0.72,
      winBox.w * 0.72,
    );
    glow.addColorStop(0, 'rgba(255, 224, 146, 0.52)');
    glow.addColorStop(0.55, 'rgba(251, 146, 60, 0.24)');
    glow.addColorStop(1, 'rgba(139, 92, 246, 0.16)');
    ctx.fillStyle = glow;
    ctx.fillRect(winBox.x, winBox.y, winBox.w, winBox.h);
  } else if (scene.timeOfDay === 'night') {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    const mult = ctx.createLinearGradient(winBox.x, winBox.y, winBox.x, winBox.y + winBox.h);
    mult.addColorStop(0, '#131d47');
    mult.addColorStop(0.65, '#1d2d66');
    mult.addColorStop(1, '#26386c');
    ctx.fillStyle = mult;
    ctx.fillRect(winBox.x, winBox.y, winBox.w, winBox.h);
    ctx.restore();

    const nightSky = ctx.createLinearGradient(winBox.x, winBox.y, winBox.x, winBox.y + winBox.h);
    nightSky.addColorStop(0, 'rgba(12, 20, 56, 0.56)');
    nightSky.addColorStop(1, 'rgba(22, 34, 78, 0.28)');
    ctx.fillStyle = nightSky;
    ctx.fillRect(winBox.x, winBox.y, winBox.w, winBox.h);

    // Deterministic stars & soft moon outside the window
    for (let i = 0; i < 18; i++) {
      const sx = winBox.x + (0.06 + deterministicHash(scene.seed, i, 131) * 0.88) * winBox.w;
      const sy = winBox.y + (0.06 + deterministicHash(scene.seed, i, 132) * 0.58) * winBox.h;
      const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.4 + i * 1.7));
      ctx.fillStyle = `rgba(255, 250, 224, ${(0.88 * twinkle).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, (1.4 + (i % 3) * 0.7) * s, 0, Math.PI * 2);
      ctx.fill();
    }
    const moonX = winBox.x + winBox.w * 0.76;
    const moonY = winBox.y + winBox.h * 0.24;
    const moonHalo = ctx.createRadialGradient(moonX, moonY, 6 * s, moonX, moonY, 46 * s);
    moonHalo.addColorStop(0, 'rgba(254, 249, 195, 0.85)');
    moonHalo.addColorStop(0.35, 'rgba(254, 249, 195, 0.32)');
    moonHalo.addColorStop(1, 'rgba(254, 249, 195, 0)');
    ctx.fillStyle = moonHalo;
    ctx.beginPath();
    ctx.arc(moonX, moonY, 46 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  // Outdoor weather strictly inside the window opening
  if (plan.effectiveWeather === 'cloudy' || plan.effectiveWeather === 'storm') {
    drawCloudyOverlay(ctx, winBox, scene.seed, t, s, scene.timeOfDay, plan.effectiveWeather === 'storm');
  }
  if (plan.effectiveWeather === 'fog') {
    drawFogLayers(ctx, winBox, scene.seed, t, s, scene.timeOfDay, plan.fogLayerCount);
  }
  if (plan.effectiveWeather === 'rain' || plan.effectiveWeather === 'storm') {
    drawRainAndStorm(
      ctx,
      winBox,
      scene.seed,
      t,
      s,
      scene.timeOfDay,
      plan,
      plan.effectiveWeather === 'storm',
      false, // never ground ripples inside the window sky!
    );
  }
  if (plan.effectiveWeather === 'snow') {
    drawSnowflakes(ctx, winBox, scene.seed, t, s, plan.snowFlakeCount);
  }

  // Outdoor seasonal accents strictly outside the window
  drawSeasonalAccents(ctx, winBox, scene.seed, t, s, plan);

  // Subtle glass reflection sheen
  const sheen = ctx.createLinearGradient(winBox.x, winBox.y, winBox.x + winBox.w, winBox.y + winBox.h);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  sheen.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0.06)');
  ctx.fillStyle = sheen;
  ctx.fillRect(winBox.x, winBox.y, winBox.w, winBox.h);
  ctx.restore();

  // 2. Soft interior ambient light spill from the window into the room (NO precipitation inside!)
  const spillCx = winBox.x + winBox.w * 0.5;
  const spillCy = winBox.y + winBox.h * 0.55;
  if (scene.timeOfDay === 'sunset') {
    const spill = ctx.createRadialGradient(spillCx, spillCy, winBox.w * 0.12, spillCx, spillCy, w * 0.65);
    spill.addColorStop(0, 'rgba(255, 196, 128, 0.18)');
    spill.addColorStop(0.6, 'rgba(245, 158, 100, 0.08)');
    spill.addColorStop(1, 'rgba(245, 158, 100, 0)');
    ctx.fillStyle = spill;
    ctx.fillRect(0, 0, w, h);
  } else if (scene.timeOfDay === 'night') {
    const roomTint = ctx.createLinearGradient(0, 0, 0, h);
    roomTint.addColorStop(0, 'rgba(18, 28, 64, 0.24)');
    roomTint.addColorStop(1, 'rgba(14, 22, 50, 0.16)');
    ctx.fillStyle = roomTint;
    ctx.fillRect(0, 0, w, h);
  }
  if (plan.lightningIntensity > 0.05) {
    const rim = ctx.createRadialGradient(spillCx, spillCy, winBox.w * 0.1, spillCx, spillCy, w * 0.7);
    rim.addColorStop(0, `rgba(224, 240, 255, ${(plan.lightningIntensity * 0.34).toFixed(3)})`);
    rim.addColorStop(1, 'rgba(224, 240, 255, 0)');
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, w, h);
  }
}

function drawLightingAndAtmosphere(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: PerformanceScene | undefined,
  lighting: LightingMood,
  t: number,
  spotlightPoint?: { sx: number; sy: number },
) {
  const s = computeRendererScale(w, h);
  const realm: SceneRealm = scene?.realm ?? 'outdoor';
  const timeOfDay: SceneTimeOfDay = scene?.timeOfDay ?? (lighting === 'night_blue' ? 'night' : 'day');
  const seed = scene?.seed ?? 1337;
  const hasWindowMask = Boolean(scene?.windowMask);
  const plan = computeWeatherStateAtTime({
    weather: scene?.weather ?? 'clear',
    realm,
    hasWindowMask,
    timeOfDay,
    accents: scene?.accents ?? [],
    seed,
    time: t,
  });

  // If the scene already uses a native sunset/night v3 lighting key, soften the CSS-like wash
  // so we preserve the rich watercolor contrast instead of muddying it.
  const hasNativeLightingKey = Boolean(
    scene?.bg && (scene.bg.endsWith('/night.webp') || scene.bg.endsWith('/sunset.webp')),
  );
  const washFactor = hasNativeLightingKey ? 0.38 : 1.0;

  ctx.save();

  // 1. Outdoor foreground weather & seasonal accents (never inside indoor rooms!)
  if (realm === 'outdoor') {
    const fullBox: RegionBox = { x: 0, y: 0, w, h };
    if (plan.effectiveWeather === 'cloudy' || plan.effectiveWeather === 'storm') {
      drawCloudyOverlay(ctx, fullBox, seed, t, s, timeOfDay, plan.effectiveWeather === 'storm');
    }
    if (plan.effectiveWeather === 'fog') {
      drawFogLayers(ctx, fullBox, seed, t, s, timeOfDay, plan.fogLayerCount);
    }
    if (plan.effectiveWeather === 'rain' || plan.effectiveWeather === 'storm') {
      drawRainAndStorm(
        ctx,
        fullBox,
        seed,
        t,
        s,
        timeOfDay,
        plan,
        plan.effectiveWeather === 'storm',
        true,
      );
    }
    if (plan.effectiveWeather === 'snow') {
      drawSnowflakes(ctx, fullBox, seed, t, s, plan.snowFlakeCount);
    }
    drawSeasonalAccents(ctx, fullBox, seed, t, s, plan);
  }

  // 2. Lighting mood wash
  if (lighting === 'night_blue') {
    const wash = ctx.createLinearGradient(0, 0, 0, h);
    wash.addColorStop(0, `rgba(18, 30, 74, ${(0.36 * washFactor).toFixed(3)})`);
    wash.addColorStop(1, `rgba(10, 18, 46, ${(0.22 * washFactor).toFixed(3)})`);
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, w, h);
  } else if (lighting === 'warm_sunlight') {
    const sun = ctx.createRadialGradient(w * 0.22, h * 0.1, 20 * s, w * 0.22, h * 0.1, w * 0.72);
    sun.addColorStop(0, `rgba(255, 240, 185, ${(0.22 * washFactor).toFixed(3)})`);
    sun.addColorStop(0.5, `rgba(255, 224, 150, ${(0.08 * washFactor).toFixed(3)})`);
    sun.addColorStop(1, 'rgba(255, 240, 185, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
  } else if (lighting === 'tense_spotlight') {
    const fx = spotlightPoint ? clamp(spotlightPoint.sx, w * 0.15, w * 0.85) : w * 0.5;
    const fy = spotlightPoint ? clamp(spotlightPoint.sy, h * 0.2, h * 0.78) : h * 0.55;
    const spot = ctx.createRadialGradient(fx, fy, w * 0.12, fx, fy, w * 0.62);
    spot.addColorStop(0, 'rgba(255, 246, 212, 0.06)');
    spot.addColorStop(0.5, 'rgba(18, 22, 42, 0.22)');
    spot.addColorStop(1, 'rgba(10, 12, 26, 0.52)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, w, h);
  } else if (lighting === 'magical_glow') {
    const aurora = ctx.createRadialGradient(w * 0.5, h * 0.34, 30 * s, w * 0.5, h * 0.34, w * 0.68);
    aurora.addColorStop(0, 'rgba(254, 240, 138, 0.18)');
    aurora.addColorStop(0.45, 'rgba(167, 139, 250, 0.14)');
    aurora.addColorStop(1, 'rgba(49, 46, 129, 0.16)');
    ctx.fillStyle = aurora;
    ctx.fillRect(0, 0, w, h);
  }

  // 3. Realm-safe ambient motes (bubbles underwater, stars in space, soft sun motes on clear outdoor)
  if (realm === 'underwater' || realm === 'space' || (realm === 'outdoor' && plan.effectiveWeather === 'clear' && plan.effectiveAccents.length === 0)) {
    drawRealmAmbientMotes(ctx, w, h, realm, lighting, seed, t, s);
  }

  // 4. Subtle edge vignette
  const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.32, w / 2, h / 2, w * 0.72);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, lighting === 'tense_spotlight' ? 'rgba(10, 14, 24, 0.42)' : 'rgba(18, 28, 22, 0.24)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let current = '';

  const pushLongToken = (token: string) => {
    let chunk = '';
    for (const ch of Array.from(token)) {
      if (chunk && ctx.measureText(chunk + ch).width > maxWidth) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk += ch;
      }
    }
    return chunk;
  };

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width > maxWidth) {
        current = pushLongToken(word);
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawEmoteGlyph(
  ctx: CanvasRenderingContext2D,
  emote: TheaterEmote,
  cx: number,
  cy: number,
  t: number,
  uiScale: number,
  glyphScale = 1,
) {
  if (emote === 'none') return;
  const bob = Math.sin(t * 3.2) * 3.5 * uiScale;
  const scale = (1 + Math.sin(t * 2.8) * 0.05) * glyphScale * uiScale;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.scale(scale, scale);

  if (emote === 'sparkle') {
    ctx.fillStyle = '#fef08a';
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.quadraticCurveTo(3, -3, 18, 0);
    ctx.quadraticCurveTo(3, 3, 0, 18);
    ctx.quadraticCurveTo(-3, 3, -18, 0);
    ctx.quadraticCurveTo(-3, -3, 0, -18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (emote === 'sweat') {
    ctx.fillStyle = '#7dd3fc';
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, -17);
    ctx.bezierCurveTo(11, -3, 13, 6, 12, 10);
    ctx.arc(0, 9, 12, 0, Math.PI, false);
    ctx.bezierCurveTo(-13, 6, -11, -3, 0, -17);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (emote === 'exclaim') {
    ctx.fillStyle = '#fef08a';
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#dc2626';
    ctx.font = '900 22px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', 0, 1);
  } else if (emote === 'question') {
    ctx.fillStyle = '#fef3c7';
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#b45309';
    ctx.font = '900 21px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 1);
  }
  ctx.restore();
}

type ActorRenderBox = {
  cx: number;
  topY: number;
  bottomY: number;
  w: number;
  h: number;
};

function computeActorKinematics(
  actor: PerformanceActor,
  localT: number,
  cueElapsed: number,
  speakW: number,
  idx: number,
  uiScale: number,
  overrideEmotion?: TheaterEmotionPose,
  overrideMotion?: PerformanceActor['motion'],
  isListenerReaction = false,
) {
  const emotion = overrideEmotion ?? actor.emotion ?? 'idle_calm';
  const motion = overrideMotion ?? actor.motion ?? 'none';

  const baseXPct = actor.x;
  let xFrom = baseXPct;
  let xTo = baseXPct;

  if (motion === 'enter_walk') {
    xFrom = baseXPct < 50 ? -8 : 108;
    xTo = baseXPct;
  } else if (motion === 'step_closer') {
    const delta = isListenerReaction ? 3.5 : 6.5;
    xTo = baseXPct < 50 ? Math.min(46, baseXPct + delta) : Math.max(54, baseXPct - delta);
  } else if (motion === 'step_back') {
    const delta = isListenerReaction ? 3.5 : 5.5;
    xTo = baseXPct < 50 ? Math.max(8, baseXPct - delta) : Math.min(92, baseXPct + delta);
  }

  let curXPct = baseXPct;
  let walkActive = false;
  let walkDir = 0;
  let walkEnv = 0;
  if (Math.abs(xTo - xFrom) > 0.4) {
    const walkDur = motion === 'enter_walk' ? 1.35 : 1.05;
    const motionTime = motion === 'enter_walk' ? localT : cueElapsed;
    const wp = smooth(clamp(motionTime / walkDur, 0, 1));
    curXPct = lerp(xFrom, xTo, wp);
    if (wp > 0.01 && wp < 0.99) {
      walkActive = true;
      walkDir = xTo > xFrom ? 1 : -1;
      walkEnv = Math.sin(wp * Math.PI);
    }
  }

  const phase = localT * 3.8 + idx * 1.7;
  const idleDy = Math.sin(localT * 1.5 + idx * 2.0) * 2.2 * uiScale;
  const speakDy = -(0.5 - 0.5 * Math.cos(phase)) * 6.5 * uiScale;
  let dx = 0;
  let dy = lerp(idleDy, speakDy, speakW);
  let rotDeg = Math.sin(phase * 0.5) * 1.25 * speakW;
  let scaleX = 1;
  let scaleY = 1;

  if (walkActive) {
    const walkDy = -(0.5 - 0.5 * Math.cos(localT * 8.0)) * 9 * uiScale;
    dy = lerp(dy, walkDy, walkEnv);
    rotDeg = lerp(rotDeg, walkDir * 2.1 + Math.sin(localT * 4.0) * 1.0, walkEnv);
  }

  const reactionScale = isListenerReaction ? 0.78 : 1.0;
  switch (emotion) {
    case 'excited_hop': {
      const hop = 0.5 - 0.5 * Math.cos(localT * 4.2 + idx);
      dy -= hop * 9.5 * uiScale * reactionScale;
      rotDeg += Math.sin(localT * 2.2 + idx) * 2.0 * reactionScale;
      scaleY *= 1 + hop * 0.025 * reactionScale;
      break;
    }
    case 'curious_lean':
      rotDeg += ((curXPct < 50 ? 4.5 : -4.5) + Math.sin(localT * 2.4) * 1.0) * reactionScale;
      dx += Math.sin(localT * 14 + idx) * 1.2 * uiScale * reactionScale;
      break;
    case 'sad_droop':
      dy += 8 * uiScale * reactionScale;
      rotDeg += (curXPct < 50 ? -2.4 : 2.4) * reactionScale;
      scaleY *= 1 - 0.04 * reactionScale;
      break;
    case 'surprised_jolt': {
      const jolt = Math.exp(-Math.max(0, cueElapsed) * 3.0) * smooth(clamp(cueElapsed / 0.12, 0, 1));
      dy -= 14 * uiScale * jolt * reactionScale;
      scaleY *= 1 + 0.055 * jolt * reactionScale;
      scaleX *= 1 - 0.02 * jolt * reactionScale;
      break;
    }
    case 'tremble':
      dx += Math.sin(localT * 13 + idx * 3.1) * 2.2 * uiScale * reactionScale;
      rotDeg += Math.cos(localT * 11) * 0.9 * reactionScale;
      break;
    default:
      break;
  }

  let flipped = actor.flipped;
  if (walkActive && walkDir !== 0 && !actor.isDramaLayout) {
    flipped = walkDir < 0;
  }

  const speakScale = lerp(1.0, 1.045, speakW);
  return {
    xPct: curXPct,
    dx,
    dy,
    rotRad: (rotDeg * Math.PI) / 180,
    scaleX: scaleX * speakScale,
    scaleY: scaleY * speakScale,
    flipped,
  };
}

function drawProps(
  ctx: CanvasRenderingContext2D,
  props: PerformanceProp[],
  assets: ReadonlyMap<string, HTMLImageElement>,
  w: number,
  h: number,
  localT: number,
  alpha: number,
) {
  const s = computeRendererScale(w, h);
  for (let i = 0; i < props.length; i++) {
    const prop = props[i];
    if (localT < prop.appearAt) continue;
    const appearP = smooth(clamp((localT - prop.appearAt) / 0.4, 0, 1));
    const size = (prop.size / 1080) * h;
    const cx = (prop.x / 100) * w;
    const cy = (prop.y / 100) * h + (prop.bob ? Math.sin(localT * 2.2 + i * 1.3) * 6 * s : 0);
    const img = prop.image ? assets.get(prop.image) : undefined;

    ctx.save();
    ctx.globalAlpha = clamp(alpha * appearP, 0, 1);
    if (prop.glow) {
      const halo = ctx.createRadialGradient(cx, cy, size * 0.15, cx, cy, size * 0.72);
      halo.addColorStop(0, 'rgba(255, 246, 196, 0.55)');
      halo.addColorStop(1, 'rgba(255, 246, 196, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }

    drawRoundedRect(ctx, cx - size / 2, cy - size / 2, size, size, size * 0.24);
    ctx.fillStyle = 'rgba(255, 250, 232, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(212, 179, 126, 0.9)';
    ctx.lineWidth = 2.5 * s;
    ctx.stroke();

    const inset = 6 * s;
    if (img && img.naturalWidth && img.naturalHeight) {
      ctx.save();
      drawRoundedRect(ctx, cx - size / 2 + inset, cy - size / 2 + inset, size - inset * 2, size - inset * 2, size * 0.2);
      ctx.clip();
      const fit = Math.min((size - inset * 2) / img.naturalWidth, (size - inset * 2) / img.naturalHeight);
      const iw = img.naturalWidth * fit;
      const ih = img.naturalHeight * fit;
      ctx.drawImage(img, cx - iw / 2, cy - ih / 2, iw, ih);
      ctx.restore();
    }

    if (prop.caption) {
      ctx.font = `700 ${Math.round(14 * s)}px system-ui, -apple-system, sans-serif`;
      const tw = ctx.measureText(prop.caption).width;
      const pw = tw + 18 * s;
      const ph = 24 * s;
      drawRoundedRect(ctx, cx - pw / 2, cy + size / 2 + 6 * s, pw, ph, 8 * s);
      ctx.fillStyle = 'rgba(33, 55, 45, 0.9)';
      ctx.fill();
      ctx.fillStyle = '#fff7e6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(prop.caption, cx, cy + size / 2 + 6 * s + ph / 2);
    }
    ctx.restore();
  }
}

function drawActors(
  ctx: CanvasRenderingContext2D,
  scene: PerformanceScene,
  timeline: PerformanceTimeline,
  activeCue: PerformanceCue | null,
  assets: ReadonlyMap<string, HTMLImageElement>,
  w: number,
  h: number,
  localT: number,
  t: number,
  alpha: number,
): Map<string, ActorRenderBox> {
  const s = computeRendererScale(w, h);
  const metrics = getRendererMetrics(w, h);
  const actorBoxes = new Map<string, ActorRenderBox>();
  const monologue = timeline.narrativeStyle === 'monologue';
  const narrator = scene.actors.find(actor => actor.id === activeCue?.speakerId) ?? scene.actors[0];
  const actors = monologue && narrator
    ? [{ ...narrator, x: 23, y: 78, flipped: false }]
    : timeline.narrativeStyle === 'scenic'
      ? scene.actors.filter(actor => actor.id === activeCue?.speakerId)
      : scene.actors;
  const reactionsByActor = new Map<string, ActorReaction>();
  if (activeCue?.reactions) {
    for (const r of activeCue.reactions) {
      reactionsByActor.set(r.actorId, r);
    }
  }

  const ordered = actors
    .map((actor, idx) => ({
      actor,
      idx,
      speakW: speakingWeight(actor.id, scene, timeline, t),
    }))
    .sort((a, b) => (a.speakW > 0.2 ? 1 : 0) - (b.speakW > 0.2 ? 1 : 0) || a.idx - b.idx);

  for (const { actor, idx, speakW } of ordered) {
    const isSpeaker = Boolean(activeCue && activeCue.speakerId === actor.id);
    const reaction = !monologue && !isSpeaker ? reactionsByActor.get(actor.id) : undefined;
    const cueElapsed = activeCue ? Math.max(0, t - activeCue.start) : 0;

    const overrideEmotion: TheaterEmotionPose | undefined = isSpeaker
      ? activeCue?.acting.emotion
      : reaction?.acting.emotion;
    const overrideMotion: PerformanceActor['motion'] | undefined = isSpeaker
      ? activeCue?.acting.motion
      : reaction
        ? reaction.acting.motion
        : 'none';
    const overrideEmote: TheaterEmote = monologue ? 'none' : isSpeaker
      ? activeCue?.acting.emote ?? 'none'
      : reaction?.acting.emote ?? 'none';

    const kin = computeActorKinematics(
      actor,
      localT,
      cueElapsed,
      monologue ? 0 : speakW,
      idx,
      s,
      monologue ? 'idle_calm' : overrideEmotion,
      monologue ? 'none' : overrideMotion,
      Boolean(reaction),
    );

    const img = actor.cutout ? assets.get(actor.cutout) : undefined;
    const aspect =
      img && img.naturalWidth && img.naturalHeight
        ? img.naturalWidth / img.naturalHeight
        : 0.72;

    let drawW: number;
    let drawH: number;
    if (actor.isDramaLayout) {
      drawW = w * (DRAMA_ACTOR_WIDTH / 100) * actor.scale;
      drawH = img && img.naturalWidth ? drawW / aspect : h * 0.38 * actor.scale;
    } else {
      drawH = (actor.h / 1080) * h;
      drawW = drawH * aspect;
    }

    const cx = (kin.xPct / 100) * w + kin.dx;
    const bottomY = (actor.y / 100) * h + kin.dy;
    const topY = bottomY - drawH;

    actorBoxes.set(actor.id, { cx, topY, bottomY, w: drawW, h: drawH });

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);

    // Ground contact shadow
    ctx.save();
    ctx.fillStyle = 'rgba(18, 28, 22, 0.28)';
    ctx.beginPath();
    ctx.ellipse(
      cx,
      bottomY - 4 * s,
      Math.max(24 * s, drawW * 0.34),
      Math.max(8 * s, drawH * 0.04),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.restore();

    // Speaking spotlight aura
    if (speakW > 0.05) {
      ctx.save();
      const auraR = Math.max(drawW, drawH) * 0.65;
      const aura = ctx.createRadialGradient(cx, bottomY - drawH * 0.5, auraR * 0.1, cx, bottomY - drawH * 0.5, auraR);
      aura.addColorStop(0, `rgba(255, 245, 194, ${(0.34 * speakW).toFixed(3)})`);
      aura.addColorStop(1, 'rgba(255, 245, 194, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, bottomY - drawH * 0.5, auraR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Bottom-center transform origin
    ctx.save();
    ctx.translate(cx, bottomY);
    ctx.rotate(kin.rotRad);
    ctx.scale(kin.scaleX * (kin.flipped ? -1 : 1), kin.scaleY);

    if (img && img.naturalWidth && img.naturalHeight) {
      ctx.drawImage(img, -drawW / 2, -drawH, drawW, drawH);
    } else {
      const badgeR = Math.min(drawW, drawH) * 0.36;
      ctx.fillStyle = '#fff1d4';
      ctx.strokeStyle = '#c89e69';
      ctx.lineWidth = 4 * s;
      ctx.beginPath();
      ctx.arc(0, -drawH * 0.5, badgeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.scale(kin.flipped ? -1 : 1, 1);
      ctx.fillStyle = '#4a3525';
      ctx.font = `800 ${Math.round(badgeR * 0.9)}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((actor.name || '?').slice(0, 1).toUpperCase(), 0, -drawH * 0.5);
    }
    ctx.restore();

    // Name pill cleanly anchored below actor feet
    if (actor.name) {
      ctx.font = `700 ${metrics.actorNameFontSize}px system-ui, -apple-system, sans-serif`;
      const tw = ctx.measureText(actor.name).width;
      const pw = Math.min(180 * s, tw + 20 * s);
      const ph = 25 * s;
      const px = clamp(cx - pw / 2, 12 * s, w - pw - 12 * s);
      const py = clamp(bottomY + 4 * s, 12 * s, h - ph - 10 * s);
      drawRoundedRect(ctx, px, py, pw, ph, 8 * s);
      ctx.fillStyle = isSpeaker ? 'rgba(56, 98, 77, 0.96)' : 'rgba(33, 55, 45, 0.84)';
      ctx.fill();
      if (isSpeaker) {
        ctx.strokeStyle = '#f8e6b4';
        ctx.lineWidth = 1.8 * s;
        ctx.stroke();
      }
      ctx.fillStyle = '#fff8ea';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(actor.name, px + pw / 2, py + ph / 2 + 0.5 * s, pw - 12 * s);
    }

    // Emote glyph for active speaker OR visibly reacting listener!
    const reactionFade =
      reaction && activeCue
        ? smooth(clamp(cueElapsed / 0.24, 0, 1)) * smooth(clamp((activeCue.end - t) / 0.22, 0, 1))
        : 0;
    if (overrideEmote !== 'none' && ((isSpeaker && speakW > 0.15) || reactionFade > 0.15)) {
      const emoteX = cx + (kin.flipped ? -drawW * 0.36 : drawW * 0.36);
      const emoteY = Math.max(48 * s, topY + drawH * 0.14);
      ctx.save();
      if (reaction) ctx.globalAlpha = clamp(alpha * reactionFade * 0.9, 0, 1);
      drawEmoteGlyph(ctx, overrideEmote, clamp(emoteX, 40 * s, w - 40 * s), emoteY, t, s, reaction ? 0.82 : 1.0);
      ctx.restore();
    }

    ctx.restore();
  }

  return actorBoxes;
}

function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  cue: PerformanceCue,
  screenActorBoxes: Map<string, ActorRenderBox>,
  w: number,
  h: number,
  t: number,
) {
  if (!cue.bubble) return;
  const s = computeRendererScale(w, h);
  const metrics = getRendererMetrics(w, h);
  const elapsed = t - cue.start;
  const rem = cue.end - t;
  const popIn = easeOutBack(clamp(elapsed / 0.24, 0, 1));
  const fadeOut = smooth(clamp(rem / 0.2, 0, 1));
  const alpha = smooth(clamp(elapsed / 0.15, 0, 1)) * fadeOut;
  const scale = lerp(0.9, 1.0, clamp(popIn, 0, 1.04));
  if (alpha <= 0.01) return;

  const isThought = cue.kind === 'thought';
  const maxTextW = metrics.bubbleMaxTextWidth;
  const padX = 22 * s;
  const padY = 16 * s;
  const lineH = metrics.bubbleLineHeight;

  ctx.save();
  ctx.font = `600 ${metrics.bubbleFontSize}px system-ui, -apple-system, sans-serif`;
  const lines = wrapText(ctx, cue.bubble, maxTextW);
  const textW = Math.max(
    140 * s,
    ...lines.map((line) => ctx.measureText(line).width),
    cue.speakerName ? ctx.measureText(cue.speakerName).width + 20 * s : 0,
  );
  const headerH = cue.speakerName ? 24 * s : 0;
  const bw = Math.min(maxTextW + padX * 2, textW + padX * 2);
  const bh = padY * 2 + headerH + lines.length * lineH;

  const box = cue.speakerId ? screenActorBoxes.get(cue.speakerId) : undefined;
  const anchorX = box ? clamp(box.cx, 60 * s, w - 60 * s) : w / 2;
  let left = clamp(anchorX - bw / 2, 36 * s, w - bw - 36 * s);
  const desiredTop = box ? box.topY - bh - 30 * s : 88 * s;
  const top = clamp(desiredTop, 54 * s, h - bh - 86 * s);

  for (const [otherId, otherBox] of screenActorBoxes) {
    if (otherId === cue.speakerId) continue;
    const overlapY = top < otherBox.topY + 90 * s && top + bh > otherBox.topY - 8 * s;
    const otherLeft = otherBox.cx - otherBox.w * 0.38;
    const otherRight = otherBox.cx + otherBox.w * 0.38;
    if (overlapY && left < otherRight && left + bw > otherLeft) {
      if (anchorX > otherBox.cx) {
        left = clamp(otherRight + 14 * s, 36 * s, w - bw - 36 * s);
      } else {
        left = clamp(otherLeft - bw - 14 * s, 36 * s, w - bw - 36 * s);
      }
    }
  }
  const tailX = clamp(anchorX, left + 30 * s, left + bw - 30 * s);

  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.translate(left + bw / 2, top + bh / 2);
  ctx.scale(scale, scale);
  ctx.translate(-(left + bw / 2), -(top + bh / 2));

  ctx.save();
  ctx.shadowColor = 'rgba(20, 32, 24, 0.24)';
  ctx.shadowBlur = 16 * s;
  ctx.shadowOffsetY = 6 * s;
  drawRoundedRect(ctx, left, top, bw, bh, (isThought ? 28 : 18) * s);
  ctx.fillStyle = isThought ? '#f5f0ff' : '#fffdf5';
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, left, top, bw, bh, (isThought ? 28 : 18) * s);
  ctx.strokeStyle = isThought ? '#8771ae' : '#8d6a47';
  ctx.lineWidth = 3 * s;
  ctx.stroke();

  if (isThought) {
    ctx.fillStyle = '#f5f0ff';
    ctx.strokeStyle = '#8771ae';
    ctx.lineWidth = 2.5 * s;
    ctx.beginPath();
    ctx.arc(tailX, top + bh + 10 * s, 7 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(tailX + (anchorX > tailX ? 5 * s : -5 * s), top + bh + 22 * s, 4.5 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = '#fffdf5';
    ctx.beginPath();
    ctx.moveTo(tailX - 12 * s, top + bh - 2 * s);
    ctx.lineTo(tailX, top + bh + 18 * s);
    ctx.lineTo(tailX + 12 * s, top + bh - 2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#8d6a47';
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.moveTo(tailX - 12 * s, top + bh);
    ctx.lineTo(tailX, top + bh + 18 * s);
    ctx.lineTo(tailX + 12 * s, top + bh);
    ctx.stroke();
  }

  let textY = top + padY;
  if (cue.speakerName) {
    ctx.fillStyle = isThought ? '#5b4386' : '#35604a';
    ctx.font = `800 ${metrics.bubbleHeaderFontSize}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(
      isThought ? `${cue.speakerName} thinks` : cue.speakerName,
      left + padX,
      textY,
    );
    textY += headerH;
  }

  ctx.fillStyle = '#2d241d';
  ctx.font = `600 ${metrics.bubbleFontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  for (const line of lines) {
    ctx.fillText(line, left + padX, textY);
    textY += lineH;
  }
  ctx.restore();
}

function drawSubtitleBar(
  ctx: CanvasRenderingContext2D,
  cue: PerformanceCue,
  w: number,
  h: number,
  t: number,
  reflective: boolean,
) {
  const s = computeRendererScale(w, h);
  const metrics = getRendererMetrics(w, h);
  const fi = smooth(clamp((t - cue.start) / 0.16, 0, 1));
  const fo = smooth(clamp((cue.end - t) / 0.18, 0, 1));
  const alpha = fi * fo;
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.font = `650 ${metrics.subtitleFontSize}px system-ui, -apple-system, sans-serif`;
  const maxW = w * 0.78;
  const lines = wrapText(ctx, cue.subtitle, maxW);
  const lineH = metrics.subtitleLineHeight;
  const padX = 28 * s;
  const padY = 14 * s;
  const boxW = Math.min(
    maxW + padX * 2,
    Math.max(220 * s, ...lines.map((l) => ctx.measureText(l).width)) + padX * 2,
  );
  const boxH = padY * 2 + lines.length * lineH;
  const x = (w - boxW) / 2;
  const y = h - boxH - 26 * s;

  drawRoundedRect(ctx, x, y, boxW, boxH, 16 * s);
  ctx.fillStyle = reflective ? 'rgba(255, 244, 219, 0.94)' : 'rgba(20, 32, 26, 0.84)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(244, 230, 194, 0.45)';
  ctx.lineWidth = 1.5 * s;
  ctx.stroke();

  ctx.fillStyle = reflective ? '#503724' : '#fff9ec';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  lines.forEach((line, idx) => {
    ctx.fillText(line, w / 2, y + padY + idx * lineH);
  });
  ctx.restore();
}

function drawSceneBadge(
  ctx: CanvasRenderingContext2D,
  name: string,
  scene: PerformanceScene,
  w: number,
  h: number,
  t: number,
) {
  if (!name) return;
  const s = computeRendererScale(w, h);
  const metrics = getRendererMetrics(w, h);
  const bIn = smooth(clamp((t - scene.start) / 0.4, 0, 1));
  const bOut = smooth(clamp((scene.end - t) / 0.4, 0, 1));
  const alpha = bIn * bOut * 0.94;
  if (alpha <= 0.02) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `700 ${metrics.sceneBadgeFontSize}px system-ui, -apple-system, sans-serif`;
  const tw = ctx.measureText(name).width;
  const pw = tw + 26 * s;
  const ph = 34 * s;
  drawRoundedRect(ctx, 24 * s, 20 * s, pw, ph, 10 * s);
  ctx.fillStyle = 'rgba(29, 49, 39, 0.86)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(242, 230, 197, 0.52)';
  ctx.lineWidth = 1.5 * s;
  ctx.stroke();
  ctx.fillStyle = '#fff8e8';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 37 * s, 20 * s + ph / 2);
  ctx.restore();
}

function drawTitleCard(
  ctx: CanvasRenderingContext2D,
  timeline: PerformanceTimeline,
  w: number,
  h: number,
  alpha: number,
) {
  if (alpha <= 0.01) return;
  const s = computeRendererScale(w, h);
  const metrics = getRendererMetrics(w, h);
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);

  ctx.fillStyle = 'rgba(18, 28, 23, 0.44)';
  ctx.fillRect(0, 0, w, h);

  const cardW = Math.min(820 * s, w * 0.72);
  const cardH = Math.min(340 * s, h * 0.52);
  const cx = (w - cardW) / 2;
  const cy = (h - cardH) / 2;

  drawRoundedRect(ctx, cx, cy, cardW, cardH, 26 * s);
  ctx.fillStyle = 'rgba(255, 250, 238, 0.94)';
  ctx.fill();
  ctx.strokeStyle = '#caa774';
  ctx.lineWidth = 4 * s;
  ctx.stroke();

  ctx.fillStyle = '#6f5c43';
  ctx.font = `800 ${Math.round(16 * s)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(timeline.titleKicker || 'ANIMATED STORY THEATER', w / 2, cy + 54 * s);

  ctx.fillStyle = '#243a2e';
  ctx.font = `800 ${metrics.titleFontSize}px Georgia, "Times New Roman", serif`;
  const titleLines = wrapText(ctx, timeline.title || 'Untitled Story', cardW - 96 * s).slice(0, 3);
  const lineStep = 52 * s;
  const startY = cy + cardH / 2 - ((titleLines.length - 1) * lineStep) / 2;
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, w / 2, startY + idx * lineStep);
  });

  if (timeline.author) {
    ctx.fillStyle = '#53685a';
    ctx.font = `700 ${Math.round(22 * s)}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(`A Story by ${timeline.author}`, w / 2, cy + cardH - 54 * s);
  }
  ctx.restore();
}

function drawCreditsCard(
  ctx: CanvasRenderingContext2D,
  timeline: PerformanceTimeline,
  assets: ReadonlyMap<string, HTMLImageElement>,
  w: number,
  h: number,
  t: number,
) {
  const s = computeRendererScale(w, h);
  const metrics = getRendererMetrics(w, h);
  const ca = timeline.creditsAct;
  const credIn = smooth(clamp((t - ca.start) / 0.85, 0, 1));
  if (credIn <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = credIn;
  ctx.fillStyle = 'rgba(15, 24, 20, 0.72)';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#f3d99f';
  ctx.font = `800 ${Math.round(18 * s)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('THE END', w / 2, h * 0.22);

  ctx.fillStyle = '#fff9ec';
  ctx.font = `800 ${metrics.creditsTitleFontSize}px Georgia, "Times New Roman", serif`;
  ctx.fillText(timeline.title || 'Untitled Story', w / 2, h * 0.32, w * 0.82);

  ctx.fillStyle = '#d8e3d9';
  ctx.font = `600 ${Math.round(22 * s)}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(
    timeline.author ? `Story, World & Characters by ${timeline.author}` : 'CWriteLite Story Theater',
    w / 2,
    h * 0.42,
  );

  const cast = timeline.creditsCast.slice(0, 8);
  if (cast.length > 0) {
    const itemSize = (cast.length > 5 ? 84 : 104) * s;
    const gap = (cast.length > 5 ? 24 : 36) * s;
    const rowW = cast.length * itemSize + (cast.length - 1) * gap;
    const startX = (w - rowW) / 2;
    const rowY = h * 0.56;

    cast.forEach((member, idx) => {
      const x = startX + idx * (itemSize + gap);
      const cx = x + itemSize / 2;
      const cy = rowY + itemSize / 2;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, itemSize / 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 248, 232, 0.92)';
      ctx.fill();
      ctx.strokeStyle = '#e4c794';
      ctx.lineWidth = 3 * s;
      ctx.stroke();

      const img = assets.get(member.cutout);
      if (img && img.naturalWidth && img.naturalHeight) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, itemSize / 2 - 4 * s, 0, Math.PI * 2);
        ctx.clip();
        const fit = Math.min((itemSize - 8 * s) / img.naturalWidth, (itemSize - 8 * s) / img.naturalHeight);
        const iw = img.naturalWidth * fit;
        const ih = img.naturalHeight * fit;
        ctx.drawImage(img, cx - iw / 2, cy - ih / 2, iw, ih);
        ctx.restore();
      }
      ctx.fillStyle = '#fff7e4';
      ctx.font = `700 ${metrics.actorNameFontSize}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(member.name, cx, rowY + itemSize + 20 * s, itemSize + 20 * s);
      ctx.restore();
    });
  }

  ctx.restore();
}

function renderWorldLayer(params: {
  ctx: CanvasRenderingContext2D;
  timeline: PerformanceTimeline;
  scene: PerformanceScene;
  activeCue: PerformanceCue | null;
  assets: ReadonlyMap<string, HTMLImageElement>;
  fallbackImg: HTMLImageElement | undefined;
  cam: CameraTransform;
  w: number;
  h: number;
  localT: number;
  t: number;
  contentAlpha: number;
}): Map<string, ActorRenderBox> {
  const { ctx, timeline, scene, activeCue, assets, fallbackImg, cam, w, h, localT, t, contentAlpha } = params;
  const s = computeRendererScale(w, h);
  const bgImg = assets.get(scene.bg) ?? fallbackImg;

  ctx.save();
  ctx.translate(w / 2 + cam.panX + cam.shakeX, h / 2 + cam.panY + cam.shakeY);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-w / 2, -h / 2);

  drawCoverImage(ctx, bgImg, w, h, 1, 0, 0, 1);

  // Indoor scenes with windowMask render outdoor sky/sunset/night + rain/storm/snow/fog/accents
  // strictly clipped inside the window pane in world space BEFORE actors & props!
  if (scene.realm === 'indoor' && scene.windowMask) {
    const plan = computeWeatherStateAtTime({
      weather: scene.weather,
      realm: scene.realm,
      hasWindowMask: true,
      timeOfDay: scene.timeOfDay,
      accents: scene.accents,
      seed: scene.seed,
      time: t,
    });
    drawIndoorWindowEffects(ctx, scene, plan, w, h, t, s);
  }

  drawProps(ctx, scene.props, assets, w, h, localT, contentAlpha);
  const worldBoxes = drawActors(ctx, scene, timeline, activeCue, assets, w, h, localT, t, contentAlpha);
  ctx.restore();

  return worldBoxes;
}

/**
 * Shared deterministic Canvas2D frame renderer (1080p default, cleanly scalable to 720p)
 * used by BOTH live playback and browser MP4/WebM `captureStream()` export so exported
 * video matches playback frame-for-frame with zero flicker.
 */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  timeline: PerformanceTimeline,
  seconds: number,
  assets: ReadonlyMap<string, HTMLImageElement>,
  options?: { width?: number; height?: number },
): void {
  const w = options?.width ?? ctx.canvas.width ?? CANVAS_WIDTH;
  const h = options?.height ?? ctx.canvas.height ?? CANVAS_HEIGHT;
  const s = computeRendererScale(w, h);
  const t = clamp(seconds, 0, timeline.totalDuration);

  ctx.clearRect(0, 0, w, h);
  const fallbackImg = assets.get(FALLBACK_BACKGROUND);
  const ta = timeline.titleAct;
  const ca = timeline.creditsAct;

  // 1. Title Act
  if (t < ta.end) {
    const firstScene = timeline.scenes[0];
    const titleImg = assets.get(timeline.titleBg) ?? fallbackImg;
    const overlapDur = Math.min(0.8, Math.max(0.25, (ta.end - ta.start) * 0.4));
    const overlapStart = ta.end - overlapDur;
    const outP = t >= overlapStart ? smooth(clamp((t - overlapStart) / overlapDur, 0, 1)) : 0;
    const inP = smooth(clamp(t / 0.55, 0, 1));
    const zTitle = lerp(1.03, 1.07, clamp(t / Math.max(0.1, ta.end), 0, 1));

    drawCoverImage(ctx, titleImg, w, h, zTitle, 0, 0, 1);
    if (outP > 0.01 && firstScene) {
      const s1Cam: CameraTransform = {
        zoom: firstScene.kenBurns.z0,
        panX: firstScene.kenBurns.x0 * s,
        panY: firstScene.kenBurns.y0 * s,
        shakeX: 0,
        shakeY: 0,
      };
      ctx.save();
      ctx.globalAlpha = outP;
      renderWorldLayer({
        ctx,
        timeline,
        scene: firstScene,
        activeCue: null,
        assets,
        fallbackImg,
        cam: s1Cam,
        w,
        h,
        localT: 0,
        t,
        contentAlpha: outP,
      });
      ctx.restore();
      drawLightingAndAtmosphere(ctx, w, h, firstScene, firstScene.lighting, t);
    } else {
      drawLightingAndAtmosphere(ctx, w, h, firstScene, firstScene?.lighting ?? 'warm_sunlight', t);
    }
    drawTitleCard(ctx, timeline, w, h, inP * (1 - outP));
    return;
  }

  // 2. Credits Act
  if (t >= ca.start) {
    const lastScene = timeline.scenes[timeline.scenes.length - 1];
    if (lastScene) {
      const extraDrift = Math.min(0.05, (t - ca.start) * 0.008);
      const lastCam: CameraTransform = {
        zoom: lastScene.kenBurns.z1 + extraDrift,
        panX: lastScene.kenBurns.x1 * s,
        panY: lastScene.kenBurns.y1 * s,
        shakeX: 0,
        shakeY: 0,
      };
      renderWorldLayer({
        ctx,
        timeline,
        scene: lastScene,
        activeCue: null,
        assets,
        fallbackImg,
        cam: lastCam,
        w,
        h,
        localT: Math.max(0, lastScene.end - lastScene.start),
        t,
        contentAlpha: 1,
      });
      drawLightingAndAtmosphere(ctx, w, h, lastScene, lastScene.lighting, t);
    } else {
      drawCoverImage(ctx, fallbackImg, w, h, 1.03, 0, 0, 1);
    }
    drawCreditsCard(ctx, timeline, assets, w, h, t);
    return;
  }

  // 3. Active Scene with Smooth Camera Rig, Transitions, Weather, Lighting, and Reactions
  const { scene, index } = findSceneAt(timeline, t);
  const localT = Math.max(0, t - scene.start);
  const { cue: activeCue, index: activeCueIndex } = findActiveCueAt(timeline, t);
  const cam = computeCameraTransform(timeline, scene, activeCue, activeCueIndex, t, w, h);

  const trDur = 0.65;
  const prevScene = index > 0 ? timeline.scenes[index - 1] : null;
  const inTransition = Boolean(prevScene && scene.transition !== 'cut' && localT < trDur);
  const trP = inTransition ? smooth(clamp(localT / trDur, 0, 1)) : 1;

  let worldBoxes: Map<string, ActorRenderBox>;

  if (inTransition && prevScene) {
    const prevCam: CameraTransform = {
      zoom: prevScene.kenBurns.z1,
      panX: prevScene.kenBurns.x1 * 0.4 * s,
      panY: 0,
      shakeX: 0,
      shakeY: 0,
    };
    renderWorldLayer({
      ctx,
      timeline,
      scene: prevScene,
      activeCue: null,
      assets,
      fallbackImg,
      cam: prevCam,
      w,
      h,
      localT: Math.max(0, prevScene.end - prevScene.start),
      t,
      contentAlpha: 1,
    });

    ctx.save();
    if (scene.transition === 'iris') {
      const maxRadius = Math.hypot(w / 2, h / 2) * 1.05;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, Math.max(1, maxRadius * trP), 0, Math.PI * 2);
      ctx.clip();
    } else if (scene.transition === 'wipe') {
      ctx.beginPath();
      ctx.rect(0, 0, w * trP, h);
      ctx.clip();
    } else {
      ctx.globalAlpha = trP;
    }

    worldBoxes = renderWorldLayer({
      ctx,
      timeline,
      scene,
      activeCue,
      assets,
      fallbackImg,
      cam,
      w,
      h,
      localT,
      t,
      contentAlpha: scene.transition === 'fade' ? 1 : trP,
    });
    ctx.restore();

    if (scene.transition === 'wipe' && trP > 0.02 && trP < 0.98) {
      const edgeX = w * trP;
      const halfGlow = 24 * s;
      const glow = ctx.createLinearGradient(edgeX - halfGlow, 0, edgeX + halfGlow, 0);
      glow.addColorStop(0, 'rgba(255, 248, 220, 0)');
      glow.addColorStop(0.5, 'rgba(255, 248, 220, 0.35)');
      glow.addColorStop(1, 'rgba(255, 248, 220, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(edgeX - halfGlow, 0, halfGlow * 2, h);
    }
  } else {
    worldBoxes = renderWorldLayer({
      ctx,
      timeline,
      scene,
      activeCue,
      assets,
      fallbackImg,
      cam,
      w,
      h,
      localT,
      t,
      contentAlpha: 1,
    });
  }

  // Project actor boxes into screen coordinates so bubbles & spotlights stay locked to the zoomed/panned speaker
  const screenBoxes = new Map<string, ActorRenderBox>();
  for (const [id, box] of worldBoxes) {
    const topCenter = projectWorldToScreen(box.cx, box.topY, cam, w, h);
    const botCenter = projectWorldToScreen(box.cx, box.bottomY, cam, w, h);
    screenBoxes.set(id, {
      cx: topCenter.sx,
      topY: topCenter.sy,
      bottomY: botCenter.sy,
      w: box.w * cam.zoom,
      h: box.h * cam.zoom,
    });
  }

  const quiet = timeline.narrativeStyle === 'monologue' || timeline.narrativeStyle === 'scenic';
  const lightingMood: LightingMood = timeline.narrativeStyle === 'monologue' ? 'warm_sunlight'
    : timeline.narrativeStyle === 'scenic' ? 'neutral' : activeCue?.lighting ?? scene.lighting ?? 'warm_sunlight';
  const focusId = activeCue?.cameraFocusActorId ?? activeCue?.speakerId ?? null;
  const focusBox = focusId ? screenBoxes.get(focusId) : undefined;
  const spotlightPoint = focusBox
    ? { sx: focusBox.cx, sy: focusBox.topY + focusBox.h * 0.45 }
    : undefined;
  drawLightingAndAtmosphere(ctx, w, h, scene, lightingMood, t, spotlightPoint);

  const { showBubble, showSubtitle } = resolveCueCaptionDisplay(activeCue, timeline.subtitleMode);
  if (activeCue && showBubble && !quiet) {
    drawSpeechBubble(ctx, activeCue, screenBoxes, w, h, t);
  }
  if (activeCue && (quiet || showSubtitle)) {
    drawSubtitleBar(ctx, activeCue, w, h, t, timeline.narrativeStyle === 'monologue');
  }

  if (!quiet) drawSceneBadge(ctx, scene.name, scene, w, h, t);
}
