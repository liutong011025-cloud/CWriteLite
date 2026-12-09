'use client';

import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { Story } from '@/lib/types';
import { isDrama } from '@/lib/drama';
import { LibraryProgressBoard, LibraryProgressDetails, readWritingProgress } from './library-writing-progress';
import './my-library.css';

type Props = { stories: Story[]; mapState?: unknown; onHome:()=>void; onWritingMap:()=>void; onLumina:()=>void; onOpenStory:(story:Story)=>void; onLogout?:()=>void };

export default function MyLibrary({ stories, mapState, onHome, onWritingMap, onLumina, onOpenStory, onLogout }:Props) {
  const [kind,setKind] = useState<'story'|'drama'>('story');
  const [dimension,setDimension] = useState(0);
  const [panel,setPanel] = useState<'writing'|'progress'|null>(null);
  const [muted,setMuted] = useState(true);
  const audio = useRef<HTMLAudioElement | null>(null);
  const mutedRef = useRef(true);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const player=new Audio('/yoshiyuki_tatsuya-pixel-hearts-foreverwav-427383.mp3');
    player.loop=true;player.volume=.3;audio.current=player;
    let initiallyMuted=false;try{initiallyMuted=localStorage.getItem('cwrite-home-muted')==='true'}catch{}
    mutedRef.current=initiallyMuted;setMuted(initiallyMuted);
    const play=()=>{if(!mutedRef.current)void player.play().catch(()=>{})};
    play();window.addEventListener('pointerdown',play,{once:true});window.addEventListener('keydown',play,{once:true});
    return()=>{window.removeEventListener('pointerdown',play);window.removeEventListener('keydown',play);player.pause();audio.current=null};
  },[]);
  const toggleMusic=()=>{const next=!muted;mutedRef.current=next;setMuted(next);try{localStorage.setItem('cwrite-home-muted',String(next))}catch{} if(next)audio.current?.pause();else void audio.current?.play().catch(()=>{})};
  useEffect(() => {
    if (!panel) return;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButton.current?.focus();
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setPanel(null); };
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('keydown', close);
      if (trigger?.isConnected) trigger.focus();
    };
  }, [panel]);
  const progress = readWritingProgress(mapState, stories);
  const works = stories.filter(s => isDrama(s) === (kind === 'drama')).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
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
    {panel && <div className="my-library-overlay" onClick={()=>setPanel(null)}><section className="my-library-dialog" role="dialog" aria-modal="true" aria-labelledby="library-dialog-title" onClick={e=>e.stopPropagation()}>
      <button ref={closeButton} type="button" className="my-library-close" onClick={()=>setPanel(null)} aria-label="Close">×</button>
      {panel==='writing' ? <><h2 id="library-dialog-title">My Writing</h2><div className="my-library-tabs" role="group" aria-label="Writing type">{(['story','drama'] as const).map(k=><button key={k} aria-pressed={kind===k} onClick={()=>setKind(k)}>{k==='story'?'Story':'Drama'}</button>)}</div>
        {works.length ? <div className="my-library-shelf">{works.map(s=><button className="my-library-book" key={s.id} onClick={()=>onOpenStory(s)}><strong>{s.title || 'Untitled'}</strong><small>{s.status==='draft'?'Continue draft':'Open writing'} →</small></button>)}</div> : <p>Your {kind} writing will appear here. Start a new adventure to fill your shelf!</p>}
      </> : <LibraryProgressDetails progress={progress} dimension={dimension} onDimension={setDimension} onOpenStory={onOpenStory} />}
    </section></div>}
  </div>;
}
