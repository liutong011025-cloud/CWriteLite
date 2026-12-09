'use client'

import { useEffect, type RefObject } from 'react'
export type VillageLayout<K extends string = string> = Record<K, { x: number; y: number; width: number }>

const arrivals = { bookshelf: -1, lab: 1, camp: 1, farm: -1 } as const
type Place = keyof typeof arrivals
const places = Object.keys(arrivals) as Place[]
const clamp = (n: number) => Math.min(1, Math.max(0, n))
function ease(n: number) { const t = clamp(n); return t * t * (3 - 2 * t) }

// Each landmark and its illustrated effect share a single scroll position.
export function useVillageMotion(stage: RefObject<HTMLElement | null>, layout: VillageLayout) {
  useEffect(() => {
    const scene = stage.current
    if (!scene) return
    const items = Object.fromEntries(Array.from(scene.querySelectorAll<HTMLElement>('[data-village-layer]'),
      item => [item.dataset.villageLayer!, item]))
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const target = { bookshelf: 0, lab: 0, camp: 0, farm: 0 }
    const shown = { ...target }
    let frame = 0, geometryDirty = true, firstPaint = true, distance = 0, lastFrame = 0
    function schedule() { if (!frame) frame = requestAnimationFrame(paint) }
    function measureNextFrame() { geometryDirty = true; schedule() }
    function paint(now: number) {
      frame = 0
      if (!scene) return
      const still = motion.matches
      if (geometryDirty) {
        geometryDirty = false
        const { top, height, width } = scene.getBoundingClientRect()
        const view = document.documentElement.clientHeight
        // offsetHeight is the unanimated footprint. Measuring the moving sprite
        // would feed the arrival transform back into its own scroll threshold.
        distance = Math.min(width * .42, 660)
        for (const id of places) {
          const centerInScene = height * layout[id].y / 100 - items[id].offsetHeight * .5
          const center = (top + centerInScene) / view
          const lower = id === 'camp' || id === 'farm'
          // Land both foreground buildings before the pond reaches the bottom of the viewport.
          const finish = lower ? Math.max(.65, (view - height + centerInScene) / view + .10) : .42
          const start = lower ? Math.max(1.02, finish + .28) : .93
          target[id] = still ? 1 : ease((start - center) / (start - finish))
        }
      }
      // A short common easing also keeps wheel notches and trackpads visually consistent.
      const mix = still || firstPaint ? 1 : 1 - Math.exp(-Math.min(now - lastFrame, 80) / 64)
      firstPaint = false
      lastFrame = now
      let moving = false
      for (const id of places) {
        const delta = target[id] - shown[id]
        shown[id] = Math.abs(delta) < .002 ? target[id] : shown[id] + delta * mix
        moving ||= shown[id] !== target[id]
        const remaining = 1 - shown[id], style = items[id].style
        style.setProperty('--enter-x', arrivals[id] * remaining * distance + 'px')
        style.setProperty('--enter-y', remaining * 35 + 'px')
        style.setProperty('--enter-size', String(1 - remaining * .23))
        style.setProperty('--enter-opacity', String(shown[id]))
      }
      const { lab: flight, camp: fire, farm: tree } = shown
      const values: Record<string, number | string> = {
        '--fire': fire, '--kindling': .08 + fire * .92,
        '--growth': tree, '--sprout-size': .17 + tree * .83, '--canopy': ease((tree - .36) / .64),
        '--flight': flight, '--far-flight': flight,
        '--plane-dx': ((1 - flight) * -86) + 'vw',
        '--plane-dy': ((1 - flight) * 28 - Math.sin(flight * Math.PI * 2) * 7) + 'vh',
        '--plane-bank': ((1 - flight) * -18 + Math.sin(flight * Math.PI * 2) * 29) + 'deg',
        '--far-dx': ((1 - flight) * 45) + 'vw',
        '--far-dy': (-Math.sin(flight * Math.PI) * 13) + 'vh',
      }
      for (const [key, value] of Object.entries(values)) scene.style.setProperty(key, String(value))
      if (moving) schedule()
    }
    const observer = new ResizeObserver(measureNextFrame)
    observer.observe(scene)
    for (const item of Object.values(items)) observer.observe(item)
    paint(performance.now())
    window.addEventListener('scroll', measureNextFrame, { passive: true, capture: true })
    window.addEventListener('resize', measureNextFrame)
    motion.addEventListener('change', measureNextFrame)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('scroll', measureNextFrame, true)
      window.removeEventListener('resize', measureNextFrame)
      motion.removeEventListener('change', measureNextFrame)
    }
  }, [stage, layout])
}
