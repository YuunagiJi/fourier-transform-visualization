import { onMounted, onUnmounted, ref, shallowRef, watch, type Ref } from 'vue'
import type { AnalysisSpec, AnalyzeRequest, AnalyzeResponse, Signal, Spectrum } from '../core/types'

export function useAnalysis(spec: Ref<AnalysisSpec>) {
  const signal = shallowRef<Signal | null>(null)
  const spectrum = shallowRef<Spectrum | null>(null)
  const tex = ref<string | null>(null)
  const error = ref<string | null>(null)
  const loading = ref(false)

  let worker: Worker | null = null
  let latestRequestId = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  let scheduled = false
  let inFlight = false
  let queued = false
  let mounted = false

  function send(): void {
    if (!mounted || !worker) return
    if (inFlight) {
      queued = true
      return
    }

    inFlight = true
    loading.value = true
    const id = ++latestRequestId
    const request: AnalyzeRequest = { id, spec: spec.value }
    worker.postMessage(request)
  }

  /**
   * 合并短时间内的多次变化，但不会像 debounce 那样一直等到拖动结束。
   * 拖动时间滑块时，大约每 24ms 最多启动一次分析；分析进行中只保留最新请求。
   */
  function schedule(delay = 24): void {
    if (!mounted || scheduled) return
    scheduled = true
    timer = setTimeout(() => {
      timer = null
      scheduled = false
      send()
    }, delay)
  }

  onMounted(() => {
    mounted = true
    worker = new Worker(new URL('../workers/analysis.worker.ts', import.meta.url), {
      type: 'module',
    })

    worker.onmessage = (event: MessageEvent<AnalyzeResponse>) => {
      const response = event.data
      inFlight = false

      if (response.id === latestRequestId) {
        loading.value = false
        if (response.ok) {
          signal.value = response.signal
          spectrum.value = response.spectrum
          tex.value = response.tex
          error.value = null
        } else {
          error.value = response.error
        }
      }

      if (queued) {
        queued = false
        send()
      }
    }

    worker.onerror = (event) => {
      inFlight = false
      queued = false
      loading.value = false
      error.value = event.message || '后台计算线程发生错误'
    }

    schedule(0)
  })

  onUnmounted(() => {
    mounted = false
    if (timer) clearTimeout(timer)
    worker?.terminate()
    worker = null
  })

  watch(spec, () => schedule(24), { deep: true })

  return {
    signal,
    spectrum,
    tex,
    error,
    loading,
    retry: () => schedule(0),
  }
}
