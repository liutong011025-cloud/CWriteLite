'use client';

import { ArrowLeft, ArrowRight, Boxes, Clapperboard, Pause, Play, RotateCcw, UserRound, Volume2, VolumeX } from 'lucide-react';
import { TheatreStage, useStoryScore } from './theatre-stage';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { adventureTopic } from '@/lib/adventure-topics';
import { STAGES, type CanvasNode, type Character, type StoryCanvas } from '@/lib/types';
import { useStoryNarration } from './use-story-narration';
import './story-animation.css';

export type AnimatedStory = {
  title?: string;
  sections?: unknown;
  content?: string | null;
  canvas?: Partial<Pick<StoryCanvas, 'nodes' | 'adventureTopic' | 'writingType' | 'drama'>> | null;
  characterSnapshots?: ReadonlyArray<Pick<Character, 'id' | 'name' | 'imageUrl' | 'spriteUrl'>>;
};

type StageAsset = { id: string; label: string; source?: string; portrait?: string; sprite?: string };
type StoryPart = { index: number; text: string };
type Direction = {emotion:string;motion:string;zoom:number};
export type StoryPanel = {
  direction?: Direction;
  speaker?: StageAsset; voice?: number; bookend?: boolean;
  caption: string;
  sceneNumber: number;
  partIndex: number;
  background: string;
  duration: number;
  cast: StageAsset[];
  props: StageAsset[];
  moving: boolean;
};

const fallbackBackground = '/storybook-forest.webp';
const travelWords = /\b(?:walk\w*|ran|run\w*|rush\w*|chase\w*|fli(?:es|ght)|flew|fly\w*|swam|swim\w*|danc\w*|jump\w*|climb\w*|escap\w*|roll\w*|dash\w*|cross\w*)\b/iu;

function storyParts(story: AnimatedStory): StoryPart[] {
  const parts = Array.isArray(story.sections) ? story.sections.flatMap((section, index) =>
    typeof section === 'string' && section.trim() ? [{ index, text: section.trim() }] : [],
  ) : [];
  if (!parts.length && story.content?.trim()) return [{ index: 0, text: story.content.trim() }];
  return parts;
}

export function isPlayableStory(story: AnimatedStory): boolean {
  return !!story.canvas?.drama?.scenes?.some(scene => scene.sceneDescription?.trim() || scene.settingDescription?.trim() || scene.notes?.trim() || scene.lines?.some(line => line.text?.trim())) || storyParts(story).length > 0;
}

