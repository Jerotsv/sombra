import { forwardRef, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Dict } from '../i18n'
import { WALK_M_PER_MIN, type RouteResult, type TimeOption } from '../lib/engine'
import type { Mode } from '../lib/route'
import { REROUTE_MAX_M } from '../lib/nav'
import type { TimeChoice } from '../hooks/useDepartureTime'
import WhenToLeave from './WhenToLeave'
import { PrimaryButton, SmallButton, Spinner } from './ui'

export type { TimeChoice }

interface Props {
  d: Dict
  hasDestination: boolean
  timeChoice: TimeChoice
  customTime: string
  /** Zona horaria de la ruta: las horas se enseñan en ella. */
  zone?: string
  /** «Hora de Madrid»: solo si el móvil está en otra zona horaria. */
  zoneHint?: string | null
  mode: Mode
  result: RouteResult | null
  loading: boolean
  /** Texto del error, ya traducido. */
  error: string | null
  following: boolean
  showWinterHint: boolean
  /** Buscando la ubicación del usuario. */
  locating?: boolean
  onTime: (c: TimeChoice) => void
  onCustomTime: (v: string) => void
  onMode: (m: Mode) => void
  onStart: () => void
  onStop: () => void
  onTryJuly: () => void
  onHow: () => void
  onLang: () => void
  /** Durante la ruta: te has salido del camino. */
  offRoute?: boolean
  /** Lejos de la ruta: a cuántos metros. */
  far?: number | null
  /** Al llegar: resumen de la ruta. */
  arrived?: { pct: number; minutes: number } | null
  onReroute?: () => void
  /** La misma ruta saliendo más tarde (se van añadiendo según se calculan). */
  times?: TimeOption[] | null
  onPickTime?: (time: number) => void
  onCloseArrived?: () => void
}

/** Lo que el panel enseña: depende solo de los datos (sin efectos), así se prueba y no se contradice. */
export type SheetState =
  | { view: 'arrived'; pct: number; minutes: number }
  | { view: 'nav'; far: number | null; offRoute: boolean }
  | { view: 'error'; text: string }
  | { view: 'locating' }
  | { view: 'empty' }
  | { view: 'busy' }
  | { view: 'result'; result: RouteResult }

export function sheetState(p: Pick<Props, 'arrived' | 'following' | 'far' | 'offRoute' | 'error' | 'locating' | 'hasDestination' | 'result' | 'loading'>): SheetState {
  if (p.arrived && !p.following) return { view: 'arrived', ...p.arrived }
  if (p.following) return { view: 'nav', far: p.far ?? null, offRoute: !!p.offRoute }
  if (p.error) return { view: 'error', text: p.error }
  if (p.locating && !p.hasDestination) return { view: 'locating' }
  if (!p.hasDestination) return { view: 'empty' }
  if (!p.result || p.loading) return { view: 'busy' }
  return { view: 'result', result: p.result }
}

export const walkMinutes = (m: number) => Math.max(1, Math.round(m / WALK_M_PER_MIN))

/** La línea del panel plegado. */
export function summaryLine(d: Dict, s: SheetState, slow = false): string {
  switch (s.view) {
    case 'arrived': return d.arrived
    case 'nav': return s.far !== null ? d.farFromRoute(d.away(s.far)) : s.offRoute ? d.offRoute : d.following
    case 'error': return s.text
    case 'locating': return d.locating
    case 'empty': return d.emptyTitle
    case 'busy': return slow ? d.calculatingSlow : d.calculating
    case 'result': return d.summary(s.result.shadePct, d.minutes(walkMinutes(s.result.length)))
  }
}

/** Lo que se anuncia a los lectores de pantalla (los errores ya se anuncian como alerta). */
export function announcement(d: Dict, s: SheetState, slow = false): string {
  if (s.view === 'arrived') return `${d.arrived}. ${d.arrivedText(s.pct, d.minutes(s.minutes))}`
  // Los errores y «te has salido» son alertas visibles: se anuncian solos, y no se repiten aquí.
  if (s.view === 'error' || s.view === 'empty' || (s.view === 'nav' && s.offRoute && s.far === null)) return ''
  return summaryLine(d, s, slow)
}

/** Tras escribir en el campo de fecha, espera este tiempo (ms) antes de recalcular: no calcula a cada tecla. */
export const TIME_INPUT_WAIT_MS = 400
const SWIPE_PX = 24

