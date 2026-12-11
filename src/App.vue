<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import DualRangeSlider from './components/DualRangeSlider.vue'
import FormulaBlock from './components/FormulaBlock.vue'
import SettingsSidebar from './components/SettingsSidebar.vue'
import SpectrumPanel from './components/SpectrumPanel.vue'
import TimeDomainPlot from './components/TimeDomainPlot.vue'
import WindingPlot from './components/WindingPlot.vue'
import { useAnalysis } from './composables/useAnalysis'
import { usePlayback } from './composables/usePlayback'
import { formatNumber, formatPi, wrapPhase } from './core/format'
import { DEFAULT_PRESET, DEFAULT_TIME_RANGE, PRESETS } from './core/presets'
import {
  CURVE_PALETTE_OPTIONS,
  DEFAULT_CURVE_PALETTE,
  type CurvePaletteName,
  type ThemeName,
} from './core/theme'
import type {
  AnalysisSpec,
  PhaseMode,
  PrefixCentroid,
  SpectrumTab,
  WindowType,
  YAxisMode,
} from './core/types'
import { computeWinding, prefixCentroid, unwrappedPhaseAt } from './core/winding'

const TWO_PI = 2 * Math.PI

const THEME_KEY = 'fourier-winding-lab-theme'
const PALETTE_KEY = 'fourier-winding-lab-palette'

const expressionInput = ref(DEFAULT_PRESET.expression)
const appliedExpression = ref(DEFAULT_PRESET.expression)
const expressionEl = ref<HTMLInputElement | null>(null)
const t0 = ref(DEFAULT_PRESET.t0)
const t1 = ref(DEFAULT_PRESET.t1)
const viewMin = ref(DEFAULT_TIME_RANGE[0])
const viewMax = ref(DEFAULT_TIME_RANGE[1])
const samples = ref(2048)
const windowType = ref<WindowType>('rect')
const omegaMaxInput = ref(DEFAULT_PRESET.omegaMax)
const omega = ref(DEFAULT_PRESET.omega)
const progress = ref(1)
const spectrumTab = ref<SpectrumTab>('magnitude')
const phaseMode = ref<PhaseMode>('unwrapped')
const yMode = ref<YAxisMode>('auto')
const fixedYMax = ref(1)
const showSamples = ref(true)
const helpOpen = ref(false)
const settingsOpen = ref(false)
const selectedPresetId = ref(DEFAULT_PRESET.id)
const theme = ref<ThemeName>('light')
const curvePalette = ref<CurvePaletteName>(DEFAULT_CURVE_PALETTE)
const playbackSpeed = ref(1)

const spec = computed<AnalysisSpec>(() => ({
  expression: appliedExpression.value,
  t0: t0.value,
  t1: t1.value,
  samples: samples.value,
  window: windowType.value,
  omegaMax: omegaMaxInput.value,
}))

const { signal, spectrum, tex, error, loading, retry } = useAnalysis(spec)

const omegaBound = computed(() =>
  Math.max(spectrum.value?.effectiveOmegaMax ?? omegaMaxInput.value, 0.0001),
)
const omegaMin = computed(() => -omegaBound.value)
const omegaMax = computed(() => omegaBound.value)
const omegaStep = computed(() => Math.max((2 * omegaBound.value) / 2400, 1e-4))
const omegaHz = computed(() => omega.value / TWO_PI)
const omegaMaxHz = computed(() => omegaMaxInput.value / TWO_PI)
const nyquistExceeded = computed(
  () =>
    spectrum.value !== null &&
    omegaMaxInput.value > spectrum.value.effectiveOmegaMax + 1e-6,
)
const timeSpan = computed(() => Math.max(t1.value - t0.value, 0))
const timeAtProgress = computed(() => t0.value + progress.value * timeSpan.value)
const progressPercent = computed(() => Math.round(progress.value * 100))

const winding = computed(() => (signal.value ? computeWinding(signal.value, omega.value) : null))

const visibleCount = computed(() => {
  const current = signal.value
  if (!current) return 0
  return Math.max(1, Math.min(current.t.length, Math.floor(progress.value * current.t.length)))
})

