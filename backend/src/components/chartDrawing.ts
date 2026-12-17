import { join } from 'node:path'
import { type CanvasRenderingContext2D as Context, type Image, loadImage } from 'skia-canvas'
import { drawCrispImage } from '../image/resample'
import type { FeverRange } from './previewChart'

const skins = ['Single', 'SingleOff', 'Skill', 'Long', 'Tick', 'Flick', 'FlickTop', 'LeftArrow', 'LeftArrowEnd', 'RightArrow', 'RightArrowEnd'] as const
type Sprites = Record<typeof skins[number], Image>
let sprites: Promise<Sprites>

export const chartBackground = {
    field: '#02060c',
    lane: '#060d17',
    centerLane: '#0d1929',
} as const

export function loadSprites(assetsRootPath: string) {
    return sprites ??= Promise.all(skins.map(async name => [
        name, await loadImage(join(assetsRootPath, 'SongChart', 'note', name + '.png')),
    ])).then(entries => Object.fromEntries(entries) as Sprites).catch(error => {
        sprites = undefined
        throw error
    })
}

interface Glyph {
    type: 'Single' | 'SingleOff' | 'Skill' | 'Flick' | 'Long' | 'Tick'
    direction?: 'Left' | 'Right'
    width?: number
    charge?: boolean
}

export function drawNote(ctx: Context, images: Sprites, row: Glyph, x: number, y: number, lane: number) {
    const draw = (image: Image, cx: number, cy: number, width = lane) => {
        const height = Math.max(lane * 0.13, width * image.height / image.width)
        drawCrispImage(ctx, image, cx - width / 2, cy - height / 2, width, height)
    }
    if (row.direction) {
        const left = row.direction === 'Left'
        const dx = left ? -lane : lane
        const count = row.width ?? 1
        for (let i = 0; i < count; i++) draw(left ? images.LeftArrow : images.RightArrow, x + i * dx, y)
        draw(left ? images.LeftArrowEnd : images.RightArrowEnd, x + dx * (count - 0.3), y, lane * 0.4)
    } else if (row.type === 'Flick') {
        draw(images.Flick, x, y)
        draw(images.FlickTop, x, y - lane * 0.31, lane * 0.56)
    } else {
        draw(images[row.type], x, y)
    }
    if (row.charge) {
        ctx.beginPath()
        ctx.ellipse(x, y, lane * 0.49, lane * (row.type === 'Tick' ? 0.13 : 0.22), 0, 0, 2 * Math.PI)
        ctx.strokeStyle = '#55ffe1'
        ctx.lineWidth = lane / 16
        ctx.stroke()
    }
}

export const feverRailColor = '#d3aa65'

// Use the same 4 px outline as the existing left lane edge.
export function drawFeverRail(ctx: Context, fever: FeverRange | undefined, column: {
    start: number, end: number, left: number, y: (time: number) => number
}) {
    if (!fever) return
    const start = Math.max(fever.start, column.start)
    const end = Math.min(fever.end, column.end)
    if (start >= end) return
    ctx.fillStyle = feverRailColor
    ctx.fillRect(column.left - 2, column.y(end), 4, column.y(start) - column.y(end))
}

// Clip each ribbon to the column so the next column continues the same path.
export function drawRibbons(ctx: Context, paths: { lane: number, time: number }[][], column: {
    start: number, end: number, left: number, right: number,
    lane: number, x: (lane: number) => number, y: (time: number) => number
}) {
    const { start, end, left, right, lane, x, y } = column
    const half = lane * 0.39
    ctx.save()
    ctx.beginPath()
    ctx.rect(left, y(end), right - left, y(start) - y(end))
    ctx.clip()
    ctx.fillStyle = '#25c13176'
    for (const path of paths) {
        if (path[0].time >= end || path[path.length - 1].time <= start) continue
        ctx.beginPath()
        ctx.moveTo(x(path[0].lane) - half, y(path[0].time))
        for (let i = 1; i < path.length; i++) ctx.lineTo(x(path[i].lane) - half, y(path[i].time))
        for (let i = path.length - 1; i >= 0; i--) ctx.lineTo(x(path[i].lane) + half, y(path[i].time))
        ctx.closePath()
        ctx.fill()
    }
    ctx.restore()
}
