// Motor: reúne datos, proyecta sombras y calcula la ruta. Se ejecuta en un Web Worker.
import { bboxAround, distanceM, LocalProjection, type BBox, type LngLat, type XY } from './geo'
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
/** Margen alrededor del origen y el destino (m): sitio para los rodeos. */
export const AREA_MARGIN_M = 250
/** Tamaño de la celda de la rejilla de sombras (m). */
export const CELL_M = 2
/** Ruta más larga que se calcula, en línea recta (m): más lejos no es un paseo y la zona no cabe en memoria. */
export const MAX_ROUTE_M = 8000
/** Origen y destino más cerca que esto (m) son el mismo sitio. */
export const SAME_PLACE_M = 25
/** Si al menos esta parte de la zona tiene teselas de Madrid, se usan los datos de Madrid. */
const MADRID_COVERAGE = 0.6
/**
 * …y si al menos esta parte tiene edificios o árboles. Las teselas de Madrid llevan también las calles
 * de los municipios de alrededor (Pozuelo, Alcobendas, Leganés…), pero sin edificios ni árboles: allí
 * la ruta salía como «Datos completos» y casi toda al sol. En Madrid ciudad la proporción no baja
 * del 0,33 (El Pardo) y en esos municipios no pasa del 0,25 (medido con los datos de dic. 2026).
 */
export const MADRID_BUILT = 0.3
/** Zonas que se guardan en memoria. */
const MAX_AREAS = 3

/**
 * Comprueba la petición antes de descargar nada. Errores: «bad-input» (coordenadas u hora no válidas),
 * «same-place» (origen y destino en el mismo sitio) y «too-far» (demasiado lejos para ir a pie).
 */
export function checkRequest(req: RouteRequest): void {
  if (![...req.from, ...req.to, req.time].every(Number.isFinite)) throw new Error('bad-input')
  const d = distanceM(req.from, req.to)
  if (d < SAME_PLACE_M) throw new Error('same-place')
  if (d > MAX_ROUTE_M) throw new Error('too-far')
}

interface Area { key: string; bbox: BBox; ways: Way[]; buildings: RawBuilding[]; trees: RawTree[]; fountains: LngLat[]; quality: Quality }
// Zonas ya cargadas (o cargándose): si se pide la misma mientras se descarga, se espera a esa descarga.
const areas = new Map<string, Promise<Area>>()
const settled = new WeakSet<Promise<Area>>()

function loadArea(bbox: BBox): Promise<Area> {
  const key = bbox.map((v) => v.toFixed(4)).join(',')
  const cached = areas.get(key)
  if (cached) return cached
  const p = fetchArea(key, bbox)
  areas.set(key, p)
  p.then(
    () => { settled.add(p) },
    // Si falla, se olvida (solo si sigue siendo esta descarga): el siguiente intento vuelve a pedirla.
    () => { if (areas.get(key) === p) areas.delete(key) },
  )
  // Se olvidan las zonas más antiguas ya descargadas; las que se están descargando se esperan.
  for (const [k, q] of areas) {
    if (areas.size <= MAX_AREAS) break
    if (settled.has(q)) areas.delete(k)
  }
  return p
}

async function fetchArea(key: string, bbox: BBox): Promise<Area> {
  const madrid = await madridFeatures(bbox)
  if (madrid.covered / madrid.total >= MADRID_COVERAGE && madrid.built / madrid.total >= MADRID_BUILT) {
    // Madrid: todo viene precalculado (Catastro, arbolado del Ayuntamiento y OpenStreetMap).
    return { key, bbox, ways: madrid.ways, buildings: madrid.buildings, trees: madrid.trees, fountains: madrid.fountains, quality: 'full' }
  }
  // Resto de España (beta): todo sale de OpenStreetMap en una sola consulta.
  let osm
  try {
    osm = await osmArea(bbox)
  } catch (e) {
    // Sin el índice de Madrid (que se sirve desde la propia web) lo normal es que no haya conexión:
    // se dice eso, y no que OpenStreetMap esté saturado.
    throw madrid.indexed ? e : new Error('network')
  }
  const quality: Quality = osm.buildings.length === 0 ? 'none' : 'partial'
  return { key, bbox, ways: osm.ways, buildings: osm.buildings, trees: osm.trees, fountains: osm.fountains, quality }
}

/** Un tramo de calle en los dos sentidos: su sombra se calcula una vez para los dos. */
interface Stretch { pts: XY[]; off: number; there: Graph['adj'][number][number]; back: Graph['adj'][number][number] }

