import { afterAll, beforeAll } from 'vitest'

/**
 * Pone el «móvil» en otra zona horaria para los tests de este bloque (Node relee TZ al cambiarla).
 * Cada archivo de test corre en su propio proceso, así que no afecta a los demás.
 */
export function deviceIn(zone: string) {
  let before: string | undefined
  beforeAll(() => { before = process.env.TZ; process.env.TZ = zone })
  afterAll(() => { if (before === undefined) delete process.env.TZ; else process.env.TZ = before })
}
