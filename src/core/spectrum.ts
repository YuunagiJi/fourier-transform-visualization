import { fftRadix2, nextPowerOfTwo } from './fft'
import { wrapPhase } from './format'
import type { Spectrum } from './types'

const TWO_PI = 2 * Math.PI
const MAX_FFT_SIZE = 2 ** 20
const TARGET_DISPLAY_POINTS = 900

/**
 * 计算双边频率范围 [-omegaMax, omegaMax] 上的未归一化幅度谱和相位。
 *
 * x 是已经加窗的信号，dt 是采样间隔，t0 是区间起点。
 * 幅度采用 |X| = |Σ x_k e^{-jωt_k}| · dt，不做 1/T 归一化。
 */
export function computeSpectrum(
  x: Float64Array,
  dt: number,
  t0: number,
  omegaMax: number,
  targetPoints = TARGET_DISPLAY_POINTS,
): Spectrum {
  const n = x.length
  if (n === 0) throw new Error('没有可分析的采样点')
  if (!(dt > 0) || !Number.isFinite(dt)) throw new Error('采样间隔无效')

  const duration = n * dt
  const omegaNyquist = Math.PI / dt
  const requestedOmegaMax = Number.isFinite(omegaMax) ? omegaMax : omegaNyquist
  const effectiveOmegaMax = Math.min(Math.max(requestedOmegaMax, 1e-6), omegaNyquist)

  // 让显示区间内的谱线大约有 targetPoints 个点。
  // 这只是补零后的采样密度，不会提高真实分辨率。
  const desiredM = (targetPoints * TWO_PI * n) / Math.max(effectiveOmegaMax * duration, 1e-12)
  const fftSize = Math.min(
    MAX_FFT_SIZE,
    Math.max(nextPowerOfTwo(n), nextPowerOfTwo(Math.ceil(desiredM))),
  )

  const re = new Float64Array(fftSize)
  const im = new Float64Array(fftSize)
  re.set(x)
  fftRadix2(re, im)

  const dOmega = TWO_PI / (fftSize * dt)
  const tOff = t0 + dt / 2
  const halfCount = Math.max(
    1,
    Math.min(Math.floor(effectiveOmegaMax / dOmega), fftSize / 2),
  )
  const count = 2 * halfCount + 1

  const omega = new Float64Array(count)
  const magX = new Float64Array(count)
  const phasePrincipal = new Float64Array(count)
  let maxMag = 0

  for (let k = -halfCount; k <= halfCount; k += 1) {
    const q = k >= 0 ? k : fftSize + k
    const angularFrequency = k * dOmega
    const real = re[q]!
    const imaginary = im[q]!
    const magnitude = Math.hypot(real, imaginary) * dt
    const phase = wrapPhase(Math.atan2(imaginary, real) - angularFrequency * tOff)
    const index = k + halfCount

    omega[index] = angularFrequency
    magX[index] = magnitude
    phasePrincipal[index] = phase
    if (magnitude > maxMag) maxMag = magnitude
  }

  // 实信号的负频率相位是正频率的共轭，因此从正频率半边展开，
  // 再把负频率镜像成相反数。这样相位曲线天然是奇函数，标记点也不会
  // 因为从负频率端开始展开而落到一个很大的 2π 分支上。
  const center = halfCount
  const phaseUnwrapped = new Float64Array(count)
  let offset = 0
  let previousRaw = phasePrincipal[center]!
  phaseUnwrapped[center] = previousRaw

  for (let k = 1; k <= halfCount; k += 1) {
    const raw = phasePrincipal[center + k]!
    const delta = raw - previousRaw
    if (delta > Math.PI) offset -= TWO_PI
    else if (delta < -Math.PI) offset += TWO_PI
    phaseUnwrapped[center + k] = raw + offset
    previousRaw = raw
  }

  // 相位展开的绝对 2π 分支是任意的。用正频率最强峰做一次整体归一化，
  // 让主峰的展开相位与它的主值一致，避免在 1 Hz 这种明显位置显示 -6π。
  if (maxMag > 0) {
    let peakIndex = center
    for (let i = center + 1; i < count; i += 1) {
      if (magX[i]! > magX[peakIndex]!) peakIndex = i
    }
    const branchOffset =
      TWO_PI *
      Math.round(
        (phaseUnwrapped[peakIndex]! - phasePrincipal[peakIndex]!) / TWO_PI,
      )
    if (branchOffset !== 0) {
      for (let k = 0; k <= halfCount; k += 1) {
        phaseUnwrapped[center + k] -= branchOffset
      }
    }
  }

  for (let k = 1; k <= halfCount; k += 1) {
    phaseUnwrapped[center - k] = -phaseUnwrapped[center + k]!
  }

  // 零均值信号的 DC 幅度接近 0，其相位没有意义，置 0 让曲线更连续。
  if (magX[center]! < maxMag * 1e-9) {
    phasePrincipal[center] = 0
    phaseUnwrapped[center] = 0
  }

  return {
    omega,
    magX,
    phasePrincipal,
    phaseUnwrapped,
    maxMag,
    omegaNyquist,
    effectiveOmegaMax,
    fftSize,
    tOff,
  }
}
