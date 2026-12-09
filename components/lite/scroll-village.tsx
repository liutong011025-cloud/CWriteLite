'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { ChevronDown, Home } from 'lucide-react'
import { useVillageLanguage } from '@/hooks/use-village-language'
import exportedLayout from '@/lib/village-scroll-layout.json'
import { villageCopy } from '@/lib/village-copy'
import { VillagePlaceGuide, useVillagePlaceGuide } from './village-place-guide'
import { useVillageMotion, type VillageLayout } from './village-scroll-motion'
import { VillageNavigation, type VillageNavId } from './village-navigation'
import { StorySiteHeader } from './story-site-header'
import './scroll-village.css'

type VillageDestination = Exclude<VillageNavId, 'home'>
type Layer = keyof typeof exportedLayout.layers
const art = '/village-scroll/art/'
const destination: Partial<Record<Layer, VillageDestination>> = {
  studio: 'writing', bookshelf: 'bookshelf', lab: 'lab', camp: 'camp', farm: 'farm',
}

// Positions are the centre of each object's footprint, as a percentage of the full scene.
const wide: VillageLayout<Layer> = {
  ...exportedLayout.layers,
  studio: { ...exportedLayout.layers.studio, y: 33.2 },
  bear: { ...exportedLayout.layers.bear, y: 36.8 },
}
const narrow: VillageLayout<Layer> = {
  motto: { x: 75, y: 12, width: 43 },
  studio: { x: 67, y: 32.7, width: 56 }, bear: { x: 29, y: 35.1, width: 43 },
  bookshelf: { x: 28, y: 53.8, width: 52 }, lab: { x: 72.5, y: 59, width: 49.5 },
  plane: { x: 85, y: 44.5, width: 10 }, farPlane: { x: 67, y: 42.2, width: 7 },
  camp: { x: 72, y: 78.5, width: 48 }, fire: { x: 48, y: 79.2, width: 16 },
  farm: { x: 32.5, y: 91.2, width: 58 }, sapling: { x: 68, y: 89.4, width: 13 },
}
const order = Object.keys(exportedLayout.layers) as Layer[]
const compactQuery = '(max-aspect-ratio: 4/5)'
const compactScreen = () => window.matchMedia(compactQuery).matches
function subscribeToShape(notify: () => void) {
  const query = window.matchMedia(compactQuery)
  query.addEventListener('change', notify)
  return () => query.removeEventListener('change', notify)
}

function sprite(file: string, className?: string) {
  return <img className={className} src={file.startsWith('/') ? file : art + file} alt="" draggable={false} />
}

function Illustration({ id, motto }: { id: Layer; motto: string[] }) {
  switch (id) {
    case 'motto': return <span className="village-motto">{motto[0]}<br />{motto[1]}</span>
    case 'bear': case 'lab': case 'camp': case 'farm': return sprite('hd/' + id + '.webp')
    case 'studio': case 'bookshelf': return <>
      {sprite('hd/' + id + '-dark.webp')}{sprite('hd/' + id + '.webp', 'village-lit-windows')}
      <span className="village-window-halos" />
    </>
    case 'plane': case 'farPlane': return sprite('hd/paper-plane.webp', 'village-airmail')
    case 'fire': return <>
      {sprite('hd/coals.webp', 'village-embers')}
      <span className="village-firelight" />
      {sprite('hd/flame.webp', 'village-flame')}
      <span className="village-sparks" aria-hidden="true"><i/><i/><i/></span>
    </>
    case 'sapling': return <span className="village-tree-growth">
      {sprite('sapling.webp', 'village-tree-grown')}{sprite('/tree2.webp', 'village-tree-young')}
    </span>
  }
}

export function ScrollVillage({ onVisit, controls }: {
  onVisit: (destination: VillageDestination) => void
  controls?: ReactNode
}) {
  const stage = useRef<HTMLDivElement>(null)
  const landscape = useRef<HTMLImageElement>(null)
  const compact = useSyncExternalStore(subscribeToShape, compactScreen, () => false)
  const language = useVillageLanguage()
  const copy = villageCopy[language]
  const layout = compact ? narrow : wide
  const guide = useVillagePlaceGuide(stage)
  const [ready, setReady] = useState(false)
  const [nearTop, setNearTop] = useState(true)
  useEffect(() => {
    const image = landscape.current
    if (image?.complete) setReady(true)
  }, [])
  useEffect(() => {
    const update = () => setNearTop(window.scrollY < 80)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])
  const scroll = (top: number) => window.scrollTo({
    top,
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  })
  useVillageMotion(stage, layout)
  return <section className="cwrite-scroll-village" aria-label={copy.village}>
    <StorySiteHeader className="site-destination-header village-home-header" onHome={() => scroll(0)}
      leading={<button className="header-back-button village-home-link" type="button" aria-label={copy.home} onClick={() => scroll(0)}>
        <Home size={18} aria-hidden="true" /><span>{copy.home}</span>
      </button>}
      actions={controls}>
      <VillageNavigation active="home" onVisit={id => { if (id !== 'home') onVisit(id) }} />
    </StorySiteHeader>
    <div className="village-home-frame">
      <div className="village-world" ref={stage} tabIndex={-1} data-ready={ready} data-guiding={Boolean(guide.active)}>
        <picture>
          <source media="(min-width: 760px)" srcSet={art + 'meadow-wide.webp'} />
          <img ref={landscape} className="village-meadow" src={art + 'meadow-portrait.webp'} alt=""
            fetchPriority="high" width={1024} height={1536} onLoad={() => setReady(true)} onError={() => setReady(true)} draggable={false} />
        </picture>
        <div className="village-fixed-sign">
          <img src={art + 'sign.webp'} alt="" draggable={false} />
          <img className="village-native-logo" src="/logobig.webp" width={512} height={273} alt="CWrite Creative" draggable={false} />
        </div>
        {nearTop && <button type="button" className="village-scroll-cue"
          onClick={event => {
            if (event.detail === 0) stage.current?.focus({ preventScroll: true })
            scroll(window.scrollY + window.innerHeight * .60)
          }}>
          {copy.explore} <ChevronDown size={20} strokeWidth={2.6} aria-hidden="true" />
        </button>}
        {order.map(id => {
          const place = destination[id]
          const pos = layout[id]
          const props = {
            className: 'village-piece village-piece-' + id,
            'data-village-layer': id,
            style: {
              left: pos.x + '%', top: pos.y + '%', width: pos.width + '%',
              maxWidth: 'calc(' + pos.width + ' * var(--village-unit-cap))',
            },
            ...guide.bindPlace(place),
          }
          const content = <span className="village-illustration"><Illustration id={id} motto={copy.motto} /></span>
          return place
            ? <button key={id} {...props} type="button" aria-label={copy.goTo + copy.destinations[place].name} onClick={() => onVisit(place)}>{content}</button>
            : <div key={id} {...props} aria-hidden={id !== 'motto' || undefined}>{content}</div>
        })}
      </div>
    </div>
    <VillagePlaceGuide guide={guide} />
  </section>
}
