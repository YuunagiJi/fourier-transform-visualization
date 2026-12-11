import { onUnmounted, ref, type Ref } from 'vue'

interface PlaybackOptions {
  progress: Ref<number>
  markerTime: Ref<number>
  omega: Ref<number>
  omegaMin: Ref<number>
  omegaMax: Ref<number>
  speed: Ref<number>
  t0: Ref<number>
  t1: Ref<number>
  viewMin: Ref<number>
  viewMax: Ref<number>
}

type PlayMode = 'none' | 'time' | 'frequency' | 'expand'

// 整体放慢：现在的 1× 对应旧版的 0.5×。
const TIME_DURATION_MS = 8400
const FREQUENCY_SWEEP_SECONDS = 12
const EXPAND_DURATION_MS = 16000
export const EXPAND_TARGET = 16
export const EXPAND_MIN = 0.02
export const EXPAND_SHAPING = 3

export function usePlayback(options: PlaybackOptions) {
  const {
    progress,
    markerTime,
    omega,
    omegaMin,
    omegaMax,
    speed,
    t0,
    t1,
    viewMin,
    viewMax,
  } = options
  const playing = ref(false)
  const playMode = ref<PlayMode>('none')

  let raf = 0
  let startTimestamp = 0
  let startProgress = 1
  let lastTimestamp = 0
  let direction = 1

  function cancel(): void {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    playing.value = false
    playMode.value = 'none'
  }

  function frame(now: number): void {
    if (!playing.value) return

    if (playMode.value === 'time') {
      const rate = Math.max(0.05, speed.value)
      const next = Math.min(
        1,
        startProgress + (now - startTimestamp) / (TIME_DURATION_MS / rate),
      )
      progress.value = next
      markerTime.value = t0.value + next * (t1.value - t0.value)
      if (next >= 1) {
        cancel()
        return
      }
      raf = requestAnimationFrame(frame)
      return
    }

    if (playMode.value === 'expand') {
      const rate = Math.max(0.05, speed.value)
      const progress01 = Math.min(
        1,
        (now - startTimestamp) / (EXPAND_DURATION_MS / rate),
      )
      const normalized =
        (Math.exp(EXPAND_SHAPING * progress01) - 1) /
        (Math.exp(EXPAND_SHAPING) - 1)
      const halfWidth =
        EXPAND_MIN + (EXPAND_TARGET - EXPAND_MIN) * normalized

      t0.value = -halfWidth
      t1.value = halfWidth

      if (progress01 >= 1) {
        t0.value = -EXPAND_TARGET
        t1.value = EXPAND_TARGET
        cancel()
        return
      }

      raf = requestAnimationFrame(frame)
      return
    }

    if (playMode.value === 'frequency') {
      const max = omegaMax.value
      const min = omegaMin.value
      if (!(max > min)) {
        cancel()
        return
      }

      const elapsed = Math.min(0.08, (now - lastTimestamp) / 1000)
      lastTimestamp = now
      const span = max - min
      const rate = Math.max(0.05, speed.value)
      let next =
        omega.value + direction * (span / (FREQUENCY_SWEEP_SECONDS / rate)) * elapsed

      if (next >= max) {
        next = max
        direction = -1
      } else if (next <= min) {
        next = min
        direction = 1
      }

      omega.value = next
      raf = requestAnimationFrame(frame)
    }
  }

  function startTime(): void {
    cancel()
    if (progress.value >= 0.999) progress.value = 0
    markerTime.value = t0.value + progress.value * (t1.value - t0.value)
    startProgress = progress.value
    startTimestamp = performance.now()
    playing.value = true
    playMode.value = 'time'
    raf = requestAnimationFrame(frame)
  }

  function startFrequency(): void {
    const max = omegaMax.value
    const min = omegaMin.value
    if (!(max > min)) return

    cancel()
    progress.value = 1
    if (omega.value >= max - (max - min) * 0.001) direction = -1
    else if (omega.value <= min + (max - min) * 0.001) direction = 1

    lastTimestamp = performance.now()
    playing.value = true
    playMode.value = 'frequency'
    raf = requestAnimationFrame(frame)
  }

  function startExpand(): void {
    cancel()
    progress.value = 1
    viewMin.value = -EXPAND_TARGET
    viewMax.value = EXPAND_TARGET
    t0.value = -EXPAND_MIN
    t1.value = EXPAND_MIN
    startTimestamp = performance.now()
    playing.value = true
    playMode.value = 'expand'
    raf = requestAnimationFrame(frame)
  }

  function toggleTime(): void {
    if (playing.value && playMode.value === 'time') cancel()
    else startTime()
  }

  function toggleFrequency(): void {
    if (playing.value && playMode.value === 'frequency') cancel()
    else startFrequency()
  }

  function toggleExpand(): void {
    if (playing.value && playMode.value === 'expand') cancel()
    else startExpand()
  }

  function pause(): void {
    cancel()
  }

  onUnmounted(cancel)

  return {
    playing,
    playMode,
    toggleTime,
    toggleFrequency,
    toggleExpand,
    pause,
    stop: cancel,
  }
}
