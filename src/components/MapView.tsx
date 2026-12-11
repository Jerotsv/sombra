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
  dark: { ground: '#2B3138', block: '#39414A', blockLine: '#2F363E', park: '#33443A', water: '#243644', road: '#3A424B', roadCase: '#252B31', rail: '#4A525B', label: '#E8E4DC', halo: '#2B3138', shade: [8, 12, 18, 120] as [number, number, number, number], route: '#E8E4DC', casing: '#0F171E', sun: '#E9C77B', short: '#8A949D', fountain: '#6FA8D6' },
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
  /** Ruta empezada (aunque el mapa no te esté siguiendo porque lo has movido). */
  navigating?: boolean
  /** Durante la ruta pero lejos de ella: se enseña la ruta en vez de seguirte. */
  far?: boolean
  /** Hacia dónde miras, en grados (0 = norte). Durante la ruta, el haz apunta ahí y el mapa gira. */
  heading?: number | null
  /** Edificios en 3D y el mapa inclinado. */
  threeD?: boolean
}

const USER = '#5B8DB8'
/**
 * La capa de sombra cubre solo la zona de la ruta: con el mapa muy alejado se veía como un cuadro
 * oscuro. Se desvanece al alejarse (zoom 14 → 12).
 */
export const SHADE_OPACITY = ['interpolate', ['linear'], ['zoom'], 12, 0, 14, 0.9] as unknown as number
/** Cuánto se aleja el encuadre de la ruta con el mapa inclinado (niveles de zoom). */
export const PITCH_ZOOM_OUT = 0.25

/** Haz de luz (cono que se difumina) apuntando hacia arriba; MapLibre lo gira con el rumbo. */
function beamImage(): ImageData | null {
  if (typeof OffscreenCanvas === 'undefined') return null
  const size = 240 // 120 px en pantalla (pixelRatio 2)
  const c = new OffscreenCanvas(size, size)
  const ctx = c.getContext('2d')
  if (!ctx) return null
  const mid = size / 2
  const g = ctx.createRadialGradient(mid, mid, 0, mid, mid, mid)
  g.addColorStop(0, 'rgba(46,111,176,0.85)')
  g.addColorStop(0.55, 'rgba(46,111,176,0.4)')
  g.addColorStop(1, 'rgba(46,111,176,0)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.moveTo(mid, mid)
  ctx.arc(mid, mid, mid, -Math.PI / 2 - 0.62, -Math.PI / 2 + 0.62) // unos 70° de abertura
  ctx.closePath()
  ctx.fill()
  return ctx.getImageData(0, 0, size, size)
}

/** Créditos de los datos propios, con la redacción que piden sus licencias. */
// Catastro: su licencia exige decir que la información está transformada (no es información catastral oficial).
export const ATTRIBUTION = 'Datos transformados de la D. G. del Catastro · Ayuntamiento de Madrid – datos.madrid.es'

/** Encuadra la ruta entera en la parte visible del mapa (encima del panel de esa altura). */
function fitRoute(m: maplibregl.Map, r: RouteResult, inset: number) {
  const all = r.segments.flatMap((s) => s.coords).concat(r.shortest)
  if (!all.length) return
  const b = all.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(all[0], all[0]))
  // La vista de la ruta entera siempre con el norte arriba (durante la ruta el mapa gira).
  // Con el mapa inclinado (3D), MapLibre encuadra como si fuera plano y lo de abajo se agranda
  // y queda bajo el panel: se aleja un poco para compensarlo.
  if ((m.getPitch?.() ?? 0) > 0 && m.cameraForBounds) {
    const cam = m.cameraForBounds(b, { padding: viewPadding(inset), bearing: 0, maxZoom: 17 })
    if (cam?.zoom !== undefined) {
      // El centro de la ruta en el centro de la parte visible (entre el buscador y el panel).
      m.easeTo({ center: b.getCenter(), zoom: cam.zoom - PITCH_ZOOM_OUT, bearing: 0, offset: centerOffset(inset), duration: 600 })
      return
    }
  }
  m.fitBounds(b, { padding: viewPadding(inset), bearing: 0, duration: 600, maxZoom: 17 })
}

const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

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

