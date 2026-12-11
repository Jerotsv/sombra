import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import MapView, { palette } from './components/MapView'
import Sheet from './components/Sheet'
import SearchBar, { type Point } from './components/SearchBar'
import MapControls from './components/MapControls'
import HowItWorks from './components/HowItWorks'
import { errorText, initialLang, t, type Lang } from './i18n'
import { askCompass } from './lib/heading'
import { madridIndex } from './lib/data'
import type { Mode } from './lib/route'
import { locate, type LocateError } from './lib/locate'
import { flag, readStored, useStoredState, writeStored, type Codec } from './hooks/useStoredState'
import { useColorScheme, useHashPage, useToast } from './hooks/usePageState'
import { useMyLocation } from './hooks/useMyLocation'
import { useDepartureTimes, useRoute } from './hooks/useRoute'
import { useDepartureTime } from './hooks/useDepartureTime'
import { useNavigation } from './hooks/useNavigation'
import { isWinter, nextJuly, routeZone, zoneDiffers } from './lib/zone'

const LAST_KEY = 'sombra.last'
const langCodec: Codec<Lang> = { read: (raw) => (raw === 'es' || raw === 'en' ? raw : undefined), write: (v) => v }
/**
 * Un origen o destino guardado, solo si tiene la forma esperada: un dato roto (o de otra versión de la app)
 * no debe romperla al abrir.
 */
export function storedPoint(v: unknown): Point | null {
  if (!v || typeof v !== 'object') return null
  const { label, p, mine } = v as Record<string, unknown>
  if (typeof label !== 'string') return null
  if (p === null) return { label, p: null, ...(mine === true ? { mine: true } : {}) }
  if (Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && Number.isFinite(n))) return { label, p: [p[0], p[1]] }
  return null
}