const centroid = computed<PrefixCentroid | null>(() => {
  const current = winding.value
  if (!current) return null
  if (progress.value >= 0.999) {
    return {
      sumRe: current.sumRe,
      sumIm: current.sumIm,
      centroidRe: current.centroidRe,
      centroidIm: current.centroidIm,
    }
  }
  return prefixCentroid(current.z, visibleCount.value)
})

const centroidMag = computed(() =>
  centroid.value ? Math.hypot(centroid.value.centroidRe, centroid.value.centroidIm) : 0,
)
const centroidPhase = computed(() =>
  centroid.value ? Math.atan2(centroid.value.centroidIm, centroid.value.centroidRe) : 0,
)

const markerMagX = computed(() => {
  if (!winding.value || !signal.value) return 0
  return Math.hypot(winding.value.sumRe, winding.value.sumIm) * signal.value.dt
})
const markerPhasePrincipal = computed(() =>
  winding.value ? wrapPhase(Math.atan2(winding.value.sumIm, winding.value.sumRe)) : 0,
)
const markerPhaseUnwrapped = computed(() =>
  spectrum.value
    ? unwrappedPhaseAt(spectrum.value, omega.value, markerPhasePrincipal.value)
    : markerPhasePrincipal.value,
)

const currentSample = computed(() => {
  const current = signal.value
  if (!current) return null
  const index = Math.max(0, Math.min(current.t.length - 1, visibleCount.value - 1))
  return { t: current.t[index]!, x: current.raw[index]! }
})

const selectedPreset = computed(
  () => PRESETS.find((preset) => preset.id === selectedPresetId.value) ?? null,
)

const presetHint = computed(() => {
  const preset = selectedPreset.value
  if (!preset) return ''
  const pristine =
    preset.expression === expressionInput.value.trim() &&
    preset.t0 === t0.value &&
    preset.t1 === t1.value
  return pristine ? preset.description : '已自定义表达式或时间区间'
})

const formulaHeader = String.raw`X(\omega)=\int x(t)\,e^{-j\omega t}\,dt`
const formulaWinding = String.raw`z(t)=x(t)\,e^{-j\omega t}`
const formulaCentroid = String.raw`C(\omega)=\frac{1}{N}\sum_{k=0}^{N-1} z(t_k)\approx\frac{X(\omega)}{T}`
const formulaRelation = String.raw`|C(\omega)|=\frac{|X(\omega)|}{T},\qquad \arg C(\omega)=\arg X(\omega)`
const formulaPreview = computed(() =>
  tex.value ? String.raw`x(t)=${tex.value}` : '',
)

let expressionTimer: ReturnType<typeof setTimeout> | null = null
watch(expressionInput, (value) => {
  if (expressionTimer) clearTimeout(expressionTimer)
  expressionTimer = setTimeout(() => {
    expressionTimer = null
    appliedExpression.value = value
  }, 220)
})

const {
  playing,
  playMode,
  toggleTime,
  toggleFrequency,
  toggleExpand,
  pause: pausePlayback,
} = usePlayback({
  progress,
  omega,
  omegaMin,
  omegaMax,
  speed: playbackSpeed,
  t0,
  t1,
  viewMin,
  viewMax,
})

watch(omegaMaxInput, () => {
  if (omega.value > omegaMaxInput.value) omega.value = omegaMaxInput.value
  if (omega.value < -omegaMaxInput.value) omega.value = -omegaMaxInput.value
})

watch(spectrum, (current) => {
  if (!current) return
  if (omega.value > current.effectiveOmegaMax) omega.value = current.effectiveOmegaMax
  if (omega.value < -current.effectiveOmegaMax) omega.value = -current.effectiveOmegaMax
})

watch(yMode, (mode, previous) => {
  if (mode === 'fixed' && previous !== 'fixed') {
    const peak = spectrum.value?.maxMag ?? 0
    fixedYMax.value = peak > 0 ? Number((peak * 1.08).toPrecision(4)) : 1
  }
})

