import { describe, expect, it } from 'vitest'
import { locate } from './locate'

const HERE = { coords: { longitude: -3.7038, latitude: 40.4168 } } as GeolocationPosition
const fail = (code: number) => ({ code }) as GeolocationPositionError

/** Un GPS de mentira: responde según se pida la posición precisa o la aproximada, y apunta lo que se pidió. */
function geo(precise: true | number, approx: true | number) {
  const asked: PositionOptions[] = []
  const g = {
    getCurrentPosition: (yes: PositionCallback, no: PositionErrorCallback, opts: PositionOptions = {}) => {
      asked.push(opts)
      const r = opts.enableHighAccuracy ? precise : approx
      if (r === true) yes(HERE)
      else no(fail(r))
    },
  } as unknown as Geolocation
  return { g, asked }
}

describe('ubicación', () => {
  it('pide primero la precisa y devuelve [longitud, latitud]', async () => {
    const { g, asked } = geo(true, true)
    expect(await locate(g)).toEqual([-3.7038, 40.4168])
    expect(asked).toHaveLength(1)
    expect(asked[0].enableHighAccuracy).toBe(true)
  })

  it('si la precisa tarda o no está, prueba la aproximada', async () => {
    const { g, asked } = geo(3, true)
    expect(await locate(g)).toEqual([-3.7038, 40.4168])
    expect(asked.map((o) => o.enableHighAccuracy)).toEqual([true, false])
  })

  it('sin permiso no insiste: «denied» a la primera', async () => {
    const { g, asked } = geo(1, true)
    await expect(locate(g)).rejects.toBe('denied')
    expect(asked).toHaveLength(1)
  })

  it('si fallan las dos, dice por qué falló la segunda', async () => {
    await expect(locate(geo(3, 3).g)).rejects.toBe('timeout')
    await expect(locate(geo(3, 2).g)).rejects.toBe('unavailable')
  })

  it('«Centrar» (quick) pide primero la aproximada, que responde enseguida', async () => {
    const { g, asked } = geo(true, true)
    await locate(g, { quick: true })
    expect(asked[0].enableHighAccuracy).toBe(false)
    expect(asked[0].timeout).toBeLessThan(10000)
  })

  it('sin geolocalización en el navegador: «unavailable»', async () => {
    await expect(locate(undefined)).rejects.toBe('unavailable')
  })
})