export default function App() {
  const [lang, setLang] = useStoredState<Lang>('sombra.lang', initialLang(), langCodec)
  const d = t[lang]
  const myLocation = (): Point => ({ label: d.myLocation, p: null, mine: true })
  // Última ruta (sin «Mi ubicación», que no se guarda): solo al abrir.
  const [from, setFrom] = useState<Point>(() => {
    const last = storedPoint(readStored<{ from?: unknown } | null>(LAST_KEY, null)?.from)
    return last && !last.mine ? last : myLocation()
  })
  const [to, setTo] = useState<Point>(() => {
    const last = storedPoint(readStored<{ to?: unknown } | null>(LAST_KEY, null)?.to)
    return last && !last.mine ? last : { label: '', p: null }
  })
  const [mode, setMode] = useState<Mode>('balanced')
  const scheme = useColorScheme()
  const [threeD, setThreeD] = useStoredState('sombra.3d', false, flag)
  const [how, openHow] = useHashPage('#como-funciona')
  const [toast, setToast] = useToast()
  const [updated, setUpdated] = useState<string | null>(null)

  const loc = useMyLocation(!!from.mine, lang, () => setFrom({ label: '', p: null }))
  const fromP = from.mine ? loc.user : from.p
  const toP = to.p
  // Las horas son las del sitio de la ruta (origen; si no, destino; si no, tu posición; si no, Madrid), no las del móvil.
  const zone = routeZone(fromP, toP, loc.user)
  const when = useDepartureTime(zone)

  const [following, setFollowing] = useState(false)
  /** Durante la ruta el mapa te sigue, salvo que lo muevas con el dedo; «Centrar» lo vuelve a activar. */
  const [tracking, setTracking] = useState(true)
  const [recenter, setRecenter] = useState(0)
  const [centering, setCentering] = useState(false)
  /** Cambia al pulsar «Recalcular desde aquí». */
  const [reroute, setReroute] = useState(0)
  /** Has llegado: resumen de la ruta hecha. */
  const [arrived, setArrived] = useState<{ pct: number; minutes: number } | null>(null)
  const startedAt = useRef(0)

  const route = useRoute({
    from: fromP,
    to: toP,
    fromKey: from.mine ? (fromP ? 'me' : null) : fromP?.join() ?? null,
    mode,
    time: when.time,
    shade: palette().shade,
    reroute,
    keepOnError: following,
  })
  const { result } = route
  const times = useDepartureTimes(result, route.routeReq, !following)

  const nav = useNavigation({
    active: following,
    result,
    to: toP,
    onPosition: loc.setUser,
    onArrive: () => {
      setArrived({ pct: result?.shadePct ?? 0, minutes: Math.max(1, Math.round((Date.now() - startedAt.current) / 60000)) })
      setFollowing(false)
    },
    onGpsError: (why) => setToast(why === 'denied' ? d.errors.recenterDenied : d.errors.recenterUnavailable),
  })

  useEffect(() => { document.documentElement.lang = lang }, [lang])
  useEffect(() => { madridIndex().then((i) => setUpdated(i?.updated ?? null)) }, [])
  // Se recuerda la última ruta. «Mi ubicación» se guarda sin coordenadas: tu posición no se queda en el móvil.
  const routable = !!fromP && !!toP
  useEffect(() => {
    if (routable) writeStored(LAST_KEY, { from: from.mine ? { label: '', p: null, mine: true } : from, to })
  }, [from, to, routable])
  // El resumen de llegada es de esa ruta: al cambiar origen, destino, modo u hora, se quita.
  useEffect(() => { setArrived(null) }, [from, to, mode, when.time])

  // Con «Cómo funciona» abierto, el mapa y el panel no se alcanzan con el teclado ni los lee el lector de pantalla.
  const mainRef = useRef<HTMLElement>(null)
  useEffect(() => { mainRef.current?.toggleAttribute('inert', how) }, [how])

  // Altura del panel (en el móvil, el mapa encuadra por encima de él).
  const sheet = useRef<HTMLElement>(null)
  const [sheetH, setSheetH] = useState(300)
  useLayoutEffect(() => {
    if (!sheet.current) return
    const ro = new ResizeObserver(([e]) => setSheetH(innerWidth >= 768 ? 0 : e.target.getBoundingClientRect().height))
    ro.observe(sheet.current)
    return () => ro.disconnect()
  }, [])

  // Recalcular desde donde estás, sin dejar de seguirte (con la posición que ya da el GPS).
  const recalculate = () => {
    nav.reset()
    if (from.mine) setReroute((n) => n + 1)
    else setFrom(myLocation())
  }

  const center = () => {
    setTracking(true)
    setToast(null)
    if (loc.user) { setRecenter((n) => n + 1); return }
    if (centering) return
    setCentering(true)
    locate(undefined, { quick: true })
      .then((p) => { loc.setUser(p); setRecenter((n) => n + 1) })
      .catch((why: LocateError) => setToast(why === 'denied' ? d.errors.recenterDenied : why === 'timeout' ? d.errors.recenterTimeout : d.errors.recenterUnavailable))
      .finally(() => setCentering(false))
  }

  // El 15 de julio a la misma hora del sitio de la ruta (si ya ha pasado, el del año que viene).
  const tryJuly = () => when.chooseAt(nextJuly(when.time(), zone))

  // Sin origen o destino, el error que importa es el de la ubicación; con los dos, el de la ruta.
  const error = errorText(d, routable ? route.error : loc.error)

  return (
    <>
      <main ref={mainRef} className="fixed inset-0 overflow-hidden">
        <h1 className="sr-only">{d.title}: {d.subtitle}</h1>
        <MapView
          key={scheme}
          result={result}
          from={fromP}
          to={toP}
          user={loc.user}
          bottomInset={sheetH}
          follow={following && tracking && nav.far === null}
          far={nav.far !== null}
          navigating={following}
          heading={nav.heading}
          recenter={recenter}
          threeD={threeD}
          onDetach={() => setTracking(false)}
          label={d.map}
        />
        <MapControls d={d} threeD={threeD} onThreeD={() => setThreeD((v) => !v)} centering={centering} tracking={following && tracking} onRecenter={center} toast={toast} />

        {!following && (
          <SearchBar
            d={d}
            lang={lang}
            from={from}
            to={to}
            here={loc.here}
            onFrom={setFrom}
            onTo={setTo}
            onSwap={() => { if (to.p) { setFrom(to); setTo(from.mine ? { label: '', p: null } : from) } }}
            onMyLocation={() => setFrom(myLocation())}
          />
        )}

        <Sheet
          ref={sheet}
          d={d}
          hasDestination={routable}
          timeChoice={when.choice}
          customTime={when.custom}
          zone={zone}
          zoneHint={zoneDiffers(when.time(), zone) ? d.zoneTime(zone) : null}
          mode={mode}
          result={result}
          loading={route.loading}
          error={error}
          following={following}
          showWinterHint={!!result && result.sunUp && isWinter(when.time(), zone)}
          times={times}
          onPickTime={when.chooseAt}
          locating={loc.locating}
          onTime={(c) => (c === 'now' ? when.chooseNow() : when.chooseCustom(when.custom))}
          onCustomTime={when.chooseCustom}
          onMode={setMode}
          offRoute={nav.offRoute}
          far={nav.far}
          arrived={arrived}
          onReroute={recalculate}
          onCloseArrived={() => setArrived(null)}
          onStart={() => { void askCompass(); setArrived(null); startedAt.current = Date.now(); setTracking(true); setFollowing(true) }}
          onStop={() => setFollowing(false)}
          onTryJuly={tryJuly}
          onHow={() => openHow(true)}
          onLang={() => setLang(lang === 'es' ? 'en' : 'es')}
        />
      </main>

      {how && <HowItWorks lang={lang} updated={updated} onClose={() => openHow(false)} />}
    </>
  )
}
