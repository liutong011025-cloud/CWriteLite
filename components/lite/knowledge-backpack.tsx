'use client'

import type { Story } from '@/lib/types'
import { useState } from 'react'
import { ArrowLeft, ArrowRight, Backpack, BookOpen, Check, Copy, Eye, Footprints, Heart, Lightbulb, Link2, MapPin, MessageCircle, Quote, Sparkles, RotateCw } from 'lucide-react'
import { arcadeCardPacks, arcadePhraseCards } from '@/lib/arcade-cards'
import { backpackCardImage, backpackCards, mazeCardPacks, type BackpackCard } from '@/lib/backpack-cards'
import { isStoryItem } from '@/lib/story-items'
import { isDrama } from '@/lib/drama'
import { WonderCard } from './wonder-card'
import './knowledge-backpack.css'

type KnowledgeBackpackProps = {
  drafts: Story[]
  onUseItem: (story:Story,card:BackpackCard)=>void
  collectedIds: readonly string[]
  onBack: () => void
  onPlay: () => void
  onCopyError?: () => void
}

const cardIcons = {
  Action: Footprints,
  Feeling: Heart,
  'Story link': Link2,
  Senses: Eye,
  Place: MapPin,
  Dialogue: MessageCircle,
  'Story idea': Lightbulb,
  'Writing move': Lightbulb,
  'Story item': Sparkles,
  Proverb: Quote,
  Description: Sparkles,
  'Sentence pattern': BookOpen,
  'Verb tense': BookOpen,
}

const games: readonly { id:string; title:string; cards:readonly BackpackCard[] }[] = [
  { id:'word-maze', title:'Detail Maze', cards:mazeCardPacks.flatMap<BackpackCard>(pack=>pack.cards) },
  { id:'phrase-adventure', title:'Dialogue Quest', cards:arcadePhraseCards },
  ...Object.entries(arcadeCardPacks).map(([id, pack]) => ({
    id,
    title: pack.title,
    cards: pack.levels.flatMap<BackpackCard>(level => level),
  })),
]

const shelves = [
  {id:'moves', label:'Writing moves', Icon:Lightbulb, description:'Turn a card over to try its idea in your own words.'},
  {id:'items', label:'Story items', Icon:Backpack, description:'Add an item to your Story Canvas or the current scene of a drama.'},
  {id:'earlier', label:'Earlier finds', Icon:BookOpen, description:'Revisit the words and expressions you collected before.'},
] as const
type Shelf = (typeof shelves)[number]['id']
function shelfOf(card:BackpackCard):Shelf {
  if (isStoryItem(card)) return 'items'
  return card.kind==='Writing move' ? 'moves' : 'earlier'
}

function CollectedCard({card}:{card:Extract<BackpackCard,{prompt:string}>}) {
  const [back,setBack]=useState(false)
  return <button className="backpack-flip" type="button" onClick={()=>setBack(!back)}
    aria-pressed={back} aria-label={card.term+' — '+(back?card.prompt:card.meaning)+'. Flip card'}>
    <span className="backpack-face" key={String(back)}><WonderCard card={card} back={back}/></span>
    <span className="backpack-flip-label"><RotateCw size={15}/>{back?'See the front':'Flip card'}</span>
  </button>
}

