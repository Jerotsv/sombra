import { afterEach, describe, expect, it, vi } from 'vitest'
import { angleDiff, askCompass, compassHeading, gpsHeading, norm, smoothHeading, watchCompass } from './heading'

afterEach(() => vi.unstubAllGlobals())

describe('rumbo del móvil', () => {
  it('ángulos entre 0 y 360 y diferencia más corta', () => {
    expect(norm(-10)).toBe(350)
    expect(norm(370)).toBe(10)
    expect(angleDiff(350, 10)).toBe(20)
    expect(angleDiff(10, 350)).toBe(-20)
  })

  it('Android: brújula absoluta (alpha va al revés que el rumbo)', () => {
    expect(compassHeading({ alpha: 0, absolute: true })).toBe(0)
    expect(compassHeading({ alpha: 90, absolute: true })).toBe(270)
    // orientación relativa (no de brújula): no vale
    expect(compassHeading({ alpha: 90, absolute: false })).toBeNull()
  })

  it('iPhone: webkitCompassHeading', () => {
    expect(compassHeading({ alpha: 12, webkitCompassHeading: 45 })).toBe(45)
  })

  it('con el móvil en horizontal suma el giro de la pantalla', () => {
    expect(compassHeading({ alpha: 0, absolute: true }, 90)).toBe(90)
  })

  it('el suavizado cruza bien el norte (de 350° a 10° pasa por 0°, no por 180°)', () => {
    expect(smoothHeading(null, 30)).toBe(30)
    expect(smoothHeading(350, 10, 0.5)).toBe(0)
  })

  it('el GPS solo da rumbo si te mueves', () => {
    expect(gpsHeading({ heading: 120, speed: 1.3 })).toBe(120)
    expect(gpsHeading({ heading: 120, speed: 0.2 })).toBeNull()
    expect(gpsHeading({ heading: null, speed: 1.3 })).toBeNull()
    expect(gpsHeading({ heading: NaN, speed: 1.3 })).toBeNull()
  })

  it('en iPhone pide permiso; si lo niega, no hay brújula', async () => {
    const requestPermission = vi.fn(async () => 'denied')
    vi.stubGlobal('DeviceOrientationEvent', { requestPermission })
    expect(await askCompass()).toBe(false)
    requestPermission.mockResolvedValueOnce('granted')
    expect(await askCompass()).toBe(true)
  })

  it('sin permiso que pedir (Android), se puede usar; sin la API, no', async () => {
    vi.stubGlobal('DeviceOrientationEvent', class {})
    expect(await askCompass()).toBe(true)
    vi.stubGlobal('DeviceOrientationEvent', undefined)
    expect(await askCompass()).toBe(false)
  })

  it('escucha la brújula absoluta si existe y deja de escuchar al terminar', () => {
    const target = new EventTarget() as unknown as Window & { ondeviceorientationabsolute: null }
    target.ondeviceorientationabsolute = null
    const cb = vi.fn()
    const stop = watchCompass(cb, target)
    target.dispatchEvent(Object.assign(new Event('deviceorientationabsolute'), { alpha: 90, absolute: true }))
    expect(cb).toHaveBeenCalledWith(270)
    stop()
    target.dispatchEvent(Object.assign(new Event('deviceorientationabsolute'), { alpha: 0, absolute: true }))
    expect(cb).toHaveBeenCalledTimes(1)
  })
})
