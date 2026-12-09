import SunCalc from 'suncalc'
import type { LngLat } from './geo'

export interface Sun {
  /** Altura sobre el horizonte, en radianes. */
  altitude: number
  /** Acimut desde el norte, en sentido horario, en radianes. */
  azimuth: number
  /** Vector unitario (este, norte) hacia donde se proyectan las sombras. */
  shadowDir: [number, number]
  /** Metros de sombra por cada metro de altura. */
  shadowRatio: number
  up: boolean
}

/** Por debajo de ~2° sobre el horizonte se considera que no hay sol (todo a la sombra o de noche). */
export const MIN_ALTITUDE = 0.035
/** Sombra máxima por metro de altura: con el sol muy bajo, las sombras serían casi infinitas. */
export const MAX_SHADOW_RATIO = 12

export function sunAt(date: Date, [lon, lat]: LngLat): Sun {
  const p = SunCalc.getPosition(date, lat, lon)
  // SunCalc da el acimut desde el sur, positivo hacia el oeste.
  const azimuth = p.azimuth + Math.PI
  const toSun: [number, number] = [Math.sin(azimuth), Math.cos(azimuth)]
  const up = p.altitude > MIN_ALTITUDE
  const shadowRatio = up ? Math.min(1 / Math.tan(p.altitude), MAX_SHADOW_RATIO) : MAX_SHADOW_RATIO
  return { altitude: p.altitude, azimuth, shadowDir: [-toSun[0], -toSun[1]], shadowRatio, up }
}