export default function KnowledgeBackpack({ drafts,onUseItem,collectedIds, onBack, onPlay, onCopyError }: KnowledgeBackpackProps) {
  const [copied, setCopied] = useState<BackpackCard['id'] | null>(null)
  const [copyMessage, setCopyMessage] = useState('')
  const [chosen,setChosen]=useState<Shelf|null>(null)
  const collected = new Set(collectedIds)
  const found=backpackCards.filter(card=>collected.has(card.id))
  const cardCount=found.length
  const tabs=shelves.map(s=>({...s, cards:found.filter(c=>shelfOf(c)===s.id)}))
    .filter(s=>s.id!=='earlier'||s.cards.length)
  const active=tabs.find(tab=>tab.id===chosen) ?? tabs.find(tab=>tab.cards.length) ?? tabs[0]
  const collections=active.id==='earlier' ? [{id:'earlier',title:'Words and phrases',cards:active.cards,total:0}]
    : games.map(game=>{
        const cards=game.cards.filter(card=>shelfOf(card)===active.id)
        return {...game,total:cards.length,cards:cards.filter(card=>collected.has(card.id))}
      }).filter(group=>group.cards.length)
  const older=active.cards.filter(card=>!collections.some(group=>group.cards.some(c=>c.id===card.id)))
  if(older.length)collections.push({id:'older',title:'Earlier finds',cards:older,total:0})

  async function copyPhrase(card: BackpackCard) {
    try {
      await navigator.clipboard.writeText(card.term)
      setCopied(card.id)
      setCopyMessage(`Copied “${card.term}”.`)
    } catch {
      setCopied(null)
      setCopyMessage('Could not copy. You can select the phrase to copy it.')
      onCopyError?.()
    }
  }

  return (
    <section className="knowledge-backpack" aria-labelledby="knowledge-backpack-title">
      <div className="knowledge-backpack-inner">
        <div className="knowledge-backpack-nav">
          {cardCount > 0 && (
            <button type="button" className="knowledge-backpack-play" onClick={onPlay}>
              Wonder Lab <ArrowRight size={17} aria-hidden="true" />
            </button>
          )}
          <button type="button" className="knowledge-backpack-back" onClick={onBack}>
            <ArrowLeft size={18} aria-hidden="true" />
            Back
          </button>
        </div>

        <header className="knowledge-backpack-header">
          <div>
            <h1 id="knowledge-backpack-title">My Backpack</h1>
            <p>Bring your Wonder Lab discoveries into a story or drama.</p>
            <span className="knowledge-backpack-count">
              <Backpack size={17} aria-hidden="true" />
              {cardCount} {cardCount===1?'card':'cards'} collected
            </span>
          </div>
          <img
            className="knowledge-backpack-cagent"
            src="/student-village/backpack.webp"
            alt=""
            draggable={false}
          />
        </header>

        {cardCount>0 && <>
          <div className="backpack-shelves" role="group" aria-label="Show cards by type">
            {tabs.map(({id,label,Icon,cards})=><button key={id} type="button" aria-pressed={id===active.id}
              onClick={()=>{setChosen(id);setCopyMessage('')}}>
              <Icon size={19}/>{label}<span>{cards.length}</span>
            </button>)}
          </div>
          {active.cards.length>0&&<p className="backpack-shelf-help">{active.description}</p>}
        </>}
        <p className="knowledge-backpack-status" role="status">{copyMessage}</p>

        {collections.length ? (
          collections.map(({ id, title, total, cards }) => (
            <section key={id} className="knowledge-backpack-collection" aria-labelledby={`backpack-collection-${id}`}>
              <div className="knowledge-backpack-collection-heading">
                <div>
                  <h2 id={`backpack-collection-${id}`}>{title}</h2>
                </div>
                {total>0&&<span>{cards.length} of {total} collected</span>}
              </div>
              <ul className="knowledge-backpack-grid">
                {cards.map(card => {
                  const Icon = cardIcons[card.kind]
                  return (
                    <li key={card.id} className="knowledge-backpack-card" data-kind={card.kind}>
                      {'prompt' in card ? <CollectedCard card={card}/> : <>
                        <img className="knowledge-backpack-art" src={backpackCardImage(card.id)}
                          alt="" width={320} height={320} loading="lazy" decoding="async" draggable={false} />
                        <span className="knowledge-backpack-kind"><Icon size={15} aria-hidden="true" /> {card.kind}</span>
                        <h3>{card.term}</h3>
                        <p>{card.meaning}</p>
                        <p className="knowledge-backpack-example">{card.example}</p>
                      </>}
                      {isStoryItem(card) &&
                        <select aria-label={'Add '+card.term+' to a draft'} value="" disabled={!drafts.length}
                          onChange={e=>{const draft=drafts.find(s=>s.id===e.target.value);if(draft)onUseItem(draft,card)}}>
                          <option value="">{drafts.length?'Add to a draft…':'Start a draft to use this item'}</option>
                          {drafts.map(d=><option key={d.id} value={d.id}>{isDrama(d)?'Drama':'Story'} · {d.title || 'Untitled'} · {new Date(d.updatedAt).toLocaleDateString()}</option>)}
                        </select>}
                      {active.id==='earlier'&&<button
                        type="button"
                        className="knowledge-backpack-copy"
                        onClick={() => void copyPhrase(card)}
                        aria-label={`Copy ${card.term}`}
                      >
                        {copied === card.id
                          ? <><Check size={15} aria-hidden="true" /> Copied</>
                          : <><Copy size={15} aria-hidden="true" /> Copy phrase</>}
                      </button>}
                    </li>
                  )
                })}
              </ul>
            </section>
          ))
        ) : (
          <div className="knowledge-backpack-empty">
            <Backpack size={38} aria-hidden="true" />
            <h2>No {cardCount?active.label.toLowerCase():'cards'} collected yet</h2>
            <p>Collect illustrated cards as you explore Wonder Lab.</p>
            <button type="button" className="knowledge-backpack-play" onClick={onPlay}>
              Wonder Lab <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
