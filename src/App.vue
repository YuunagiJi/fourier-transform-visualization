<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import DualRangeSlider from './components/DualRangeSlider.vue'
import FormulaBlock from './components/FormulaBlock.vue'
import SettingsSidebar from './components/SettingsSidebar.vue'
import SpectrumPanel from './components/SpectrumPanel.vue'
import TimeDomainPlot from './components/TimeDomainPlot.vue'
import WindingPlot from './components/WindingPlot.vue'
import { useAnalysis } from './composables/useAnalysis'
import {
  EXPAND_MIN,
  EXPAND_SHAPING,
  EXPAND_TARGET,
  usePlayback,
} from './composables/usePlayback'
import { formatNumber, formatPi, wrapPhase } from './core/format'
import {
  DEFAULT_PRESET,
  DEFAULT_TIME_RANGE,
  PRESETS,
  type Preset,
} from './core/presets'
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
const PRESETS_KEY = 'fourier-winding-lab-presets'
const PRESET_VERSION_KEY = 'fourier-winding-lab-preset-version'
const PRESET_VERSION = 2
const NEW_PRESET_IDS = new Set(['cosine', 'sine'])

function markerForInterval(start: number, end: number): number {
  return start < 0 && end > 0 ? 0 : (start + end) / 2
}

function clonePreset(preset: Preset): Preset {
  return { ...preset }
}

function isValidPreset(value: unknown): value is Preset {
  if (!value || typeof value !== 'object') return false
  const preset = value as Record<string, unknown>
  return (
    typeof preset.id === 'string' &&
    typeof preset.name === 'string' &&
    typeof preset.expression === 'string' &&
    ['t0', 't1', 'viewMin', 'viewMax', 'omegaMax', 'omega'].every(
      (key) =>
        typeof preset[key] === 'number' &&
        Number.isFinite(preset[key] as number),
    )
  )
}

function loadPresetList(): Preset[] {
  try {
    const raw = localStorage.getItem(PRESETS_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        const valid = parsed.filter(isValidPreset).map(clonePreset)
        if (valid.length > 0) {
          const storedVersion = Number(localStorage.getItem(PRESET_VERSION_KEY) ?? '0')
          if (!Number.isFinite(storedVersion) || storedVersion < PRESET_VERSION) {
            const ids = new Set(valid.map((preset) => preset.id))
            const additions = PRESETS.filter(
              (preset) => NEW_PRESET_IDS.has(preset.id) && !ids.has(preset.id),
            ).map(clonePreset)
            localStorage.setItem(PRESET_VERSION_KEY, String(PRESET_VERSION))
            if (additions.length > 0) {
              const merged = [...valid, ...additions]
              localStorage.setItem(PRESETS_KEY, JSON.stringify(merged))
              return merged
            }
          }
          return valid
        }
      }
    }
    localStorage.setItem(PRESET_VERSION_KEY, String(PRESET_VERSION))
  } catch {
    // 忽略损坏或不可用的本地存储
  }
  return PRESETS.map(clonePreset)
}

const presetList = ref<Preset[]>(loadPresetList())
const initialPreset = presetList.value[0] ?? DEFAULT_PRESET

