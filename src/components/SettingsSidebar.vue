<script setup lang="ts">
import { computed } from 'vue'
import { formatNumber } from '../core/format'
import {
  CURVE_PALETTE_OPTIONS,
  type CurvePaletteName,
} from '../core/theme'
import type { WindowType } from '../core/types'

const props = defineProps<{
  viewMin: number
  viewMax: number
  omegaMax: number
  samples: number
  windowType: WindowType
  showSamples: boolean
  palette: CurvePaletteName
}>()

const emit = defineEmits<{
  (event: 'update:viewMin', value: number): void
  (event: 'update:viewMax', value: number): void
  (event: 'update:omegaMax', value: number): void
  (event: 'update:samples', value: number): void
  (event: 'update:windowType', value: WindowType): void
  (event: 'update:showSamples', value: boolean): void
  (event: 'update:palette', value: CurvePaletteName): void
  (event: 'close'): void
}>()

const omegaMaxHz = computed(() => props.omegaMax / (2 * Math.PI))

function readNumber(event: Event, fallback: number): number | null {
  const input = event.target as HTMLInputElement
  const value = Number(input.value)
  if (!Number.isFinite(value)) {
    input.value = formatNumber(fallback, 3)
    return null
  }
  return value
}

function onViewMinChange(event: Event): void {
  const value = readNumber(event, props.viewMin)
  if (value !== null) emit('update:viewMin', value)
}

function onViewMaxChange(event: Event): void {
  const value = readNumber(event, props.viewMax)
  if (value !== null) emit('update:viewMax', value)
}

function onOmegaMaxChange(event: Event): void {
  const value = readNumber(event, props.omegaMax)
  if (value !== null) emit('update:omegaMax', value)
}

function onSamplesChange(event: Event): void {
  const value = Number((event.target as HTMLSelectElement).value)
  if ([1024, 2048, 4096, 8192].includes(value)) emit('update:samples', value)
}

function onWindowChange(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'rect' || value === 'hann') emit('update:windowType', value)
}

function onShowSamplesChange(event: Event): void {
  emit('update:showSamples', (event.target as HTMLInputElement).checked)
}

function onPaletteChange(event: Event): void {
  const value = (event.target as HTMLSelectElement).value as CurvePaletteName
  if (CURVE_PALETTE_OPTIONS.some((option) => option.id === value)) {
    emit('update:palette', value)
  }
}

function resetTimeRange(): void {
  emit('update:viewMin', -4)
  emit('update:viewMax', 4)
}
</script>

<template>
  <div class="settings-backdrop" @click.self="emit('close')">
    <aside
      class="settings-drawer"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <header class="settings-header">
        <div>
          <span class="eyebrow">设置</span>
          <h2 id="settings-title">高级设置</h2>
        </div>
        <button
          type="button"
          class="close-button"
          aria-label="关闭设置"
          @click="emit('close')"
        >
          ×
        </button>
      </header>

      <p class="settings-intro">
        这里放不常用的分析参数。时间滑块的范围是固定视图，不会随着区间输入自动放大；需要更大范围时在下面修改。
      </p>

      <section class="settings-section">
        <div class="section-title">
          <h3>时间轴范围</h3>
          <button type="button" class="text-button" @click="resetTimeRange">
            恢复默认 [-4, 4]
          </button>
        </div>
        <div class="field-row">
          <label>
            <span>最小 t</span>
            <input
              class="number-input"
              type="number"
              step="0.1"
              :value="formatNumber(viewMin, 3)"
              @change="onViewMinChange"
            />
          </label>
          <label>
            <span>最大 t</span>
            <input
              class="number-input"
              type="number"
              step="0.1"
              :value="formatNumber(viewMax, 3)"
              @change="onViewMaxChange"
            />
          </label>
        </div>
        <p class="section-note">
          当前滑块：{{ formatNumber(viewMin, 3) }} 到 {{ formatNumber(viewMax, 3) }} s。
          时间区间 t₀ / t₁ 会被限制在这个范围内。
        </p>
      </section>

      <section class="settings-section">
        <div class="section-title">
          <h3>频率显示范围</h3>
        </div>
        <div class="field-row">
          <label>
            <span>± ω 上限</span>
            <input
              class="number-input"
              type="number"
              min="0.01"
              step="0.1"
              :value="formatNumber(omegaMax, 4)"
              @change="onOmegaMaxChange"
            />
          </label>
        </div>
        <p class="section-note">
          双边范围：[-{{ formatNumber(omegaMax, 3) }}, +{{ formatNumber(omegaMax, 3) }}] rad/s，
          即 ±{{ formatNumber(omegaMaxHz, 3) }} Hz。负频率会反向缠绕。
        </p>
      </section>

      <section class="settings-section">
        <div class="section-title">
          <h3>外观</h3>
        </div>
        <div class="field-row">
          <label>
            <span>函数图像配色</span>
            <select class="select-input" :value="palette" @change="onPaletteChange">
              <option
                v-for="option in CURVE_PALETTE_OPTIONS"
                :key="option.id"
                :value="option.id"
              >
                {{ option.name }}
              </option>
            </select>
          </label>
        </div>
        <p class="section-note">
          只改变曲线和频谱的主色，网格、文字、质心和相位标记仍保持高对比度。
          浅色/深色主题在右上角切换。
        </p>
      </section>

      <section class="settings-section">
        <div class="section-title">
          <h3>分析参数</h3>
        </div>
        <div class="field-row">
          <label>
            <span>采样数</span>
            <select
              class="select-input"
              :value="samples"
              @change="onSamplesChange"
            >
              <option :value="1024">1024</option>
              <option :value="2048">2048</option>
              <option :value="4096">4096</option>
              <option :value="8192">8192</option>
            </select>
          </label>
          <label>
            <span>窗函数</span>
            <select
              class="select-input"
              :value="windowType"
              @change="onWindowChange"
            >
              <option value="rect">矩形窗</option>
              <option value="hann">Hann 窗</option>
            </select>
          </label>
        </div>
        <label class="checkbox">
          <input
            :checked="showSamples"
            type="checkbox"
            @change="onShowSamplesChange"
          />
          在缠绕图上显示采样点
        </label>
        <p class="section-note">
          采样数越大，频率分辨率越高，但计算也更慢。Hann 窗会降低峰值，这是加窗的正常结果。
        </p>
      </section>

      <section class="settings-section compact">
        <p class="section-note">
          修改后会自动重新分析。相位的主值/展开、幅度纵轴等显示选项仍留在右侧频谱面板。
        </p>
      </section>
    </aside>
  </div>