function imageSource(value: string | undefined): string | undefined {
  const source = value?.trim();
  if (!source) return undefined;
  if (/^\/(?![\\/])/.test(source) || /^https?:\/\//i.test(source) || /^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(source)) return source;
  return undefined;
}

function words(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function mentions(text: string, label: string): boolean {
  const name = words(label);
  if (!name || /^[a-z]$/.test(name)) return false;
  return /\p{Script=Han}/u.test(name) ? text.includes(name) : (' ' + text + ' ').includes(' ' + name + ' ');
}

function visibleAssets(items: StageAsset[], text: string, limit: number): StageAsset[] {
  const matching = items.filter(item => mentions(text, item.label));
  return (matching.length ? matching : items).slice(0, limit);
}

function captionsFor(text: string): string[] {
  const plainText = text.replace(/[*_]{1,3}([^*_]+)[*_]{1,3}/g, '$1').replace(/\s+/g, ' ').trim();
  if (!plainText) return [];

  const limit = 180;
  const captions: string[] = [];
  let remaining = plainText;
  while (remaining.length > limit) {
    const window = remaining.slice(0, limit + 1);
    const sentence = Math.max(window.lastIndexOf('. '), window.lastIndexOf('! '), window.lastIndexOf('? '),
      window.lastIndexOf('。'), window.lastIndexOf('！'), window.lastIndexOf('？'));
    const boundary = sentence >= 55 ? sentence + 1 : window.lastIndexOf(' ');
    const split = boundary >= 55 ? boundary : (/[\uD800-\uDBFF]/.test(remaining[limit - 1]) ? limit - 1 : limit);
    captions.push(remaining.slice(0, split).trim());
    remaining = remaining.slice(split).trim();
  }
  if (remaining) captions.push(remaining);
  return captions;
}

function nodeAssets(nodes: CanvasNode[], type: CanvasNode['type']): StageAsset[] {
  return nodes.filter(node => node?.type === type).map(node => ({
    id: node.id,
    label: node.label || '',
    source: imageSource(node.imageUrl),
  }));
}

function buildPanels(story: AnimatedStory, parts: StoryPart[]): StoryPanel[] {
  const nodes = Array.isArray(story.canvas?.nodes) ? story.canvas.nodes : [];
  const settings = nodeAssets(nodes, 'setting').filter(asset => asset.source);
  const props = nodeAssets(nodes, 'object').filter(asset => asset.source || asset.label);
  const snapshots = Array.isArray(story.characterSnapshots) ? story.characterSnapshots : [];
  const cast: StageAsset[] = snapshots.filter(actor => actor?.id && actor.name).map(actor => ({
    id: actor.id,
    label: actor.name,
    sprite: imageSource(actor.spriteUrl),
    portrait: imageSource(actor.imageUrl),
  }));
  for (const node of nodes) {
    if (node?.type !== 'character') continue;
    const id = node.characterId || node.id;
    const portrait = imageSource(node.imageUrl);
    const existing = cast.find(actor => actor.id === id);
    if (existing) {
      existing.portrait ||= portrait;
    } else if (node.label) {
      cast.push({ id, label: node.label, portrait });
    }
  }
  const background = settings.at(-1)?.source || adventureTopic(story.canvas?.adventureTopic)?.background || fallbackBackground;

  let dramaSceneCount = 0;
  const dramaPanels = (story.canvas?.drama?.scenes ?? []).flatMap((scene, index) => {
    const actors = (scene.actors ?? []).flatMap(a => cast.filter(c => c.id === a.characterId)).slice(0, 4);
    const description = scene.sceneDescription?.trim() || scene.settingDescription?.trim() || scene.notes?.trim();
    const lines = [
      ...(description ? [{text: description, kind: 'action', characterId: ''}] : []),
      ...(scene.lines ?? []),
    ];
    const scenePanels = lines.flatMap(line => {
      const speaker = line.kind === 'action' ? undefined : cast.find(a => a.id === line.characterId);
      return captionsFor(line.text ?? '').map(caption => ({
        caption, speaker, voice: speaker ? cast.indexOf(speaker) + 1 : 0,
        sceneNumber: 0, partIndex: index,
        background: imageSource(scene.backgroundImageUrl) || background,
        duration: Math.max(4700, 1600 + Array.from(caption).length * 75),
        cast: Array.from(new Set([...(speaker ? [speaker] : []), ...actors])).slice(0,4),
        props: [], moving: travelWords.test(caption),
      }));
    });
    if (!scenePanels.length) return [];
    dramaSceneCount += 1;
    const sceneNumber = dramaSceneCount;
    return scenePanels.map(p => ({ ...p, sceneNumber }));
  });
  if (dramaPanels.length) return dramaPanels;
  return parts.flatMap(({ index, text }, sceneIndex) => {
    const sceneText = words(text);
    const setting = settings.find(asset => mentions(sceneText, asset.label));
    const lines = text.split(/(\u201c[^\u201d]+\u201d|"[^"]+")/g);
    return lines.flatMap((line, i) => {
      const before = words(lines[i-1] || '');
      const after = words(lines[i+1] || '');
      const speaker = i % 2 ? cast.find(a => mentions(before.slice(-32), a.label))
        || cast.find(a => mentions(after.slice(0,32), a.label)) || (cast.length === 1 ? cast[0] : undefined) : undefined;
      return captionsFor(speaker ? line.slice(1,-1) : line).map(caption => ({caption, speaker}));
    }).map(({caption, speaker}) => {
      const panelText = words(caption);
      return {
        caption, speaker, voice: speaker ? cast.indexOf(speaker) + 1 : 0,
        sceneNumber: sceneIndex + 1,
        partIndex: index,
        background: setting?.source || background,
        duration: Math.max(4700, 1600 + Array.from(caption).length * 75),
        cast: Array.from(new Set([...(speaker ? [speaker] : []), ...visibleAssets(cast, sceneText, 4)])).slice(0,4).sort((a,b) => cast.indexOf(a)-cast.indexOf(b)),
        props: props.filter(prop => mentions(panelText, prop.label)).slice(0,2),
        moving: travelWords.test(caption),
      };
    });
  });
}

function Scenery({ source }: { source: string }) {
  const [failed, setFailed] = useState(false);
  return <img className="story-animation-scenery" src={failed ? fallbackBackground : source}
    alt="" draggable={false} onError={() => setFailed(true)} />;
}

function StageCharacter({ actor, left }: { actor: StageAsset; left: number }) {
  const [failed, setFailed] = useState<string[]>([]);
  const sprite = actor.sprite && !failed.includes(actor.sprite) ? actor.sprite : undefined;
  const portrait = actor.portrait && !failed.includes(actor.portrait) ? actor.portrait : undefined;
  const source = sprite || portrait;
  return <figure className="story-animation-actor" style={{ left: left + '%' }}>
    <div className={'story-animation-character' + (sprite ? ' story-animation-sprite' : '')}>
      {source ? <img src={source} alt="" draggable={false} onError={() => setFailed(items => [...items, source])} />
        : <UserRound aria-hidden="true" />}
    </div>
    <figcaption>{actor.label}</figcaption>
  </figure>;
}

function StageProp({ asset, left }: { asset: StageAsset; left: number }) {
  const [failed, setFailed] = useState(false);
  return <figure className="story-animation-prop" style={{ left: left + '%' }}>
    <div className="story-animation-object">
      {asset.source && !failed ? <img src={asset.source} alt="" draggable={false} onError={() => setFailed(true)} />
        : <Boxes aria-hidden="true" />}
    </div>
    <figcaption>{asset.label || 'Story prop'}</figcaption>
  </figure>;
}

const actorPositions = [[50], [35, 65], [26, 50, 74], [17,39,61,83]];

export default function StoryAnimation({ story, author = '', autoPlay = false }: { author?: string; story: AnimatedStory; autoPlay?: boolean }) {
  const parts = useMemo(() => storyParts(story), [story]);
  const raw = useMemo(() => buildPanels(story, parts), [story, parts]);
  const [plan, setPlan] = useState<Direction[] | null>(null);
  const [cloudEnabled, setCloudEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const scenes = useMemo(() => plan ? raw.map((p, i) => ({ ...p, direction: plan[i] })) : raw, [raw, plan]);
  const totalScenes = useMemo(() => scenes.reduce((max, item) => Math.max(max, item.sceneNumber), 0), [scenes]);
  const clips = useMemo(() => new Map<string, Promise<HTMLAudioElement | null>>(), [scenes]);
  useEffect(() => () => { for (const item of clips.values()) void item.then(a => { if (a) { a.pause(); URL.revokeObjectURL(a.src); } }); }, [clips]);
  const cloud = useCallback((key: string) => {
    const p = scenes[Number(key.split(':')[1]) - 1];
    if (!p) return Promise.resolve(null);
    const clipKey = key.split(':')[1];
    const existing = clips.get(clipKey);
    if (existing) return existing;
    const pending = fetch('/api/story-theater/direct', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(36000),
      body: JSON.stringify({ kind: 'voice', text: p.caption, voice: p.voice || 0, emotion: p.direction?.emotion || 'neutral' }),
    })
      .then(async r => {
        if (!r.ok || !r.headers.get('content-type')?.startsWith('audio/')) throw Error();
        return new Audio(URL.createObjectURL(await r.blob()));
      })
      .catch(() => {
        if (clips.get(clipKey) === pending) clips.delete(clipKey);
        setNotice('Cloud voice unavailable. Using device narration.');
        return null;
      });
    clips.set(clipKey, pending);
    return pending;
  }, [clips, scenes]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  const onError = useCallback(() => { setFailed(true); setReady(true); }, []);
  const panels = useMemo(() => scenes.length ? [
    {...scenes[0], bookend:true, caption:story.title || 'Untitled Story', duration:3200},
    ...scenes,
    {...scenes[scenes.length-1], bookend:true, caption:'The End', duration:4200},
  ] : [], [scenes, story.title]);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [round, setRound] = useState(0);
  const [readAloud, setReadAloud] = useState(true);
  const { state: narration, read, pause, reset } = useStoryNarration(cloudEnabled ? cloud : undefined);
  const remaining = useRef<{ panel: StoryPanel; round: number; milliseconds: number } | null>(null);
  const cursor = Math.min(step, Math.max(0, panels.length - 1));
  const panel = panels[cursor];
  const [music, setMusic] = useState(true);
  useStoryScore(playing && ready && music, cursor);
  const panelKey = `${round}:${cursor}`;
  const narrationPhase = narration?.key === panelKey ? narration.phase : undefined;

  useEffect(() => {
    if (autoPlay && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPlaying(true);
  }, [autoPlay]);

  useEffect(() => {
    if (ready && readAloud && playing && panel && !panel.bookend) read(panelKey, panel.caption, false, panel.voice);
  }, [panel, panelKey, playing, read, readAloud, ready]);

  useEffect(() => {
    if (readAloud && narrationPhase === 'needs-play') setPlaying(false);
  }, [narrationPhase, readAloud]);

  useEffect(() => {
    if (!ready || !playing || !panel) return;
    if (!panel.bookend && readAloud && narrationPhase !== 'complete' && narrationPhase !== 'unavailable') return;
    const position = remaining.current;
    const matchesPanel = position?.panel === panel && position.round === round;
    const milliseconds = matchesPanel ? position.milliseconds : (readAloud && narrationPhase === 'complete' ? 800 : panel.duration);
    const start = performance.now();
    let elapsed = false;
    const timer = window.setTimeout(() => {
      elapsed = true;
      remaining.current = null;
      if (cursor < panels.length - 1) setStep(cursor + 1);
      else {
        setPlaying(false);
        setEnded(true);
      }
    }, milliseconds);
    return () => {
      window.clearTimeout(timer);
      if (!elapsed) remaining.current = { panel, round, milliseconds: Math.max(0, milliseconds - (performance.now() - start)) };
    };
  }, [cursor, narrationPhase, panel, panels.length, playing, readAloud, round, ready]);

  function goTo(index: number) {
    if (index < 0 || index >= panels.length || index === cursor) return;
    remaining.current = null;
    reset();
    if (ready && playing && readAloud && !panels[index].bookend) read(`${round}:${index}`, panels[index].caption, true, panels[index].voice);
    setStep(index);
    setEnded(false);
  }

  function replay() {
    for(const clip of clips.values()) void clip.then(a=>{if(a) a.currentTime=0;});
    reset();
    remaining.current = null;
    setStep(0);
    setRound(value => value + 1);
    setEnded(false);
    setPlaying(true);
  }

  useEffect(()=>{
    if(cloudEnabled && playing && readAloud && cursor<scenes.length) void cloud(round+':'+(cursor+1));
  },[cloudEnabled,playing,readAloud,cursor,round,cloud,scenes.length]);
  async function direct() {
    if (!plan && !window.confirm('AI Cinema sends story lines to DeepSeek for direction and to MiMo or fal for voice acting. Leave out private details. Restart with AI Cinema?')) return;
    reset();
    setPlaying(false);
    setBusy(true);
    setNotice('');
    if (plan) {
      setPlan(null);
      reset();
      setReady(false);
      setFailed(false);
      setBusy(false);
      setReadAloud(true);
      replay();
      return;
    }
    try {
      const res = await fetch('/api/story-theater/direct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(38000),
        body: JSON.stringify({ kind: 'plan', lines: raw.map(p => p.caption) }),
      });
      if (!res.ok) throw Error();
      const rows = await res.json();
      if (!Array.isArray(rows) || rows.length !== raw.length) throw Error();
      setPlan(rows);
      setCloudEnabled(true);
      reset();
      setReady(false);
      setFailed(false);
      setBusy(false);
      setReadAloud(true);
      replay();
    } catch {
      setPlan(null);
      setNotice('AI direction unavailable. Using standard scenes.');
      setBusy(false);
    }
  }

  function toggleCloudVoice() {
    if (!cloudEnabled && !window.confirm('Expressive cloud narrator sends story lines to MiMo or fal for voice acting. Leave out private details. Enable cloud voice?')) return;
    reset();
    setCloudEnabled(v => !v);
    setNotice('');
  }

  function togglePlayback() {
    if (ended) {
      replay();
    } else if (playing) {
      pause();
      setPlaying(false);
    } else {
      if (ready && readAloud && !panel.bookend) read(panelKey, panel.caption, true, panel.voice);
      setPlaying(true);
    }
  }

  function toggleNarration() {
    if (readAloud) reset();
    else if (ready && playing && !panel.bookend) read(panelKey, panel.caption, true, panel.voice);
    setReadAloud(!readAloud);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    goTo(cursor + (event.key === 'ArrowRight' ? 1 : -1));
  }

  if (!panel) return null;
  const stageName = STAGES[panel.partIndex] || `Scene ${panel.sceneNumber}`;
  return <div className="story-animation" role="region" aria-label="Animated story" onKeyDown={onKeyDown}>
    <div className="story-animation-stage" data-playing={playing} data-action={panel.moving ? 'travel' : 'rest'}>
      {!failed ? <TheatreStage key={plan?"ai":"local"} panels={scenes} author={author} title={story.title || 'Untitled Story'} playing={playing}
        cursor={cursor} round={round} onReady={onReady} onError={onError} /> : <>
      <Scenery source={panel.background} key={panel.background} />
      <span className="story-animation-vignette" aria-hidden="true" />
      <span className="story-animation-scene"><Clapperboard size={15} aria-hidden="true" /> {stageName}</span>
      <div className="story-animation-figures">
        {panel.props.map((asset, index) => <StageProp key={asset.id} asset={asset} left={index === 0 ? 12 : 88} />)}
        {panel.cast.map((actor, index) => <StageCharacter key={actor.id} actor={actor} left={actorPositions[panel.cast.length - 1][index]} />)}
      </div>
      </>}
    </div>
    <div className={failed ? 'story-animation-caption' : 'sr-only'} aria-live={readAloud && narrationPhase === 'reading' ? 'off' : 'polite'} aria-atomic="true"><p>{panel.caption}</p></div>
    <div className="story-animation-controls">
      <button type="button" aria-label="Previous panel" aria-keyshortcuts="ArrowLeft" title="Previous panel" disabled={cursor === 0} onClick={() => goTo(cursor - 1)}><ArrowLeft size={18} aria-hidden="true" /></button>
      <button type="button" className="story-animation-play" onClick={togglePlayback}>
        {playing ? <Pause size={18} aria-hidden="true" /> : ended ? <RotateCcw size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
        {playing ? 'Pause' : ended ? 'Replay' : 'Play'}
      </button>
      <button type="button" aria-label="Next panel" aria-keyshortcuts="ArrowRight" title="Next panel" disabled={cursor === panels.length - 1} onClick={() => goTo(cursor + 1)}><ArrowRight size={18} aria-hidden="true" /></button>
      {!ended && cursor > 0 && <button type="button" aria-label="Replay story" title="Replay story" onClick={replay}><RotateCcw size={17} aria-hidden="true" /></button>}
      <button type="button" aria-pressed={readAloud} className="story-animation-narration" onClick={toggleNarration}>
        {readAloud ? <Volume2 size={17} aria-hidden="true" /> : <VolumeX size={17} aria-hidden="true" />}
        Read aloud
      </button>
      <button type="button" aria-pressed={music} onClick={() => setMusic(value => !value)}>{music ? "Music on" : "Music off"}</button>
      <span className="story-animation-count">{!ready ? 'Preparing...' : panel.bookend ? (cursor ? 'Credits' : 'Opening') : 'Scene ' + panel.sceneNumber + ' of ' + totalScenes}</span>
    </div>
    <div className="cinema-option"><button type="button" disabled={busy} onClick={direct} aria-pressed={!!plan}>{busy?'Directing scenes...':plan?'Standard direction':'AI Cinema · Smart Direction'}</button><button type="button" aria-pressed={cloudEnabled} onClick={toggleCloudVoice}>{cloudEnabled?'Voice: expressive narrator':'Voice: device'}</button><span role="status">{notice}</span></div>
    {readAloud && narrationPhase === 'needs-play' && <p className="story-animation-audio-status" role="status">Press Play to hear the story.</p>}
    {readAloud && narrationPhase === 'unavailable' && <p className="story-animation-audio-status" role="status">Read aloud is unavailable on this device. You can follow the captions.</p>}
  </div>;
}
