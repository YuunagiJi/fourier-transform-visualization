<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  clamp,
  formatAxis,
  formatNumber,
  formatPi,
  nicePiStep,
  niceStep,
} from '../core/format'
import { canvasTheme, type CurvePaletteName, type ThemeName } from '../core/theme'
import type { PhaseMode, Signal, Spectrum, SpectrumTab, YAxisMode } from '../core/types'

const props = defineProps<{
  signal: Signal | null
  spectrum: Spectrum | null
  omega: number
  tab: SpectrumTab
  phaseMode: PhaseMode
  yMode: YAxisMode
  fixedYMax: number
  markerMagX: number
  markerPhasePrincipal: number
  markerPhaseUnwrapped: number
  normalized: boolean
  theme: ThemeName
  palette: CurvePaletteName
}>()

const emit = defineEmits<{
  (event: 'update:tab', value: SpectrumTab): void
  (event: 'update:phaseMode', value: PhaseMode): void
  (event: 'update:yMode', value: YAxisMode): void
  (event: 'update:fixedYMax', value: number): void
  (event: 'update:normalized', value: boolean): void
  (event: 'update:omega', value: number): void
  (event: 'pause'): void
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
let context: CanvasRenderingContext2D | null = null
let resizeObserver: ResizeObserver | null = null
let width = 0
let height = 0
let rafId = 0
let dragging = false

const MARGIN = { left: 58, right: 18, top: 30, bottom: 36 }
const TWO_PI = 2 * Math.PI

const effectiveOmegaMax = computed(() => props.spectrum?.effectiveOmegaMax ?? 0)

const period = computed(() => {
  const current = props.signal
  if (!current) return 0
  return Math.max(current.t1 - current.t0, 1e-12)
})

const amplitudeScale = computed(() =>
  props.normalized && period.value > 0 ? 1 / period.value : 1,
)

const markerAmplitude = computed(() => props.markerMagX * amplitudeScale.value)

const autoYMax = computed(() => {
  const maxValue = (props.spectrum?.maxMag ?? 0) * amplitudeScale.value
  return maxValue > 0 ? maxValue * 1.12 : 1
})

const amplitudeYMax = computed(() => {
  if (props.yMode === 'fixed' && Number.isFinite(props.fixedYMax) && props.fixedYMax > 0) {
    return props.fixedYMax
  }
  return autoYMax.value
})

const phaseRange = computed(() => {
  if (props.tab !== 'phase' || !props.spectrum) {
    return { min: -Math.PI, max: Math.PI }
  }
  if (props.phaseMode === 'principal') {
    return { min: -Math.PI, max: Math.PI }
  }

  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < props.spectrum.phaseUnwrapped.length; i += 1) {
    const value = props.spectrum.phaseUnwrapped[i]!
    if (value < min) min = value
    if (value > max) max = value
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return { min: -Math.PI, max: Math.PI }
  }
  const span = Math.max(max - min, Math.PI)
  const pad = Math.max(span * 0.12, Math.PI / 2)
  return { min: min - pad, max: max + pad }
})

const yMin = computed(() => (props.tab === 'magnitude' ? 0 : phaseRange.value.min))
const yMax = computed(() =>
  props.tab === 'magnitude' ? amplitudeYMax.value : phaseRange.value.max,
)

const markerPhase = computed(() =>
  props.phaseMode === 'unwrapped'
    ? props.markerPhaseUnwrapped
    : props.markerPhasePrincipal,
)

const markerValue = computed(() =>
  props.tab === 'magnitude' ? markerAmplitude.value : markerPhase.value,
)

const overflow = computed(
  () =>
    props.tab === 'magnitude' &&
    props.spectrum !== null &&
    props.spectrum.maxMag * amplitudeScale.value > amplitudeYMax.value * 1.001,
)

const centroidMag = computed(() =>
  period.value > 0 ? props.markerMagX / period.value : 0,
)

const usePiTicks = computed(() => {
  const ratio = effectiveOmegaMax.value / Math.PI
  return Math.abs(ratio - Math.round(ratio)) < 1e-4
})

