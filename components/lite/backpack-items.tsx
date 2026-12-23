'use client'
import {useRef, useState} from 'react'
import {Backpack, Minus, Plus, Trash2, X} from 'lucide-react'
import {backpackObjectImage, type BackpackCard} from '@/lib/backpack-cards'
import {storyItems, storyItemById} from '@/lib/story-items'
import {stageProp} from '@/lib/drama'
import type {DramaProp} from '@/lib/types'
import './backpack-items.css'

export function BackpackItems({collectedIds,onAdd,usedIds=[],onRemove,full=false}:{
  collectedIds:readonly string[]
  onAdd:(card:BackpackCard)=>void
  usedIds?:readonly string[]
  onRemove?:(id:string)=>void
  full?:boolean
}) {
  const found = storyItems.filter(card=>collectedIds.includes(card.id)||usedIds.includes(card.id))
  return <section className="backpack-items">
    <h3><Backpack size={20}/>My Backpack</h3>
    {found.length ? <div className="backpack-items-grid">
      {found.map(card=>{
        const used=usedIds.includes(card.id)
        return <button key={card.id} type="button" disabled={used?!onRemove:full} data-used={used}
          onClick={()=>used?onRemove?.(card.id):onAdd(card)}
          aria-label={used ? 'Remove '+card.term+' from stage' : 'Add '+card.term} title={card.meaning}>
          <img src={backpackObjectImage(card.id)} alt="" loading="lazy" draggable={false}/>
          <span>{card.term}</span>
          {used ? <><small>Remove from stage</small><Minus size={17}/></> : <Plus size={17}/>}
        </button>
      })}
    </div> : <p>Collect story items in Wonder Lab to use them here.</p>}
  </section>
}

export function StageItems({items=[],onChange}:{items?:DramaProp[],onChange?:(next:DramaProp[])=>void}) {
  const [selected,setSelected]=useState('')
  const drag=useRef<{id:string; left:number; top:number; width:number; height:number}|null>(null)
  function patch(item:DramaProp, x:number, y:number, size=item.size){
    onChange?.(items.map(i=>i.cardId===item.cardId ? stageProp(item.cardId,x,y,size) : i))
  }
  return <>{items.map(item=>{
    const {cardId,x,y,size}=item
    const card=storyItemById.get(cardId)
    if(!card) return null
    const style={left:x+'%',top:y+'%',width:size+'%',height:size+'%'}
    const picture=<img src={backpackObjectImage(card.id)} draggable={false} alt={onChange?'':card.term}/>
    if(!onChange)return <div key={cardId} className="stage-item is-preview" style={style}>{picture}</div>
    const active=selected===cardId
    return <div key={cardId} className="stage-item" style={style} onBlur={e=>{
      if(!e.currentTarget.contains(e.relatedTarget as Node|null))setSelected('')
    }}>
      <button type="button" aria-label={'Move '+card.term+' with the arrow keys or drag it'} aria-pressed={active}
        className="stage-item-handle" onFocus={()=>setSelected(cardId)} onClick={()=>setSelected(cardId)}
        onPointerDown={event=>{
          if(event.button!==0)return
          const rect=event.currentTarget.parentElement!.parentElement!.getBoundingClientRect()
          drag.current={id:cardId, left:event.clientX-x*rect.width/100, top:event.clientY-y*rect.height/100,width:rect.width,height:rect.height}
          event.currentTarget.focus({preventScroll:true})
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={e=>{
          const p=drag.current
          if(p?.id===cardId && e.currentTarget.hasPointerCapture(e.pointerId))patch(item,(e.clientX-p.left)*100/p.width,(e.clientY-p.top)*100/p.height)
        }}
        onLostPointerCapture={()=>{drag.current=null}}
        onKeyDown={e=>{
          const step=e.shiftKey?5:1
          if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return
          e.preventDefault()
          patch(item,x+(e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0),y+(e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0))
        }}>{picture}</button>
      {active&&<div className="stage-item-tools" style={{[y<50?'top':'bottom']:'calc(100% + 4px)',left:x<20?'0':x>80?'100%':'50%',transform:x<20?'none':x>80?'translateX(-100%)':'translateX(-50%)'}}
        onPointerDown={e=>e.preventDefault()}>
        <button type="button" aria-label="Make smaller" disabled={size<=7} onClick={()=>patch(item,x,y,size-3)}><Minus size={16}/></button>
        <button type="button" aria-label="Make bigger" disabled={size>=38} onClick={()=>patch(item,x,y,size+3)}><Plus size={16}/></button>
        <button type="button" aria-label={'Remove '+card.term} onClick={()=>{setSelected('');onChange(items.filter(i=>i.cardId!==cardId))}}><Trash2 size={16}/></button>
        <button type="button" aria-label="Finish moving" onClick={()=>setSelected('')}><X size={16}/></button>
      </div>}
    </div>
  })}</>
}
