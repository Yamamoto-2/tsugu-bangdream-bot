import { type CanvasRenderingContext2D, DOMMatrix, type Image } from 'skia-canvas'

export function drawCrispImage(ctx: CanvasRenderingContext2D, source: Image,
    x: number, y: number, width: number, height: number): void {
    if (!source.complete || !(source.width > 0 && source.height > 0 && width > 0 && height > 0)) return

    const transform = ctx.currentTransform
    const scaleX = Math.hypot(transform.a, transform.b) || 1
    const scaleY = Math.hypot(transform.c, transform.d) || 1
    const downscale = width * scaleX * 2 <= source.width || height * scaleY * 2 <= source.height
    if (!downscale && ctx.imageSmoothingEnabled) {
        ctx.drawImage(source, x, y, width, height)
        return
    }
    const pattern = downscale ? ctx.createPattern(source, 'no-repeat') : null

    ctx.save()
    ctx.imageSmoothingEnabled = true
    if (pattern) {
        pattern.setTransform(new DOMMatrix([width / source.width, 0, 0, height / source.height, x, y]))
        ctx.imageSmoothingQuality = 'low'
        ctx.fillStyle = pattern
        ctx.fillRect(x, y, width, height)
    } else {
        if (downscale) ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(source, x, y, width, height)
    }
    ctx.restore()
}
