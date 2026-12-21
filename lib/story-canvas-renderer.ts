import { DRAMA_ACTOR_WIDTH } from './drama';
import {
  FALLBACK_BACKGROUND,
  resolveCueCaptionDisplay,
  type ActorReaction,
  type LightingMood,
  type PerformanceActor,
  type PerformanceCue,
  type PerformanceProp,
  type PerformanceScene,
  type PerformanceTimeline,
  type TheaterEmote,
  type TheaterEmotionPose,
} from './story-performance';

export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 720;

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
  const zoom = clamp(cue.cameraZoom || cue.zoom || 1.05, 1.0, 1.38);
  const rawPanX = (cue.cameraPanX / 100) * w;
  const rawPanY = (cue.cameraPanY / 100) * h;
  // Clamp pan strictly within zoom slack so the scene background NEVER reveals empty edges!
  const maxPanX = Math.max(0, ((zoom - 1) * w) / 2 - 4);
  const maxPanY = Math.max(0, ((zoom - 1) * h) / 2 - 4);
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
  const localT = Math.max(0, t - scene.start);
  const sceneDur = Math.max(0.1, scene.end - scene.start);
  const sceneProgress = clamp(localT / sceneDur, 0, 1);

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
  const kbPanDriftX = lerp(scene.kenBurns.x0, scene.kenBurns.x1, sceneProgress) * 0.4;

  const zoom = clamp(lerp(prevTarget.zoom, curTarget.zoom, easeP) + kbZoomDrift, 1.0, 1.42);
  const maxPanX = Math.max(0, ((zoom - 1) * w) / 2 - 2);
  const maxPanY = Math.max(0, ((zoom - 1) * h) / 2 - 2);

  const panX = clamp(lerp(prevTarget.panX, curTarget.panX, easeP) + kbPanDriftX, -maxPanX, maxPanX);
  const panY = clamp(lerp(prevTarget.panY, curTarget.panY, easeP), -maxPanY, maxPanY);

  let shakeX = 0;
  let shakeY = 0;
  const shakeMode = activeCue?.cameraShake ?? 'none';
  if (shakeMode === 'impact' && cueElapsed < 0.55) {
    const env = Math.exp(-cueElapsed * 6.2) * smooth(clamp(cueElapsed / 0.04, 0, 1));
    shakeX = Math.sin(cueElapsed * 44) * 7.5 * env;
    shakeY = Math.cos(cueElapsed * 37) * 4.5 * env;
  } else if (shakeMode === 'subtle') {
    shakeX = Math.sin(t * 21) * 1.8;
    shakeY = Math.cos(t * 17) * 1.1;
  }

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

