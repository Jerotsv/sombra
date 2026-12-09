import { forwardRef, useEffect, useRef, useState } from 'react'
import type { Dict } from '../i18n'
import type { RouteResult } from '../lib/engine'
import { WALK_M_PER_MIN } from '../lib/engine'
import type { Mode } from '../lib/route'
import { REROUTE_MAX_M } from '../lib/nav'
import type { TimeOption } from '../lib/engine'
import { bestTime, STEP_MIN } from '../lib/when'

export type TimeChoice = 'now' | 'custom'

interface Props {
  d: Dict
  hasDestination: boolean
  timeChoice: TimeChoice
  customTime: string
  mode: Mode
  result: RouteResult | null
  loading: boolean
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

const minutes = (m: number) => Math.max(1, Math.round(m / WALK_M_PER_MIN))

const Sheet = forwardRef<HTMLElement, Props>(function Sheet(p, ref) {
  const { d, result } = p
  const chip = (on: boolean) =>
    `h-9 shrink-0 rounded-[10px] border-[1.5px] px-3 text-sm whitespace-nowrap transition-colors ${on ? 'border-sun bg-sun font-bold text-slate-deep' : 'border-slate-line font-medium text-on-slate'}`
  const [collapsed, setCollapsed] = useState(false)
  // Si el cálculo tarda (fuera de Madrid se descargan los edificios), se explica por qué.
  const [slow, setSlow] = useState(false)
  const busy = !!p.hasDestination && !p.error && (!p.result || p.loading)
  useEffect(() => {
    setSlow(false)
    if (!busy) return
    const id = setTimeout(() => setSlow(true), 5000)
    return () => clearTimeout(id)
  }, [busy])
  const dragFrom = useRef<number | null>(null)
  const swiped = useRef(false)
  const sunMin = result ? Math.round(((100 - result.shortShadePct) / 100) * result.shortLength / WALK_M_PER_MIN - ((100 - result.shadePct) / 100) * result.length / WALK_M_PER_MIN) : 0

  return (
    <section ref={ref} aria-label={d.title} className="absolute inset-x-0 bottom-0 z-10 mx-auto flex max-w-[480px] flex-col gap-3 rounded-t-[22px] bg-slate px-5 pt-3 pb-[max(18px,env(safe-area-inset-bottom))] text-on-slate shadow-[0_-8px_24px_rgba(0,0,0,.18)] md:bottom-4 md:left-4 md:mx-0 md:rounded-[22px]">
      {/* La raya: tocarla o deslizarla pliega el panel para ver el mapa entero. */}
      <button
        aria-expanded={!collapsed}
        aria-label={collapsed ? d.expand : d.collapse}
        onPointerDown={(e) => { dragFrom.current = e.clientY }}
        onPointerUp={(e) => {
          const dy = dragFrom.current === null ? 0 : e.clientY - dragFrom.current
          dragFrom.current = null
          swiped.current = Math.abs(dy) > 24
          if (dy > 24) setCollapsed(true)
          else if (dy < -24) setCollapsed(false)
        }}
        onClick={() => {
          // Después de deslizar llega también un «click»: no debe deshacer el gesto.
          if (swiped.current) swiped.current = false
          else setCollapsed((c) => !c)
        }}
        className="-mx-5 -mt-3 flex touch-none flex-col items-center gap-2 px-5 pt-3 pb-1"
      >
        <span aria-hidden="true" className="h-1 w-10 rounded-full bg-slate-line" />
        {collapsed && (
          <span className="self-stretch py-1 text-left text-[17px] font-semibold text-on-slate">
            {p.following && p.far ? d.farFromRoute(d.away(p.far)) : p.following && p.offRoute ? d.offRoute : result && p.hasDestination ? d.summary(result.shadePct, d.minutes(minutes(result.length))) : p.following ? d.following : d.emptyTitle}
          </span>
        )}
      </button>

      {collapsed ? null : p.arrived && !p.following ? (
        <div role="status" className="flex flex-col gap-3">
          <p className="text-2xl font-bold">{d.arrived}</p>
          <p className="text-[15px] text-mist">{d.arrivedText(p.arrived.pct, d.minutes(p.arrived.minutes))}</p>
          <button onClick={p.onCloseArrived} className="h-13 rounded-xl bg-sun text-[17px] font-bold text-slate-deep">{d.close}</button>
        </div>
      ) : p.following ? (
        <>
          {p.far ? (
            <div role="status" className="flex flex-col gap-2 rounded-xl bg-slate-deep px-4 py-3">
              <p className="text-[15px] font-semibold text-on-slate">{d.farFromRoute(d.away(p.far))}</p>
              <p className="text-sm text-mist">{d.farHint}</p>
              {p.far <= REROUTE_MAX_M && <button onClick={p.onReroute} disabled={p.loading} className="self-start rounded-lg bg-sun px-3 py-2 text-sm font-bold text-slate-deep disabled:opacity-60">{p.loading ? d.calculating : d.reroute}</button>}
            </div>
          ) : p.offRoute ? (
            <div role="alert" className="flex items-center justify-between gap-3 rounded-xl bg-slate-deep px-4 py-3">
              <p className="text-[15px] font-semibold text-on-slate">{d.offRoute}</p>
              <button onClick={p.onReroute} disabled={p.loading} className="shrink-0 rounded-lg bg-sun px-3 py-2 text-sm font-bold text-slate-deep disabled:opacity-60">{p.loading ? d.calculating : d.reroute}</button>
            </div>
          ) : (
            <p className="text-[15px] text-mist">{d.following}</p>
          )}
          {result && <p className="text-3xl font-bold tracking-tight">{result.shadePct} % <span className="text-base font-medium text-mist">{d.shadeOfWay}</span></p>}
          <button onClick={p.onStop} className="h-13 rounded-xl bg-sun text-[17px] font-bold text-slate-deep">{d.stop}</button>
        </>
      ) : (
        <>
          <div className="-mx-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]">
            <button className={chip(p.timeChoice === 'now')} onClick={() => p.onTime('now')}>{d.now}</button>
            <label className={`${chip(p.timeChoice === 'custom')} relative flex items-center`}>
              <span className="sr-only">{d.pickTime}</span>
              <input
                type="datetime-local"
                value={p.customTime}
                onChange={(e) => p.onCustomTime(e.target.value)}
                className="w-[150px] bg-transparent text-sm [color-scheme:dark] focus:outline-none"
              />
            </label>
          </div>

          <div role="group" aria-label={d.modeGroup} className="flex rounded-[10px] bg-slate-deep p-1">
            {(['short', 'balanced', 'max'] as Mode[]).map((m) => (
              <button
                key={m}
                aria-pressed={p.mode === m}
                onClick={() => p.onMode(m)}
                className={`h-10 flex-1 rounded-md text-[13px] transition-colors ${p.mode === m ? 'bg-slate-soft font-bold text-on-slate' : 'font-medium text-mist'}`}
              >
                {d.modes[m]}
              </button>
            ))}
          </div>

          {p.error ? (
            <p role="alert" className="py-2 text-[15px] text-on-slate">{p.error}</p>
          ) : p.locating && !p.hasDestination ? (
            <p aria-live="polite" className="flex items-center gap-3 py-4 text-[15px] text-mist">
              <span className="size-4 animate-spin rounded-full border-2 border-sun border-t-transparent motion-reduce:animate-none" />
              {d.locating}
            </p>
          ) : !p.hasDestination ? (
            <div className="py-2">
              {/* Bienvenida: el único momento en que hace falta presentarse. Desaparece al elegir destino. */}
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
          ) : !result || p.loading ? (
            <p aria-live="polite" className="flex items-center gap-3 py-4 text-[15px] text-mist">
              <span className="size-4 animate-spin rounded-full border-2 border-sun border-t-transparent motion-reduce:animate-none" />
              {slow ? d.calculatingSlow : d.calculating}
            </p>
          ) : (
            <>
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-[38px] leading-none font-bold tracking-tight">{result.shadePct} %</p>
                  <p className="mt-1 text-sm text-mist">{d.shadeOfWay}</p>
                </div>
                <div className="text-right">
                  <p className="text-[22px] leading-tight font-semibold">{d.minutes(minutes(result.length))}</p>
                  <p className="mt-1 text-sm text-mist">{d.km(result.length / 1000)}</p>
                </div>
              </div>
              {!result.sunUp ? (
                <p className="text-sm text-mist">{d.night}</p>
              ) : (
                <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1.5 text-[13px]">
                  <span>{d.thisRoute}</span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-slate-deep"><span className="block h-full bg-sun" style={{ width: `${result.shadePct}%` }} /></span>
                  <span>{d.extra(minutes(result.length) - minutes(result.shortLength))}</span>
                  <span className="text-mist">{d.shortest}</span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-slate-deep"><span className="block h-full bg-[#8A9BA8]" style={{ width: `${result.shortShadePct}%` }} /></span>
                  <span className="text-mist">{result.shortShadePct} %{sunMin > 0 ? ` · ${d.lessSun(sunMin)}` : ''}</span>
                </div>
              )}
              {result.sunUp && p.times && p.times.length > 0 && (
                <WhenToLeave d={d} current={result.shadePct} times={p.times} onPick={(t) => p.onPickTime?.(t)} />
              )}
              {result.fountains.length > 0 && (
                <p className="flex items-center gap-2 text-[13px] text-mist">
                  <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-[#6FA8D6] ring-1 ring-on-slate/70" />
                  {d.fountains(result.fountains.length)}
                </p>
              )}
              {p.showWinterHint && (
                <p className="text-[13px] text-mist">
                  {d.winterHint}{' '}
                  <button onClick={p.onTryJuly} className="font-semibold text-sun underline underline-offset-2">{d.tryJuly}</button>
                </p>
              )}
              <button onClick={p.onStart} className="h-13 rounded-xl bg-sun text-[17px] font-bold text-slate-deep">{d.start}</button>
            </>
          )}
        </>
      )}

      {!collapsed && <div className="flex items-center justify-between gap-3 text-[13px] text-mist">
        <span className="flex min-w-0 items-center gap-1.5">
          {result && <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${result.quality === 'full' ? 'bg-sun' : 'bg-mist'}`} />}
          {result && <span className="truncate">{d.quality[result.quality]}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-4 whitespace-nowrap">
          {!p.following && <button onClick={p.onLang} lang={d.langSwitch === 'English' ? 'en' : 'es'} className="font-semibold text-on-slate">{d.langSwitch}</button>}
          <a href="#como-funciona" onClick={(e) => { e.preventDefault(); p.onHow() }} className="font-semibold text-on-slate">{d.how}</a>
        </span>
      </div>}
    </section>
  )
})

export default Sheet

/**
 * «¿A qué hora salgo?»: si salir más tarde da claramente más sombra, lo sugiere en una línea.
 * «Ver otras horas» abre las barras: cada media hora, tocas una y se calcula la ruta a esa hora.
 */
function WhenToLeave({ d, current, times, onPick }: { d: Dict; current: number; times: TimeOption[]; onPick: (t: number) => void }) {
  const [open, setOpen] = useState(false)
  const best = bestTime(current, times)
  const day = times.filter((o) => o.sunUp)
  // La hora elegida: media hora antes de la primera que se prueba.
  const start = times[0].time - STEP_MIN * 60000
  return (
    <div className="flex flex-col gap-2">
      {best && (
        <div className="rounded-xl border border-slate-line px-3.5 py-3">
          <p className="text-[15px]">{d.whenSuggest(d.clock(best.time), best.shadePct)}</p>
          <button onClick={() => onPick(best.time)} className="mt-1.5 text-[15px] font-bold text-sun">{d.leaveAt(d.clock(best.time))}</button>
        </div>
      )}
      {day.length > 0 && (
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="self-start text-[13px] text-mist underline underline-offset-4">
          {open ? d.hideTimes : d.otherTimes}
        </button>
      )}
      {open && (
        <div role="group" aria-label={d.shadeByTime} className="flex items-end gap-1.5">
          <TimeBar label={d.clock(start)} pct={current} kind="current" aria={d.timeBar(d.clock(start), current)} />
          {day.map((o) => (
            <TimeBar key={o.time} label={d.clock(o.time)} pct={o.shadePct} kind={best && o.time === best.time ? 'best' : 'other'} aria={d.timeBar(d.clock(o.time), o.shadePct)} onClick={() => onPick(o.time)} />
          ))}
        </div>
      )}
    </div>
  )
}

function TimeBar({ label, pct, kind, aria, onClick }: { label: string; pct: number; kind: 'current' | 'best' | 'other'; aria: string; onClick?: () => void }) {
  const color = kind === 'current' ? 'bg-sun' : kind === 'best' ? 'bg-on-slate' : 'bg-slate-soft'
  return (
    <button onClick={onClick} disabled={!onClick} aria-label={aria} aria-current={kind === 'current' ? 'true' : undefined} className="flex flex-1 flex-col items-center gap-1 disabled:cursor-default">
      <span className="text-[11px] text-mist">{pct} %</span>
      <span className="flex h-16 w-full items-end"><span className={`block w-full rounded-t-[3px] ${color}`} style={{ height: `${Math.max(4, pct)}%` }} /></span>
      <span className="text-[11px] text-mist">{label}</span>
    </button>
  )
}
