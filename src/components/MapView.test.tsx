// @vitest-environment jsdom
// MapLibre necesita WebGL, que jsdom no tiene: se sustituye por un mapa falso que registra lo que se le pide
// y que, como el de verdad, solo avisa con «load» (no con «style.load» al cambiar de estilo por diferencias).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import type { RouteResult } from '../lib/engine'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

type Handler = (e?: unknown) => void
const maps: FakeMap[] = []
const attributions: { compact?: boolean; customAttribution?: string }[] = []

class FakeMap {
  sources = new Map<string, { setData: ReturnType<typeof vi.fn>; updateImage: ReturnType<typeof vi.fn> }>()
  layers: { id: string; type: string }[]
  handlers = new Map<string, Handler[]>()
  fitBounds = vi.fn()
  easeTo = vi.fn()
  remove = vi.fn()
  setLayoutProperty = vi.fn()
  setPaintProperty = vi.fn()
  addImage = vi.fn()
  bearing = 0
  getBearing() { return this.bearing }
  isLoaded = false
  constructor(public opts: { style: { layers: { id: string; type: string }[]; sources: Record<string, unknown> } }) {
    this.layers = [...opts.style.layers]
    for (const id of Object.keys(opts.style.sources)) this.addSource(id)
    maps.push(this)
    setTimeout(() => { this.isLoaded = true; this.emit('load') }, 5)
  }
  emit(ev: string, data?: unknown) {
    for (const h of this.persistent.get(ev) ?? []) h(data)
    for (const h of this.handlers.get(ev) ?? []) h(data)
    this.handlers.delete(ev)
  }
  once(ev: string, h: Handler) { this.handlers.set(ev, [...(this.handlers.get(ev) ?? []), h]); return this }
  persistent = new Map<string, Handler[]>()
  on(ev: string, h: Handler) { this.persistent.set(ev, [...(this.persistent.get(ev) ?? []), h]); return this }
  loaded() { return this.isLoaded }
  setStyle() { /* cambio por diferencias: no emite «style.load» */ }
  getStyle() { return { layers: this.layers } }
  addControl() { return this }
  addSource(id: string) { this.sources.set(id, { setData: vi.fn(), updateImage: vi.fn() }) }
  getSource(id: string) { return this.sources.get(id) }
  addLayer(l: { id: string; type: string }, before?: string) {
    const i = before ? this.layers.findIndex((x) => x.id === before) : -1
    if (i < 0) this.layers.push(l)
    else this.layers.splice(i, 0, l)
  }
  getLayer(id: string) { return this.layers.find((l) => l.id === id) }
}

class FakeBounds {
  constructor(public a: number[], public b: number[]) {}
  extend() { return this }
  getCenter() { return { lng: (this.a[0] + this.b[0]) / 2, lat: (this.a[1] + this.b[1]) / 2 } }
}

vi.mock('maplibre-gl', () => ({
  default: {
    Map: FakeMap,
    AttributionControl: class { constructor(o: { compact?: boolean; customAttribution?: string }) { attributions.push(o) } },
    LngLatBounds: FakeBounds,
  },
}))

const STYLE = { version: 8, sources: { openmaptiles: { type: 'vector' } }, layers: [{ id: 'background', type: 'background' }, { id: 'building', type: 'fill' }, { id: 'label', type: 'symbol' }] }

const result: RouteResult = {
  segments: [{ coords: [[-3.7038, 40.4168], [-3.705, 40.416]], shade: 1 }, { coords: [[-3.705, 40.416], [-3.7074, 40.4155]], shade: 0 }],
  shortest: [[-3.7038, 40.4168], [-3.7074, 40.4155]],
  length: 320, shadePct: 60, shortLength: 300, shortShadePct: 40, sunUp: true, quality: 'full', fountains: [], overlay: null,
}

beforeEach(() => {
  vi.unstubAllGlobals()
  maps.length = 0
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(STYLE))))
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
})

