// Durante la ruta: ¿sigues en el camino?, ¿estás lejos?, ¿has llegado?
import { LocalProjection, distanceM, type LngLat } from './geo'

/** A más de esta distancia de la ruta (m) se considera que te has salido. */
export const OFF_ROUTE_M = 40
/**
 * A más de esta distancia (m) no estás en la ruta ni cerca: p. ej. la has buscado desde casa.
 * El mapa enseña la ruta en vez de seguirte, y vuelve a seguirte cuando llegas a ella.
 */
export const FAR_M = 300
/** Hasta esta distancia (m) se ofrece recalcular desde donde estás; más lejos sería otra ruta. */
export const REROUTE_MAX_M = 3000
/** A menos de esta distancia del destino (m) has llegado. */
export const ARRIVED_M = 25
/** Lecturas seguidas fuera de la ruta antes de avisar: el GPS da saltos sueltos. */
export const OFF_ROUTE_READINGS = 2
/** Lecturas con un error mayor (m) no cambian nada: ni te sacan de la ruta ni te hacen llegar. */
export const MAX_ACCURACY_M = 50

/** Distancia en metros entre dos puntos. */
export const distance = distanceM

/** Distancia en metros de un punto a la línea más cercana (cada línea, una lista de puntos). */
export function distanceToLines(p: LngLat, lines: LngLat[][]): number {
  const proj = new LocalProjection(p)
  let best = Infinity
  for (const line of lines) {
    if (line.length === 1) best = Math.min(best, distance(p, line[0]))
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, ay] = proj.toXY(line[i])
      const [bx, by] = proj.toXY(line[i + 1])
      const dx = bx - ax, dy = by - ay
      const len2 = dx * dx + dy * dy
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2))
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy))
    }
  }
  return best
}

export type NavState = 'on' | 'off' | 'far' | 'arrived'

/** Estado de la navegación tras una lectura. `misses`: lecturas seguidas fuera de la ruta; `away`: metros, si estás lejos. */
export interface NavStep { state: NavState; misses: number; away?: number }

/** Al empezar la ruta. */
export const NAV_START: NavStep = { state: 'on', misses: 0 }

/**
 * Una lectura del GPS durante la ruta. Recibe el estado anterior y devuelve el nuevo.
 * Una lectura poco precisa (Wi-Fi, interiores) no cambia nada: ni te hace llegar ni te saca de la ruta.
 */
export function navStep(user: LngLat, accuracy: number | null, route: LngLat[][], to: LngLat, prev: NavStep = NAV_START): NavStep {
  if (accuracy !== null && accuracy > MAX_ACCURACY_M) return prev
  if (distance(user, to) <= ARRIVED_M) return { state: 'arrived', misses: 0 }
  const d = distanceToLines(user, route)
  if (!Number.isFinite(d) || d <= OFF_ROUTE_M) return { state: 'on', misses: 0 }
  const misses = prev.misses + 1
  // Lejos de la ruta: se sabe a la primera (un salto del GPS no te lleva a cientos de metros).
  if (d > FAR_M) return { state: 'far', misses, away: d }
  return { state: misses >= OFF_ROUTE_READINGS ? 'off' : 'on', misses }
}
