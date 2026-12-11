<script setup lang="ts">
import { ref } from 'vue'
import type { Preset } from '../core/presets'
import {
  CURVE_PALETTE_OPTIONS,
  type CurvePaletteName,
} from '../core/theme'
import type { WindowType } from '../core/types'

const props = defineProps<{
  samples: number
  windowType: WindowType
  showSamples: boolean
  palette: CurvePaletteName
  presets: Preset[]
  currentPresetId: string
}>()

const emit = defineEmits<{
  (event: 'update:samples', value: number): void
  (event: 'update:windowType', value: WindowType): void
  (event: 'update:showSamples', value: boolean): void
  (event: 'update:palette', value: CurvePaletteName): void
  (event: 'addPreset', name: string): void
  (event: 'deletePreset', id: string): void
  (event: 'reorderPresets', from: number, to: number): void
  (event: 'selectPreset', id: string): void
  (event: 'close'): void
}>()

const newPresetName = ref('')
const draggingIndex = ref<number | null>(null)
const dragOverIndex = ref<number | null>(null)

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

function addPreset(): void {
  emit('addPreset', newPresetName.value)
  newPresetName.value = ''
}

function onDragStart(index: number, event: DragEvent): void {
  draggingIndex.value = index
  dragOverIndex.value = index
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(index))
  }
}

function onDragOver(index: number, event: DragEvent): void {
  event.preventDefault()
  dragOverIndex.value = index
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
}

function onDrop(index: number, event: DragEvent): void {
  event.preventDefault()
  const from =
    draggingIndex.value ??
    Number(event.dataTransfer?.getData('text/plain') ?? Number.NaN)
  if (Number.isFinite(from) && from !== index) {
    emit('reorderPresets', from, index)
  }
  draggingIndex.value = null
  dragOverIndex.value = null
}

function onDragEnd(): void {
  draggingIndex.value = null
  dragOverIndex.value = null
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
          <h2 id="settings-title">显示与分析</h2>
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
        这里放外观、示例函数和分析参数等显示与分析选项。
      </p>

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
          <h3>示例函数</h3>
          <span class="section-note">{{ presets.length }} 个</span>
        </div>
        <div class="preset-add-row">
          <input
            v-model="newPresetName"
            class="text-input"
            type="text"
            placeholder="新示例名称（可选）"
            aria-label="新示例名称"
            @keydown.enter.prevent="addPreset"
          />
          <button type="button" class="text-button" @click="addPreset">
            添加当前配置
          </button>
        </div>
        <ul class="preset-list">
          <li
            v-for="(preset, index) in presets"
            :key="preset.id"
            class="preset-item"
            :class="{
              current: preset.id === currentPresetId,
              dragging: draggingIndex === index,
              'drag-over': dragOverIndex === index && draggingIndex !== index,
            }"
            draggable="true"
            @dragstart="onDragStart(index, $event)"
            @dragover="onDragOver(index, $event)"
            @drop="onDrop(index, $event)"
            @dragend="onDragEnd"
          >
            <span class="drag-handle" title="拖动调整顺序">⠿</span>
            <div class="preset-copy">
              <strong>{{ preset.name }}</strong>
              <span>{{ preset.expression }}</span>
            </div>
            <button
              type="button"
              class="preset-action load"
              @click="emit('selectPreset', preset.id)"
            >
              载入
            </button>
            <button
              type="button"
              class="preset-action delete"
              :disabled="presets.length <= 1"
              :aria-label="`删除示例 ${preset.name}`"
              @click="emit('deletePreset', preset.id)"
            >
              ×
            </button>
          </li>
        </ul>
        <p class="section-note">
          拖动左侧手柄排序；「添加当前配置」会保存当前表达式、时间区间和频率范围等配置。
          列表保存在浏览器本地。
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

.preset-add-row {
  display: flex;
  gap: 0.45rem;
  align-items: center;
}

.preset-add-row .text-input {
  flex: 1;
  min-width: 0;
  padding: 0.38rem 0.5rem;
  font-size: 0.74rem;
  font-family: var(--sans);
}

.preset-add-row .text-button {
  flex: 0 0 auto;
  white-space: nowrap;
}

.preset-list {
  list-style: none;
  margin: 0.65rem 0 0;
  padding: 0;
  max-height: 16rem;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
}

.preset-item {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
  padding: 0.32rem 0.38rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-weak);
  transition: border-color 120ms ease, background 120ms ease, opacity 120ms ease;
}

.preset-item.current {
  border-color: var(--cyan-soft-border);
  background: var(--cyan-soft-bg);
}

.preset-item.dragging {
  opacity: 0.45;
}

.preset-item.drag-over {
  border-color: var(--accent-cyan);
  box-shadow: 0 0 0 2px var(--cyan-soft-bg);
}

.drag-handle {
  flex: 0 0 auto;
  color: var(--text-faint);
  cursor: grab;
  font-size: 0.9rem;
  line-height: 1;
  user-select: none;
}

.drag-handle:active {
  cursor: grabbing;
}

.preset-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.05rem;
}

.preset-copy strong {
  color: var(--text-strong);
  font-size: 0.72rem;
  font-weight: 550;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.preset-copy span {
  color: var(--text-faint);
  font-family: var(--mono);
  font-size: 0.62rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.preset-action {
  flex: 0 0 auto;
  border: 0;
  background: transparent;
  color: var(--text-muted);
  font-size: 0.66rem;
  padding: 0.12rem 0.18rem;
  cursor: pointer;
}

.preset-action:hover {
  color: var(--text-strong);
}

.preset-action.load {
  color: var(--accent-cyan);
}

.preset-action.delete {
  color: var(--text-faint);
  font-size: 0.9rem;
  line-height: 1;
}

.preset-action.delete:hover {
  color: var(--danger);
}

.preset-action:disabled {
  opacity: 0.3;
  cursor: not-allowed;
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
