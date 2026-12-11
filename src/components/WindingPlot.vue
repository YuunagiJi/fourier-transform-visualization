<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { clamp, formatNumber, niceStep } from '../core/format'
import { canvasTheme, type CurvePaletteName, type ThemeName } from '../core/theme'
import type { PrefixCentroid, Signal, Winding } from '../core/types'

const props = defineProps<{
  signal: Signal | null
  winding: Winding | null
  centroid: PrefixCentroid | null
  progress: number
  showSamples: boolean
  theme: ThemeName
  palette: CurvePaletteName
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
let context: CanvasRenderingContext2D | null = null
let resizeObserver: ResizeObserver | null = null
let width = 0
let height = 0
let rafId = 0



function scheduleDraw(): void {
  if (rafId) return
  rafId = requestAnimationFrame(() => {
    rafId = 0
    draw()
  })
}

function resizeCanvas(): void {
  const canvas = canvasRef.value
  if (!canvas) return
  const rect = canvas.getBoundingClientRect()
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const nextWidth = Math.max(1, Math.round(rect.width))
  const nextHeight = Math.max(1, Math.round(rect.height))
  const nextPixelWidth = Math.round(nextWidth * dpr)
  const nextPixelHeight = Math.round(nextHeight * dpr)

  if (
    width === nextWidth &&
    height === nextHeight &&
    canvas.width === nextPixelWidth &&
    canvas.height === nextPixelHeight
  ) {
    scheduleDraw()
    return
  }

  width = nextWidth
  height = nextHeight
  canvas.width = nextPixelWidth
  canvas.height = nextPixelHeight
  context = canvas.getContext('2d')
  context?.setTransform(dpr, 0, 0, dpr, 0, 0)
  scheduleDraw()
}

function colorFor(progressRatio: number, palette: ReturnType<typeof canvasTheme>): string {
  const t = clamp(progressRatio, 0, 1)
  let delta = palette.hueEnd - palette.hueStart
  if (delta < -180) delta += 360
  else if (delta > 180) delta -= 360
  const hue = ((palette.hueStart + delta * t) % 360 + 360) % 360
  return `hsl(${hue.toFixed(1)} ${palette.saturation}% ${palette.lightness}%)`
}

function drawEmpty(ctx: CanvasRenderingContext2D, color: string): void {
  ctx.fillStyle = color
  ctx.font = '12px ui-sans-serif, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('等待函数分析…', width / 2, height / 2)
}

function draw(): void {
  const ctx = context
  if (!ctx) return

  ctx.clearRect(0, 0, width, height)
  const palette = canvasTheme(props.theme, props.palette)
  const signal = props.signal
  const winding = props.winding
  if (!signal || !winding || winding.z.length < 2) {
    drawEmpty(ctx, palette.muted)
    return
  }

  const n = signal.t.length
  const radius = winding.viewRadius > 0 ? winding.viewRadius : 1
  const available = Math.max(1, Math.min(width, height) / 2 - 24)
  const scale = available / radius
  const cx = width / 2
  const cy = height / 2
  const xToPixel = (real: number) => cx + real * scale
  const yToPixel = (imaginary: number) => cy - imaginary * scale

  const gridStep = niceStep(radius * 2, 6)
  ctx.save()
  ctx.beginPath()
  ctx.rect(10, 10, width - 20, height - 20)
  ctx.clip()

  for (let value = Math.ceil(-radius / gridStep) * gridStep; value <= radius; value += gridStep) {
    const x = xToPixel(value)
    const y = yToPixel(value)
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
    ctx.strokeStyle = palette.grid
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
  }

  ctx.beginPath()
  ctx.moveTo(0, cy)
  ctx.lineTo(width, cy)
  ctx.strokeStyle = palette.axis
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(cx, 0)
  ctx.lineTo(cx, height)
  ctx.stroke()

  const endIndex = clamp(Math.floor(props.progress * n), 1, n)

  if (props.progress < 0.999) {
    ctx.beginPath()
    for (let k = 0; k < n; k += 1) {
      const x = xToPixel(winding.z[2 * k]!)
      const y = yToPixel(winding.z[2 * k + 1]!)
      if (k === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.strokeStyle = palette.ghost
    ctx.lineWidth = 1
    ctx.stroke()
  }

  const chunkSize = Math.max(1, Math.floor(n / 64))
  for (let start = 0; start < endIndex; start += chunkSize) {
    const chunkEnd = Math.min(endIndex - 1, start + chunkSize)
    ctx.beginPath()
    ctx.moveTo(xToPixel(winding.z[2 * start]!), yToPixel(winding.z[2 * start + 1]!))
    for (let k = start + 1; k <= chunkEnd; k += 1) {
      ctx.lineTo(xToPixel(winding.z[2 * k]!), yToPixel(winding.z[2 * k + 1]!))
    }
    const middle = (start + chunkEnd) / 2
    ctx.strokeStyle = colorFor(middle / Math.max(1, n - 1), palette)
    ctx.lineWidth = 2
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.stroke()
  }

  if (props.showSamples) {
    const stride = Math.max(1, Math.floor(n / 220))
    for (let k = 0; k < endIndex; k += stride) {
      ctx.beginPath()
      ctx.arc(
        xToPixel(winding.z[2 * k]!),
        yToPixel(winding.z[2 * k + 1]!),
        1.55,
        0,
        Math.PI * 2,
      )
      ctx.fillStyle = colorFor(k / Math.max(1, n - 1), palette)
      ctx.globalAlpha = 0.62
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  const currentIndex = endIndex - 1
  const currentX = xToPixel(winding.z[2 * currentIndex]!)
  const currentY = yToPixel(winding.z[2 * currentIndex + 1]!)

  const centroid = props.centroid
  if (centroid && Number.isFinite(centroid.centroidRe) && Number.isFinite(centroid.centroidIm)) {
    const cRe = centroid.centroidRe
    const cIm = centroid.centroidIm
    const cX = xToPixel(cRe)
    const cY = yToPixel(cIm)
    const cMag = Math.hypot(cRe, cIm)

    if (cMag > 1e-9) {
      ctx.beginPath()
      ctx.arc(cx, cy, cMag * scale, 0, Math.PI * 2)
      ctx.strokeStyle = palette.amberSoft
      ctx.lineWidth = 1
      ctx.setLineDash([4, 5])
      ctx.stroke()
      ctx.setLineDash([])
    }

    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.lineTo(cX, cY)
    ctx.strokeStyle = palette.amber
    ctx.lineWidth = 1.6
    ctx.stroke()

    ctx.beginPath()
    ctx.moveTo(10, cY)
    ctx.lineTo(width - 10, cY)
    ctx.moveTo(cX, 10)
    ctx.lineTo(cX, height - 10)
    ctx.strokeStyle = palette.amberSoft
    ctx.lineWidth = 1
    ctx.setLineDash([3, 6])
    ctx.stroke()
    ctx.setLineDash([])

    ctx.beginPath()
    ctx.arc(cX, cY, 5, 0, Math.PI * 2)
    ctx.fillStyle = palette.amber
    ctx.shadowColor = palette.amberGlow
    ctx.shadowBlur = 14
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.strokeStyle = palette.ink
    ctx.lineWidth = 1.5
    ctx.stroke()

    ctx.fillStyle = palette.amber
    ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'bottom'
    ctx.fillText('C', cX + 8, cY - 7)
  }

  ctx.beginPath()
  ctx.arc(currentX, currentY, 5.5, 0, Math.PI * 2)
  ctx.fillStyle = palette.ink
  ctx.fill()
  ctx.strokeStyle = palette.paper
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(cx, cy, 2.2, 0, Math.PI * 2)
  ctx.fillStyle = palette.muted
  ctx.fill()

  ctx.restore()

  ctx.fillStyle = palette.muted
  ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'bottom'
  ctx.fillText('Re', width - 14, cy - 7)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText('Im', cx + 7, 12)

  if (Math.abs(radius) > 0) {
    ctx.fillStyle = palette.faint
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(`|z| ≤ ${formatNumber(signal.maxAbs, 3)}`, 14, 12)
  }
}

watch(() => props.signal, scheduleDraw)
watch(() => props.winding, scheduleDraw)
watch(() => props.centroid, scheduleDraw)
watch(() => props.progress, scheduleDraw)
watch(() => props.showSamples, scheduleDraw)
watch(() => props.theme, scheduleDraw)
watch(() => props.palette, scheduleDraw)

onMounted(() => {
  resizeObserver = new ResizeObserver(resizeCanvas)
  if (canvasRef.value) resizeObserver.observe(canvasRef.value)
  resizeCanvas()
})

onUnmounted(() => {
  resizeObserver?.disconnect()
  if (rafId) cancelAnimationFrame(rafId)
})
</script>

<template>
  <canvas ref="canvasRef" class="plot-canvas" aria-label="复平面缠绕图与质心" />
</template>

<style scoped>
.plot-canvas {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
}
</style>
