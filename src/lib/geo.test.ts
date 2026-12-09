import { describe, expect, it } from 'vitest'
import { LocalProjection, bboxAround, distanceM } from './geo'

describe('geometría', () => {
  it('proyectar y volver da el mismo punto', () => {
    const p = new LocalProjection([-3.7038, 40.4168])
    const back = p.toLngLat(p.toXY([-3.69, 40.42]))
    expect(back[0]).toBeCloseTo(-3.69, 9)
    expect(back[1]).toBeCloseTo(40.42, 9)
  })

  it('la distancia de Sol a Callao es de unos 500 m', () => {
    const d = distanceM([-3.7038, 40.4168], [-3.7059, 40.4200])
    expect(d).toBeGreaterThan(380)
    expect(d).toBeLessThan(420)
  })

  it('un grado de latitud mide unos 111 km', () => {
    expect(distanceM([0, 40], [0, 41]) / 1000).toBeCloseTo(111.2, 0)
  })

  it('el área de cálculo contiene los dos puntos con margen', () => {
    const a: [number, number] = [-3.71, 40.41]
    const b: [number, number] = [-3.70, 40.42]
    const [w, s, e, n] = bboxAround(a, b, 250)
    expect(w).toBeLessThan(-3.71)
    expect(e).toBeGreaterThan(-3.70)
    expect(s).toBeLessThan(40.41)
    expect(n).toBeGreaterThan(40.42)
    expect(distanceM([w, s], [-3.71, s])).toBeGreaterThan(250)
  })
})
