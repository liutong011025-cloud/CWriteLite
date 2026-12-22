'use client'

import {Practice} from '../card-practice'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, BookOpen, Ellipsis } from 'lucide-react'
import { riverArt, riverCards, type RiverCard } from '@/lib/arcade-cards'
import './river-adventure.css'

export const riverPair = {
  id: 'pair',
  term: 'What If? + The Echo Shell',
  kind: 'Try two cards together',
  meaning: 'Change one rule about the shell. What if it could remember a sound from tomorrow?',
  example: 'The shell played my voice yelling, “Don’t cross!” I looked at the bridge. Every board was still in place.',
} as const

export type RiverReward = RiverCard | typeof riverPair

export default function RiverCardDialog({ reward, close, inGame = false }: {
  reward: RiverReward
  close: () => void
  inGame?: boolean
}) {
  const faces = reward.id === 'pair' ? [riverCards[0][0], riverCards[0][1]] : [reward]
  const dialog = useRef<HTMLDialogElement>(null)
  const practice = inGame && reward.kind === 'Writing move'
  const [more,setMore] = useState(false)
  const [back, setBack] = useState(practice)
  const [reading, setReading] = useState(false)
  const latestClose = useRef(close)
  latestClose.current = close

  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])

  useEffect(() => {
    if (reading || practice) return
    const flip = window.setTimeout(() => setBack(true), 2400)
    const next = inGame && reward.id==='pair' ? window.setTimeout(() => latestClose.current(), 10000) : undefined
    return () => { window.clearTimeout(flip); window.clearTimeout(next) }
  }, [inGame, reading, reward.id, practice])

  function turn(reverse: boolean) {
    setReading(true)
    setBack(reverse)
  }

  return <dialog className="river-ui" aria-labelledby="river-card-name" ref={dialog}
    onCancel={event => { event.preventDefault(); close() }}
    onWheel={() => setReading(true)} onPointerDown={() => setReading(true)}
    onKeyDown={event => { if (event.key === 'Tab') setReading(true) }}>
    <div className={'spread' + (reward.id === 'pair' ? ' pair' : reward.kind === 'Story item' ? ' item' : '')}>
      <div className="card-stage">
        {practice ? <div className="practice-art">
          <img src={riverArt(faces[0],true)} alt={faces[0].prompt} />
          {more && <div className="card-example"><strong>{reward.term}</strong><p>{reward.meaning}</p><em>{reward.example}</em></div>}
          <button className="card-more" type="button" aria-label="Card example" aria-expanded={more} onClick={()=>setMore(!more)}><Ellipsis/></button>
        </div> : <button className="inspect" type="button" onClick={() => turn(!back)}
          aria-label={'Flip ' + reward.term} aria-pressed={back}>
          <span className={back ? 'sides reverse' : 'sides'}>
            {[false, true].map(reverse => <span className={reverse ? 'side back' : 'side'} key={String(reverse)} aria-hidden={back !== reverse}>
              {faces.map(card => <img key={card.id} src={riverArt(card, reverse)} draggable={false} alt={reverse ? card.prompt : card.term} />)}
            </span>)}
          </span>
        </button>}
      </div>
      <section className="field-note">
        {inGame && reward.id!=='pair' && <Practice onSkip={close} card={reward}/>}
        <div className="note-type">{reward.kind}</div>
        <h2 id="river-card-name">{reward.term}</h2>
        <h3>How to use it</h3>
        <p>{reward.meaning}</p>
        <div className="story-sample">
          <h3><BookOpen size={20} aria-hidden="true" />Story example</h3>
          <p>{reward.example}</p>
        </div>
      </section>
      <div className="light-controls">
        {!practice && <div className="face-buttons" role="group" aria-label="Card side">
          {[false, true].map(reverse => <button type="button" key={String(reverse)}
            aria-pressed={back === reverse} onClick={() => turn(reverse)}>
            <span><img alt="" draggable={false} src={riverArt(faces[0], reverse)} /></span>{reverse ? 'Back' : 'Front'}
          </button>)}
        </div>}
        <button type="button" className="gold continue" onClick={close} autoFocus>
          {inGame ? 'Continue' : 'Close'}<ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  </dialog>
}