async function renderMap(props: Partial<Parameters<typeof import('./MapView').default>[0]> = {}) {
  const { default: MapView } = await import('./MapView')
  const base = { result: null, from: null, to: null, user: null, bottomInset: 300, follow: false, label: 'Mapa', recenter: 0, onDetach: () => {} }
  const view = render(<MapView {...base} {...props} />)
  return { view, rerender: (p: typeof props) => view.rerender(<MapView {...base} {...p} />) }
}

describe('mapa', () => {
  it('crea el mapa ya con el estilo de piedra y pizarra', async () => {
    await renderMap()
    await waitFor(() => expect(maps).toHaveLength(1))
    expect(maps[0].layers.map((l) => l.id)).toContain('building')
  })

  // Fallo real (9 dic. 2026): en la versión publicada la ruta no se dibujaba porque el mapa esperaba un aviso que no llegaba.
  it('añade las capas de ruta, sombra y puntos cuando el mapa termina de cargar', async () => {
    await renderMap()
    await waitFor(() => expect(maps[0]?.getLayer('route')).toBeTruthy())
    for (const id of ['shade', 'short', 'route-casing', 'route', 'fountains', 'points']) expect(maps[0].getLayer(id), id).toBeTruthy()
    // la sombra va por debajo de las etiquetas
    const ids = maps[0].layers.map((l) => l.id)
    expect(ids.indexOf('shade')).toBeLessThan(ids.indexOf('label'))
  })

  it('dibuja la ruta por tramos (sol o sombra), la más corta y encuadra', async () => {
    const { rerender } = await renderMap()
    await waitFor(() => expect(maps[0]?.getLayer('route')).toBeTruthy())
    rerender({ result })
    const m = maps[0]
    await waitFor(() => expect(m.fitBounds).toHaveBeenCalled())
    const routeData = m.getSource('route')!.setData.mock.calls.at(-1)![0]
    expect(routeData.features).toHaveLength(2)
    expect(routeData.features.map((f: { properties: { shade: number } }) => f.properties.shade)).toEqual([1, 0])
    expect(m.getSource('short')!.setData.mock.calls.at(-1)![0].geometry.coordinates).toEqual(result.shortest)
  })

  it('marca las fuentes de agua de la zona de la ruta y las quita al borrarla', async () => {
    const { rerender } = await renderMap()
    await waitFor(() => expect(maps[0]?.getLayer('fountains')).toBeTruthy())
    rerender({ result: { ...result, fountains: [[-3.704, 40.4165], [-3.705, 40.416]] } })
    const src = maps[0].getSource('fountains')!
    await waitFor(() => expect(src.setData.mock.calls.at(-1)?.[0].features).toHaveLength(2))
    expect(src.setData.mock.calls.at(-1)![0].features[0].geometry.coordinates).toEqual([-3.704, 40.4165])
    rerender({ result: null })
    await waitFor(() => expect(src.setData.mock.calls.at(-1)![0].features).toHaveLength(0))
  })

  it('si la ruta llega antes de que cargue el mapa, se dibuja igualmente', async () => {
    await renderMap({ result, from: [-3.7038, 40.4168], to: [-3.7074, 40.4155] })
    await waitFor(() => expect(maps[0]?.fitBounds).toHaveBeenCalled())
    expect(maps[0].getSource('points')!.setData.mock.calls.at(-1)![0].features).toHaveLength(2)
  })

  it('al seguir la ruta centra el mapa en tu posición', async () => {
    const { rerender } = await renderMap({ result })
    await waitFor(() => expect(maps[0]?.fitBounds).toHaveBeenCalled())
    rerender({ result, user: [-3.704, 40.4165], follow: true })
    await waitFor(() => expect(maps[0].easeTo).toHaveBeenCalledWith(expect.objectContaining({ center: [-3.704, 40.4165] })))
  })

  it('si no carga el estilo (sin conexión), el mapa se crea igual y no se rompe', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    await renderMap()
    await waitFor(() => expect(maps[0]?.getLayer('route')).toBeTruthy())
  })

  it('con solo el origen (o «Mi ubicación»), el mapa va a él', async () => {
    await renderMap({ from: [-3.7035, 40.4169] })
    await waitFor(() => expect(maps[0]?.easeTo).toHaveBeenCalledWith(expect.objectContaining({ center: [-3.7035, 40.4169] })))
    const pts = maps[0].getSource('points')!.setData.mock.calls.at(-1)![0].features
    expect(pts).toHaveLength(1)
  })

  it('si mueves el mapa con el dedo, avisa para dejar de seguirte', async () => {
    const onDetach = vi.fn()
    await renderMap({ onDetach })
    await waitFor(() => expect(maps[0]?.getLayer('route')).toBeTruthy())
    maps[0].emit('dragstart')
    expect(onDetach).toHaveBeenCalled()
  })

  it('al pulsar centrar, va a tu posición', async () => {
    const { rerender } = await renderMap({ user: [-3.7, 40.41] })
    await waitFor(() => expect(maps[0]?.getLayer('route')).toBeTruthy())
    maps[0].easeTo.mockClear()
    rerender({ user: [-3.7, 40.41], recenter: 1 })
    await waitFor(() => expect(maps[0].easeTo).toHaveBeenCalledWith(expect.objectContaining({ center: [-3.7, 40.41] })))
  })

  it('al centrar en tu posición deja margen para el buscador y el panel, para que tu punto no quede tapado', async () => {
    vi.stubGlobal('innerWidth', 390) // móvil
    const { rerender } = await renderMap({ user: [-3.7, 40.41] })
    await waitFor(() => expect(maps[0]?.getLayer('route')).toBeTruthy())
    rerender({ user: [-3.7, 40.41], recenter: 1 })
    // sin «padding» (MapLibre lo dejaría fijado y se sumaría al encuadre de la ruta): se desplaza el centro
    await waitFor(() => expect(maps[0].easeTo).toHaveBeenCalledWith(expect.objectContaining({ offset: [(40 - 72) / 2, (150 - 330) / 2] })))
    for (const [opts] of maps[0].easeTo.mock.calls) expect(opts).not.toHaveProperty('padding')
  })

  it('los créditos (Catastro, Ayuntamiento y los del mapa base) están en el propio mapa, plegados en la «i»', async () => {
    await renderMap()
    await waitFor(() => expect(attributions.length).toBeGreaterThan(0))
    expect(attributions.at(-1)).toMatchObject({ compact: true, customAttribution: expect.stringMatching(/Catastro.*Ayuntamiento de Madrid/) })
  })
})

