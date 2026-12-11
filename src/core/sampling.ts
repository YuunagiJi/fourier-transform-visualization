import { compileRealFunction } from './expression'
import { formatNumber } from './format'
import type { AnalysisSpec, Signal } from './types'

const TWO_PI = 2 * Math.PI

export function sampleSignal(spec: AnalysisSpec): Signal {
  const { t0, t1 } = spec
  if (!Number.isFinite(t0) || !Number.isFinite(t1)) {
    throw new Error('时间区间必须是有限数值')
  }
  if (!(t1 > t0)) {
    throw new Error('时间区间必须满足 t₁ > t₀')
  }

  const samples = Math.round(spec.samples)
  if (!Number.isFinite(samples) || samples < 64 || samples > 16384) {
    throw new Error('采样数需要在 64 到 16384 之间')
  }

  const T = t1 - t0
  const dt = T / samples
  const t = new Float64Array(samples)
  const raw = new Float64Array(samples)
  const x = new Float64Array(samples)
  const fn = compileRealFunction(spec.expression)

  // 课程里常用的冲激/阶跃函数。
  // 理想 δ(t) 无法直接采样。这里用半宽为一个采样间隔的三角核：
  // 在网格上离散积分面积恰好为 1，且比宽高斯更接近真正的冲激。
  const delta = (value: number): number => {
    const distance = Math.abs(value)
    if (distance >= dt) return 0
    return (1 - distance / dt) / dt
  }
  const step = (value: number): number => (value >= 0 ? 1 : 0)
  const helpers = {
    delta,
    impulse: delta,
    dirac: delta,
    u: step,
    step,
    heaviside: step,
  }

  let maxAbs = 0
  let sumSquares = 0

  for (let k = 0; k < samples; k += 1) {
    const tk = t0 + (k + 0.5) * dt
    let value: number
    try {
      value = fn.evaluate(tk, helpers)
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      throw new Error(`在 t = ${formatNumber(tk)} 处无法求值：${detail}`)
    }

    t[k] = tk
    raw[k] = value
    const windowValue =
      spec.window === 'hann' ? 0.5 - 0.5 * Math.cos((TWO_PI * k) / (samples - 1)) : 1
    x[k] = value * windowValue

    const abs = Math.abs(value)
    if (abs > maxAbs) maxAbs = abs
    sumSquares += value * value
  }

  const absoluteValues = Array.from(raw, (value) => Math.abs(value)).sort(
    (a, b) => a - b,
  )
  const typicalAbs =
    absoluteValues.length > 0
      ? absoluteValues[Math.floor((absoluteValues.length - 1) / 2)]!
      : 0

  return {
    t,
    raw,
    x,
    dt,
    t0,
    t1,
    maxAbs,
    typicalAbs,
    rms: Math.sqrt(sumSquares / samples),
    window: spec.window,
  }
}
