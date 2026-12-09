import PlaceInput from './PlaceInput'
import { palette } from './MapView'
import type { Dict, Lang } from '../i18n'
import type { Place } from '../lib/geocode'
import type { LngLat } from '../lib/geo'

/** Origen o destino. `mine`: «Mi ubicación»; `p` vacío mientras se escribe. */
export interface Point { label: string; p: LngLat | null; mine?: boolean }

interface Props {
  d: Dict
  lang: Lang
  from: Point
  to: Point
  /** Dirección de «Mi ubicación», para que se vea dónde es. */
  here: string | null
  onFrom: (p: Point) => void
  onTo: (p: Point) => void
  onSwap: () => void
  onMyLocation: () => void
}

const picked = (pl: Place): Point => ({ label: pl.name, p: pl.p })

/** Arriba: origen y destino, intercambiar, y volver a «Mi ubicación» si se ha borrado. */
export default function SearchBar({ d, lang, from, to, here, onFrom, onTo, onSwap, onMyLocation }: Props) {
  const c = palette()
  return (
    <div data-top className="absolute inset-x-3 top-[max(12px,env(safe-area-inset-top))] z-10 mx-auto max-w-[480px] md:left-4 md:mx-0 md:w-[456px]">
      <div className="relative rounded-xl bg-paper px-4 py-1 shadow-[0_6px_18px_rgba(52,73,90,.18)]">
        <PlaceInput
          label={d.from}
          value={from.mine && here ? `${d.myLocation} · ${here}` : from.label}
          placeholder={d.fromPlaceholder}
          lang={lang}
          dot={c.casing}
          onText={(s) => onFrom({ label: s, p: null })}
          onPick={(pl) => onFrom(picked(pl))}
        />
        <div className="ml-[22px] border-t border-paper-rule" />
        <PlaceInput
          label={d.to}
          value={to.label}
          placeholder={d.toPlaceholder}
          lang={lang}
          dot={c.sun}
          strong
          onText={(s) => onTo({ label: s, p: null })}
          onPick={(pl) => onTo(picked(pl))}
        />
        <button aria-label={d.swap} onClick={onSwap} className="absolute top-1/2 right-2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-mute">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3" /></svg>
        </button>
      </div>
      {!from.mine && !from.p && from.label === '' && (
        <button onClick={onMyLocation} className="mt-2 h-11 rounded-[10px] bg-paper/90 px-3 text-sm font-semibold text-ink">{d.myLocation}</button>
      )}
    </div>
  )
}
