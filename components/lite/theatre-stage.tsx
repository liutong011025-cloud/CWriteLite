'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  computeStageCursorTimings,
  drawFrame,
  loadTimelineAssets,
} from '@/lib/story-canvas-renderer';
import type { PerformanceTimeline } from '@/lib/story-performance';

export function TheatreStage({
  timeline,
  playing,
  cursor,
  round,
  onReady,
  onError,
}: {
  timeline: PerformanceTimeline;
  playing: boolean;
  cursor: number;
  round: number;
  onReady: () => void;
  onError: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [assets, setAssets] = useState<Map<string, HTMLImageElement> | null>(null);
  const clock = useRef({ cursor: -1, round: -1, elapsed: 0 });
  const timings = useMemo(() => computeStageCursorTimings(timeline), [timeline]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    loadTimelineAssets(timeline, controller.signal)
      .then((loaded) => {
        if (!active) return;
        setAssets(loaded);
        onReady();
      })
      .catch(() => {
        if (!active) return;
        onError();
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [timeline, onReady, onError]);

  useEffect(() => {
    if (!assets) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) {
      onError();
      return;
    }

    if (clock.current.cursor !== cursor || clock.current.round !== round) {
      clock.current = { cursor, round, elapsed: 0 };
    }

    const position = clock.current;
    const startTime = timings.starts[cursor] ?? 0;
    const duration = timings.durations[cursor] ?? 4.2;
    let last = performance.now();
    let rafId = 0;

    const draw = (now: number) => {
      if (playing) {
        position.elapsed += Math.max(0, now - last) / 1000;
      }
      last = now;
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const localElapsed = reducedMotion
        ? duration * 0.55
        : Math.min(Math.max(0, duration - 0.12), position.elapsed + 0.15);

      try {
        drawFrame(ctx, timeline, startTime + localElapsed, assets);
      } catch {
        onError();
        return;
      }

      if (playing && !reducedMotion && localElapsed < Math.max(0, duration - 0.12)) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw(last);
    return () => window.cancelAnimationFrame(rafId);
  }, [assets, timeline, timings, cursor, round, playing, onError]);

  return (
    <canvas
      ref={canvasRef}
      width={CANVAS_WIDTH}
      height={CANVAS_HEIGHT}
      role="img"
      aria-label={`Animated story theater: ${timeline.title}`}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        display: 'block',
        pointerEvents: 'none',
      }}
    />
  );
}

export function useStoryScore(enabled: boolean, cue: number) {
  const audio = useRef<AudioContext | null>(null);
  useEffect(() => {
    if (!enabled || !window.AudioContext) return;
    const context = new AudioContext();
    audio.current = context;
    let chord = 0;
    function playChord() {
      const root = [146.83, 110, 130.81, 98][chord++ % 4];
      for (const ratio of [1, 1.5, 2, 3]) tone(context, root * ratio, 0.013 / ratio, 5.5);
    }
    playChord();
    const loop = window.setInterval(playChord, 4400);
    return () => {
      clearInterval(loop);
      audio.current = null;
      void context.close();
    };
  }, [enabled]);
  useEffect(() => {
    if (cue && audio.current) tone(audio.current, 659.25, 0.022, 0.65);
  }, [cue]);
}

function tone(context: AudioContext, frequency: number, volume: number, duration: number) {
  const start = context.currentTime;
  const note = context.createOscillator();
  const envelope = context.createGain();
  note.frequency.value = frequency;
  envelope.gain.setValueAtTime(0, start);
  envelope.gain.linearRampToValueAtTime(volume, start + duration * 0.18);
  envelope.gain.exponentialRampToValueAtTime(0.00001, start + duration);
  note.connect(envelope).connect(context.destination);
  note.start(start);
  note.stop(start + duration);
}
