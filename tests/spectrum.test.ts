import { describe, expect, it } from 'vitest'
import { unwrapPhases } from '../src/core/format'
import { sampleSignal } from '../src/core/sampling'
import { computeSpectrum } from '../src/core/spectrum'

const TWO_PI = 2 * Math.PI

function nearestIndex(values: Float64Array, target: number): number {
  let best = 0
  let bestDistance = Infinity
  for (let i = 0; i < values.length; i += 1) {
    const distance = Math.abs(values[i]! - target)
    if (distance < bestDistance) {
      best = i
      bestDistance = distance
    }
  }
  return best
}

function analyze(expression: string, omegaMax = 8 * Math.PI) {
  const signal = sampleSignal({
    expression,
    t0: 0,
    t1: 2,
    samples: 2048,
    window: 'rect',
    omegaMax,
  })
  const spectrum = computeSpectrum(signal.x, signal.dt, signal.t0, omegaMax)
  return { signal, spectrum }
}

describe('computeSpectrum', () => {
  it('finds a unit cosine with zero phase', () => {
    const { signal, spectrum } = analyze('cos(2*pi*t)')
    const index = nearestIndex(spectrum.omega, TWO_PI)
    expect(spectrum.magX[index]).toBeCloseTo(1, 2)
    expect(spectrum.phasePrincipal[index]).toBeCloseTo(0, 2)
    expect(spectrum.magX[index]! * 1).toBeLessThanOrEqual(signal.maxAbs * signal.t1 * 1.01)
  })

  it('finds a unit sine with -π/2 phase', () => {
    const { spectrum } = analyze('sin(2*pi*t)')
    const index = nearestIndex(spectrum.omega, TWO_PI)
    expect(spectrum.magX[index]).toBeCloseTo(1, 2)
    expect(spectrum.phasePrincipal[index]).toBeCloseTo(-Math.PI / 2, 2)
  })

  it('puts a constant signal at DC', () => {
    const { spectrum } = analyze('1')
    const index = nearestIndex(spectrum.omega, 0)
    expect(spectrum.magX[index]).toBeCloseTo(2, 6)
    expect(spectrum.phasePrincipal[index]).toBeCloseTo(0, 6)
  })

  it('shows conjugate symmetric positive and negative frequencies', () => {
    const { spectrum } = analyze('cos(2*pi*t)')
    const positive = nearestIndex(spectrum.omega, TWO_PI)
    const negative = nearestIndex(spectrum.omega, -TWO_PI)
    expect(spectrum.magX[negative]).toBeCloseTo(spectrum.magX[positive]!, 6)
    expect(spectrum.phasePrincipal[negative]).toBeCloseTo(-spectrum.phasePrincipal[positive]!, 6)
    expect(spectrum.omega[0]).toBeLessThan(0)
    expect(spectrum.omega.at(-1)!).toBeGreaterThan(0)
  })

  it('does not exceed the Nyquist frequency', () => {
    const { signal, spectrum } = analyze('cos(2*pi*t)', 100000)
    expect(spectrum.effectiveOmegaMax).toBeLessThanOrEqual(spectrum.omegaNyquist + 1e-9)
    expect(spectrum.omega.at(-1)!).toBeLessThanOrEqual(spectrum.effectiveOmegaMax + 1e-9)
    expect(spectrum.fftSize).toBeGreaterThanOrEqual(signal.t.length)
  })

  it('unwraps a wrapped phase sequence', () => {
    const raw = new Float64Array([0, 0.9 * Math.PI, -0.9 * Math.PI, 0])
    const unwrapped = unwrapPhases(raw)
    expect(unwrapped[0]).toBeCloseTo(0)
    expect(unwrapped[1]).toBeCloseTo(0.9 * Math.PI)
    expect(unwrapped[2]).toBeCloseTo(1.1 * Math.PI)
    expect(unwrapped[3]).toBeCloseTo(2 * Math.PI)
  })
})