function formatOmegaTick(value: number, step: number): string {
  return usePiTicks.value ? formatPi(value) : formatAxis(value, step)
}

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
  const spectrum = props.spectrum
  const omegaBound = effectiveOmegaMax.value
  if (!spectrum || spectrum.omega.length < 2 || !(omegaBound > 0)) {
    drawEmpty(ctx, palette.muted)
    return
  }

  const plotLeft = MARGIN.left
  const plotTop = MARGIN.top
  const plotWidth = Math.max(1, width - MARGIN.left - MARGIN.right)
  const plotHeight = Math.max(1, height - MARGIN.top - MARGIN.bottom)
  const range = Math.max(yMax.value - yMin.value, 1e-12)

  const omegaMin = -omegaBound
  const omegaMax = omegaBound
  const omegaSpan = omegaMax - omegaMin
  const xToPixel = (omega: number) =>
    plotLeft + ((omega - omegaMin) / omegaSpan) * plotWidth
  const yToPixel = (value: number) =>
    plotTop + ((yMax.value - value) / range) * plotHeight

  ctx.save()
  ctx.beginPath()
  ctx.rect(plotLeft, plotTop, plotWidth, plotHeight)
  ctx.clip()

  const xStep = usePiTicks.value
    ? nicePiStep(omegaSpan, 7)
    : niceStep(omegaSpan, 7)
  const xStart = Math.ceil(omegaMin / xStep) * xStep
  for (let value = xStart; value <= omegaMax + xStep * 1e-6; value += xStep) {
    const x = xToPixel(value)
    ctx.beginPath()
    ctx.moveTo(x, plotTop)
    ctx.lineTo(x, plotTop + plotHeight)
    ctx.strokeStyle = palette.grid
    ctx.lineWidth = 1
    ctx.stroke()
  }

  const yStep =
    props.tab === 'phase'
      ? nicePiStep(yMax.value - yMin.value, 5)
      : niceStep(yMax.value - yMin.value, 5)
  for (
    let value = Math.ceil(yMin.value / yStep) * yStep;
    value <= yMax.value + yStep * 1e-6;
    value += yStep
  ) {
    const y = yToPixel(value)
    ctx.beginPath()
    ctx.moveTo(plotLeft, y)
    ctx.lineTo(plotLeft + plotWidth, y)
    ctx.strokeStyle = palette.grid
    ctx.lineWidth = 1
    ctx.stroke()
  }

  if (props.tab === 'phase' && yMin.value < 0 && yMax.value > 0) {
    const zeroY = yToPixel(0)
    ctx.beginPath()
    ctx.moveTo(plotLeft, zeroY)
    ctx.lineTo(plotLeft + plotWidth, zeroY)
    ctx.strokeStyle = palette.axis
    ctx.lineWidth = 1
    ctx.stroke()
  }

  if (props.tab === 'magnitude') {
    const baseline = yToPixel(0)
    const gradient = ctx.createLinearGradient(0, plotTop, 0, baseline)
    gradient.addColorStop(0, palette.fillTop)
    gradient.addColorStop(1, palette.fillBottom)
    const scale = amplitudeScale.value

    ctx.beginPath()
    ctx.moveTo(xToPixel(spectrum.omega[0]!), baseline)
    for (let i = 0; i < spectrum.omega.length; i += 1) {
      ctx.lineTo(
        xToPixel(spectrum.omega[i]!),
        yToPixel(spectrum.magX[i]! * scale),
      )
    }
    ctx.lineTo(xToPixel(spectrum.omega[spectrum.omega.length - 1]!), baseline)
    ctx.closePath()
    ctx.fillStyle = gradient
    ctx.fill()

    ctx.beginPath()
    for (let i = 0; i < spectrum.omega.length; i += 1) {
      const x = xToPixel(spectrum.omega[i]!)
      const y = yToPixel(spectrum.magX[i]! * scale)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.strokeStyle = palette.primary
    ctx.lineWidth = 2
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.shadowColor = palette.primary
    ctx.shadowBlur = 8
    ctx.stroke()
    ctx.shadowBlur = 0
  } else {
    const phases =
      props.phaseMode === 'unwrapped' ? spectrum.phaseUnwrapped : spectrum.phasePrincipal
    ctx.beginPath()
    let started = false
    for (let i = 0; i < spectrum.omega.length; i += 1) {
      if (
        started &&
        props.phaseMode === 'principal' &&
        Math.abs(phaseStep(phases, i)) > Math.PI * 0.9
      ) {
        started = false
      }
      const x = xToPixel(spectrum.omega[i]!)
      const y = yToPixel(phases[i]!)
      if (!started) {
        ctx.moveTo(x, y)
        started = true
      } else {
        ctx.lineTo(x, y)
      }
    }
    ctx.strokeStyle = palette.violet
    ctx.lineWidth = 1.8
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.shadowColor = palette.violetGlow
    ctx.shadowBlur = 7
    ctx.stroke()
    ctx.shadowBlur = 0
  }

  const markerOmega = clamp(props.omega, omegaMin, omegaMax)
  const markerX = xToPixel(markerOmega)
  const markerY = clamp(yToPixel(markerValue.value), plotTop + 1, plotTop + plotHeight - 1)

  ctx.beginPath()
  ctx.moveTo(markerX, plotTop)
  ctx.lineTo(markerX, plotTop + plotHeight)
  ctx.strokeStyle = palette.amberSoft
  ctx.lineWidth = 1
  ctx.setLineDash([4, 4])
  ctx.stroke()
  ctx.setLineDash([])

  ctx.beginPath()
  ctx.moveTo(plotLeft, markerY)
  ctx.lineTo(markerX, markerY)
  ctx.strokeStyle = palette.amberSoft
  ctx.lineWidth = 1
  ctx.setLineDash([3, 5])
  ctx.stroke()
  ctx.setLineDash([])

  ctx.beginPath()
  ctx.arc(markerX, markerY, 4.6, 0, Math.PI * 2)
  ctx.fillStyle = palette.amber
  ctx.shadowColor = palette.amberGlow
  ctx.shadowBlur = 12
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.strokeStyle = palette.ink
  ctx.lineWidth = 1.4
  ctx.stroke()

  ctx.restore()

  ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.fillStyle = palette.muted
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (
    let value = Math.ceil(yMin.value / yStep) * yStep;
    value <= yMax.value + yStep * 1e-6;
    value += yStep
  ) {
    const label = props.tab === 'phase' ? formatPi(value) : formatAxis(value, yStep)
    ctx.fillText(label, plotLeft - 7, yToPixel(value))
  }

  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  for (let value = xStart; value <= omegaMax + xStep * 1e-6; value += xStep) {
    ctx.fillText(formatOmegaTick(value, xStep), xToPixel(value), plotTop + plotHeight + 8)
  }

  ctx.fillStyle = palette.muted
  ctx.textAlign = 'right'
  ctx.fillText('ω (rad/s)', plotLeft + plotWidth, height - 10)
  ctx.textAlign = 'left'
  ctx.fillText(
    props.tab === 'phase'
      ? '∠X(ω)（π rad）'
      : props.normalized
        ? '|X(ω)| / T'
        : '|X(ω)|',
    plotLeft,
    6,
  )

  const label =
    props.tab === 'magnitude'
      ? `${props.normalized ? '|X|/T' : '|X|'} = ${formatNumber(markerValue.value, 3)}`
      : `∠X = ${formatPi(markerValue.value)}`
  ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.fillStyle = palette.amber
  const rightSide = markerX > plotLeft + plotWidth - 130
  ctx.textAlign = rightSide ? 'right' : 'left'
  ctx.textBaseline = 'bottom'
  ctx.fillText(label, rightSide ? markerX - 8 : markerX + 8, markerY - 9)
}

