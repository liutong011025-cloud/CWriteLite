'use client';

import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  Clapperboard,
  Download,
  Pause,
  Play,
  RotateCcw,
  UserRound,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  FALLBACK_BACKGROUND,
  buildCanonicalPanels,
  buildPerformanceTimeline,
  computeStoryPerformanceHash,
  isPlayablePerformanceStory,
  validatePerformanceTimeline,
  type CanonicalActor,
  type CanonicalProp,
  type PerformanceCue,
  type PerformanceStoryInput,
  type PerformanceTimeline,
} from '@/lib/story-performance';
import {
  exportTimelineVideo,
  probeVideoExportSupport,
  triggerBlobDownload,
} from '@/lib/story-video-export';
import { STAGES, type Character, type StoryCanvas } from '@/lib/types';
import { TheatreStage, useStoryScore } from './theatre-stage';
import { useStoryNarration } from './use-story-narration';
import './story-animation.css';

export type AnimatedStory = PerformanceStoryInput & {
  id?: string;
  title?: string;
  sections?: unknown;
  content?: string | null;
  canvas?: Partial<Pick<StoryCanvas, 'nodes' | 'adventureTopic' | 'writingType' | 'drama'>> | null;
  characterSnapshots?: ReadonlyArray<Pick<Character, 'id' | 'name' | 'imageUrl' | 'spriteUrl'>>;
};

type PlaybackPanel = {
  cueId: string;
  bookend: boolean;
  caption: string;
  voice: number;
  emotion: PerformanceCue['emotion'];
  sceneNumber: number;
  partIndex: number;
  sceneName: string;
  background: string;
  duration: number;
  cast: CanonicalActor[];
  props: CanonicalProp[];
  moving: boolean;
};

export function isPlayableStory(story: AnimatedStory): boolean {
  return isPlayablePerformanceStory(story);
}

