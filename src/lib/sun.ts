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

export function sunAt(date: Date, [lon, lat]: LngLat): Sun {
  const p = SunCalc.getPosition(date, lat, lon)
  // SunCalc da el acimut desde el sur, positivo hacia el oeste.
  const azimuth = p.azimuth + Math.PI
  const toSun: [number, number] = [Math.sin(azimuth), Math.cos(azimuth)]
  const up = p.altitude > 0.035 // ~2°: por debajo, todo está a la sombra (o es de noche)
  const shadowRatio = up ? Math.min(1 / Math.tan(p.altitude), 12) : 12
  return { altitude: p.altitude, azimuth, shadowDir: [-toSun[0], -toSun[1]], shadowRatio, up }
}

export function sunTimes(date: Date, [lon, lat]: LngLat) {
  const t = SunCalc.getTimes(date, lat, lon)
  return { sunrise: t.sunrise, sunset: t.sunset }
}
