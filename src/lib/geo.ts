// Proyección local en metros alrededor de un origen (equirectangular).
// Para áreas de pocos kilómetros el error es despreciable.
export type LngLat = [number, number]
export type XY = [number, number]

const R = 6371008.8
const rad = Math.PI / 180

export class LocalProjection {
  readonly lon0: number
  readonly lat0: number
  private kx: number
  private ky: number
  constructor(origin: LngLat) {
    this.lon0 = origin[0]
    this.lat0 = origin[1]
    this.kx = R * rad * Math.cos(this.lat0 * rad)
    this.ky = R * rad
  }
  toXY([lon, lat]: LngLat): XY {
    return [(lon - this.lon0) * this.kx, (lat - this.lat0) * this.ky]
  }
  toLngLat([x, y]: XY): LngLat {
    return [this.lon0 + x / this.kx, this.lat0 + y / this.ky]
  }
}

export function distanceM(a: LngLat, b: LngLat): number {
  const p = new LocalProjection(a)
  const [x, y] = p.toXY(b)
  return Math.hypot(x, y)
}

export type BBox = [number, number, number, number] // oeste, sur, este, norte

/** Margen extra según la distancia (un 25 %, para dejar sitio a los rodeos), como mucho 500 m. */
export const EXTRA_MARGIN = 0.25
export const MAX_EXTRA_M = 500

export function bboxAround(a: LngLat, b: LngLat, marginM: number): BBox {
  const p = new LocalProjection([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
  const [ax, ay] = p.toXY(a)
  const [bx, by] = p.toXY(b)
  const d = Math.hypot(ax - bx, ay - by)
  const m = marginM + Math.min(d * EXTRA_MARGIN, MAX_EXTRA_M)
  const [w, s] = p.toLngLat([Math.min(ax, bx) - m, Math.min(ay, by) - m])
  const [e, n] = p.toLngLat([Math.max(ax, bx) + m, Math.max(ay, by) + m])
  return [w, s, e, n]
}
