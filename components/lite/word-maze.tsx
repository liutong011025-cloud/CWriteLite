'use client'

import {CardSpread} from '@/components/lite/card-practice'
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import {
  ArrowLeft, ArrowRight, AudioLines, Backpack, Bell, CloudRain, Croissant, Ear,
  Eclipse, Flashlight, FlaskRound, FlipVertical2, Flower2, Footprints, Hand, Hourglass,
  LockKeyhole, Music2, Palette, RotateCcw, ScanEye, Snail, Snowflake, Telescope,
  Thermometer, Volume2, VolumeOff, VolumeX, Waves, Wind, ZoomIn, type LucideIcon,
} from 'lucide-react'
import { backpackCardImage, type BackpackCardId } from '@/lib/backpack-cards'
import { useWordMazeSound } from '@/hooks/use-word-maze-sound'
import { advance, height, levels, mazeMural, newRound, spotlightPhase, width, type Direction, type MazeLevel, type Round } from '@/lib/word-maze-levels'
import './word-maze.css'

type WordMazeProps = {
  onCollect: (id: BackpackCardId) => void
  onBack: () => void
  onBackpack: () => void
  paused: boolean
  progressLoading: boolean
  progressFailed: boolean
  onRetryProgress: () => void
  unlockedLevel: number
  playerId: string
  onCompleteLevel: (id: MazeLevel['id']) => Promise<number>
}

const keyDirections = new Map<string, Direction>([
  ['arrowup', 'up'], ['w', 'up'], ['arrowleft', 'left'], ['a', 'left'],
  ['arrowdown', 'down'], ['s', 'down'], ['arrowright', 'right'], ['d', 'right'],
])