function drawLightingAndFx(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  lighting: LightingMood,
  t: number,
  spotlightPoint?: { sx: number; sy: number },
) {
  ctx.save();

  if (lighting === 'night_blue') {
    const wash = ctx.createLinearGradient(0, 0, 0, h);
    wash.addColorStop(0, 'rgba(18, 30, 74, 0.40)');
    wash.addColorStop(1, 'rgba(10, 18, 46, 0.26)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, w, h);
  } else if (lighting === 'warm_sunlight') {
    const sun = ctx.createRadialGradient(w * 0.22, h * 0.1, 20, w * 0.22, h * 0.1, w * 0.72);
    sun.addColorStop(0, 'rgba(255, 240, 185, 0.24)');
    sun.addColorStop(0.5, 'rgba(255, 224, 150, 0.08)');
    sun.addColorStop(1, 'rgba(255, 240, 185, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
  } else if (lighting === 'tense_spotlight') {
    const fx = spotlightPoint ? clamp(spotlightPoint.sx, w * 0.15, w * 0.85) : w * 0.5;
    const fy = spotlightPoint ? clamp(spotlightPoint.sy, h * 0.2, h * 0.78) : h * 0.55;
    const spot = ctx.createRadialGradient(fx, fy, w * 0.12, fx, fy, w * 0.62);
    spot.addColorStop(0, 'rgba(255, 246, 212, 0.06)');
    spot.addColorStop(0.5, 'rgba(18, 22, 42, 0.24)');
    spot.addColorStop(1, 'rgba(10, 12, 26, 0.58)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, w, h);
  } else if (lighting === 'magical_glow') {
    const aurora = ctx.createRadialGradient(w * 0.5, h * 0.34, 30, w * 0.5, h * 0.34, w * 0.68);
    aurora.addColorStop(0, 'rgba(254, 240, 138, 0.20)');
    aurora.addColorStop(0.45, 'rgba(167, 139, 250, 0.16)');
    aurora.addColorStop(1, 'rgba(49, 46, 129, 0.18)');
    ctx.fillStyle = aurora;
    ctx.fillRect(0, 0, w, h);
  }

  // Deterministic atmospheric particles
  const isFireflies = lighting === 'night_blue' || lighting === 'magical_glow';
  const count = lighting === 'magical_glow' ? 24 : isFireflies ? 18 : 14;
  for (let i = 0; i < count; i++) {
    const seed = i * 1.6180339;
    const x = (Math.sin(seed * 7.1 + t * (isFireflies ? 0.38 : 0.18)) * 0.48 + 0.5) * w;
    const y = (Math.cos(seed * 5.3 + t * (isFireflies ? 0.3 : 0.14)) * 0.42 + 0.45) * h;
    const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.5 + seed * 4));
    const r = (isFireflies ? 3.8 : 4.2) * (0.7 + (i % 3) * 0.25);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (lighting === 'magical_glow' && i % 2 === 1) {
      ctx.fillStyle = `rgba(196, 181, 253, ${(0.58 * pulse).toFixed(3)})`;
    } else if (isFireflies) {
      ctx.fillStyle = `rgba(253, 224, 71, ${(0.6 * pulse).toFixed(3)})`;
    } else {
      ctx.fillStyle = `rgba(255, 250, 224, ${(0.3 * pulse).toFixed(3)})`;
    }
    ctx.fill();
  }

  // Subtle edge vignette
  const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w * 0.7);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, lighting === 'tense_spotlight' ? 'rgba(10, 14, 24, 0.44)' : 'rgba(18, 28, 22, 0.28)');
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
  glyphScale = 1,
) {
  if (emote === 'none') return;
  const bob = Math.sin(t * 3.2) * 3.5;
  const scale = (1 + Math.sin(t * 2.8) * 0.05) * glyphScale;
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
  const idleDy = Math.sin(localT * 1.5 + idx * 2.0) * 2.2;
  const speakDy = -(0.5 - 0.5 * Math.cos(phase)) * 6.5;
  let dx = 0;
  let dy = lerp(idleDy, speakDy, speakW);
  let rotDeg = Math.sin(phase * 0.5) * 1.25 * speakW;
  let scaleX = 1;
  let scaleY = 1;

  if (walkActive) {
    const walkDy = -(0.5 - 0.5 * Math.cos(localT * 8.0)) * 9;
    dy = lerp(dy, walkDy, walkEnv);
    rotDeg = lerp(rotDeg, walkDir * 2.1 + Math.sin(localT * 4.0) * 1.0, walkEnv);
  }

  const reactionScale = isListenerReaction ? 0.78 : 1.0;
  switch (emotion) {
    case 'excited_hop': {
      const hop = 0.5 - 0.5 * Math.cos(localT * 4.2 + idx);
      dy -= hop * 9.5 * reactionScale;
      rotDeg += Math.sin(localT * 2.2 + idx) * 2.0 * reactionScale;
      scaleY *= 1 + hop * 0.025 * reactionScale;
      break;
    }
    case 'curious_lean':
      rotDeg += ((curXPct < 50 ? 4.5 : -4.5) + Math.sin(localT * 2.4) * 1.0) * reactionScale;
      dx += Math.sin(localT * 14 + idx) * 1.2 * reactionScale;
      break;
    case 'sad_droop':
      dy += 8 * reactionScale;
      rotDeg += (curXPct < 50 ? -2.4 : 2.4) * reactionScale;
      scaleY *= 1 - 0.04 * reactionScale;
      break;
    case 'surprised_jolt': {
      const jolt = Math.exp(-Math.max(0, cueElapsed) * 3.0) * smooth(clamp(cueElapsed / 0.12, 0, 1));
      dy -= 14 * jolt * reactionScale;
      scaleY *= 1 + 0.055 * jolt * reactionScale;
      scaleX *= 1 - 0.02 * jolt * reactionScale;
      break;
    }
    case 'tremble':
      dx += Math.sin(localT * 13 + idx * 3.1) * 2.2 * reactionScale;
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
  for (let i = 0; i < props.length; i++) {
    const prop = props[i];
    if (localT < prop.appearAt) continue;
    const appearP = smooth(clamp((localT - prop.appearAt) / 0.4, 0, 1));
    const size = (prop.size / 1080) * h;
    const cx = (prop.x / 100) * w;
    const cy = (prop.y / 100) * h + (prop.bob ? Math.sin(localT * 2.2 + i * 1.3) * 6 : 0);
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
    ctx.lineWidth = 2.5;
    ctx.stroke();

    if (img && img.naturalWidth && img.naturalHeight) {
      ctx.save();
      drawRoundedRect(ctx, cx - size / 2 + 6, cy - size / 2 + 6, size - 12, size - 12, size * 0.2);
      ctx.clip();
      const fit = Math.min((size - 12) / img.naturalWidth, (size - 12) / img.naturalHeight);
      const iw = img.naturalWidth * fit;
      const ih = img.naturalHeight * fit;
      ctx.drawImage(img, cx - iw / 2, cy - ih / 2, iw, ih);
      ctx.restore();
    }

    if (prop.caption) {
      ctx.font = '700 14px system-ui, -apple-system, sans-serif';
      const tw = ctx.measureText(prop.caption).width;
      const pw = tw + 18;
      const ph = 24;
      drawRoundedRect(ctx, cx - pw / 2, cy + size / 2 + 6, pw, ph, 8);
      ctx.fillStyle = 'rgba(33, 55, 45, 0.9)';
      ctx.fill();
      ctx.fillStyle = '#fff7e6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(prop.caption, cx, cy + size / 2 + 6 + ph / 2);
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
  const actorBoxes = new Map<string, ActorRenderBox>();
  const actors = scene.actors;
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
    const reaction = !isSpeaker ? reactionsByActor.get(actor.id) : undefined;
    const cueElapsed = activeCue ? Math.max(0, t - activeCue.start) : 0;

    const overrideEmotion: TheaterEmotionPose | undefined = isSpeaker
      ? activeCue?.acting.emotion
      : reaction?.acting.emotion;
    const overrideMotion: PerformanceActor['motion'] | undefined = isSpeaker
      ? activeCue?.acting.motion
      : reaction
        ? reaction.acting.motion
        : 'none';
    const overrideEmote: TheaterEmote = isSpeaker
      ? activeCue?.acting.emote ?? 'none'
      : reaction?.acting.emote ?? 'none';

    const kin = computeActorKinematics(
      actor,
      localT,
      cueElapsed,
      speakW,
      idx,
      overrideEmotion,
      overrideMotion,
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
    ctx.ellipse(cx, bottomY - 4, Math.max(24, drawW * 0.34), Math.max(8, drawH * 0.04), 0, 0, Math.PI * 2);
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
      ctx.lineWidth = 4;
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
      ctx.font = '700 15px system-ui, -apple-system, sans-serif';
      const tw = ctx.measureText(actor.name).width;
      const pw = Math.min(180, tw + 20);
      const ph = 25;
      const px = clamp(cx - pw / 2, 12, w - pw - 12);
      const py = clamp(bottomY + 4, 12, h - ph - 10);
      drawRoundedRect(ctx, px, py, pw, ph, 8);
      ctx.fillStyle = isSpeaker ? 'rgba(56, 98, 77, 0.96)' : 'rgba(33, 55, 45, 0.84)';
      ctx.fill();
      if (isSpeaker) {
        ctx.strokeStyle = '#f8e6b4';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
      ctx.fillStyle = '#fff8ea';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(actor.name, px + pw / 2, py + ph / 2 + 0.5, pw - 12);
    }

    // Emote glyph for active speaker OR visibly reacting listener!
    const reactionFade = reaction && activeCue
      ? smooth(clamp(cueElapsed / 0.24, 0, 1)) * smooth(clamp((activeCue.end - t) / 0.22, 0, 1))
      : 0;
    if (overrideEmote !== 'none' && ((isSpeaker && speakW > 0.15) || reactionFade > 0.15)) {
      const emoteX = cx + (kin.flipped ? -drawW * 0.36 : drawW * 0.36);
      const emoteY = Math.max(48, topY + drawH * 0.14);
      ctx.save();
      if (reaction) ctx.globalAlpha = clamp(alpha * reactionFade * 0.9, 0, 1);
      drawEmoteGlyph(ctx, overrideEmote, clamp(emoteX, 40, w - 40), emoteY, t, reaction ? 0.82 : 1.0);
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
  const elapsed = t - cue.start;
  const rem = cue.end - t;
  const popIn = easeOutBack(clamp(elapsed / 0.24, 0, 1));
  const fadeOut = smooth(clamp(rem / 0.2, 0, 1));
  const alpha = smooth(clamp(elapsed / 0.15, 0, 1)) * fadeOut;
  const scale = lerp(0.9, 1.0, clamp(popIn, 0, 1.04));
  if (alpha <= 0.01) return;

  const isThought = cue.kind === 'thought';
  const maxTextW = Math.min(430, w * 0.38);
  const padX = 22;
  const padY = 16;
  const lineH = 26;

  ctx.save();
  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
  const lines = wrapText(ctx, cue.bubble, maxTextW);
  const textW = Math.max(
    140,
    ...lines.map((line) => ctx.measureText(line).width),
    cue.speakerName ? ctx.measureText(cue.speakerName).width + 20 : 0,
  );
  const headerH = cue.speakerName ? 24 : 0;
  const bw = Math.min(maxTextW + padX * 2, textW + padX * 2);
  const bh = padY * 2 + headerH + lines.length * lineH;

  const box = cue.speakerId ? screenActorBoxes.get(cue.speakerId) : undefined;
  const anchorX = box ? clamp(box.cx, 60, w - 60) : w / 2;
  let left = clamp(anchorX - bw / 2, 36, w - bw - 36);
  const desiredTop = box ? box.topY - bh - 30 : 88;
  const top = clamp(desiredTop, 54, h - bh - 86);

  for (const [otherId, otherBox] of screenActorBoxes) {
    if (otherId === cue.speakerId) continue;
    const overlapY = top < otherBox.topY + 90 && top + bh > otherBox.topY - 8;
    const otherLeft = otherBox.cx - otherBox.w * 0.38;
    const otherRight = otherBox.cx + otherBox.w * 0.38;
    if (overlapY && left < otherRight && left + bw > otherLeft) {
      if (anchorX > otherBox.cx) {
        left = clamp(otherRight + 14, 36, w - bw - 36);
      } else {
        left = clamp(otherLeft - bw - 14, 36, w - bw - 36);
      }
    }
  }
  const tailX = clamp(anchorX, left + 30, left + bw - 30);

  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.translate(left + bw / 2, top + bh / 2);
  ctx.scale(scale, scale);
  ctx.translate(-(left + bw / 2), -(top + bh / 2));

  ctx.save();
  ctx.shadowColor = 'rgba(20, 32, 24, 0.24)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 6;
  drawRoundedRect(ctx, left, top, bw, bh, isThought ? 28 : 18);
  ctx.fillStyle = isThought ? '#f5f0ff' : '#fffdf5';
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, left, top, bw, bh, isThought ? 28 : 18);
  ctx.strokeStyle = isThought ? '#8771ae' : '#8d6a47';
  ctx.lineWidth = 3;
  ctx.stroke();

  if (isThought) {
    ctx.fillStyle = '#f5f0ff';
    ctx.strokeStyle = '#8771ae';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(tailX, top + bh + 10, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(tailX + (anchorX > tailX ? 5 : -5), top + bh + 22, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = '#fffdf5';
    ctx.beginPath();
    ctx.moveTo(tailX - 12, top + bh - 2);
    ctx.lineTo(tailX, top + bh + 18);
    ctx.lineTo(tailX + 12, top + bh - 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#8d6a47';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(tailX - 12, top + bh);
    ctx.lineTo(tailX, top + bh + 18);
    ctx.lineTo(tailX + 12, top + bh);
    ctx.stroke();
  }

  let textY = top + padY;
  if (cue.speakerName) {
    ctx.fillStyle = isThought ? '#5b4386' : '#35604a';
    ctx.font = '800 16px system-ui, -apple-system, sans-serif';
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
  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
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
) {
  const fi = smooth(clamp((t - cue.start) / 0.16, 0, 1));
  const fo = smooth(clamp((cue.end - t) / 0.18, 0, 1));
  const alpha = fi * fo;
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.font = '650 22px system-ui, -apple-system, sans-serif';
  const maxW = w * 0.78;
  const lines = wrapText(ctx, cue.subtitle, maxW);
  const lineH = 30;
  const padX = 28;
  const padY = 14;
  const boxW = Math.min(maxW + padX * 2, Math.max(220, ...lines.map((l) => ctx.measureText(l).width)) + padX * 2);
  const boxH = padY * 2 + lines.length * lineH;
  const x = (w - boxW) / 2;
  const y = h - boxH - 26;

  drawRoundedRect(ctx, x, y, boxW, boxH, 16);
  ctx.fillStyle = 'rgba(20, 32, 26, 0.84)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(244, 230, 194, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#fff9ec';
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
  t: number,
) {
  if (!name) return;
  const bIn = smooth(clamp((t - scene.start) / 0.4, 0, 1));
  const bOut = smooth(clamp((scene.end - t) / 0.4, 0, 1));
  const alpha = bIn * bOut * 0.94;
  if (alpha <= 0.02) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '700 16px system-ui, -apple-system, sans-serif';
  const tw = ctx.measureText(name).width;
  const pw = tw + 26;
  const ph = 34;
  drawRoundedRect(ctx, 24, 20, pw, ph, 10);
  ctx.fillStyle = 'rgba(29, 49, 39, 0.86)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(242, 230, 197, 0.52)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#fff8e8';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 37, 20 + ph / 2);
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
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);

  ctx.fillStyle = 'rgba(18, 28, 23, 0.44)';
  ctx.fillRect(0, 0, w, h);

  const cardW = Math.min(820, w * 0.72);
  const cardH = Math.min(340, h * 0.52);
  const cx = (w - cardW) / 2;
  const cy = (h - cardH) / 2;

  drawRoundedRect(ctx, cx, cy, cardW, cardH, 26);
  ctx.fillStyle = 'rgba(255, 250, 238, 0.94)';
  ctx.fill();
  ctx.strokeStyle = '#caa774';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#6f5c43';
  ctx.font = '800 16px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(timeline.titleKicker || 'ANIMATED STORY THEATER', w / 2, cy + 54);

  ctx.fillStyle = '#243a2e';
  ctx.font = '800 44px Georgia, "Times New Roman", serif';
  const titleLines = wrapText(ctx, timeline.title || 'Untitled Story', cardW - 96).slice(0, 3);
  const startY = cy + cardH / 2 - ((titleLines.length - 1) * 52) / 2;
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, w / 2, startY + idx * 52);
  });

  if (timeline.author) {
    ctx.fillStyle = '#53685a';
    ctx.font = '700 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(`A Story by ${timeline.author}`, w / 2, cy + cardH - 54);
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
  const ca = timeline.creditsAct;
  const credIn = smooth(clamp((t - ca.start) / 0.85, 0, 1));
  if (credIn <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = credIn;
  ctx.fillStyle = 'rgba(15, 24, 20, 0.72)';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#f3d99f';
  ctx.font = '800 18px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('THE END', w / 2, h * 0.22);

  ctx.fillStyle = '#fff9ec';
  ctx.font = '800 46px Georgia, "Times New Roman", serif';
  ctx.fillText(timeline.title || 'Untitled Story', w / 2, h * 0.32, w * 0.82);

  ctx.fillStyle = '#d8e3d9';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    timeline.author ? `Story, World & Characters by ${timeline.author}` : 'CWriteLite Story Theater',
    w / 2,
    h * 0.42,
  );

  const cast = timeline.creditsCast.slice(0, 8);
  if (cast.length > 0) {
    const itemSize = cast.length > 5 ? 84 : 104;
    const gap = cast.length > 5 ? 24 : 36;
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
      ctx.lineWidth = 3;
      ctx.stroke();

      const img = assets.get(member.cutout);
      if (img && img.naturalWidth && img.naturalHeight) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, itemSize / 2 - 4, 0, Math.PI * 2);
        ctx.clip();
        const fit = Math.min((itemSize - 8) / img.naturalWidth, (itemSize - 8) / img.naturalHeight);
        const iw = img.naturalWidth * fit;
        const ih = img.naturalHeight * fit;
        ctx.drawImage(img, cx - iw / 2, cy - ih / 2, iw, ih);
        ctx.restore();
      }
      ctx.fillStyle = '#fff7e4';
      ctx.font = '700 15px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(member.name, cx, rowY + itemSize + 20, itemSize + 20);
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
  const bgImg = assets.get(scene.bg) ?? fallbackImg;

  ctx.save();
  ctx.translate(w / 2 + cam.panX + cam.shakeX, h / 2 + cam.panY + cam.shakeY);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-w / 2, -h / 2);

  drawCoverImage(ctx, bgImg, w, h, 1, 0, 0, 1);
  drawProps(ctx, scene.props, assets, w, h, localT, contentAlpha);
  const worldBoxes = drawActors(ctx, scene, timeline, activeCue, assets, w, h, localT, t, contentAlpha);
  ctx.restore();

  return worldBoxes;
}

/**
 * Shared deterministic Canvas2D frame renderer used by BOTH live playback and
 * browser MP4/WebM `captureStream()` export so exported video matches playback.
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
      const s1Img = assets.get(firstScene.bg) ?? fallbackImg;
      drawCoverImage(ctx, s1Img, w, h, firstScene.kenBurns.z0, firstScene.kenBurns.x0, firstScene.kenBurns.y0, outP);
      drawActors(ctx, firstScene, timeline, null, assets, w, h, 0, t, outP);
      drawLightingAndFx(ctx, w, h, firstScene.lighting, t);
    } else {
      drawLightingAndFx(ctx, w, h, firstScene?.lighting ?? 'warm_sunlight', t);
    }
    drawTitleCard(ctx, timeline, w, h, inP * (1 - outP));
    return;
  }

  // 2. Credits Act
  if (t >= ca.start) {
    const lastScene = timeline.scenes[timeline.scenes.length - 1];
    if (lastScene) {
      const lastImg = assets.get(lastScene.bg) ?? fallbackImg;
      const extraDrift = Math.min(0.05, (t - ca.start) * 0.008);
      drawCoverImage(ctx, lastImg, w, h, lastScene.kenBurns.z1 + extraDrift, lastScene.kenBurns.x1, lastScene.kenBurns.y1, 1);
      drawActors(ctx, lastScene, timeline, null, assets, w, h, Math.max(0, lastScene.end - lastScene.start), t, 1);
      drawLightingAndFx(ctx, w, h, lastScene.lighting, t);
    } else {
      drawCoverImage(ctx, fallbackImg, w, h, 1.03, 0, 0, 1);
    }
    drawCreditsCard(ctx, timeline, assets, w, h, t);
    return;
  }

  // 3. Active Scene with Smooth Camera Rig, Transitions, Lighting, and Reactions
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
      panX: prevScene.kenBurns.x1 * 0.4,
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
      // Optical fade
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

    // Soft golden edge highlight for wipe/iris
    if (scene.transition === 'wipe' && trP > 0.02 && trP < 0.98) {
      const edgeX = w * trP;
      const glow = ctx.createLinearGradient(edgeX - 24, 0, edgeX + 24, 0);
      glow.addColorStop(0, 'rgba(255, 248, 220, 0)');
      glow.addColorStop(0.5, 'rgba(255, 248, 220, 0.35)');
      glow.addColorStop(1, 'rgba(255, 248, 220, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(edgeX - 24, 0, 48, h);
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

  const lightingMood: LightingMood = activeCue?.lighting ?? scene.lighting ?? 'warm_sunlight';
  const focusId = activeCue?.cameraFocusActorId ?? activeCue?.speakerId ?? null;
  const focusBox = focusId ? screenBoxes.get(focusId) : undefined;
  const spotlightPoint = focusBox
    ? { sx: focusBox.cx, sy: focusBox.topY + focusBox.h * 0.45 }
    : undefined;
  drawLightingAndFx(ctx, w, h, lightingMood, t, spotlightPoint);

  const { showBubble, showSubtitle } = resolveCueCaptionDisplay(activeCue, timeline.subtitleMode);
  if (activeCue && showBubble) {
    drawSpeechBubble(ctx, activeCue, screenBoxes, w, h, t);
  }
  if (activeCue && showSubtitle) {
    drawSubtitleBar(ctx, activeCue, w, h, t);
  }

  drawSceneBadge(ctx, scene.name, scene, t);
}
