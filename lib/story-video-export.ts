import { scheduleTimelineAudioBed } from './story-audio-engine';
import {
  CANVAS_720P,
  CANVAS_1080P,
  drawFrame,
  loadTimelineAssets,
} from './story-canvas-renderer';
import type { PerformanceCue, PerformanceTimeline } from './story-performance';

export type VideoExportResolution = '1080p' | '720p';

export type VideoExportFormat = {
  mimeType: string;
  extension: 'mp4' | 'webm';
  label: 'MP4' | 'WebM';
};

export type VideoExportProbe =
  | { supported: true; format: VideoExportFormat }
  | { supported: false; reason: string };

export const VIDEO_EXPORT_PROFILES: Record<
  VideoExportResolution,
  { width: number; height: number; videoBitsPerSecond: number; audioBitsPerSecond: number }
> = {
  '1080p': {
    width: CANVAS_1080P.width,
    height: CANVAS_1080P.height,
    videoBitsPerSecond: 6_500_000,
    audioBitsPerSecond: 128_000,
  },
  '720p': {
    width: CANVAS_720P.width,
    height: CANVAS_720P.height,
    videoBitsPerSecond: 3_500_000,
    audioBitsPerSecond: 128_000,
  },
};

export function resolveExportProfile(resolution: VideoExportResolution = '1080p') {
  return VIDEO_EXPORT_PROFILES[resolution] ?? VIDEO_EXPORT_PROFILES['1080p'];
}

