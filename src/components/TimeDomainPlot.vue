<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { clamp, formatAxis, formatNumber, niceStep } from '../core/format'
import { canvasTheme, type CurvePaletteName, type ThemeName } from '../core/theme'
import type { Signal } from '../core/types'

const props = defineProps<{
  signal: Signal | null
  markerTime: number
  theme: ThemeName
  palette: CurvePaletteName
}>()

const emit = defineEmits<{
  (event: 'seek', value: number): void
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
let context: CanvasRenderingContext2D | null = null
let resizeObserver: ResizeObserver | null = null
let width = 0
let height = 0
let rafId = 0
let dragging = false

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

function timeFromClientX(clientX: number): number | null {
  const canvas = canvasRef.value
  const signal = props.signal
  if (!canvas || !signal || !(signal.t1 > signal.t0)) return null
  const rect = canvas.getBoundingClientRect()
  const plotWidth = rect.width - MARGIN.left - MARGIN.right
  if (plotWidth <= 0) return null
  const ratio = clamp((clientX - rect.left - MARGIN.left) / plotWidth, 0, 1)
  return signal.t0 + ratio * (signal.t1 - signal.t0)
}

function updateFromPointer(clientX: number): void {
  const next = timeFromClientX(clientX)
  if (next !== null) emit('seek', next)
}

function onPointerMove(event: PointerEvent): void {
  if (!dragging) return
  updateFromPointer(event.clientX)
}

function stopDragging(): void {
  dragging = false
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', stopDragging)
}

function onPointerDown(event: PointerEvent): void {
  if (!props.signal) return
  event.preventDefault()
  dragging = true
  updateFromPointer(event.clientX)
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', stopDragging)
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

  // 冲激在离散网格上会表现为远高于其余样本的单个/相邻尖峰。
  // 检测到这种稀疏尖峰时，曲线按普通样本自动缩放，尖峰单独画成箭头，
  // 这样既保留“面积为 1”的数值，又能像教材插图一样看清冲激。
  const spikeThreshold = Math.max(1, signal.typicalAbs * 20)
  let spikeCount = 0
  const spikeAmpCutoff = signal.maxAbs * 0.25
  for (let i = 0; i < signal.raw.length; i += 1) {
    if (Math.abs(signal.raw[i]!) > spikeAmpCutoff) spikeCount += 1
  }
  const hasSpike =
    signal.maxAbs > spikeThreshold &&
    spikeCount <= Math.max(4, Math.round(signal.raw.length * 0.005))

  let minY = Infinity
  let maxY = -Infinity
  for (let i = 0; i < signal.raw.length; i += 1) {
    const value = signal.raw[i]!
    if (hasSpike && Math.abs(value) > spikeThreshold) continue
    if (value < minY) minY = value
    if (value > maxY) maxY = value
  }
  if (
    !Number.isFinite(minY) ||
    !Number.isFinite(maxY) ||
    minY === Infinity ||
    maxY === -Infinity
  ) {
    minY = -1
    maxY = 1
  } else if (maxY - minY < 1e-12) {
    minY -= 1
    maxY += 1
  } else {
    const pad = (maxY - minY) * 0.14
    minY -= pad
    maxY += pad
  }

  let spikeTime = 0
  let spikeSign = 1
  let spikeArea = 0
  if (hasSpike) {
    let timeWeight = 0
    let absWeight = 0
    let valueSum = 0
    let largestIndex = 0
    let largestAbs = -1
    for (let i = 0; i < signal.raw.length; i += 1) {
      const value = signal.raw[i]!
      if (Math.abs(value) <= spikeThreshold) continue
      timeWeight += signal.t[i]! * Math.abs(value)
      absWeight += Math.abs(value)
      valueSum += value
      spikeArea += value * signal.dt
      if (Math.abs(value) > largestAbs) {
        largestAbs = Math.abs(value)
        largestIndex = i
      }
    }
    spikeTime = absWeight > 0 ? timeWeight / absWeight : signal.t[largestIndex]!
    spikeSign = valueSum !== 0 ? Math.sign(valueSum) : Math.sign(signal.raw[largestIndex]!)
  }
  const spikeLabel =
    Math.abs(Math.abs(spikeArea) - 1) < 0.08 ? '冲激（面积≈1）' : '尖峰'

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

  const isSpikeSample = (index: number) =>
    hasSpike && Math.abs(signal.raw[index]!) > spikeThreshold

  ctx.beginPath()
  let pathStarted = false
  for (let i = 0; i < signal.raw.length; i += 1) {
    if (isSpikeSample(i)) continue
    const x = xToPixel(signal.t[i]!)
    const y = yToPixel(signal.raw[i]!)
    if (!pathStarted) {
      ctx.moveTo(x, y)
      pathStarted = true
    } else {
      ctx.lineTo(x, y)
    }
  }
  if (pathStarted) {
    ctx.strokeStyle = palette.primary
    ctx.lineWidth = 1.7
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.shadowColor = palette.primary
    ctx.shadowBlur = 7
    ctx.stroke()
    ctx.shadowBlur = 0
  }

  if (signal.window === 'hann') {
    ctx.beginPath()
    pathStarted = false
    for (let i = 0; i < signal.x.length; i += 1) {
      if (isSpikeSample(i)) continue
      const x = xToPixel(signal.t[i]!)
      const y = yToPixel(signal.x[i]!)
      if (!pathStarted) {
        ctx.moveTo(x, y)
        pathStarted = true
      } else {
        ctx.lineTo(x, y)
      }
    }
    if (pathStarted) {
      ctx.strokeStyle = palette.amber
      ctx.globalAlpha = 0.75
      ctx.lineWidth = 1.2
      ctx.setLineDash([5, 4])
      ctx.stroke()
      ctx.setLineDash([])
      ctx.globalAlpha = 1
    }
  }

  const index = clamp(
    Math.round((props.markerTime - signal.t0) / signal.dt - 0.5),
    0,
    signal.raw.length - 1,
  )
  const currentT = signal.t[index]!
  const currentX = signal.raw[index]!
  const markerX = xToPixel(currentT)

  let spikeArrowTipY = 0
  if (hasSpike) {
    const spikeX = xToPixel(spikeTime)
    const zeroY = clamp(yToPixel(0), MARGIN.top + 4, MARGIN.top + plotHeight - 4)
    spikeArrowTipY =
      spikeSign >= 0
        ? MARGIN.top + 8
        : MARGIN.top + plotHeight - 8

    ctx.beginPath()
    ctx.moveTo(spikeX, zeroY)
    ctx.lineTo(spikeX, spikeArrowTipY)
    ctx.strokeStyle = palette.amber
    ctx.lineWidth = 2
    ctx.lineCap = 'round'
    ctx.shadowColor = palette.amberGlow
    ctx.shadowBlur = 8
    ctx.stroke()

    const head = spikeSign >= 0 ? 1 : -1
    ctx.beginPath()
    ctx.moveTo(spikeX - 5, spikeArrowTipY + head * 8)
    ctx.lineTo(spikeX, spikeArrowTipY)
    ctx.lineTo(spikeX + 5, spikeArrowTipY + head * 8)
    ctx.stroke()
    ctx.shadowBlur = 0

    // 标签放在箭头内侧，避免贴近画布顶端时被裁掉；靠近右侧时改为左对齐。
    const labelRightSide = spikeX > MARGIN.left + plotWidth * 0.62
    const labelX = labelRightSide ? spikeX - 10 : spikeX + 10
    const labelY =
      spikeSign >= 0
        ? Math.min(spikeArrowTipY + 20, MARGIN.top + plotHeight - 16)
        : Math.max(spikeArrowTipY - 20, MARGIN.top + 16)
    const labelBaseline = spikeSign >= 0 ? 'top' : 'bottom'

    ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif'
    ctx.fillStyle = palette.amber
    ctx.textAlign = labelRightSide ? 'right' : 'left'
    ctx.textBaseline = labelBaseline
    ctx.fillText(spikeLabel, labelX, labelY)
  }

  const currentIsSpike = isSpikeSample(index)
  const markerY = currentIsSpike ? spikeArrowTipY : yToPixel(currentX)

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
watch(() => props.markerTime, scheduleDraw)
watch(() => props.theme, scheduleDraw)
watch(() => props.palette, scheduleDraw)

onMounted(() => {
  resizeObserver = new ResizeObserver(resizeCanvas)
  if (canvasRef.value) resizeObserver.observe(canvasRef.value)
  resizeCanvas()
})

onUnmounted(() => {
  stopDragging()
  resizeObserver?.disconnect()
  if (rafId) cancelAnimationFrame(rafId)
})
</script>

<template>
  <canvas
    ref="canvasRef"
    class="plot-canvas"
    aria-label="时域信号预览，点击或拖动可设置当前时间 t"
    title="点击或拖动设置当前时间 t"
    @pointerdown="onPointerDown"
  />
</template>

<style scoped>
.plot-canvas {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  cursor: crosshair;
  touch-action: none;
}
</style>