const expressionInput = ref(initialPreset.expression)
const appliedExpression = ref(initialPreset.expression)
const expressionEl = ref<HTMLInputElement | null>(null)
const t0 = ref(initialPreset.t0)
const t1 = ref(initialPreset.t1)
const markerTime = ref(markerForInterval(initialPreset.t0, initialPreset.t1))
const viewMin = ref(initialPreset.viewMin)
const viewMax = ref(initialPreset.viewMax)
const samples = ref(2048)
const windowType = ref<WindowType>('rect')
const omegaMaxInput = ref(initialPreset.omegaMax)
const omega = ref(initialPreset.omega)
const omegaInputMode = ref<'decimal' | 'pi'>('pi')
const progress = ref(1)
const spectrumTab = ref<SpectrumTab>('magnitude')
const phaseMode = ref<PhaseMode>('unwrapped')
const yMode = ref<YAxisMode>('auto')
const fixedYMax = ref(1)
const showSamples = ref(true)
const helpOpen = ref(false)
const settingsOpen = ref(false)
const controlsOpen = ref(false)
const selectedPresetId = ref(initialPreset.id)
const theme = ref<ThemeName>('light')
const curvePalette = ref<CurvePaletteName>(DEFAULT_CURVE_PALETTE)
const SPEED_PRESETS = [0.5, 1, 1.5, 2, 3]
const MIN_PLAYBACK_SPEED = 0.05
const MAX_PLAYBACK_SPEED = 10
const playbackSpeed = ref(1)
const scanMode = ref<'time' | 'frequency' | 'expand'>('time')
const normalizeSpectrum = ref(false)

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
const omegaInputScale = computed(() => (omegaInputMode.value === 'pi' ? Math.PI : 1))
const omegaInputValue = computed(() =>
  formatNumber(omega.value / omegaInputScale.value, 4),
)
const omegaMaxInputValue = computed(() =>
  formatNumber(omegaMaxInput.value / omegaInputScale.value, 4),
)
const nyquistExceeded = computed(
  () =>
    spectrum.value !== null &&
    omegaMaxInput.value > spectrum.value.effectiveOmegaMax + 1e-6,
)
const timeSpan = computed(() => Math.max(t1.value - t0.value, 0))
const scanProgress = computed(() => {
  if (scanMode.value === 'frequency') {
    const span = omegaMax.value - omegaMin.value
    if (!(span > 0)) return 0
    return Math.min(Math.max((omega.value - omegaMin.value) / span, 0), 1)
  }
  if (scanMode.value === 'expand') {
    const halfWidth = Math.max((t1.value - t0.value) / 2, 0)
    const normalized = Math.min(
      Math.max((halfWidth - EXPAND_MIN) / (EXPAND_TARGET - EXPAND_MIN), 0),
      1,
    )
    return (
      Math.log(1 + normalized * (Math.exp(EXPAND_SHAPING) - 1)) / EXPAND_SHAPING
    )
  }
  return Math.min(Math.max(progress.value, 0), 1)
})
const scanProgressLabel = computed(() => {
  if (scanMode.value === 'frequency') return '频率进度'
  if (scanMode.value === 'expand') return '区间进度'
  return '缠绕进度'
})
const scanProgressPercent = computed(() => Math.round(scanProgress.value * 100))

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
  const index = Math.max(
    0,
    Math.min(
      current.t.length - 1,
      Math.round((markerTime.value - current.t0) / current.dt - 0.5),
    ),
  )
  return { t: current.t[index]!, x: current.raw[index]! }
})

