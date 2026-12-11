import { describe, expect, it } from 'vitest'
import { fftRadix2, naiveDft, nextPowerOfTwo } from '../src/core/fft'

function makeSignal(n: number): { re: Float64Array; im: Float64Array } {
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  let seed = 123456789
  for (let i = 0; i < n; i += 1) {
    seed = (1103515245 * seed + 12345) % 2147483648
    re[i] = (seed / 2147483648) * 2 - 1
    seed = (1103515245 * seed + 12345) % 2147483648
    im[i] = (seed / 2147483648) * 2 - 1
  }
  return { re, im }
}

describe('fftRadix2', () => {
  it('matches a naive DFT', () => {
    const n = 64
    const input = makeSignal(n)
    const expected = naiveDft(input.re, input.im)
    const re = input.re.slice()
    const im = input.im.slice()
    fftRadix2(re, im)

    let maxError = 0
    for (let i = 0; i < n; i += 1) {
      maxError = Math.max(
        maxError,
        Math.abs(re[i]! - expected.re[i]!),
        Math.abs(im[i]! - expected.im[i]!),
      )
    }
    expect(maxError).toBeLessThan(1e-10)
  })

  it('transforms an impulse into a constant', () => {
    const n = 16
    const re = new Float64Array(n)
    const im = new Float64Array(n)
    re[0] = 1
    fftRadix2(re, im)
    for (let i = 0; i < n; i += 1) {
      expect(re[i]).toBeCloseTo(1, 12)
      expect(im[i]).toBeCloseTo(0, 12)
    }
  })

  it('computes the next power of two', () => {
    expect(nextPowerOfTwo(1)).toBe(1)
    expect(nextPowerOfTwo(3)).toBe(4)
    expect(nextPowerOfTwo(1024)).toBe(1024)
    expect(nextPowerOfTwo(1025)).toBe(2048)
  })
})
