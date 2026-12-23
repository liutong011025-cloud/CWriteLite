import type { ArcadeLevel } from './arcade-game-types'

// Draw at a sixteen-unit design size. The same silhouette travels from
// the playfield to the collection meter, even on small screens.
const paths = {
  pen: 'M-6 6L-4 1L3 -6L6 -3L-1 4Z M-3 0L0 3 M1 -4L4 -1',
  key: 'M-6 6L1 -1 M-5 5L-3 7 M-3 3L-1 5 M6 -3A3 3 0 1 1 0 -3A3 3 0 1 1 6 -3',
  clock: 'M6 1A6 6 0 1 1 -6 1A6 6 0 1 1 6 1 M-2 -7H2',
  ticket: 'M-7 -4H7V-1Q4 0 7 1V4H-7V1Q-4 0 -7 -1Z M2 -3V-2 M2 0V1 M2 3V4',
  crane: 'M-7 -1L-4 -2L-2 1L1 -6L2 0L7 -3L3 3L0 5L-3 3L-4 0Z M-2 1L3 3L2 0',
}

const shapes = new Map<string, Path2D>()
export function rewardMark(ctx: CanvasRenderingContext2D, game: 'plot' | 'pop', level: ArcadeLevel,
  slot: number, x: number, y: number, size: number) {
  const item = slot === 1
  const shape = !item ? 'pen' : game === 'plot' ? level ? 'clock' : 'key' : level ? 'crane' : 'ticket'
  let path = shapes.get(shape)
  if (!path) {
    path = new Path2D(paths[shape])
    shapes.set(shape, path)
  }
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 16, size / 16)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.fillStyle = item ? '#ffcf64' : '#fffbce'
  ctx.strokeStyle = '#482b46'
  ctx.lineWidth = shape === 'key' ? 4 : 2
  ctx.stroke(path)
  if (shape !== 'key') ctx.fill(path)
  if (shape === 'clock') {
    ctx.beginPath()
    ctx.moveTo(0, -3)
    ctx.lineTo(0, 1)
    ctx.lineTo(3, 2)
    ctx.stroke()
  }
  if (shape === 'key') {
    ctx.strokeStyle = '#ffdd69'
    ctx.lineWidth = 2
    ctx.stroke(path)
  }
  ctx.restore()
}
