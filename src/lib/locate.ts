// Ubicación del usuario. En el móvil, el GPS puede tardar mucho dentro de un edificio:
// primero se pide la posición precisa y, si tarda o no está, la aproximada (wifi, red móvil).
import type { LngLat } from './geo'

export type LocateError = 'denied' | 'unavailable' | 'timeout'

const PRECISE: PositionOptions = { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
const APPROX: PositionOptions = { enableHighAccuracy: false, timeout: 15000, maximumAge: 10 * 60000 }

function once(geo: Geolocation, opts: PositionOptions): Promise<LngLat> {
  return new Promise((resolve, reject) =>
    geo.getCurrentPosition((p) => resolve([p.coords.longitude, p.coords.latitude]), reject, opts),
  )
}

const reason = (e: GeolocationPositionError): LocateError => (e.code === 1 ? 'denied' : e.code === 3 ? 'timeout' : 'unavailable')

export async function locate(geo: Geolocation | undefined = typeof navigator !== 'undefined' ? navigator.geolocation : undefined): Promise<LngLat> {
  if (!geo) throw 'unavailable' satisfies LocateError
  try {
    return await once(geo, PRECISE)
  } catch (e) {
    const first = reason(e as GeolocationPositionError)
    if (first === 'denied') throw first
    try {
      return await once(geo, APPROX)
    } catch (e2) {
      throw reason(e2 as GeolocationPositionError)
    }
  }
}
