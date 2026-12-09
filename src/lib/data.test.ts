import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TileSet, toGlobal, CELL } from '../../scripts/datos-lib.mjs'
import type { BBox } from './geo'

// Cada test carga el módulo de nuevo: data.ts guarda en memoria el índice y las teselas.
async function load() {
  vi.resetModules()
  return import('./data')
}

function serve(ts: TileSet, extra: Record<string, (init?: RequestInit) => Response> = {}) {
  const files = ts.files('2026-12-09')
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    for (const [pattern, handler] of Object.entries(extra)) if (url.includes(pattern)) return handler(init)
    const name = url.split('/').pop()!
    if (url.includes('/data/madrid/') && files[name]) return new Response(files[name])
    return new Response('no', { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const around = (lon: number, lat: number, d = 0.001): BBox => [lon - d, lat - d, lon + d, lat + d]

beforeEach(() => vi.unstubAllGlobals())
afterEach(() => vi.unstubAllGlobals())

describe('teselas de Madrid', () => {
  it('descodifica edificios, árboles y calles', async () => {
    const ts = new TileSet()
    ts.addBuilding([-3.70310, 40.41610, -3.70300, 40.41610, -3.70300, 40.41620], 4)
    ts.addTree(-3.7032, 40.4162, 10, 90)
    ts.addWay([toGlobal(-3.7033, 40.4160), toGlobal(-3.7031, 40.4160)], 2)
    serve(ts)
    const { madridFeatures } = await load()
    const f = await madridFeatures(around(-3.7031, 40.4161, 0.0004))
    expect(f.buildings).toHaveLength(1)
    expect(f.buildings[0].h).toBe(13)
    expect(f.buildings[0].ring[0][0]).toBeCloseTo(-3.7031, 6)
    expect(f.trees[0]).toMatchObject({ h: 10 })
    expect(f.trees[0].p[1]).toBeCloseTo(40.4162, 6)
    expect(f.ways[0].kind).toBe('tertiary')
    expect(f.ways[0].ids[0]).toBe(toGlobal(-3.7033, 40.4160).join(','))
    expect(f.covered).toBe(f.total)
    expect(f.fountains).toEqual([])
  })

  it('descodifica las fuentes', async () => {
    const ts = new TileSet()
    ts.addFountain(-3.7032, 40.4161)
    serve(ts)
    const { madridFeatures } = await load()
    const f = await madridFeatures(around(-3.7031, 40.4161, 0.0004))
    expect(f.fountains).toHaveLength(1)
    expect(f.fountains[0][0]).toBeCloseTo(-3.7032, 6)
    expect(f.fountains[0][1]).toBeCloseTo(40.4161, 6)
  })

  it('la misma calle partida en dos teselas comparte el nodo del borde', async () => {
    const ts = new TileSet()
    const edge = Math.ceil(-3.7031 / CELL) * CELL // borde entre dos teselas
    ts.addWay([toGlobal(edge - 0.0002, 40.4160), toGlobal(edge + 0.00001, 40.4160), toGlobal(edge + 0.0002, 40.4160)], 1)
    serve(ts)
    const { madridFeatures } = await load()
    const f = await madridFeatures(around(edge, 40.4160))
    expect(f.ways).toHaveLength(2)
    const ends = f.ways.map((w) => [w.ids[0], w.ids[w.ids.length - 1]])
    expect(ends[0].some((id) => ends[1].includes(id))).toBe(true)
  })

  it('sin teselas en la zona, la cobertura es cero', async () => {
    serve(new TileSet())
    const { madridFeatures } = await load()
    const f = await madridFeatures(around(2.17, 41.38))
    expect(f.covered).toBe(0)
    expect(f.buildings).toEqual([])
  })

  it('si no hay índice (sin conexión), no falla', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    const { madridFeatures, madridIndex } = await load()
    expect(await madridIndex()).toBeNull()
    expect((await madridFeatures(around(-3.7, 40.4))).covered).toBe(0)
  })

  it('si el índice falla, no se recuerda: el siguiente intento lo vuelve a pedir', async () => {
    const ts = new TileSet()
    ts.addTree(-3.7032, 40.4162, 10, 90)
    const files = ts.files('2026-12-09')
    let online = false
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (!online) throw new TypeError('offline')
      return new Response(files[url.split('/').pop()!] ?? 'no', { status: files[url.split('/').pop()!] ? 200 : 404 })
    }))
    const { madridIndex } = await load()
    expect(await madridIndex()).toBeNull()
    online = true
    expect(await madridIndex()).not.toBeNull()
  })

  it('si una tesela falla, la zona da el error «network» y el siguiente intento la vuelve a pedir', async () => {
    const ts = new TileSet()
    ts.addTree(-3.7032, 40.4162, 10, 90)
    const files = ts.files('2026-12-09')
    let tileFails = true
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const name = url.split('/').pop()!
      if (name !== 'index.json' && tileFails) throw new TypeError('se cortó la conexión')
      return files[name] ? new Response(files[name]) : new Response('no', { status: 404 })
    }))
    const { madridFeatures } = await load()
    const box = around(-3.7032, 40.4162, 0.0002)
    await expect(madridFeatures(box)).rejects.toThrow('network')
    tileFails = false
    expect((await madridFeatures(box)).trees).toHaveLength(1)
  })

  it('pide cada tesela una sola vez', async () => {
    const ts = new TileSet()
    ts.addTree(-3.7032, 40.4162, 10, 90)
    const fetchMock = serve(ts)
    const { madridFeatures } = await load()
    await madridFeatures(around(-3.7032, 40.4162, 0.0002))
    await madridFeatures(around(-3.7032, 40.4162, 0.0002))
    expect(fetchMock.mock.calls.filter(([u]) => String(u).endsWith('.json') && !String(u).endsWith('index.json'))).toHaveLength(1)
  })
})

