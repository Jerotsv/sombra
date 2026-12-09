import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Una página con su propia dirección (p. ej. #como-funciona): se abre con el enlace, con «atrás»
 * del navegador se cierra, y al cerrarla con el botón se vuelve atrás en el historial (no se apila otra entrada).
 */
export function useHashPage(hash: string): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(() => typeof location !== 'undefined' && location.hash === hash)
  const pushed = useRef(false)
  useEffect(() => {
    const onHash = () => { const now = location.hash === hash; if (!now) pushed.current = false; setOpen(now) }
    addEventListener('hashchange', onHash)
    addEventListener('popstate', onHash)
    return () => { removeEventListener('hashchange', onHash); removeEventListener('popstate', onHash) }
  }, [hash])
  const change = useCallback((next: boolean) => {
    if (next && location.hash !== hash) { history.pushState(null, '', hash); pushed.current = true }
    else if (!next && location.hash === hash) {
      if (pushed.current) history.back()
      else history.replaceState(null, '', location.pathname + location.search)
      pushed.current = false
    }
    setOpen(next)
  }, [hash])
  return [open, change]
}

/** Claro u oscuro, según el sistema; cambia en directo si el usuario cambia el tema. */
export function useColorScheme(): 'light' | 'dark' {
  const query = () => (typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  const [scheme, setScheme] = useState<'light' | 'dark'>(query)
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const on = () => setScheme(query())
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [])
  return scheme
}

/** Un aviso que se quita solo al cabo de unos segundos. */
export function useToast(ms = 6000): [string | null, (s: string | null) => void] {
  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => {
    if (!toast) return
    const h = setTimeout(() => setToast(null), ms)
    return () => clearTimeout(h)
  }, [toast, ms])
  return [toast, setToast]
}
