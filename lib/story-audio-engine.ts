import type { AudioMood, CueSfx, PerformanceTimeline } from './story-performance';

type MoodChordConfig = {
  roots: readonly number[];
  ratios: readonly number[];
  wave: OscillatorType;
  intervalSec: number;
  volume: number;
  arpeggioStepSec: number;
};

const MOOD_CONFIGS: Record<AudioMood, MoodChordConfig> = {
  gentle: {
    roots: [146.83, 110.0, 130.81, 98.0],
    ratios: [1, 1.5, 2, 3],
    wave: 'sine',
    intervalSec: 4.4,
    volume: 0.014,
    arpeggioStepSec: 0,
  },
  playful: {
    roots: [261.63, 293.66, 329.63, 392.0],
    ratios: [1, 1.25, 1.5, 2],
    wave: 'triangle',
    intervalSec: 2.8,
    volume: 0.016,
    arpeggioStepSec: 0.24,
  },
  mysterious: {
    roots: [130.81, 123.47, 116.54, 146.83],
    ratios: [1, 1.2, 1.5, 2.25],
    wave: 'sine',
    intervalSec: 4.2,
    volume: 0.014,
    arpeggioStepSec: 0.35,
  },
  tense: {
    roots: [98.0, 103.83, 92.5, 98.0],
    ratios: [1, 1.189, 1.498, 2],
    wave: 'triangle',
    intervalSec: 3.0,
    volume: 0.015,
    arpeggioStepSec: 0.18,
  },
  triumphant: {
    roots: [196.0, 220.0, 246.94, 261.63],
    ratios: [1, 1.25, 1.5, 2],
    wave: 'triangle',
    intervalSec: 3.4,
    volume: 0.017,
    arpeggioStepSec: 0.14,
  },
};

function scheduleTone(
  context: AudioContext,
  destination: AudioNode,
  params: {
    frequency: number;
    endFrequency?: number;
    startTime: number;
    duration: number;
    volume: number;
    type?: OscillatorType;
  },
) {
  const { frequency, endFrequency, startTime, duration, volume, type = 'sine' } = params;
  if (duration <= 0.02 || volume <= 0) return;

  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, startTime);
  if (endFrequency !== undefined && endFrequency !== frequency) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), startTime + duration);
  }

  const attack = Math.min(0.18, duration * 0.22);
  gain.gain.setValueAtTime(0.00001, startTime);
  gain.gain.linearRampToValueAtTime(volume, startTime + attack);
  gain.gain.exponentialRampToValueAtTime(0.00001, startTime + duration);

  osc.connect(gain).connect(destination);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.02);
}

export function playMoodChord(
  context: AudioContext,
  destination: AudioNode,
  mood: AudioMood,
  chordIndex: number,
  startTime = context.currentTime,
  maxDuration = 4.6,
): number {
  const cfg = MOOD_CONFIGS[mood] ?? MOOD_CONFIGS.gentle;
  const root = cfg.roots[chordIndex % cfg.roots.length];
  const noteDur = Math.min(maxDuration, cfg.intervalSec * 1.15);

  cfg.ratios.forEach((ratio, idx) => {
    const noteStart = startTime + idx * cfg.arpeggioStepSec;
    const remDur = Math.max(0.25, noteDur - idx * cfg.arpeggioStepSec);
    scheduleTone(context, destination, {
      frequency: root * ratio,
      startTime: noteStart,
      duration: remDur,
      volume: cfg.volume / Math.max(1, ratio * 0.85),
      type: cfg.wave,
    });
  });

  return cfg.intervalSec;
}

function scheduleNoiseWhoosh(
  context: AudioContext,
  destination: AudioNode,
  startTime: number,
) {
  const duration = 0.34;
  const frameCount = Math.max(1, Math.floor(context.sampleRate * duration));
  const buffer = context.createBuffer(1, frameCount, context.sampleRate);
  const data = buffer.getChannelData(0);
  // Deterministic pseudo-random noise so export & playback remain repeatable
  let seed = 0x51a7c3;
  for (let i = 0; i < frameCount; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }

  const noise = context.createBufferSource();
  noise.buffer = buffer;

  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 2.4;
  filter.frequency.setValueAtTime(280, startTime);
  filter.frequency.exponentialRampToValueAtTime(1450, startTime + duration * 0.45);
  filter.frequency.exponentialRampToValueAtTime(320, startTime + duration);

  const gain = context.createGain();
  gain.gain.setValueAtTime(0.00001, startTime);
  gain.gain.linearRampToValueAtTime(0.05, startTime + duration * 0.3);
  gain.gain.exponentialRampToValueAtTime(0.00001, startTime + duration);

  noise.connect(filter).connect(gain).connect(destination);
  noise.start(startTime);
  noise.stop(startTime + duration + 0.02);
}

