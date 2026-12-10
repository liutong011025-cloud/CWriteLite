'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Clapperboard, Volume2, VolumeX } from 'lucide-react';
import type { Story } from '@/lib/types';
import { isDrama } from '@/lib/drama';
import { LibraryProgressBoard, LibraryProgressDetails, readWritingProgress } from './library-writing-progress';
import StoryTheaterPanel from './story-theater';
import './my-library.css';

type Props = { stories: Story[]; mapState?: unknown; onHome:()=>void; onWritingMap:()=>void; onLumina:()=>void; onOpenStory:(story:Story)=>void; onLogout?:()=>void };
type LibraryFilm = { storyId: string; ready: boolean };

export default function MyLibrary({ stories, mapState, onHome, onWritingMap, onLumina, onOpenStory, onLogout }:Props) {
  const [kind,setKind] = useState<'story'|'drama'>('story');
  const [dimension,setDimension] = useState(0);
  const [panel,setPanel] = useState<'writing'|'progress'|null>(null);
  const [films, setFilms] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const [filmStoryId, setFilmStoryId] = useState<string | null>(null);
  const [muted,setMuted] = useState(true);
  const audio = useRef<HTMLAudioElement | null>(null);
  const mutedRef = useRef(true);
  const filmOpen = useRef(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const filmBackButton = useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const player=new Audio('/yoshiyuki_tatsuya-pixel-hearts-foreverwav-427383.mp3');
    player.loop=true;player.volume=.3;audio.current=player;
    let initiallyMuted=false;try{initiallyMuted=localStorage.getItem('cwrite-home-muted')==='true'}catch{}
    mutedRef.current=initiallyMuted;setMuted(initiallyMuted);
    const play=()=>{if(!mutedRef.current&&!filmOpen.current)void player.play().catch(()=>{})};
    play();window.addEventListener('pointerdown',play,{once:true});window.addEventListener('keydown',play,{once:true});
    return()=>{window.removeEventListener('pointerdown',play);window.removeEventListener('keydown',play);player.pause();audio.current=null};
  },[]);
  const toggleMusic=()=>{const next=!muted;mutedRef.current=next;setMuted(next);try{localStorage.setItem('cwrite-home-muted',String(next))}catch{} if(next)audio.current?.pause();else if(!filmOpen.current)void audio.current?.play().catch(()=>{})};
  const closePanel = useCallback(() => { setFilmStoryId(null); setPanel(null); }, []);
  useEffect(() => {
    if (!panel) return;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButton.current?.focus();
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') closePanel(); };
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('keydown', close);
      if (trigger?.isConnected) trigger.focus();
    };
  }, [closePanel, panel]);
  useEffect(() => {
    if (panel !== 'writing' || kind !== 'story' || filmStoryId) return;
    const request = new AbortController();
    void fetch('/api/story-theater/library', { signal: request.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) return;
        const { films }: { films: LibraryFilm[] } = await response.json();
        if (!request.signal.aborted) setFilms(new Map(films.map(film => [film.storyId, film.ready])));
      })
      .catch(() => {});
    return () => request.abort();
  }, [panel, kind, filmStoryId]);
  useEffect(() => {
    const open = Boolean(filmStoryId);
    if (open === filmOpen.current) return;
    filmOpen.current = open;
    if (open) {
      audio.current?.pause();
      filmBackButton.current?.focus();
    } else {
      if (!mutedRef.current) void audio.current?.play().catch(() => {});
      if (panel === 'writing') closeButton.current?.focus();
    }
  }, [filmStoryId, panel]);
  const progress = readWritingProgress(mapState, stories);
  const works = stories.filter(s => isDrama(s) === (kind === 'drama')).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
  const filmStory = works.find(story => story.id === filmStoryId);
  const openWriting = (type:'story'|'drama')=>{setKind(type);setPanel('writing')};
  const openProgress = (index = 0) => { setDimension(index); setPanel('progress'); };
  return <div className="my-library" aria-label="My Bookshelf">
    <div className="my-library-image-frame">
      <img className="my-library-image" src="/my-library-new.webp" alt="A welcoming library with Cagent reading, a door to LuminAI Library and a shelf of books." />
      <button type="button" className="my-library-sound" onClick={toggleMusic} aria-label={muted?'Turn music on':'Turn music off'} title={muted?'Turn music on':'Turn music off'}>{muted?<VolumeX/>:<Volume2/>}</button>
      <button type="button" className="my-library-hotspot my-library-home-hit" onClick={onHome} aria-label="Home" />
      <button type="button" className="my-library-hotspot my-library-lumina-hit" onClick={onLumina} aria-label="Go to LuminAI Library" />
      <button type="button" className="my-library-hotspot my-library-map-hit" onClick={onWritingMap} aria-label="Open my writing map" />
      <button type="button" className="my-library-hotspot my-library-story-hit" onClick={()=>openWriting('story')} aria-label="Show my stories" />
      <button type="button" className="my-library-hotspot my-library-drama-hit" onClick={()=>openWriting('drama')} aria-label="Show my drama writing" />
      <button type="button" className="my-library-hotspot my-library-books-hit" onClick={()=>openWriting('story')} aria-label="Open my writing" />
      <LibraryProgressBoard progress={progress} onOpen={openProgress} />
    </div>
    <nav className="my-library-mobile-actions" aria-label="Library navigation"><button onClick={onHome}>Home</button><button onClick={onLumina}>Go to LuminAI Library</button><button onClick={onWritingMap}>Writing Map</button><button onClick={()=>openWriting('story')}>My Writing</button><button onClick={()=>openProgress()}>Writing Progress</button><button onClick={toggleMusic}>{muted?'Turn music on':'Turn music off'}</button>{onLogout&&<button onClick={onLogout}>Sign out</button>}</nav>
    {panel && <div className="my-library-overlay" onClick={closePanel}><section className="my-library-dialog" role="dialog" aria-modal="true" aria-labelledby="library-dialog-title" onClick={e=>e.stopPropagation()}>
      <button ref={closeButton} type="button" className="my-library-close" onClick={closePanel} aria-label="Close">×</button>
      {panel==='writing' ? filmStory ? <>
        <button ref={filmBackButton} type="button" className="my-library-film-back" onClick={() => setFilmStoryId(null)}><ArrowLeft size={16} /> My Writing</button>
        <h2 id="library-dialog-title">{filmStory.title || 'Untitled'}</h2>
        <StoryTheaterPanel key={filmStory.id} storyId={filmStory.id} canGenerate={false} />
      </> : <><h2 id="library-dialog-title">My Writing</h2><div className="my-library-tabs" role="group" aria-label="Writing type">{(['story','drama'] as const).map(k=><button key={k} aria-pressed={kind===k} onClick={()=>setKind(k)}>{k==='story'?'Story':'Drama'}</button>)}</div>
        {works.length ? <div className="my-library-shelf">{works.map(s => {
          const ready = kind === 'story' ? films.get(s.id) : undefined;
          const filmLabel = ready ? 'Watch film' : 'Check film';
          return <div className="my-library-book-row" key={s.id}>
            <button type="button" className="my-library-book" onClick={() => onOpenStory(s)}>
              <strong>{s.title || 'Untitled'}</strong><small>{s.status === 'draft' ? 'Continue draft' : 'Open writing'} →</small>
            </button>
            {ready !== undefined && <button type="button" className="my-library-film-action" aria-label={`${filmLabel} for ${s.title || 'Untitled'}`} onClick={() => setFilmStoryId(s.id)}>
              <Clapperboard size={17} /> {filmLabel}
            </button>}
          </div>;
        })}</div> : <p>Your {kind} writing will appear here. Start a new adventure to fill your shelf!</p>}
      </> : <LibraryProgressDetails progress={progress} dimension={dimension} onDimension={setDimension} onOpenStory={onOpenStory} />}
    </section></div>}
  </div>;
}
