'use client'

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronDown, Compass } from 'lucide-react'
import { useVillageLanguage } from '@/hooks/use-village-language'
import { villageCopy, type VillagePlace } from '@/lib/village-copy'
import './village-navigation.css'

const images: Record<VillagePlace, string> = {
  writing: 'studio',
  bookshelf: 'bookshelf',
  lab: 'lab',
  camp: 'camp',
  farm: 'farm',
}
type Place = VillagePlace
export type VillageNavId = Place | 'home'
const ids = Object.keys(images) as Place[]

export function VillageNavigation({ active, onVisit, disabled = false }: {
  active: VillageNavId
  onVisit: (id: VillageNavId) => void
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<Place | null>(null)
  const language = useVillageLanguage()
  const copy = villageCopy[language]
  const listId = useId()
  const navigation = useRef<HTMLElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const details = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const proceed = useRef<HTMLButtonElement>(null)
  const buttons = useRef<Partial<Record<Place, HTMLButtonElement | null>>>({})
  useEffect(() => {
    if (!open && !selected) return
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !navigation.current?.contains(event.target)) {
        setOpen(false)
        setSelected(null)
      }
    }
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (navigation.current?.contains(document.activeElement)) {
        if (open) toggle.current?.focus()
        else if (selected) buttons.current[selected]?.focus()
        event.stopPropagation()
      }
      setOpen(false)
      setSelected(null)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', dismiss)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', dismiss)
    }
  }, [open, selected])
  useEffect(() => {
    setOpen(false)
    setSelected(null)
  }, [active, disabled])
  useLayoutEffect(() => {
    if (!open && !selected) return
    const align = () => {
      const compact = window.matchMedia('(max-width: 980px)').matches
      const anchor = compact ? toggle.current : selected ? buttons.current[selected] : null
      const menu = compact ? list.current : details.current
      if (!anchor || !menu) return
      const { left, width, top, bottom } = anchor.getBoundingClientRect()
      const room = document.documentElement.clientWidth
      const ideal = left + (width - menu.offsetWidth) / 2
      const x = Math.max(8, Math.min(ideal, room - menu.offsetWidth - 8))
      const headerBottom = anchor.closest('header')?.getBoundingClientRect().bottom ?? bottom
      const y = Math.max(bottom + 7, headerBottom + 4)
      menu.style.setProperty('--village-menu-left', `${x - left}px`)
      menu.style.setProperty('--village-menu-top', `${y - top}px`)
      menu.style.setProperty('--village-menu-gap', `${y - bottom}px`)
    }
    align()
    window.addEventListener('resize', align)
    return () => window.removeEventListener('resize', align)
  }, [language, open, selected])

  function visit(id: Place) {
    setOpen(false)
    setSelected(null)
    onVisit(id)
  }
  return <nav ref={navigation} className="village-navigation" aria-label={copy.navigation} lang={language} data-open={open && !disabled}
    onPointerLeave={() => {
      if (!open && !navigation.current?.contains(document.activeElement)) setSelected(null)
    }}
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) {
        setOpen(false)
        setSelected(null)
      }
    }}>
    <button ref={toggle} className="village-places-toggle" type="button" aria-expanded={open && !disabled}
      aria-controls={listId} disabled={disabled} onClick={() => {
        setSelected(null)
        setOpen(value => !value)
      }}>
      <Compass size={18} aria-hidden="true" /> {copy.places} <ChevronDown size={14} aria-hidden="true" />
    </button>
    <div className="village-direction-list" id={listId} ref={list}>
      {ids.map(id => {
        const place = copy.destinations[id]
        const expanded = !disabled && selected === id
        const detailId = listId + '-' + id
        return <div className="village-direction-item" data-theme={id} key={id}>
          <button type="button" className="village-direction" data-place={id}
            ref={button => { buttons.current[id] = button }}
            aria-current={active === id ? 'page' : undefined} aria-expanded={expanded} aria-controls={detailId} disabled={disabled}
            onPointerEnter={event => { if (event.pointerType === 'mouse') setSelected(id) }}
            onFocus={event => { if (event.currentTarget.matches(':focus-visible')) setSelected(id) }}
            onClick={event => {
              setSelected(id)
              if (event.detail === 0) requestAnimationFrame(() => proceed.current?.focus())
            }}>
            <span>{place.name}</span><ChevronDown size={13} aria-hidden="true" />
          </button>
          <div ref={expanded ? details : undefined} className="village-nav-detail" id={detailId} hidden={!expanded}>
            {expanded && <>
              <div className="village-nav-detail-art">
                <img src={'/village-scroll/art/hd/' + images[id] + '.webp'} alt="" draggable={false} />
              </div>
              <div className="village-nav-detail-copy">
                <strong>{place.name}</strong>
                <p>{place.description}</p>
                <button ref={proceed} type="button" className="village-nav-go" onClick={() => visit(id)}>
                  {copy.goTo}{place.name}<ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </>}
          </div>
        </div>
      })}
    </div>
  </nav>
}
