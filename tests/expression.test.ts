import { describe, expect, it } from 'vitest'
import { compileRealFunction, expressionToTex } from '../src/core/expression'

describe('compileRealFunction', () => {
  it('supports implicit multiplication and constants', () => {
    expect(compileRealFunction('2t + 1').evaluate(3)).toBe(7)
    expect(compileRealFunction('sin(2pi t)').evaluate(0.25)).toBeCloseTo(1, 12)
  })

  it('rejects assignments and multi-statement input', () => {
    expect(() => compileRealFunction('a = 1')).toThrow()
    expect(() => compileRealFunction('a = 1; b = 2')).toThrow()
  })

  it('rejects complex and non-finite results', () => {
    expect(() => compileRealFunction('sqrt(-1)').evaluate(1)).toThrow()
    expect(() => compileRealFunction('1/t').evaluate(0)).toThrow()
  })

  it('reports syntax errors', () => {
    expect(() => compileRealFunction('sin(')).toThrow(/解析失败/)
  })

  it('converts valid expressions to LaTeX', () => {
    expect(expressionToTex('cos(2*pi*t)')).toContain('\\cos')
    expect(expressionToTex('sin(')).toBeNull()
    expect(expressionToTex('delta(t)')).toContain('\\delta')
    expect(expressionToTex('u(t)')).toContain('u')
  })
})
