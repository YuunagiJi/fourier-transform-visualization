<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { clamp, formatAxis, formatNumber, niceStep } from '../core/format'
import { canvasTheme, type CurvePaletteName, type ThemeName } from '../core/theme'
import type { Signal } from '../core/types'

const props = defineProps<{
  signal: Signal | null
  progress: number
  theme: ThemeName
  palette: CurvePaletteName
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
let context: CanvasRenderingContext2D | null = null
let resizeObserver: ResizeObserver | null = null
let width = 0
let height = 0
let rafId = 0

const MARGIN = { left: 48, right: 16, top: 18, bottom: 28 }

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
  if (!signal) {
    drawEmpty(ctx, palette.muted)
    return
  }

  const plotWidth = Math.max(1, width - MARGIN.left - MARGIN.right)
  const plotHeight = Math.max(1, height - MARGIN.top - MARGIN.bottom)
  const tSpan = signal.t1 - signal.t0
  if (!(tSpan > 0)) return

  let minY = Infinity
  let maxY = -Infinity
  for (let i = 0; i < signal.raw.length; i += 1) {
    const value = signal.raw[i]!
    if (value < minY) minY = value
    if (value > maxY) maxY = value
  }
  if (!Number.isFinite(minY) || !Number.isFinite(maxY)) return
  if (maxY - minY < 1e-12) {
    minY -= 1
    maxY += 1
  } else {
    const pad = (maxY - minY) * 0.14
    minY -= pad
    maxY += pad
  }

  const xToPixel = (t: number) => MARGIN.left + ((t - signal.t0) / tSpan) * plotWidth
  const yToPixel = (value: number) =>
    MARGIN.top + ((maxY - value) / (maxY - minY)) * plotHeight

  const yStep = niceStep(maxY - minY, 4)
  const xStep = niceStep(tSpan, 4)

  ctx.save()
  ctx.beginPath()
  ctx.rect(MARGIN.left, MARGIN.top, plotWidth, plotHeight)
  ctx.clip()

  for (let value = Math.ceil(minY / yStep) * yStep; value <= maxY; value += yStep) {
    const y = yToPixel(value)
    ctx.beginPath()
    ctx.moveTo(MARGIN.left, y)
    ctx.lineTo(MARGIN.left + plotWidth, y)
    ctx.strokeStyle = palette.grid
    ctx.lineWidth = 1
    ctx.stroke()
  }

  for (let time = Math.ceil(signal.t0 / xStep) * xStep; time <= signal.t1; time += xStep) {
    const x = xToPixel(time)
    ctx.beginPath()
    ctx.moveTo(x, MARGIN.top)
    ctx.lineTo(x, MARGIN.top + plotHeight)
    ctx.strokeStyle = palette.grid
    ctx.lineWidth = 1
    ctx.stroke()
  }

  if (minY < 0 && maxY > 0) {
    const zeroY = yToPixel(0)
    ctx.beginPath()
    ctx.moveTo(MARGIN.left, zeroY)
    ctx.lineTo(MARGIN.left + plotWidth, zeroY)
    ctx.strokeStyle = palette.axis
    ctx.lineWidth = 1
    ctx.stroke()
  }

  ctx.beginPath()
  for (let i = 0; i < signal.raw.length; i += 1) {
    const x = xToPixel(signal.t[i]!)
    const y = yToPixel(signal.raw[i]!)
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.strokeStyle = palette.primary
  ctx.lineWidth = 1.7
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.shadowColor = palette.primary
  ctx.shadowBlur = 7
  ctx.stroke()
  ctx.shadowBlur = 0

  if (signal.window === 'hann') {
    ctx.beginPath()
    for (let i = 0; i < signal.x.length; i += 1) {
      const x = xToPixel(signal.t[i]!)
      const y = yToPixel(signal.x[i]!)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.strokeStyle = palette.amber
    ctx.globalAlpha = 0.75
    ctx.lineWidth = 1.2
    ctx.setLineDash([5, 4])
    ctx.stroke()
    ctx.setLineDash([])
    ctx.globalAlpha = 1
  }

  const index = clamp(Math.floor(props.progress * signal.raw.length), 0, signal.raw.length - 1)
  const currentT = signal.t[index]!
  const currentX = signal.raw[index]!
  const markerX = xToPixel(currentT)
  const markerY = yToPixel(currentX)

  ctx.beginPath()
  ctx.moveTo(markerX, MARGIN.top)
  ctx.lineTo(markerX, MARGIN.top + plotHeight)
  ctx.strokeStyle = palette.amberSoft
  ctx.lineWidth = 1
  ctx.setLineDash([4, 4])
  ctx.stroke()
  ctx.setLineDash([])

  ctx.beginPath()
  ctx.arc(markerX, markerY, 4.5, 0, Math.PI * 2)
  ctx.fillStyle = palette.amber
  ctx.shadowColor = palette.amberGlow
  ctx.shadowBlur = 10
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.strokeStyle = palette.ink
  ctx.lineWidth = 1.5
  ctx.stroke()

  ctx.restore()

  ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.fillStyle = palette.muted
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  for (let value = Math.ceil(minY / yStep) * yStep; value <= maxY; value += yStep) {
    ctx.fillText(formatAxis(value, yStep), 6, yToPixel(value) - 5)
  }

  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  for (let time = Math.ceil(signal.t0 / xStep) * xStep; time <= signal.t1; time += xStep) {
    ctx.fillText(formatAxis(time, xStep), xToPixel(time), MARGIN.top + plotHeight + 7)
  }

  ctx.fillStyle = palette.text
  ctx.textAlign = 'left'
  ctx.fillText(`t = ${formatNumber(currentT, 3)}`, MARGIN.left + 6, MARGIN.top + 6)
  ctx.textAlign = 'right'
  ctx.fillText(`x = ${formatNumber(currentX, 3)}`, MARGIN.left + plotWidth - 6, MARGIN.top + 6)

  if (signal.window === 'hann') {
    ctx.textAlign = 'right'
    ctx.fillStyle = palette.amber
    ctx.fillText('虚线：加窗后', MARGIN.left + plotWidth - 6, MARGIN.top + 22)
  }

  ctx.fillStyle = palette.muted
  ctx.textAlign = 'right'
  ctx.fillText('t', MARGIN.left + plotWidth, height - 12)
}

watch(() => props.signal, scheduleDraw)
watch(() => props.progress, scheduleDraw)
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
  <canvas ref="canvasRef" class="plot-canvas" aria-label="时域信号预览" />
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