function phaseStep(phases: Float64Array, index: number): number {
  if (index <= 0) return 0
  return phases[index]! - phases[index - 1]!
}

function omegaFromClientX(clientX: number): number | null {
  const canvas = canvasRef.value
  const spectrum = props.spectrum
  if (!canvas || !spectrum || !(spectrum.effectiveOmegaMax > 0)) return null
  const rect = canvas.getBoundingClientRect()
  const plotWidth = rect.width - MARGIN.left - MARGIN.right
  if (plotWidth <= 0) return null
  const ratio = clamp((clientX - rect.left - MARGIN.left) / plotWidth, 0, 1)
  return -spectrum.effectiveOmegaMax + ratio * 2 * spectrum.effectiveOmegaMax
}

function updateFromPointer(clientX: number): void {
  const next = omegaFromClientX(clientX)
  if (next !== null) emit('update:omega', next)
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
  if (!props.spectrum) return
  event.preventDefault()
  emit('pause')
  dragging = true
  updateFromPointer(event.clientX)
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', stopDragging)
}

function onFixedYChange(event: Event): void {
  const input = event.target as HTMLInputElement
  const value = Number(input.value)
  if (Number.isFinite(value) && value > 0) {
    emit('update:fixedYMax', value)
  } else {
    input.value = String(props.fixedYMax)
  }
}

