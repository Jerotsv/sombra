import type { Dict } from '../i18n'

interface Props {
  d: Dict
  threeD: boolean
  onThreeD: () => void
  /** Buscando tu ubicación tras pulsar «Centrar». */
  centering: boolean
  /** El mapa te está siguiendo (el punto del botón se rellena). */
  tracking: boolean
  onRecenter: () => void
  /** Aviso pequeño junto al botón de centrar: no sustituye al resultado de la ruta. */
  toast: string | null
}

const round = 'absolute right-3 z-10 grid size-12 place-items-center rounded-full shadow-[0_4px_14px_rgba(34,48,59,.28)] transition-[bottom] duration-250'

/** Botones sobre el mapa, a la derecha y justo encima del panel: 3D y centrar. */
export default function MapControls({ d, threeD, onThreeD, centering, tracking, onRecenter, toast }: Props) {
  return (
    <>
      <button
        aria-label={d.view3d}
        title={d.view3d}
        aria-pressed={threeD}
        onClick={onThreeD}
        style={{ bottom: 'calc(var(--sheet-h, 0px) + 114px)' }}
        className={`${round} text-[15px] font-bold md:!bottom-[114px] ${threeD ? 'bg-ink text-paper' : 'bg-paper text-ink'}`}
      >
        3D
      </button>
      <button
        aria-label={d.recenter}
        title={d.recenter}
        aria-busy={centering}
        onClick={onRecenter}
        style={{ bottom: 'calc(var(--sheet-h, 0px) + 56px)' }}
        className={`${round} bg-paper text-ink md:!bottom-14`}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" fill={tracking ? 'currentColor' : 'none'} />
          {centering && <circle cx="12" cy="12" r="8" stroke="var(--color-sun)" strokeWidth="3" strokeDasharray="14 40" className="origin-center animate-spin motion-reduce:animate-none" />}
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          <circle cx="12" cy="12" r="8" />
        </svg>
      </button>
      {/* La zona de avisos está siempre presente (vacía si no hay aviso): si apareciera junto con el texto,
          algunos lectores de pantalla no lo leerían. */}
      <div role="status" aria-label={d.notice}>
        {toast && (
          <p style={{ bottom: 'calc(var(--sheet-h, 0px) + 172px)' }} className="absolute right-3 z-10 max-w-[280px] rounded-xl bg-paper px-4 py-3 text-sm text-ink shadow-[0_6px_18px_rgba(34,48,59,.25)] md:!bottom-[172px]">
            {toast}
          </p>
        )}
      </div>
    </>
  )
}
