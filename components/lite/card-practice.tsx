'use client'
import {BookOpen, Lightbulb, PencilLine, Check, Ellipsis} from 'lucide-react'
import {createContext,useContext,useEffect,useState} from 'react'
import type {BackpackCard} from '@/lib/backpack-cards'
import { WonderCard } from './wonder-card'
import type {Story} from '@/lib/types'
import './card-practice.css'

export const RevisionContext = createContext<(work:Story)=>void>(()=>{})
type Match = {id:string;title:string;index:number;line:number;version:string;published:boolean;original:string;quote:string;focus:string;why:string}

export function Practice({card,onSkip}:{card:BackpackCard;onSkip:()=>void}){
  const [match,setMatch]=useState<Match|null>()
  const [edit,setEdit]=useState('')
  const [status,setStatus]=useState('')
  const [saving,setSaving]=useState(false)
  const [saved,setSaved]=useState(false)
  const [attempt,retry]=useState(0)
  const update=useContext(RevisionContext)
  const item=card.kind==='Story item' || ['lantern','telescope'].includes(card.term)
  useEffect(()=>{
    if(item)return
    const controller=new AbortController()
    setStatus('Looking through your writing…')
    fetch('/api/card-review',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,
      body:JSON.stringify({cardId:card.id})}).then(async res=>{
        if(!res.ok)throw Error()
        const result:Match|null=await res.json()
        if(controller.signal.aborted)return
        setMatch(result)
        setStatus(result?'':'Keep this idea for another story.')
        setEdit('')
      }).catch(()=>{if(!controller.signal.aborted)setStatus('Could not check your writing.')})
    return ()=>controller.abort()
  },[card.id,item,attempt])
  async function save(){
    if(!match||saving||!edit.trim()||edit.trim()===match.quote.trim())return
    setSaving(true)
    try{
      const text=match.original.replace(match.quote,()=>edit.trim())
      const response=await fetch('/api/card-review',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...match,cardId:card.id,action:'save',text})})
      if(!response.ok)throw Error()
      update(await response.json())
      setSaved(true)
      setStatus('Saved in My Bookshelf.')
    }catch{setStatus('Could not save. Check your latest draft.')}
    finally{setSaving(false)}
  }
  if(item)return <p>Find this in My Backpack. You can place it on your Story Canvas or in a drama scene.</p>
  const focus = match?.focus || match?.quote || ''
  const start = match?.quote.indexOf(focus) ?? 0
  return <section className="practice" onKeyDown={e=>e.stopPropagation()}>
    {match&&!saved&&<>
      <div className="practice-heading"><PencilLine size={23}/>Your turn</div>
      <div className="practice-original">
        <strong><BookOpen size={16}/>{match.title || 'My writing'}</strong>
        <div>{match.quote.slice(0,start)}<mark>{focus}</mark>{match.quote.slice(start+focus.length)}</div>
      </div>
      <div className="practice-question"><Lightbulb size={22}/>{match.why}</div>
      <label className="practice-label" htmlFor="student-rewrite">Rewrite the sentence in your own words</label>
      <div className="practice-compose">
        <textarea id="student-rewrite" rows={4} placeholder="Write your version here…" value={edit} disabled={saving} onChange={e=>setEdit(e.target.value)} />
      </div>
      <div className="practice-actions">
        <button type="button" className="practice-skip" disabled={saving} onClick={onSkip}>Skip for now</button>
        <button className="practice-save" type="button" disabled={saving||!edit.trim()||edit.trim()===match.quote.trim()} onClick={save}>
        <Check size={17}/>{saving?'Saving…':match.published?'Save as a new draft':'Update my draft'}
        </button>
      </div>
    </>}
    <span role="status">{status}</span>
    {status.startsWith('Could not check')&&<button type="button" onClick={()=>retry(n=>n+1)}>Retry</button>}
  </section>
}

const starters: Record<string,string> = {
  'change-detail': 'At first it seemed ___. Then …',
  'switch-roles': 'This time, ___ was the one who …',
  'choice-cost': 'If ___ chooses ___, they might lose …',
  'bring-back': 'At the end, ___ finally …',
}

export function CardSpread({card,close}:{card:BackpackCard;close:()=>void}) {
  const [more,setMore] = useState(false)
  const item = card.kind === 'Story item'
  return <div className="practice-spread">
    <div className="practice-face">
      <WonderCard card={card} back={!item}/>
      {more && <div className="card-example">
        <strong>Story example</strong>
        <span>{card.example}</span>
        {starters[card.id] && <em>{starters[card.id]}</em>}
      </div>}
      <button className="card-more" type="button" aria-label={more?'Show card':'See an example'}
        aria-expanded={more} onClick={()=>setMore(!more)}><Ellipsis/></button>
    </div>
    <section className="practice-note">
      <Practice onSkip={close} card={card}/>
      <div className="practice-tip">
        <span><Lightbulb size={20}/>{item?'Story item':'Writing move'}</span>
        <h2>{card.term}</h2>
        <p>{item && 'prompt' in card ? card.prompt : card.meaning}</p>
      </div>
      <button type="button" className="practice-next" autoFocus onClick={close}>Continue →</button>
    </section>
  </div>
}
