const PI_FRACTIONS = [1, 2, 3, 4, 6, 8, 12]

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function trimZeros(text: string): string {
  return text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text
}

/** 兼顾可读性和小量/大量的数字格式 */
export function formatNumber(value: number, digits = 3): string {
  if (!Number.isFinite(value)) return '—'
  if (Math.abs(value) < 1e-12) return '0'

  const abs = Math.abs(value)
  if (abs >= 1e6 || abs < 1e-3) {
    const exp = value.toExponential(2)
    const [mantissa, exponent] = exp.split('e')
    return `${trimZeros(mantissa!)}e${exponent}`
  }

  const decimals = abs >= 100 ? Math.max(0, digits - 2) : Math.max(1, digits)
  return trimZeros(value.toFixed(decimals))
}

/** 根据刻度步长选择足够的小数位，避免小范围坐标轴出现重复标签 */
export function formatAxis(value: number, step: number): string {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) {
    return formatNumber(value, 3)
  }
  const digits = clamp(Math.ceil(-Math.log10(step)) + 1, 0, 6)
  return formatNumber(value, digits)
}

/**
 * 以 π 为单位格式化弧度值。
 * 常见的 π/2、π、3π/2 等会显示为分数，其余显示为 0.37π 这样的形式。
 */
export function formatPi(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—'

  const ratio = value / Math.PI
  if (Math.abs(ratio) < 1e-9) return '0'

  const absRatio = Math.abs(ratio)
  const sign = ratio < 0 ? '-' : ''

  for (const denominator of PI_FRACTIONS) {
    const numerator = Math.round(absRatio * denominator)
    if (numerator === 0) continue
    if (Math.abs(absRatio - numerator / denominator) < 1e-7) {
      if (denominator === 1) {
        return `${sign}${numerator === 1 ? '' : numerator}π`
      }
      return `${sign}${numerator === 1 ? '' : numerator}π/${denominator}`
    }
  }

  const text = trimZeros(absRatio.toFixed(digits))
  if (text === '0' || text === '-0') return '0'
  if (text === '1') return `${sign}π`
  return `${sign}${text}π`
}

/** 返回 1、2、5 × 10^n 中刚好不小于 value 的数 */
export function niceCeil(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1
  const magnitude = 10 ** Math.floor(Math.log10(value))
  const normalized = value / magnitude
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10
  return nice * magnitude
}

/** 按目标刻度数生成 1、2、5 × 10^n 的步长 */
export function niceStep(span: number, targetTicks = 5): number {
  if (!Number.isFinite(span) || span <= 0) return 1
  const raw = span / Math.max(1, targetTicks)
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const normalized = raw / magnitude
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10
  return nice * magnitude
}

/** 用于相位纵轴：优先选择 π 的简单倍数作为刻度步长 */
export function nicePiStep(span: number, targetTicks = 5): number {
  if (!Number.isFinite(span) || span <= 0) return Math.PI / 2
  const candidates = [
    Math.PI / 12,
    Math.PI / 6,
    Math.PI / 4,
    Math.PI / 3,
    Math.PI / 2,
    Math.PI,
    2 * Math.PI,
    4 * Math.PI,
    8 * Math.PI,
    16 * Math.PI,
    32 * Math.PI,
    64 * Math.PI,
    128 * Math.PI,
    256 * Math.PI,
    512 * Math.PI,
    1024 * Math.PI,
  ]
  const raw = span / Math.max(1, targetTicks)
  return candidates.find((candidate) => candidate >= raw) ?? candidates[candidates.length - 1]!
}

export function wrapPhase(phase: number): number {
  const wrapped = phase - 2 * Math.PI * Math.floor((phase + Math.PI) / (2 * Math.PI))
  return wrapped === -Math.PI ? Math.PI : wrapped
}

/** 把主值相位展开成连续曲线 */
export function unwrapPhases(phases: ArrayLike<number>): Float64Array {
  const result = new Float64Array(phases.length)
  if (phases.length === 0) return result

  result[0] = phases[0]!
  let offset = 0
  for (let i = 1; i < phases.length; i += 1) {
    const previous = phases[i - 1]!
    const current = phases[i]!
    const delta = current - previous
    if (delta > Math.PI) offset -= 2 * Math.PI
    else if (delta < -Math.PI) offset += 2 * Math.PI
    result[i] = current + offset
  }
  return result
}

export function formatTime(value: number): string {
  return formatNumber(value, 3)
}