function applyPreset(presetId: string): void {
  const preset = PRESETS.find((item) => item.id === presetId)
  if (!preset) return

  pausePlayback()
  selectedPresetId.value = preset.id
  if (expressionTimer) {
    clearTimeout(expressionTimer)
    expressionTimer = null
  }
  expressionInput.value = preset.expression
  appliedExpression.value = preset.expression
  t0.value = preset.t0
  t1.value = preset.t1
  viewMin.value = preset.viewMin
  viewMax.value = preset.viewMax
  clampIntervalToView()
  omegaMaxInput.value = preset.omegaMax
  omega.value = preset.omega
  progress.value = 1
  samples.value = 2048
  windowType.value = 'rect'
  yMode.value = 'auto'
  phaseMode.value = 'unwrapped'
  spectrumTab.value = 'magnitude'
  showSamples.value = true
}

function clampIntervalToView(): void {
  const gap = 0.001
  if (viewMax.value - viewMin.value < gap * 2) return
  t0.value = Math.min(Math.max(t0.value, viewMin.value), viewMax.value - gap)
  t1.value = Math.min(Math.max(t1.value, t0.value + gap), viewMax.value)
}

function onViewMinUpdate(value: number): void {
  if (!Number.isFinite(value)) return
  pausePlayback()
  viewMin.value = Math.min(value, viewMax.value - 0.001)
  clampIntervalToView()
}

function onViewMaxUpdate(value: number): void {
  if (!Number.isFinite(value)) return
  pausePlayback()
  viewMax.value = Math.max(value, viewMin.value + 0.001)
  clampIntervalToView()
}

function onViewMinInput(event: Event): void {
  const input = event.target as HTMLInputElement
  const value = Number(input.value)
  if (!Number.isFinite(value)) {
    input.value = formatNumber(viewMin.value, 3)
    return
  }
  onViewMinUpdate(value)
  input.value = formatNumber(viewMin.value, 3)
}

function onViewMaxInput(event: Event): void {
  const input = event.target as HTMLInputElement
  const value = Number(input.value)
  if (!Number.isFinite(value)) {
    input.value = formatNumber(viewMax.value, 3)
    return
  }
  onViewMaxUpdate(value)
  input.value = formatNumber(viewMax.value, 3)
}

function onPresetChange(event: Event): void {
  applyPreset((event.target as HTMLSelectElement).value)
}

function resetAll(): void {
  applyPreset(DEFAULT_PRESET.id)
  viewMin.value = DEFAULT_TIME_RANGE[0]
  viewMax.value = DEFAULT_TIME_RANGE[1]
  clampIntervalToView()
  helpOpen.value = false
  settingsOpen.value = false
}

function onIntervalUpdate(value: [number, number]): void {
  pausePlayback()
  t0.value = value[0]
  t1.value = value[1]
}

function onT0Change(event: Event): void {
  const input = event.target as HTMLInputElement
  const value = Number(input.value)
  if (!Number.isFinite(value)) {
    input.value = String(t0.value)
    return
  }
  pausePlayback()
  t0.value = Math.min(
    Math.max(value, viewMin.value),
    Math.min(viewMax.value - 0.001, t1.value - 0.001),
  )
  input.value = String(t0.value)
}

function onT1Change(event: Event): void {
  const input = event.target as HTMLInputElement
  const value = Number(input.value)
  if (!Number.isFinite(value)) {
    input.value = String(t1.value)
    return
  }
  pausePlayback()
  t1.value = Math.max(
    Math.min(value, viewMax.value),
    Math.max(viewMin.value + 0.001, t0.value + 0.001),
  )
  input.value = String(t1.value)
}

function onOmegaSlider(event: Event): void {
  pausePlayback()
  const value = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(value)) omega.value = Math.min(Math.max(value, omegaMin.value), omegaMax.value)
}

function onOmegaNumberChange(event: Event): void {
  const input = event.target as HTMLInputElement
  const value = Number(input.value)
  if (!Number.isFinite(value)) {
    input.value = formatNumber(omega.value, 4)
    return
  }
  pausePlayback()
  omega.value = Math.min(Math.max(value, omegaMin.value), omegaMax.value)
  input.value = formatNumber(omega.value, 4)
}

