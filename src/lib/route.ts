// Grafo peatonal y búsqueda A* con coste que penaliza el sol.
import type { XY } from './geo'
import type { ShadeGrid } from './shade'

export interface Edge { to: number; len: number; shade: number; pts: XY[] }
export interface Graph { xy: XY[]; adj: Edge[][] }

/** Ancho a cada lado del eje donde puede ir el peatón (acera), según el tipo de vía. */
export function sideOffset(kind: string): number {
  if (/^(footway|path|steps|corridor|track|cycleway)$/.test(kind)) return 0
  if (/^(primary|secondary)/.test(kind)) return 8
  if (/^tertiary/.test(kind)) return 6
  return 4.5
}

/**
 * Fracción de un tramo a la sombra. En calles con acera se mira a ambos lados del eje
 * y se toma el mejor: el peatón puede cambiar de acera.
 */
export function segmentShade(grid: ShadeGrid, pts: XY[], offset: number, step = 3): number {
  let shaded = 0
  let total = 0
  for (let k = 0; k + 1 < pts.length; k++) {
    const [ax, ay] = pts[k]
    const [bx, by] = pts[k + 1]
    const len = Math.hypot(bx - ax, by - ay)
    if (len === 0) continue
    const nx = -(by - ay) / len
    const ny = (bx - ax) / len
    const steps = Math.max(1, Math.round(len / step))
    let left = 0, right = 0, mid = 0
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps
      const x = ax + (bx - ax) * t
      const y = ay + (by - ay) * t
      if (offset > 0) {
        if (grid.isShade(x + nx * offset, y + ny * offset)) left++
        if (grid.isShade(x - nx * offset, y - ny * offset)) right++
      } else if (grid.isShade(x, y)) mid++
    }
    shaded += (offset > 0 ? Math.max(left, right) : mid) / steps * len
    total += len
  }
  return total > 0 ? shaded / total : 0
}

export interface Path { nodes: number[]; length: number; shadeLen: number; pts: XY[]; segShade: { pts: XY[]; shade: number }[] }

/** Marca los nodos de la mayor red conectada: así no se empieza en un caminito aislado (un patio, un recinto). */
export function mainNetwork(g: Graph): Uint8Array {
  const comp = new Int32Array(g.xy.length).fill(-1)
  let best = -1
  let bestSize = 0
  let c = 0
  const stack: number[] = []
  for (let s = 0; s < g.xy.length; s++) {
    if (comp[s] !== -1 || g.adj[s].length === 0) continue
    let size = 0
    stack.push(s)
    comp[s] = c
    while (stack.length) {
      const u = stack.pop()!
      size++
      for (const e of g.adj[u]) if (comp[e.to] === -1) { comp[e.to] = c; stack.push(e.to) }
    }
    if (size > bestSize) { bestSize = size; best = c }
    c++
  }
  const mask = new Uint8Array(g.xy.length)
  for (let i = 0; i < comp.length; i++) if (comp[i] === best) mask[i] = 1
  return mask
}

export function nearestNode(g: Graph, p: XY, mask?: Uint8Array): number {
  let best = -1
  let bd = Infinity
  for (let i = 0; i < g.xy.length; i++) {
    if (g.adj[i].length === 0 || (mask && !mask[i])) continue
    const d = (g.xy[i][0] - p[0]) ** 2 + (g.xy[i][1] - p[1]) ** 2
    if (d < bd) { bd = d; best = i }
  }
  return best
}

/** A* con coste = metros × (1 + penalización × fracción al sol). */
export function astar(g: Graph, from: number, to: number, sunPenalty: number): Path | null {
  const n = g.xy.length
  const gScore = new Float64Array(n).fill(Infinity)
  const prev = new Int32Array(n).fill(-1)
  const prevEdge: (Edge | null)[] = new Array(n).fill(null)
  const closed = new Uint8Array(n)
  const [tx, ty] = g.xy[to]
  const h = (i: number) => Math.hypot(g.xy[i][0] - tx, g.xy[i][1] - ty)
  // Montículo binario de pares [f, nodo].
  const heap: [number, number][] = []
  const push = (f: number, i: number) => {
    heap.push([f, i])
    let c = heap.length - 1
    while (c > 0) {
      const p = (c - 1) >> 1
      if (heap[p][0] <= heap[c][0]) break
      ;[heap[p], heap[c]] = [heap[c], heap[p]]
      c = p
    }
  }
  const pop = () => {
    const top = heap[0]
    const last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      let c = 0
      for (;;) {
        const l = c * 2 + 1, r = l + 1
        let m = c
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r
        if (m === c) break
        ;[heap[m], heap[c]] = [heap[c], heap[m]]
        c = m
      }
    }
    return top
  }
  gScore[from] = 0
  push(h(from), from)
  while (heap.length) {
    const [, u] = pop()
    if (closed[u]) continue
    if (u === to) break
    closed[u] = 1
    for (const e of g.adj[u]) {
      const cost = e.len * (1 + sunPenalty * (1 - e.shade))
      const ng = gScore[u] + cost
      if (ng < gScore[e.to]) {
        gScore[e.to] = ng
        prev[e.to] = u
        prevEdge[e.to] = e
        push(ng + h(e.to), e.to)
      }
    }
  }
  if (!isFinite(gScore[to])) return null
  const nodes: number[] = []
  const segShade: Path['segShade'] = []
  let length = 0
  let shadeLen = 0
  for (let v = to; v !== -1; v = prev[v]) {
    nodes.push(v)
    const e = prevEdge[v]
    if (e) {
      length += e.len
      shadeLen += e.len * e.shade
      segShade.push({ pts: e.pts, shade: e.shade })
    }
  }
  nodes.reverse()
  segShade.reverse()
  const pts: XY[] = []
  for (const s of segShade) for (const p of s.pts) if (!pts.length || pts[pts.length - 1] !== p) pts.push(p)
  return { nodes, length, shadeLen, pts, segShade }
}

export type Mode = 'short' | 'balanced' | 'max'
const PENALTY: Record<Mode, number> = { short: 0, balanced: 1.5, max: 5 }
export const MAX_DETOUR = 1.3

/** Ruta según el modo, sin pasar del rodeo máximo frente a la más corta. */
export function routeFor(g: Graph, from: number, to: number, mode: Mode): { route: Path; shortest: Path } | null {
  const shortest = astar(g, from, to, 0)
  if (!shortest) return null
  if (mode === 'short') return { route: shortest, shortest }
  let p = PENALTY[mode]
  for (let k = 0; k < 6; k++) {
    const r = astar(g, from, to, p)
    if (r && r.length <= shortest.length * MAX_DETOUR) return { route: r, shortest }
    p /= 2
  }
  return { route: shortest, shortest }
}
