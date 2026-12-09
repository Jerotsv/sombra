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

describe('calles fuera de Madrid (Overpass)', () => {
  const overpassJson = { elements: [{ type: 'way', nodes: [1, 2], tags: { highway: 'footway' }, geometry: [{ lon: 2.17, lat: 41.38 }, { lon: 2.171, lat: 41.38 }] }, { type: 'node' }] }

  it('lee las vías de la respuesta', async () => {
    serve(new TileSet(), { 'overpass-api.de': () => new Response(JSON.stringify(overpassJson)) })
    const { walkableWays } = await load()
    const ways = await walkableWays(around(2.17, 41.38))
    expect(ways).toEqual([{ ids: [1, 2], nodes: [[2.17, 41.38], [2.171, 41.38]], kind: 'footway' }])
  })

  it('si el primer servidor está saturado, prueba el segundo', async () => {
    const fetchMock = serve(new TileSet(), {
      'overpass-api.de': () => new Response('# 502 Gateway Timeout', { status: 502 }),
      'private.coffee': () => new Response(JSON.stringify(overpassJson)),
    })
    const { walkableWays } = await load()
    expect(await walkableWays(around(2.17, 41.38))).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('si los dos fallan, da un error', async () => {
    serve(new TileSet(), {
      'overpass-api.de': () => new Response('busy', { status: 502 }),
      'private.coffee': () => new Response('<?xml version="1.0"?><osm/>'),
    })
    const { walkableWays } = await load()
    await expect(walkableWays(around(2.17, 41.38))).rejects.toThrow()
  })
})
