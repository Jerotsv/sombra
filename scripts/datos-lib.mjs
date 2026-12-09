// Funciones puras del script de datos: aquí está la lógica, para poder probarla sin descargar nada.
// datos-madrid.mjs se encarga de descargar, leer los archivos y escribir el resultado.

export const CELL = 0.005 // grados por tesela (~420 m x 555 m)
export const UNIT = 1e-6 // coordenadas guardadas en millonésimas de grado relativas a la tesela
export const PER_TILE = Math.round(CELL / UNIT) // 5000 unidades por tesela

/**
 * Tipo de vía → código: 0 senda (se va por el eje), 1 calle normal, 2 calle ancha, 3 avenida.
 * Las calles peatonales y de coexistencia cuentan como calle normal: se puede ir por cualquiera
 * de sus dos lados, igual que fuera de Madrid (route.ts, sideOffset).
 */
export const KIND = {
  footway: 0, path: 0, steps: 0, track: 0, cycleway: 0, corridor: 0,
  residential: 1, service: 1, unclassified: 1, pedestrian: 1, living_street: 1,
  tertiary: 2, tertiary_link: 2,
  secondary: 3, secondary_link: 3, primary: 3, primary_link: 3,
}

/** Código de la vía si se puede ir a pie por ella; null si no (autovías, foot=no, acceso privado). */
export function walkKind(tags) {
  if (!tags || !Object.hasOwn(KIND, tags.highway)) return null
  const foot = tags.foot || ''
  if (/^(no|private)$/.test(foot)) return null
  if (/^(no|private)$/.test(tags.access || '') && !/^(yes|designated|permissive)$/.test(foot)) return null
  return KIND[tags.highway]
}

/** Área de un anillo plano x0,y0,x1,y1,... (da igual el sentido). */
export function ringArea(pts) {
  let a = 0
  for (let k = 0, n = pts.length / 2, m = n - 1; k < n; m = k++) a += pts[m * 2] * pts[k * 2 + 1] - pts[k * 2] * pts[m * 2 + 1]
  return Math.abs(a / 2)
}

/** Altura de un edificio en metros: 3 m por planta más 1 m de cubierta. */
export const buildingHeight = (floors) => floors * 3 + 1

/** Radio de copa (m) a partir de la altura (m) y el perímetro del tronco (cm). Misma fórmula que src/lib/shade.ts. */
export function crownRadius(h, perimeterCm) {
  if (h <= 1) return 0
  const byHeight = h * 0.28
  const byTrunk = perimeterCm > 0 ? 0.6 + perimeterCm / 60 : byHeight
  return Math.max(1, Math.min(9, (byHeight + byTrunk) / 2))
}

/** Número del CSV del Ayuntamiento, que usa coma decimal ("0,5"). NaN si está vacío. */
export const parseNum = (s) => parseFloat(String(s ?? '').replace(',', '.'))

/** Teselas en memoria: edificios (b), árboles (t), calles (w) y fuentes (f). */
export class TileSet {
  constructor() { this.tiles = new Map() }

  tile(i, j) {
    const key = `${i}_${j}`
    let t = this.tiles.get(key)
    if (!t) this.tiles.set(key, (t = { i, j, b: [], t: [], w: [], f: [] }))
    return t
  }

  /** ring: [lon, lat, lon, lat, ...] sin repetir el primer punto. */
  addBuilding(ring, floors) {
    const n = ring.length / 2
    let cx = 0, cy = 0
    for (let k = 0; k < ring.length; k += 2) { cx += ring[k]; cy += ring[k + 1] }
    const t = this.tile(Math.floor(cx / n / CELL), Math.floor(cy / n / CELL))
    const ox = t.i * CELL, oy = t.j * CELL
    const rec = [Math.round(buildingHeight(floors) * 10)]
    for (let k = 0; k < ring.length; k += 2) rec.push(Math.round((ring[k] - ox) / UNIT), Math.round((ring[k + 1] - oy) / UNIT))
    t.b.push(rec)
  }

  addTree(lon, lat, h, perimeterCm) {
    const t = this.tile(Math.floor(lon / CELL), Math.floor(lat / CELL))
    t.t.push([
      Math.round((lon - t.i * CELL) / UNIT),
      Math.round((lat - t.j * CELL) / UNIT),
      Math.round(Math.min(h, 40) * 10),
      Math.round(crownRadius(h, perimeterCm) * 10),
    ])
  }

