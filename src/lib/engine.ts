// Motor: reúne datos, proyecta sombras y calcula la ruta. Se ejecuta en un Web Worker.
import { bboxAround, LocalProjection, type BBox, type LngLat, type XY } from './geo'
import { sunAt } from './sun'
import { ShadeGrid, castShadows, type Building, type Tree } from './shade'
import { madridFeatures, osmArea, type RawBuilding, type RawTree, type Way } from './data'
import { routeFor, nearestNode, mainNetwork, segmentShade, sideOffset, type Graph, type Mode, type Path } from './route'

export interface RouteRequest { from: LngLat; to: LngLat; time: number; mode: Mode }
export type Quality = 'full' | 'partial' | 'none'
export interface RouteResult {
  segments: { coords: LngLat[]; shade: number }[]
  shortest: LngLat[]
  length: number
  shadePct: number
  shortLength: number
  shortShadePct: number
  sunUp: boolean
  quality: Quality
  /** Fuentes de agua potable de la zona de la ruta. */
  fountains: LngLat[]
  overlay: { png: Blob; corners: [LngLat, LngLat, LngLat, LngLat] } | null
}

export const WALK_M_PER_MIN = 80

interface Area { key: string; bbox: BBox; ways: Way[]; buildings: RawBuilding[]; trees: RawTree[]; fountains: LngLat[]; quality: Quality }
// Zonas ya cargadas (o cargándose): si se pide la misma mientras se descarga, se espera a esa descarga.
const areas = new Map<string, Promise<Area>>()

function loadArea(bbox: BBox): Promise<Area> {
  const key = bbox.map((v) => v.toFixed(4)).join(',')
  let p = areas.get(key)
  if (!p) {
    p = fetchArea(key, bbox)
    areas.set(key, p)
    p.catch(() => areas.delete(key)) // si falla, el siguiente intento vuelve a pedirla
    while (areas.size > 3) areas.delete(areas.keys().next().value!)
  }
  return p
}

async function fetchArea(key: string, bbox: BBox): Promise<Area> {
  const madrid = await madridFeatures(bbox)
  if (madrid.covered / madrid.total >= 0.6) {
    // Madrid: todo viene precalculado (Catastro, arbolado del Ayuntamiento y OpenStreetMap).
    return { key, bbox, ways: madrid.ways, buildings: madrid.buildings, trees: madrid.trees, fountains: madrid.fountains, quality: 'full' }
  }
  // Resto de España (beta): todo sale de OpenStreetMap en una sola consulta.
  const osm = await osmArea(bbox)
  const quality: Quality = osm.buildings.length === 0 ? 'none' : 'partial'
  return { key, bbox, ways: osm.ways, buildings: osm.buildings, trees: osm.trees, fountains: osm.fountains, quality }
}

function buildGraph(ways: Way[], proj: LocalProjection, grid: ShadeGrid): Graph {
  const idOf = new Map<number | string, number>()
  const xy: XY[] = []
  const adj: Graph['adj'] = []
  const node = (id: number | string, p: LngLat) => {
    let i = idOf.get(id)
    if (i === undefined) {
      i = xy.length
      idOf.set(id, i)
      xy.push(proj.toXY(p))
      adj.push([])
    }
    return i
  }
  for (const w of ways) {
    const off = sideOffset(w.kind)
    for (let k = 0; k + 1 < w.nodes.length; k++) {
      const a = node(w.ids[k], w.nodes[k])
      const b = node(w.ids[k + 1], w.nodes[k + 1])
      const pts: XY[] = [xy[a], xy[b]]
      const len = Math.hypot(xy[a][0] - xy[b][0], xy[a][1] - xy[b][1])
      const shade = segmentShade(grid, pts, off)
      adj[a].push({ to: b, len, shade, pts })
      adj[b].push({ to: a, len, shade, pts: [xy[b], xy[a]] })
    }
  }
  return { xy, adj }
}

/** Celdas de borde que se difuminan (2 m cada una): así la zona calculada no se ve como una caja. */
export const FEATHER = 25

/**
 * Píxeles RGBA de la capa de sombra, de norte a sur. Cerca del borde de la zona la sombra
 * se va haciendo transparente.
 */
