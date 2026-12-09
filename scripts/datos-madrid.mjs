// Prepara los datos de Madrid para la web: edificios (Catastro) y árboles (Ayuntamiento).
// Descarga las fuentes si no están en data-raw/, y escribe teselas JSON en public/data/madrid/.
// Uso: npm run data   (lo ejecuta GitHub Actions en cada publicación y una vez al mes)
import { createWriteStream, existsSync, mkdirSync, rmSync, writeFileSync, createReadStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
import proj4 from 'proj4'
import unzipper from 'unzipper'

const here = dirname(fileURLToPath(import.meta.url))
const raw = join(here, '..', 'data-raw')
const out = join(here, '..', 'public', 'data', 'madrid')
const CELL = 0.005 // grados por tesela (~420 m x 555 m)
const UNIT = 1e-6 // coordenadas guardadas en millonésimas de grado relativas a la tesela

const CATASTRO_URL = 'https://www.catastro.hacienda.gob.es/INSPIRE/Buildings/28/28900-MADRID/A.ES.SDGC.BU.28900.zip'
const ARBOLADO_API = 'https://datos.gob.es/apidata/catalog/dataset/l01280796-arbolado-en-parques-y-zonas-verdes-de-madrid-detalle1.json'

const utm30 = '+proj=utm +zone=30 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs'
const toWgs = proj4(utm30, 'WGS84')

async function download(url, file) {
  if (existsSync(file)) return
  console.log('Descargando', url)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${res.status} al descargar ${url}`)
  await pipeline(Readable.fromWeb(res.body), createWriteStream(file))
}

async function arboladoUrl() {
  const r = await (await fetch(ARBOLADO_API)).json()
  const d = r.result.items[0].distribution.map((x) => x.accessURL).find((u) => /\.csv$/i.test(u))
  if (!d) throw new Error('No se encontró el CSV del arbolado en datos.gob.es')
  return d
}

const tiles = new Map()
function tileFor(lon, lat) {
  const i = Math.floor(lon / CELL)
  const j = Math.floor(lat / CELL)
  const key = `${i}_${j}`
  let t = tiles.get(key)
  if (!t) tiles.set(key, (t = { i, j, b: [], t: [], w: [] }))
  return t
}

function ringArea(pts) {
  let a = 0
  for (let k = 0, n = pts.length / 2, m = n - 1; k < n; m = k++) a += pts[m * 2] * pts[k * 2 + 1] - pts[k * 2] * pts[m * 2 + 1]
  return Math.abs(a / 2)
}

async function edificios() {
  const zip = join(raw, 'catastro-madrid.zip')
  await download(CATASTRO_URL, zip)
  const dir = await unzipper.Open.file(zip)
  const entry = dir.files.find((f) => f.path.endsWith('buildingpart.gml'))
  const rl = createInterface({ input: entry.stream().setEncoding('latin1'), crlfDelay: Infinity })
  let pos = null
  let n = 0
  let kept = 0
  for await (const line of rl) {
    const p = line.indexOf('<gml:posList')
    if (p !== -1 && pos === null) {
      // Solo el anillo exterior (el primero de cada parte); los patios interiores se ignoran.
      pos = line.slice(line.indexOf('>', p) + 1, line.indexOf('</gml:posList>')).trim()
      continue
    }
    const f = line.indexOf('<bu-ext2d:numberOfFloorsAboveGround>')
    if (f !== -1) {
      const floors = parseInt(line.slice(f + 36), 10) || 0
      if (pos && floors > 0) {
        const v = pos.split(/\s+/).map(Number)
        if (ringArea(v) >= 6) {
          const ll = []
          for (let k = 0; k + 1 < v.length; k += 2) {
            const [lon, lat] = toWgs.forward([v[k], v[k + 1]])
            ll.push(lon, lat)
          }
          ll.length -= 2 // el último punto repite el primero
          let cx = 0, cy = 0
          for (let k = 0; k < ll.length; k += 2) { cx += ll[k]; cy += ll[k + 1] }
          const t = tileFor(cx / (ll.length / 2), cy / (ll.length / 2))
          const ox = t.i * CELL, oy = t.j * CELL
          const rec = [Math.round((floors * 3 + 1) * 10)]
          for (let k = 0; k < ll.length; k += 2) rec.push(Math.round((ll[k] - ox) / UNIT), Math.round((ll[k + 1] - oy) / UNIT))
          t.b.push(rec)
          kept++
        }
      }
      pos = null
      if (++n % 200000 === 0) console.log(`  ${n} partes de edificio leídas`)
    }
  }
  console.log(`Edificios: ${kept} partes con altura de ${n}`)
}

async function arboles() {
  const csv = join(raw, 'arbolado.csv')
  await download(await arboladoUrl(), csv)
  const rl = createInterface({ input: createReadStream(csv, { encoding: 'utf8' }), crlfDelay: Infinity })
  let head = null
  let kept = 0
  for await (const line of rl) {
    const c = line.split(';')
    if (!head) { head = Object.fromEntries(c.map((h, i) => [h.replace(/^﻿/, '').trim(), i])); continue }
    const x = parseFloat(c[head.X]), y = parseFloat(c[head.Y])
    const h = parseFloat((c[head.ALTURA_TOTAL] || '').replace(',', '.'))
    const per = parseFloat((c[head.PERIMETRO] || '').replace(',', '.')) || 0
    if (!isFinite(x) || !isFinite(y) || !(h >= 2)) continue
    const [lon, lat] = toWgs.forward([x, y])
    const r = Math.max(1, Math.min(9, (h * 0.28 + (per > 0 ? 0.6 + per / 60 : h * 0.28)) / 2))
    const t = tileFor(lon, lat)
    t.t.push([Math.round((lon - t.i * CELL) / UNIT), Math.round((lat - t.j * CELL) / UNIT), Math.round(Math.min(h, 40) * 10), Math.round(r * 10)])
    kept++
  }
  console.log(`Árboles: ${kept}`)
}

// ---------- Calles peatonales (OpenStreetMap, extracto de Geofabrik) ----------
const OSM_URL = 'https://download.geofabrik.de/europe/spain/madrid-latest.osm.pbf'
const MADRID_BBOX = [-3.89, 40.31, -3.52, 40.65]
// Tipo de vía → código: 0 senda o calle peatonal (sin acera), 1 calle normal, 2 calle ancha, 3 avenida.
const KIND = {
  footway: 0, pedestrian: 0, path: 0, steps: 0, track: 0, cycleway: 0, corridor: 0, living_street: 0,
  residential: 1, service: 1, unclassified: 1,
  tertiary: 2, tertiary_link: 2,
  secondary: 3, secondary_link: 3, primary: 3, primary_link: 3,
}
const PER_TILE = Math.round(CELL / UNIT) // 5000 unidades por tesela

async function calles() {
  const file = join(raw, 'madrid.osm.pbf')
  await download(OSM_URL, file)
  const { createOSMStream } = await import('osm-pbf-parser-node')
  const [w, s, e, n] = MADRID_BBOX
  const nodes = new Map() // id → coordenada empaquetada (gx + 5e6) * 1e8 + gy, en millonésimas de grado
  let ways = 0
  for await (const item of createOSMStream(file, { withTags: { node: false, way: ['highway', 'foot', 'access'], relation: false } })) {
    if (item.type === 'node') {
      if (item.lon >= w && item.lon <= e && item.lat >= s && item.lat <= n) {
        nodes.set(item.id, (Math.round(item.lon / UNIT) + 5e6) * 1e8 + Math.round(item.lat / UNIT))
      }
    } else if (item.type === 'way') {
      const t = item.tags
      if (!t || !(t.highway in KIND) || /^(no|private)$/.test(t.foot || '') || (/^(no|private)$/.test(t.access || '') && !/^(yes|designated|permissive)$/.test(t.foot || ''))) continue
      const kind = KIND[t.highway]
      // Trocea la vía por teselas (según el punto medio de cada tramo).
      let run = null
      let runKey = null
      let prev = null
      for (const ref of item.refs) {
        const pk = nodes.get(ref)
        if (pk === undefined) { prev = null; run = null; runKey = null; continue }
        const gx = Math.floor(pk / 1e8) - 5e6
        const gy = pk % 1e8
        if (prev) {
          const mi = Math.floor((prev[0] + gx) / 2 / PER_TILE)
          const mj = Math.floor((prev[1] + gy) / 2 / PER_TILE)
          const key = `${mi}_${mj}`
          if (key !== runKey) {
            const tile = tiles.get(key) ?? (tiles.set(key, { i: mi, j: mj, b: [], t: [], w: [] }), tiles.get(key))
            tile.w ??= []
            run = [kind, prev[0] - mi * PER_TILE, prev[1] - mj * PER_TILE]
            tile.w.push(run)
            runKey = key
          }
          run.push(gx - mi * PER_TILE, gy - mj * PER_TILE)
        }
        prev = [gx, gy]
      }
      ways++
    }
  }
  console.log(`Calles: ${ways} vías peatonales (${nodes.size} nodos en el municipio)`)
}

mkdirSync(raw, { recursive: true })
await edificios()
await arboles()
await calles()

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
let bytes = 0
const keys = []
for (const [key, t] of tiles) {
  const json = JSON.stringify({ b: t.b, t: t.t, w: t.w ?? [] })
  writeFileSync(join(out, `${key}.json`), json)
  bytes += json.length
  keys.push(key)
}
writeFileSync(join(out, 'index.json'), JSON.stringify({ cell: CELL, unit: UNIT, updated: new Date().toISOString().slice(0, 10), tiles: keys.sort() }))
console.log(`Teselas: ${keys.length}, ${(bytes / 1e6).toFixed(1)} MB en total`)
