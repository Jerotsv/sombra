// Durante la ruta: ¿sigues en el camino?, ¿has llegado?
import type { LngLat } from './geo'

/** A más de esta distancia de la ruta (m) se considera que te has salido. */
export const OFF_ROUTE_M = 40
/** A menos de esta distancia del destino (m) has llegado. */
export const ARRIVED_M = 25
/** Lecturas seguidas fuera de la ruta antes de avisar: el GPS da saltos sueltos. */
export const OFF_ROUTE_READINGS = 2
/** Lecturas con un error mayor (m) no cuentan para decidir que te has salido. */
export const MAX_ACCURACY_M = 50

const R = 6371008.8
const rad = Math.PI / 180

/** Proyección local en metros alrededor de un punto (vale para distancias cortas). */
function toXY(p: LngLat, o: LngLat): [number, number] {
  return [(p[0] - o[0]) * rad * R * Math.cos(o[1] * rad), (p[1] - o[1]) * rad * R]
}

/** Distancia en metros entre dos puntos. */
export function distance(a: LngLat, b: LngLat): number {
  const [x, y] = toXY(b, a)
  return Math.hypot(x, y)
}

/** Distancia en metros de un punto a la línea más cercana (cada línea, una lista de puntos). */
export function distanceToLines(p: LngLat, lines: LngLat[][]): number {
  let best = Infinity
  for (const line of lines) {
    if (line.length === 1) best = Math.min(best, distance(p, line[0]))
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, ay] = toXY(line[i], p)
      const [bx, by] = toXY(line[i + 1], p)
      const dx = bx - ax, dy = by - ay
      const len2 = dx * dx + dy * dy
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2))
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy))
    }
  }
  return best
}

export type NavState = 'on' | 'off' | 'arrived'

/**
 * Una lectura del GPS durante la ruta. `misses`: lecturas seguidas fuera de la ruta hasta ahora.
 * Devuelve el estado y el nuevo número de lecturas fuera.
 */
export function navStep(
  user: LngLat,
  accuracy: number | null,
  route: LngLat[][],
  to: LngLat,
  misses: number,
): { state: NavState; misses: number } {
  if (distance(user, to) <= ARRIVED_M) return { state: 'arrived', misses: 0 }
  if (accuracy !== null && accuracy > MAX_ACCURACY_M) return { state: misses >= OFF_ROUTE_READINGS ? 'off' : 'on', misses }
  if (distanceToLines(user, route) <= OFF_ROUTE_M) return { state: 'on', misses: 0 }
  const m = misses + 1
  return { state: m >= OFF_ROUTE_READINGS ? 'off' : 'on', misses: m }
}