export function overlayPixels(grid: ShadeGrid, rgba: [number, number, number, number], feather = FEATHER): Uint8ClampedArray {
  const px = new Uint8ClampedArray(grid.w * grid.h * 4)
  for (let j = 0; j < grid.h; j++) {
    const src = j * grid.w
    const dst = (grid.h - 1 - j) * grid.w // la imagen va de norte a sur
    const dy = Math.min(j, grid.h - 1 - j)
    for (let i = 0; i < grid.w; i++) {
      if (!grid.data[src + i]) continue
      const edge = Math.min(dy, i, grid.w - 1 - i)
      const fade = feather > 0 ? Math.min(1, edge / feather) : 1
      const o = (dst + i) * 4
      px[o] = rgba[0]; px[o + 1] = rgba[1]; px[o + 2] = rgba[2]; px[o + 3] = Math.round(rgba[3] * fade)
    }
  }
  return px
}

async function overlayPng(grid: ShadeGrid, rgba: [number, number, number, number]): Promise<Blob | null> {
  if (typeof OffscreenCanvas === 'undefined') return null
  const c = new OffscreenCanvas(grid.w, grid.h)
  const ctx = c.getContext('2d')
  if (!ctx) return null
  const img = ctx.createImageData(grid.w, grid.h)
  img.data.set(overlayPixels(grid, rgba))
  ctx.putImageData(img, 0, 0)
  return c.convertToBlob({ type: 'image/png' })
}

/** Lo común: carga la zona, proyecta las sombras a esa hora y busca la ruta. */
async function plan(req: RouteRequest) {
  const bbox = bboxAround(req.from, req.to, 250)
  const a = await loadArea(bbox)
  const proj = new LocalProjection([(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2])
  const [minX, minY] = proj.toXY([bbox[0], bbox[1]])
  const [maxX, maxY] = proj.toXY([bbox[2], bbox[3]])
  const grid = new ShadeGrid(minX, minY, maxX, maxY, 2)
  const sun = sunAt(new Date(req.time), proj.toLngLat([0, 0]))
  if (sun.up) {
    const buildings: Building[] = a.buildings.map((b) => ({ h: b.h, ring: b.ring.flatMap((p) => proj.toXY(p)) }))
    const trees: Tree[] = a.trees.map((t) => { const [x, y] = proj.toXY(t.p); return { x, y, h: t.h, r: t.r } })
    castShadows(grid, buildings, trees, sun.shadowDir, sun.shadowRatio)
  }
  const graph = buildGraph(a.ways, proj, grid)
  const main = mainNetwork(graph)
  const from = nearestNode(graph, proj.toXY(req.from), main)
  const to = nearestNode(graph, proj.toXY(req.to), main)
  if (from < 0 || to < 0) throw new Error('no-streets')
  const r = routeFor(graph, from, to, req.mode)
  if (!r) throw new Error('no-route')
  return { a, bbox, proj, grid, sun, r }
}

const pctOf = (p: Path) => (p.length > 0 ? Math.round((p.shadeLen / p.length) * 100) : 0)

/** Otra hora de salida: solo cuánta sombra y cuánto camino (para «¿A qué hora salgo?»). */
export interface TimeOption { time: number; shadePct: number; length: number; sunUp: boolean }

export async function computeAtTime(req: RouteRequest): Promise<TimeOption> {
  const { sun, r } = await plan(req)
  return { time: req.time, shadePct: sun.up ? pctOf(r.route) : 100, length: r.route.length, sunUp: sun.up }
}

export async function computeRoute(req: RouteRequest, shadeRgba: [number, number, number, number]): Promise<RouteResult> {
  const { a, bbox, proj, grid, sun, r } = await plan(req)
  const ll = (p: XY) => proj.toLngLat(p)
  const pct = pctOf
  const png = sun.up ? await overlayPng(grid, shadeRgba) : null
  const corners: [LngLat, LngLat, LngLat, LngLat] = [
    proj.toLngLat([grid.x0, grid.y0 + grid.h * grid.cell]),
    proj.toLngLat([grid.x0 + grid.w * grid.cell, grid.y0 + grid.h * grid.cell]),
    proj.toLngLat([grid.x0 + grid.w * grid.cell, grid.y0]),
    proj.toLngLat([grid.x0, grid.y0]),
  ]
  return {
    segments: r.route.segShade.map((s) => ({ coords: s.pts.map(ll), shade: s.shade })),
    shortest: r.shortest.pts.map(ll),
    length: r.route.length,
    shadePct: sun.up ? pct(r.route) : 100,
    shortLength: r.shortest.length,
    shortShadePct: sun.up ? pct(r.shortest) : 100,
    sunUp: sun.up,
    quality: a.quality,
    fountains: a.fountains.filter(([x, y]) => x >= bbox[0] && x <= bbox[2] && y >= bbox[1] && y <= bbox[3]),
    overlay: png ? { png, corners } : null,
  }
}
