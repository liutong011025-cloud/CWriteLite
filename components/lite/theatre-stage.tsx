'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { playMoodChord, scheduleProceduralSfx } from '@/lib/story-audio-engine';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  computeStageCursorTimings,
  drawFrame,
  loadTimelineAssets,
} from '@/lib/story-canvas-renderer';
import type { AudioMood, PerformanceTimeline } from '@/lib/story-performance';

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

export function useStoryScore(
  enabled: boolean,
  cursor: number,
  timeline?: PerformanceTimeline | null,
) {
  const audio = useRef<AudioContext | null>(null);
  const moodRef = useRef<AudioMood>('gentle');

  const activeCue = cursor > 0 && timeline ? timeline.cues[cursor - 1] ?? null : null;
  const activeScene = activeCue && timeline
    ? timeline.scenes.find((sc) => sc.id === activeCue.sceneId) ?? timeline.scenes[0]
    : timeline?.scenes[0];
  moodRef.current = activeScene?.audioMood ?? timeline?.audioMood ?? 'gentle';

  useEffect(() => {
    if (!enabled || !window.AudioContext) return;
    const context = new AudioContext();
    audio.current = context;
    let chord = 0;
    let timerId: number | undefined;
    let disposed = false;

    const scheduleNext = () => {
      if (disposed) return;
      const stepSec = playMoodChord(context, context.destination, moodRef.current, chord++);
      timerId = window.setTimeout(scheduleNext, Math.max(1500, stepSec * 1000));
    };

    scheduleNext();
    return () => {
      disposed = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
      audio.current = null;
      void context.close();
    };
  }, [enabled]);

  useEffect(() => {
    const context = audio.current;
    if (!context || cursor <= 0 || !activeCue) return;
    if (activeCue.sfx && activeCue.sfx !== 'none') {
      scheduleProceduralSfx(context, context.destination, activeCue.sfx, context.currentTime + 0.02);
    } else {
      scheduleProceduralSfx(context, context.destination, 'sparkle', context.currentTime + 0.02);
    }
  }, [cursor, activeCue]);
}
