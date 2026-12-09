import { useCallback, useEffect, useRef, useState } from 'react'
import { locate, type LocateError } from '../lib/locate'
import { reversePlace } from '../lib/geocode'
import type { LngLat } from '../lib/geo'
import type { Lang } from '../i18n'

export type LocationError = 'locationDenied' | 'locationTimeout' | 'locationUnavailable'
export const locationError = (why: LocateError): LocationError =>
  why === 'denied' ? 'locationDenied' : why === 'timeout' ? 'locationTimeout' : 'locationUnavailable'

/** Una posición de hace menos de esto (p. ej. la del GPS durante la ruta) se usa sin volver a pedirla. */
export const FRESH_MS = 30_000

/**
 * Tu ubicación. Con «Mi ubicación» como origen se pide una vez (o se reutiliza una reciente)
 * y se busca su dirección; durante la ruta la va actualizando el GPS con `setUser`.
 */
export function useMyLocation(mine: boolean, lang: Lang, onFail: () => void) {
  const [user, setUserState] = useState<LngLat | null>(null)
  const [here, setHere] = useState<string | null>(null)
  const [locating, setLocating] = useState(false)
  const [error, setError] = useState<LocationError | null>(null)
  const last = useRef<{ p: LngLat; at: number } | null>(null)
  const fail = useRef(onFail)
  fail.current = onFail

  const setUser = useCallback((p: LngLat) => { last.current = { p, at: Date.now() }; setUserState(p) }, [])

  useEffect(() => {
    if (!mine) return
    let alive = true
    setHere(null)
    setError(null)
    const named = (p: LngLat) => reversePlace(p, lang).then((a) => { if (alive) setHere(a) })
    if (last.current && Date.now() - last.current.at < FRESH_MS) {
      void named(last.current.p)
      return () => { alive = false }
    }
    setLocating(true)
    locate()
      .then((p) => { if (alive) { setUser(p); void named(p) } })
      .catch((why: LocateError) => { if (alive) { setError(locationError(why)); fail.current() } })
      .finally(() => { if (alive) setLocating(false) })
    return () => { alive = false; setLocating(false) }
    // La dirección se pide en el idioma del momento; cambiar de idioma no vuelve a pedir la ubicación.
  }, [mine]) // eslint-disable-line react-hooks/exhaustive-deps

  return { user, setUser, here, locating: locating && mine, error }
}