/**
 * Synthesizes crisp, gentle procedural storybook SFX cleanly on the Web Audio graph.
 * Shared by both live playback and MP4 export.
 */
export function scheduleProceduralSfx(
  context: AudioContext,
  destination: AudioNode,
  sfx: CueSfx,
  startTime = context.currentTime,
): void {
  if (sfx === 'none') return;

  switch (sfx) {
    case 'sparkle': {
      const notes = [1046.5, 1318.51, 1567.98, 2093.0];
      notes.forEach((freq, idx) => {
        scheduleTone(context, destination, {
          frequency: freq,
          startTime: startTime + idx * 0.065,
          duration: 0.36,
          volume: 0.032 - idx * 0.003,
          type: 'sine',
        });
      });
      break;
    }
    case 'gasp': {
      scheduleTone(context, destination, {
        frequency: 360,
        endFrequency: 740,
        startTime,
        duration: 0.16,
        volume: 0.038,
        type: 'triangle',
      });
      scheduleTone(context, destination, {
        frequency: 520,
        endFrequency: 440,
        startTime: startTime + 0.14,
        duration: 0.18,
        volume: 0.02,
        type: 'sine',
      });
      break;
    }
    case 'pop': {
      scheduleTone(context, destination, {
        frequency: 540,
        endFrequency: 210,
        startTime,
        duration: 0.11,
        volume: 0.045,
        type: 'sine',
      });
      break;
    }
    case 'whoosh': {
      scheduleNoiseWhoosh(context, destination, startTime);
      break;
    }
    case 'cheer': {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        scheduleTone(context, destination, {
          frequency: freq,
          startTime: startTime + idx * 0.075,
          duration: 0.48,
          volume: 0.03,
          type: 'triangle',
        });
      });
      break;
    }
  }
}

/**
 * Schedules the entire timeline's mood-driven musical score and procedural SFX
 * into a Web Audio destination (for MP4 export).
 */
export function scheduleTimelineAudioBed(
  audioCtx: AudioContext,
  destination: AudioNode,
  timeline: PerformanceTimeline,
  options?: { includeMusic?: boolean; includeSfx?: boolean; baseStart?: number },
): void {
  const includeMusic = options?.includeMusic !== false;
  const includeSfx = options?.includeSfx !== false;
  const baseStart = options?.baseStart ?? audioCtx.currentTime + 0.05;

  if (includeMusic) {
    let offset = 0;
    let chordIdx = 0;
    while (offset < timeline.totalDuration) {
      const activeScene =
        timeline.scenes.find((sc) => offset >= sc.start && offset < sc.end) ??
        timeline.scenes[0];
      const mood: AudioMood = activeScene?.audioMood ?? timeline.audioMood ?? 'gentle';
      const remaining = Math.max(0.5, timeline.totalDuration - offset);
      const step = playMoodChord(
        audioCtx,
        destination,
        mood,
        chordIdx++,
        baseStart + offset,
        Math.min(5.0, remaining),
      );
      offset += step;
    }
  }

  if (includeSfx) {
    // Subtle transition whoosh on scene wipes/iris transitions
    for (let i = 1; i < timeline.scenes.length; i++) {
      const sc = timeline.scenes[i];
      if (sc.transition === 'wipe' || sc.transition === 'iris') {
        scheduleProceduralSfx(audioCtx, destination, 'whoosh', baseStart + sc.start);
      }
    }
    // Per-cue AI-directed procedural SFX
    for (const cue of timeline.cues) {
      if (cue.sfx && cue.sfx !== 'none') {
        scheduleProceduralSfx(audioCtx, destination, cue.sfx, baseStart + cue.start + 0.04);
      }
    }
  }
}
