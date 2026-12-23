'use client'

import {CardSpread} from '@/components/lite/card-practice'
import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react'
import { ArrowLeft, ArrowRight, Backpack, Sparkles, Volume2, VolumeX } from 'lucide-react'
import { arcadeCardImage, arcadeCardPacks, arcadeProgressVersion, type ArcadeCard, type ArcadeCardId, type ArcadeGameId } from '@/lib/arcade-cards'
import { useWordMazeSound } from '@/hooks/use-word-maze-sound'
import type { ArcadeGameProps, ArcadeLevel, ArcadeSlot } from './arcade-game-types'
import RiverAdventure from './river-adventure'
import StarRescue from './star-rescue'
import BubblePop from './bubble-pop'
import './arcade-playground.css'

const scenes = {
  'star-rescue': {
    Game: StarRescue,
    hint: '← → Move · ↑ Turn · Space Drop · C Trade. Line up a glowing row to discover a choice and its cost.',
  },
  'bubble-pop': {
    Game: BubblePop,
    hint: 'Tap or press Space to fire. Match three of one colour. A gold trail leads to a story clue!',
  },
} satisfies Record<Exclude<ArcadeGameId, 'river-crossing'>, { Game: ComponentType<ArcadeGameProps>; hint: string }>

export type ArcadePlaygroundProps = {
  game: ArcadeGameId
  playerId: string
  unlockedLevel: number
  progressLoading: boolean
  progressFailed: boolean
  paused: boolean
  onCollect: (id: ArcadeCardId) => void
  onCompleteLevel: (game: ArcadeGameId, level: ArcadeLevel) => Promise<number>
  onRetryProgress: () => void
  onBack: () => void
  onBackpack: () => void
}

export default function ArcadePlayground(props: ArcadePlaygroundProps) {
  if (props.game === 'river-crossing') return <RiverAdventure {...props} />
  return <ClassicArcade key={`${props.playerId}:${props.game}`} {...props} game={props.game} />
}

type Props = ArcadePlaygroundProps & { game: keyof typeof scenes }

function ClassicArcade({
  game, playerId, unlockedLevel, progressLoading, progressFailed, paused,
  onCollect, onCompleteLevel, onRetryProgress, onBack, onBackpack,
}: Props) {
  const [level, setLevel] = useState<ArcadeLevel | null>(null)
  const [round, setRound] = useState(0)
  const [hint, setHint] = useState(false)
  const showedHint = useRef(false)
  const sound = useWordMazeSound()
  const { Game, hint: instructions } = scenes[game]
  const pack = arcadeCardPacks[game]

  useEffect(() => {
    if (!progressLoading && !progressFailed) setLevel(current => current ?? (unlockedLevel > 0 ? 1 : 0))
  }, [progressLoading, progressFailed, unlockedLevel])

  useEffect(() => {
    if (level === null || paused || showedHint.current) return
    showedHint.current = true
    try {
      const version = arcadeProgressVersion[game]
      const key = `cwrite-arcade-hint:${playerId}:${game}:v${version}:story-cards`
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, 'seen')
    } catch {}
    setHint(true)
  }, [level, paused, playerId, game])

  useEffect(() => {
    if (!hint) return
    const timer = window.setTimeout(() => setHint(false), 4600)
    return () => window.clearTimeout(timer)
  }, [hint])

  const next = useCallback(() => setLevel(1), [])
  const restart = useCallback(() => setRound(current => current + 1), [])

  return <section className="arcade-playground" data-arcade={game} aria-label={`${pack.title} — ${pack.topic}`}
    onKeyDownCapture={sound.unlock} onPointerDownCapture={sound.unlock}>
    <header className="arcade-game-header" aria-label="Game navigation">
      {level !== null && unlockedLevel > 0 && <div role="group" className="arcade-levels" aria-label="Replay an unlocked level">
        {([0, 1] as const).map(index => <button type="button" key={index} disabled={paused || level === index}
          aria-pressed={level === index} aria-label={`Level ${index + 1}`} title={`Level ${index + 1}`}
          onClick={() => { setLevel(index); sound.play('start') }}>{index + 1}</button>)}
      </div>}
      <button type="button" aria-label={sound.enabled ? 'Mute game sound' : 'Turn on game sound'}
        title={sound.enabled ? 'Mute game sound' : 'Turn on game sound'} onClick={event => {
          sound.toggle()
          event.currentTarget.closest('section')?.querySelector('canvas')?.focus({ preventScroll: true })
        }}>
        {sound.enabled ? <Volume2 size={19} aria-hidden="true" /> : <VolumeX size={19} aria-hidden="true" />}
      </button>
      <button type="button" onClick={onBackpack} aria-label="My Backpack" title="My Backpack"><Backpack size={20} aria-hidden="true" /></button>
      <button type="button" onClick={onBack} aria-label="Back to Wonder Lab" title="Back to Wonder Lab"><ArrowLeft size={21} aria-hidden="true" /></button>
    </header>
    {level === null ? <div className="arcade-game-status" role="status">
      {progressFailed
        ? <><p>Could not load your game progress.</p><button type="button" onClick={onRetryProgress}>Retry</button></>
        : <p>Opening {pack.title}…</p>}
    </div> : <ArcadeRound key={`${level}:${round}`} Game={Game} game={game} level={level} paused={paused}
      instructions={hint && !paused ? instructions : null} onCollect={onCollect} onCompleteLevel={onCompleteLevel}
      onNext={next} onRestart={restart} playSound={sound.play} />}
  </section>
}