const Sheet = forwardRef<HTMLElement, Props>(function Sheet(p, ref) {
  const { d, result } = p
  const [collapsed, setCollapsed] = useState(false)
  const state = sheetState(p)
  // Si el cálculo tarda (fuera de Madrid se descargan los edificios), se explica por qué.
  const [slow, setSlow] = useState(false)
  const busy = state.view === 'busy'
  useEffect(() => {
    setSlow(false)
    if (!busy) return
    const id = setTimeout(() => setSlow(true), 5000)
    return () => clearTimeout(id)
  }, [busy])

  // Al cambiar de vista (empezar, terminar, llegar), el foco no se pierde: va al botón principal.
  const primary = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const kind = state.view === 'arrived' || state.view === 'nav' ? state.view : 'plan'
  const lastKind = useRef(kind)
  useEffect(() => {
    if (lastKind.current === kind) return
    lastKind.current = kind
    const a = document.activeElement
    if (!a || a === document.body || !a.isConnected) (primary.current ?? panel.current)?.focus()
  }, [kind])

  const dragFrom = useRef<number | null>(null)
  const swiped = useRef(false)

  return (
    <section ref={ref} aria-label={d.title} className="absolute inset-x-0 bottom-0 z-10 mx-auto flex max-w-[480px] flex-col gap-3 rounded-t-[22px] bg-slate px-5 pt-3 pb-[max(18px,env(safe-area-inset-bottom))] text-on-slate shadow-[0_-8px_24px_rgba(0,0,0,.18)] md:bottom-4 md:left-4 md:mx-0 md:rounded-[22px]">
      {/* Una sola zona de avisos, siempre presente: los lectores de pantalla oyen cada cambio una vez. */}
      <p role="status" className="sr-only">{announcement(d, state, slow)}</p>

      {/* La raya: tocarla o deslizarla pliega el panel para ver el mapa entero. */}
      <button
        aria-expanded={!collapsed}
        aria-label={collapsed ? d.expand : d.collapse}
        onPointerDown={(e) => {
          dragFrom.current = e.clientY
          // El gesto sigue llegando aunque el dedo salga de la raya.
          try { e.currentTarget.setPointerCapture?.(e.pointerId) } catch { /* sin puntero real (tests) */ }
        }}
        onPointerUp={(e) => {
          const dy = dragFrom.current === null ? 0 : e.clientY - dragFrom.current
          dragFrom.current = null
          swiped.current = Math.abs(dy) > SWIPE_PX
          if (dy > SWIPE_PX) setCollapsed(true)
          else if (dy < -SWIPE_PX) setCollapsed(false)
        }}
        onPointerCancel={() => { dragFrom.current = null }}
        onClick={() => {
          // Después de deslizar llega también un «click»: no debe deshacer el gesto.
          if (swiped.current) swiped.current = false
          else setCollapsed((c) => !c)
        }}
        className="-mx-5 -mt-3 flex min-h-11 touch-none flex-col items-center gap-2 px-5 pt-3 pb-1"
      >
        <span aria-hidden="true" className="h-1 w-10 rounded-full bg-slate-line" />
        {collapsed && <span className="self-stretch py-1 text-left text-[17px] font-semibold text-on-slate">{summaryLine(d, state, slow)}</span>}
      </button>

      {!collapsed && (
        <div ref={panel} tabIndex={-1} className="flex flex-col gap-3 focus:outline-none">
          {state.view === 'arrived' ? (
            <>
              <p className="text-2xl font-bold">{d.arrived}</p>
              <p className="text-[15px] text-mist">{d.arrivedText(state.pct, d.minutes(state.minutes))}</p>
              <PrimaryButton ref={primary} onClick={p.onCloseArrived}>{d.close}</PrimaryButton>
            </>
          ) : state.view === 'nav' ? (
            <NavPanel d={d} state={state} error={p.error} loading={p.loading} result={result} onReroute={p.onReroute}>
              <PrimaryButton ref={primary} onClick={p.onStop}>{d.stop}</PrimaryButton>
            </NavPanel>
          ) : (
            <>
              <TimeChips d={d} choice={p.timeChoice} value={p.customTime} hint={p.zoneHint ?? null} onTime={p.onTime} onCustomTime={p.onCustomTime} />
              <ModePicker d={d} mode={p.mode} onMode={p.onMode} />
              {state.view === 'error' ? (
                <p role="alert" className="py-2 text-[15px] text-on-slate">{state.text}</p>
              ) : state.view === 'locating' || state.view === 'busy' ? (
                <p className="flex items-center gap-3 py-4 text-[15px] text-mist"><Spinner />{summaryLine(d, state, slow)}</p>
              ) : state.view === 'empty' ? (
                <Welcome d={d} />
              ) : (
                <RouteSummary d={d} result={state.result} times={p.times} zone={p.zone} showWinterHint={p.showWinterHint} onPickTime={p.onPickTime} onTryJuly={p.onTryJuly}>
                  <PrimaryButton ref={primary} onClick={p.onStart}>{d.start}</PrimaryButton>
                </RouteSummary>
              )}
            </>
          )}

          <div className="flex items-center justify-between gap-3 text-[13px] text-mist">
            <span className="flex min-w-0 items-center gap-1.5">
              {result && <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${result.quality === 'full' ? 'bg-sun' : 'bg-mist'}`} />}
              {result && <span className="truncate">{d.quality[result.quality]}</span>}
            </span>
            <span className="flex shrink-0 items-center gap-4 whitespace-nowrap">
              {!p.following && <button onClick={p.onLang} lang={d.langSwitch === 'English' ? 'en' : 'es'} className="min-h-11 font-semibold text-on-slate">{d.langSwitch}</button>}
              <a href="#como-funciona" onClick={(e) => { e.preventDefault(); p.onHow() }} className="inline-flex min-h-11 items-center font-semibold text-on-slate">{d.how}</a>
            </span>
          </div>
        </div>
      )}
    </section>
  )
})

export default Sheet

const chip = (on: boolean) =>
  `h-11 shrink-0 rounded-[10px] border-[1.5px] px-3 text-sm whitespace-nowrap transition-colors ${on ? 'border-sun bg-sun font-bold text-slate-deep' : 'border-slate-line font-medium text-on-slate'}`

/**
 * «Ahora» o una fecha y hora. El campo de fecha espera a que se deje de escribir para recalcular;
 * al salir del campo, se aplica ya.
 */
function TimeChips({ d, choice, value, hint, onTime, onCustomTime }: { d: Dict; choice: TimeChoice; value: string; hint: string | null; onTime: (c: TimeChoice) => void; onCustomTime: (v: string) => void }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null)
  const commit = (v: string) => { if (pending.current) clearTimeout(pending.current); pending.current = null; if (v && v !== value) onCustomTime(v) }
  useEffect(() => () => { if (pending.current) clearTimeout(pending.current) }, [])
  return (
    <div className="-mx-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]">
      <button className={chip(choice === 'now')} aria-pressed={choice === 'now'} onClick={() => onTime('now')}>{d.now}</button>
      <label className={`${chip(choice === 'custom')} relative flex items-center`}>
        <span className="sr-only">{d.pickTime}</span>
        <input
          type="datetime-local"
          value={draft}
          onChange={(e) => {
            const v = e.target.value
            setDraft(v)
            if (pending.current) clearTimeout(pending.current)
            pending.current = setTimeout(() => commit(v), TIME_INPUT_WAIT_MS)
          }}
          onBlur={() => { if (pending.current) commit(draft) }}
          aria-describedby={hint ? 'zone-hint' : undefined}
          className="w-[150px] bg-transparent text-sm [color-scheme:dark] focus:outline-none"
        />
      </label>
      {/* Solo si el móvil está en otra zona horaria: la hora es la del sitio de la ruta. */}
      {hint && <span id="zone-hint" className="shrink-0 self-center text-[13px] whitespace-nowrap text-mist">{hint}</span>}
    </div>
  )
}

function ModePicker({ d, mode, onMode }: { d: Dict; mode: Mode; onMode: (m: Mode) => void }) {
  return (
    <div role="group" aria-label={d.modeGroup} className="flex rounded-[10px] bg-slate-deep p-1">
      {(['short', 'balanced', 'max'] as Mode[]).map((m) => (
        <button
          key={m}
          aria-pressed={mode === m}
          onClick={() => onMode(m)}
          // El elegido lleva borde de sol: el fondo solo no tenía contraste suficiente con el de al lado.
          className={`h-11 flex-1 rounded-md border-[1.5px] text-[13px] transition-colors ${mode === m ? 'border-sun bg-slate-soft font-bold text-on-slate' : 'border-transparent font-medium text-mist'}`}
        >
          {d.modes[m]}
        </button>
      ))}
    </div>
  )
}

/** Bienvenida: el único momento en que hace falta presentarse. Desaparece al elegir destino. */
function Welcome({ d }: { d: Dict }) {
  return (
    <div className="py-2">
      <div className="mb-4 flex items-center gap-3">
        <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={44} height={44} className="size-11 shrink-0 rounded-[12px] ring-1 ring-slate-line" />
        <p className="leading-tight">
          <span className="block text-[17px] font-bold">{d.title}</span>
          <span className="block text-sm text-mist">{d.subtitle}</span>
        </p>
      </div>
      <p className="text-xl font-bold">{d.emptyTitle}</p>
      <p className="mt-1 text-[15px] text-mist">{d.emptyText}</p>
    </div>
  )
}

interface SummaryProps { d: Dict; result: RouteResult; times?: TimeOption[] | null; zone?: string; showWinterHint: boolean; onPickTime?: (t: number) => void; onTryJuly: () => void; children: ReactNode }

/** La ruta calculada: sombra, tiempo, comparación con la más corta, hora de salida, fuentes y «Empezar». */
function RouteSummary({ d, result, times, zone, showWinterHint, onPickTime, onTryJuly, children }: SummaryProps) {
  // Minutos al sol que te ahorras frente a la más corta.
  const sunMin = Math.round(((100 - result.shortShadePct) / 100) * result.shortLength / WALK_M_PER_MIN - ((100 - result.shadePct) / 100) * result.length / WALK_M_PER_MIN)
  return (
    <>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[38px] leading-none font-bold tracking-tight">{d.pct(result.shadePct)}</p>
          <p className="mt-1 text-sm text-mist">{d.shadeOfWay}</p>
        </div>
        <div className="text-right">
          <p className="text-[22px] leading-tight font-semibold">{d.minutes(walkMinutes(result.length))}</p>
          <p className="mt-1 text-sm text-mist">{d.km(result.length / 1000)}</p>
        </div>
      </div>
      {!result.sunUp ? (
        <p className="text-sm text-mist">{d.night}</p>
      ) : (
        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1.5 text-[13px]">
          <span>{d.thisRoute}</span>
          <span className="h-1.5 overflow-hidden rounded-full bg-slate-deep"><span className="block h-full bg-sun" style={{ width: `${result.shadePct}%` }} /></span>
          <span>{d.extra(walkMinutes(result.length) - walkMinutes(result.shortLength))}</span>
          <span className="text-mist">{d.shortest}</span>
          <span className="h-1.5 overflow-hidden rounded-full bg-slate-deep"><span className="block h-full bg-[#8A9BA8]" style={{ width: `${result.shortShadePct}%` }} /></span>
          <span className="text-mist">{d.pct(result.shortShadePct)}{sunMin > 0 ? ` · ${d.lessSun(sunMin)}` : ''}</span>
        </div>
      )}
      {result.sunUp && times && times.length > 0 && (
        <WhenToLeave d={d} current={result.shadePct} times={times} zone={zone} onPick={(t) => onPickTime?.(t)} />
      )}
      {result.fountains.length > 0 && (
        <p className="flex items-center gap-2 text-[13px] text-mist">
          <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-[#6FA8D6] ring-1 ring-on-slate/70" />
          {d.fountains(result.fountains.length)}
        </p>
      )}
      {showWinterHint && (
        <p className="text-[13px] text-mist">
          {d.winterHint}{' '}
          <button onClick={onTryJuly} className="min-h-11 font-semibold text-sun underline underline-offset-2">{d.tryJuly}</button>
        </p>
      )}
      {children}
    </>
  )
}

interface NavProps { d: Dict; state: Extract<SheetState, { view: 'nav' }>; error: string | null; loading: boolean; result: RouteResult | null; onReroute?: () => void; children: ReactNode }

/** Durante la ruta: lejos, fuera del camino o siguiendo; el % de sombra y «Terminar». */
function NavPanel({ d, state, error, loading, result, onReroute, children }: NavProps) {
  const reroute = <SmallButton onClick={onReroute} disabled={loading}>{loading ? d.calculating : d.reroute}</SmallButton>
  return (
    <>
      {state.far !== null ? (
        <div className="flex flex-col gap-2 rounded-xl bg-slate-deep px-4 py-3">
          <p className="text-[15px] font-semibold text-on-slate">{d.farFromRoute(d.away(state.far))}</p>
          <p className="text-sm text-mist">{d.farHint}</p>
          {state.far <= REROUTE_MAX_M && <span className="self-start">{reroute}</span>}
        </div>
      ) : state.offRoute ? (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl bg-slate-deep px-4 py-3">
          <p className="text-[15px] font-semibold text-on-slate">{d.offRoute}</p>
          {reroute}
        </div>
      ) : (
        <p className="text-[15px] text-mist">{d.following}</p>
      )}
      {/* Si recalcular falla, se sigue con la ruta de antes y se dice por qué. */}
      {error && <p role="alert" className="text-[15px] text-on-slate">{error}</p>}
      {result && <p className="text-3xl font-bold tracking-tight">{d.pct(result.shadePct)} <span className="text-base font-medium text-mist">{d.shadeOfWay}</span></p>}
      {children}
    </>
  )
}
