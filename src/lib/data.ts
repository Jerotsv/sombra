// Carga de datos: teselas de Madrid (edificios, árboles, calles y fuentes) y, fuera de Madrid, OpenStreetMap.
import type { BBox, LngLat } from './geo'
import { crownRadius } from './shade'

export interface RawBuilding { h: number; ring: LngLat[] }
export interface RawTree { p: LngLat; h: number; r: number }

interface TileIndex { cell: number; unit: number; updated: string; tiles: string[] }
let indexPromise: Promise<TileIndex | null> | null = null

function dataBase(): string {
  // En el worker y en la página, los datos cuelgan de la base de la app.
  return `${import.meta.env.BASE_URL}data/madrid/`
}

export function madridIndex(): Promise<TileIndex | null> {
  // Si falla (sin conexión, un corte), no se recuerda: el siguiente intento lo vuelve a pedir.
  indexPromise ??= fetch(dataBase() + 'index.json')
    .then((r) => (r.ok ? (r.json() as Promise<TileIndex>) : null))
    .catch(() => null)
    .then((idx) => { if (!idx) indexPromise = null; return idx })
  return indexPromise
}

type Tile = { b: number[][]; t: number[][]; w?: number[][]; f?: number[][] }
const tileCache = new Map<string, Promise<Tile>>()
/** Teselas guardadas en memoria como mucho (las que llevan más tiempo sin usarse se olvidan). */
export const MAX_TILES = 300

/** Una tesela de Madrid. Si falla la descarga, no se guarda y la ruta da el error «network». */
function loadTile(key: string): Promise<Tile> {
  const cached = tileCache.get(key)
  if (cached) {
    // Usada ahora: pasa al final de la cola.
    tileCache.delete(key)
    tileCache.set(key, cached)
    return cached
  }
  const p: Promise<Tile> = fetch(dataBase() + key + '.json')
    .then((r) => { if (!r.ok) throw new Error('network'); return r.json() as Promise<Tile> })
    .catch(() => { if (tileCache.get(key) === p) tileCache.delete(key); throw new Error('network') })
  tileCache.set(key, p)
  while (tileCache.size > MAX_TILES) tileCache.delete(tileCache.keys().next().value!)
  return p
}
const KINDS = ['footway', 'residential', 'tertiary', 'primary']

/**
 * Lo que hay de Madrid en la zona. `covered`: teselas que existen; `built`: las que traen edificios
 * o árboles (las de los municipios de alrededor, como Pozuelo o Alcobendas, solo traen calles);
 * `total`: teselas de la zona; `indexed`: false si no se pudo descargar el índice (p. ej. sin conexión).
 */
export interface MadridArea { buildings: RawBuilding[]; trees: RawTree[]; ways: Way[]; fountains: LngLat[]; covered: number; built: number; total: number; indexed: boolean }

export async function madridFeatures(bbox: BBox): Promise<MadridArea> {
  const idx = await madridIndex()
  const buildings: RawBuilding[] = []
  const trees: RawTree[] = []
  const ways: Way[] = []
  const fountains: LngLat[] = []
  if (!idx) return { buildings, trees, ways, fountains, covered: 0, built: 0, total: 1, indexed: false }
  const have = new Set(idx.tiles)
  const i0 = Math.floor(bbox[0] / idx.cell), i1 = Math.floor(bbox[2] / idx.cell)
  const j0 = Math.floor(bbox[1] / idx.cell), j1 = Math.floor(bbox[3] / idx.cell)
  let covered = 0
  let built = 0
  let total = 0
  const jobs: Promise<void>[] = []
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      total++
      const key = `${i}_${j}`
      if (!have.has(key)) continue
      covered++
      jobs.push(loadTile(key).then((t) => {
        const ox = i * idx.cell, oy = j * idx.cell, u = idx.unit
        if (t.b.length || t.t.length) built++
        for (const rec of t.b) {
          const ring: LngLat[] = []
          for (let k = 1; k + 1 < rec.length; k += 2) ring.push([ox + rec[k] * u, oy + rec[k + 1] * u])
          buildings.push({ h: rec[0] / 10, ring })
        }
        for (const [x, y] of t.f ?? []) fountains.push([ox + x * u, oy + y * u])
        for (const [x, y, h, r] of t.t) trees.push({ p: [ox + x * u, oy + y * u], h: h / 10, r: r / 10 })
        // Calles: la clave de cada nodo es su coordenada entera global, así se unen entre teselas.
        const per = Math.round(idx.cell / u)
        for (const rec of t.w ?? []) {
          const nodes: LngLat[] = []
          const ids: string[] = []
          for (let k = 1; k + 1 < rec.length; k += 2) {
            const gx = i * per + rec[k], gy = j * per + rec[k + 1]
            nodes.push([gx * u, gy * u])
            ids.push(gx + ',' + gy)
          }
          ways.push({ nodes, ids, kind: KINDS[rec[0]] })
        }
      }))
    }
  }
  await Promise.all(jobs)
  return { buildings, trees, ways, fountains, covered, built, total, indexed: true }
}

