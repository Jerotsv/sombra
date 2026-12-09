import { useEffect, useRef } from 'react'
import maplibregl, { type StyleSpecification, type GeoJSONSource, type ImageSource } from 'maplibre-gl'
import type { RouteResult } from '../lib/engine'
import type { LngLat } from '../lib/geo'
import type { Feature } from 'geojson'

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'
const MADRID: LngLat = [-3.7038, 40.4168]

export const dark = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches

const PALETTE = {
  light: { ground: '#CBC2B4', block: '#E2DCD2', blockLine: '#C9C0B1', park: '#A9B79C', water: '#9FB3BF', road: '#E8E2D7', roadCase: '#B8AD9C', rail: '#9C9384', label: '#22303B', halo: '#CBC2B4', shade: [52, 73, 90, 224] as [number, number, number, number], route: '#F4F1EC', casing: '#22303B', sun: '#E9C77B', short: '#6E6455', fountain: '#3E7CB1' },
  dark: { ground: '#2B3138', block: '#39414A', blockLine: '#2F363E', park: '#33443A', water: '#243644', road: '#3A424B', roadCase: '#252B31', rail: '#4A525B', label: '#E8E4DC', halo: '#2B3138', shade: [10, 16, 22, 200] as [number, number, number, number], route: '#E8E4DC', casing: '#0F171E', sun: '#E9C77B', short: '#8A949D', fountain: '#6FA8D6' },
}
export const palette = () => (dark() ? PALETTE.dark : PALETTE.light)

/** Recolorea el estilo base de OpenFreeMap con la paleta de piedra y pizarra. */
function restyle(style: StyleSpecification): StyleSpecification {
  const c = palette()
  const layers = []
  for (const l of style.layers) {
    const id = l.id
    if (/^boundary|^landcover_(ice|glacier)|^highway-shield|^road_shield|^label_(country|state)/.test(id)) continue
    const paint = { ...(l as { paint?: Record<string, unknown> }).paint } as Record<string, unknown>
    if (l.type === 'background') paint['background-color'] = c.ground
    else if (id === 'park' || id === 'landcover_wood') { paint['fill-color'] = c.park; paint['fill-opacity'] = 0.9 }
    else if (id === 'water') paint['fill-color'] = c.water
    else if (id === 'waterway') paint['line-color'] = c.water
    else if (id === 'landuse_residential') paint['fill-opacity'] = 0
    else if (id === 'building') { paint['fill-color'] = c.block; paint['fill-outline-color'] = c.blockLine }
    else if (/casing/.test(id) && l.type === 'line') paint['line-color'] = c.roadCase
    else if (/^(highway|road|tunnel|aeroway)/.test(id) && l.type === 'line') paint['line-color'] = c.road
    else if (/^railway/.test(id)) paint['line-color'] = c.rail
    else if (l.type === 'symbol') { paint['text-color'] = c.label; paint['text-halo-color'] = c.halo; paint['text-halo-width'] = 1.4 }
    layers.push({ ...l, paint } as typeof l)
  }
  return { ...style, layers }
}

interface Props {
  result: RouteResult | null
  from: LngLat | null
  to: LngLat | null
  user: LngLat | null
  bottomInset: number
  follow: boolean
  label: string
  /** Cambia cada vez que se pulsa «Centrar». */
  recenter?: number
  /** El usuario ha movido el mapa con el dedo. */
  onDetach?: () => void
}

const empty = { type: 'FeatureCollection' as const, features: [] }

/**
 * Márgenes de la parte del mapa que se ve: debajo del buscador y encima del panel (móvil),
 * o a la derecha del panel (escritorio). Así lo que se centra no queda tapado.
 */
/**
 * Desplazamiento para que un punto centrado quede en medio de la parte visible.
 * (No se usa «padding» en easeTo: MapLibre lo deja fijado en el mapa y se suma al de fitBounds.)
 */
export function centerOffset(sheetHeight = 0): [number, number] {
  const p = viewPadding(sheetHeight)
  return [(p.left - p.right) / 2, (p.top - p.bottom) / 2]
}

