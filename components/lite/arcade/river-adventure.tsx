'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Backpack, Pause, Play, Volume2, VolumeX } from 'lucide-react'
import { useWordMazeSound } from '@/hooks/use-word-maze-sound'
import { riverArt, riverCards } from '@/lib/arcade-cards'
import type { ArcadePlaygroundProps } from './arcade-playground'
import type { ArcadeLevel, ArcadeSlot } from './arcade-game-types'
import RiverCrossing from './river-crossing'
import { RiverIntro } from './river-intro'
import RiverCardDialog, { riverPair, type RiverReward } from './river-card-dialog'
import './river-adventure.css'

// The last stop shows a combination of two cards, not an extra collectible.
const rewards = [riverCards[0], [...riverCards[1], riverPair]] as const

export default function RiverAdventure(props: ArcadePlaygroundProps) {
  const sound = useWordMazeSound()
  const [screen, setScreen] = useState<'intro' | 'play' | 'pause'>('intro')
  const [started, setStarted] = useState(false)
  const [level, setLevel] = useState<ArcadeLevel | null>(null)
  const [round, setRound] = useState(0)
  const [pickup, setPickup] = useState<RiverReward | null>(null)
  const [finish, setFinish] = useState<'playing' | 'saving' | 'ready' | 'error'>('playing')
  const slots = useRef(new Set<ArcadeSlot>())
  const saving = useRef(false)
  const frozen = props.paused || screen !== 'play' || pickup !== null || finish !== 'playing'

  useEffect(() => {
    if (started && !props.progressLoading && !props.progressFailed) {
      setLevel(current => current ?? (props.unlockedLevel > 0 ? 1 : 0))
    }
  }, [started, props.progressLoading, props.progressFailed, props.unlockedLevel])

  useEffect(() => {
    if (level === null) return
    for (const card of riverCards[level]) {
      for (const back of [false, true]) {
        const image = new Image()
        image.fetchPriority = 'low'
        image.src = riverArt(card, back)
      }
    }
  }, [level])

  useEffect(() => {
    if (props.paused || !started || pickup || finish !== 'playing' || screen === 'intro') return
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.repeat) setScreen(screen === 'play' ? 'pause' : 'play')
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [screen, props.paused, started, pickup, finish])

  function collect(slot: ArcadeSlot) {
    if (level === null || slots.current.has(slot)) return
    slots.current.add(slot)
    const reward = rewards[level][slot]
    if (reward.id !== 'pair') props.onCollect(reward.id)
    setPickup(reward)
    sound.play('card')
  }

  async function complete() {
    if (saving.current || level === null || slots.current.size !== rewards[level].length) return
    saving.current = true
    setFinish('saving')
    try {
      await props.onCompleteLevel('river-crossing', level)
      sound.play('clear')
      setFinish('ready')
    } catch {
      saving.current = false
      setFinish('error')
    }
  }

  function begin(next: ArcadeLevel) {
    slots.current.clear()
    saving.current = false
    setRound(value => value + 1)
    setFinish('playing')
    setLevel(next)
    setScreen('play')
  }

  return <section className="arcade-playground river-ui" data-arcade="river-crossing" aria-label="What If? River Crossing"
    onKeyDownCapture={sound.unlock} onPointerDownCapture={sound.unlock}>
    {screen === 'intro' && <RiverIntro started={started} back={props.onBack} play={() => {
      setStarted(true)
      setScreen('play')
      sound.play('start')
    }} />}
    {started && <div className="play-area" hidden={screen === 'intro'}>
      <header className="bar" aria-label="Game navigation">
        <button className="river-dark" onClick={() => setScreen('intro')}><ArrowLeft size={20} />Back</button>
        <span className="level">{level !== null && <>Level {level + 1} <small>{slots.current.size} / 3</small></>}</span>
        <div className="actions">
          <button className="circle" aria-label={sound.enabled ? 'Mute game sound' : 'Turn on game sound'} onClick={sound.toggle}>
            {sound.enabled ? <Volume2 size={19} /> : <VolumeX size={19} />}
          </button>
          <button className="circle" title="My Backpack" aria-label="My Backpack" onClick={props.onBackpack}><Backpack size={21} /></button>
          <button className="circle" disabled={level === null || finish !== 'playing'} aria-label={screen === 'play' ? 'Pause' : 'Resume'}
            onClick={() => setScreen(screen === 'play' ? 'pause' : 'play')}>
            {screen === 'play' ? <Pause size={20} /> : <Play size={20} />}
          </button>
        </div>
      </header>
      <div className="board">
        {level === null ? <div className="overlay" role="status">
          {props.progressFailed ? <><p>Could not load your progress.</p><button className="gold" onClick={props.onRetryProgress}>Retry</button></>
            : <p>Opening the river…</p>}
        </div> : <div className="arcade-game-field" data-level={level + 1} data-collected={slots.current.size}>
          <RiverCrossing key={round} level={level} paused={frozen} onCollect={collect} onComplete={complete} />
        </div>}
        {screen === 'pause' && <div className="overlay">
          <h2>Ready to hop?</h2>
          <p>Ride the logs. Leave a lily pad when it shakes.<br/>If you fall in, you keep your cards.</p>
          <button className="gold" onClick={() => setScreen('play')}><Play size={20} />Resume</button>
          {level === 1 && <button className="river-dark" onClick={() => begin(0)}>Replay Level 1</button>}
        </div>}
        {finish !== 'playing' && !pickup && <div className="overlay" role="status">
          {finish === 'error' ? <><p>Your progress is waiting to be saved.</p><button className="gold" onClick={complete}>Retry save</button></>
            : finish === 'saving' ? <p>Saving your progress…</p> : <>
              <h2>{level === 0 ? 'You crossed the river!' : 'Both crossings complete!'}</h2>
              <button className="gold" onClick={() => begin(level === 0 ? 1 : 0)}>
                {level === 0 ? 'Next level' : 'Play again'} <ArrowRight size={19} />
              </button>
              <button className="river-dark" onClick={props.onBack}><ArrowLeft size={19} />Wonder Lab</button>
            </>}
        </div>}
      </div>
      <p className="tips" aria-live="polite">
        {finish === 'ready' ? 'Open My Backpack to see your cards again.' :
          slots.current.size === 3 ? 'The gate is open! Hop through it on the far bank.' :
          level === 1 ? 'Dodge the whirlpools. Find two new cards and a pair to try together.' :
          'Ride the logs. Hop off each lily pad before it sinks.'}
      </p>
      {pickup && !props.paused && <RiverCardDialog key={pickup.id} reward={pickup} inGame close={() => setPickup(null)} />}
    </div>}
  </section>
}