// ---------- Fuera de Madrid: OpenStreetMap (Overpass), en beta ----------
export interface Way { nodes: LngLat[]; ids: (number | string)[]; kind: string }
export interface OsmArea { ways: Way[]; buildings: RawBuilding[]; trees: RawTree[]; fountains: LngLat[]; measured: number }

const WALKABLE = 'footway|pedestrian|path|living_street|residential|service|tertiary|tertiary_link|secondary|secondary_link|primary|primary_link|unclassified|steps|track|cycleway|corridor'
// Servidores públicos de Overpass, por orden. private.coffee y kumi comparten máquina; mail.ru va aparte.
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
const WALK_RE = new RegExp(`^(${WALKABLE})$`)
const BLOCKED = /^(no|private)$/
const FOOT_OK = /^(yes|designated|permissive)$/
/** Margen para los edificios (~100 m): su sombra puede entrar en la zona. */
const BUILDING_PAD_DEG = 0.001
/** Tiempo de cada intento y tiempo total para descargar una zona de Overpass (ms). */
export const OVERPASS_TRY_MS = 75000
export const OVERPASS_TOTAL_MS = 150000
const LOW = /^(house|detached|bungalow|semidetached_house|terrace|farm|cabin)$/
const TINY = /^(garage|garages|shed|hut|kiosk|roof|carport|service)$/

/** Una sola consulta: calles para ir a pie, edificios, árboles y fuentes de agua potable. */
export function osmQuery([w, s, e, n]: BBox): string {
  const b = `(${s},${w},${n},${e})`
  // Los edificios, un poco más allá de la zona: su sombra puede caer dentro.
  const pad = BUILDING_PAD_DEG
  const r6 = (v: number) => +v.toFixed(6)
  const bb = `(${r6(s - pad)},${r6(w - pad)},${r6(n + pad)},${r6(e + pad)})`
  return `[out:json][timeout:60];(` +
    `way["highway"~"^(${WALKABLE})$"]["foot"!~"^(no|private)$"]["access"!~"^(no|private)$"]${b};` +
    // Acceso restringido pero abierto a peatones (igual que en los datos de Madrid).
    `way["highway"~"^(${WALKABLE})$"]["foot"~"^(yes|designated|permissive)$"]${b};` +
    `way["building"]${bb};way["building:part"]${bb};` +
    `node["natural"="tree"]${b};node["amenity"="drinking_water"]${b};` +
    `);out geom qt;`
}

const num = (v?: string) => { const x = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) && x > 0 ? x : null }

/** Altura medida en OpenStreetMap (m): la etiqueta height o 3 m por planta más la cubierta. null si no hay. */
export function osmHeight(tags: Record<string, string>): number | null {
  const h = num(tags.height)
  if (h) return Math.min(h, 200)
  const lv = num(tags['building:levels'])
  return lv ? Math.min(lv, 60) * 3 + 1 : null
}

/** Altura cuando no hay dato: la mediana de los edificios medidos de la zona, o una por el tipo. */
export function guessHeight(tags: Record<string, string>, median: number | null): number {
  const type = tags.building ?? ''
  if (TINY.test(type)) return 3
  if (LOW.test(type)) return 7
  return median ?? 10
}

