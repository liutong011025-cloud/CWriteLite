'use client'
import {BookOpen, Lightbulb, PencilLine, Check, ChevronDown} from 'lucide-react'
import {createContext,useContext,useEffect,useState} from 'react'
import {backpackCardImage,type BackpackCard} from '@/lib/backpack-cards'
import type {Story} from '@/lib/types'
import './card-practice.css'

export const RevisionContext = createContext<(work:Story)=>void>(()=>{})
type Match = {id:string;title:string;index:number;line:number;version:string;published:boolean;original:string;quote:string;focus:string;why:string}

export function Practice({card}:{card:BackpackCard}){
  const [match,setMatch]=useState<Match|null>()
  const [edit,setEdit]=useState('')
  const [status,setStatus]=useState('')
  const [saving,setSaving]=useState(false)
  const [showCard,setShowCard]=useState(false)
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
  if(item)return <p>Find this in My Backpack and Story Canvas → Add Object.</p>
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
        <button type="button" className="practice-mini" aria-expanded={showCard} onClick={()=>setShowCard(v=>!v)}>
          <img src={backpackCardImage(card.id)} alt=""/>
          <span>{card.term}</span><ChevronDown size={15}/>
        </button>
      </div>
      {showCard && <div className="practice-hint">{card.meaning}</div>}
      <button className="practice-save" type="button" disabled={saving||!edit.trim()||edit.trim()===match.quote.trim()} onClick={save}>
        <Check size={17}/>{saving?'Saving…':match.published?'Save as a new draft':'Update my draft'}
      </button>
    </>}
    <span role="status">{status}</span>
    {status.startsWith('Could not check')&&<button type="button" onClick={()=>retry(n=>n+1)}>Retry</button>}
  </section>
}

export function CardSpread({card,close}:{card:BackpackCard;close:()=>void}){
  const [back,flip]=useState(false)
  const [manual,setManual]=useState(false)
  useEffect(()=>{if(manual)return;const timer=setTimeout(()=>flip(true),2400);return ()=>clearTimeout(timer)},[manual])
  return <div className="practice-spread">
    <button type="button" className="practice-face" aria-label="Flip card" aria-pressed={back} onClick={()=>{setManual(true);flip(!back)}}>
      {back?<><strong>{card.kind}</strong><span>{card.example}</span></>:<><img src={backpackCardImage(card.id)} alt=""/><strong>{card.term}</strong></>}
    </button>
    <section className="practice-note">
      <Practice card={card}/>
      <b>{card.kind}</b><h2>{card.term}</h2><p>{card.meaning}</p>
    </section>
    <button type="button" className="practice-next" autoFocus onClick={close}>Continue →</button>
  </div>
}