describe('encuadre de la ruta', () => {
  it('durante la ruta, si estás lejos de ella, enseña la ruta entera en vez de seguirte', async () => {
    const { rerender } = await renderMap({ result, navigating: true, follow: true })
    await waitFor(() => expect(maps[0]?.getLayer('route')).toBeTruthy())
    // mover el mapa con el dedo (deja de seguirte) no vuelve a encuadrar la ruta
    rerender({ result, navigating: true, follow: false })
    await new Promise((r) => setTimeout(r, 200))
    const fits = maps[0].fitBounds.mock.calls.length
    await new Promise((r) => setTimeout(r, 200))
    expect(maps[0].fitBounds.mock.calls.length).toBe(fits)
    // estar lejos, sí
    rerender({ result, navigating: true, follow: false, far: true })
    await waitFor(() => expect(maps[0].fitBounds.mock.calls.length).toBeGreaterThan(fits))
    expect(maps[0].fitBounds).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ bearing: 0 }))
  })

  it('la sombra se desvanece al alejar el mapa (no se ve un cuadro oscuro)', async () => {
    const { SHADE_OPACITY } = await import('./MapView')
    expect(SHADE_OPACITY).toEqual(['interpolate', ['linear'], ['zoom'], 12, 0, 14, 0.9])
  })

  it('si el panel cambia de altura (crece con el resultado, o se pliega), vuelve a encuadrar la ruta entera', async () => {
    vi.stubGlobal('innerWidth', 390)
    const { rerender } = await renderMap({ result, bottomInset: 250 })
    await waitFor(() => expect(maps[0]?.fitBounds).toHaveBeenCalled())
    rerender({ result, bottomInset: 470 })
    await waitFor(() => expect(maps[0].fitBounds).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ padding: expect.objectContaining({ bottom: 500 }) })))
    rerender({ result, bottomInset: 80 })
    await waitFor(() => expect(maps[0].fitBounds).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ padding: expect.objectContaining({ bottom: 110 }) })))
  })

  it('durante la navegación no reencuadra (el mapa te sigue a ti)', async () => {
    vi.stubGlobal('innerWidth', 390)
    const { rerender } = await renderMap({ result, bottomInset: 250 })
    await waitFor(() => expect(maps[0]?.fitBounds).toHaveBeenCalled())
    const n = maps[0].fitBounds.mock.calls.length
    rerender({ result, bottomInset: 200, follow: true, user: [-3.704, 40.4165] })
    await new Promise((r) => setTimeout(r, 250))
    expect(maps[0].fitBounds.mock.calls.length).toBe(n)
  })
})

