import { useEffect, useId, useRef, useState } from 'react'
import { searchPlaces, type Place } from '../lib/geocode'
import { t, type Lang } from '../i18n'

interface Props {
  label: string
  value: string
  placeholder: string
  lang: Lang
  dot: string
  strong?: boolean
  onText: (s: string) => void
  onPick: (p: Place) => void
  onFocus?: () => void
}

/** Campo de búsqueda con sugerencias. Espera a que se deje de escribir para no saturar el servicio y dice siempre qué está pasando. */
export default function PlaceInput({ label, value, placeholder, lang, dot, strong, onText, onPick, onFocus }: Props) {
  const id = useId()
  const [items, setItems] = useState<Place[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [status, setStatus] = useState<'idle' | 'searching' | 'empty' | 'error'>('idle')
  const d = t[lang]
  const typed = useRef(false)
  // Las sugerencias solo se abren mientras se está en el campo (llegan tarde y no deben tapar otra cosa).
  const focused = useRef(false)

  useEffect(() => {
    if (!typed.current) return
    if (value.trim().length < 3) { setStatus('idle'); setOpen(false); return }
    const ctl = new AbortController()
    const h = setTimeout(() => {
      setStatus('searching')
      searchPlaces(value, lang, undefined, ctl.signal)
        .then((r) => { setItems(r); setOpen(r.length > 0 && focused.current); setActive(-1); setStatus(r.length || !focused.current ? 'idle' : 'empty') })
        .catch(() => { if (!ctl.signal.aborted) { setOpen(false); setStatus(focused.current ? 'error' : 'idle') } })
    }, 450)
    return () => { clearTimeout(h); ctl.abort() }
  }, [value, lang])

  const pick = (p: Place) => { typed.current = false; setOpen(false); setStatus('idle'); onPick(p) }

  return (
    <div className="relative">
      <label htmlFor={id} className="flex h-11 items-center gap-3">
        <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: dot }} />
        <span className="sr-only">{label}</span>
        <input
          id={id}
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
          onFocus={(e) => { focused.current = true; e.currentTarget.select(); onFocus?.() }}
          onChange={(e) => { typed.current = true; onText(e.target.value) }}
          onBlur={() => { focused.current = false; setTimeout(() => { setOpen(false); setStatus('idle') }, 150) }}
          onKeyDown={(e) => {
            if (!open) return
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)) }
            else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(items[active]) }
            else if (e.key === 'Escape') setOpen(false)
          }}
          className={`w-full min-w-0 bg-transparent text-base text-ink placeholder:text-mute focus:outline-none ${strong ? 'font-semibold' : ''}`}
        />
      </label>
      {!open && status !== 'idle' && (
        <p role="status" className="absolute top-full right-0 left-0 z-20 mt-1 flex items-center gap-3 rounded-xl bg-paper px-4 py-3 text-[15px] text-mute shadow-[0_10px_30px_rgba(34,48,59,.25)]">
          {status === 'searching' && <span aria-hidden="true" className="size-4 shrink-0 animate-spin rounded-full border-2 border-sun border-t-transparent motion-reduce:animate-none" />}
          {status === 'searching' ? d.searching : status === 'empty' ? d.noResults(value.trim()) : d.searchDown}
        </p>
      )}
      {open && (
        <ul id={`${id}-list`} role="listbox" className="absolute top-full right-0 left-0 z-20 mt-1 overflow-hidden rounded-xl bg-paper shadow-[0_10px_30px_rgba(34,48,59,.25)]">
          {items.map((p, i) => (
            <li
              key={`${p.p.join()}-${i}`}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); pick(p) }}
              className={`cursor-pointer px-4 py-2.5 ${i === active ? 'bg-block' : ''}`}
            >
              <span className="block text-[15px] font-semibold text-ink">{p.name}</span>
              {p.detail && <span className="block text-[13px] text-mute">{p.detail}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
