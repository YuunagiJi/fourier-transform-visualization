import { describe, expect, it } from 'vitest'
import { sampleSignal } from '../src/core/sampling'
import { computeWinding, prefixCentroid } from '../src/core/winding'

const TWO_PI = 2 * Math.PI

const base = {
  t0: 0,
  t1: 2,
  samples: 2048,
  window: 'rect' as const,
  omegaMax: 8 * Math.PI,
}

describe('computeWinding', () => {
  it('maps a unit cosine to a centroid at (0.5, 0)', () => {
    const signal = sampleSignal({ ...base, expression: 'cos(2*pi*t)' })
    const winding = computeWinding(signal, TWO_PI)
    expect(winding.centroidRe).toBeCloseTo(0.5, 5)
    expect(winding.centroidIm).toBeCloseTo(0, 5)
    expect(Math.hypot(winding.sumRe, winding.sumIm) * signal.dt).toBeCloseTo(1, 5)
    expect(winding.viewRadius).toBeCloseTo(signal.maxAbs * 1.18, 8)
  })

  it('maps a unit sine to a centroid at (0, -0.5)', () => {
    const signal = sampleSignal({ ...base, expression: 'sin(2*pi*t)' })
    const winding = computeWinding(signal, TWO_PI)
    expect(winding.centroidRe).toBeCloseTo(0, 5)
    expect(winding.centroidIm).toBeCloseTo(-0.5, 5)
  })

  it('maps a constant signal to its mean at DC', () => {
    const signal = sampleSignal({ ...base, expression: '1' })
    const winding = computeWinding(signal, 0)
    expect(winding.centroidRe).toBeCloseTo(1, 8)
    expect(winding.centroidIm).toBeCloseTo(0, 8)
  })

  it('computes a prefix average that converges to the full centroid', () => {
    const signal = sampleSignal({ ...base, expression: 'cos(2*pi*t)' })
    const winding = computeWinding(signal, TWO_PI)
    const count = Math.floor(signal.t.length * 0.37)
    const partial = prefixCentroid(winding.z, count)
    const full = prefixCentroid(winding.z, signal.t.length)

    let expectedRe = 0
    for (let k = 0; k < count; k += 1) expectedRe += winding.z[2 * k]!

    expect(partial.centroidRe).toBeCloseTo(expectedRe / count, 10)
    expect(partial.centroidRe).not.toBeCloseTo(full.centroidRe, 3)
    expect(full.centroidRe).toBeCloseTo(0.5, 5)
    expect(full.centroidIm).toBeCloseTo(0, 5)
  })
})
