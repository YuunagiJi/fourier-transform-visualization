const TWO_PI = 2 * Math.PI

export function nextPowerOfTwo(value: number): number {
  if (!Number.isFinite(value) || value <= 1) return 1
  return 2 ** Math.ceil(Math.log2(value))
}

/**
 * 原地基 2 Cooley–Tukey FFT，使用 e^{-j2πnk/N} 约定。
 * re 和 im 的长度必须是 2 的幂。
 */
export function fftRadix2(re: Float64Array, im: Float64Array): void {
  const n = re.length
  if (im.length !== n) throw new Error('FFT 实部与虚部长度不一致')
  if (n === 0 || (n & (n - 1)) !== 0) throw new Error('FFT 长度必须是 2 的幂')

  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      const tmpRe = re[i]!
      re[i] = re[j]!
      re[j] = tmpRe
      const tmpIm = im[i]!
      im[i] = im[j]!
      im[j] = tmpIm
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const angle = -TWO_PI / len
    const wLenRe = Math.cos(angle)
    const wLenIm = Math.sin(angle)
    const half = len >> 1

    for (let start = 0; start < n; start += len) {
      let wRe = 1
      let wIm = 0
      for (let j = 0; j < half; j += 1) {
        const even = start + j
        const odd = even + half
        const oddRe = re[odd]!
        const oddIm = im[odd]!
        const vRe = oddRe * wRe - oddIm * wIm
        const vIm = oddRe * wIm + oddIm * wRe
        const uRe = re[even]!
        const uIm = im[even]!

        re[even] = uRe + vRe
        im[even] = uIm + vIm
        re[odd] = uRe - vRe
        im[odd] = uIm - vIm

        const nextRe = wRe * wLenRe - wIm * wLenIm
        wIm = wRe * wLenIm + wIm * wLenRe
        wRe = nextRe
      }
    }
  }
}

/** 只用于测试对照的朴素 DFT */
export function naiveDft(re: Float64Array, im: Float64Array): { re: Float64Array; im: Float64Array } {
  const n = re.length
  const outRe = new Float64Array(n)
  const outIm = new Float64Array(n)

  for (let k = 0; k < n; k += 1) {
    let sumRe = 0
    let sumIm = 0
    for (let t = 0; t < n; t += 1) {
      const angle = (-TWO_PI * k * t) / n
      const c = Math.cos(angle)
      const s = Math.sin(angle)
      sumRe += re[t]! * c - im[t]! * s
      sumIm += re[t]! * s + im[t]! * c
    }
    outRe[k] = sumRe
    outIm[k] = sumIm
  }

  return { re: outRe, im: outIm }
}
