import { describe, expect, it } from 'vitest'
import { MIN_GAIN, bestTime, laterTimes } from './when'
import type { TimeOption } from './engine'

const T0 = Date.parse('2027-07-15T18:30:00+02:00')
const opt = (min: number, shadePct: number, sunUp = true): TimeOption => ({ time: T0 + min * 60000, shadePct, length: 1400, sunUp })

describe('¿A qué hora salgo?', () => {
  it('prueba cada media hora hasta 3 horas después de la hora elegida', () => {
    const ts = laterTimes(T0)
    expect(ts).toHaveLength(6)
    expect(ts[0]).toBe(T0 + 30 * 60000)
    expect(ts.at(-1)).toBe(T0 + 180 * 60000)
  })

  it('sugiere la hora con más sombra si gana claramente', () => {
    expect(bestTime(45, [opt(30, 58), opt(60, 72), opt(90, 85), opt(120, 80)])).toEqual(opt(90, 85))
  })

  it('si la mejora es pequeña, no sugiere nada', () => {
    expect(bestTime(45, [opt(30, 45 + MIN_GAIN - 1)])).toBeNull()
    expect(bestTime(45, [opt(30, 45 + MIN_GAIN)])).toEqual(opt(30, 45 + MIN_GAIN))
  })

  it('de noche no cuenta (no hay sol del que huir), y con empate gana la más temprana', () => {
    expect(bestTime(45, [opt(30, 50), opt(60, 100, false)])).toBeNull()
    expect(bestTime(45, [opt(30, 70), opt(60, 70)])).toEqual(opt(30, 70))
  })
})
