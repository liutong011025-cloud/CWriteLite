import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  drawFrame,
  loadTimelineAssets,
} from './story-canvas-renderer';
import type { PerformanceCue, PerformanceTimeline } from './story-performance';

export type VideoExportFormat = {
  mimeType: string;
  extension: 'mp4' | 'webm';
  label: 'MP4' | 'WebM';
};

export type VideoExportProbe =
  | { supported: true; format: VideoExportFormat }
  | { supported: false; reason: string };

const PREFERRED_MIME_CANDIDATES: ReadonlyArray<VideoExportFormat> = [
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

function scheduleScoreIntoDestination(
  audioCtx: AudioContext,
  destination: MediaStreamAudioDestinationNode,
  totalDuration: number,
  cues: PerformanceCue[],
) {
  const roots = [146.83, 110, 130.81, 98];
  const baseStart = audioCtx.currentTime + 0.05;
  let chordIdx = 0;

  for (let offset = 0; offset < totalDuration; offset += 4.4) {
    const root = roots[chordIdx++ % roots.length];
    const start = baseStart + offset;
    const dur = Math.min(5.2, Math.max(0.6, totalDuration - offset));
    for (const ratio of [1, 1.5, 2, 3]) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.frequency.value = root * ratio;
      gain.gain.setValueAtTime(0.00001, start);
      gain.gain.linearRampToValueAtTime(0.011 / ratio, start + Math.min(0.8, dur * 0.2));
      gain.gain.exponentialRampToValueAtTime(0.00001, start + dur);
      osc.connect(gain).connect(destination);
      osc.start(start);
      osc.stop(start + dur);
    }
  }

  for (const cue of cues) {
    const start = baseStart + cue.start;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = 659.25;
    gain.gain.setValueAtTime(0.00001, start);
    gain.gain.linearRampToValueAtTime(0.018, start + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.00001, start + 0.55);
    osc.connect(gain).connect(destination);
    osc.start(start);
    osc.stop(start + 0.6);
  }
}

export async function exportTimelineVideo(params: {
  timeline: PerformanceTimeline;
  includeMusic?: boolean;
  fetchVoiceBlob?: (cue: PerformanceCue) => Promise<Blob | null>;
  onProgress?: (percent: number, phase: string) => void;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; filename: string; format: VideoExportFormat }> {
  const { timeline, includeMusic = true, fetchVoiceBlob, onProgress, signal } = params;
  const probe = probeVideoExportSupport();
  if (!probe.supported) {
    throw new Error(probe.reason);
  }

  if (signal?.aborted) {
    throw new DOMException('Export cancelled.', 'AbortError');
  }

  const format = probe.format;
  onProgress?.(2, 'Loading stage artwork…');
  const assets = await loadTimelineAssets(timeline, signal);
  if (signal?.aborted) {
    throw new DOMException('Export cancelled.', 'AbortError');
  }

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas for video export.');
  }

  // Draw initial frame before starting MediaRecorder
  drawFrame(ctx, timeline, 0, assets);

  let audioCtx: AudioContext | null = null;
  let audioDest: MediaStreamAudioDestinationNode | null = null;
  const decodedVoices: Array<{ cue: PerformanceCue; buffer: AudioBuffer }> = [];

  if (typeof window.AudioContext !== 'undefined') {
    try {
      audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
      audioDest = audioCtx.createMediaStreamDestination();

      if (fetchVoiceBlob) {
        onProgress?.(6, 'Preparing voice audio…');
        for (let i = 0; i < timeline.cues.length; i++) {
          if (signal?.aborted) throw new DOMException('Export cancelled.', 'AbortError');
          const cue = timeline.cues[i];
          try {
            const blob = await fetchVoiceBlob(cue);
            if (blob) {
              const arrayBuf = await blob.arrayBuffer();
              const decoded = await audioCtx.decodeAudioData(arrayBuf.slice(0));
              decodedVoices.push({ cue, buffer: decoded });
            }
          } catch {
            // Skip failed voice cue cleanly without failing video export
          }
        }
      }
    } catch {
      if (audioCtx) {
        void audioCtx.close().catch(() => {});
      }
      audioCtx = null;
      audioDest = null;
    }
  }

  if (signal?.aborted) {
    if (audioCtx) void audioCtx.close().catch(() => {});
    throw new DOMException('Export cancelled.', 'AbortError');
  }

  const fps = 30;
  const videoStream = canvas.captureStream(fps);
  const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

  if (audioCtx && audioDest && (includeMusic || decodedVoices.length > 0)) {
    if (includeMusic) {
      scheduleScoreIntoDestination(audioCtx, audioDest, timeline.totalDuration, timeline.cues);
    }
    const baseStart = audioCtx.currentTime + 0.05;
    for (const { cue, buffer } of decodedVoices) {
      const source = audioCtx.createBufferSource();
      source.buffer = buffer;
      const gain = audioCtx.createGain();
      gain.gain.value = 0.92;
      source.connect(gain).connect(audioDest);
      const maxPlayDur = Math.max(0.2, cue.end - cue.start);
      source.start(baseStart + cue.start, 0, Math.min(buffer.duration, maxPlayDur));
    }
    tracks.push(...audioDest.stream.getAudioTracks());
  }

  const combinedStream = new MediaStream(tracks);
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(combinedStream, {
    mimeType: format.mimeType,
    videoBitsPerSecond: 3_500_000,
    audioBitsPerSecond: 128_000,
  });

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunks.push(event.data);
    };
    recorder.onerror = () => reject(new Error('Video recording failed.'));
    recorder.onstop = () => {
      if (signal?.aborted) {
        reject(new DOMException('Export cancelled.', 'AbortError'));
        return;
      }
      resolve(new Blob(chunks, { type: format.mimeType }));
    };
  });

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

  try {
    recorder.start(250);
    const totalSec = Math.max(1, timeline.totalDuration);
    const startWall = performance.now();
    const frameIntervalMs = 1000 / fps;

    await new Promise<void>((resolve, reject) => {
      let timerId: number | undefined;
      const onAbort = () => {
        if (timerId !== undefined) window.clearTimeout(timerId);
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

      const tick = () => {
        if (signal?.aborted) return;
        const elapsedSec = (performance.now() - startWall) / 1000;
        const clampedSec = Math.min(totalSec, elapsedSec);
        drawFrame(ctx, timeline, clampedSec, assets);

        const pct = Math.min(99, Math.max(10, Math.round(10 + (clampedSec / totalSec) * 89)));
        onProgress?.(pct, `Recording ${format.label}… ${pct}%`);

        if (elapsedSec >= totalSec) {
          signal?.removeEventListener('abort', onAbort);
          resolve();
          return;
        }
        timerId = window.setTimeout(tick, frameIntervalMs);
      };

      tick();
    });

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    const blob = await stopped;
    onProgress?.(100, `Saved ${format.label}`);
    const filename = sanitizeDownloadFilename(timeline.title, format.extension);
    return { blob, filename, format };
  } finally {
    cleanup();
  }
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