describe('posición de los créditos', () => {
  const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8')
  it('en el móvil, abajo del todo del mapa, pegados al panel', () => {
    expect(css).toContain('.maplibregl-ctrl-bottom-right { bottom: var(--sheet-h, 0px);')
  })
  it('en escritorio, a la derecha del panel flotante', () => {
    const desktop = css.slice(css.indexOf('@media (min-width: 768px)'))
    expect(desktop).toContain('.maplibregl-ctrl-bottom-right { right: auto; left: 508px; bottom: 16px; }')
  })

  it('en modo oscuro la sombra deja ver las calles (no es un bloque negro)', async () => {
    const { palette } = await import('./MapView')
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('dark'), addEventListener() {}, removeEventListener() {} }))
    try {
      expect(palette().shade[3]).toBeLessThanOrEqual(140)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  describe('durante la ruta', () => {
    const me: [number, number] = [-3.704, 40.4165]
    const lastEase = () => maps[0].easeTo.mock.calls.at(-1)![0]

    it('el mapa gira hacia donde miras y tu punto baja para ver más camino por delante', async () => {
      const { centerOffset } = await import('./MapView')
      const { rerender } = await renderMap({ result })
      await waitFor(() => expect(maps[0]?.fitBounds).toHaveBeenCalled())
      rerender({ result, user: me, follow: true, navigating: true, heading: 90 })
      await waitFor(() => expect(lastEase()).toMatchObject({ center: me, bearing: 90 }))
      expect(lastEase().offset[1]).toBeGreaterThan(centerOffset(300)[1])
      const pts = maps[0].getSource('points')!.setData.mock.calls.at(-1)![0].features
      expect(pts.find((p: { properties: { k: string } }) => p.properties.k === 'user').properties.heading).toBe(90)
    })

    it('si llega una ruta nueva mientras te sigue (recalcular), no se aleja para enseñarla entera', async () => {
      const { rerender } = await renderMap({ result })
      await waitFor(() => expect(maps[0]?.fitBounds).toHaveBeenCalled())
      rerender({ result, user: me, follow: true, navigating: true })
      await waitFor(() => expect(lastEase()).toMatchObject({ center: me }))
      const fits = maps[0].fitBounds.mock.calls.length
      const drawn = maps[0].getSource('route')!.setData.mock.calls.length
      rerender({ result: { ...result, length: 400 }, user: me, follow: true, navigating: true })
      await waitFor(() => expect(maps[0].getSource('route')!.setData.mock.calls.length).toBeGreaterThan(drawn))
      expect(maps[0].fitBounds.mock.calls.length).toBe(fits)
    })

    it('vista 3D: oculta al principio; al activarla, edificios con altura y mapa inclinado; al quitarla, plano', async () => {
      const { rerender } = await renderMap({ result })
      await waitFor(() => expect(maps[0]?.getLayer('building-3d')).toBeTruthy())
      const layer = maps[0].getLayer('building-3d') as unknown as { type: string; layout: { visibility: string } }
      expect(layer.type).toBe('fill-extrusion')
      expect(layer.layout.visibility).toBe('none')
      expect(maps[0].easeTo).not.toHaveBeenCalledWith(expect.objectContaining({ pitch: 0 })) // al abrir no toca la cámara
      rerender({ result, threeD: true })
      await waitFor(() => expect(maps[0].easeTo).toHaveBeenCalledWith(expect.objectContaining({ pitch: 55 })))
      expect(maps[0].setLayoutProperty).toHaveBeenCalledWith('building-3d', 'visibility', 'visible')
      // al terminar de inclinarse, vuelve a encuadrar la ruta entera
      const fits = maps[0].fitBounds.mock.calls.length
      maps[0].emit('moveend')
      expect(maps[0].fitBounds.mock.calls.length).toBe(fits + 1)
      rerender({ result, threeD: false })
      await waitFor(() => expect(maps[0].easeTo).toHaveBeenCalledWith(expect.objectContaining({ pitch: 0 })))
      expect(maps[0].setLayoutProperty).toHaveBeenLastCalledWith('building-3d', 'visibility', 'none')
      const ids = maps[0].layers.map((l) => l.id)
      expect(ids.indexOf('building-3d')).toBeLessThan(ids.indexOf('label')) // las etiquetas quedan encima
    })

    it('con el mapa inclinado, la ruta se centra en la parte visible y algo más lejos', async () => {
      const { centerOffset, PITCH_ZOOM_OUT } = await import('./MapView')
      const { rerender } = await renderMap()
      await waitFor(() => expect(maps[0]?.getLayer('route')).toBeTruthy())
      const m = maps[0]
      Object.assign(m, { getPitch: () => 55, cameraForBounds: () => ({ zoom: 16 }) })
      rerender({ result })
      await waitFor(() => expect(m.easeTo).toHaveBeenCalledWith(expect.objectContaining({ zoom: 16 - PITCH_ZOOM_OUT, bearing: 0, offset: centerOffset(300) })))
    })

    it('sin brújula ni rumbo del GPS, no gira ni hay haz', async () => {
      const { rerender } = await renderMap({ result })
      await waitFor(() => expect(maps[0]?.fitBounds).toHaveBeenCalled())
      rerender({ result, user: me, follow: true, navigating: true, heading: null })
      await waitFor(() => expect(lastEase()).toMatchObject({ center: me, bearing: 0 }))
      const pts = maps[0].getSource('points')!.setData.mock.calls.at(-1)![0].features
      expect(pts[0].properties).toEqual({ k: 'user' })
    })

    it('al terminar, vuelve a enseñar la ruta entera con el norte arriba', async () => {
      const { rerender } = await renderMap({ result })
      await waitFor(() => expect(maps[0]?.fitBounds).toHaveBeenCalled())
      rerender({ result, user: me, follow: true, navigating: true, heading: 120 })
      await waitFor(() => expect(lastEase()).toMatchObject({ bearing: 120 }))
      maps[0].bearing = 120
      const fits = maps[0].fitBounds.mock.calls.length
      rerender({ result, user: me, follow: false, navigating: false, heading: null })
      await waitFor(() => expect(maps[0].fitBounds.mock.calls.length).toBeGreaterThan(fits))
      expect(maps[0].fitBounds.mock.calls.at(-1)![1]).toMatchObject({ bearing: 0 })
    })

    it('sin ruta, al terminar solo endereza el mapa', async () => {
      const { rerender } = await renderMap()
      await waitFor(() => expect(maps[0]?.getLayer('route')).toBeTruthy())
      rerender({ user: me, follow: true, navigating: true, heading: 45 })
      await waitFor(() => expect(lastEase()).toMatchObject({ bearing: 45 }))
      maps[0].bearing = 45
      rerender({ user: me, navigating: false })
      await waitFor(() => expect(maps[0].easeTo).toHaveBeenCalledWith({ bearing: 0, duration: 600 }))
    })

    it('al empezar, el punto pulsa una vez', async () => {
      vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => setTimeout(() => cb(performance.now() + 2000), 0))
      const { rerender } = await renderMap({ result })
      await waitFor(() => expect(maps[0]?.getLayer('user-pulse')).toBeTruthy())
      rerender({ result, user: me, follow: true, navigating: true, heading: null })
      await waitFor(() => expect(maps[0].setPaintProperty).toHaveBeenCalledWith('user-pulse', 'circle-opacity', 0))
    })

    it('con canvas disponible, añade el haz que gira con el rumbo', async () => {
      const ctx = { createRadialGradient: () => ({ addColorStop() {} }), beginPath() {}, moveTo() {}, arc() {}, closePath() {}, fill() {}, getImageData: () => ({ width: 192, height: 192 }), fillStyle: '' }
      vi.stubGlobal('OffscreenCanvas', class { getContext() { return ctx } })
      await renderMap()
      await waitFor(() => expect(maps[0]?.getLayer('user-beam')).toBeTruthy())
      expect(maps[0].addImage).toHaveBeenCalledWith('beam', expect.anything(), { pixelRatio: 2 })
      const ids = maps[0].layers.map((l) => l.id)
      expect(ids.indexOf('user-beam')).toBeLessThan(ids.indexOf('points')) // el punto queda encima del haz
    })
  })
})

