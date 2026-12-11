import { describe, expect, it } from 'vitest'
import { formatNumber, formatPi, niceCeil, niceStep } from '../src/core/format'

describe('formatPi', () => {
  it('formats common fractions of π', () => {
    expect(formatPi(0)).toBe('0')
    expect(formatPi(Math.PI / 2)).toBe('π/2')
    expect(formatPi(-Math.PI / 2)).toBe('-π/2')
    expect(formatPi(Math.PI)).toBe('π')
    expect(formatPi((3 * Math.PI) / 2)).toBe('3π/2')
    expect(formatPi(-Math.PI)).toBe('-π')
    expect(formatPi(2 * Math.PI)).toBe('2π')
  })

  it('keeps non-simple values in π units and avoids 0π', () => {
    expect(formatPi(0.37 * Math.PI)).toBe('0.37π')
    expect(formatPi(-0.37 * Math.PI)).toBe('-0.37π')
    expect(formatPi(1e-8)).toBe('0')
    expect(formatPi(-1e-8)).toBe('0')
  })
})

describe('number formatting', () => {
  it('trims decimal zeros and handles small values', () => {
    expect(formatNumber(0.5)).toBe('0.5')
    expect(formatNumber(1.23456, 3)).toBe('1.235')
    expect(formatNumber(0)).toBe('0')
    expect(formatNumber(0.00001)).toContain('e')
  })

  it('produces nice axis values', () => {
    expect(niceCeil(0.21)).toBe(0.5)
    expect(niceCeil(3.1)).toBe(5)
    expect(niceStep(10, 5)).toBe(2)
    expect(niceStep(3.8, 8)).toBe(0.5)
  })
})
