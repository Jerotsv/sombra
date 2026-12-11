/**
 * La hora del sitio de la ruta, no la del móvil: si estás en Nueva York y eliges las 18:30 para una ruta
 * en Madrid, son las 18:30 de Madrid. Todo se hace con Intl (sin dependencias) y zonas IANA.
 */

type LngLat = [number, number]

/** Península, Baleares, Ceuta y Melilla. También la zona si no se sabe dónde es la ruta. */
export const DEFAULT_ZONE = 'Europe/Madrid'
export const CANARY_ZONE = 'Atlantic/Canary'

/** La zona horaria de un punto. Para rutas en otros sitios bastaría con añadir aquí su zona. */
export function zoneAt(lng: number, lat: number): string {
  if (lat < 30 && lng < -13) return CANARY_ZONE
  return DEFAULT_ZONE
}

/** La zona de la ruta: la del primer punto que haya (origen, destino, tu posición…); si no hay ninguno, Madrid. */
export function routeZone(...points: (LngLat | null | undefined)[]): string {
  const p = points.find((q): q is LngLat => !!q)
  return p ? zoneAt(p[0], p[1]) : DEFAULT_ZONE
}

/** La zona del móvil. */
export const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

const formatters = new Map<string, Intl.DateTimeFormat>()
function formatter(zone: string) {
  let f = formatters.get(zone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    formatters.set(zone, f)
  }
  return f
}

export interface Wall { y: number; mo: number; d: number; h: number; mi: number }

/** La fecha y hora de reloj de un instante en una zona (mes de 1 a 12). */
export function wallTime(ms: number, zone: string): Wall & { s: number } {
  const n: Record<string, number> = {}
  for (const part of formatter(zone).formatToParts(ms)) if (part.type !== 'literal') n[part.type] = Number(part.value)
  return { y: n.year, mo: n.month, d: n.day, h: n.hour % 24, mi: n.minute, s: n.second }
}

/** Minutos que la zona va por delante de UTC en ese instante (Madrid en verano: 120). */
export function offsetAt(ms: number, zone: string): number {
  const w = wallTime(ms, zone)
  return Math.round((Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - Math.floor(ms / 1000) * 1000) / 60000)
}

const DAY = 86_400_000
const same = (a: Wall, b: Wall) => a.y === b.y && a.mo === b.mo && a.d === b.d && a.h === b.h && a.mi === b.mi

/**
 * El instante en que el reloj de la zona marca esa fecha y hora. En el cambio de hora:
 * si la hora se repite (otoño), la primera vez; si no existe (primavera, las 02:30), se adelanta como el reloj (03:30).
 */
export function fromWall(w: Wall, zone: string): number {
  const asUtc = Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi)
  const before = offsetAt(asUtc - DAY, zone)
  const after = offsetAt(asUtc + DAY, zone)
  const fits = [...new Set([before, after])].map((o) => asUtc - o * 60000).filter((ms) => same(wallTime(ms, zone), w))
  return fits.length ? Math.min(...fits) : asUtc - before * 60000
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Fecha y hora para un campo datetime-local («2027-07-15T18:30»), en la hora de la zona. */
export function toZoneInput(ms: number, zone: string): string {
  const w = wallTime(ms, zone)
  return `${w.y}-${pad(w.mo)}-${pad(w.d)}T${pad(w.h)}:${pad(w.mi)}`
}

/** Lo contrario: el valor de un campo datetime-local, leído en la hora de la zona. NaN si no es válido. */
export function fromZoneInput(value: string, zone: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value)
  if (!m) return NaN
  const [y, mo, d, h, mi] = m.slice(1).map(Number)
  return fromWall({ y, mo, d, h, mi }, zone)
}

/** El mes de ese instante en la zona está en invierno (nov.–feb.): se sugiere probar julio. */
export function isWinter(ms: number, zone: string): boolean {
  const { mo } = wallTime(ms, zone)
  return mo <= 2 || mo >= 11
}

/** «Probar en julio»: el 15 de julio a la misma hora de reloj de la zona; si ya ha pasado, el del año que viene. */
export function nextJuly(ms: number, zone: string, now = Date.now()): number {
  const w = wallTime(ms, zone)
  const july = fromWall({ ...w, mo: 7, d: 15 }, zone)
  return july < now ? fromWall({ ...w, y: w.y + 1, mo: 7, d: 15 }, zone) : july
}

/** El reloj del móvil y el de la ruta marcan distinta hora en ese instante: hay que decir de qué hora hablamos. */
export const zoneDiffers = (ms: number, zone: string, device = deviceZone()) => offsetAt(ms, zone) !== offsetAt(ms, device)
