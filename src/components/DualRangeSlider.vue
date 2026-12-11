<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { clamp, formatNumber } from '../core/format'

const props = withDefaults(
  defineProps<{
    min: number
    max: number
    modelValue: [number, number]
    step?: number
    minGap?: number
    disabled?: boolean
  }>(),
  {
    step: 0.01,
    minGap: 0.01,
    disabled: false,
  },
)

const emit = defineEmits<{
  (event: 'update:modelValue', value: [number, number]): void
}>()

type Handle = 'start' | 'end'

const trackRef = ref<HTMLElement | null>(null)
const dragging = ref<Handle | null>(null)

const span = computed(() => Math.max(props.max - props.min, 1e-12))
const startPercent = computed(() => ((props.modelValue[0] - props.min) / span.value) * 100)
const endPercent = computed(() => ((props.modelValue[1] - props.min) / span.value) * 100)

function roundValue(value: number): number {
  const stepped = Math.round((value - props.min) / props.step) * props.step + props.min
  return Number(clamp(stepped, props.min, props.max).toFixed(6))
}

function valueFromClientX(clientX: number): number {
  const rect = trackRef.value?.getBoundingClientRect()
  if (!rect || rect.width <= 0) return props.min
  const ratio = clamp((clientX - rect.left) / rect.width, 0, 1)
  return roundValue(props.min + ratio * span.value)
}

function commit(handle: Handle, value: number): void {
  const [start, end] = props.modelValue
  if (handle === 'start') {
    const next = clamp(value, props.min, end - props.minGap)
    if (Math.abs(next - start) < 1e-9) return
    emit('update:modelValue', [next, end])
  } else {
    const next = clamp(value, start + props.minGap, props.max)
    if (Math.abs(next - end) < 1e-9) return
    emit('update:modelValue', [start, next])
  }
}

function onPointerMove(event: PointerEvent): void {
  if (!dragging.value) return
  commit(dragging.value, valueFromClientX(event.clientX))
}

function stopDragging(): void {
  dragging.value = null
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', stopDragging)
}

function beginDrag(handle: Handle, clientX: number): void {
  if (props.disabled) return
  dragging.value = handle
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', stopDragging)
  commit(handle, valueFromClientX(clientX))
}

function onHandlePointerDown(handle: Handle, event: PointerEvent): void {
  if (props.disabled) return
  event.preventDefault()
  event.stopPropagation()
  beginDrag(handle, event.clientX)
}

function onTrackPointerDown(event: PointerEvent): void {
  if (props.disabled) return
  event.preventDefault()
  const value = valueFromClientX(event.clientX)
  const startDistance = Math.abs(value - props.modelValue[0])
  const endDistance = Math.abs(value - props.modelValue[1])
  beginDrag(startDistance <= endDistance ? 'start' : 'end', event.clientX)
}

function onHandleKeydown(handle: Handle, event: KeyboardEvent): void {
  if (props.disabled) return
  const [start, end] = props.modelValue
  let next: number | null = null

  if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = (handle === 'start' ? start : end) - props.step
  if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = (handle === 'start' ? start : end) + props.step
  if (event.key === 'Home') next = handle === 'start' ? props.min : start + props.minGap
  if (event.key === 'End') next = handle === 'start' ? end - props.minGap : props.max

  if (next === null) return
  event.preventDefault()
  commit(handle, roundValue(next))
}

onUnmounted(stopDragging)
</script>

<template>
  <div class="range-slider" :class="{ disabled }">
    <div class="range-track-wrap">
      <div
        ref="trackRef"
        class="range-track"
        @pointerdown="onTrackPointerDown"
      >
        <div
          class="range-fill"
          :style="{ left: `${startPercent}%`, width: `${endPercent - startPercent}%` }"
        />
      </div>

      <button
        class="range-handle"
        type="button"
        role="slider"
        :aria-valuemin="min"
        :aria-valuemax="modelValue[1] - minGap"
        :aria-valuenow="modelValue[0]"
        aria-label="时间区间起点"
        :style="{ left: `${startPercent}%` }"
        :class="{ active: dragging === 'start' }"
        @pointerdown="onHandlePointerDown('start', $event)"
        @keydown="onHandleKeydown('start', $event)"
      />
      <button
        class="range-handle"
        type="button"
        role="slider"
        :aria-valuemin="modelValue[0] + minGap"
        :aria-valuemax="max"
        :aria-valuenow="modelValue[1]"
        aria-label="时间区间终点"
        :style="{ left: `${endPercent}%` }"
        :class="{ active: dragging === 'end' }"
        @pointerdown="onHandlePointerDown('end', $event)"
        @keydown="onHandleKeydown('end', $event)"
      />
    </div>

    <div class="range-edges">
      <span>{{ formatNumber(min, 3) }}</span>
      <span>{{ formatNumber(max, 3) }}</span>
    </div>
  </div>
</template>

<style scoped>
.range-slider {
  width: 100%;
}

.range-track-wrap {
  position: relative;
  height: 1.65rem;
  display: flex;
  align-items: center;
}

.range-track {
  position: absolute;
  inset-inline: 0;
  height: 6px;
  border-radius: 999px;
  background: var(--range-track);
  cursor: pointer;
  border: 1px solid var(--border);
}

.range-fill {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--accent-cyan), var(--accent-amber));
  box-shadow: 0 0 12px rgba(56, 189, 248, 0.3);
}

.range-handle {
  position: absolute;
  top: 50%;
  width: 18px;
  height: 18px;
  margin: 0;
  padding: 0;
  border: 2px solid var(--range-handle-border);
  border-radius: 50%;
  background: var(--range-handle);
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.25),
    0 2px 8px rgba(0, 0, 0, 0.4);
  transform: translate(-50%, -50%);
  cursor: grab;
  touch-action: none;
  transition: box-shadow 120ms ease, transform 120ms ease;
}

.range-handle:hover,
.range-handle.active {
  transform: translate(-50%, -50%) scale(1.12);
  box-shadow:
    0 0 0 4px rgba(56, 189, 248, 0.22),
    0 2px 10px rgba(0, 0, 0, 0.5);
}

.range-handle:active {
  cursor: grabbing;
}

.range-handle:focus-visible {
  outline: 2px solid var(--accent-cyan);
  outline-offset: 3px;
}

.range-edges {
  display: flex;
  justify-content: space-between;
  margin-top: 0.05rem;
  color: var(--text-faint);
  font-size: 0.66rem;
  font-variant-numeric: tabular-nums;
}

.range-slider.disabled {
  opacity: 0.45;
  pointer-events: none;
}
</style>
