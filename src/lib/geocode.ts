// Búsqueda de lugares, con datos de OpenStreetMap.
// Photon (komoot) da las sugerencias mientras se escribe. Si tarda más de 2,5 s, falla o no encuentra nada,
// se pregunta a Nominatim (OSM), que responde rápido. Nominatim no admite autocompletar letra a letra:
// solo se le pregunta después de esa espera y con la búsqueda ya parada (el campo espera a que se deje de escribir).
import type { LngLat } from './geo'

export interface Place { name: string; detail: string; p: LngLat }

/** Solo lugares con coordenadas válidas (un servicio podría devolver algo raro). */
const valid = (pl: Place) => Number.isFinite(pl.p[0]) && Number.isFinite(pl.p[1])

const MADRID: LngLat = [-3.7038, 40.4168]
const PHOTON_PATIENCE = 2500
const cache = new Map<string, Place[]>()

/** Solo para los tests. */
export function clearPlaceCache() { cache.clear() }

async function photon(q: string, lang: 'es' | 'en', near: LngLat, signal?: AbortSignal): Promise<Place[]> {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5&lang=${lang === 'es' ? 'default' : 'en'}&lat=${near[1]}&lon=${near[0]}&bbox=-9.6,35.9,4.4,43.9`
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error('photon')
  const json = await res.json()
  return json.features.map((f: { geometry: { coordinates: LngLat }; properties: Record<string, string> }) => {
    const pr = f.properties
    const name = pr.name || [pr.street, pr.housenumber].filter(Boolean).join(' ') || pr.city || '—'
    const detail = [pr.street && pr.name ? pr.street : '', pr.district, pr.city].filter(Boolean).join(', ')
    return { name, detail, p: [Number(f.geometry.coordinates[0]), Number(f.geometry.coordinates[1])] as LngLat }
  }).filter(valid)
}

type Address = Record<string, string | undefined>

async function nominatim(q: string, lang: 'es' | 'en', near: LngLat, signal?: AbortSignal): Promise<Place[]> {
  const box = [near[0] - 0.3, near[1] + 0.25, near[0] + 0.3, near[1] - 0.25].join(',')
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&countrycodes=es&accept-language=${lang}&viewbox=${box}&q=${encodeURIComponent(q)}`
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error('nominatim')
  const json: { lon: string; lat: string; name?: string; display_name?: string; address?: Address }[] = await res.json()
  return json.map((r) => {
    const a = r.address ?? {}
    const street = describePlace(a)
    const name = r.name || street || r.display_name?.split(',')[0] || '—'
    const detail = [street !== name ? a.road || a.pedestrian : '', a.suburb || a.city_district, a.city || a.town || a.village].filter(Boolean).join(', ')
    return { name, detail, p: [Number(r.lon), Number(r.lat)] as LngLat }
  }).filter(valid)
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const h = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => { clearTimeout(h); resolve() })
  })

/**
 * Sugerencias para lo escrito. Devuelve [] si no hay resultados y lanza Error('unavailable')
 * si ningún servicio responde, para que la interfaz pueda decir cuál de las dos cosas pasa.
 */
export async function searchPlaces(q: string, lang: 'es' | 'en', near: LngLat = MADRID, signal?: AbortSignal): Promise<Place[]> {
  const query = q.trim().replace(/\s+/g, ' ')
  if (query.length < 3) return []
  const key = `${lang}|${query.toLowerCase()}`
  const hit = cache.get(key)
  if (hit) return hit

  // Photon con un margen de espera; si no llega a tiempo, falla o viene vacío, Nominatim.
  const stop = new AbortController()
  signal?.addEventListener('abort', () => stop.abort())
  const nonEmpty = (r: Place[]) => (r.length ? r : Promise.reject(new Error('empty')))
  const fromPhoton = photon(query, lang, near, stop.signal).then(nonEmpty)
  const backup = Promise.race([fromPhoton.then(() => {}, () => {}), wait(PHOTON_PATIENCE, stop.signal)]).then(() => {
    if (stop.signal.aborted) throw new DOMException('abort', 'AbortError')
    return nominatim(query, lang, near, stop.signal).then(nonEmpty)
  })
  try {
    const r = await Promise.any([fromPhoton, backup])
    stop.abort()
    cache.set(key, r)
    return r
  } catch (e) {
    if (signal?.aborted) throw new DOMException('abort', 'AbortError')
    // Al menos un servicio respondió, pero sin resultados: no hay nada con ese nombre.
    if ((e as AggregateError).errors?.some((x: Error) => x?.message === 'empty')) { cache.set(key, []); return [] }
    throw new Error('unavailable')
  }
}

/** Texto corto de una dirección: «Calle, número», o la calle, o el barrio. */
export function describePlace(a: Address): string | null {
  const street = a.road || a.pedestrian || a.footway || a.square || a.path
  if (street) return a.house_number ? `${street}, ${a.house_number}` : street
  return a.neighbourhood || a.quarter || a.suburb || a.city_district || a.town || a.village || a.city || null
}

/**
 * Dirección del punto donde estás (para «Mi ubicación»). null si no se puede saber.
 * Se envía redondeada a 4 decimales (unos 11 m): basta para saber la calle y no da tu posición exacta.
 */
export async function reversePlace(p: LngLat, lang: 'es' | 'en'): Promise<string | null> {
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=${lang}&lat=${p[1].toFixed(4)}&lon=${p[0].toFixed(4)}`)
    if (!res.ok) return null
    const json: { address?: Address } = await res.json()
    return json.address ? describePlace(json.address) : null
  } catch {
    return null
  }
}