// Prefer 1080p-capable H.264 Level 4.0 profiles (High / Main / Constrained Baseline) first,
// then Level 3.0 & generic MP4, then WebM fallbacks.
const PREFERRED_MIME_CANDIDATES: ReadonlyArray<VideoExportFormat> = [
  { mimeType: 'video/mp4;codecs=avc1.640028,mp4a.40.2', extension: 'mp4', label: 'MP4' },
  { mimeType: 'video/mp4;codecs=avc1.4D4028,mp4a.40.2', extension: 'mp4', label: 'MP4' },
  { mimeType: 'video/mp4;codecs=avc1.42E028,mp4a.40.2', extension: 'mp4', label: 'MP4' },
  { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4', label: 'MP4' },
  { mimeType: 'video/mp4;codecs=avc1.42001E,mp4a.40.2', extension: 'mp4', label: 'MP4' },
  { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', extension: 'mp4', label: 'MP4' },
  { mimeType: 'video/mp4;codecs=h264,aac', extension: 'mp4', label: 'MP4' },
  { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4' },
  { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm', label: 'WebM' },
  { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm', label: 'WebM' },
  { mimeType: 'video/webm', extension: 'webm', label: 'WebM' },
];

export function probeVideoExportSupport(): VideoExportProbe {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { supported: false, reason: 'Video export is only available in a browser.' };
  }
  if (
    typeof HTMLCanvasElement === 'undefined' ||
    typeof HTMLCanvasElement.prototype.captureStream !== 'function'
  ) {
    return {
      supported: false,
      reason: 'This browser does not support canvas video capture. Try Chrome, Safari, or Edge.',
    };
  }
  if (typeof MediaRecorder === 'undefined') {
    return {
      supported: false,
      reason: 'This browser does not support MediaRecorder video export. Try Chrome, Safari, or Edge.',
    };
  }

  for (const candidate of PREFERRED_MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
        return { supported: true, format: candidate };
      }
    } catch {
      // Continue probing remaining candidates
    }
  }

  return {
    supported: false,
    reason: 'This browser cannot record MP4 or WebM video. Try Chrome, Safari, or Edge.',
  };
}

function sanitizeDownloadFilename(title: string, extension: 'mp4' | 'webm'): string {
  const slug = (title || 'story-theater')
    .trim()
    .replace(/[^a-z0-9\u4e00-\u9fff_-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${slug || 'story-theater'}.${extension}`;
}

const LOCAL_VOICE_RATES = [0.96, 1.09, 0.91, 1.04, 1] as const;

type LocalVoiceWorkerReply =
  | { id: number; samples: Int16Array; sampleRate: number }
  | { id: number; error: string };

function hasLatinLetters(text: string): boolean {
  return /[a-z]/i.test(text);
}

/**
 * Synthesizes spoken voice audio using CWriteLite's bundled offline SVOX Pico
 * WASM worker (`/story-narration/voice-worker.mjs`) when cloud TTS is unavailable
 * or disabled, so exported MP4s still include audible narration & dialogue.
 */
function createOfflineVoiceSynthesizer() {
  if (typeof Worker === 'undefined') return null;
  let worker: Worker | null = null;
  let seq = 0;

  const ensureWorker = () => {
    if (!worker) {
      worker = new Worker('/story-narration/voice-worker.mjs', { type: 'module' });
    }
    return worker;
  };

  return {
    synthesize(
      audioCtx: AudioContext,
      text: string,
      signal?: AbortSignal,
    ): Promise<AudioBuffer | null> {
      const cleaned = text.trim();
      if (!cleaned || !hasLatinLetters(cleaned) || signal?.aborted) {
        return Promise.resolve(null);
      }
      return new Promise((resolve) => {
        let engine: Worker;
        try {
          engine = ensureWorker();
        } catch {
          resolve(null);
          return;
        }
        const id = ++seq;
        let settled = false;
        const finish = (buf: AudioBuffer | null) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          engine.removeEventListener('message', onMessage);
          engine.removeEventListener('error', onError);
          signal?.removeEventListener('abort', onAbort);
          resolve(buf);
        };
        const onMessage = (event: MessageEvent<LocalVoiceWorkerReply>) => {
          if (!event.data || event.data.id !== id) return;
          if ('error' in event.data || !event.data.samples?.length) {
            finish(null);
            return;
          }
          try {
            const { samples, sampleRate } = event.data;
            const buffer = audioCtx.createBuffer(1, samples.length, sampleRate);
            const channel = buffer.getChannelData(0);
            for (let i = 0; i < samples.length; i++) {
              channel[i] = samples[i] / 32768;
            }
            finish(buffer);
          } catch {
            finish(null);
          }
        };
        const onError = () => finish(null);
        const onAbort = () => finish(null);
        const timer = window.setTimeout(() => finish(null), 12_000);

        engine.addEventListener('message', onMessage);
        engine.addEventListener('error', onError);
        signal?.addEventListener('abort', onAbort, { once: true });
        engine.postMessage({ id, text: cleaned });
      });
    },
    dispose() {
      worker?.terminate();
      worker = null;
    },
  };
}

type DecodedVoiceClip = { cue: PerformanceCue; buffer: AudioBuffer; playbackRate: number };

async function resumeAudioContextSafely(audioCtx: AudioContext): Promise<void> {
  if (audioCtx.state !== 'suspended') return;
  await Promise.race([
    audioCtx.resume().catch(() => {}),
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, 400);
    }),
  ]);
}

async function recordTimelineAtResolution(params: {
  timeline: PerformanceTimeline;
  assets: ReadonlyMap<string, HTMLImageElement>;
  format: VideoExportFormat;
  resolution: VideoExportResolution;
  includeMusic: boolean;
  decodedVoices: readonly DecodedVoiceClip[];
  onProgress?: (percent: number, phase: string) => void;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; width: number; height: number; resolution: VideoExportResolution }> {
  const { timeline, assets, format, resolution, includeMusic, decodedVoices, onProgress, signal } = params;
  const profile = resolveExportProfile(resolution);

  const canvas = document.createElement('canvas');
  canvas.width = profile.width;
  canvas.height = profile.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error(`Could not initialize ${resolution} 2D canvas for video export.`);
  }

  // Draw initial frame before starting MediaRecorder
  drawFrame(ctx, timeline, 0, assets, { width: profile.width, height: profile.height });

  const fps = 30;
  const videoStream = canvas.captureStream(fps);
  const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

  let audioCtx: AudioContext | null = null;
  let audioDest: MediaStreamAudioDestinationNode | null = null;

  if (typeof window.AudioContext !== 'undefined' && (includeMusic || decodedVoices.length > 0)) {
    try {
      audioCtx = new AudioContext();
      await resumeAudioContextSafely(audioCtx);
      audioDest = audioCtx.createMediaStreamDestination();
      const baseStart = audioCtx.currentTime + 0.05;
      scheduleTimelineAudioBed(audioCtx, audioDest, timeline, {
        includeMusic,
        includeSfx: true,
        baseStart,
      });
      for (const { cue, buffer, playbackRate } of decodedVoices) {
        const source = audioCtx.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = playbackRate;
        const gain = audioCtx.createGain();
        gain.gain.value = 0.96;
        source.connect(gain).connect(audioDest);
        const maxPlayDur = Math.max(0.25, cue.end - cue.start);
        const maxBufferDur = Math.min(buffer.duration, maxPlayDur * Math.max(0.5, playbackRate));
        source.start(baseStart + cue.start, 0, maxBufferDur);
      }
      tracks.push(...audioDest.stream.getAudioTracks());
    } catch {
      if (audioCtx) void audioCtx.close().catch(() => {});
      audioCtx = null;
      audioDest = null;
    }
  }

  const combinedStream = new MediaStream(tracks);
  const chunks: BlobPart[] = [];

  const cleanup = () => {
    for (const track of combinedStream.getTracks()) {
      try {
        track.stop();
      } catch {
        // Ignore
      }
    }
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  };

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(combinedStream, {
      mimeType: format.mimeType,
      videoBitsPerSecond: profile.videoBitsPerSecond,
      audioBitsPerSecond: profile.audioBitsPerSecond,
    });
  } catch (err) {
    cleanup();
    throw err;
  }

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunks.push(event.data);
    };
    recorder.onerror = () => reject(new Error(`Video recording failed at ${resolution}.`));
    recorder.onstop = () => {
      if (signal?.aborted) {
        reject(new DOMException('Export cancelled.', 'AbortError'));
        return;
      }
      const blob = new Blob(chunks, { type: format.mimeType });
      if (blob.size === 0) {
        reject(new Error(`Empty video buffer at ${resolution}.`));
        return;
      }
      resolve(blob);
    };
  });

  try {
    if (signal?.aborted) throw new DOMException('Export cancelled.', 'AbortError');
    recorder.start(250);
    const totalSec = Math.max(1, timeline.totalDuration);
    const startWall = performance.now();
    const frameIntervalMs = 1000 / fps;

    const recording = new Promise<void>((resolve, reject) => {
      let timerId: number | undefined;
      const finish = () => {
        if (timerId !== undefined) window.clearTimeout(timerId);
        signal?.removeEventListener('abort', onAbort);
      };
      const onAbort = () => {
        finish();
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            // Ignore
          }
        }
        reject(new DOMException('Export cancelled.', 'AbortError'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      stopped.then(finish, finish);

      const tick = () => {
        if (signal?.aborted) return onAbort();
        const elapsedSec = (performance.now() - startWall) / 1000;
        const clampedSec = Math.min(totalSec, elapsedSec);
        try {
          drawFrame(ctx, timeline, clampedSec, assets, { width: profile.width, height: profile.height });
          const pct = Math.min(99, Math.max(10, Math.round(10 + (clampedSec / totalSec) * 89)));
          onProgress?.(pct, `Recording ${resolution} ${format.label}… ${pct}%`);
        } catch (error) {
          finish();
          reject(error);
          return;
        }

        if (elapsedSec >= totalSec) {
          finish();
          resolve();
          return;
        }
        timerId = window.setTimeout(tick, frameIntervalMs);
      };

      tick();
    });
    await Promise.race([recording, stopped]);

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    const blob = await stopped;
    return { blob, width: profile.width, height: profile.height, resolution };
  } finally {
    cleanup();
  }
}

export async function exportTimelineVideo(params: {
  timeline: PerformanceTimeline;
  resolution?: VideoExportResolution;
  includeMusic?: boolean;
  includeVoice?: boolean;
  fetchVoiceBlob?: (cue: PerformanceCue) => Promise<Blob | null>;
  onProgress?: (percent: number, phase: string) => void;
  signal?: AbortSignal;
}): Promise<{
  blob: Blob;
  filename: string;
  format: VideoExportFormat;
  voiceTrackSource: 'cloud' | 'local-wasm' | 'mixed' | 'none';
  width: number;
  height: number;
  resolution: VideoExportResolution;
  fellBackTo720p: boolean;
}> {
  const {
    timeline,
    resolution = '1080p',
    includeMusic = true,
    includeVoice = true,
    fetchVoiceBlob,
    onProgress,
    signal,
  } = params;
  const probe = probeVideoExportSupport();
  if (!probe.supported) {
    throw new Error(probe.reason);
  }

  if (signal?.aborted) {
    throw new DOMException('Export cancelled.', 'AbortError');
  }

  const format = probe.format;
  onProgress?.(2, 'Loading 1080p stage artwork…');
  const assets = await loadTimelineAssets(timeline, signal);
  if (signal?.aborted) {
    throw new DOMException('Export cancelled.', 'AbortError');
  }

  // Decode narration & character voices once so a 1080p -> 720p retry reuses decoded clips.
  const decodedVoices: DecodedVoiceClip[] = [];
  let cloudVoiceCount = 0;
  let localVoiceCount = 0;
  const offlineSynth = includeVoice ? createOfflineVoiceSynthesizer() : null;

  if (includeVoice && typeof window.AudioContext !== 'undefined') {
    let decodeCtx: AudioContext | null = null;
    try {
      decodeCtx = new AudioContext();
      await resumeAudioContextSafely(decodeCtx);
      onProgress?.(6, 'Preparing narration & character voices…');
      for (let i = 0; i < timeline.cues.length; i++) {
        if (signal?.aborted) throw new DOMException('Export cancelled.', 'AbortError');
        const cue = timeline.cues[i];
        let gotVoice = false;

        if (fetchVoiceBlob) {
          try {
            const blob = await fetchVoiceBlob(cue);
            if (blob) {
              const arrayBuf = await blob.arrayBuffer();
              const decoded = await decodeCtx.decodeAudioData(arrayBuf.slice(0));
              decodedVoices.push({ cue, buffer: decoded, playbackRate: 1 });
              cloudVoiceCount += 1;
              gotVoice = true;
            }
          } catch {
            // Fall through to bundled local WASM narration engine
          }
        }

        if (!gotVoice && offlineSynth) {
          const localBuffer = await offlineSynth.synthesize(decodeCtx, cue.caption, signal);
          if (localBuffer) {
            const rate = LOCAL_VOICE_RATES[(cue.voice || 0) % LOCAL_VOICE_RATES.length];
            decodedVoices.push({ cue, buffer: localBuffer, playbackRate: rate });
            localVoiceCount += 1;
          }
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
    } finally {
      offlineSynth?.dispose();
      if (decodeCtx) void decodeCtx.close().catch(() => {});
    }
  } else {
    offlineSynth?.dispose();
  }

  if (signal?.aborted) {
    throw new DOMException('Export cancelled.', 'AbortError');
  }

  const voiceTrackSource: 'cloud' | 'local-wasm' | 'mixed' | 'none' =
    cloudVoiceCount > 0 && localVoiceCount > 0
      ? 'mixed'
      : cloudVoiceCount > 0
        ? 'cloud'
        : localVoiceCount > 0
          ? 'local-wasm'
          : 'none';

  let recorded: { blob: Blob; width: number; height: number; resolution: VideoExportResolution };
  let fellBackTo720p = false;

  try {
    recorded = await recordTimelineAtResolution({
      timeline,
      assets,
      format,
      resolution,
      includeMusic,
      decodedVoices,
      onProgress,
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    if (resolution !== '1080p') {
      throw err;
    }
    // Graceful 720p fallback if MediaRecorder or device memory rejects 1080p
    fellBackTo720p = true;
    onProgress?.(10, `Switching to 720p ${format.label} fallback…`);
    recorded = await recordTimelineAtResolution({
      timeline,
      assets,
      format,
      resolution: '720p',
      includeMusic,
      decodedVoices,
      onProgress,
      signal,
    });
  }

  onProgress?.(100, `Saved ${recorded.resolution} ${format.label}`);
  const filename = sanitizeDownloadFilename(timeline.title, format.extension);
  return {
    blob: recorded.blob,
    filename,
    format,
    voiceTrackSource,
    width: recorded.width,
    height: recorded.height,
    resolution: recorded.resolution,
    fellBackTo720p,
  };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
