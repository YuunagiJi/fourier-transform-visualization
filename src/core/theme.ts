export type ThemeName = 'light' | 'dark'

export type CurvePaletteName = 'emerald' | 'ocean' | 'violet' | 'rose' | 'amber' | 'graphite'

interface CurveColors {
  primary: string
  fillTop: string
  fillBottom: string
  hueStart: number
  hueEnd: number
  saturation: number
  lightness: number
}

interface BaseTheme {
  text: string
  muted: string
  faint: string
  grid: string
  axis: string
  ghost: string
  amber: string
  amberSoft: string
  amberGlow: string
  violet: string
  violetGlow: string
  ink: string
  paper: string
}

export interface CanvasTheme extends BaseTheme, CurveColors {}

const LIGHT_BASE: BaseTheme = {
  text: 'rgba(30, 41, 59, 0.82)',
  muted: 'rgba(71, 85, 105, 0.7)',
  faint: 'rgba(100, 116, 139, 0.55)',
  grid: 'rgba(71, 85, 105, 0.15)',
  axis: 'rgba(71, 85, 105, 0.4)',
  ghost: 'rgba(100, 116, 139, 0.22)',
  amber: '#b45309',
  amberSoft: 'rgba(180, 83, 9, 0.2)',
  amberGlow: 'rgba(245, 158, 11, 0.55)',
  violet: '#7c3aed',
  violetGlow: 'rgba(124, 58, 237, 0.38)',
  ink: '#0f172a',
  paper: '#ffffff',
}

const DARK_BASE: BaseTheme = {
  text: 'rgba(226, 232, 240, 0.78)',
  muted: 'rgba(148, 163, 184, 0.62)',
  faint: 'rgba(148, 163, 184, 0.44)',
  grid: 'rgba(148, 163, 184, 0.09)',
  axis: 'rgba(148, 163, 184, 0.32)',
  ghost: 'rgba(148, 163, 184, 0.17)',
  amber: '#fbbf24',
  amberSoft: 'rgba(251, 191, 36, 0.22)',
  amberGlow: 'rgba(251, 191, 36, 0.9)',
  violet: '#c084fc',
  violetGlow: 'rgba(192, 132, 252, 0.45)',
  ink: '#0b1220',
  paper: '#f8fafc',
}

const LIGHT_CURVES: Record<CurvePaletteName, CurveColors> = {
  emerald: {
    primary: '#0f766e',
    fillTop: 'rgba(15, 118, 110, 0.18)',
    fillBottom: 'rgba(15, 118, 110, 0.01)',
    hueStart: 168,
    hueEnd: 42,
    saturation: 58,
    lightness: 38,
  },
  ocean: {
    primary: '#0284c7',
    fillTop: 'rgba(2, 132, 199, 0.2)',
    fillBottom: 'rgba(2, 132, 199, 0.01)',
    hueStart: 190,
    hueEnd: 40,
    saturation: 78,
    lightness: 46,
  },
  violet: {
    primary: '#6d28d9',
    fillTop: 'rgba(109, 40, 217, 0.16)',
    fillBottom: 'rgba(109, 40, 217, 0.01)',
    hueStart: 275,
    hueEnd: 195,
    saturation: 64,
    lightness: 45,
  },
  rose: {
    primary: '#be123c',
    fillTop: 'rgba(190, 18, 60, 0.15)',
    fillBottom: 'rgba(190, 18, 60, 0.01)',
    hueStart: 345,
    hueEnd: 38,
    saturation: 64,
    lightness: 43,
  },
  amber: {
    primary: '#b45309',
    fillTop: 'rgba(180, 83, 9, 0.16)',
    fillBottom: 'rgba(180, 83, 9, 0.01)',
    hueStart: 38,
    hueEnd: 168,
    saturation: 68,
    lightness: 39,
  },
  graphite: {
    primary: '#475569',
    fillTop: 'rgba(71, 85, 105, 0.14)',
    fillBottom: 'rgba(71, 85, 105, 0.01)',
    hueStart: 215,
    hueEnd: 182,
    saturation: 24,
    lightness: 38,
  },
}

const DARK_CURVES: Record<CurvePaletteName, CurveColors> = {
  emerald: {
    primary: '#2dd4bf',
    fillTop: 'rgba(45, 212, 191, 0.2)',
    fillBottom: 'rgba(45, 212, 191, 0.01)',
    hueStart: 168,
    hueEnd: 42,
    saturation: 84,
    lightness: 62,
  },
  ocean: {
    primary: '#38bdf8',
    fillTop: 'rgba(56, 189, 248, 0.22)',
    fillBottom: 'rgba(56, 189, 248, 0.015)',
    hueStart: 190,
    hueEnd: 40,
    saturation: 92,
    lightness: 62,
  },
  violet: {
    primary: '#c084fc',
    fillTop: 'rgba(192, 132, 252, 0.2)',
    fillBottom: 'rgba(192, 132, 252, 0.01)',
    hueStart: 275,
    hueEnd: 195,
    saturation: 85,
    lightness: 64,
  },
  rose: {
    primary: '#fb7185',
    fillTop: 'rgba(251, 113, 133, 0.2)',
    fillBottom: 'rgba(251, 113, 133, 0.01)',
    hueStart: 345,
    hueEnd: 38,
    saturation: 86,
    lightness: 64,
  },
  amber: {
    primary: '#fbbf24',
    fillTop: 'rgba(251, 191, 36, 0.2)',
    fillBottom: 'rgba(251, 191, 36, 0.01)',
    hueStart: 38,
    hueEnd: 168,
    saturation: 86,
    lightness: 62,
  },
  graphite: {
    primary: '#cbd5e1',
    fillTop: 'rgba(203, 213, 225, 0.16)',
    fillBottom: 'rgba(203, 213, 225, 0.01)',
    hueStart: 215,
    hueEnd: 182,
    saturation: 30,
    lightness: 66,
  },
}

export const CURVE_PALETTES: Record<CurvePaletteName, { name: string }> = {
  emerald: { name: '青绿' },
  ocean: { name: '海蓝' },
  violet: { name: '紫罗兰' },
  rose: { name: '玫瑰' },
  amber: { name: '琥珀' },
  graphite: { name: '石墨' },
}

export const CURVE_PALETTE_OPTIONS = (
  Object.keys(CURVE_PALETTES) as CurvePaletteName[]
).map((id) => ({ id, name: CURVE_PALETTES[id].name }))

export const DEFAULT_CURVE_PALETTE: CurvePaletteName = 'emerald'

export function canvasTheme(
  theme: ThemeName,
  palette: CurvePaletteName = DEFAULT_CURVE_PALETTE,
): CanvasTheme {
  const base = theme === 'dark' ? DARK_BASE : LIGHT_BASE
  const curves = theme === 'dark' ? DARK_CURVES[palette] : LIGHT_CURVES[palette]
  return { ...base, ...curves }
}