function Scenery({ source }: { source: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <img
      className="story-animation-scenery"
      src={failed ? FALLBACK_BACKGROUND : source}
      alt=""
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
}

function StageCharacter({ actor }: { actor: CanonicalActor }) {
  const [failed, setFailed] = useState<string[]>([]);
  const sprite = actor.sprite && !failed.includes(actor.sprite) ? actor.sprite : undefined;
  const portrait = actor.portrait && !failed.includes(actor.portrait) ? actor.portrait : undefined;
  const source = sprite || portrait || (actor.cutout && !failed.includes(actor.cutout) ? actor.cutout : undefined);
  return (
    <figure className="story-animation-actor" style={{ left: `${actor.x}%` }}>
      <div className={`story-animation-character${sprite ? ' story-animation-sprite' : ''}`}>
        {source ? (
          <img
            src={source}
            alt=""
            draggable={false}
            style={actor.flipped ? { transform: 'scaleX(-1)' } : undefined}
            onError={() => setFailed((items) => [...items, source])}
          />
        ) : (
          <UserRound aria-hidden="true" />
        )}
      </div>
      <figcaption>{actor.label}</figcaption>
    </figure>
  );
}

function StageProp({ asset, left }: { asset: CanonicalProp; left: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <figure className="story-animation-prop" style={{ left: `${left}%` }}>
      <div className="story-animation-object">
        {asset.source && !failed ? (
          <img src={asset.source} alt="" draggable={false} onError={() => setFailed(true)} />
        ) : (
          <Boxes aria-hidden="true" />
        )}
      </div>
      <figcaption>{asset.label || 'Story prop'}</figcaption>
    </figure>
  );
}

export default function StoryAnimation({
  story,
  author = '',
  autoPlay = false,
  children,
}: {
  author?: string;
  story: AnimatedStory;
  autoPlay?: boolean;
  children?: React.ReactNode;
}) {
  const canonicalPanels = useMemo(() => buildCanonicalPanels(story), [story]);
  const localHash = useMemo(() => computeStoryPerformanceHash(story), [story]);
  const fallbackTimeline = useMemo(
    () =>
      canonicalPanels.length
        ? buildPerformanceTimeline({
            story,
            panels: canonicalPanels,
            source: 'fallback',
            inputHash: localHash,
            author,
          })
        : null,
    [story, canonicalPanels, localHash, author],
  );

  const [persistedTimeline, setPersistedTimeline] = useState<PerformanceTimeline | null>(null);
  const [cloudEnabled, setCloudEnabled] = useState(true);
  const [notice, setNotice] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState('');
  const exportAbortRef = useRef<AbortController | null>(null);

  const activeTimeline = persistedTimeline ?? fallbackTimeline;

  // Auto-load and poll persisted StoryPerformance on mount (finish, my-library, teacher-work-review).
  useEffect(() => {
    const storyId = story.id?.trim();
    if (!storyId || !canonicalPanels.length) {
      setPersistedTimeline(null);
      return;
    }

    let cancelled = false;
    let pollTimer: number | undefined;
    let attempts = 0;
    const maxAttempts = 20;

    async function loadPerformance() {
      if (cancelled || !storyId) return;
      try {
        const res = await fetch(
          `/api/story-theater/direct?storyId=${encodeURIComponent(storyId)}`,
          {
            method: 'GET',
            cache: 'no-store',
          },
        );
        if (cancelled) return;

        if (res.status === 202) {
          attempts += 1;
          if (attempts < maxAttempts) {
            const retryAfterSec = Number(res.headers.get('Retry-After') || '2');
            const delayMs = Math.min(6000, Math.max(1000, (Number.isFinite(retryAfterSec) ? retryAfterSec : 2) * 1000));
            pollTimer = window.setTimeout(() => void loadPerformance(), delayMs);
          }
          return;
        }

        if (!res.ok) {
          return;
        }

        const payload = (await res.json().catch(() => null)) as {
          timeline?: unknown;
        } | null;
        if (cancelled || !payload) return;

        const valid = validatePerformanceTimeline(payload.timeline);
        if (valid) {
          const normalized: PerformanceTimeline = author && !valid.author ? { ...valid, author } : valid;
          setPersistedTimeline(normalized);
        }
      } catch {
        return;
      }
    }

    setPersistedTimeline(null);
    void loadPerformance();

    return () => {
      cancelled = true;
      if (pollTimer !== undefined) window.clearTimeout(pollTimer);
    };
  }, [story.id, localHash, canonicalPanels.length, author]);

  const panels: PlaybackPanel[] = useMemo(() => {
    if (!activeTimeline || !activeTimeline.cues.length) return [];
    const sceneById = new Map(activeTimeline.scenes.map((scene) => [scene.id, scene]));
    const cuePanels: PlaybackPanel[] = activeTimeline.cues.map((cue, index) => {
      const scene = sceneById.get(cue.sceneId) ?? activeTimeline.scenes[0];
      const canonical = canonicalPanels[index];
      const cast: CanonicalActor[] = scene
        ? scene.actors.map((a) => ({
            id: a.id,
            label: a.name,
            cutout: a.cutout,
            x: a.x,
            y: a.y,
            scale: a.scale,
            flipped: a.flipped,
            slotIndex: a.slotIndex,
            isDramaLayout: a.isDramaLayout,
          }))
        : canonical?.cast ?? [];
      return {
        cueId: cue.id,
        bookend: false,
        caption: cue.caption,
        voice: cue.voice,
        emotion: cue.emotion,
        sceneNumber: scene?.sceneNumber ?? 1,
        partIndex: scene?.partIndex ?? 0,
        sceneName: scene?.name ?? `Scene ${index + 1}`,
        background: scene?.bg ?? FALLBACK_BACKGROUND,
        duration: cue.durationMs,
        cast,
        props: canonical?.props ?? [],
        moving: cue.motion !== 'none',
      };
    });

    const first = cuePanels[0];
    const last = cuePanels[cuePanels.length - 1];
    return [
      {
        ...first,
        cueId: 'title',
        bookend: true,
        caption: activeTimeline.title || 'Untitled Story',
        duration: Math.round((activeTimeline.titleAct.end - activeTimeline.titleAct.start) * 1000),
      },
      ...cuePanels,
      {
        ...last,
        cueId: 'credits',
        bookend: true,
        caption: 'The End',
        duration: Math.round((activeTimeline.creditsAct.end - activeTimeline.creditsAct.start) * 1000),
      },
    ];
  }, [activeTimeline, canonicalPanels]);

  const totalSceneCount = activeTimeline?.scenes.length ?? 0;

  // Cache voice audio blobs & elements by cue key
  const voiceBlobs = useMemo(() => new Map<string, Promise<Blob | null>>(), [activeTimeline]);
  const clips = useMemo(() => new Map<string, Promise<HTMLAudioElement | null>>(), [activeTimeline]);

  useEffect(
    () => () => {
      for (const item of clips.values()) {
        void item.then((audio) => {
          if (audio) {
            audio.pause();
            URL.revokeObjectURL(audio.src);
          }
        });
      }
    },
    [clips],
  );

  useEffect(
    () => () => {
      exportAbortRef.current?.abort();
    },
    [],
  );

  const fetchVoiceBlobForCue = useCallback(
    (cue: Pick<PerformanceCue, 'id' | 'caption' | 'voice' | 'emotion'>): Promise<Blob | null> => {
      const cacheKey = `${cue.id}:${cue.voice}:${cue.emotion}`;
      if (!voiceBlobs.has(cacheKey)) {
        voiceBlobs.set(
          cacheKey,
          fetch('/api/story-theater/direct', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: AbortSignal.timeout(28_000),
            body: JSON.stringify({
              kind: 'voice',
              text: cue.caption,
              voice: cue.voice || 0,
              emotion: cue.emotion || 'neutral',
            }),
          })
            .then(async (res) => {
              if (!res.ok || !res.headers.get('content-type')?.startsWith('audio/')) {
                throw new Error('Voice unavailable');
              }
              return await res.blob();
            })
            .catch(() => null),
        );
      }
      return voiceBlobs.get(cacheKey)!;
    },
    [voiceBlobs],
  );

  const cloud = useCallback(
    (key: string) => {
      const cueIdx = Number(key.split(':')[1]) - 1;
      const cue = activeTimeline?.cues[cueIdx];
      if (!cue) return Promise.resolve(null);
      const clipKey = cue.id;
      if (!clips.has(clipKey)) {
        clips.set(
          clipKey,
          fetchVoiceBlobForCue(cue).then((blob) => {
            if (!blob) return null;
            return new Audio(URL.createObjectURL(blob));
          }),
        );
      }
      return clips.get(clipKey)!;
    },
    [activeTimeline, clips, fetchVoiceBlobForCue],
  );

  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  const onError = useCallback(() => {
    setFailed(true);
    setReady(true);
  }, []);

  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [round, setRound] = useState(0);
  const [readAloud, setReadAloud] = useState(true);
  const [format, setFormat] = useState('video');
  const [music, setMusic] = useState(true);

  const { state: narration, read, pause, reset } = useStoryNarration(cloudEnabled ? cloud : undefined);
  const remaining = useRef<{ panel: PlaybackPanel; round: number; milliseconds: number } | null>(null);
  const cursor = Math.min(step, Math.max(0, panels.length - 1));
  const panel = panels[cursor];
  useStoryScore(playing && ready && readAloud && music && !exporting, cursor, activeTimeline);
  const panelKey = `${round}:${cursor}`;
  const narrationPhase = narration?.key === panelKey ? narration.phase : undefined;

  useEffect(() => {
    const support = probeVideoExportSupport();
    setFormat(support.supported ? support.format.label : 'video');
    if (autoPlay && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPlaying(true);
    }
  }, [autoPlay]);

  useEffect(() => {
    if (ready && readAloud && playing && !exporting && panel && !panel.bookend) {
      read(panelKey, panel.caption, false, panel.voice);
    }
  }, [panel, panelKey, playing, exporting, read, readAloud, ready]);

  useEffect(() => {
    if (readAloud && narrationPhase === 'needs-play') setPlaying(false);
  }, [narrationPhase, readAloud]);

  useEffect(() => {
    if (!ready || !playing || exporting || !panel) return;
    if (!panel.bookend && readAloud && narrationPhase !== 'complete' && narrationPhase !== 'unavailable') {
      return;
    }
    const position = remaining.current;
    const matchesPanel = position?.panel === panel && position.round === round;
    const milliseconds = matchesPanel
      ? position.milliseconds
      : readAloud && narrationPhase === 'complete'
        ? 800
        : panel.duration;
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
      if (!elapsed) {
        remaining.current = {
          panel,
          round,
          milliseconds: Math.max(0, milliseconds - (performance.now() - start)),
        };
      }
    };
  }, [cursor, narrationPhase, panel, panels.length, playing, exporting, readAloud, round, ready]);

  useEffect(() => {
    if (cloudEnabled && playing && !exporting && readAloud && activeTimeline && cursor < activeTimeline.cues.length) {
      void cloud(`${round}:${cursor + 1}`);
    }
  }, [cloudEnabled, playing, exporting, readAloud, cursor, round, cloud, activeTimeline]);

  function goTo(index: number) {
    if (index < 0 || index >= panels.length || index === cursor) return;
    remaining.current = null;
    reset();
    if (ready && playing && readAloud && !panels[index].bookend) {
      read(`${round}:${index}`, panels[index].caption, true, panels[index].voice);
    }
    setStep(index);
    setEnded(false);
  }

  function replay() {
    for (const clip of clips.values()) {
      void clip.then((audio) => {
        if (audio) audio.currentTime = 0;
      });
    }
    reset();
    remaining.current = null;
    setStep(0);
    setRound((value) => value + 1);
    setEnded(false);
    setPlaying(true);
  }

  function togglePlayback() {
    setNotice('');
    if (ended) {
      replay();
    } else if (playing) {
      pause();
      setPlaying(false);
    } else {
      if (ready && readAloud && panel && !panel.bookend) {
        read(panelKey, panel.caption, true, panel.voice);
      }
      setPlaying(true);
    }
  }

  function toggleSound() {
    if (readAloud) reset();
    else if (ready && playing && panel && !panel.bookend) {
      read(panelKey, panel.caption, true, panel.voice);
    }
    setReadAloud(!readAloud);
  }

  async function downloadVideo() {
    if (!activeTimeline || exporting) return;
    const probe = probeVideoExportSupport();
    if (!probe.supported) {
      setNotice(probe.reason);
      return;
    }

    pause();
    setPlaying(false);
    setNotice('');
    setExporting(true);
    setExportStatus(`Preparing ${probe.format.label}…`);

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const result = await exportTimelineVideo({
        timeline: activeTimeline,
        includeMusic: readAloud && music,
        includeVoice: readAloud,
        fetchVoiceBlob: cloudEnabled && readAloud ? fetchVoiceBlobForCue : undefined,
        signal: controller.signal,
        onProgress: (_pct, phase) => setExportStatus(phase),
      });
      triggerBlobDownload(result.blob, result.filename);
      setNotice(`Downloaded ${result.filename}`);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setNotice('Video download cancelled.');
      } else {
        setNotice(error instanceof Error ? error.message : 'Could not export video in this browser.');
      }
    } finally {
      exportAbortRef.current = null;
      setExporting(false);
      setExportStatus('');
    }
  }

  function cancelExport() {
    exportAbortRef.current?.abort();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (exporting) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    goTo(cursor + (event.key === 'ArrowRight' ? 1 : -1));
  }

  if (!panel || !activeTimeline) return null;
  const stageName = panel.sceneName || STAGES[panel.partIndex] || `Scene ${panel.sceneNumber}`;

  return (
    <div className="story-animation" role="region" aria-label="Animated story" onKeyDown={onKeyDown}>
      <div className="story-animation-stage" data-playing={playing} data-action={panel.moving ? 'travel' : 'rest'}>
        {!failed ? (
          <TheatreStage
            key={`${activeTimeline.inputHash}-${activeTimeline.source}`}
            timeline={activeTimeline}
            playing={playing && !exporting}
            cursor={cursor}
            round={round}
            onReady={onReady}
            onError={onError}
          />
        ) : (
          <>
            <Scenery source={panel.background} key={panel.background} />
            <span className="story-animation-vignette" aria-hidden="true" />
            <span className="story-animation-scene">
              <Clapperboard size={15} aria-hidden="true" /> {stageName}
            </span>
            <div className="story-animation-figures">
              {panel.props.map((asset, index) => (
                <StageProp key={asset.id} asset={asset} left={index === 0 ? 12 : 88} />
              ))}
              {panel.cast.map((actor) => (
                <StageCharacter key={actor.id} actor={actor} />
              ))}
            </div>
          </>
        )}
        {!playing && !ended && !exporting && (
          <button type="button" className="story-center-play" onClick={togglePlayback}>
            <Play size={28} fill="currentColor" aria-hidden="true" /> Play
          </button>
        )}
      </div>
      <div
        className={failed ? 'story-animation-caption' : 'sr-only'}
        aria-live={readAloud && narrationPhase === 'reading' ? 'off' : 'polite'}
        aria-atomic="true"
      >
        <p>{panel.caption}</p>
      </div>
      <div className="story-animation-controls">
        <button type="button" className="story-animation-play" disabled={exporting} onClick={togglePlayback}>
          {playing ? (
            <Pause size={18} aria-hidden="true" />
          ) : ended ? (
            <RotateCcw size={18} aria-hidden="true" />
          ) : (
            <Play size={18} aria-hidden="true" />
          )}
          {playing ? 'Pause' : ended ? 'Replay' : 'Play'}
        </button>
        <button type="button" aria-pressed={readAloud} aria-label="Sound" disabled={exporting} onClick={toggleSound}>
          {readAloud ? <Volume2 size={18} /> : <VolumeX size={18} />}
          {readAloud ? 'Sound on' : 'Sound off'}
        </button>
        {exporting ? (
          <button type="button" onClick={cancelExport}><X size={16} /> Cancel</button>
        ) : (
          <button type="button" className="story-animation-export" disabled={!ready} onClick={() => void downloadVideo()}>
            <Download size={17} /> Download {format}
          </button>
        )}
        <details className="story-more" onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
        }} onKeyDown={event => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            event.currentTarget.open = false;
            event.currentTarget.querySelector('summary')?.focus();
          }
        }}>
          <summary>More</summary>
          <div className="story-options">
            <button type="button" disabled={!cursor || exporting} onClick={() => goTo(cursor - 1)}>
              <ArrowLeft size={16} /> Previous
            </button>
            <button type="button" disabled={cursor === panels.length - 1 || exporting} onClick={() => goTo(cursor + 1)}>
              Next <ArrowRight size={16} />
            </button>
            <button type="button" aria-pressed={cloudEnabled} disabled={exporting} onClick={() => {
              reset();
              setCloudEnabled(value => !value);
              setNotice('');
            }}>
              {cloudEnabled ? 'Voice: expressive' : 'Voice: device'}
            </button>
            <button type="button" aria-pressed={music} disabled={exporting} onClick={() => setMusic(value => !value)}>
              {music ? 'Music on' : 'Music off'}
            </button>
            {children}
          </div>
        </details>
      </div>
      <div className="story-animation-audio-status" role="status">
        {exportStatus || (!ready ? 'Preparing your video…'
          : readAloud && narrationPhase === 'needs-play' ? 'Press Play to hear the story.'
          : notice || (readAloud && narrationPhase === 'unavailable' ? 'Voice unavailable. Follow the captions.'
          : panel.bookend ? (cursor ? 'Credits' : 'Opening')
          : `Scene ${panel.sceneNumber} of ${Math.max(1, totalSceneCount)}`))}
      </div>
    </div>
  );
}