/**
 * Desplazamiento al seguirte con el mapa girado: tu punto va más abajo, para ver más camino por delante
 * (como si estuvieras detrás del punto).
 */
export function followOffset(sheetHeight = 0, ahead = false, height = typeof innerHeight !== 'undefined' ? innerHeight : 800): [number, number] {
  const [x, y] = centerOffset(sheetHeight)
  if (!ahead) return [x, y]
  const p = viewPadding(sheetHeight)
  return [x, Math.round(y + Math.max(0, height - p.top - p.bottom) * 0.22)]
}

export function viewPadding(sheetHeight = 0, wide = typeof innerWidth !== 'undefined' && innerWidth >= 768) {
  if (wide) return { top: 60, bottom: 60, left: 520, right: 60 }
  const sheet = sheetHeight || parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sheet-h')) || 0
  return { top: 150, bottom: sheet + 30, left: 40, right: 72 } // a la derecha, el botón de centrar
}

export default function MapView({ result, from, to, user, bottomInset, follow, label, recenter = 0, onDetach, navigating = false, far = false, heading = null, threeD = false }: Props) {
  // Lo último que ha llegado, para leerlo desde los efectos y los avisos del mapa sin volver a ejecutarlos.
  const live = useRef({ onDetach, result, user, heading, navigating, follow, bottomInset })
  live.current = { onDetach, result, user, heading, navigating, follow, bottomInset }
  /** El usuario ha movido el mapa a mano desde la última ruta: no se le vuelve a encuadrar por cambiar el panel. */
  const userMoved = useRef(false)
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
      const m = new maplibregl.Map({ container, style, center: MADRID, zoom: 14, attributionControl: false, locale: { 'Map.Title': label } })
      m.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: ATTRIBUTION }), 'bottom-right')
      map.current = m
      if (import.meta.env.DEV) Object.assign(window, { __map: m })
      if (!m.loaded()) await new Promise<void>((r) => m.once('load', () => r()))
      // Gestos del usuario: arrastrar, pellizcar, girar o inclinar. (easeTo y fitBounds no traen «originalEvent».)
      const byHand = () => { userMoved.current = true; live.current.onDetach?.() }
      m.on('dragstart', byHand)
      for (const ev of ['zoomstart', 'rotatestart', 'pitchstart'] as const) m.on(ev, (e?: { originalEvent?: unknown }) => { if (e?.originalEvent) byHand() })
      if (cancelled) throw new Error('cancelled')
      // La atribución empieza plegada (botón i) para no tapar el mapa en el móvil.
      box.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
      const before = m.getStyle().layers.find((l) => l.type === 'symbol')?.id
      m.addSource('shade', { type: 'image', url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', coordinates: [[0, 0.0001], [0.0001, 0.0001], [0.0001, 0], [0, 0]] })
      m.addLayer({ id: 'shade', type: 'raster', source: 'shade', paint: { 'raster-opacity': SHADE_OPACITY, 'raster-fade-duration': 0, 'raster-resampling': 'nearest' } }, before)
      // Los tejados quedan por encima de su propia sombra.
      m.addLayer({ id: 'building-top', type: 'fill', source: 'openmaptiles', 'source-layer': 'building', paint: { 'fill-color': c.block, 'fill-outline-color': c.blockLine } }, before)
      // Vista 3D (opcional): los edificios con su altura. Oculta hasta que se activa.
      m.addLayer({ id: 'building-3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 14, layout: { visibility: 'none' }, paint: { 'fill-extrusion-color': c.block, 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 10], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.85 } }, before)
      m.addSource('short', { type: 'geojson', data: empty })
      m.addLayer({ id: 'short', type: 'line', source: 'short', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.short, 'line-width': 4, 'line-dasharray': [0.2, 2] } }, before)
      m.addSource('route', { type: 'geojson', data: empty })
      m.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.casing, 'line-width': 11 } }, before)
      m.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['case', ['>=', ['get', 'shade'], 0.5], c.route, c.sun], 'line-width': 6 } }, before)
      // Fuentes de agua potable cerca de la ruta: se ven al acercarse.
      m.addSource('fountains', { type: 'geojson', data: empty })
      m.addLayer({ id: 'fountains', type: 'circle', source: 'fountains', minzoom: 14, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 3, 17, 6], 'circle-color': c.fountain, 'circle-stroke-color': c.route, 'circle-stroke-width': 1.5 } }, before)
      m.addSource('points', { type: 'geojson', data: empty })
      // Durante la ruta: un haz hacia donde miras y una pulsación al empezar.
      const beam = beamImage()
      if (beam) {
        m.addImage('beam', beam, { pixelRatio: 2 })
        m.addLayer({ id: 'user-beam', type: 'symbol', source: 'points', filter: ['all', ['==', ['get', 'k'], 'user'], ['has', 'heading']], layout: { 'icon-image': 'beam', 'icon-rotate': ['get', 'heading'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true } })
      }
      m.addLayer({ id: 'user-pulse', type: 'circle', source: 'points', filter: ['==', ['get', 'k'], 'user'], paint: { 'circle-radius': 8, 'circle-color': USER, 'circle-opacity': 0 } })
      m.addLayer({ id: 'points', type: 'circle', source: 'points', paint: { 'circle-radius': ['match', ['get', 'k'], 'to', 10, 'user', 8, 8], 'circle-color': ['match', ['get', 'k'], 'to', c.sun, 'user', USER, c.casing], 'circle-stroke-color': c.route, 'circle-stroke-width': 3 } })
      return m
    })()
    ready.current.catch(() => {})
    return () => {
      cancelled = true
      map.current?.remove()
      map.current = null
      if (overlayUrl.current) URL.revokeObjectURL(overlayUrl.current)
    }
    // El mapa se crea una sola vez; el nombre accesible inicial basta (cambiar de idioma no lo recrea).
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Fallo visto en las capturas (9 dic. 2026): al llegar el resultado el panel crece, y el encuadre
  // hecho con la altura anterior dejaba la ruta cortada y tapada. Al cambiar la altura del panel
  // (o al plegarlo) se vuelve a encuadrar, salvo durante la navegación.
  // No durante la navegación ni si has movido el mapa a mano: ahí manda lo que estás mirando.
  useEffect(() => {
    if (!ready.current) return
    const h = setTimeout(() => {
      ready.current?.then((m) => {
        const { result: r, follow: f, navigating: n, bottomInset: inset } = live.current
        if (r && !f && !n && !userMoved.current) fitRoute(m, r, inset)
      }, () => {})
    }, 120)
    return () => clearTimeout(h)
  }, [bottomInset])

  useEffect(() => {
    if (!ready.current) return
    let cancelled = false
    ready.current.then((m) => {
      if (cancelled) return
      const routeSrc = m.getSource('route') as GeoJSONSource
      const shortSrc = m.getSource('short') as GeoJSONSource
      const fountainSrc = m.getSource('fountains') as GeoJSONSource
      const img = m.getSource('shade') as ImageSource
      if (overlayUrl.current) { URL.revokeObjectURL(overlayUrl.current); overlayUrl.current = null }
      if (!result) {
        routeSrc.setData(empty)
        shortSrc.setData(empty)
        fountainSrc.setData(empty)
        m.setLayoutProperty('shade', 'visibility', 'none')
      } else {
        userMoved.current = false
        fountainSrc.setData({ type: 'FeatureCollection', features: result.fountains.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } })) })
        routeSrc.setData({ type: 'FeatureCollection', features: result.segments.map((s) => ({ type: 'Feature', properties: { shade: s.shade }, geometry: { type: 'LineString', coordinates: s.coords } })) })
        shortSrc.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: result.shortest } })
        if (result.overlay) {
          overlayUrl.current = URL.createObjectURL(result.overlay.png)
          img.updateImage({ url: overlayUrl.current, coordinates: result.overlay.corners })
          m.setLayoutProperty('shade', 'visibility', 'visible')
        } else m.setLayoutProperty('shade', 'visibility', 'none')
        // Si te está siguiendo (p. ej. al recalcular durante la ruta), no se aleja para enseñar la ruta entera.
        if (!live.current.follow) fitRoute(m, result, live.current.bottomInset)
      }
    }, () => {})
    return () => { cancelled = true }
  }, [result])

  useEffect(() => {
    if (!ready.current) return
    ready.current.then((m) => {
      const f: Feature[] = []
      if (from) f.push({ type: 'Feature', properties: { k: 'from' }, geometry: { type: 'Point', coordinates: from } })
      if (to) f.push({ type: 'Feature', properties: { k: 'to' }, geometry: { type: 'Point', coordinates: to } })
      const facing = navigating && heading !== null
      if (user) f.push({ type: 'Feature', properties: facing ? { k: 'user', heading } : { k: 'user' }, geometry: { type: 'Point', coordinates: user } })
      ;(m.getSource('points') as GeoJSONSource).setData({ type: 'FeatureCollection', features: f })
      // Siguiéndote: el mapa gira para que lo que tienes delante quede arriba.
      const { result: r, bottomInset: inset } = live.current
      if (follow && user) m.easeTo({ center: user, zoom: 17, bearing: facing ? heading : m.getBearing?.() ?? 0, offset: followOffset(inset, facing), duration: 400 })
      else if (!r && to) m.easeTo({ center: to, zoom: 15, offset: centerOffset(inset), duration: 500 })
      // Al elegir solo el origen (o «Mi ubicación»), el mapa va a él para que se vea dónde es.
      else if (!r && from) m.easeTo({ center: from, zoom: 16, offset: centerOffset(inset), duration: 500 })
    }, () => {})
  }, [from, to, user, follow, heading, navigating])

  // Lejos de la ruta (la has buscado desde otro sitio): se enseña la ruta entera, con el norte arriba.
  useEffect(() => {
    if (!far || !ready.current) return
    ready.current.then((m) => { const { result: r, bottomInset: inset } = live.current; if (r) fitRoute(m, r, inset) }, () => {})
  }, [far])

  // Al empezar la ruta, el punto pulsa una vez; al terminar, el mapa vuelve con el norte arriba.
  const wasNavigating = useRef(false)
  useEffect(() => {
    if (!ready.current || navigating === wasNavigating.current) return
    wasNavigating.current = navigating
    ready.current.then((m) => {
      if (!navigating) {
        // Al terminar se vuelve a ver la ruta entera (y el norte arriba).
        const { result: r, bottomInset: inset } = live.current
        if (r) fitRoute(m, r, inset)
        else if ((m.getBearing?.() ?? 0) !== 0) m.easeTo({ bearing: 0, duration: 600 })
        return
      }
      if (reducedMotion() || typeof requestAnimationFrame === 'undefined') return
      const t0 = performance.now()
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / 1200)
        m.setPaintProperty('user-pulse', 'circle-radius', 8 + 30 * k)
        m.setPaintProperty('user-pulse', 'circle-opacity', 0.45 * (1 - k))
        if (k < 1) requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    }, () => {})
  }, [navigating])

  useEffect(() => {
    if (!recenter || !ready.current) return
    ready.current.then((m) => {
      const { user: u, navigating: n, heading: h, bottomInset: inset } = live.current
      if (!u) return
      userMoved.current = false
      const facing = n && h !== null
      m.easeTo({ center: u, zoom: Math.max(m.getZoom?.() ?? 16, 16), ...(facing ? { bearing: h } : {}), offset: followOffset(inset, facing), duration: 500 })
    }, () => {})
  }, [recenter])

  // Al abrir con la vista plana no se toca la cámara (no interrumpe el encuadre de la ruta).
  const firstView = useRef(true)
  useEffect(() => {
    const skip = firstView.current && !threeD
    firstView.current = false
    if (!ready.current || skip) return
    ready.current.then((m) => {
      m.setLayoutProperty('building-3d', 'visibility', threeD ? 'visible' : 'none')
      // Al inclinar, la ruta se desplaza: se vuelve a encuadrar entera (salvo si te está siguiendo).
      // Se escucha antes de mover: sin animación, «moveend» llega en el mismo instante.
      m.once('moveend', () => { const { result: r, follow: f, bottomInset: inset } = live.current; if (r && !f) fitRoute(m, r, inset) })
      m.easeTo({ pitch: threeD ? 55 : 0, duration: reducedMotion() ? 0 : 600 })
    }, () => {})
  }, [threeD])

  useEffect(() => {
    document.documentElement.style.setProperty('--sheet-h', `${bottomInset}px`)
  }, [bottomInset])

  return (
    <div className="absolute inset-0">
      <div ref={box} className="h-full w-full" aria-label={label} />
    </div>
  )
}
