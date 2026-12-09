// «¿A qué hora salgo?»: la misma ruta saliendo más tarde, cada media hora.
import type { TimeOption } from './engine'

/** Cada cuánto se prueba otra hora (min) y hasta cuántas. */
export const STEP_MIN = 30
export const STEPS = 6
/** Solo se sugiere otra hora si gana al menos estos puntos de sombra. */
export const MIN_GAIN = 10

/** Horas a probar: desde la elegida, cada media hora, hasta 3 horas después. */
export function laterTimes(base: number, steps = STEPS, stepMin = STEP_MIN): number[] {
  return Array.from({ length: steps }, (_, i) => base + (i + 1) * stepMin * 60000)
}

/**
 * La mejor hora para salir, si gana claramente a la elegida. Solo cuentan las horas de día
 * (de noche no hay sol del que huir). Con empate, la más temprana.
 */
export function bestTime(currentPct: number, options: TimeOption[], minGain = MIN_GAIN): TimeOption | null {
  let best: TimeOption | null = null
  for (const o of options) if (o.sunUp && (!best || o.shadePct > best.shadePct)) best = o
  return best && best.shadePct - currentPct >= minGain ? best : null
}