const selectedPreset = computed(
  () => presetList.value.find((preset) => preset.id === selectedPresetId.value) ?? null,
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

const hasImpulseExpression = computed(() =>
  /(?:^|[^A-Za-z0-9_])(?:delta|impulse|dirac)\s*\(/i.test(appliedExpression.value),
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
  markerTime,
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

watch([t0, t1], ([start, end]) => {
  if (markerTime.value < start || markerTime.value > end) {
    markerTime.value = markerForInterval(start, end)
  }
})

function spectrumDisplayPeak(): number {
  const current = spectrum.value
  if (!current) return 0
  const period = Math.max(t1.value - t0.value, 1e-12)
  return normalizeSpectrum.value ? current.maxMag / period : current.maxMag
}

watch(yMode, (mode, previous) => {
  if (mode === 'fixed' && previous !== 'fixed') {
    const peak = spectrumDisplayPeak()
    fixedYMax.value = peak > 0 ? Number((peak * 1.08).toPrecision(4)) : 1
  }
})

watch(normalizeSpectrum, () => {
  if (yMode.value !== 'fixed') return
  const peak = spectrumDisplayPeak()
  fixedYMax.value = peak > 0 ? Number((peak * 1.08).toPrecision(4)) : 1
})

function applyPreset(presetId: string): void {
  const preset = presetList.value.find((item) => item.id === presetId)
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
  markerTime.value = markerForInterval(preset.t0, preset.t1)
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
  const fallback =
    presetList.value.find((preset) => preset.id === DEFAULT_PRESET.id) ??
    presetList.value[0]
  if (fallback) applyPreset(fallback.id)
  viewMin.value = DEFAULT_TIME_RANGE[0]
  viewMax.value = DEFAULT_TIME_RANGE[1]
  clampIntervalToView()
  helpOpen.value = false
  settingsOpen.value = false
}

function addCurrentPreset(name: string): void {
  const cleanName =
    name.trim() ||
    `自定义示例 ${presetList.value.filter((preset) => preset.custom).length + 1}`
  const preset: Preset = {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    description: '自定义示例',
    expression: appliedExpression.value,
    t0: t0.value,
    t1: t1.value,
    viewMin: viewMin.value,
    viewMax: viewMax.value,
    omegaMax: omegaMaxInput.value,
    omega: omega.value,
    custom: true,
  }
  presetList.value = [...presetList.value, preset]
  selectedPresetId.value = preset.id
}

function deletePreset(id: string): void {
  if (presetList.value.length <= 1) return
  const index = presetList.value.findIndex((preset) => preset.id === id)
  if (index < 0) return

  const nextList = [...presetList.value]
  nextList.splice(index, 1)
  presetList.value = nextList

  if (selectedPresetId.value === id) {
    const next = nextList[Math.min(index, nextList.length - 1)]
    if (next) applyPreset(next.id)
  }
}

function reorderPresets(from: number, to: number): void {
  const list = [...presetList.value]
  if (from < 0 || from >= list.length || to < 0 || to > list.length) return
  const [item] = list.splice(from, 1)
  if (!item) return
  const insertion = from < to ? to - 1 : to
  list.splice(Math.max(0, Math.min(insertion, list.length)), 0, item)
  presetList.value = list
}

function selectPreset(id: string): void {
  applyPreset(id)
}

function onIntervalUpdate(value: [number, number]): void {
  scanMode.value = 'time'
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
  scanMode.value = 'time'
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
  scanMode.value = 'time'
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

function setOmegaInputMode(mode: 'decimal' | 'pi'): void {
  omegaInputMode.value = mode
}

function onOmegaNumberChange(event: Event): void {
  const input = event.target as HTMLInputElement
  const raw = Number(input.value)
  if (!Number.isFinite(raw)) {
    input.value = omegaInputValue.value
    return
  }
  pausePlayback()
  const value = raw * omegaInputScale.value
  omega.value = Math.min(Math.max(value, omegaMin.value), omegaMax.value)
  input.value = omegaInputValue.value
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
  const raw = Number(input.value)
  if (!Number.isFinite(raw) || raw <= 0) {
    input.value = omegaMaxInputValue.value
    return
  }
  onOmegaMaxUpdate(raw * omegaInputScale.value)
  input.value = omegaMaxInputValue.value
}

function setOmega(value: number): void {
  pausePlayback()
  omega.value = Math.min(Math.max(value, omegaMin.value), omegaMax.value)
}

function onTimeScanClick(): void {
  scanMode.value = 'time'
  toggleTime()
}

function onFrequencyScanClick(): void {
  scanMode.value = 'frequency'
  toggleFrequency()
}

function onExpandScanClick(): void {
  scanMode.value = 'expand'
  toggleExpand()
}

function onScanProgressInput(event: Event): void {
  const input = event.target as HTMLInputElement
  const raw = Number(input.value)
  if (!Number.isFinite(raw)) return
  const value = Math.min(Math.max(raw, 0), 1)
  pausePlayback()

  if (scanMode.value === 'frequency') {
    omega.value = omegaMin.value + value * (omegaMax.value - omegaMin.value)
    return
  }

  if (scanMode.value === 'expand') {
    const normalized =
      (Math.exp(EXPAND_SHAPING * value) - 1) /
      (Math.exp(EXPAND_SHAPING) - 1)
    const halfWidth =
      EXPAND_MIN + (EXPAND_TARGET - EXPAND_MIN) * normalized
    viewMin.value = -EXPAND_TARGET
    viewMax.value = EXPAND_TARGET
    t0.value = -halfWidth
    t1.value = halfWidth
    markerTime.value = Math.min(Math.max(markerTime.value, t0.value), t1.value)
    progress.value = 1
    return
  }

  progress.value = value
  markerTime.value = t0.value + value * timeSpan.value
}

function onMarkerTimeUpdate(value: number): void {
  scanMode.value = 'time'
  pausePlayback()
  markerTime.value = Math.min(Math.max(value, t0.value), t1.value)
  progress.value = 1
}

function onMarkerTimeInput(event: Event): void {
  const input = event.target as HTMLInputElement
  const value = Number(input.value)
  if (!Number.isFinite(value)) {
    input.value = formatNumber(markerTime.value, 3)
    return
  }
  onMarkerTimeUpdate(value)
  input.value = formatNumber(markerTime.value, 3)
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

function normalizePlaybackSpeed(value: number): number {
  return Math.min(
    Math.max(Math.round(value * 100) / 100, MIN_PLAYBACK_SPEED),
    MAX_PLAYBACK_SPEED,
  )
}

function onPlaybackSpeedChange(event: Event): void {
  const value = Number((event.target as HTMLSelectElement).value)
  if (Number.isFinite(value) && value > 0) {
    playbackSpeed.value = normalizePlaybackSpeed(value)
  }
}

function onPlaybackSpeedInput(event: Event): void {
  const input = event.target as HTMLInputElement
  const value = Number(input.value)
  if (!Number.isFinite(value) || value <= 0) {
    input.value = playbackSpeed.value.toFixed(2)
    return
  }
  playbackSpeed.value = normalizePlaybackSpeed(value)
  input.value = playbackSpeed.value.toFixed(2)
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

function onNormalizedUpdate(value: boolean): void {
  normalizeSpectrum.value = value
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

watch(
  presetList,
  () => {
    try {
      localStorage.setItem(PRESETS_KEY, JSON.stringify(presetList.value))
    } catch {
      // 忽略
    }
  },
  { deep: true },
)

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
  <div class="app-shell" :class="{ 'controls-open': controlsOpen }">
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
          <h1>傅里叶变换可视化</h1>
          <p>缠绕实验室 · 把信号绕圆缠绕，用质心读懂频域</p>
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
        <button
          type="button"
          class="ghost-button"
          :class="{ active: controlsOpen }"
          :aria-pressed="controlsOpen"
          @click="controlsOpen = !controlsOpen"
        >
          {{ controlsOpen ? '收起函数与参数' : '调整函数与参数' }}
        </button>
        <button type="button" class="ghost-button" @click="settingsOpen = true">设置</button>
        <button type="button" class="ghost-button" @click="helpOpen = true">原理与图解</button>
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
              :marker-time="markerTime"
              :theme="theme"
              :palette="curvePalette"
              @seek="onMarkerTimeUpdate"
            />
          </div>
        </section>

        <section class="panel winding-panel winding-hero">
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
              :marker-time="markerTime"
              :show-samples="showSamples"
              :theme="theme"
              :palette="curvePalette"
            />
          </div>

          <p v-if="hasImpulseExpression" class="impulse-note">
            <strong>冲激的缠绕图：</strong>
            对单位冲激 <span class="mono">δ(t − t₀)</span>，理想情况下缠绕图是一条位于无穷远的单点。
            旋转因子 <span class="mono">e<sup>-jωt₀</sup></span> 的模恒为 1，所以冲激项在所有频率的幅度贡献相同；单看
            <span class="mono">δ(t)</span> 时频谱恒为 <span class="mono">|X(ω)| = 1</span>。若 <span class="mono">t₀ = 0</span>（默认的
            <span class="mono">δ(t)</span>），<span class="mono">e<sup>0</sup> = 1</span>，缠绕点始终在正实轴同一方向，不会随 ω 转圈；若冲激有时移，方向会随 ω 旋转，但幅度仍不变；若叠加其他函数或缩放系数，总频谱按线性叠加。离散采样时冲激峰值约为
            <span class="mono">1/Δt</span>，比质心 <span class="mono">1/T</span> 大
            <span class="mono">N</span> 倍，线性坐标无法同时容纳两者，所以冲激点会被截断在视图边缘、只保留方向；质心仍按完整区间计算并显示在中心附近。
          </p>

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
        class="spectrum-host"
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
        :normalized="normalizeSpectrum"
        :theme="theme"
        :palette="curvePalette"
        @update:tab="onTabUpdate"
        @update:phase-mode="onPhaseModeUpdate"
        @update:y-mode="onYModeUpdate"
        @update:fixed-y-max="onFixedYMaxUpdate"
        @update:normalized="onNormalizedUpdate"
        @update:omega="setOmega"
        @pause="pausePlayback"
      />
    </main>

    <section v-if="controlsOpen" class="panel controls controls-expanded">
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
            <option v-for="preset in presetList" :key="preset.id" :value="preset.id">
              {{ preset.name }}
            </option>
          </select>
        </label>
        <button
          type="button"
          class="ghost-button compact controls-collapse"
          @click="controlsOpen = false"
        >
          收起函数与参数
        </button>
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
            <span class="mono time-head-meta">
              T = {{ formatNumber(timeSpan, 3) }} s · t =
              <input
                class="number-input marker-input"
                type="number"
                step="0.001"
                :min="t0"
                :max="t1"
                :value="formatNumber(markerTime, 3)"
                aria-label="当前时间 t"
                title="直接输入当前时间 t（对应滑块中间手柄）"
                @change="onMarkerTimeInput"
              />
              s
            </span>
          </div>
          <DualRangeSlider
            :min="viewMin"
            :max="viewMax"
            :model-value="[t0, t1]"
            :current="markerTime"
            :step="0.001"
            :min-gap="0.001"
            @update:model-value="onIntervalUpdate"
            @update:current="onMarkerTimeUpdate"
          />
          <div class="inline-fields time-fields" title="拖动中间手柄选择当前 t">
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
            <span class="range-group">
              <span>范围</span>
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
            </span>
          </div>
        </div>

        <div class="control-block">
          <div class="control-head">
            <span>频率 ω</span>
            <span class="omega-head-right">
              <span class="mono">{{ formatNumber(omegaHz, 3) }} Hz</span>
              <span class="unit-toggle" role="group" aria-label="ω 输入单位">
                <button
                  type="button"
                  :class="{ active: omegaInputMode === 'decimal' }"
                  title="按 rad/s 输入"
                  @click="setOmegaInputMode('decimal')"
                >
                  小数
                </button>
                <button
                  type="button"
                  :class="{ active: omegaInputMode === 'pi' }"
                  title="输入值会乘以 π"
                  @click="setOmegaInputMode('pi')"
                >
                  ×π
                </button>
              </span>
            </span>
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
          <div class="inline-fields omega-fields">
            <label :title="omegaInputMode === 'pi' ? '输入 2 表示 ω = 2π rad/s' : '按 rad/s 输入'">
              {{ omegaInputMode === 'pi' ? 'ω/π' : 'ω' }}
              <input
                class="number-input"
                type="number"
                :step="omegaInputMode === 'pi' ? 0.01 : 0.001"
                :value="omegaInputValue"
                :aria-label="omegaInputMode === 'pi' ? '当前角频率，π 的倍数' : '当前角频率，rad/s'"
                @change="onOmegaNumberChange"
              />
            </label>
            <label :title="omegaInputMode === 'pi' ? '输入 8 表示范围半宽 8π rad/s' : '按 rad/s 输入范围半宽'">
              {{ omegaInputMode === 'pi' ? '±ω/π' : '±ω' }}
              <input
                class="number-input"
                type="number"
                :min="omegaInputMode === 'pi' ? 0.001 : 0.01"
                :step="omegaInputMode === 'pi' ? 0.01 : 0.1"
                :value="omegaMaxInputValue"
                :aria-label="omegaInputMode === 'pi' ? '频率范围半宽，π 的倍数' : '频率范围半宽，rad/s'"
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
            <span class="mono">{{ scanProgressPercent }}%</span>
          </div>
          <div class="play-row">
            <button
              type="button"
              class="play-button"
              :class="{ active: playing && playMode === 'time' }"
              @click="onTimeScanClick"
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
              @click="onFrequencyScanClick"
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
              @click="onExpandScanClick"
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
                <option v-if="!SPEED_PRESETS.includes(playbackSpeed)" :value="playbackSpeed">
                  {{ formatNumber(playbackSpeed, 2) }}×
                </option>
              </select>
            </label>
          </div>
          <label class="progress-field">
            <span>{{ scanProgressLabel }}</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.001"
              :value="scanProgress"
              :aria-label="scanProgressLabel"
              @input="onScanProgressInput"
            />
          </label>
          <div class="play-meta">
            当前 t = {{ formatNumber(markerTime, 3) }} s · N = {{ signal ? signal.t.length : '—' }}
          </div>
          <label class="custom-speed-row">
            <span>自定义速度</span>
            <input
              class="number-input speed-input"
              type="number"
              min="0.05"
              max="10"
              step="0.01"
              :value="playbackSpeed.toFixed(2)"
              aria-label="自定义播放速度"
              title="范围 0.05–10.00，精确到小数点后两位"
              @change="onPlaybackSpeedInput"
            />
            <span class="speed-unit">×</span>
            <span class="muted-note">0.05–10.00，精确到 0.01</span>
          </label>
        </div>

      </div>
    </section>

    <section v-else class="compact-dock">
      <div class="dock-function">
        <span class="dock-kicker">当前函数</span>
        <div class="dock-formula">
          <FormulaBlock v-if="formulaPreview" :tex="formulaPreview" :display="false" />
          <span v-else class="preview-placeholder">{{ appliedExpression }}</span>
        </div>
      </div>

      <div class="dock-playback">
        <button
          type="button"
          class="play-button"
          :class="{ active: playing && playMode === 'time' }"
          @click="onTimeScanClick"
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
          @click="onFrequencyScanClick"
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
          @click="onExpandScanClick"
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
            <option v-if="!SPEED_PRESETS.includes(playbackSpeed)" :value="playbackSpeed">
              {{ formatNumber(playbackSpeed, 2) }}×
            </option>
          </select>
        </label>
      </div>

      <div class="dock-side">
        <span class="dock-meta">
          ω = {{ formatNumber(omega, 3) }} rad/s · {{ scanProgressPercent }}%
        </span>
        <button type="button" class="ghost-button dock-toggle" @click="controlsOpen = true">
          调整函数与参数
        </button>
      </div>
    </section>

    <div v-if="error" class="error-toast" role="alert">
      <span>{{ error }}</span>
      <button type="button" class="text-button" @click="retry">重试</button>
    </div>

    <SettingsSidebar
      v-if="settingsOpen"
      :samples="samples"
      :window-type="windowType"
      :show-samples="showSamples"
      :palette="curvePalette"
      :presets="presetList"
      :current-preset-id="selectedPresetId"
      @update:samples="onSamplesUpdate"
      @update:window-type="onWindowUpdate"
      @update:show-samples="onShowSamplesUpdate"
      @update:palette="onCurvePaletteUpdate"
      @add-preset="addCurrentPreset"
      @delete-preset="deletePreset"
      @reorder-presets="reorderPresets"
      @select-preset="selectPreset"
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
            aria-label="关闭原理与图解"
            @click="helpOpen = false"
          >
            ×
          </button>

          <span class="eyebrow">原理与图解</span>
          <h2 id="help-title">把信号缠起来，看它的质心</h2>

          <p class="help-source">
            本可视化实现基于 3Blue1Brown 的视频
            <a
              href="https://www.bilibili.com/video/BV1pW411J7s8"
              target="_blank"
              rel="noreferrer"
            >
              《形象展示傅里叶变换》
            </a>
            。视频把信号绕到圆周上，并用整条曲线的质心（center of mass）判断某个频率是否存在：
            当缠绕频率与信号频率一致时，曲线朝同一方向叠加，质心远离原点；其他频率下相互抵消，质心靠近原点。
            连续改变缠绕频率，质心长度扫出的曲线就是频谱。
          </p>

          <p>
            本页沿用这个「缠绕 + 质心」的核心视角，并把它扩展成可交互的双边频谱、相位曲线和课程信号实验。
          </p>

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

          <h3 class="help-subtitle">界面元素与数学对应</h3>
          <div class="ui-map">
            <div class="ui-map-row">
              <span class="ui-map-key">缠绕曲线</span>
              <span class="ui-map-value">
                左侧曲线是 <span class="mono">z(t) = x(t)e<sup>-jωt</sup></span>。每个采样点离原点的距离是
                <span class="mono">|x(t)|</span>，旋转角由 <span class="mono">ω</span> 和
                <span class="mono">t</span> 共同决定。
              </span>
            </div>
            <div class="ui-map-row">
              <span class="ui-map-key">当前点 / 时间标记</span>
              <span class="ui-map-value">
                黑色当前点对应时域图上的标记时间 <span class="mono">t</span>；两侧虚线把同一个瞬间对齐。
                可以直接点击或拖动时域图，也可以拖动时间滑块中间手柄来移动这个点；这些操作都不会改变积分区间，也不会重新计算频谱。
              </span>
            </div>
            <div class="ui-map-row">
              <span class="ui-map-key">质心 C</span>
              <span class="ui-map-value">
                所有缠绕点的平均 <span class="mono">C(ω) = (1/N)Σz(t<sub>k</sub>) ≈ X(ω)/T</span>，
                它把当前频率下的复幅度浓缩成一个点。
              </span>
            </div>
            <div class="ui-map-row">
              <span class="ui-map-key">|C| 与 ∠C</span>
              <span class="ui-map-value">
                质心到原点的距离是归一化幅度 <span class="mono">|X|/T</span>，方向角是相位
                <span class="mono">∠X</span>；虚线圆和琥珀色质心向量分别表示长度与方向。
              </span>
            </div>
            <div class="ui-map-row">
              <span class="ui-map-key">时域图</span>
              <span class="ui-map-value">
                显示原始信号 <span class="mono">x(t)</span> 和积分区间
                <span class="mono">[t₀, t₁]</span>。拖动端点会改变积分区间并重新分析；中间手柄只移动时间标记。
              </span>
            </div>
            <div class="ui-map-row">
              <span class="ui-map-key">右侧频谱</span>
              <span class="ui-map-value">
                幅度谱是 <span class="mono">|X(ω)|</span>，相位谱是
                <span class="mono">∠X(ω)</span>；当前 ω 的标记与左侧质心同步。负频率是实信号的正频率共轭镜像。
              </span>
            </div>
            <div class="ui-map-row">
              <span class="ui-map-key">ω 控制</span>
              <span class="ui-map-value">
                改变缠绕角速度。负 ω 对应反向缠绕；数值输入支持 rad/s 和 ×π 两种模式。
              </span>
            </div>
            <div class="ui-map-row">
              <span class="ui-map-key">播放按钮</span>
              <span class="ui-map-value">
                时间扫描让曲线逐步画出，质心按已画部分累计；频率扫描连续改变 ω，扫出频谱；区间扩张改变积分区间，因此质心和频谱对应新的 T。下方「进度」会跟随当前扫描：时间扫描对应缠绕进度，频率扫描对应 ω 在频率范围内的位置，区间扩张对应区间扩张进度；拖动进度会暂停动画并直接控制当前扫描。
              </span>
            </div>
            <div class="ui-map-row">
              <span class="ui-map-key">显示选项</span>
              <span class="ui-map-value">
                「归一化 |X|/T」让右侧幅度与左侧质心尺度一致；Hann 窗改变实际参与分析的信号；固定纵轴只改变显示范围，不改变数据。
              </span>
            </div>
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
              视频中通过连续改变缠绕频率来“扫出”频谱；本页的「频率扫描」按钮复现的正是这一过程，右侧幅度谱上的标记会跟着移动。
            </li>
            <li>
              视频用质心位置理解频率；本页进一步把质心的角度标成相位，并提供主值 / 连续展开两种查看方式。
            </li>
            <li>
              视频展示的是连续信号的缠绕直觉；本页在同样视角上补充了离散采样、双边频谱、窗函数和冲激等课程内容。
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
              ）。冲激用半宽为一个采样间隔、离散面积为 1 的三角核近似；时域图用箭头标出尖峰，复平面图会把超出视图的冲激点截断并注明。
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
