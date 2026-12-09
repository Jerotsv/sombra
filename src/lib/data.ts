// Carga de datos: teselas de Madrid (edificios y árboles) y calles peatonales de OpenStreetMap.
import type { BBox, LngLat } from './geo'

export interface RawBuilding { h: number; ring: LngLat[] }
export interface RawTree { p: LngLat; h: number; r: number }

interface TileIndex { cell: number; unit: number; updated: string; tiles: string[] }
let indexPromise: Promise<TileIndex | null> | null = null

function dataBase(): string {
  // En el worker y en la página, los datos cuelgan de la base de la app.
  return `${import.meta.env.BASE_URL}data/madrid/`
}

export function madridIndex(): Promise<TileIndex | null> {
  indexPromise ??= fetch(dataBase() + 'index.json').then((r) => (r.ok ? r.json() : null)).catch(() => null)
  return indexPromise
}

const tileCache = new Map<string, Promise<{ b: number[][]; t: number[][]; w?: number[][] } | null>>()
const KINDS = ['footway', 'residential', 'tertiary', 'primary']

export async function madridFeatures(bbox: BBox): Promise<{ buildings: RawBuilding[]; trees: RawTree[]; ways: Way[]; covered: number; total: number }> {
  const idx = await madridIndex()
  const buildings: RawBuilding[] = []
  const trees: RawTree[] = []
  const ways: Way[] = []
  if (!idx) return { buildings, trees, ways, covered: 0, total: 1 }
  const have = new Set(idx.tiles)
  const i0 = Math.floor(bbox[0] / idx.cell), i1 = Math.floor(bbox[2] / idx.cell)
  const j0 = Math.floor(bbox[1] / idx.cell), j1 = Math.floor(bbox[3] / idx.cell)
  let covered = 0
  let total = 0
  const jobs: Promise<void>[] = []
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      total++
      const key = `${i}_${j}`
      if (!have.has(key)) continue
      covered++
      if (!tileCache.has(key)) tileCache.set(key, fetch(dataBase() + key + '.json').then((r) => (r.ok ? r.json() : null)).catch(() => null))
      jobs.push(tileCache.get(key)!.then((t) => {
        if (!t) return
        const ox = i * idx.cell, oy = j * idx.cell, u = idx.unit
        for (const rec of t.b) {
          const ring: LngLat[] = []
          for (let k = 1; k + 1 < rec.length; k += 2) ring.push([ox + rec[k] * u, oy + rec[k + 1] * u])
          buildings.push({ h: rec[0] / 10, ring })
        }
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
  return { buildings, trees, ways, covered, total }
}

// ---------- Calles (Overpass) ----------
export interface Way { nodes: LngLat[]; ids: (number | string)[]; kind: string }

const WALKABLE = 'footway|pedestrian|path|living_street|residential|service|tertiary|tertiary_link|secondary|secondary_link|primary|primary_link|unclassified|steps|track|cycleway|corridor'
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']

export async function walkableWays(bbox: BBox): Promise<Way[]> {
  const [w, s, e, n] = bbox
  const q = `[out:json][timeout:25];way["highway"~"^(${WALKABLE})$"]["foot"!~"^(no|private)$"]["access"!~"^(no|private)$"](${s},${w},${n},${e});out geom qt;`
  let lastErr: unknown
  for (const url of OVERPASS) {
    try {
      const res = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })
      if (!res.ok) throw new Error(`Overpass ${res.status}`)
      const json = await res.json()
      return json.elements
        .filter((el: { type: string; geometry?: unknown }) => el.type === 'way' && el.geometry)
        .map((el: { nodes: number[]; geometry: { lon: number; lat: number }[]; tags: Record<string, string> }) => ({
          ids: el.nodes,
          nodes: el.geometry.map((g) => [g.lon, g.lat] as LngLat),
          kind: el.tags.highway,
        }))
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('No se pudieron cargar las calles')
}
