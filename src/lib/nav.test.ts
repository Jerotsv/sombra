import { describe, expect, it } from 'vitest'
import { ARRIVED_M, FAR_M, MAX_ACCURACY_M, NAV_START, OFF_ROUTE_M, distance, distanceToLines, navStep, type NavStep } from './nav'
import type { LngLat } from './geo'

// Una calle recta de oeste a este, de 200 m, en Madrid.
const A: LngLat = [-3.7050, 40.4168]
const B: LngLat = [-3.70264, 40.4168]
const route = [[A, B]]
const north = (p: LngLat, m: number): LngLat => [p[0], p[1] + m / 111195]
const step = (p: LngLat, prev: NavStep = NAV_START, accuracy: number | null = 8) => navStep(p, accuracy, route, B, prev)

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
    expect(step(north(A, 10))).toEqual({ state: 'on', misses: 0 })
  })

  it('sin ruta (no debería pasar), no avisa de nada', () => {
    expect(navStep(north(A, 10), 8, [], B, NAV_START)).toEqual({ state: 'on', misses: 0 })
  })

  it('fuera de la ruta solo avisa tras dos lecturas seguidas (el GPS da saltos sueltos)', () => {
    const off = north(A, OFF_ROUTE_M + 20)
    const first = step(off)
    expect(first).toEqual({ state: 'on', misses: 1 })
    const second = step(off, first)
    expect(second).toEqual({ state: 'off', misses: 2 })
    // al volver al camino se olvida
    expect(step(north(A, 5), second)).toEqual({ state: 'on', misses: 0 })
  })

  it('lejos de la ruta (p. ej. la has buscado desde casa) lo dice a la primera, con la distancia', () => {
    const far = step(north(A, FAR_M + 700))
    expect(far.state).toBe('far')
    expect(far.away).toBeCloseTo(FAR_M + 700, -1)
    // al acercarte, ya es solo «te has salido» y luego «en la ruta»
    const near = step(north(A, FAR_M - 50), far)
    expect(near.state).toBe('off')
    expect(step(north(A, 5), near)).toEqual({ state: 'on', misses: 0 })
  })

  it('una lectura poco precisa no cambia nada: tampoco pasa de «lejos» a «te has salido»', () => {
    const off = north(A, 100)
    expect(step(off, NAV_START, MAX_ACCURACY_M + 70)).toEqual(NAV_START)
    const far = step(north(A, FAR_M + 700))
    expect(step(off, far, MAX_ACCURACY_M + 70)).toBe(far)
  })

  it('cerca del destino has llegado, pero no con una lectura poco precisa', () => {
    expect(step(north(B, ARRIVED_M - 5)).state).toBe('arrived')
    expect(step(north(B, ARRIVED_M + 15)).state).toBe('on')
    // la ubicación por Wi-Fi (300 m de error) cae justo en el destino: no cuenta
    expect(step(north(B, 2), NAV_START, 300).state).toBe('on')
  })
})