function ArcadeRound({
  Game, game, level, paused, instructions, onCollect, onCompleteLevel, onNext, onRestart, playSound,
}: Pick<Props, 'game' | 'paused' | 'onCollect' | 'onCompleteLevel'> & {
  Game: ComponentType<ArcadeGameProps>
  level: ArcadeLevel
  instructions: string | null
  onNext: () => void
  onRestart: () => void
  playSound: ReturnType<typeof useWordMazeSound>['play']
}) {
  const [queue, setQueue] = useState<ArcadeCard[]>([])
  const [finish, setFinish] = useState<'playing' | 'saving' | 'ready' | 'error'>('playing')
  const slots = useRef(new Set<ArcadeSlot>())
  const finishing = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const field = useRef<HTMLDivElement>(null)
  const cards = arcadeCardPacks[game].levels[level]
  const pickup = queue[0]

  useEffect(() => {
    for (const card of cards) {
      const preload = new Image()
      preload.src = arcadeCardImage(card.id)
    }
  }, [cards])

  useEffect(() => {
    const current = dialog.current
    if (pickup && !paused && current && !current.open) current.showModal()
    return () => { if (current?.open) current.close() }
  }, [paused, pickup])

  useEffect(() => {
    if (finish !== 'ready' || paused || pickup || level === 1) return
    const timer = window.setTimeout(onNext, 650)
    return () => window.clearTimeout(timer)
  }, [finish, paused, pickup, level, onNext])

  const discover = useCallback((slot: ArcadeSlot) => {
    if (slots.current.has(slot)) return
    slots.current.add(slot)
    const card = cards[slot]
    setQueue(current => [...current, card])
    onCollect(card.id)
    playSound('card')
  }, [cards, onCollect, playSound])

  const save = useCallback(() => {
    setFinish('saving')
    void onCompleteLevel(game, level).then(() => setFinish('ready'), () => setFinish('error'))
  }, [game, level, onCompleteLevel])

  const complete = useCallback(() => {
    if (finishing.current || slots.current.size !== cards.length) return
    finishing.current = true
    playSound('clear')
    save()
  }, [cards.length, playSound, save])

  function continueGame() {
    dialog.current?.close()
    setQueue(current => current.slice(1))
    field.current?.querySelector<HTMLElement>('[tabindex]')?.focus({ preventScroll: true })
  }

  return <>
    <div className="arcade-game-field" data-level={level + 1} data-collected={slots.current.size} ref={field}>
      <Game level={level} paused={paused || Boolean(pickup) || finish !== 'playing'} onCollect={discover} onComplete={complete} onEffect={playSound} />
    </div>
    {instructions && !pickup && finish === 'playing' && <p className="arcade-game-hint" role="status">{instructions}</p>}
    {finish !== 'playing' && !pickup && <div className="arcade-game-status" role="status">
      {finish === 'error'
        ? <><p>Your progress is waiting to be saved.</p><button type="button" onClick={save}>Retry save</button></>
        : finish === 'ready' && level === 1
          ? <><p>Both levels complete!</p><button type="button" onClick={onRestart}>Replay this level</button></>
          : <p>{level === 0 ? 'Opening the next level…' : 'Saving your progress…'}</p>}
    </div>}
    <dialog className="arcade-card-dialog" ref={dialog} aria-label="Card found"
      onCancel={event => { event.preventDefault(); continueGame() }}>
      {pickup && <CardSpread key={pickup.id} card={pickup} close={continueGame}/>}
    </dialog>
  </>
}