function onOmegaMaxUpdate(value: number): void {
  if (!Number.isFinite(value)) return
  pausePlayback()
  const next = Math.max(value, 0.01)
  omegaMaxInput.value = next
  if (omega.value > next) omega.value = next
  if (omega.value < -next) omega.value = -next
}

function onOmegaMaxInput(event: Event): void {
  const input = event.target as HTMLInputElement
  const value = Number(input.value)
  if (!Number.isFinite(value) || value <= 0) {
    input.value = formatNumber(omegaMaxInput.value, 4)
    return
  }
  onOmegaMaxUpdate(value)
  input.value = formatNumber(omegaMaxInput.value, 4)
}

function setOmega(value: number): void {
  pausePlayback()
  omega.value = Math.min(Math.max(value, omegaMin.value), omegaMax.value)
}

function onProgressInput(): void {
  pausePlayback()
}

function onSamplesUpdate(value: number): void {
  if ([1024, 2048, 4096, 8192].includes(value)) samples.value = value
}

function onWindowUpdate(value: WindowType): void {
  windowType.value = value
}

function onShowSamplesUpdate(value: boolean): void {
  showSamples.value = value
}

function onCurvePaletteUpdate(value: CurvePaletteName): void {
  curvePalette.value = value
}

function onPlaybackSpeedChange(event: Event): void {
  const value = Number((event.target as HTMLSelectElement).value)
  if (Number.isFinite(value) && value > 0) playbackSpeed.value = value
}

async function insertSnippet(snippet: string, cursorOffset = snippet.length): Promise<void> {
  const input = expressionEl.value
  if (!input) return
  const start = input.selectionStart ?? expressionInput.value.length
  const end = input.selectionEnd ?? start
  const next =
    expressionInput.value.slice(0, start) + snippet + expressionInput.value.slice(end)
  expressionInput.value = next
  await nextTick()
  input.focus()
  const position = Math.min(next.length, start + cursorOffset)
  input.setSelectionRange(position, position)
}

function onTabUpdate(value: SpectrumTab): void {
  spectrumTab.value = value
}

function onPhaseModeUpdate(value: PhaseMode): void {
  phaseMode.value = value
}

function onYModeUpdate(value: YAxisMode): void {
  yMode.value = value
}

function onFixedYMaxUpdate(value: number): void {
  fixedYMax.value = value
}

function applyTheme(): void {
  document.documentElement.dataset.theme = theme.value
  try {
    localStorage.setItem(THEME_KEY, theme.value)
  } catch {
    // localStorage 不可用时忽略即可
  }
}

function toggleTheme(): void {
  theme.value = theme.value === 'light' ? 'dark' : 'light'
}

function onGlobalKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  helpOpen.value = false
  settingsOpen.value = false
}

watch(theme, applyTheme)

watch(curvePalette, (value) => {
  try {
    localStorage.setItem(PALETTE_KEY, value)
  } catch {
    // 忽略
  }
})

onMounted(() => {
  try {
    const stored = localStorage.getItem(THEME_KEY)
    if (stored === 'light' || stored === 'dark') theme.value = stored
    const storedPalette = localStorage.getItem(PALETTE_KEY)
    if (
      storedPalette &&
      CURVE_PALETTE_OPTIONS.some((option) => option.id === storedPalette)
    ) {
      curvePalette.value = storedPalette as CurvePaletteName
    }
  } catch {
    // 忽略
  }
  applyTheme()
  window.addEventListener('keydown', onGlobalKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onGlobalKeydown)
  if (expressionTimer) clearTimeout(expressionTimer)
})
</script>

