import { useCallback, useEffect, useRef, useState } from 'react'
import { angleDiff, gpsHeading, smoothHeading, watchCompass } from '../lib/heading'
import { NAV_START, navStep, type NavStep } from '../lib/nav'
import { keepAwake } from '../lib/wakelock'
import type { RouteResult } from '../lib/engine'
import type { LngLat } from '../lib/geo'

/** El rumbo se actualiza como mucho cada tanto (ms) y si cambia más de tantos grados: así el mapa no tiembla. */
const HEADING_EVERY_MS = 150
const HEADING_MIN_DEG = 4
/** Si la brújula ha dado un dato hace menos de esto (ms), manda ella y no el rumbo del GPS. */
const COMPASS_WINS_MS = 3000

interface Options {
  active: boolean
  result: RouteResult | null
  to: LngLat | null
  /** Cada lectura del GPS. */
  onPosition: (p: LngLat) => void
  /** Al llegar al destino. */
  onArrive: () => void
  /** El GPS ha dejado de funcionar durante la ruta: «denied» o «unavailable». */
  onGpsError: (why: 'denied' | 'unavailable') => void
}

/**
 * Durante la ruta: sigue tu posición con el GPS, hacia dónde miras (brújula o, si no hay,
 * la dirección en la que caminas), si te has salido o estás lejos, y si has llegado.
 * Mantiene la pantalla encendida mientras dura.
 */
export function useNavigation({ active, result, to, onPosition, onArrive, onGpsError }: Options) {
  const [heading, setHeading] = useState<number | null>(null)
  const [step, setStep] = useState<NavStep>(NAV_START)
  const state = useRef<NavStep>(NAV_START)
  const live = useRef({ result, to, onPosition, onArrive, onGpsError })
  live.current = { result, to, onPosition, onArrive, onGpsError }

  const reset = useCallback(() => { state.current = NAV_START; setStep(NAV_START) }, [])

  useEffect(() => {
    if (!active) { setHeading(null); reset(); return }
    const stopAwake = keepAwake()
    let smooth: number | null = null
    let shown: number | null = null
    let shownAt = 0
    let compassAt = 0
    const push = (deg: number) => {
      smooth = smoothHeading(smooth, deg)
      const now = Date.now()
      if (shown !== null && (now - shownAt < HEADING_EVERY_MS || Math.abs(angleDiff(shown, smooth)) < HEADING_MIN_DEG)) return
      shown = smooth
      shownAt = now
      setHeading(Math.round(smooth))
    }
    const stopCompass = watchCompass((deg) => { compassAt = Date.now(); push(deg) })
    // Sin geolocalización en el navegador (p. ej. una página sin HTTPS) se avisa en vez de romper la app.
    const geo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined
    if (!geo) {
      live.current.onGpsError('unavailable')
      return () => { stopCompass(); stopAwake() }
    }
    const id = geo.watchPosition(
      (pos) => {
        const here: LngLat = [pos.coords.longitude, pos.coords.latitude]
        const { result: r, to: dest } = live.current
        live.current.onPosition(here)
        if (r && dest) {
          const next = navStep(here, pos.coords.accuracy ?? null, r.segments.map((sg) => sg.coords), dest, state.current)
          // Solo cambia el estado (y lo que se anuncia) cuando de verdad cambia.
          if (next.state !== state.current.state || next.away !== state.current.away) setStep(next)
          state.current = next
          if (next.state === 'arrived') live.current.onArrive()
        }
        const g = gpsHeading(pos.coords)
        if (g !== null && Date.now() - compassAt > COMPASS_WINS_MS) push(g)
      },
      (e) => { if (e.code !== 3) live.current.onGpsError(e.code === 1 ? 'denied' : 'unavailable') },
      { enableHighAccuracy: true },
    )
    return () => { stopCompass(); stopAwake(); geo.clearWatch(id) }
  }, [active, reset])

  return {
    heading,
    offRoute: active && step.state === 'off',
    /** Lejos de la ruta: a cuántos metros (null si no). */
    far: active && step.state === 'far' ? step.away ?? null : null,
    reset,
  }
}
