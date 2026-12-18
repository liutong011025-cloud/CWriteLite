'use client';
import { Modal } from './common';
import { isDrama } from '@/lib/drama';
import { useEffect, useRef, useState } from 'react';
import { useVillageLanguage } from '@/hooks/use-village-language';
import { ADVENTURE_TOPICS, adventureTopic, type AdventureTopicId } from '@/lib/adventure-topics';
import type { Story } from '@/lib/types';
import { ADVENTURE_PROGRESS_DIMENSIONS, type AdventureRating } from '@/lib/adventure-progress';
import AdventureWorks from './adventure-works';
import { AdventureChat } from './adventure-chat';

const studioGuide = {
  en: {
    title: 'Ready to write?',
    steps: ['Pick a topic sign on the map.', 'Choose Story or Drama.', 'Look for ideas, then start writing.'],
  },
  'zh-Hant': {
    title: '準備好寫作了嗎？',
    steps: ['在地圖上選擇一個主題。', '選擇故事或劇本。', '探索靈感，然後開始寫作。'],
  },
};

async function rateAdventure(storyId: string): Promise<AdventureRating> {
  const response = await fetch('/api/adventure-feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storyId }),
  });
  if (!response.ok) throw new Error('Adventure feedback is unavailable.');
  const result = await response.json();
  if (!Array.isArray(result.scores) || result.scores.length !== ADVENTURE_PROGRESS_DIMENSIONS.length ||
      result.scores.some((score: unknown) => !Number.isInteger(score) || Number(score) < 1 || Number(score) > 5) ||
      typeof result.comment !== 'string') throw new Error('Invalid adventure feedback.');
  return result;
}
function BirdFlock({variant}:{variant:string}) {
  return <span className={`adventure-bird-sprite ${variant}`} aria-hidden="true"><svg viewBox="0 0 100 42"><g transform="translate(12 5)"><path className="bird-wing-left" d="M20 14Q11 2 1 5Q8 7 15 16Z"/><path className="bird-wing-right" d="M20 14Q28 2 39 6Q31 7 25 16Z"/><ellipse cx="20" cy="16" rx="4" ry="3"/></g><g transform="translate(52 19) scale(.65)"><path className="bird-wing-left" d="M20 14Q11 2 1 5Q8 7 15 16Z"/><path className="bird-wing-right" d="M20 14Q28 2 39 6Q31 7 25 16Z"/><ellipse cx="20" cy="16" rx="4" ry="3"/></g></svg></span>;
}