<template>
  <div class="app-shell">
    <header class="topbar">
      <div class="brand">
        <div class="logo" aria-hidden="true">
          <svg viewBox="0 0 48 48" role="img">
            <defs>
              <linearGradient id="logo-gradient" x1="8" y1="8" x2="40" y2="40">
                <stop offset="0%" stop-color="#38bdf8" />
                <stop offset="100%" stop-color="#c084fc" />
              </linearGradient>
            </defs>
            <path
              d="M26 8c9 0 14 7 14 15 0 9-7 17-16 17S7 33 7 23C7 14 15 7 24 7c6 0 11 4 11 10 0 5-4 9-9 9s-8-3-8-7c0-3 2-6 5-6"
              fill="none"
              stroke="url(#logo-gradient)"
              stroke-width="2.4"
              stroke-linecap="round"
            />
            <circle cx="23" cy="19" r="2.4" fill="#fbbf24" />
          </svg>
        </div>
        <div class="brand-copy">
          <h1>Fourier Winding Lab</h1>
          <p>傅里叶缠绕实验室 · 把信号绕圆缠绕，用质心读懂频域</p>
        </div>
      </div>

      <div class="topbar-actions">
        <span v-if="loading" class="status-pill">
          <span class="pulse" />
          计算中
        </span>
        <button
          type="button"
          class="icon-button"
          :aria-label="theme === 'light' ? '切换到深色模式' : '切换到浅色模式'"
          :title="theme === 'light' ? '切换到深色模式' : '切换到浅色模式'"
          @click="toggleTheme"
        >
          <svg v-if="theme === 'light'" viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="10" cy="10" r="3.4" fill="none" stroke="currentColor" stroke-width="1.6" />
            <path
              d="M10 2.2v2M10 15.8v2M2.2 10h2M15.8 10h2M4.5 4.5l1.4 1.4M14.1 14.1l1.4 1.4M15.5 4.5l-1.4 1.4M5.9 14.1l-1.4 1.4"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
            />
          </svg>
          <svg v-else viewBox="0 0 20 20" aria-hidden="true">
            <path
              d="M15.7 12.4A6.2 6.2 0 0 1 7.6 4.3 6.3 6.3 0 1 0 15.7 12.4Z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <button type="button" class="ghost-button" @click="settingsOpen = true">设置</button>
        <button type="button" class="ghost-button" @click="helpOpen = true">原理</button>
        <button type="button" class="ghost-button" @click="resetAll">重置</button>
      </div>
    </header>

    <main class="main-grid">
      <div class="left-stack">
        <section class="panel time-panel">
          <header class="panel-heading">
            <div>
              <span class="eyebrow">时域</span>
              <h2>信号 x(t)</h2>
            </div>
            <span class="meta-line">
              t ∈ [{{ formatNumber(t0, 3) }}, {{ formatNumber(t1, 3) }}] s
            </span>
          </header>
          <div class="time-canvas">
            <TimeDomainPlot
              :signal="signal"
              :progress="progress"
              :theme="theme"
              :palette="curvePalette"
            />
          </div>
        </section>

        <section class="panel winding-panel">
          <header class="panel-heading">
            <div>
              <span class="eyebrow">缠绕</span>
              <h2>复平面</h2>
            </div>
            <span class="omega-pill">ω = {{ formatNumber(omega, 3) }} rad/s</span>
          </header>

          <div class="winding-canvas">
            <WindingPlot
              :signal="signal"
              :winding="winding"
              :centroid="centroid"
              :progress="progress"
              :show-samples="showSamples"
              :theme="theme"
              :palette="curvePalette"
            />
          </div>

          <div class="winding-stats">
            <div class="stat">
              <span>C</span>
              <strong v-if="centroid">
                ({{ formatNumber(centroid.centroidRe, 3) }},
                {{ formatNumber(centroid.centroidIm, 3) }})
              </strong>
              <strong v-else>—</strong>
            </div>
            <div class="stat">
              <span>|C|</span>
              <strong>{{ formatNumber(centroidMag, 3) }}</strong>
            </div>
            <div class="stat">
              <span>∠C</span>
              <strong>{{ formatPi(centroidPhase) }}</strong>
            </div>
            <div class="stat">
              <span>t</span>
              <strong>{{ currentSample ? formatNumber(currentSample.t, 3) : '—' }}</strong>
            </div>
            <div class="stat">
              <span>x(t)</span>
              <strong>{{ currentSample ? formatNumber(currentSample.x, 3) : '—' }}</strong>
            </div>
          </div>

          <p v-if="progress < 0.999" class="canvas-note">
            质心按已画部分累计；右侧频谱仍对应完整区间。
          </p>
        </section>
      </div>

      <SpectrumPanel
        :signal="signal"
        :spectrum="spectrum"
        :omega="omega"
        :tab="spectrumTab"
        :phase-mode="phaseMode"
        :y-mode="yMode"
        :fixed-y-max="fixedYMax"
        :marker-mag-x="markerMagX"
        :marker-phase-principal="markerPhasePrincipal"
        :marker-phase-unwrapped="markerPhaseUnwrapped"
        :theme="theme"
        :palette="curvePalette"
        @update:tab="onTabUpdate"
        @update:phase-mode="onPhaseModeUpdate"
        @update:y-mode="onYModeUpdate"
        @update:fixed-y-max="onFixedYMaxUpdate"
        @update:omega="setOmega"
        @pause="pausePlayback"
      />
    </main>

    <section class="panel controls">
      <div class="expression-row">
        <label class="field expression-field">
          <span class="field-label">x(t) =</span>
          <input
            ref="expressionEl"
            v-model="expressionInput"
            class="text-input"
            type="text"
            spellcheck="false"
            autocomplete="off"
            aria-label="函数表达式"
            placeholder="例如 sin(2*pi*t) + 0.5*cos(6*pi*t)"
          />
        </label>
        <label class="field preset-field">
          <span class="field-label">示例</span>
          <select
            class="select-input"
            :value="selectedPresetId"
            :title="presetHint"
            aria-label="选择示例函数"
            @change="onPresetChange"
          >
            <option v-for="preset in PRESETS" :key="preset.id" :value="preset.id">
              {{ preset.name }}
            </option>
          </select>
        </label>
      </div>

      <div class="expression-tools">
        <div class="formula-preview" aria-live="polite">
          <FormulaBlock v-if="formulaPreview" :tex="formulaPreview" :display="false" />
          <span v-else class="preview-placeholder">输入函数后在这里预览 LaTeX 公式</span>
        </div>
        <div class="math-toolbar" role="toolbar" aria-label="数学符号快捷输入">
          <button type="button" title="插入 π（写作 pi）" @click="insertSnippet('pi')">π</button>
          <button type="button" title="插入自然常数 e" @click="insertSnippet('e')">e</button>
          <button type="button" title="插入 t" @click="insertSnippet('t')">t</button>
          <button type="button" title="插入 sin(" @click="insertSnippet('sin(')">sin</button>
          <button type="button" title="插入 cos(" @click="insertSnippet('cos(')">cos</button>
          <button type="button" title="插入 exp(" @click="insertSnippet('exp(')">exp</button>
          <button type="button" title="插入 sqrt(" @click="insertSnippet('sqrt(')">√</button>
          <button type="button" title="插入 abs(" @click="insertSnippet('abs(')">abs</button>
          <button type="button" title="插入冲激函数 delta(t)" @click="insertSnippet('delta(t)')">δ(t)</button>
          <button type="button" title="插入阶跃函数 u(t)" @click="insertSnippet('u(t)')">u(t)</button>
          <button type="button" title="插入 ^" @click="insertSnippet('^')">^</button>
          <button type="button" title="插入括号" @click="insertSnippet('()', 1)">( )</button>
          <button type="button" title="插入加号" @click="insertSnippet('+')">+</button>
          <button type="button" title="插入减号" @click="insertSnippet('-')">−</button>
          <button type="button" title="插入乘号（写作 *）" @click="insertSnippet('*')">×</button>
          <button type="button" title="插入除号（写作 /）" @click="insertSnippet('/')">÷</button>
        </div>
      </div>

      <div class="control-grid">
        <div class="control-block">
          <div class="control-head">
            <span>时间区间</span>
            <span class="mono">T = {{ formatNumber(timeSpan, 3) }} s</span>
          </div>
          <DualRangeSlider
            :min="viewMin"
            :max="viewMax"
            :model-value="[t0, t1]"
            :step="0.001"
            :min-gap="0.001"
            @update:model-value="onIntervalUpdate"
          />
          <div class="inline-fields">
            <label>
              t₀
              <input
                class="number-input"
                type="number"
                step="0.001"
                :value="t0"
                @change="onT0Change"
              />
            </label>
            <label>
              t₁
              <input
                class="number-input"
                type="number"
                step="0.001"
                :value="t1"
                @change="onT1Change"
              />
            </label>
          </div>
          <div class="range-inline">
            <span>滑块范围</span>
            <input
              class="number-input"
              type="number"
              step="0.1"
              :value="formatNumber(viewMin, 3)"
              aria-label="时间滑块最小值"
              @change="onViewMinInput"
            />
            <span>至</span>
            <input
              class="number-input"
              type="number"
              step="0.1"
              :value="formatNumber(viewMax, 3)"
              aria-label="时间滑块最大值"
              @change="onViewMaxInput"
            />
          </div>
        </div>

        <div class="control-block">
          <div class="control-head">
            <span>频率 ω</span>
            <span class="mono">{{ formatNumber(omegaHz, 3) }} Hz</span>
          </div>
          <input
            class="native-range"
            type="range"
            :min="omegaMin"
            :max="omegaMax"
            :step="omegaStep"
            :value="omega"
            aria-label="当前角频率"
            @input="onOmegaSlider"
          />
          <div class="inline-fields">
            <label>
              ω
              <input
                class="number-input"
                type="number"
                step="0.001"
                :value="formatNumber(omega, 4)"
                @change="onOmegaNumberChange"
              />
            </label>
            <label>
              ±ω
              <input
                class="number-input"
                type="number"
                min="0.01"
                step="0.1"
                :value="formatNumber(omegaMaxInput, 4)"
                aria-label="频率范围半宽"
                @change="onOmegaMaxInput"
              />
            </label>
            <span class="muted-note">±{{ formatNumber(omegaMaxHz, 2) }} Hz</span>
          </div>
          <p v-if="nyquistExceeded" class="warn-note">
            ω 范围超过采样 Nyquist，频谱已限制到 ±{{ formatNumber(spectrum?.omegaNyquist ?? 0, 2) }} rad/s。
          </p>
        </div>

        <div class="control-block">
          <div class="control-head">
            <span>播放</span>
            <span class="mono">{{ progressPercent }}%</span>
          </div>
          <div class="play-row">
            <button
              type="button"
              class="play-button"
              :class="{ active: playing && playMode === 'time' }"
              @click="toggleTime"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M4 2.8v10.4L13 8 4 2.8Z" fill="currentColor" />
              </svg>
              时间扫描
            </button>
            <button
              type="button"
              class="play-button"
              :class="{ active: playing && playMode === 'frequency' }"
              @click="toggleFrequency"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M1.5 8c1.4-3 2.8-3 4.2 0s2.8 3 4.2 0 2.8-3 4.2 0"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                />
              </svg>
              频率扫描
            </button>
            <button
              type="button"
              class="play-button"
              :class="{ active: playing && playMode === 'expand' }"
              title="从 0 开始，向正负两端对称扩张时间区间"
              @click="toggleExpand"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M1.5 8h13M4.5 5 1.5 8l3 3M11.5 5l3 3-3 3"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
              区间扩张
            </button>
            <button type="button" class="ghost-button compact" :disabled="!playing" @click="pausePlayback">
              暂停
            </button>
            <label class="speed-select">
              速度
              <select
                class="select-input"
                :value="playbackSpeed"
                aria-label="播放速度"
                @change="onPlaybackSpeedChange"
              >
                <option :value="0.5">0.5×</option>
                <option :value="1">1×</option>
                <option :value="1.5">1.5×</option>
                <option :value="2">2×</option>
                <option :value="3">3×</option>
              </select>
            </label>
          </div>
          <label class="progress-field">
            <span>缠绕进度</span>
            <input
              v-model.number="progress"
              type="range"
              min="0"
              max="1"
              step="0.001"
              aria-label="缠绕进度"
              @input="onProgressInput"
            />
          </label>
          <div class="play-meta">
            当前 t = {{ formatNumber(timeAtProgress, 3) }} s · N = {{ signal ? signal.t.length : '—' }}
          </div>
        </div>

      </div>
    </section>

    <div v-if="error" class="error-toast" role="alert">
      <span>{{ error }}</span>
      <button type="button" class="text-button" @click="retry">重试</button>
    </div>

    <SettingsSidebar
      v-if="settingsOpen"
      :view-min="viewMin"
      :view-max="viewMax"
      :omega-max="omegaMaxInput"
      :samples="samples"
      :window-type="windowType"
      :show-samples="showSamples"
      :palette="curvePalette"
      @update:view-min="onViewMinUpdate"
      @update:view-max="onViewMaxUpdate"
      @update:omega-max="onOmegaMaxUpdate"
      @update:samples="onSamplesUpdate"
      @update:window-type="onWindowUpdate"
      @update:show-samples="onShowSamplesUpdate"
      @update:palette="onCurvePaletteUpdate"
      @close="settingsOpen = false"
    />

    <Transition name="drawer">
      <div v-if="helpOpen" class="help-backdrop" @click.self="helpOpen = false">
        <aside
          class="help-drawer"
          role="dialog"
          aria-modal="true"
          aria-labelledby="help-title"
        >
          <button
            type="button"
            class="close-button"
            aria-label="关闭原理说明"
            @click="helpOpen = false"
          >
            ×
          </button>

          <span class="eyebrow">原理</span>
          <h2 id="help-title">把信号缠起来，看它的质心</h2>

          <div class="help-formula">
            <FormulaBlock :tex="formulaHeader" />
          </div>

          <p>
            对每一个角频率
            <span class="mono">ω</span>
            ，把时间轴上的每个采样点旋转
            <span class="mono">-ωt</span>
            ，信号值
            <span class="mono">x(t)</span>
            决定它离原点多远。整条曲线就是
            <span class="mono">x(t)e<sup>-jωt</sup></span>
            的轨迹。
          </p>

          <div class="help-formula">
            <FormulaBlock :tex="formulaWinding" />
          </div>

          <p>
            把所有点加起来得到矢量和，再除以点数，就是质心。离散中点采样下：
          </p>

          <div class="help-formula">
            <FormulaBlock :tex="formulaCentroid" />
          </div>

          <div class="help-formula">
            <FormulaBlock :tex="formulaRelation" />
          </div>

          <ul class="help-list">
            <li>
              质心到原点的距离是归一化幅度
              <span class="mono">|C|</span>
              ，角度是相位。
            </li>
            <li>
              右侧幅度谱显示的是未归一化的
              <span class="mono">|X(ω)|</span>
              ，所以曲线高度与质心半径相差一个
              <span class="mono">T</span>
              倍。
            </li>
            <li>
              相位以 π 为单位显示；「主值」保留 ±π 跳变，「连续展开」把跳变接起来。幅度接近 0
              的频率附近，相位本身会变化得非常快。
            </li>
            <li>
              时间扫描时，左侧质心是已画部分的平均，右侧频谱仍是完整区间。
            </li>
            <li>
              有限区间会带来频谱泄漏。矩形窗严格对应定义，Hann 窗可以演示主瓣变宽、旁瓣降低；
              Hann 窗还会让峰值降低（相干增益约 0.5），这是加窗的正常结果。
            </li>
            <li>
              拖动右侧频谱图可以直接设置当前
              <span class="mono">ω</span>
              ；负 ω 对应反向缠绕，右侧频谱会同时显示正负频率的双边图像。
            </li>
            <li>
              支持课程里的
              <span class="mono">u(t)</span>
              单位阶跃和
              <span class="mono">delta(t)</span>
              冲激函数（也可写
              <span class="mono">impulse/step/heaviside</span>
              ）。冲激用宽度随区间自适应、总面积为 1 的窄高斯近似，所以它不是一个无限高的理想 δ。
            </li>
          </ul>

          <p class="help-note">
            实验建议：先看「单余弦」，在 ω = 2π 处找到质心与峰值；再切到「单正弦」，观察相位变成
            -π/2；最后用「频率扫描」看峰值是如何被扫出来的。
          </p>
        </aside>
      </div>
    </Transition>
  </div>
</template>

<style scoped src="./app.css"></style>
