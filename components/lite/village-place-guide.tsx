'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FocusEvent, PointerEvent, RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useVillageLanguage } from '@/hooks/use-village-language'
import { villageCopy, type VillagePlace } from '@/lib/village-copy'
import './village-place-guide.css'

type Place = VillagePlace
type ActivePlace = { place: Place; anchor: HTMLElement }
const poseSize: Record<Place, [number, number]> = {
  writing: [240, 360], bookshelf: [828, 1326], lab: [1182, 1127], camp: [1105, 1279], farm: [1009, 1286],
}
const guideArt = (place: Place) => '/village-scroll/art/guides/' + place + '.webp'

export function useVillagePlaceGuide(stage: RefObject<HTMLElement | null>) {
  const copy = villageCopy[useVillageLanguage()]
  const [hovered, setHovered] = useState<ActivePlace | null>(null)
  const [focused, setFocused] = useState<ActivePlace | null>(null)
  useEffect(() => {
    const scene = stage.current
    if (!scene) return
    const nearby = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const place = (entry.target as HTMLElement).dataset.villagePlace as Place
        if (place in poseSize) {
          const img = new Image()
          img.decoding = 'async'
          img.fetchPriority = 'low'
          img.src = guideArt(place)
          void img.decode().catch(() => {})
        }
        nearby.unobserve(entry.target)
      }
    }, { rootMargin: '60% 75%' })
    scene.querySelectorAll('[data-village-place]').forEach(item => nearby.observe(item))
    return () => nearby.disconnect()
  }, [stage])

  function clear() { setHovered(null); setFocused(null) }
  const active = hovered || focused
  useEffect(() => {
    if (!active) return
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') clear() }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [active])

  function bindPlace(place: Place | 'journey' | undefined) {
    if (!place || place === 'journey') return {}
    return {
      'data-village-place': place,
      'data-guided': active?.place === place || undefined,
      'aria-description': copy.destinations[place].guide,
      onPointerEnter: (event: PointerEvent<HTMLElement>) => {
        if (event.pointerType !== 'touch') setHovered({ place, anchor: event.currentTarget })
      },
      onPointerLeave: () => setHovered(current => current?.place === place ? null : current),
      onFocus: (event: FocusEvent<HTMLElement>) => {
        if (event.currentTarget.matches(':focus-visible')) setFocused({ place, anchor: event.currentTarget })
      },
      onBlur: () => setFocused(current => current?.place === place ? null : current),
    }
  }
  return { stage, active, bindPlace }
}

type Box = { left: number; top: number; right: number; bottom: number }
function overlap(a: Box, b: Box) {
  return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
    * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
}
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))

// Both plates keep the same vertical framing. The wide plate extends the sides,
// so project its separate bench anchor through the image's cover crop.
function benchSeat(meadow: HTMLImageElement) {
  const rect = meadow.getBoundingClientRect()
  let width = rect.width, height = rect.height
  const style = getComputedStyle(meadow)
  const sourceRatio = (meadow.naturalWidth || 1024) / (meadow.naturalHeight || 1536)
  if (style.objectFit === 'cover') {
    width = Math.max(rect.width, rect.height * sourceRatio)
    height = width / sourceRatio
  }
  const seat = sourceRatio > .85
    ? { x: 256 / 660, y: 431 / 660, width: 42 / 660 }
    : { x: 214 / 660, y: 646 / 990, width: 64 / 660 }
  const [alignX, alignY] = style.objectPosition.split(' ').map(value => parseFloat(value) / 100)
  return {
    x: rect.left + (rect.width - width) * alignX + width * seat.x,
    y: rect.top + (rect.height - height) * alignY + height * seat.y,
    width: width * seat.width,
  }
}

type Contact = { x: number; y: number; width: number; poseX: number; poseY: number }
function characterContact(place: Place, landmark: DOMRect, resting: DOMRect, meadow: HTMLImageElement): Contact {
  if (place === 'writing') return {
    x: resting.left + resting.width * .5, y: resting.bottom, width: resting.width * .49,
    poseX: .5, poseY: .99,
  }
  if (place === 'bookshelf') return { ...benchSeat(meadow), poseX: .40, poseY: .855 }
  // X and Y are contact points painted in each landmark's own image coordinates.
  // poseX and poseY name the corresponding body/prop point in the transparent pose.
  const points = {
    lab: { x: .574, y: .93, width: .34, poseX: .48, poseY: .91 },
    camp: { x: .74, y: .78, width: .51, poseX: .79, poseY: .925 },
    farm: { x: .765, y: .725, width: .315, poseX: .014, poseY: .83 },
  }
  const p = points[place]
  return {
    x: landmark.left + landmark.width * p.x, y: landmark.top + landmark.height * p.y,
    width: landmark.width * p.width, poseX: p.poseX, poseY: p.poseY,
  }
}