describe('fuera de Madrid: OpenStreetMap (Overpass)', () => {
  const street = { type: 'way', id: 9, nodes: [1, 2], tags: { highway: 'footway' }, geometry: [{ lon: 2.17, lat: 41.38 }, { lon: 2.171, lat: 41.38 }] }
  const overpassJson = { elements: [street, { type: 'node' }] }
  const square = (lon: number, tags: Record<string, string>, id = 1) => ({
    type: 'way', id, tags,
    geometry: [{ lon, lat: 41.38 }, { lon: lon + 0.0001, lat: 41.38 }, { lon: lon + 0.0001, lat: 41.3801 }, { lon, lat: 41.38 }],
  })

  it('una sola consulta pide calles, edificios, árboles y fuentes', async () => {
    const { osmQuery } = await load()
    const q = osmQuery([2.16, 41.37, 2.18, 41.39])
    for (const part of ['way["highway"', 'way["building"]', 'way["building:part"]', 'node["natural"="tree"]', 'node["amenity"="drinking_water"]', '(41.37,2.16,41.39,2.18)']) expect(q).toContain(part)
  })

  it('lee las vías de la respuesta', async () => {
    serve(new TileSet(), { 'overpass-api.de': () => new Response(JSON.stringify(overpassJson)) })
    const { osmArea } = await load()
    const a = await osmArea(around(2.17, 41.38))
    expect(a.ways).toEqual([{ ids: [1, 2], nodes: [[2.17, 41.38], [2.171, 41.38]], kind: 'footway' }])
  })

  it('la consulta incluye las vías de acceso restringido abiertas a peatones y los edificios de alrededor', async () => {
    const { osmQuery } = await load()
    const q = osmQuery([2.16, 41.37, 2.18, 41.39])
    expect(q).toContain('["foot"~"^(yes|designated|permissive)$"]')
    // los edificios, con unos 100 m de margen: su sombra puede caer en la zona
    expect(q).toContain('way["building"](41.369,2.159,41.391,2.181)')
  })

  it('una vía de acceso privado pero abierta a peatones sí vale (como en Madrid)', async () => {
    const { parseOsm } = await load()
    const a = parseOsm([{ ...street, tags: { highway: 'footway', access: 'private', foot: 'yes' } }])
    expect(a.ways).toHaveLength(1)
  })

  it('sin ids de nodo, las calles se unen por la coordenada', async () => {
    const { parseOsm } = await load()
    const a = parseOsm([
      { type: 'way', id: 1, tags: { highway: 'footway' }, geometry: [{ lon: 2.17, lat: 41.38 }, { lon: 2.171, lat: 41.38 }] },
      { type: 'way', id: 2, tags: { highway: 'footway' }, geometry: [{ lon: 2.171, lat: 41.38 }, { lon: 2.172, lat: 41.38 }] },
    ])
    expect(a.ways[0].ids[1]).toBe(a.ways[1].ids[0])
    expect(a.ways[0].ids[0]).not.toBe(a.ways[1].ids[1])
  })

  it('el tiempo total está limitado: agotado, da «osm-busy» sin seguir probando', async () => {
    const fetchMock = serve(new TileSet())
    const { osmArea } = await load()
    await expect(osmArea(around(2.17, 41.38), { budget: 0 })).rejects.toThrow('osm-busy')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('descarta las vías prohibidas a pie y las que no son para andar', async () => {
    const { parseOsm } = await load()
    const a = parseOsm([
      { ...street, tags: { highway: 'footway', access: 'private' } },
      { ...street, tags: { highway: 'motorway' } },
      { ...street, tags: { highway: 'residential', foot: 'no' } },
    ])
    expect(a.ways).toHaveLength(0)
  })

  it('altura del edificio: la etiqueta height, si no las plantas', async () => {
    const { osmHeight } = await load()
    expect(osmHeight({ building: 'yes', height: '21.5' })).toBe(21.5)
    expect(osmHeight({ building: 'yes', height: '12 m' })).toBe(12)
    expect(osmHeight({ building: 'yes', 'building:levels': '5' })).toBe(16)
    expect(osmHeight({ building: 'yes' })).toBeNull()
  })

  it('sin altura, usa la mediana de los edificios medidos de la zona', async () => {
    const { parseOsm } = await load()
    const measured = [3, 4, 5, 5, 6].map((lv, i) => square(2.17 + i * 0.001, { building: 'yes', 'building:levels': String(lv) }, i))
    const a = parseOsm([...measured, square(2.18, { building: 'apartments' }, 99)])
    expect(a.buildings).toHaveLength(6)
    expect(a.buildings[5].h).toBe(16) // mediana: 5 plantas
    expect(a.buildings[5].ring).toHaveLength(3) // sin repetir el primer punto
    expect(a.measured).toBe(5)
  })

  it('con pocos edificios medidos, estima por el tipo', async () => {
    const { parseOsm } = await load()
    const a = parseOsm([square(2.17, { building: 'house' }), square(2.171, { building: 'garage' }), square(2.172, { building: 'yes' })])
    expect(a.buildings.map((b) => b.h)).toEqual([7, 3, 10])
  })

  it('lee árboles y fuentes', async () => {
    const { parseOsm } = await load()
    const a = parseOsm([
      { type: 'node', id: 1, lon: 2.17, lat: 41.38, tags: { natural: 'tree', height: '12' } },
      { type: 'node', id: 2, lon: 2.171, lat: 41.38, tags: { natural: 'tree', diameter_crown: '6' } },
      { type: 'node', id: 3, lon: 2.172, lat: 41.38, tags: { amenity: 'drinking_water' } },
    ])
    expect(a.trees[0]).toMatchObject({ p: [2.17, 41.38], h: 12 })
    expect(a.trees[0].r).toBeGreaterThan(1)
    expect(a.trees[1]).toMatchObject({ h: 8, r: 3 })
    expect(a.fountains).toEqual([[2.172, 41.38]])
  })

  it('si el primer servidor está saturado, prueba el segundo', async () => {
    const fetchMock = serve(new TileSet(), {
      'overpass-api.de': () => new Response('# 502 Gateway Timeout', { status: 502 }),
      'private.coffee': () => new Response(JSON.stringify(overpassJson)),
    })
    const { osmArea } = await load()
    expect((await osmArea(around(2.17, 41.38))).ways).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('una respuesta a medias (se quedó sin tiempo) no vale: prueba el siguiente', async () => {
    const fetchMock = serve(new TileSet(), {
      'overpass-api.de': () => new Response(JSON.stringify({ elements: [], remark: 'runtime error: Query timed out in "query" at line 1' })),
      'private.coffee': () => new Response(JSON.stringify(overpassJson)),
    })
    const { osmArea } = await load()
    expect((await osmArea(around(2.17, 41.38))).ways).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('si todos fallan, da un error', async () => {
    const fetchMock = serve(new TileSet(), {
      'overpass-api.de': () => new Response('busy', { status: 502 }),
      'private.coffee': () => new Response('<?xml version="1.0"?><osm/>'),
      'mail.ru': () => new Response(JSON.stringify({ error: 'Your queries are banned' })),
      'kumi.systems': () => new Response('busy', { status: 504 }),
    })
    const { osmArea } = await load()
    await expect(osmArea(around(2.17, 41.38), { retryPause: 0 })).rejects.toThrow('osm-busy')
    expect(fetchMock).toHaveBeenCalledTimes(8) // dos vueltas por los cuatro servidores
  })

  it('si todos están saturados, da una segunda vuelta tras una pausa', async () => {
    let calls = 0
    serve(new TileSet(), {
      'overpass-api.de': () => (++calls > 1 ? new Response(JSON.stringify(overpassJson)) : new Response('busy', { status: 429 })),
      'private.coffee': () => new Response('busy', { status: 429 }),
      'mail.ru': () => new Response('busy', { status: 429 }),
      'kumi.systems': () => new Response('busy', { status: 429 }),
    })
    const { osmArea } = await load()
    expect((await osmArea(around(2.17, 41.38), { retryPause: 0 })).ways).toHaveLength(1)
  })
})