describe('gestos y limpieza', () => {
  it('pellizcar, girar o inclinar con los dedos también deja de seguirte; los movimientos del propio mapa no', async () => {
    const onDetach = vi.fn()
    await renderMap({ onDetach })
    await waitFor(() => expect(maps[0]?.getLayer('route')).toBeTruthy())
    maps[0].emit('zoomstart', {}) // easeTo o fitBounds: sin gesto
    expect(onDetach).not.toHaveBeenCalled()
    for (const ev of ['zoomstart', 'rotatestart', 'pitchstart']) maps[0].emit(ev, { originalEvent: new Event('touchstart') })
    expect(onDetach).toHaveBeenCalledTimes(3)
  })

  it('si has movido el mapa a mano, cambiar la altura del panel no te lo vuelve a encuadrar', async () => {
    vi.stubGlobal('innerWidth', 390)
    const { rerender } = await renderMap({ result, bottomInset: 250 })
    await waitFor(() => expect(maps[0]?.fitBounds).toHaveBeenCalled())
    maps[0].emit('dragstart')
    const n = maps[0].fitBounds.mock.calls.length
    rerender({ result, bottomInset: 470 })
    await new Promise((r) => setTimeout(r, 250))
    expect(maps[0].fitBounds.mock.calls.length).toBe(n)
  })

  it('al borrar la ruta se quita también la capa de sombra', async () => {
    const { rerender } = await renderMap({ result })
    await waitFor(() => expect(maps[0]?.fitBounds).toHaveBeenCalled())
    rerender({ result: null })
    await waitFor(() => expect(maps[0].setLayoutProperty).toHaveBeenLastCalledWith('shade', 'visibility', 'none'))
  })

  it('3D sin animación (movimiento reducido): el reencuadre no se pierde aunque «moveend» llegue al instante', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), addEventListener: () => {}, removeEventListener: () => {} }))
    const { rerender } = await renderMap({ result })
    await waitFor(() => expect(maps[0]?.fitBounds).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 250)) // el primer encuadre (con la altura del panel) ya ha pasado
    const m = maps[0]
    m.easeTo.mockImplementation(() => m.emit('moveend'))
    const fits = m.fitBounds.mock.calls.length
    rerender({ result, threeD: true })
    await waitFor(() => expect(m.fitBounds.mock.calls.length).toBe(fits + 1))
  })

  it('los créditos citan el Ayuntamiento con su portal de datos', async () => {
    const { ATTRIBUTION } = await import('./MapView')
    expect(ATTRIBUTION).toContain('Datos transformados de la D. G. del Catastro')
    expect(ATTRIBUTION).toContain('Ayuntamiento de Madrid – datos.madrid.es')
  })
})
