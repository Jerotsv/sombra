// Mapa de sombra en ráster: cada celda vale 1 si está a la sombra.
// Las sombras de los edificios se rellenan como la huella más un cuadrilátero
// por cada lado, barrido en la dirección de la sombra. Las copas de los árboles,
// como discos desplazados.
import type { XY } from './geo'

export interface Building {
  /** Huella en metros locales: x0,y0,x1,y1,... */
  ring: number[]
  /** Altura en metros. */
  h: number
}
export interface Tree {
  x: number
  y: number
  /** Altura total en metros. */
  h: number
  /** Radio de copa en metros. */
  r: number
}

export class ShadeGrid {
  readonly cell: number
  readonly x0: number
  readonly y0: number
  readonly w: number
  readonly h: number
  readonly data: Uint8Array
  constructor(minX: number, minY: number, maxX: number, maxY: number, cell = 2) {
    this.cell = cell
    this.x0 = minX
    this.y0 = minY
    this.w = Math.max(1, Math.ceil((maxX - minX) / cell))
    this.h = Math.max(1, Math.ceil((maxY - minY) / cell))
    this.data = new Uint8Array(this.w * this.h)
  }

  isShade(x: number, y: number): boolean {
    const i = Math.floor((x - this.x0) / this.cell)
    const j = Math.floor((y - this.y0) / this.cell)
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return false
    return this.data[j * this.w + i] === 1
  }

  /** Rellena un polígono (coordenadas en metros) con el algoritmo de barrido por filas. */
  fillPolygon(pts: number[]) {
    const n = pts.length / 2
    if (n < 3) return
    let minY = Infinity
    let maxY = -Infinity
    for (let k = 1; k < pts.length; k += 2) {
      if (pts[k] < minY) minY = pts[k]
      if (pts[k] > maxY) maxY = pts[k]
    }
    const j0 = Math.max(0, Math.floor((minY - this.y0) / this.cell))
    const j1 = Math.min(this.h - 1, Math.floor((maxY - this.y0) / this.cell))
    const xs: number[] = []
    for (let j = j0; j <= j1; j++) {
      const yc = this.y0 + (j + 0.5) * this.cell
      xs.length = 0
      for (let a = 0, b = n - 1; a < n; b = a++) {
        const ya = pts[a * 2 + 1]
        const yb = pts[b * 2 + 1]
        if ((ya > yc) !== (yb > yc)) {
          const xa = pts[a * 2]
          const xb = pts[b * 2]
          xs.push(xa + ((yc - ya) / (yb - ya)) * (xb - xa))
        }
      }
      xs.sort((p, q) => p - q)
      const row = j * this.w
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] - this.x0) / this.cell - 0.5))
        const i1 = Math.min(this.w - 1, Math.floor((xs[k + 1] - this.x0) / this.cell - 0.5))
        for (let i = i0; i <= i1; i++) this.data[row + i] = 1
      }
    }
  }

  fillDisc(cx: number, cy: number, r: number) {
    const i0 = Math.max(0, Math.floor((cx - r - this.x0) / this.cell))
    const i1 = Math.min(this.w - 1, Math.floor((cx + r - this.x0) / this.cell))
    const j0 = Math.max(0, Math.floor((cy - r - this.y0) / this.cell))
    const j1 = Math.min(this.h - 1, Math.floor((cy + r - this.y0) / this.cell))
    const r2 = r * r
    for (let j = j0; j <= j1; j++) {
      const dy = this.y0 + (j + 0.5) * this.cell - cy
      for (let i = i0; i <= i1; i++) {
        const dx = this.x0 + (i + 0.5) * this.cell - cx
        if (dx * dx + dy * dy <= r2) this.data[j * this.w + i] = 1
      }
    }
  }
}

/**
 * Proyecta las sombras de edificios y árboles en la rejilla.
 * dir: vector unitario hacia donde cae la sombra; ratio: metros de sombra por metro de altura.
 */
/** La copa ocupa aproximadamente del 40 % a lo alto del árbol: su sombra se centra en el 70 % de la altura. */
export const CROWN_CENTER = 0.7

export function castShadows(grid: ShadeGrid, buildings: Building[], trees: Tree[], dir: XY, ratio: number) {
  for (const b of buildings) {
    const len = b.h * ratio
    const dx = dir[0] * len
    const dy = dir[1] * len
    const p = b.ring
    grid.fillPolygon(p)
    const n = p.length / 2
    for (let a = 0, c = n - 1; a < n; c = a++) {
      grid.fillPolygon([p[c * 2], p[c * 2 + 1], p[a * 2], p[a * 2 + 1], p[a * 2] + dx, p[a * 2 + 1] + dy, p[c * 2] + dx, p[c * 2 + 1] + dy])
    }
  }
  // La sombra de una copa (casi una esfera) es una elipse: tan ancha como la copa y más larga
  // cuanto más bajo está el sol (r / sen(altura)). Se rellena con círculos a lo largo de la elipse.
  const stretch = Math.sqrt(1 + ratio * ratio) // = 1 / sen(altura del sol)
  for (const t of trees) {
    const off = t.h * CROWN_CENTER * ratio
    const cx = t.x + dir[0] * off
    const cy = t.y + dir[1] * off
    const half = t.r * (stretch - 1)
    const n = Math.ceil(half / Math.max(0.5, t.r / 2))
    for (let k = -n; k <= n; k++) {
      const s = n === 0 ? 0 : (k / n) * half
      grid.fillDisc(cx + dir[0] * s, cy + dir[1] * s, t.r)
    }
  }
}

/** Radio de copa estimado a partir de la altura y el perímetro del tronco (cm). */
export function crownRadius(h: number, perimeterCm: number): number {
  if (h <= 1) return 0
  const byHeight = h * 0.28
  const byTrunk = perimeterCm > 0 ? 0.6 + perimeterCm / 60 : byHeight
  return Math.max(1, Math.min(9, (byHeight + byTrunk) / 2))
}