</template>

<style scoped>
.settings-backdrop {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  justify-content: flex-end;
  background: var(--backdrop);
  backdrop-filter: blur(5px);
}

.settings-drawer {
  width: min(390px, 94vw);
  height: 100%;
  overflow-y: auto;
  padding: 1.35rem 1.2rem 2rem;
  background: var(--drawer-bg);
  border-left: 1px solid var(--border);
  box-shadow: -24px 0 70px rgba(0, 0, 0, 0.18);
}

.settings-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.eyebrow {
  display: block;
  color: var(--accent-cyan);
  font-size: 0.66rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  font-weight: 650;
}

.settings-header h2 {
  margin: 0.05rem 0 0;
  color: var(--text-strong);
  font-size: 1.25rem;
  letter-spacing: -0.02em;
}

.close-button {
  width: 30px;
  height: 30px;
  flex: 0 0 auto;
  border-radius: 50%;
  border: 1px solid var(--border);
  background: var(--surface-weak);
  color: var(--text-muted);
  font-size: 1.1rem;
  line-height: 1;
}

.close-button:hover {
  background: var(--surface-hover);
  color: var(--text-strong);
}

.settings-intro {
  margin: 0.8rem 0 1rem;
  color: var(--text-muted);
  font-size: 0.78rem;
  line-height: 1.65;
}

.settings-section {
  padding: 0.9rem 0;
  border-top: 1px solid var(--border);
}

.settings-section.compact {
  padding-bottom: 0;
}

.section-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.7rem;
  margin-bottom: 0.55rem;
}

.section-title h3 {
  margin: 0;
  color: var(--text-strong);
  font-size: 0.86rem;
}

.field-row {
  display: flex;
  gap: 0.65rem;
}

.field-row label {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  color: var(--text-muted);
  font-size: 0.72rem;
}

.field-row .number-input,
.field-row .select-input {
  width: 100%;
  padding: 0.4rem 0.5rem;
  font-size: 0.78rem;
}

.section-note {
  margin: 0.55rem 0 0;
  color: var(--text-faint);
  font-size: 0.7rem;
  line-height: 1.6;
}

.checkbox {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin-top: 0.7rem;
  color: var(--text-muted);
  font-size: 0.76rem;
  cursor: pointer;
}

.checkbox input {
  accent-color: var(--accent-cyan);
}

.text-button {
  border: 0;
  background: transparent;
  color: var(--accent-cyan);
  font: inherit;
  font-size: 0.7rem;
  cursor: pointer;
  padding: 0;
}

.text-button:hover {
  text-decoration: underline;
}
</style>