export default function AdventureMap({ unlocked, newlyUnlocked, completed, stories, onContinue, onExplore, onResumeDraft, onStartWriting, onFarm }: {
  unlocked: number; newlyUnlocked:number|null; completed: Story | null; stories:Story[];
  onContinue: () => void; onExplore: (id: AdventureTopicId) => void;
  onResumeDraft: (draft: Story) => void;
  onStartWriting: (topic: AdventureTopicId, kind: 'story' | 'drama') => void;
  onFarm: () => void;
}) {
  const language = useVillageLanguage();
  const guide = studioGuide[language];
  const [feedback, setFeedback] = useState<AdventureRating | null>(null);
  const [viewingTopic, setViewingTopic] = useState<AdventureTopicId | null>(null);
  const [revealing, setRevealing] = useState<number | null>(null);
  const ratingRequest = useRef<{ storyId: string; promise: Promise<AdventureRating> } | null>(null);
  const [feedbackState, setFeedbackState] = useState<'loading'|'ready'|'unavailable'>('loading');
  // The next cloud remains in place until the student presses Continue.
  const visibleUnlocked = completed && newlyUnlocked !== null ? newlyUnlocked - 1 : unlocked;
  const completedId = completed?.id;
  useEffect(() => {
    if (!completedId) {
      ratingRequest.current = null;
      return;
    }
    let active = true;
    setFeedback(null);
    setFeedbackState('loading');
    if (ratingRequest.current?.storyId !== completedId) {
      ratingRequest.current = { storyId: completedId, promise: rateAdventure(completedId) };
    }
    ratingRequest.current.promise.then(result => {
      if (!active) return;
      setFeedback(result);
      setFeedbackState('ready');
    }).catch(() => {
      if (active) setFeedbackState('unavailable');
    });
    return () => { active = false; };
  }, [completedId]);
  useEffect(() => { if (revealing === null) return; const timer = window.setTimeout(() => setRevealing(null), 1200); return () => window.clearTimeout(timer); }, [revealing]);
  const drafts=stories.filter(s=>s.status==='draft'&&adventureTopic(s.canvas?.adventureTopic)).sort((a,b)=>new Date(b.updatedAt).getTime()-new Date(a.updatedAt).getTime());
  const publishedByTopic = new Map<AdventureTopicId, Story[]>();
  for (const work of stories) {
    const topic = adventureTopic(work.canvas?.adventureTopic);
    if (work.status !== 'published' || !topic) continue;
    const works = publishedByTopic.get(topic.id) ?? [];
    works.push(work);
    publishedByTopic.set(topic.id, works);
  }
  const historyTopic = adventureTopic(viewingTopic);
  const history = historyTopic ? publishedByTopic.get(historyTopic.id) : undefined;
  const topicDrafts = drafts.filter(draft => draft.canvas.adventureTopic === historyTopic?.id);
  return <section className="adventure-world-page">
    <aside className="adventure-studio-guide" aria-labelledby="studio-guide-title" lang={language}>
      <div className="adventure-studio-guide-card">
        <div className="adventure-studio-guide-welcome">
          <img src="/adventure/cagent.webp" alt="CAgent" />
          <h2 id="studio-guide-title">{guide.title}</h2>
        </div>
        <ol>{guide.steps.map(step => <li key={step}>{step}</li>)}</ol>
        <AdventureChat language={language} />
      </div>
    </aside>
    <div className="adventure-map-frame">
    <div className="adventure-world" aria-label="Writing adventure map">
      <img src="/adventure/world.webp" alt="An adventure island with a farm and seven writing worlds" />
      <div className="adventure-water-glimmer" aria-hidden="true" />
      <svg className="adventure-nature-motion" viewBox="0 0 1000 563" preserveAspectRatio="none" aria-hidden="true">
        <g className="adventure-wave"><path d="M174 230q9 -4 18 0t18 0 M243 257q9 -4 18 0t18 0 M328 294q8 -4 16 0t16 0"/><path d="M30 290q8 -4 16 0t16 0 M650 430q8 -4 16 0t16 0 M917 215q8 -4 16 0t16 0"/></g>
        <g className="adventure-leaves"><path d="M512 72q8 -12 14 1q-8 8 -14 -1 M547 111q6 -9 12 0q-6 7 -12 0 M755 220q6 -9 12 0q-6 7 -12 0"/></g>
      </svg>
      <BirdFlock variant="bird-flock-one"/><BirdFlock variant="bird-flock-two"/><BirdFlock variant="bird-flock-three"/>
      <span className="adventure-fish-sprite fish-school-one" aria-hidden="true"><img src="/adventure/fish.webp" alt="" /></span>
      <span className="adventure-fish-sprite fish-school-two" aria-hidden="true"><img src="/adventure/fish.webp" alt="" /></span>
      <span className="adventure-fish-sprite fish-school-three" aria-hidden="true"><img src="/adventure/fish.webp" alt="" /></span>
      <span className="adventure-ripple ripple-one" aria-hidden="true"/><span className="adventure-ripple ripple-two" aria-hidden="true"/><span className="adventure-ripple ripple-three" aria-hidden="true"/>
      {ADVENTURE_TOPICS.map((topic, i) => {
        const hasWorks = publishedByTopic.has(topic.id);
        const matches = drafts.filter(draft => draft.canvas.adventureTopic === topic.id);
        const draft = matches[0];
        const label = matches.length > 1 ? 'Choose a draft' : draft && isDrama(draft) ? 'Continue Drama' : 'Continue Story';
        const action = hasWorks ? 'view past work' : draft ? label : 'open';
        return <div key={topic.id}>
          {(i > visibleUnlocked || revealing === i) && <span className={`adventure-cloud cloud-variation-${i} ${revealing === i ? 'revealing' : ''}`} style={{left:`${topic.viewX}%`,top:`${topic.viewY}%`}} aria-hidden="true" />}
          {i <= visibleUnlocked && <div className="adventure-topic-position" style={{left:`${topic.x}%`,top:`${topic.y}%`}}>
            <button type="button" className="adventure-sign" aria-label={`${topic.name}, ${action}`} onClick={() => {
              if (hasWorks || matches.length > 1) setViewingTopic(topic.id);
              else if (draft) onResumeDraft(draft);
              else onExplore(topic.id);
            }}>
              {topic.name}
              {hasWorks ? <small className="adventure-draft-badge adventure-published-badge">View past work</small> : draft && <small className="adventure-draft-badge">{label}</small>}
            </button>
          </div>}
        </div>;
      })}
      <button type="button" className="adventure-farm-sign adventure-sign" style={{left:'17%',top:'88%'}} onClick={onFarm}>Home</button>
    </div>
    </div>
    {!completed && historyTopic && !history?.length && topicDrafts.length > 0 && <Modal title={historyTopic.name} onClose={()=>setViewingTopic(null)}>
      <h3>Choose a draft</h3>
      <div style={{display:'grid', gap:12}}>
        {topicDrafts.map(item=><button type="button" className="outline-button" key={item.id} onClick={()=>onResumeDraft(item)}>
          Continue {isDrama(item)?'Drama':'Story'} · {item.title || 'Untitled'}
        </button>)}
      </div>
    </Modal>}
    {!completed && historyTopic && history?.length && <AdventureWorks
      key={historyTopic.id}
      topicName={historyTopic.name}
      works={history}
      drafts={topicDrafts}
      onResumeDraft={item => { setViewingTopic(null); onResumeDraft(item); }}
      onClose={() => setViewingTopic(null)}
      onStartWriting={kind => { setViewingTopic(null); onStartWriting(historyTopic.id, kind); }}
    />}
    {completed && <div className="adventure-modal-backdrop"><section className="adventure-result" role="dialog" aria-modal="true" aria-labelledby="adventure-result-title">
      <div className="adventure-result-stars" aria-hidden="true">✦ ★ ✦</div><h2 id="adventure-result-title">Adventure complete!</h2><p>{adventureTopic(completed.canvas.adventureTopic)?.name} · {completed.title}</p>
      {feedbackState === 'loading' && <p role="status">Cagent is reading your writing…</p>}
      {feedback && <><div className="adventure-score-list">{ADVENTURE_PROGRESS_DIMENSIONS.map((name,i)=><div key={name}><span>{name}</span><span aria-label={`${feedback.scores[i]} out of 5 stars`}>{'★'.repeat(feedback.scores[i])}<i>{'☆'.repeat(5-feedback.scores[i])}</i></span></div>)}</div><blockquote>{feedback.comment}</blockquote><small>These stars are Cagent’s suggestions, not a grade.</small></>}
      {feedbackState === 'unavailable' && <p>Your writing is saved. Cagent’s feedback is not available right now.</p>}
      <button className="purple-button" type="button" onClick={()=>{if(newlyUnlocked !== null)setRevealing(newlyUnlocked);onContinue();}}>Continue Adventure →</button>
    </section></div>}
  </section>;
}
