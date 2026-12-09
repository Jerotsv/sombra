// Prepara los datos de Madrid para la web: edificios (Catastro), árboles (Ayuntamiento) y calles (OpenStreetMap).
// Descarga las fuentes si no están en data-raw/ y escribe teselas JSON en public/data/madrid/.
// Uso: npm run data   (lo ejecuta GitHub Actions en cada publicación y una vez al mes)
// La lógica está en datos-lib.mjs, que tiene sus tests.
import { createWriteStream, existsSync, mkdirSync, rmSync, writeFileSync, createReadStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
import proj4 from 'proj4'
import unzipper from 'unzipper'
import { TileSet, UNIT, parseFloors, parseNum, parsePosList, ringArea, toGlobal, walkKind } from './datos-lib.mjs'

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
    const x = parseNum(c[head.X]), y = parseNum(c[head.Y])
    const h = parseNum(c[head.ALTURA_TOTAL])
    const per = parseNum(c[head.PERIMETRO]) || 0
    if (!isFinite(x) || !isFinite(y) || !(h >= 2)) continue
    const [lon, lat] = toWgs.forward([x, y])
    tiles.addTree(lon, lat, h, per)
    kept++
  }
  console.log(`Árboles: ${kept}`)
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
}

mkdirSync(raw, { recursive: true })
await edificios()
await arboles()
await calles()

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
const files = tiles.files(new Date().toISOString().slice(0, 10))
let bytes = 0
for (const [name, json] of Object.entries(files)) {
  writeFileSync(join(out, name), json)
  bytes += json.length
}
console.log(`Teselas: ${Object.keys(files).length - 1}, ${(bytes / 1e6).toFixed(1)} MB en total`)
