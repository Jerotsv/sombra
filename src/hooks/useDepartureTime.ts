import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_ZONE, fromZoneInput, toZoneInput } from '../lib/zone'

export type TimeChoice = 'now' | 'custom'

/** Con «Ahora», si vuelves a la app tras este tiempo (ms), la ruta se recalcula con la hora nueva. */
export const NOW_STALE_MS = 10 * 60_000

/**
 * La hora de salida: «Ahora» o una fecha y hora concretas. La fecha y hora se leen y se enseñan
 * en la hora del sitio de la ruta (`zone`), no en la del móvil: las 18:30 son las 18:30 de Madrid aunque estés en Nueva York.
 */
export function useDepartureTime(zone: string = DEFAULT_ZONE) {
  const [choice, setChoice] = useState<TimeChoice>('now')
  const [custom, setCustom] = useState(() => toZoneInput(Date.now(), zone))
  // Con «Ahora», el momento en que se fijó: si la app se queda abierta en segundo plano, se renueva al volver.
  const [nowAt, setNowAt] = useState(() => Date.now())
  const choiceRef = useRef(choice)
  choiceRef.current = choice

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || choiceRef.current !== 'now') return
      setNowAt((at) => (Date.now() - at > NOW_STALE_MS ? Date.now() : at))
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  // Si la ruta pasa a otra zona (p. ej. a Canarias) con «Ahora», el campo enseña la hora de allí.
  // Con una hora elegida se mantiene la hora de reloj: las 18:30 pasan a ser las 18:30 del sitio nuevo.
  useEffect(() => {
    if (choiceRef.current === 'now') setCustom(toZoneInput(Date.now(), zone))
  }, [zone])

  // nowAt forma parte de la identidad de `time`: al renovarse, la ruta se recalcula.
  const time = useCallback((): number => {
    if (choice === 'custom') return fromZoneInput(custom, zone) || Date.now()
    return Date.now()
  }, [choice, custom, zone, nowAt]) // eslint-disable-line react-hooks/exhaustive-deps

  return {
    choice,
    custom,
    time,
    /** «Ahora»: el campo de fecha también vuelve a la hora actual. */
    chooseNow: () => { setNowAt(Date.now()); setCustom(toZoneInput(Date.now(), zone)); setChoice('now') },
    chooseCustom: (v: string) => { setCustom(v); setChoice('custom') },
    chooseAt: (ms: number) => { setCustom(toZoneInput(ms, zone)); setChoice('custom') },
  }
}
