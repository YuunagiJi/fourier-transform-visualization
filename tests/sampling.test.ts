import { describe, expect, it } from 'vitest'
import { sampleSignal } from '../src/core/sampling'

const base = {
  t0: -1,
  t1: 1,
  samples: 4096,
  window: 'rect' as const,
  omegaMax: 8 * Math.PI,
}

describe('sampling with Signals and Systems helpers', () => {
  it('samples the unit step u(t)', () => {
    const signal = sampleSignal({ ...base, expression: 'u(t)' })
    expect(signal.raw[0]).toBe(0)
    expect(signal.raw.at(-1)).toBe(1)
    expect(signal.raw[signal.raw.length / 2 - 1]).toBe(0)
    expect(signal.raw[signal.raw.length / 2]).toBe(1)
  })

  it('approximates an impulse with unit area', () => {
    const signal = sampleSignal({ ...base, expression: 'delta(t)' })
    let area = 0
    for (let k = 0; k < signal.raw.length; k += 1) area += signal.raw[k]! * signal.dt
    expect(area).toBeCloseTo(1, 2)
    expect(signal.maxAbs).toBeGreaterThan(1)
    expect(signal.typicalAbs).toBe(0)
    expect(signal.raw[signal.raw.length / 2]).toBeGreaterThan(signal.maxAbs * 0.99)
  })

  it('accepts impulse and step aliases', () => {
    const impulse = sampleSignal({ ...base, expression: 'impulse(t)' })
    const step = sampleSignal({ ...base, expression: 'heaviside(t)' })
    expect(impulse.maxAbs).toBeGreaterThan(1)
    expect(step.raw.at(-1)).toBe(1)
  })
})