  /** Fuente de agua potable. */
  addFountain(lon, lat) {
    const t = this.tile(Math.floor(lon / CELL), Math.floor(lat / CELL))
    t.f.push([Math.round((lon - t.i * CELL) / UNIT), Math.round((lat - t.j * CELL) / UNIT)])
  }

  /**
   * Añade una calle. points: lista de [gx, gy] (coordenadas enteras globales en millonésimas de grado)
   * o null donde falta un nodo. Se trocea por teselas según el punto medio de cada tramo; los extremos
   * compartidos tienen la misma coordenada global en las dos teselas, y así la app las vuelve a unir.
   */
  addWay(points, kind) {
    let run = null
    let runKey = null
    let prev = null
    for (const p of points) {
      if (!p) { prev = null; run = null; runKey = null; continue }
      const [gx, gy] = p
      if (prev) {
        const mi = Math.floor((prev[0] + gx) / 2 / PER_TILE)
        const mj = Math.floor((prev[1] + gy) / 2 / PER_TILE)
        const key = `${mi}_${mj}`
        if (key !== runKey) {
          run = [kind, prev[0] - mi * PER_TILE, prev[1] - mj * PER_TILE]
          this.tile(mi, mj).w.push(run)
          runKey = key
        }
        run.push(gx - mi * PER_TILE, gy - mj * PER_TILE)
      }
      prev = p
    }
  }

  /** Archivos a escribir: { 'i_j.json': contenido, ..., 'index.json': índice }. */
  files(updated) {
    const out = {}
    for (const [key, t] of this.tiles) out[`${key}.json`] = JSON.stringify(t.f.length ? { b: t.b, t: t.t, w: t.w, f: t.f } : { b: t.b, t: t.t, w: t.w })
    out['index.json'] = JSON.stringify({ cell: CELL, unit: UNIT, updated, tiles: [...this.tiles.keys()].sort() })
    return out
  }
}

/** Coordenada global entera de un punto lon/lat. */
export const toGlobal = (lon, lat) => [Math.round(lon / UNIT), Math.round(lat / UNIT)]

/** Lee una línea posList del GML del Catastro: devuelve los números o null si no es una. */
export function parsePosList(line) {
  const p = line.indexOf('<gml:posList')
  if (p === -1) return null
  return line.slice(line.indexOf('>', p) + 1, line.indexOf('</gml:posList>')).trim().split(/\s+/).map(Number)
}

/** Lee el número de plantas sobre rasante de una línea del GML, o null si no es esa etiqueta. */
export function parseFloors(line) {
  const tag = '<bu-ext2d:numberOfFloorsAboveGround>'
  const f = line.indexOf(tag)
  if (f === -1) return null
  return parseInt(line.slice(f + tag.length), 10) || 0
}

/**
 * Índice de las columnas de la cabecera de un CSV. Si falta alguna de las necesarias (el Ayuntamiento
 * cambió el formato), falla con un mensaje claro en vez de generar datos vacíos.
 */
export function csvColumns(headerLine, required, sep = ';') {
  const head = Object.fromEntries(headerLine.split(sep).map((h, i) => [h.replace(/^\uFEFF/, '').trim(), i]))
  const missing = required.filter((c) => !(c in head))
  if (missing.length) throw new Error(`Faltan columnas en el CSV: ${missing.join(', ')}`)
  return head
}

/**
 * Mínimos para Madrid, en torno a la mitad de lo que hay (dic. 2026: 555 431 edificios, 784 796 árboles,
 * 371 609 calles, 2588 fuentes, 4397 teselas). Por debajo, la descarga salió mal y no se publica.
 */
export const MINIMUMS = { edificios: 250000, árboles: 350000, calles: 150000, fuentes: 1000, teselas: 3000 }

/** Comprueba los recuentos; si alguno no llega al mínimo, falla (GitHub Actions no publica). */
export function checkMinimums(counts, minimums = MINIMUMS) {
  const low = Object.entries(minimums).filter(([k, min]) => !(counts[k] >= min))
  if (low.length) throw new Error('Datos incompletos: ' + low.map(([k, min]) => `${k} ${counts[k] ?? 0} (mínimo ${min})`).join(', '))
}
