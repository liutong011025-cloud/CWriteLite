'use client';

import { ArrowLeft, ArrowRight, Boxes, Clapperboard, Pause, Play, RotateCcw, UserRound, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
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
type StoryPanel = {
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
  return story.canvas?.writingType !== 'drama' && !story.canvas?.drama && storyParts(story).length > 0;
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

  return parts.flatMap(({ index, text }, sceneIndex) => {
    const sceneText = words(text);
    const setting = settings.find(asset => mentions(sceneText, asset.label));
    return captionsFor(text).map(caption => {
      const panelText = words(caption);
      return {
        caption,
        sceneNumber: sceneIndex + 1,
        partIndex: index,
        background: setting?.source || background,
        duration: Math.max(4700, 1600 + Array.from(caption).length * 75),
        cast: visibleAssets(cast, cast.some(actor => mentions(panelText, actor.label)) ? panelText : sceneText, 3),
        props: visibleAssets(props, props.some(prop => mentions(panelText, prop.label)) ? panelText : sceneText, 2),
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

const actorPositions = [[50], [35, 65], [26, 50, 74]];

export default function StoryAnimation({ story, autoPlay = false }: { story: AnimatedStory; autoPlay?: boolean }) {
  const parts = useMemo(() => storyParts(story), [story]);
  const panels = useMemo(() => buildPanels(story, parts), [story, parts]);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [round, setRound] = useState(0);
  const [readAloud, setReadAloud] = useState(true);
  const { state: narration, read, pause, reset } = useStoryNarration();
  const remaining = useRef<{ panel: StoryPanel; round: number; milliseconds: number } | null>(null);
  const cursor = Math.min(step, Math.max(0, panels.length - 1));
  const panel = panels[cursor];
  const panelKey = `${round}:${cursor}`;
  const narrationPhase = narration?.key === panelKey ? narration.phase : undefined;

  useEffect(() => {
    if (autoPlay && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPlaying(true);
  }, [autoPlay]);

  useEffect(() => {
    if (readAloud && playing && panel) read(panelKey, panel.caption);
  }, [panel, panelKey, playing, read, readAloud]);

  useEffect(() => {
    if (readAloud && narrationPhase === 'needs-play') setPlaying(false);
  }, [narrationPhase, readAloud]);

  useEffect(() => {
    if (!playing || !panel) return;
    if (readAloud && narrationPhase !== 'complete' && narrationPhase !== 'unavailable') return;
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
  }, [cursor, narrationPhase, panel, panels.length, playing, readAloud, round]);

  function goTo(index: number) {
    if (index < 0 || index >= panels.length || index === cursor) return;
    remaining.current = null;
    reset();
    if (playing && readAloud) read(`${round}:${index}`, panels[index].caption, true);
    setStep(index);
    setEnded(false);
  }

  function replay() {
    reset();
    if (readAloud) read(`${round + 1}:0`, panels[0].caption, true);
    setStep(0);
    setRound(value => value + 1);
    setEnded(false);
    setPlaying(true);
  }

  function togglePlayback() {
    if (ended) {
      replay();
    } else if (playing) {
      pause();
      setPlaying(false);
    } else {
      if (readAloud) read(panelKey, panel.caption, true);
      setPlaying(true);
    }
  }

  function toggleNarration() {
    if (readAloud) reset();
    else if (playing) read(panelKey, panel.caption, true);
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
    <div className="story-animation-stage" key={`${round}:${panel.partIndex}`} data-playing={playing} data-action={panel.moving ? 'travel' : 'rest'}>
      <Scenery source={panel.background} key={panel.background} />
      <span className="story-animation-vignette" aria-hidden="true" />
      <span className="story-animation-scene"><Clapperboard size={15} aria-hidden="true" /> {stageName}</span>
      <div className="story-animation-figures">
        {panel.props.map((asset, index) => <StageProp key={asset.id} asset={asset} left={index === 0 ? 12 : 88} />)}
        {panel.cast.map((actor, index) => <StageCharacter key={actor.id} actor={actor} left={actorPositions[panel.cast.length - 1][index]} />)}
      </div>
    </div>
    <div className="story-animation-caption" aria-live={readAloud && narrationPhase === 'reading' ? 'off' : 'polite'} aria-atomic="true"><p>{panel.caption}</p></div>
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
      <span className="story-animation-count">Scene {panel.sceneNumber} of {parts.length}</span>
    </div>
    {readAloud && narrationPhase === 'needs-play' && <p className="story-animation-audio-status" role="status">Press Play to hear the story.</p>}
    {readAloud && narrationPhase === 'unavailable' && <p className="story-animation-audio-status" role="status">Read aloud is unavailable on this device. You can follow the captions.</p>}
  </div>;
}