interface El { type: string; id: number; nodes?: number[]; geometry?: { lon: number; lat: number }[]; lat?: number; lon?: number; tags?: Record<string, string> }

export function parseOsm(elements: El[]): OsmArea {
  const ways: Way[] = []
  const trees: RawTree[] = []
  const fountains: LngLat[] = []
  const pending: { tags: Record<string, string>; ring: LngLat[]; h: number | null }[] = []
  for (const el of elements) {
    const t = el.tags ?? {}
    if (el.type === 'node' && el.lon !== undefined && el.lat !== undefined) {
      if (t.natural === 'tree') {
        const h = Math.min(num(t.height) ?? 8, 40)
        const crown = num(t.diameter_crown)
        trees.push({ p: [el.lon, el.lat], h, r: crown ? Math.min(crown / 2, 12) : crownRadius(h, 0) })
      } else if (t.amenity === 'drinking_water') fountains.push([el.lon, el.lat])
      continue
    }
    if (el.type !== 'way' || !el.geometry) continue
    const nodes = el.geometry.map((g) => [g.lon, g.lat] as LngLat)
    const foot = t.foot ?? ''
    if (t.highway && WALK_RE.test(t.highway) && !BLOCKED.test(foot) && !(BLOCKED.test(t.access ?? '') && !FOOT_OK.test(foot))) {
      // Sin ids de nodo (no debería pasar con «out geom»), la coordenada hace de id para unir calles.
      const ids = el.nodes && el.nodes.length === nodes.length ? el.nodes : nodes.map(([x, y]) => `${x.toFixed(7)},${y.toFixed(7)}`)
      ways.push({ ids, nodes, kind: t.highway })
    } else if ((t.building && t.building !== 'no') || t['building:part']) {
      const ring = nodes.length > 1 && nodes[0][0] === nodes.at(-1)![0] && nodes[0][1] === nodes.at(-1)![1] ? nodes.slice(0, -1) : nodes
      if (ring.length >= 3) pending.push({ tags: t, ring, h: osmHeight(t) })
    }
  }
  const known = pending.map((b) => b.h).filter((h): h is number => h !== null).sort((x, y) => x - y)
  const median = known.length >= 5 ? known[Math.floor(known.length / 2)] : null
  const buildings = pending.map((b) => ({ ring: b.ring, h: b.h ?? guessHeight(b.tags, median) }))
  return { ways, buildings, trees, fountains, measured: known.length }
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Pide la zona a Overpass. Los servidores públicos se saturan a menudo (429, 502, 504):
 * se prueban por orden y, si todos fallan, se da una segunda vuelta tras una pausa.
 * Si aun así no hay respuesta, el error es «osm-busy» y la interfaz lo explica.
 */
export async function osmArea(bbox: BBox, { retryPause = 2500, budget = OVERPASS_TOTAL_MS }: { retryPause?: number; budget?: number } = {}): Promise<OsmArea> {
  const q = osmQuery(bbox)
  // Tiempo total limitado: con todos los servidores colgados no se espera más de 2 min y medio.
  const deadline = Date.now() + budget
  for (let round = 0; round < 2; round++) {
    if (round > 0) await pause(retryPause)
    for (const url of OVERPASS) {
      const left = deadline - Date.now()
      if (left <= 0) throw new Error('osm-busy')
      try {
        const signal = typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(Math.min(OVERPASS_TRY_MS, left)) : undefined
        const res = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal })
        if (!res.ok) throw new Error(`Overpass ${res.status}`)
        const json = await res.json()
        // Si el servidor se queda sin tiempo, responde con lo que tenga y un aviso: eso no vale.
        if (typeof json.remark === 'string' && /error/i.test(json.remark)) throw new Error(json.remark)
        // Un servidor que nos rechaza responde con {"error": ...} y sin datos.
        if (!Array.isArray(json.elements)) throw new Error('Overpass sin datos')
        return parseOsm(json.elements)
      } catch {
        // siguiente servidor
      }
    }
  }
  throw new Error('osm-busy')
}
