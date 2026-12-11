export type WindowType = 'rect' | 'hann'
export type PhaseMode = 'principal' | 'unwrapped'
export type SpectrumTab = 'magnitude' | 'phase'
export type YAxisMode = 'auto' | 'fixed'

export interface AnalysisSpec {
  expression: string
  t0: number
  t1: number
  samples: number
  window: WindowType
  /** 频谱显示范围的上限，单位 rad/s */
  omegaMax: number
}

export interface Signal {
  /** 采样时刻，长度 N */
  t: Float64Array
  /** 原始信号值 */
  raw: Float64Array
  /** 加窗后的信号，用于缠绕和频谱分析 */
  x: Float64Array
  /** 每段的时间长度 T / N */
  dt: number
  t0: number
  t1: number
  /** max |x_raw(t)| */
  maxAbs: number
  /** |x_raw| 的中位数，用来识别稀疏冲激 */
  typicalAbs: number
  rms: number
  window: WindowType
}

export interface Spectrum {
  /** 角频率网格，单位 rad/s，范围 [-effectiveOmegaMax, effectiveOmegaMax] */
  omega: Float64Array
  /** 未归一化幅度 |X(ω)| */
  magX: Float64Array
  /** 主值相位，(-π, π] */
  phasePrincipal: Float64Array
  /** 连续展开后的相位 */
  phaseUnwrapped: Float64Array
  maxMag: number
  /** 采样定理允许的最高角频率 π / dt */
  omegaNyquist: number
  /** 实际使用的显示半宽（可能被 Nyquist 夹紧） */
  effectiveOmegaMax: number
  /** FFT 长度 */
  fftSize: number
  /** 采样中点相对 t=0 的偏移，用于相位补偿 */
  tOff: number
}

export interface Winding {
  /** 交错存储 [re0, im0, re1, im1, ...] */
  z: Float64Array
  sumRe: number
  sumIm: number
  centroidRe: number
  centroidIm: number
  /** 复平面视图半径 */
  viewRadius: number
}

export interface PrefixCentroid {
  sumRe: number
  sumIm: number
  centroidRe: number
  centroidIm: number
}

export interface AnalyzeRequest {
  id: number
  spec: AnalysisSpec
}

export type AnalyzeResponse =
  | {
      id: number
      ok: true
      signal: Signal
      spectrum: Spectrum
      tex: string | null
    }
  | {
      id: number
      ok: false
      error: string
    }