function placeSpeech(speech: HTMLElement, bear: DOMRect, target: DOMRect, world: DOMRect, blocks: Box[], headerBottom: number) {
  const w = speech.offsetWidth, h = speech.offsetHeight
  const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight
  const gap = 9, padding = 8
  const head = bear.top + bear.height * .28
  const center = (bear.left + bear.right) / 2
  const candidates = [
    { x: bear.right + gap, y: head - h * .45, tail: 'left' },
    { x: bear.left - gap - w, y: head - h * .45, tail: 'right' },
    { x: center - w * .5, y: bear.top - gap - h, tail: 'bottom' },
    { x: center - w * .5, y: bear.bottom + gap, tail: 'top' },
  ]
  let bestScore = Infinity
  for (const [priority, candidate] of candidates.entries()) {
    const x = clamp(candidate.x, Math.max(0, world.left) + padding, Math.min(vw, world.right) - padding - w)
    const y = clamp(candidate.y, Math.max(headerBottom, world.top) + padding, Math.min(vh, world.bottom) - h - padding)
    const box = { left: x, top: y, right: x + w, bottom: y + h }
    const crowding = blocks.reduce((total, block) => total + overlap(box, block), 0)
    const score = overlap(box, bear) * 50 + overlap(box, target) * 4 + crowding
      + (Math.abs(x - candidate.x) + Math.abs(y - candidate.y)) * 8 + priority * 10
    if (score < bestScore) {
      bestScore = score
      speech.style.left = Math.round(x - bear.left) + 'px'
      speech.style.top = Math.round(y - bear.top) + 'px'
      speech.dataset.tail = candidate.tail
    }
  }
}

function ActiveGuide({ active: { place, anchor }, stage }: {
  active: ActivePlace
  stage: RefObject<HTMLElement | null>
}) {
  const ref = useRef<HTMLDivElement>(null)
  const copy = villageCopy[useVillageLanguage()]
  useLayoutEffect(() => {
    const guide = ref.current, scene = stage.current
    const meadow = scene?.querySelector<HTMLImageElement>('.village-meadow')
    const resting = scene?.querySelector<HTMLElement>('.village-piece-bear')
    const building = anchor.querySelector<HTMLElement>('.village-illustration') || anchor
    const bear = guide?.querySelector('img'), speech = guide?.querySelector('span')
    if (!guide || !scene || !meadow || !resting || !bear || !speech) return
    let frame = 0
    const update = () => {
      frame = 0
      const world = scene.getBoundingClientRect(), target = building.getBoundingClientRect()
      const header = scene.closest('.cwrite-scroll-village')?.querySelector('.village-home-header')
      const headerBottom = header?.getBoundingClientRect().bottom ?? 0
      const contact = characterContact(place, target, resting.getBoundingClientRect(), meadow)
      guide.style.width = contact.width + 'px'
      const height = bear.getBoundingClientRect().height
      guide.style.left = (contact.x - world.left - contact.width * contact.poseX) + 'px'
      guide.style.top = (contact.y - world.top - height * contact.poseY) + 'px'
      const rect = bear.getBoundingClientRect()
      const blocks = Array.from(scene.querySelectorAll<HTMLElement>(
        '[data-village-place], .village-fixed-sign, .village-piece-motto'
      )).filter(item => item !== anchor).map(item => item.getBoundingClientRect())
      placeSpeech(speech, rect, target, world, blocks, headerBottom)
      guide.style.visibility = 'visible'
      // Bubble positioning never moves the character away from its prop.
      speech.style.visibility = overlap(rect, { left: 0, top: headerBottom,
        right: document.documentElement.clientWidth, bottom: document.documentElement.clientHeight }) ? 'visible' : 'hidden'
      if (building.getAnimations().some(animation => animation.playState === 'running')) schedule()
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(update) }
    const resize = new ResizeObserver(schedule)
    for (const element of [scene, meadow, resting, anchor, guide, speech]) resize.observe(element)
    const changes = new MutationObserver(schedule)
    // The motion controller moves these pieces through CSS custom properties while scrolling.
    for (const item of [anchor, resting]) changes.observe(item, { attributes: true, attributeFilter: ['style'] })
    update()
    window.addEventListener('scroll', schedule, { capture: true, passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      changes.disconnect()
      window.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
    }
  }, [place, anchor, stage])

  if (!stage.current) return null
  return createPortal(<div className="village-place-guide" data-pose={place} ref={ref} aria-hidden="true">
    <img className="village-guide-bear" src={guideArt(place)} width={poseSize[place][0]} height={poseSize[place][1]} alt="" draggable={false} />
    <span className="village-guide-speech">{copy.destinations[place].guide}</span>
  </div>, stage.current)
}

export function VillagePlaceGuide({ guide }: { guide: ReturnType<typeof useVillagePlaceGuide> }) {
  return guide.active ? <ActiveGuide key={guide.active.place} stage={guide.stage} active={guide.active} /> : null
}
