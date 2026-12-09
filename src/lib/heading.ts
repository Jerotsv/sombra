// Hacia dónde mira el móvil (rumbo en grados: 0 = norte, 90 = este), para el haz y para girar el mapa.
// Android da la brújula con «deviceorientationabsolute»; el iPhone, con webkitCompassHeading y pidiendo permiso.

export interface OrientationLike {
  alpha: number | null
  absolute?: boolean
  webkitCompassHeading?: number
}

/** Ángulo entre 0 y 360. */
export const norm = (deg: number) => ((deg % 360) + 360) % 360

/** Diferencia más corta de a hasta b, entre -180 y 180. */
export const angleDiff = (a: number, b: number) => norm(b - a + 180) - 180

/** Rumbo a partir de un evento de orientación, contando el giro de la pantalla. null si no es de brújula. */
export function compassHeading(e: OrientationLike, screenAngle = 0): number | null {
  if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0) return norm(e.webkitCompassHeading + screenAngle)
  if (e.absolute && typeof e.alpha === 'number') return norm(360 - e.alpha + screenAngle)
  return null
}

/** Suaviza el rumbo para que el haz y el mapa no tiemblen (k: cuánto pesa la lectura nueva). */
export function smoothHeading(prev: number | null, next: number, k = 0.3): number {
  return prev === null ? norm(next) : norm(prev + angleDiff(prev, next) * k)
}

/** Rumbo del GPS: solo vale si te estás moviendo (más de 0,7 m/s). */
export function gpsHeading(coords: { heading: number | null; speed: number | null }): number | null {
  if (coords.heading === null || Number.isNaN(coords.heading)) return null
  if (coords.speed === null || coords.speed < 0.7) return null
  return norm(coords.heading)
}

type PermissionApi = { requestPermission?: () => Promise<string> }

/**
 * En iPhone hay que pedir permiso para la brújula y solo se puede dentro de un toque:
 * llámalo directamente desde el botón, sin esperar antes a nada.
 */
export function askCompass(): Promise<boolean> {
  if (typeof DeviceOrientationEvent === 'undefined') return Promise.resolve(false)
  const api = DeviceOrientationEvent as unknown as PermissionApi
  if (typeof api.requestPermission !== 'function') return Promise.resolve(true)
  return api.requestPermission().then((r) => r === 'granted', () => false)
}

/** Escucha la brújula. Devuelve la función para dejar de escuchar. */
export function watchCompass(cb: (deg: number) => void, win: Window = window): () => void {
  const angle = () => win.screen?.orientation?.angle ?? 0
  const handler = (e: Event) => {
    const d = compassHeading(e as unknown as OrientationLike, angle())
    if (d !== null) cb(d)
  }
  const ev = 'ondeviceorientationabsolute' in win ? 'deviceorientationabsolute' : 'deviceorientation'
  win.addEventListener(ev, handler)
  return () => win.removeEventListener(ev, handler)
}