/** Grafo de calles sin sombra: la sombra de cada tramo se pone después, para cada hora (shadeGraph). */
function buildGraph(ways: Way[], proj: LocalProjection): { graph: Graph; stretches: Stretch[] } {
  const stretches: Stretch[] = []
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
      const there = { to: b, len, shade: 0, pts }
      const back = { to: a, len, shade: 0, pts: [xy[b], xy[a]] as XY[] }
      adj[a].push(there)
      adj[b].push(back)
      stretches.push({ pts, off, there, back })
    }
  }
  return { graph: { xy, adj }, stretches }
}

function shadeGraph(stretches: Stretch[], grid: ShadeGrid) {
  for (const st of stretches) st.there.shade = st.back.shade = segmentShade(grid, st.pts, st.off)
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

/**
 * Lo que no depende de la hora: la zona proyectada en metros, los edificios y árboles, el grafo
 * de calles y los nodos de origen y destino. Se guarda para calcular la misma ruta a otras horas.
 */
interface Base { key: string; a: Area; bbox: BBox; proj: LocalProjection; buildings: Building[]; trees: Tree[]; graph: Graph; stretches: Stretch[]; from: number; to: number }
let lastBase: Base | null = null

async function baseFor(req: RouteRequest): Promise<Base> {
  const bbox = bboxAround(req.from, req.to, AREA_MARGIN_M)
  const a = await loadArea(bbox)
  const key = `${a.key}|${req.from.join()}|${req.to.join()}`
  if (lastBase?.key === key && lastBase.a === a) return lastBase
  const proj = new LocalProjection([(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2])
  const buildings: Building[] = a.buildings.map((b) => ({ h: b.h, ring: b.ring.flatMap((p) => proj.toXY(p)) }))
  const trees: Tree[] = a.trees.map((t) => { const [x, y] = proj.toXY(t.p); return { x, y, h: t.h, r: t.r } })
  const { graph, stretches } = buildGraph(a.ways, proj)
  const main = mainNetwork(graph)
  const from = nearestNode(graph, proj.toXY(req.from), main)
  const to = nearestNode(graph, proj.toXY(req.to), main)
  if (from < 0 || to < 0) throw new Error('no-streets')
  if (from === to) throw new Error('same-place')
  lastBase = { key, a, bbox, proj, buildings, trees, graph, stretches, from, to }
  return lastBase
}

/** Lo común: la zona (ya preparada si es la misma ruta), las sombras a esa hora y la ruta. */
async function plan(req: RouteRequest) {
  checkRequest(req)
  const base = await baseFor(req)
  const { a, bbox, proj } = base
  const [minX, minY] = proj.toXY([bbox[0], bbox[1]])
  const [maxX, maxY] = proj.toXY([bbox[2], bbox[3]])
  const grid = new ShadeGrid(minX, minY, maxX, maxY, CELL_M)
  const sun = sunAt(new Date(req.time), proj.toLngLat([0, 0]))
  if (sun.up) castShadows(grid, base.buildings, base.trees, sun.shadowDir, sun.shadowRatio)
  // Desde aquí hasta la ruta no hay esperas: el grafo compartido no puede cambiar a mitad de cálculo.
  shadeGraph(base.stretches, grid)
  const r = routeFor(base.graph, base.from, base.to, req.mode)
  if (!r) throw new Error('no-route')
  return { a, bbox, proj, grid, sun, r }
}

const pctOf = (p: Path) => (p.length > 0 ? Math.round((p.shadeLen / p.length) * 100) : 0)

/** Otra hora de salida: solo cuánta sombra y cuánto camino (para «¿A qué hora salgo?»). */
export interface TimeOption { time: number; shadePct: number; length: number; sunUp: boolean }

export async function computeAtTime(req: RouteRequest): Promise<TimeOption> {
  checkRequest(req)
  // De noche no hace falta calcular nada: no hay sol del que huir.
  const mid: LngLat = [(req.from[0] + req.to[0]) / 2, (req.from[1] + req.to[1]) / 2]
  if (!sunAt(new Date(req.time), mid).up) return { time: req.time, shadePct: 100, length: 0, sunUp: false }
  const { sun, r } = await plan(req)
  return { time: req.time, shadePct: sun.up ? pctOf(r.route) : 100, length: r.route.length, sunUp: sun.up }
}

export async function computeRoute(req: RouteRequest, shadeRgba: [number, number, number, number]): Promise<RouteResult> {
  const { a, bbox, proj, grid, sun, r } = await plan(req)
  const ll = (p: XY) => proj.toLngLat(p)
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
    shadePct: sun.up ? pctOf(r.route) : 100,
    shortLength: r.shortest.length,
    shortShadePct: sun.up ? pctOf(r.shortest) : 100,
    sunUp: sun.up,
    quality: a.quality,
    fountains: a.fountains.filter(([x, y]) => x >= bbox[0] && x <= bbox[2] && y >= bbox[1] && y <= bbox[3]),
    overlay: png ? { png, corners } : null,
  }
}
