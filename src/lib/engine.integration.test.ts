// Prueba el motor completo (datos → sombras → ruta) con un barrio de mentira, sin red.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TileSet, toGlobal } from '../../scripts/datos-lib.mjs'
import { LocalProjection, type LngLat } from './geo'

const origin: LngLat = [-3.7035, 40.416]
const proj = new LocalProjection(origin)
const at = (x: number, y: number) => proj.toLngLat([x, y])
const g = (x: number, y: number) => toGlobal(...at(x, y))

/**
 * Dos caminos peatonales de W (0,0) a E (200,0):
 * - el recto, por y = 0, al sol;
 * - el rodeo, por y = 20 (240 m, +20 %), a la sombra de un bloque alto entre los dos.
 * A mediodía de julio el sol está al sur y la sombra cae hacia el norte, sobre el rodeo.
 */
function barrio() {
  const ts = new TileSet()
  ts.addWay([g(0, 0), g(100, 0), g(200, 0)], 0)
  ts.addWay([g(0, 0), g(0, 20), g(100, 20), g(200, 20), g(200, 0)], 0)
  const ring = [at(-5, 6), at(205, 6), at(205, 15), at(-5, 15)].flat()
  ts.addBuilding(ring, 6) // 19 m
  return ts
}

/**
 * Sirve las teselas del barrio y, alrededor, teselas de relleno. Por defecto el relleno es Madrid
 * (con un árbol de 0 m, que no da sombra); con streetsOnly son como las de los municipios de
 * alrededor de Madrid, que solo traen calles.
 */