export function viewPadding(sheetHeight = 0, wide = typeof innerWidth !== 'undefined' && innerWidth >= 768) {
  if (wide) return { top: 60, bottom: 60, left: 520, right: 60 }
  const sheet = sheetHeight || parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sheet-h')) || 0
  return { top: 150, bottom: sheet + 30, left: 40, right: 40 }
}

export default function MapView({ result, from, to, user, bottomInset, follow, label, recenter = 0, onDetach }: Props) {
  const detach = useRef(onDetach)
  detach.current = onDetach
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  /** Se resuelve con el mapa ya cargado y con sus capas. Lo crea el primer efecto. */
  const ready = useRef<Promise<maplibregl.Map> | null>(null)
  const overlayUrl = useRef<string | null>(null)

  useEffect(() => {
    const container = box.current
    if (!container) return
    const c = palette()
    let cancelled = false
    // El estilo se descarga ANTES de crear el mapa y luego se espera a «load», que siempre llega.
    // (Antes se creaba con un estilo provisional y se esperaba «style.load» tras setStyle: al cambiar
    // el estilo por diferencias ese aviso no llegaba y la ruta no se dibujaba nunca.)
    ready.current = (async () => {
      let style: StyleSpecification
      try {
        style = restyle(await (await fetch(STYLE_URL)).json())
      } catch {
        style = { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': c.ground } }] }
      }
      if (cancelled) throw new Error('cancelled')
      const m = new maplibregl.Map({ container, style, center: MADRID, zoom: 14, attributionControl: false })
      m.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: '© Dirección General del Catastro · Ayuntamiento de Madrid' }), 'bottom-right')
      map.current = m
      if (import.meta.env.DEV) Object.assign(window, { __map: m })
      if (!m.loaded()) await new Promise<void>((r) => m.once('load', () => r()))
      // Solo los gestos del usuario disparan «dragstart» (no easeTo ni fitBounds).
      m.on('dragstart', () => detach.current?.())
      if (cancelled) throw new Error('cancelled')
      // La atribución empieza plegada (botón i) para no tapar el mapa en el móvil.
      box.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
      const before = m.getStyle().layers.find((l) => l.type === 'symbol')?.id
      m.addSource('shade', { type: 'image', url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', coordinates: [[0, 0.0001], [0.0001, 0.0001], [0.0001, 0], [0, 0]] })
      m.addLayer({ id: 'shade', type: 'raster', source: 'shade', paint: { 'raster-opacity': 0.9, 'raster-fade-duration': 0, 'raster-resampling': 'nearest' } }, before)
      // Los tejados quedan por encima de su propia sombra.
      m.addLayer({ id: 'building-top', type: 'fill', source: 'openmaptiles', 'source-layer': 'building', paint: { 'fill-color': c.block, 'fill-outline-color': c.blockLine } }, before)
      m.addSource('short', { type: 'geojson', data: empty })
      m.addLayer({ id: 'short', type: 'line', source: 'short', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.short, 'line-width': 4, 'line-dasharray': [0.2, 2] } }, before)
      m.addSource('route', { type: 'geojson', data: empty })
      m.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.casing, 'line-width': 11 } }, before)
      m.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['case', ['>=', ['get', 'shade'], 0.5], c.route, c.sun], 'line-width': 6 } }, before)
      // Fuentes de agua potable cerca de la ruta: se ven al acercarse.
      m.addSource('fountains', { type: 'geojson', data: empty })
      m.addLayer({ id: 'fountains', type: 'circle', source: 'fountains', minzoom: 14, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 3, 17, 6], 'circle-color': c.fountain, 'circle-stroke-color': c.route, 'circle-stroke-width': 1.5 } }, before)
      m.addSource('points', { type: 'geojson', data: empty })
      m.addLayer({ id: 'points', type: 'circle', source: 'points', paint: { 'circle-radius': ['match', ['get', 'k'], 'to', 10, 'user', 8, 8], 'circle-color': ['match', ['get', 'k'], 'to', c.sun, 'user', '#5B8DB8', c.casing], 'circle-stroke-color': c.route, 'circle-stroke-width': 3 } })
      return m
    })()
    ready.current.catch(() => {})
    return () => { cancelled = true; map.current?.remove(); map.current = null }
  }, [])

  // Encuadra la ruta entera en la parte visible del mapa (con la altura del panel de ese momento).
  const inset = useRef(bottomInset)
  inset.current = bottomInset
  const fitRoute = (m: maplibregl.Map, r: RouteResult) => {
    const all = r.segments.flatMap((s) => s.coords).concat(r.shortest)
    if (!all.length) return
    const b = all.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(all[0], all[0]))
    m.fitBounds(b, { padding: viewPadding(inset.current), duration: 600, maxZoom: 17 })
  }

  // Fallo visto en las capturas (9 dic. 2026): al llegar el resultado el panel crece, y el encuadre
  // hecho con la altura anterior dejaba la ruta cortada y tapada. Al cambiar la altura del panel
  // (o al plegarlo) se vuelve a encuadrar, salvo durante la navegación.
  const followRef = useRef(follow)
  followRef.current = follow
  useEffect(() => {
    if (!result || !ready.current) return
    const h = setTimeout(() => {
      ready.current?.then((m) => { if (!followRef.current) fitRoute(m, result) }, () => {})
    }, 120)
    return () => clearTimeout(h)
  }, [bottomInset]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!ready.current) return
    let cancelled = false
    ready.current.then((m) => {
      if (cancelled) return
      const routeSrc = m.getSource('route') as GeoJSONSource
      const shortSrc = m.getSource('short') as GeoJSONSource
      const fountainSrc = m.getSource('fountains') as GeoJSONSource
      if (!result) {
        routeSrc.setData(empty)
        shortSrc.setData(empty)
        fountainSrc.setData(empty)
      } else {
        fountainSrc.setData({ type: 'FeatureCollection', features: result.fountains.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } })) })
        routeSrc.setData({ type: 'FeatureCollection', features: result.segments.map((s) => ({ type: 'Feature', properties: { shade: s.shade }, geometry: { type: 'LineString', coordinates: s.coords } })) })
        shortSrc.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: result.shortest } })
        const img = m.getSource('shade') as ImageSource
        if (overlayUrl.current) URL.revokeObjectURL(overlayUrl.current)
        if (result.overlay) {
          overlayUrl.current = URL.createObjectURL(result.overlay.png)
          img.updateImage({ url: overlayUrl.current, coordinates: result.overlay.corners })
          m.setLayoutProperty('shade', 'visibility', 'visible')
        } else m.setLayoutProperty('shade', 'visibility', 'none')
        fitRoute(m, result)
      }
    }, () => {})
    return () => { cancelled = true }
  }, [result]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!ready.current) return
    ready.current.then((m) => {
      const f: Feature[] = []
      if (from) f.push({ type: 'Feature', properties: { k: 'from' }, geometry: { type: 'Point', coordinates: from } })
      if (to) f.push({ type: 'Feature', properties: { k: 'to' }, geometry: { type: 'Point', coordinates: to } })
      if (user) f.push({ type: 'Feature', properties: { k: 'user' }, geometry: { type: 'Point', coordinates: user } })
      ;(m.getSource('points') as GeoJSONSource).setData({ type: 'FeatureCollection', features: f })
      if (follow && user) m.easeTo({ center: user, zoom: 17, offset: centerOffset(inset.current), duration: 500 })
      else if (!result && to) m.easeTo({ center: to, zoom: 15, offset: centerOffset(inset.current), duration: 500 })
      // Al elegir solo el origen (o «Mi ubicación»), el mapa va a él para que se vea dónde es.
      else if (!result && from) m.easeTo({ center: from, zoom: 16, offset: centerOffset(inset.current), duration: 500 })
    }, () => {})
  }, [from, to, user, follow]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!recenter || !ready.current) return
    ready.current.then((m) => { if (user) m.easeTo({ center: user, zoom: Math.max(m.getZoom?.() ?? 16, 16), offset: centerOffset(inset.current), duration: 500 }) }, () => {})
  }, [recenter]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    document.documentElement.style.setProperty('--sheet-h', `${bottomInset}px`)
  }, [bottomInset])

  return (
    <div className="absolute inset-0">
      <div ref={box} className="h-full w-full" aria-label={label} />
    </div>
  )
}
