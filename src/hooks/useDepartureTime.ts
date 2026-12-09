import { useCallback, useEffect, useRef, useState } from 'react'

export type TimeChoice = 'now' | 'custom'

const pad = (n: number) => String(n).padStart(2, '0')
/** Fecha y hora para un campo datetime-local («2027-07-15T18:30»), en la hora local. */
export const toLocalInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`

/** Con «Ahora», si vuelves a la app tras este tiempo (ms), la ruta se recalcula con la hora nueva. */
export const NOW_STALE_MS = 10 * 60_000

/** La hora de salida: «Ahora» o una fecha y hora concretas. */
export function useDepartureTime() {
  const [choice, setChoice] = useState<TimeChoice>('now')
  const [custom, setCustom] = useState(() => toLocalInput(new Date()))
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

  // nowAt forma parte de la identidad de `time`: al renovarse, la ruta se recalcula.
  const time = useCallback((): number => {
    if (choice === 'custom') return new Date(custom).getTime() || Date.now()
    return Date.now()
  }, [choice, custom, nowAt]) // eslint-disable-line react-hooks/exhaustive-deps

  return {
    choice,
    custom,
    time,
    /** «Ahora»: el campo de fecha también vuelve a la hora actual. */
    chooseNow: () => { setNowAt(Date.now()); setCustom(toLocalInput(new Date())); setChoice('now') },
    chooseCustom: (v: string) => { setCustom(v); setChoice('custom') },
    chooseAt: (ms: number) => { setCustom(toLocalInput(new Date(ms))); setChoice('custom') },
  }
}
