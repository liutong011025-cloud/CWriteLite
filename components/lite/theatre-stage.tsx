import { useEffect, useRef, useState } from 'react';
import type { StoryPanel } from './story-animation';

type StageWindow = Window & {
  __READY__?: boolean;
  __INIT_ERROR__?: string;
  loadTimeline: (data: unknown) => Promise<void>;
  render: (seconds: number) => void;
};

function timelineFor(panels: StoryPanel[], title: string, author: string) {
  const scenes = [];
  const cues = [];
  const starts = [0];
  let time = 3.2;
  const cast = new Map();
  for (const [index, panel] of panels.entries()) {
    starts.push(time);
    const id = 'scene-' + index;
    const end = time + panel.duration / 1000;
    const visible = panel.cast.filter(a => a.sprite || a.portrait).slice(0, 4);
    const actors = visible.map((asset, i) => {
      const x = [[36], [31, 69], [22, 49, 76], [16, 37, 60, 83]][visible.length - 1][i];
      const actor = { id: asset.id, name: asset.label, cutout: asset.sprite || asset.portrait, x,
        h: visible.length > 2 ? 345 : 408, y: 85,
        motion: panel.direction && (panel.speaker ? asset.id===panel.speaker.id : i===0) ? panel.direction.motion : panel.moving || !cast.has(asset.id) ? 'enter_walk' : 'none' };
      cast.set(asset.id, actor);
      return actor;
    });
    const props = panel.props.map((prop, i) => ({
      image: prop.source, caption: prop.label, x: 50 + i * 16, y: 46, size: 156,
      appearAt: 0.45, glow: true, bob: true,
    }));
    const dramatic = /storm|dark|afraid|night|alone|lost/i.test(panel.caption);
    scenes.push({
      id, name: '', start: time, end, actors, props, bg: panel.background,
      shotType: actors.length === 2 ? 'two_shot_stage' : 'establishing_wide',
      lighting: dramatic ? 'twilight_blue' : 'daylight_crisp',
      transition: 'crossfade', fx: dramatic ? ['fireflies'] : ['sun_motes'],
      kenBurns: { z0: 1.01, z1: panel.direction?.zoom ?? 1.055, x0: 0, x1: index % 2 ? 9 : -9, y0: 0, y1: 0 },
    });
    cues.push({ id: 'cue-' + index, sceneId: id, start: time + 0.1, end: end - 0.15,
      kind: panel.speaker ? 'dialogue' : 'narration', actorId: panel.speaker?.id,
      speakerName: panel.speaker?.label, bubble: panel.speaker ? panel.caption : null,
      subtitle: panel.speaker ? panel.speaker.label + ': “' + panel.caption + '”' : panel.caption });
    time = end;
  }
  starts.push(time);
  return { starts, data: { title, author, titleKicker: 'ANIMATED STORY THEATER', styleId: 'watercolor_storybook',
    titleBg: panels[0].background, titleAct: { start: 0, end: 3.2 }, scenes, cues,
    creditsAct: { start: time, end: time + 4.2 }, creditsCast: Array.from(cast.values()),
    totalDuration: time + 4.2, subtitleMode: 'always' } };
}

export function TheatreStage({ panels, title, author, playing, cursor, round, onReady, onError }: {
  panels: StoryPanel[]; title: string; author: string; playing: boolean; cursor: number; round: number;
  onReady: () => void; onError: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [stage, setStage] = useState<StageWindow>();
  const [starts, setStarts] = useState<number[]>([]);
  const clock = useRef({cursor: -1, round: -1, elapsed: 0});
  useEffect(() => {
    const element = frame.current!;
    const resize = () => { element.style.transform = 'scale(' + element.parentElement!.clientWidth / 1280 + ')'; };
    const observer = new ResizeObserver(resize);
    observer.observe(element.parentElement!);
    resize();
    let disposed = false;
    const timeout = setTimeout(() => { if (!disposed) onError(); }, 15000);
    const poll = setInterval(async () => {
      const target = element.contentWindow as StageWindow;
      if (!target?.__READY__ && !target?.__INIT_ERROR__) return;
      clearInterval(poll);
      try {
        const timeline = timelineFor(panels, title, author);
        await target.loadTimeline(timeline.data);
        if (disposed) return;
        clearTimeout(timeout);
        setStarts(timeline.starts);
        setStage(target);
        onReady();
      } catch { if (!disposed) onError(); }
    }, 60);
    return () => { disposed = true; observer.disconnect(); clearInterval(poll); clearTimeout(timeout); };
  }, [panels, title, author, onReady, onError]);

  useEffect(() => {
    if (!stage) return;
    if (clock.current.cursor !== cursor || clock.current.round !== round) clock.current = {cursor, round, elapsed: 0};
    const position = clock.current;
    const duration = (starts[cursor + 1] ?? starts[cursor] + 4.2) - starts[cursor];
    let last = performance.now();
    let request = 0;
    const draw = (now: number) => {
      if (playing) position.elapsed += Math.max(0, now - last) / 1000;
      last = now;
      const frozen = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const elapsed = frozen ? duration * 0.6 : Math.min(duration - 0.85, position.elapsed + 0.4);
      try { stage.render(starts[cursor] + elapsed); } catch { onError(); return; }
      if (playing && !frozen && elapsed < duration - 0.85) request = requestAnimationFrame(draw);
    };
    draw(last);
    return () => cancelAnimationFrame(request);
  }, [stage, starts, cursor, round, playing, onError]);
  return <iframe title="Story Theater" ref={frame} src="/theater/web/index.html?w=1280&h=720"
    style={{ position:'absolute', inset:0, width:1280, height:720, maxWidth:'none', transformOrigin:'top left', border:0, pointerEvents:'none' }} />;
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