const letters = {
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  I: ['111', '010', '010', '010', '010', '010', '111'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  ' ': Array<string>(7).fill('00'),
} as const
const titleRows = Array.from({ length: 7 }, (_, row) =>
  (['D', 'E', 'T', 'A', 'I', 'L', ' ', 'M', 'A', 'Z', 'E'] as const).map(letter => letters[letter][row]).join('0'),
)
const titlePixels = titleRows.join('').split('')
const boardSize = { '--maze-columns': width, '--maze-rows': height } as CSSProperties
const muralPosition = {
  left: `${mazeMural.left / width * 100}%`,
  top: `${mazeMural.top / height * 100}%`,
  width: `${mazeMural.columns / width * 100}%`,
  height: `${mazeMural.rows / height * 100}%`,
  '--maze-title-columns': titleRows[0].length,
} as CSSProperties

function tilePosition(cell: number) {
  return { left: `${cell % width / width * 100}%`, top: `${Math.floor(cell / width) / height * 100}%` }
}

type DetailId = MazeLevel['cards'][number]['id']

const detailSymbols = {
  'change-detail': ScanEye,
  'mist-bell': Bell,
  'catch-sound': Ear,
  'zoom-in': ZoomIn,
  'show-texture': Hand,
  'follow-scent': Flower2,
  'hear-distance': AudioLines,
  'scent-bottle': FlaskRound,
  'move-water': Waves,
  'feel-touch': Footprints,
  'taste-air': Wind,
  'light-dark': Flashlight,
  'lantern-colour': Palette,
  'snow-mitten': Snowflake,
  'smell-memory': Croissant,
  'shadow-shape': Eclipse,
  'sound-pattern': Music2,
  'first-cold': CloudRain,
  'tiny-view': Snail,
  'star-spyglass': Telescope,
  'mirror-sky': FlipVertical2,
  'sudden-quiet': VolumeOff,
  'warm-cold': Thermometer,
  'passing-time': Hourglass,
} satisfies Record<DetailId, LucideIcon>

const mazeTips = {
  'garden-trail': 'Follow the one-way arrows.',
  'seaside-tunnels': 'Wait for the tide gates to open.',
  'lantern-town': 'Step on a diamond to switch gates. Lanterns keep you safe.',
  'star-observatory': 'Use the matching portals. Cross when the searchlights go dark.',
} satisfies Record<MazeLevel['id'], string>

function DetailSymbol({ id }: { id: DetailId }) {
  const Icon = detailSymbols[id]
  return <Icon aria-hidden="true" strokeWidth={2.5} />
}

function wallTrim(cells: MazeLevel['cells'], cell: number) {
  const column = cell % width
  const row = Math.floor(cell / width)
  const edges = [
    row === 0 || cells[cell - width] !== '#' ? 'north' : '',
    column === width - 1 || cells[cell + 1] !== '#' ? 'east' : '',
    row === height - 1 || cells[cell + width] !== '#' ? 'south' : '',
    column === 0 || cells[cell - 1] !== '#' ? 'west' : '',
  ]
  return edges.filter(Boolean).join(' ')
}

export default function WordMaze({
  onBack, onBackpack, paused, progressLoading, progressFailed, onRetryProgress, unlockedLevel, playerId, onCollect, onCompleteLevel,
}: WordMazeProps) {
  const [levelIndex, setLevelIndex] = useState<number | null>(null)
  const [showHint, setShowHint] = useState(false)
  const hintedPlayer = useRef<string | null>(null)
  const sound = useWordMazeSound()
  const level = levelIndex === null ? null : levels[levelIndex]

  useEffect(() => {
    if (!progressLoading && !progressFailed) setLevelIndex(current => current ?? Math.min(unlockedLevel, levels.length - 1))
  }, [progressLoading, progressFailed, unlockedLevel])

  useEffect(() => {
    if (!level || paused || hintedPlayer.current === playerId) return
    hintedPlayer.current = playerId
    const storageKey = `cwrite-detail-maze-hint:${playerId}`
    try {
      if (localStorage.getItem(storageKey)) return
      localStorage.setItem(storageKey, 'seen')
    } catch {
      // The prompt can still appear when browser storage is unavailable.
    }
    setShowHint(true)
  }, [level, paused, playerId])

  useEffect(() => {
    if (!showHint) return
    const timer = window.setTimeout(() => setShowHint(false), 5600)
    return () => window.clearTimeout(timer)
  }, [showHint])

  const advanceLevel = useCallback(() => {
    setLevelIndex(current => current === null ? current : Math.min(current + 1, levels.length - 1))
  }, [])

  function replay() {
    setLevelIndex(0)
  }

  return <section className="word-maze" data-maze={level?.id ?? levels[0].id} aria-label="Detail Maze — Sensory details">
    <header className="word-maze-header" aria-label="Game navigation">
      <button type="button" className="word-maze-icon-button" onClick={onBack} aria-label="Back to Wonder Lab" title="Back to Wonder Lab">
        <ArrowLeft size={21} aria-hidden="true" />
      </button>
      <div className="word-maze-header-actions">
        {!!levelIndex && <button type="button" className="word-maze-icon-button" onClick={replay} aria-label="Replay from the first maze" title="Replay from the first maze">
          <RotateCcw size={19} aria-hidden="true" />
        </button>}
        <button type="button" className="word-maze-icon-button" onClick={sound.toggle} aria-label={sound.enabled ? 'Mute game sound' : 'Turn on game sound'} title={sound.enabled ? 'Mute game sound' : 'Turn on game sound'}>
          {sound.enabled ? <Volume2 size={19} aria-hidden="true" /> : <VolumeX size={19} aria-hidden="true" />}
        </button>
        <button type="button" className="word-maze-icon-button" onClick={onBackpack} aria-label="My Backpack" title="My Backpack">
          <Backpack size={21} aria-hidden="true" />
        </button>
      </div>
    </header>
    {level
      ? <MazeRound
        key={level.id}
        level={level}
        showHint={showHint}
        paused={paused}
        onCollect={onCollect}
        onCompleteLevel={onCompleteLevel}
        onReplay={replay}
        onBack={onBack}
        onNext={levelIndex === levels.length - 1 ? undefined : advanceLevel}
        unlockSound={sound.unlock}
        playSound={sound.play}
      />
      : <div className="word-maze-playfield">
        <div className="word-maze-status" role="status">
          {progressFailed
            ? <><span>Could not load your maze progress.</span><button type="button" onClick={onRetryProgress}>Retry</button></>
            : 'Opening maze…'}
        </div>
      </div>}
  </section>
}

function MazeRound({
  level, showHint, onCollect, onCompleteLevel, paused, onNext, onReplay, onBack, unlockSound, playSound,
}: Pick<WordMazeProps, 'onCollect' | 'onCompleteLevel' | 'paused' | 'onBack'> & {
  level: MazeLevel
  showHint: boolean
  onNext?: () => void
  onReplay: () => void
  unlockSound: ReturnType<typeof useWordMazeSound>['unlock']
  playSound: ReturnType<typeof useWordMazeSound>['play']
}) {
  const [round, setRound] = useState(() => newRound(level))
  const [pickup, setPickup] = useState<BackpackCardId | null>(null)
  const [completion, setCompletion] = useState<'idle' | 'saving' | 'ready' | 'error'>('idle')
  const live = useRef(round)
  const readingCard = useRef(false)
  const requested = useRef<Direction | null>(null)
  const onCollectRef = useRef(onCollect)
  const board = useRef<HTMLDivElement>(null)
  const cardDialog = useRef<HTMLDialogElement>(null)
  const gesture = useRef<{ pointer: number; x: number; y: number } | null>(null)

  useEffect(() => { onCollectRef.current = onCollect }, [onCollect])

  useEffect(() => {
    for (const { id } of level.cards) {
      const image = new Image()
      image.src = backpackCardImage(id)
    }
  }, [level])

  const saveCompletion = useCallback(() => {
    setCompletion('saving')
    void onCompleteLevel(level.id).then(
      () => setCompletion('ready'),
      () => setCompletion('error'),
    )
  }, [level.id, onCompleteLevel])

  useEffect(() => {
    if (completion !== 'ready' || paused || !onNext) return
    const timer = window.setTimeout(onNext, 650)
    return () => window.clearTimeout(timer)
  }, [completion, onNext, paused])

  useEffect(() => {
    if (!paused) board.current?.focus({ preventScroll: true })
  }, [paused])

  useEffect(() => {
    const dialog = cardDialog.current
    if (pickup && !paused && dialog && !dialog.open) dialog.showModal()
    return () => { if (dialog?.open) dialog.close() }
  }, [pickup, paused])

  function closeCard() {
    readingCard.current = false
    requested.current = null
    cardDialog.current?.close()
    setPickup(null)
    // Let the reader choose a new direction before the maze starts moving again.
    update({ ...live.current, status: 'ready', heading: null })
    board.current?.focus({ preventScroll: true })
  }

  const update = useCallback((next: Round) => {
    live.current = next
    setRound(next)
  }, [])

  const direct = useCallback((direction: Direction) => {
    if (paused || readingCard.current || live.current.status === 'won') return
    unlockSound()
    requested.current = direction
    if (live.current.status === 'ready' || live.current.status === 'caught') {
      if (live.current.tick === 0) playSound('start')
      update({ ...live.current, status: 'playing' })
    }
  }, [paused, playSound, unlockSound, update])

  const waitHere = useCallback(() => {
    if (paused || readingCard.current || live.current.status !== 'playing') return
    requested.current = null
    update({ ...live.current, heading: null })
  }, [paused, update])

  useEffect(() => {
    if (paused || pickup || round.status !== 'playing') return
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden' || readingCard.current) return
      const previous = live.current
      if (previous.status !== 'playing') return
      const { next, foundId } = advance(level, previous, requested.current)
      update(next)
      if (next.status === 'won') {
        playSound('clear')
        saveCompletion()
      }
      if (next.status === 'caught') {
        requested.current = null
        if (!foundId) playSound('caught')
      }
      if (foundId) {
        onCollectRef.current(foundId)
        readingCard.current = true
        setPickup(foundId)
        playSound('card')
      } else if (next.status === 'playing' && (level.portals.has(next.player) && previous.player !== next.player || previous.switchActive !== next.switchActive)) {
        playSound('launch')
      }
    }, 143)
    return () => window.clearInterval(timer)
  }, [level, paused, pickup, playSound, round.status, saveCompletion, update])

  useEffect(() => {
    if (paused) return
    const handleKey = (event: KeyboardEvent) => {
      if (readingCard.current || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return
      if (event.code === 'Space' && event.target === board.current) {
        event.preventDefault()
        waitHere()
        return
      }
      const direction = keyDirections.get(event.key.toLowerCase())
      if (!direction) return
      event.preventDefault()
      direct(direction)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [paused, direct, waitHere])

  function startSwipe(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' && event.isPrimary) {
      gesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY }
    }
  }

  function steerSwipe(event: PointerEvent<HTMLDivElement>) {
    const start = gesture.current
    if (start?.pointer !== event.pointerId) return
    const x = event.clientX - start.x
    const y = event.clientY - start.y
    if (Math.max(Math.abs(x), Math.abs(y)) < 14) return
    gesture.current = null
    direct(Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up'))
  }

  function endSwipe(event: PointerEvent<HTMLDivElement>) {
    if (gesture.current?.pointer !== event.pointerId) return
    gesture.current = null
    if (event.type === 'pointerup') waitHere()
  }

  const foundCard = level.cards.find(card => card.id === pickup)
  const openGate = round.found.size === level.cards.length

  return <>
    <div className="word-maze-playfield">
      <div className="word-maze-board-frame">
        <div
          className="word-maze-board"
          style={boardSize}
          role="group"
          aria-label="Detail Maze game board"
          aria-description={`${level.description} Move with arrow keys, WASD or a swipe. Press Space or tap to wait. Avoid beetles. ${mazeTips[level.id]} Collect five writing moves and one story item to unlock the exit.`}
          data-player-cell={round.player}
          data-hint-top={Math.floor(round.player / width) >= height - 4}
          data-round-status={round.status}
          ref={board}
          tabIndex={0}
          onPointerDown={startSwipe}
          onPointerMove={steerSwipe}
          onPointerUp={endSwipe}
          onPointerCancel={endSwipe}
        >
          <div className="word-maze-tiles" aria-hidden="true">
            {level.cells.map((tile, index) => {
              const feature = level.tileFeatures.get(index)
              const card = level.cardAt.get(index)
              const isSwitch = feature?.kind === 'switch'
              const isPassage = feature?.kind === 'tide-gate' || feature?.kind === 'shutter'
              const light = feature?.kind === 'spotlight' ? spotlightPhase(feature.variant, round.tick) : undefined
              return <span
                className={tile === '#' ? 'word-maze-wall' : 'word-maze-floor'}
                data-wall-trim={tile === '#' ? wallTrim(level.cells, index) : undefined}
                style={tile === '#' ? { '--maze-wall-x': index % width, '--maze-wall-y': Math.floor(index / width) } as CSSProperties : undefined}
                data-feature={feature?.kind}
                data-open={isPassage ? round.openPassages.has(index) : undefined}
                data-active={isSwitch ? round.switchActive : undefined}
                data-variant={isSwitch ? (round.switchActive ? 'iris' : 'amber') : feature?.variant}
                data-light={light}
                title={feature?.direction ? `One-way gate: ${feature.direction}` : light ? 'Searchlight · Wait for it to go dark' : undefined}
                key={index}
              >
                {round.lights.has(index) && <i className="word-maze-light" />}
                {feature?.symbol && <i className="word-maze-feature-icon">{feature.symbol}</i>}
                {card && !round.found.has(card.id) && <i className="word-maze-token" data-item={card.kind === 'Story item'} title={card.term}>
                  <DetailSymbol id={card.id} />
                </i>}
                {tile === 'X' && <i className={openGate ? 'word-maze-exit is-open' : 'word-maze-exit'}>
                  {openGate ? <ArrowRight strokeWidth={3} /> : <LockKeyhole />}
                </i>}
              </span>
            })}
          </div>
          <div className="word-maze-title-mosaic" style={muralPosition} data-unlocked={openGate}>
            <div className="word-maze-title-pixels" aria-hidden="true">
              {titlePixels.map((pixel, index) => <span key={index} data-lit={pixel === '1' || undefined} />)}
            </div>
            <div className="detail-trail" aria-hidden="true">
              {level.cards.map(card => <i key={card.id} data-found={round.found.has(card.id)} data-item={card.kind === 'Story item'}>
                <DetailSymbol id={card.id} />
              </i>)}
            </div>
            <span className="sr-only" role="status">{round.found.size} of {level.cards.length} detail cards found. {openGate && 'Exit open.'}</span>
          </div>
          <div className="word-maze-mover word-maze-player" style={tilePosition(round.player)} data-facing={round.heading ?? 'right'} data-moving={round.status === 'playing' && !!round.heading} data-grace={round.grace > 0} aria-hidden="true">
            <img src="/idea-playground/guide-word-maze-overhead.webp" alt="" draggable={false} />
          </div>
          {round.beetles.map((beetle, index) => <div className="word-maze-mover" style={tilePosition(beetle.cell)} key={index} aria-hidden="true">
            <i className={`word-maze-beetle word-maze-beetle-${index}`} />
          </div>)}
          {!pickup && round.lastCard && round.grace > 0 && round.status === 'ready' && <div className="word-maze-mover word-maze-collection" key={round.lastCard} style={tilePosition(round.player)} aria-hidden="true"><i /></div>}
          {showHint && !pickup && round.found.size === 0 && round.status !== 'caught' && <p className="word-maze-first-hint" role="status">
            Find six cards to open the exit. Dodge the beetles!<br/>
            Use arrows, WASD or a swipe. Press Space or tap to wait.
          </p>}
          {round.status === 'ready' && round.lastCard && (openGate || round.found.size <= 2) && <p className="word-maze-first-hint" role="status">
            {openGate ? 'Exit open! Reach the green arrow.' : round.found.size === 1
              ? 'Move to keep exploring. Your glow protects you for a moment.'
              : mazeTips[level.id]}
          </p>}
          {round.status === 'caught' && round.caughtByLight && <p className="word-maze-searchlight-note" role="status">Searchlight spotted you. Wait until it goes dark.</p>}
          {round.status === 'caught' && !round.caughtByLight && <p className="word-maze-searchlight-note" role="status">Caught! Your cards are safe. Move to try again.</p>}
          {round.status === 'won' && <div className="word-maze-status" role="status">
            {completion === 'error'
              ? <><span>Your progress is waiting to be saved.</span><button type="button" onClick={saveCompletion}>Retry save</button></>
              : onNext ? 'Opening the next maze…' : completion === 'ready' ? <>
                <span>All four mazes complete!</span>
                <div className="detail-finish">
                  <button type="button" onClick={onReplay}><RotateCcw size={16} /> Play again</button>
                  <button type="button" onClick={onBack}>Wonder Lab <ArrowRight size={16} /></button>
                </div>
              </> : 'Saving your progress…'}
          </div>}
        </div>
      </div>
    </div>
    <dialog
      className="word-maze-card-dialog"
      ref={cardDialog}
      aria-label={foundCard ? `Found ${foundCard.term}` : 'Card found'}
      onCancel={event => { event.preventDefault(); closeCard() }}
    >
      {foundCard && <CardSpread key={foundCard.id} card={foundCard} close={closeCard}/>}
    </dialog>
  </>
}
