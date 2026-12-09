import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import MapView, { palette } from './components/MapView'
import PlaceInput from './components/PlaceInput'
import Sheet, { type TimeChoice } from './components/Sheet'
import HowItWorks from './components/HowItWorks'
import { initialLang, t, type Lang } from './i18n'
import { requestAtTime, requestRoute } from './lib/client'
import { laterTimes } from './lib/when'
import { angleDiff, askCompass, gpsHeading, smoothHeading, watchCompass } from './lib/heading'
import { NAV_START, navStep, type NavStep } from './lib/nav'
import { keepAwake } from './lib/wakelock'
import { madridIndex } from './lib/data'
import type { RouteRequest, RouteResult, TimeOption } from './lib/engine'
import type { LngLat } from './lib/geo'
import type { Mode } from './lib/route'
import { locate, type LocateError } from './lib/locate'
import { reversePlace } from './lib/geocode'

interface Point { label: string; p: LngLat | null; mine?: boolean }

const pad = (n: number) => String(n).padStart(2, '0')
const toLocalInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`

function loadLast(): { from: Point; to: Point } | null {
  try { return JSON.parse(localStorage.getItem('sombra.last') || 'null') } catch { return null }
}

export default function App() {
  const [lang, setLang] = useState<Lang>(initialLang)
  const d = t[lang]
  const last = loadLast()
  const [from, setFrom] = useState<Point>(last?.from && !last.from.mine ? last.from : { label: d.myLocation, p: null, mine: true })
  const [to, setTo] = useState<Point>(last?.to ?? { label: '', p: null })
  const [user, setUser] = useState<LngLat | null>(null)
  const [timeChoice, setTimeChoice] = useState<TimeChoice>('now')
  const [customTime, setCustomTime] = useState(toLocalInput(new Date()))
  const [mode, setMode] = useState<Mode>('balanced')
  const [result, setResult] = useState<RouteResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [locating, setLocating] = useState(false)
  /** Dirección de «Mi ubicación», para que se vea dónde es. */
  const [here, setHere] = useState<string | null>(null)
  const [following, setFollowing] = useState(false)
  /** Durante la ruta el mapa te sigue, salvo que lo muevas con el dedo; «Centrar» lo vuelve a activar. */
  const [tracking, setTracking] = useState(true)
  const [recenter, setRecenter] = useState(0)
  // Hacia dónde miras durante la ruta: brújula o, si no hay, la dirección en la que caminas.
  const [heading, setHeading] = useState<number | null>(null)
  /** Te has salido de la ruta (aviso con «Recalcular desde aquí»). */
  const [offRoute, setOffRoute] = useState(false)
  /** Lejos de la ruta (m): el mapa enseña la ruta en vez de seguirte. */
  const [far, setFar] = useState<number | null>(null)
  /** Has llegado: resumen de la ruta hecha. */
  const [arrived, setArrived] = useState<{ pct: number; minutes: number } | null>(null)
  const startedAt = useRef(0)
  /** Cambia al pulsar «Recalcular desde aquí». */
  const [reroute, setReroute] = useState(0)
  const navState = useRef<NavStep>(NAV_START)
  /** «¿A qué hora salgo?»: la misma ruta saliendo más tarde (se calcula después de la ruta). */
  const [times, setTimes] = useState<TimeOption[] | null>(null)
  /** Petición con la que se calculó la ruta en pantalla (la hora exacta, también con «Ahora»). */
  const [routeReq, setRouteReq] = useState<RouteRequest | null>(null)
  const nav = useRef<{ result: RouteResult | null; to: LngLat | null }>({ result: null, to: null })
  const [centering, setCentering] = useState(false)
  /** Vista 3D de los edificios (opcional; se recuerda). */
  const [threeD, setThreeD] = useState(() => { try { return localStorage.getItem('sombra.3d') === '1' } catch { return false } })
  useEffect(() => { try { localStorage.setItem('sombra.3d', threeD ? '1' : '0') } catch { /* */ } }, [threeD])
  /** Aviso pequeño junto al botón de centrar: no sustituye al resultado de la ruta. */
  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => {
    if (!toast) return
    const h = setTimeout(() => setToast(null), 6000)
    return () => clearTimeout(h)
  }, [toast])
  const [how, setHow] = useState(() => location.hash === '#como-funciona')
  const [updated, setUpdated] = useState<string | null>(null)
  const sheet = useRef<HTMLElement>(null)
  const [sheetH, setSheetH] = useState(300)

  useEffect(() => { document.documentElement.lang = lang; try { localStorage.setItem('sombra.lang', lang) } catch { /* */ } }, [lang])
  useEffect(() => { madridIndex().then((i) => setUpdated(i?.updated ?? null)) }, [])
  useEffect(() => {
    const onHash = () => setHow(location.hash === '#como-funciona')
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [])

  useLayoutEffect(() => {
    if (!sheet.current) return
    const ro = new ResizeObserver(([e]) => setSheetH(innerWidth >= 768 ? 0 : e.target.getBoundingClientRect().height))
    ro.observe(sheet.current)
    return () => ro.disconnect()
  }, [how])

  // Ubicación: una vez para el origen; de forma continua mientras se sigue la ruta.
  useEffect(() => {
    if (!from.mine) return
    let alive = true
    setLocating(true)
    setHere(null)
    setError(null)
    locate()
      .then((p) => {
        if (!alive) return
        setUser(p)
        reversePlace(p, lang).then((a) => { if (alive) setHere(a) })
      })
      .catch((why: LocateError) => {
        if (!alive) return
        setFrom({ label: '', p: null })
        setError(why === 'denied' ? d.errors.locationDenied : why === 'timeout' ? d.errors.locationTimeout : d.errors.locationUnavailable)
      })
      .finally(() => { if (alive) setLocating(false) })
    return () => { alive = false }
  }, [from.mine]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!following) { setHeading(null); setOffRoute(false); setFar(null); navState.current = NAV_START; return }
    const stopAwake = keepAwake()
    let smooth: number | null = null
    let shown: number | null = null
    let shownAt = 0
    let compassAt = 0
    // Se actualiza como mucho cada 150 ms y si cambia más de 4°: así el mapa no tiembla.
    const push = (deg: number) => {
      smooth = smoothHeading(smooth, deg)
      const now = Date.now()
      if (shown !== null && (now - shownAt < 150 || Math.abs(angleDiff(shown, smooth)) < 4)) return
      shown = smooth
      shownAt = now
      setHeading(Math.round(smooth))
    }
    const stopCompass = watchCompass((deg) => { compassAt = Date.now(); push(deg) })
    const id = navigator.geolocation.watchPosition((pos) => {
      const here: LngLat = [pos.coords.longitude, pos.coords.latitude]
      setUser(here)
      // ¿Sigues en el camino? ¿Has llegado?
      const { result: r, to: dest } = nav.current
      if (r && dest) {
        const step = navStep(here, pos.coords.accuracy ?? null, r.segments.map((sg) => sg.coords), dest, navState.current)
        navState.current = step
        if (step.state === 'arrived') { setArrived({ pct: r.shadePct, minutes: Math.max(1, Math.round((Date.now() - startedAt.current) / 60000)) }); setFollowing(false) }
        else { setOffRoute(step.state === 'off'); setFar(step.state === 'far' ? step.away! : null) }
      }
      const g = gpsHeading(pos.coords)
      if (g !== null && Date.now() - compassAt > 3000) push(g)
    }, () => {}, { enableHighAccuracy: true })
    return () => { stopCompass(); stopAwake(); navigator.geolocation.clearWatch(id) }
  }, [following])

  const time = useCallback((): number => {
    const now = Date.now()
    if (timeChoice === 'custom') return new Date(customTime).getTime() || now
    return now
  }, [timeChoice, customTime])

  const fromP = from.mine ? user : from.p
  const toP = to.p
  nav.current = { result, to: toP }

  useEffect(() => {
    if (!fromP || !toP) { setResult(null); return }
    let alive = true
    setLoading(true)
    setError(null)
    const req: RouteRequest = { from: fromP, to: toP, time: time(), mode }
    requestRoute(req, palette().shade)
      .then((r) => { if (alive) { setResult(r); setRouteReq(req) } })
      .catch((e: Error) => { if (alive) { setResult(null); setError((d.errors as Record<string, string>)[e.message] ?? d.errors.generic) } })
      .finally(() => { if (alive) setLoading(false) })
    try { localStorage.setItem('sombra.last', JSON.stringify({ from, to })) } catch { /* */ }
    return () => { alive = false }
    // La posición en vivo no recalcula la ruta: solo origen, destino, hora y modo.
  }, [from.mine ? (fromP ? 'me' : null) : fromP?.join(), toP?.join(), time, mode, reroute]) // eslint-disable-line react-hooks/exhaustive-deps

  // Con la ruta ya en pantalla, se prueba a salir más tarde, una hora cada vez y en segundo plano.
  // Si cambia algo (origen, destino, hora, modo), se descarta lo calculado.
  useEffect(() => {
    setTimes(null)
    if (!result || !routeReq || !result.sunUp || following) return
    let alive = true
    const base = routeReq
    ;(async () => {
      const got: TimeOption[] = []
      for (const at of laterTimes(base.time)) {
        try { got.push(await requestAtTime({ ...base, time: at })) } catch { return }
        if (!alive) return
        setTimes([...got])
      }
    })()
    return () => { alive = false }
  }, [result, routeReq, following])

  // Recalcular desde donde estás, sin dejar de seguirte.
  const recalculate = () => {
    setOffRoute(false)
    setFar(null)
    navState.current = NAV_START
    if (from.mine) setReroute((n) => n + 1)
    else setFrom({ label: d.myLocation, p: null, mine: true })
  }

  const month = new Date(time()).getMonth()
  const showWinterHint = !!result && result.sunUp && (month <= 1 || month >= 10)

  const openHow = (open: boolean) => {
    if (open) history.pushState(null, '', '#como-funciona')
    else if (location.hash) history.pushState(null, '', location.pathname + location.search)
    setHow(open)
  }

  return (
    <main className="fixed inset-0 overflow-hidden">
      <h1 className="sr-only">{d.title}: {d.subtitle}</h1>
      <MapView result={result} from={fromP} to={toP} user={user} bottomInset={sheetH} follow={following && tracking && far === null} far={far !== null} navigating={following} heading={heading} recenter={recenter} threeD={threeD} onDetach={() => setTracking(false)} label={lang === 'es' ? 'Mapa' : 'Map'} />

      <button
        aria-label={d.view3d}
        title={d.view3d}
        aria-pressed={threeD}
        onClick={() => setThreeD((v) => !v)}
        style={{ bottom: `calc(var(--sheet-h, 0px) + 114px)` }}
        className={`absolute right-3 z-10 grid size-12 place-items-center rounded-full text-[15px] font-bold shadow-[0_4px_14px_rgba(34,48,59,.28)] transition-[bottom] duration-250 md:!bottom-[114px] ${threeD ? 'bg-ink text-paper' : 'bg-paper text-ink'}`}
      >
        3D
      </button>
      <button
        aria-label={d.recenter}
        title={d.recenter}
        aria-busy={centering}
        onClick={() => {
          setTracking(true)
          setToast(null)
          if (user) { setRecenter((n) => n + 1); return }
          if (centering) return
          setCentering(true)
          locate(undefined, { quick: true })
            .then((p) => { setUser(p); setRecenter((n) => n + 1) })
            .catch((why: LocateError) => setToast(why === 'denied' ? d.errors.recenterDenied : why === 'timeout' ? d.errors.recenterTimeout : d.errors.recenterUnavailable))
            .finally(() => setCentering(false))
        }}
        style={{ bottom: `calc(var(--sheet-h, 0px) + 56px)` }}
        className="absolute right-3 z-10 grid size-12 place-items-center rounded-full bg-paper text-ink shadow-[0_4px_14px_rgba(34,48,59,.28)] transition-[bottom] duration-250 md:!bottom-14"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" fill={following && tracking ? 'currentColor' : 'none'} />
          {centering && <circle cx="12" cy="12" r="8" stroke="var(--color-sun)" strokeWidth="3" strokeDasharray="14 40" className="origin-center animate-spin motion-reduce:animate-none" />}
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          <circle cx="12" cy="12" r="8" />
        </svg>
      </button>
      {toast && (
        <p role="status" style={{ bottom: `calc(var(--sheet-h, 0px) + 172px)` }} className="absolute right-3 z-10 max-w-[280px] rounded-xl bg-paper px-4 py-3 text-sm text-ink shadow-[0_6px_18px_rgba(34,48,59,.25)] md:!bottom-[172px]">
          {toast}
        </p>
      )}

      {!following && (
        <div data-top className="absolute inset-x-3 top-[max(12px,env(safe-area-inset-top))] z-10 mx-auto max-w-[480px] md:left-4 md:mx-0 md:w-[456px]">
          <div className="relative rounded-xl bg-paper px-4 py-1 shadow-[0_6px_18px_rgba(52,73,90,.18)]">
            <PlaceInput
              label={d.from}
              value={from.mine && here ? `${d.myLocation} · ${here}` : from.label}
              placeholder={d.fromPlaceholder}
              lang={lang}
              dot={palette().casing}
              onText={(s) => setFrom({ label: s, p: null })}
              onPick={(pl) => setFrom({ label: pl.name, p: pl.p })}
            />
            <div className="ml-[22px] border-t border-paper-rule" />
            <PlaceInput
              label={d.to}
              value={to.label}
              placeholder={d.toPlaceholder}
              lang={lang}
              dot={palette().sun}
              strong
              onText={(s) => setTo({ label: s, p: null })}
              onPick={(pl) => setTo({ label: pl.name, p: pl.p })}
            />
            <button
              aria-label={d.swap}
              onClick={() => { if (to.p) { setFrom(to); setTo(from.mine ? { label: '', p: null } : from) } }}
              className="absolute top-1/2 right-2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-mute"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3" /></svg>
            </button>
          </div>
          {from.mine === undefined && !from.p && from.label === '' && (
            <button onClick={() => setFrom({ label: d.myLocation, p: null, mine: true })} className="mt-2 h-9 rounded-[10px] bg-paper/90 px-3 text-sm font-semibold text-ink">{d.myLocation}</button>
          )}
        </div>
      )}

      <Sheet
        ref={sheet}
        d={d}
        hasDestination={!!toP && !!fromP}
        timeChoice={timeChoice}
        customTime={customTime}
        mode={mode}
        result={result}
        loading={loading}
        error={error}
        following={following}
        showWinterHint={showWinterHint}
        times={times}
        onPickTime={(at) => { setCustomTime(toLocalInput(new Date(at))); setTimeChoice('custom') }}
        locating={locating && !!from.mine}
        onTime={setTimeChoice}
        onCustomTime={(v) => { setCustomTime(v); setTimeChoice('custom') }}
        onMode={setMode}
        offRoute={offRoute}
        far={far}
        arrived={arrived}
        onReroute={recalculate}
        onCloseArrived={() => setArrived(null)}
        onStart={() => { void askCompass(); setArrived(null); startedAt.current = Date.now(); setTracking(true); setFollowing(true) }}
        onStop={() => setFollowing(false)}
        onTryJuly={() => {
          const dt = new Date(time())
          dt.setMonth(6, 15)
          if (dt.getTime() < Date.now()) dt.setFullYear(dt.getFullYear() + 1)
          setCustomTime(toLocalInput(dt))
          setTimeChoice('custom')
        }}
        onHow={() => openHow(true)}
        onLang={() => setLang(lang === 'es' ? 'en' : 'es')}
      />

      {how && <HowItWorks lang={lang} updated={updated} onClose={() => openHow(false)} />}
    </main>
  )
}