function serve(ts: TileSet, overpass?: () => Response, { streetsOnly = false } = {}) {
  const files = ts.files('2026-12-09')
  const keys = new Set(JSON.parse(files['index.json']).tiles as string[])
  // Para que la zona cuente como «datos completos», todas las teselas alrededor existen (vacías si hace falta).
  for (let i = -745; i <= -737; i++) for (let j = 8078; j <= 8088; j++) keys.add(`${i}_${j}`)
  const index = JSON.stringify({ ...JSON.parse(files['index.json']), tiles: [...keys] })
  const fetchMock = vi.fn(async (url: string) => {
    if (url.includes('overpass')) return overpass ? overpass() : new Response('', { status: 502 })
    const name = url.split('/').pop()!
    if (name === 'index.json') return new Response(index)
    if (files[name]) return new Response(files[name])
    if (keys.has(name.replace('.json', ''))) return new Response(streetsOnly ? '{"b":[],"t":[],"w":[]}' : '{"b":[],"t":[[0,0,0,0]],"w":[]}')
    return new Response('', { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function engine() {
  vi.resetModules()
  return import('./engine')
}

const SHADE: [number, number, number, number] = [52, 73, 90, 224]
const NOON_JULY = Date.parse('2026-07-15T12:15:00Z')
const W = at(0, 0)
const E = at(200, 0)

beforeEach(() => vi.unstubAllGlobals())

describe('motor completo', () => {
  it('la más corta va recta y al sol', async () => {
    serve(barrio())
    const { computeRoute } = await engine()
    const r = await computeRoute({ from: W, to: E, time: NOON_JULY, mode: 'short' }, SHADE)
    expect(r.length).toBeCloseTo(200, -1)
    expect(r.shadePct).toBeLessThan(10)
    expect(r.quality).toBe('full')
    expect(r.sunUp).toBe(true)
  })

  it('Máxima sombra elige el rodeo a la sombra, dentro del +30 %', async () => {
    serve(barrio())
    const { computeRoute } = await engine()
    const r = await computeRoute({ from: W, to: E, time: NOON_JULY, mode: 'max' }, SHADE)
    expect(r.length).toBeCloseTo(240, -1)
    expect(r.length).toBeLessThanOrEqual(r.shortLength * 1.3)
    expect(r.shadePct).toBeGreaterThan(70)
    expect(r.shortShadePct).toBeLessThan(10)
    expect(r.segments.length).toBeGreaterThan(0)
    expect(r.shortest.length).toBeGreaterThan(1)
  })

  it('otra hora de salida: el mismo % de sombra que la ruta completa, y de noche lo dice', async () => {
    serve(barrio())
    const { computeRoute, computeAtTime } = await engine()
    const req = { from: W, to: E, time: NOON_JULY, mode: 'max' as const }
    const full = await computeRoute(req, SHADE)
    const at = await computeAtTime(req)
    expect(at).toEqual({ time: NOON_JULY, shadePct: full.shadePct, length: full.length, sunUp: true })
    const night = await computeAtTime({ ...req, time: Date.parse('2026-07-15T23:00:00Z') })
    expect(night.sunUp).toBe(false)
  })

  it('rechaza peticiones imposibles antes de descargar nada', async () => {
    const fetchMock = serve(barrio())
    const { computeRoute, computeAtTime } = await engine()
    const req = { from: W, to: E, time: NOON_JULY, mode: 'balanced' as const }
    await expect(computeRoute({ ...req, to: W }, SHADE)).rejects.toThrow('same-place')
    await expect(computeRoute({ ...req, to: [W[0] + 0.12, W[1]] }, SHADE)).rejects.toThrow('too-far') // ~10 km
    await expect(computeRoute({ ...req, from: [Number.NaN, 40.4] }, SHADE)).rejects.toThrow('bad-input')
    await expect(computeAtTime({ ...req, time: Number.NaN })).rejects.toThrow('bad-input')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('otra hora de noche: responde sin calcular nada', async () => {
    const fetchMock = serve(barrio())
    const { computeAtTime } = await engine()
    const r = await computeAtTime({ from: W, to: E, time: Date.parse('2026-07-15T23:00:00Z'), mode: 'balanced' })
    expect(r.sunUp).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('la misma ruta a varias horas reutiliza la zona: el resultado es el mismo que calculándola de cero', async () => {
    serve(barrio())
    const first = await engine()
    const req = { from: W, to: E, time: NOON_JULY, mode: 'max' as const }
    await first.computeAtTime({ ...req, time: Date.parse('2026-07-15T19:00:00Z') })
    const reused = await first.computeAtTime(req)
    const fresh = await (await engine()).computeAtTime(req)
    expect(reused).toEqual(fresh)
  })

  it('de noche todo va a la sombra y no hay capa de sombras', async () => {
    serve(barrio())
    const { computeRoute } = await engine()
    const r = await computeRoute({ from: W, to: E, time: Date.parse('2026-07-15T23:00:00Z'), mode: 'balanced' }, SHADE)
    expect(r.sunUp).toBe(false)
    expect(r.shadePct).toBe(100)
    expect(r.overlay).toBeNull()
  })

  it('al atardecer el bloque ya no da sombra al rodeo (la sombra va al este)', async () => {
    serve(barrio())
    const { computeRoute } = await engine()
    const r = await computeRoute({ from: W, to: E, time: Date.parse('2026-07-15T19:00:00Z'), mode: 'short' }, SHADE)
    expect(r.sunUp).toBe(true)
    expect(r.length).toBeCloseTo(200, -1)
  })

  it('fuera de Madrid pide las calles a Overpass y avisa de que no hay edificios', async () => {
    const W2: LngLat = [2.17, 41.38]
    const E2: LngLat = [2.172, 41.38]
    const fetchMock = serve(new TileSet(), () =>
      new Response(JSON.stringify({ elements: [{ type: 'way', nodes: [1, 2], tags: { highway: 'footway' }, geometry: [{ lon: W2[0], lat: W2[1] }, { lon: E2[0], lat: E2[1] }] }] })),
    )
    const { computeRoute } = await engine()
    const r = await computeRoute({ from: W2, to: E2, time: NOON_JULY, mode: 'balanced' }, SHADE)
    expect(r.quality).toBe('none')
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('overpass'))).toBe(true)
  })

  it('fuera de Madrid usa los edificios de OpenStreetMap (beta) y devuelve las fuentes de la zona', async () => {
    const W2: LngLat = [2.17, 41.38]
    const E2: LngLat = [2.172, 41.38]
    // Un bloque alto justo al sur de la calle: a mediodía de julio su sombra cae sobre ella.
    const block = { type: 'way', id: 5, tags: { building: 'yes', height: '30' }, geometry: [
      { lon: 2.1695, lat: 41.3797 }, { lon: 2.1725, lat: 41.3797 }, { lon: 2.1725, lat: 41.37995 }, { lon: 2.1695, lat: 41.37995 }, { lon: 2.1695, lat: 41.3797 },
    ] }
    serve(new TileSet(), () => new Response(JSON.stringify({ elements: [
      { type: 'way', id: 1, nodes: [1, 2], tags: { highway: 'footway' }, geometry: [{ lon: W2[0], lat: W2[1] }, { lon: E2[0], lat: E2[1] }] },
      block,
      { type: 'node', id: 7, lon: 2.171, lat: 41.3801, tags: { amenity: 'drinking_water' } },
      { type: 'node', id: 8, lon: 2.3, lat: 41.5, tags: { amenity: 'drinking_water' } },
    ] })))
    const { computeRoute } = await engine()
    const r = await computeRoute({ from: W2, to: E2, time: NOON_JULY, mode: 'balanced' }, SHADE)
    expect(r.quality).toBe('partial')
    expect(r.shadePct).toBeGreaterThan(80)
    expect(r.fountains).toEqual([[2.171, 41.3801]])
  })

  it('si se pide la misma zona mientras se descarga, solo se descarga una vez', async () => {
    const W2: LngLat = [2.17, 41.38]
    const E2: LngLat = [2.172, 41.38]
    const fetchMock = serve(new TileSet(), () => new Response(JSON.stringify({ elements: [
      { type: 'way', id: 1, nodes: [1, 2], tags: { highway: 'footway' }, geometry: [{ lon: W2[0], lat: W2[1] }, { lon: E2[0], lat: E2[1] }] },
    ] })))
    const { computeRoute } = await engine()
    const req = { from: W2, to: E2, mode: 'balanced' as const }
    await Promise.all([computeRoute({ ...req, time: NOON_JULY }, SHADE), computeRoute({ ...req, time: NOON_JULY + 3600e3 }, SHADE)])
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes('overpass')).length).toBe(1)
  })

  // Fallo visto en los datos (dic. 2026): las teselas de Madrid llevan también las calles de Pozuelo,
  // Alcobendas, Leganés…, sin edificios ni árboles. Allí la ruta salía «Datos completos» y casi toda al sol.
  it('en los municipios de alrededor (teselas solo con calles) no usa los datos de Madrid, sino OpenStreetMap', async () => {
    const fetchMock = serve(barrio(), () => new Response(JSON.stringify({ elements: [
      { type: 'way', id: 1, nodes: [1, 2], tags: { highway: 'footway' }, geometry: [{ lon: W[0], lat: W[1] }, { lon: E[0], lat: E[1] }] },
    ] })), { streetsOnly: true })
    const { computeRoute } = await engine()
    const r = await computeRoute({ from: W, to: E, time: NOON_JULY, mode: 'balanced' }, SHADE)
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('overpass'))).toBe(true)
    expect(r.quality).not.toBe('full')
  })

  it('sin conexión (ni el índice de Madrid llega) dice que falla la red, no que OpenStreetMap está saturado', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    const { computeRoute } = await engine()
    await expect(computeRoute({ from: W, to: E, time: NOON_JULY, mode: 'balanced' }, SHADE)).rejects.toThrow('network')
  })

  it('sin calles cerca da el error «no-streets»', async () => {
    serve(new TileSet(), () => new Response(JSON.stringify({ elements: [] })))
    const { computeRoute } = await engine()
    await expect(computeRoute({ from: [2.17, 41.38], to: [2.172, 41.38], time: NOON_JULY, mode: 'balanced' }, SHADE)).rejects.toThrow('no-streets')
  })
})
