import { forwardRef, type ButtonHTMLAttributes } from 'react'

/** El botón principal del panel (Empezar, Terminar, Cerrar): ancho, amarillo sol. */
export const PrimaryButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(function PrimaryButton({ className = '', ...p }, ref) {
  return <button ref={ref} {...p} className={`h-13 rounded-xl bg-sun text-[17px] font-bold text-slate-deep ${className}`} />
})

/** Botón pequeño de acción dentro de un aviso (Recalcular). */
export function SmallButton({ className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...p} className={`min-h-11 shrink-0 rounded-lg bg-sun px-3 py-2 text-sm font-bold text-slate-deep disabled:opacity-60 ${className}`} />
}

/** Círculo que gira mientras se calcula (quieto si se prefiere reducir el movimiento). */
export function Spinner() {
  return <span aria-hidden="true" className="size-4 shrink-0 animate-spin rounded-full border-2 border-sun border-t-transparent motion-reduce:animate-none" />
}
