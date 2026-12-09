// Búsqueda de lugares con Photon (komoot), basado en OpenStreetMap.
import type { LngLat } from './geo'

export interface Place { name: string; detail: string; p: LngLat }

const MADRID: LngLat = [-3.7038, 40.4168]

export async function searchPlaces(q: string, lang: 'es' | 'en', near: LngLat = MADRID, signal?: AbortSignal): Promise<Place[]> {
  if (q.trim().length < 3) return []
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5&lang=${lang === 'es' ? 'default' : 'en'}&lat=${near[1]}&lon=${near[0]}&bbox=-9.6,35.9,4.4,43.9`
  const res = await fetch(url, { signal })
  if (!res.ok) return []
  const json = await res.json()
  return json.features.map((f: { geometry: { coordinates: LngLat }; properties: Record<string, string> }) => {
    const pr = f.properties
    const name = pr.name || [pr.street, pr.housenumber].filter(Boolean).join(' ') || pr.city || '—'
    const detail = [pr.street && pr.name ? pr.street : '', pr.district, pr.city].filter(Boolean).join(', ')
    return { name, detail, p: f.geometry.coordinates }
  })
}