function resetFixedFromPeak(): void {
  const peak = (props.spectrum?.maxMag ?? 0) * amplitudeScale.value
  emit('update:yMode', 'fixed')
  emit('update:fixedYMax', peak > 0 ? Number((peak * 1.08).toPrecision(4)) : 1)
}

function onNormalizeChange(event: Event): void {
  emit('update:normalized', (event.target as HTMLInputElement).checked)
}

watch(() => props.spectrum, scheduleDraw)
watch(() => props.omega, scheduleDraw)
watch(() => props.tab, scheduleDraw)
watch(() => props.phaseMode, scheduleDraw)
watch(() => props.yMode, scheduleDraw)
watch(() => props.fixedYMax, scheduleDraw)
watch(() => props.markerMagX, scheduleDraw)
watch(() => props.normalized, scheduleDraw)
watch(() => props.markerPhasePrincipal, scheduleDraw)
watch(() => props.markerPhaseUnwrapped, scheduleDraw)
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
  stopDragging()
})
</script>

<template>
  <section class="panel spectrum-panel">
    <header class="panel-header">
      <div>
        <div class="eyebrow">频域</div>
        <h2>频谱</h2>
      </div>
      <div class="tab-row" role="tablist" aria-label="频谱视图">
        <button
          type="button"
          role="tab"
          :aria-selected="tab === 'magnitude'"
          :class="{ active: tab === 'magnitude' }"
          @click="emit('update:tab', 'magnitude')"
        >
          幅度谱
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="tab === 'phase'"
          :class="{ active: tab === 'phase' }"
          @click="emit('update:tab', 'phase')"
        >
          相位谱
        </button>
      </div>
    </header>

    <div class="spectrum-toolbar">
      <template v-if="tab === 'magnitude'">
        <span class="toolbar-label">纵轴</span>
        <div class="segmented">
          <button
            type="button"
            :class="{ active: yMode === 'auto' }"
            @click="emit('update:yMode', 'auto')"
          >
            自动
          </button>
          <button
            type="button"
            :class="{ active: yMode === 'fixed' }"
            @click="emit('update:yMode', 'fixed')"
          >
            固定
          </button>
        </div>
        <input
          class="number-input fixed-y-input"
          type="number"
          min="0.000001"
          step="any"
          :value="fixedYMax"
          :disabled="yMode === 'auto'"
          aria-label="固定纵轴上限"
          @change="onFixedYChange"
        />
        <button type="button" class="text-button" @click="resetFixedFromPeak">
          用当前峰值
        </button>
        <label class="normalize-toggle" title="开启后纵轴显示 |X|/T，与左侧质心半径一致">
          <input
            type="checkbox"
            :checked="normalized"
            @change="onNormalizeChange"
          />
          归一化 |X|/T
        </label>
      </template>
      <template v-else>
        <span class="toolbar-label">相位</span>
        <div class="segmented">
          <button
            type="button"
            :class="{ active: phaseMode === 'principal' }"
            @click="emit('update:phaseMode', 'principal')"
          >
            主值
          </button>
          <button
            type="button"
            :class="{ active: phaseMode === 'unwrapped' }"
            @click="emit('update:phaseMode', 'unwrapped')"
          >
            连续展开
          </button>
        </div>
        <span class="toolbar-hint">纵轴自动 · 幅度≈0 处相位变化很快</span>
      </template>
    </div>

    <div class="canvas-shell">
      <canvas
        ref="canvasRef"
        class="plot-canvas"
        aria-label="频谱曲线与当前频率标记"
        @pointerdown="onPointerDown"
      />
      <span v-if="overflow" class="overflow-badge">峰值超出固定纵轴</span>
    </div>

    <footer class="spectrum-readout">
      <div class="readout-item">
        <span>ω</span>
        <strong>{{ formatNumber(omega, 3) }}</strong>
        <em>rad/s</em>
      </div>
      <div class="readout-item">
        <span>f</span>
        <strong>{{ formatNumber(omega / TWO_PI, 3) }}</strong>
        <em>Hz</em>
      </div>
      <div class="readout-item">
        <span>{{ normalized ? '|X|/T' : '|X|' }}</span>
        <strong>{{ formatNumber(markerAmplitude, 3) }}</strong>
      </div>
      <div class="readout-item">
        <span>|C|</span>
        <strong>{{ formatNumber(centroidMag, 3) }}</strong>
      </div>
      <div class="readout-item">
        <span>∠X</span>
        <strong>{{ formatPi(markerPhase) }}</strong>
        <em>rad</em>
      </div>
      <div class="readout-item nyquist">
        <span>Nyquist</span>
        <strong>{{ spectrum ? formatNumber(spectrum.omegaNyquist, 2) : '—' }}</strong>
        <em>rad/s</em>
      </div>
    </footer>
  </section>
