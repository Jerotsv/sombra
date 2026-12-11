import { useState } from 'react'
import type { Dict } from '../i18n'
import type { TimeOption } from '../lib/engine'
import { bestTime, STEP_MIN } from '../lib/when'

/**
 * «¿A qué hora salgo?»: si salir más tarde da claramente más sombra, lo sugiere en una línea.
 * «Ver otras horas» abre las barras: cada media hora, tocas una y se calcula la ruta a esa hora.
 */
export default function WhenToLeave({ d, current, times, zone, onPick }: { d: Dict; current: number; times: TimeOption[]; zone?: string; onPick: (t: number) => void }) {
  const [open, setOpen] = useState(false)
  const best = bestTime(current, times)
  const day = times.filter((o) => o.sunUp)
  // La hora elegida: media hora antes de la primera que se prueba.
  const start = times[0].time - STEP_MIN * 60000
  return (
    <div className="flex flex-col gap-2">
      {best && (
        <div className="rounded-xl border border-slate-line px-3.5 py-3">
          <p className="text-[15px]">{d.whenSuggest(d.clock(best.time, zone), best.shadePct)}</p>
          <button onClick={() => onPick(best.time)} className="min-h-11 text-[15px] font-bold text-sun">{d.leaveAt(d.clock(best.time, zone))}</button>
        </div>
      )}
      {day.length > 0 && (
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="min-h-11 self-start text-[13px] text-mist underline underline-offset-4">
          {open ? d.hideTimes : d.otherTimes}
        </button>
      )}
      {open && (
        <div role="group" aria-label={d.shadeByTime} className="flex items-end gap-1.5">
          <TimeBar d={d} label={d.clock(start, zone)} pct={current} kind="current" aria={d.timeBar(d.clock(start, zone), current)} />
          {day.map((o) => (
            <TimeBar key={o.time} d={d} label={d.clock(o.time, zone)} pct={o.shadePct} kind={best && o.time === best.time ? 'best' : 'other'} aria={d.timeBar(d.clock(o.time, zone), o.shadePct)} onClick={() => onPick(o.time)} />
          ))}
        </div>
      )}
    </div>
  )
}

// Colores de las barras sobre el fondo pizarra, con contraste suficiente (WCAG 1.4.11, 3:1).
const BAR = { current: 'bg-sun', best: 'bg-on-slate', other: 'bg-[#8A9BA8]' }

function TimeBar({ d, label, pct, kind, aria, onClick }: { d: Dict; label: string; pct: number; kind: keyof typeof BAR; aria: string; onClick?: () => void }) {
  return (
    <button onClick={onClick} disabled={!onClick} aria-label={aria} aria-current={kind === 'current' ? 'true' : undefined} className="flex min-h-11 flex-1 flex-col items-center gap-1 disabled:cursor-default">
      <span className="text-[11px] text-mist">{d.pct(pct)}</span>
      <span className="flex h-16 w-full items-end"><span className={`block w-full rounded-t-[3px] ${BAR[kind]}`} style={{ height: `${Math.max(4, pct)}%` }} /></span>
      <span className="text-[11px] text-mist">{label}</span>
    </button>
  )
}
