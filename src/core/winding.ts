import type { PrefixCentroid, Signal, Spectrum, Winding } from './types'

/**
 * 把加窗后的信号按 e^{-jωt} 缠绕到复平面。
 * z_k = x(t_k) e^{-jωt_k}
 * 质心 C = (Σ z_k) / N
 */
export function computeWinding(signal: Signal, omega: number): Winding {
  const n = signal.t.length
  const z = new Float64Array(n * 2)
  let sumRe = 0
  let sumIm = 0

  for (let k = 0; k < n; k += 1) {
    const angle = -omega * signal.t[k]!
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    const re = signal.x[k]! * c
    const im = signal.x[k]! * s
    z[2 * k] = re
    z[2 * k + 1] = im
    sumRe += re
    sumIm += im
  }

  return {
    z,
    sumRe,
    sumIm,
    centroidRe: sumRe / n,
    centroidIm: sumIm / n,
    viewRadius: signal.maxAbs > 0 ? signal.maxAbs * 1.18 : 1,
  }
}

/** 只对前 count 个缠绕点求平均，用于时间扫描动画中的累计质心 */
export function prefixCentroid(z: Float64Array, count: number): PrefixCentroid {
  const n = Math.floor(z.length / 2)
  const end = Math.max(1, Math.min(n, Math.floor(count)))
  let sumRe = 0
  let sumIm = 0

  for (let k = 0; k < end; k += 1) {
    sumRe += z[2 * k]!
    sumIm += z[2 * k + 1]!
  }

  return {
    sumRe,
    sumIm,
    centroidRe: sumRe / end,
    centroidIm: sumIm / end,
  }
}

/** 在连续展开的相位曲线上找到离 ω 最近的点，用于给标记点选择相位分支 */
export function unwrappedPhaseAt(
  spectrum: Spectrum,
  omega: number,
  principalPhase: number,
): number {
  const values = spectrum.omega
  if (values.length === 0) return principalPhase

  let low = 0
  let high = values.length - 1
  while (low < high) {
    const mid = (low + high) >> 1
    if (values[mid]! < omega) low = mid + 1
    else high = mid
  }

  let index = low
  if (index > 0 && Math.abs(values[index - 1]! - omega) <= Math.abs(values[index]! - omega)) {
    index -= 1
  }

  const anchor = spectrum.phaseUnwrapped[index]!
  const branch = Math.round((anchor - principalPhase) / (2 * Math.PI))
  return principalPhase + branch * 2 * Math.PI
}