</template>

<style scoped>
.spectrum-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.panel-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.panel-header h2 {
  margin: 0.04rem 0 0;
  color: var(--text-strong);
  font-size: 1.05rem;
  font-weight: 600;
}

.panel-header .eyebrow {
  color: var(--accent-cyan);
  font-size: 0.62rem;
  font-weight: 650;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.tab-row {
  display: inline-flex;
  padding: 3px;
  border-radius: 999px;
  background: var(--surface-weak);
  border: 1px solid var(--border);
}

.tab-row button {
  border: 0;
  background: transparent;
  color: var(--text-muted);
  padding: 0.42rem 0.82rem;
  border-radius: 999px;
  font: inherit;
  font-size: 0.8rem;
  cursor: pointer;
  transition: color 140ms ease, background 140ms ease;
}

.tab-row button.active {
  color: #06121f;
  background: linear-gradient(135deg, #a5f3fc, #38bdf8);
  font-weight: 650;
}

.spectrum-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  min-height: 2.1rem;
  margin: 0.35rem 0 0.15rem;
  font-size: 0.76rem;
  color: var(--text-muted);
}

.toolbar-label {
  letter-spacing: 0.04em;
}

.toolbar-hint {
  font-size: 0.72rem;
  opacity: 0.8;
}

.normalize-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--text-muted);
  font-size: 0.72rem;
  white-space: nowrap;
  cursor: pointer;
}

.normalize-toggle input {
  accent-color: var(--accent-cyan);
}

.segmented {
  display: inline-flex;
  padding: 2px;
  border-radius: 8px;
  background: var(--surface-weak);
  border: 1px solid var(--border);
}

.segmented button {
  border: 0;
  background: transparent;
  color: var(--text-muted);
  padding: 0.25rem 0.55rem;
  border-radius: 6px;
  font: inherit;
  cursor: pointer;
}

.segmented button.active {
  color: var(--text-strong);
  background: var(--cyan-soft-bg);
}

.fixed-y-input {
  width: 6.6rem;
  padding: 0.28rem 0.45rem;
  font-size: 0.76rem;
}

.fixed-y-input:disabled {
  opacity: 0.45;
}

.text-button {
  border: 0;
  background: transparent;
  color: var(--accent-cyan);
  font: inherit;
  font-size: 0.74rem;
  cursor: pointer;
  padding: 0.2rem 0.1rem;
}

.text-button:hover {
  text-decoration: underline;
}

.canvas-shell {
  position: relative;
  flex: 1;
  min-height: 0;
  margin-top: 0.15rem;
  overflow: hidden;
}

.plot-canvas {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  cursor: crosshair;
  touch-action: none;
}

.overflow-badge {
  position: absolute;
  top: 0.55rem;
  right: 0.6rem;
  padding: 0.22rem 0.5rem;
  border-radius: 999px;
  font-size: 0.68rem;
  background: var(--warn-bg);
  border: 1px solid var(--warn-border);
  color: var(--warn-text);
  pointer-events: none;
}

.spectrum-readout {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 0.35rem;
  padding-top: 0.55rem;
  border-top: 1px solid var(--border);
}

.readout-item {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.05rem;
  font-variant-numeric: tabular-nums;
}

.readout-item span {
  color: var(--text-muted);
  font-size: 0.66rem;
  white-space: nowrap;
}

.readout-item strong {
  color: var(--text-strong);
  font-size: 0.82rem;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.readout-item em {
  color: var(--text-faint);
  font-size: 0.6rem;
  font-style: normal;
}

.readout-item.nyquist {
  opacity: 0.72;
}

@media (max-width: 940px) {
  .spectrum-panel {
    height: 520px;
    min-height: 520px;
  }
}


@media (max-width: 1120px) {
  .spectrum-readout {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .spectrum-panel {
    height: 470px;
    min-height: 470px;
  }
}
</style>
