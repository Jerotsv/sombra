// Ubicación del usuario. En el móvil, el GPS puede tardar mucho dentro de un edificio:
// primero se pide la posición precisa y, si tarda o no está, la aproximada (wifi, red móvil).
import type { LngLat } from './geo'

export type LocateError = 'denied' | 'unavailable' | 'timeout'

const PRECISE: PositionOptions = { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
const APPROX: PositionOptions = { enableHighAccuracy: false, timeout: 15000, maximumAge: 10 * 60000 }
const QUICK: PositionOptions = { enableHighAccuracy: false, timeout: 8000, maximumAge: 5 * 60000 }

function once(geo: Geolocation, opts: PositionOptions): Promise<LngLat> {
  return new Promise((resolve, reject) =>
    geo.getCurrentPosition((p) => resolve([p.coords.longitude, p.coords.latitude]), reject, opts),
  )
}

const reason = (e: GeolocationPositionError): LocateError => (e.code === 1 ? 'denied' : e.code === 3 ? 'timeout' : 'unavailable')

/**
 * quick: primero la aproximada (casi inmediata, vale una de hace unos minutos) y si no, la precisa.
 * Es lo que usa «Centrar», donde importa responder ya.
 */
export async function locate(
  geo: Geolocation | undefined = typeof navigator !== 'undefined' ? navigator.geolocation : undefined,
  { quick = false }: { quick?: boolean } = {},
): Promise<LngLat> {
  if (!geo) throw 'unavailable' satisfies LocateError
  const [first, second] = quick ? [QUICK, PRECISE] : [PRECISE, APPROX]
  try {
    return await once(geo, first)
  } catch (e) {
    const first = reason(e as GeolocationPositionError)
    if (first === 'denied') throw first
    try {
      return await once(geo, second)
    } catch (e2) {
      throw reason(e2 as GeolocationPositionError)
    }
  }
}
