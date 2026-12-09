import { useEffect, useRef, useState } from 'react'
import { requestAtTime, requestRoute } from '../lib/client'
import { laterTimes } from '../lib/when'
import type { RouteRequest, RouteResult, TimeOption } from '../lib/engine'
import type { LngLat } from '../lib/geo'
import type { Mode } from '../lib/route'

interface RouteInput {
  from: LngLat | null
  to: LngLat | null
  /**
   * Qué origen es, para decidir si recalcular: con «Mi ubicación» vale «me», y así tu posición en
   * vivo no recalcula la ruta a cada paso (solo origen, destino, hora, modo o «Recalcular»).
   */
  fromKey: string | null
  mode: Mode
  time: () => number
  /** Color de la sombra en la capa del mapa (cambia con el tema claro u oscuro). */
  shade: [number, number, number, number]
  /** Cambia al pulsar «Recalcular desde aquí». */
  reroute: number
  /** Durante la ruta, si recalcular falla se mantiene la ruta anterior (no te quedas sin nada). */
  keepOnError: boolean
}

/** La ruta en pantalla. `error` es un código (p. ej. «no-route»): el texto se elige al mostrarlo, en el idioma del momento. */
export function useRoute(input: RouteInput) {
  const [result, setResult] = useState<RouteResult | null>(null)
  /** Petición con la que se calculó la ruta en pantalla (la hora exacta, también con «Ahora»). */
  const [routeReq, setRouteReq] = useState<RouteRequest | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(input)
  latest.current = input
  const fromKey = input.fromKey
  const toKey = input.to?.join() ?? null
  const shadeKey = input.shade.join()

  // Solo recalcula cuando cambian estas claves; origen, destino y lo demás se leen de `latest`.
  useEffect(() => {
    const { from, to, mode, time, shade } = latest.current
    if (!fromKey || !from || !to) { setResult(null); setRouteReq(null); setError(null); setLoading(false); return }
    let alive = true
    setLoading(true)
    setError(null)
    const req: RouteRequest = { from, to, time: time(), mode }
    requestRoute(req, shade)
      .then((r) => { if (alive) { setResult(r); setRouteReq(req) } })
      .catch((e: Error) => {
        if (!alive) return
        if (!latest.current.keepOnError) { setResult(null); setRouteReq(null) }
        setError(e.message || 'generic')
      })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [fromKey, toKey, input.time, input.mode, input.reroute, shadeKey])

  return { result, routeReq, loading, error }
}

/**
 * «¿A qué hora salgo?»: con la ruta ya en pantalla, se prueba a salir más tarde, una hora cada vez
 * y en segundo plano. Si cambia la ruta (origen, destino, hora, modo), se descarta lo calculado.
 */
export function useDepartureTimes(result: RouteResult | null, routeReq: RouteRequest | null, enabled: boolean): TimeOption[] | null {
  const [times, setTimes] = useState<TimeOption[] | null>(null)
  useEffect(() => {
    setTimes(null)
    if (!result || !routeReq || !result.sunUp || !enabled) return
    let alive = true
    ;(async () => {
      const got: TimeOption[] = []
      for (const at of laterTimes(routeReq.time)) {
        try { got.push(await requestAtTime({ ...routeReq, time: at })) } catch { return }
        if (!alive) return
        setTimes([...got])
      }
    })()
    return () => { alive = false }
  }, [result, routeReq, enabled])
  return times
}
