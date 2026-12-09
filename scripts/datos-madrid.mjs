// Prepara los datos de Madrid para la web: edificios (Catastro), árboles (Ayuntamiento) y calles (OpenStreetMap).
// Descarga las fuentes si no están en data-raw/ y escribe teselas JSON en public/data/madrid/.
// Uso: npm run data   (lo ejecuta GitHub Actions en cada publicación y una vez al mes)
// La lógica está en datos-lib.mjs, que tiene sus tests.
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, writeFileSync, createReadStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
import proj4 from 'proj4'
import unzipper from 'unzipper'
import { TileSet, UNIT, checkMinimums, csvColumns, parseFloors, parseNum, parsePosList, ringArea, toGlobal, walkKind } from './datos-lib.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const raw = join(here, '..', 'data-raw')
const out = join(here, '..', 'public', 'data', 'madrid')

const CATASTRO_URL = 'https://www.catastro.hacienda.gob.es/INSPIRE/Buildings/28/28900-MADRID/A.ES.SDGC.BU.28900.zip'
const ARBOLADO_API = 'https://datos.gob.es/apidata/catalog/dataset/l01280796-arbolado-en-parques-y-zonas-verdes-de-madrid-detalle1.json'
const OSM_URL = 'https://download.geofabrik.de/europe/spain/madrid-latest.osm.pbf'
const MADRID_BBOX = [-3.89, 40.31, -3.52, 40.65]

const utm30 = '+proj=utm +zone=30 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs'
const toWgs = proj4(utm30, 'WGS84')
const tiles = new TileSet()

/** Tiempo máximo de cada descarga (el extracto de OpenStreetMap pesa cientos de MB). */
const DOWNLOAD_MS = 20 * 60_000
const TRIES = 3

/**
 * Descarga a un archivo, salvo que ya esté en data-raw (caché de un mes). `url` puede ser una función:
 * así solo se busca la dirección si hace falta descargar. Se escribe en «.part» y se renombra al
 * terminar: una descarga cortada nunca queda como si estuviera completa.
 */
async function download(url, file) {
  if (existsSync(file)) return
  const src = typeof url === 'function' ? await url() : url
  const part = file + '.part'
  for (let i = 1; ; i++) {
    try {
      console.log('Descargando', src, i > 1 ? `(intento ${i})` : '')
      const res = await fetch(src, { signal: AbortSignal.timeout(DOWNLOAD_MS) })
      if (!res.ok) throw new Error(`${res.status} al descargar ${src}`)
      await pipeline(Readable.fromWeb(res.body), createWriteStream(part))
      renameSync(part, file)
      return
    } catch (e) {
      rmSync(part, { force: true })
      if (i >= TRIES) throw new Error(`No se pudo descargar ${src}: ${e.message}`)
      await new Promise((r) => setTimeout(r, 10_000 * i))
    }
  }
}

async function arboladoUrl() {
  const r = await (await fetch(ARBOLADO_API, { signal: AbortSignal.timeout(60_000) })).json()
  const d = r.result.items[0].distribution.map((x) => x.accessURL).find((u) => /\.csv$/i.test(u))
  if (!d) throw new Error('No se encontró el CSV del arbolado en datos.gob.es')
  return d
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
    // Solo el anillo exterior (el primero de cada parte); los patios interiores se ignoran.
    if (pos === null) {
      const p = parsePosList(line)
      if (p) { pos = p; continue }
    }
    const floors = parseFloors(line)
    if (floors === null) continue
    if (pos && floors > 0 && ringArea(pos) >= 6) {
      const ll = []
      for (let k = 0; k + 1 < pos.length; k += 2) ll.push(...toWgs.forward([pos[k], pos[k + 1]]))
      if (ll.length >= 4 && ll[0] === ll[ll.length - 2] && ll[1] === ll[ll.length - 1]) ll.length -= 2 // quita el punto de cierre
      tiles.addBuilding(ll, floors)
      kept++
    }
    pos = null
    if (++n % 200000 === 0) console.log(`  ${n} partes de edificio leídas`)
  }
  console.log(`Edificios: ${kept} partes con altura de ${n}`)
  return kept
}

async function arboles() {
  const csv = join(raw, 'arbolado.csv')
  await download(arboladoUrl, csv)
  const rl = createInterface({ input: createReadStream(csv, { encoding: 'utf8' }), crlfDelay: Infinity })
  let head = null
  let kept = 0
  for await (const line of rl) {
    const c = line.split(';')
    if (!head) { head = csvColumns(line, ['X', 'Y', 'ALTURA_TOTAL', 'PERIMETRO']); continue }
    const x = parseNum(c[head.X]), y = parseNum(c[head.Y])
    const h = parseNum(c[head.ALTURA_TOTAL])
    const per = parseNum(c[head.PERIMETRO]) || 0
    if (!isFinite(x) || !isFinite(y) || !(h >= 2)) continue
    const [lon, lat] = toWgs.forward([x, y])
    tiles.addTree(lon, lat, h, per)
    kept++
  }
  console.log(`Árboles: ${kept}`)
  return kept
}

async function calles() {
  const file = join(raw, 'madrid.osm.pbf')
  await download(OSM_URL, file)
  const { createOSMStream } = await import('osm-pbf-parser-node')
  const [w, s, e, n] = MADRID_BBOX
  const nodes = new Map() // id → [gx, gy], solo los del municipio
  let ways = 0
  let fountains = 0
  for await (const item of createOSMStream(file, { withTags: { node: ['amenity'], way: ['highway', 'foot', 'access'], relation: false } })) {
    if (item.type === 'node') {
      if (item.lon >= w && item.lon <= e && item.lat >= s && item.lat <= n) {
        nodes.set(item.id, toGlobal(item.lon, item.lat))
        if (item.tags?.amenity === 'drinking_water') { tiles.addFountain(item.lon, item.lat); fountains++ }
      }
    } else if (item.type === 'way') {
      const kind = walkKind(item.tags)
      if (kind === null) continue
      tiles.addWay(item.refs.map((ref) => nodes.get(ref) ?? null), kind)
      ways++
    }
  }
  console.log(`Fuentes: ${fountains}`)
  console.log(`Calles: ${ways} vías peatonales (${nodes.size} nodos en el municipio, unidad ${UNIT}°)`)
  return { ways, fountains }
}

mkdirSync(raw, { recursive: true })
const counts = { edificios: await edificios(), árboles: await arboles() }
const streets = await calles()

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
const files = tiles.files(new Date().toISOString().slice(0, 10))
// Antes de escribir nada: si alguna fuente llegó casi vacía, se para (y no se publica).
checkMinimums({ ...counts, calles: streets.ways, fuentes: streets.fountains, teselas: Object.keys(files).length - 1 })
let bytes = 0
for (const [name, json] of Object.entries(files)) {
  writeFileSync(join(out, name), json)
  bytes += json.length
}
console.log(`Teselas: ${Object.keys(files).length - 1}, ${(bytes / 1e6).toFixed(1)} MB en total`)
