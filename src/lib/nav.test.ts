import { describe, expect, it } from 'vitest'
import { ARRIVED_M, FAR_M, OFF_ROUTE_M, distance, distanceToLines, navStep } from './nav'
import type { LngLat } from './geo'

// Una calle recta de oeste a este, de 200 m, en Madrid.
const A: LngLat = [-3.7050, 40.4168]
const B: LngLat = [-3.70264, 40.4168]
const route = [[A, B]]
const north = (p: LngLat, m: number): LngLat => [p[0], p[1] + m / 111195]

describe('navegación', () => {
  it('mide distancias en metros', () => {
    expect(distance(A, B)).toBeCloseTo(200, -1)
    expect(distance(A, north(A, 30))).toBeCloseTo(30, 0)
  })

  it('distancia a la ruta: al tramo, no solo a sus puntos', () => {
    const mid: LngLat = [(A[0] + B[0]) / 2, A[1]]
    expect(distanceToLines(north(mid, 12), route)).toBeCloseTo(12, 0)
    expect(distanceToLines(mid, route)).toBeLessThan(0.5)
    // más allá del final, la distancia es al extremo
    expect(distanceToLines([B[0] + 0.0005, B[1]], route)).toBeGreaterThan(40)
  })

  it('en la ruta, todo bien', () => {
    expect(navStep(north(A, 10), 8, route, B, 0)).toEqual({ state: 'on', misses: 0 })
  })

  it('fuera de la ruta solo avisa tras dos lecturas seguidas (el GPS da saltos sueltos)', () => {
    const off = north(A, OFF_ROUTE_M + 20)
    const first = navStep(off, 8, route, B, 0)
    expect(first).toEqual({ state: 'on', misses: 1 })
    expect(navStep(off, 8, route, B, first.misses)).toEqual({ state: 'off', misses: 2 })
    // al volver al camino se olvida
    expect(navStep(north(A, 5), 8, route, B, 2)).toEqual({ state: 'on', misses: 0 })
  })

  it('lejos de la ruta (p. ej. la has buscado desde casa) lo dice a la primera, con la distancia', () => {
    const far = north(A, FAR_M + 700)
    const step = navStep(far, 8, route, B, 0)
    expect(step.state).toBe('far')
    expect(step.away).toBeCloseTo(FAR_M + 700, -1)
    // al acercarte, ya es solo «te has salido» y luego «en la ruta»
    expect(navStep(north(A, FAR_M - 50), 8, route, B, 1).state).toBe('off')
    expect(navStep(north(A, 5), 8, route, B, 2)).toEqual({ state: 'on', misses: 0 })
  })

  it('una lectura poco precisa no decide nada', () => {
    const off = north(A, 100)
    expect(navStep(off, 120, route, B, 0)).toEqual({ state: 'on', misses: 0 })
    expect(navStep(off, 120, route, B, 2)).toEqual({ state: 'off', misses: 2 })
  })

  it('cerca del destino has llegado', () => {
    expect(navStep(north(B, ARRIVED_M - 5), 8, route, B, 0).state).toBe('arrived')
    expect(navStep(north(B, ARRIVED_M + 15), 8, route, B, 0).state).toBe('on')
  })
})
