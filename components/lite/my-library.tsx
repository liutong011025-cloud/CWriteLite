'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Clapperboard, Volume2, VolumeX } from 'lucide-react';
import type { Story } from '@/lib/types';
import { isDrama } from '@/lib/drama';
import { LibraryProgressBoard, LibraryProgressDetails, readWritingProgress } from './library-writing-progress';
import StoryAnimation, { isPlayableStory } from './story-animation';
import './my-library.css';

type Props = { author?: string; stories: Story[]; mapState?: unknown; onHome:()=>void; onWritingMap:()=>void; onLumina:()=>void; onOpenStory:(story:Story)=>void; onLogout?:()=>void };

export default function MyLibrary({ author, stories, mapState, onHome, onWritingMap, onLumina, onOpenStory, onLogout }:Props) {
  const [kind,setKind] = useState<'story'|'drama'>('story');
  const [dimension,setDimension] = useState(0);
  const [panel,setPanel] = useState<'writing'|'progress'|null>(null);
  const [animationStoryId, setAnimationStoryId] = useState<string | null>(null);
  const [muted,setMuted] = useState(true);
  const audio = useRef<HTMLAudioElement | null>(null);
  const mutedRef = useRef(true);
  const animationOpen = useRef(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const animationBackButton = useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const player=new Audio('/yoshiyuki_tatsuya-pixel-hearts-foreverwav-427383.mp3');
    player.loop=true;player.volume=.3;audio.current=player;
    let initiallyMuted=false;try{initiallyMuted=localStorage.getItem('cwrite-home-muted')==='true'}catch{}
    mutedRef.current=initiallyMuted;setMuted(initiallyMuted);
    const play=()=>{if(!mutedRef.current&&!animationOpen.current)void player.play().catch(()=>{})};
    play();window.addEventListener('pointerdown',play,{once:true});window.addEventListener('keydown',play,{once:true});
    return()=>{window.removeEventListener('pointerdown',play);window.removeEventListener('keydown',play);player.pause();audio.current=null};
  },[]);
  const toggleMusic=()=>{const next=!muted;mutedRef.current=next;setMuted(next);try{localStorage.setItem('cwrite-home-muted',String(next))}catch{} if(next)audio.current?.pause();else if(!animationOpen.current)void audio.current?.play().catch(()=>{})};
  const closePanel = useCallback(() => { setAnimationStoryId(null); setPanel(null); }, []);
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
    const open = Boolean(animationStoryId);
    if (open === animationOpen.current) return;
    animationOpen.current = open;
    if (open) {
      audio.current?.pause();
      animationBackButton.current?.focus();
    } else {
      if (!mutedRef.current) void audio.current?.play().catch(() => {});
      if (panel === 'writing') closeButton.current?.focus();
    }
  }, [animationStoryId, panel]);
  const progress = readWritingProgress(mapState, stories);
  const works = stories.filter(s => isDrama(s) === (kind === 'drama')).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
  const animationStory = works.find(story => story.id === animationStoryId);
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
    {panel && <div className="my-library-overlay" onClick={closePanel}><section className="my-library-dialog" data-story-animation={Boolean(animationStory)} role="dialog" aria-modal="true" aria-labelledby="library-dialog-title" onClick={e=>e.stopPropagation()}>
      <button ref={closeButton} type="button" className="my-library-close" onClick={closePanel} aria-label="Close">×</button>
      {panel==='writing' ? animationStory ? <>
        <button ref={animationBackButton} type="button" className="my-library-animation-back" onClick={() => setAnimationStoryId(null)}><ArrowLeft size={16} aria-hidden="true" /> My Writing</button>
        <h2 id="library-dialog-title">{animationStory.title || 'Untitled'}</h2>
        <StoryAnimation author={author} key={animationStory.id} story={animationStory} autoPlay />
      </> : <><h2 id="library-dialog-title">My Writing</h2><div className="my-library-tabs" role="group" aria-label="Writing type">{(['story','drama'] as const).map(k=><button key={k} aria-pressed={kind===k} onClick={()=>setKind(k)}>{k==='story'?'Story':'Drama'}</button>)}</div>
        {works.length ? <div className="my-library-shelf">{works.map(s => {
          const playable = kind === 'story' && (s.status === 'published' || s.stage === 'finish') && isPlayableStory(s);
          return <div className="my-library-book-row" key={s.id}>
            <button type="button" className="my-library-book" onClick={() => onOpenStory(s)}>
              <strong>{s.title || 'Untitled'}</strong><small>{s.status === 'draft' ? 'Continue draft' : 'Open writing'} →</small>
            </button>
            {playable && <button type="button" className="my-library-animation-action" aria-label={`Play animation: ${s.title || 'Untitled'}`} onClick={() => setAnimationStoryId(s.id)}>
              <Clapperboard size={17} aria-hidden="true" /> Play animation
            </button>}
          </div>;
        })}</div> : <p>Your {kind} writing will appear here. Start a new adventure to fill your shelf!</p>}
      </> : <LibraryProgressDetails progress={progress} dimension={dimension} onDimension={setDimension} onOpenStory={onOpenStory} />}
    </section></div>}
  </div>;
}
