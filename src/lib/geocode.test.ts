import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearPlaceCache, describePlace, reversePlace, searchPlaces } from './geocode'

const photon = {
  features: [{ geometry: { coordinates: [-3.6455, 40.4705] }, properties: { name: 'Centro Comercial Gran Vía de Hortaleza', street: 'Calle de Arequipa', district: 'Hortaleza', city: 'Madrid' } }],
}
const nominatim = [
  { lon: '-3.6455', lat: '40.4705', name: 'Centro Comercial Gran Vía de Hortaleza', address: { road: 'Calle de Arequipa', suburb: 'Hortaleza', city: 'Madrid' } },
]

/** fetch simulado: cada servicio responde tras `ms` milisegundos (o falla si `ms` es 'fail'). */
function services(o: { photon: number | 'fail'; nominatim: number | 'fail' }) {
  const f = vi.fn((url: string, init?: RequestInit) => {
    const which = url.includes('photon') ? 'photon' : 'nominatim'
    const ms = o[which]
    return new Promise<Response>((resolve, reject) => {
      if (ms === 'fail') return reject(new TypeError('network'))
      const h = setTimeout(() => resolve(new Response(JSON.stringify(which === 'photon' ? photon : nominatim))), ms)
      init?.signal?.addEventListener('abort', () => { clearTimeout(h); reject(new DOMException('abort', 'AbortError')) })
    })
  })
  vi.stubGlobal('fetch', f)
  return f
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); clearPlaceCache() })

describe('buscar lugares', () => {
  it('con menos de 3 letras no busca', async () => {
    const f = services({ photon: 0, nominatim: 0 })
    expect(await searchPlaces('ce', 'es')).toEqual([])
    expect(f).not.toHaveBeenCalled()
  })

  it('si Photon responde rápido, usa Photon y no molesta a Nominatim', async () => {
    const f = services({ photon: 10, nominatim: 10 })
    const r = await searchPlaces('centro comercial hortaleza', 'es')
    expect(r[0]).toMatchObject({ name: 'Centro Comercial Gran Vía de Hortaleza', detail: 'Calle de Arequipa, Hortaleza, Madrid' })
    expect(f).toHaveBeenCalledTimes(1)
  })

  // Fallo real (9 dic. 2026): Photon tardaba 17–32 s y «centro comercial hortaleza» no daba ninguna sugerencia.
  it('si Photon tarda, busca en Nominatim y devuelve lo primero que llegue', async () => {
    vi.useFakeTimers()
    const f = services({ photon: 30000, nominatim: 300 })
    const p = searchPlaces('centro comercial hortaleza', 'es')
    await vi.advanceTimersByTimeAsync(3000)
    const r = await p
    expect(r[0]).toMatchObject({ name: 'Centro Comercial Gran Vía de Hortaleza', p: [-3.6455, 40.4705] })
    expect(String(f.mock.calls[1][0])).toContain('nominatim.openstreetmap.org/search')
    expect(String(f.mock.calls[1][0])).toContain('countrycodes=es')
  })

  it('si Photon no encuentra nada, prueba en Nominatim', async () => {
    const f = vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('photon') ? { features: [] } : nominatim)))
    vi.stubGlobal('fetch', f)
    expect(await searchPlaces('centro comercial hortaleza', 'es')).toHaveLength(1)
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('si Photon falla, pasa a Nominatim sin esperar', async () => {
    services({ photon: 'fail', nominatim: 10 })
    const r = await searchPlaces('centro comercial hortaleza', 'es')
    expect(r).toHaveLength(1)
  })

  it('si los dos fallan, lo dice (para avisar al usuario) en vez de devolver una lista vacía', async () => {
    services({ photon: 'fail', nominatim: 'fail' })
    await expect(searchPlaces('centro comercial hortaleza', 'es')).rejects.toThrow('unavailable')
  })

  it('recuerda las búsquedas ya hechas', async () => {
    const f = services({ photon: 0, nominatim: 0 })
    await searchPlaces('plaza de oriente', 'es')
    await searchPlaces('Plaza de Oriente ', 'es')
    expect(f).toHaveBeenCalledTimes(1)
  })
})

describe('dirección de un punto (para «Mi ubicación»)', () => {
  it('calle y número', () => {
    expect(describePlace({ road: 'Puerta del Sol', house_number: '12', city: 'Madrid' })).toBe('Puerta del Sol, 12')
  })
  it('sin número, la calle; sin calle, el barrio', () => {
    expect(describePlace({ pedestrian: 'Plaza Mayor' })).toBe('Plaza Mayor')
    expect(describePlace({ suburb: 'Hortaleza', city: 'Madrid' })).toBe('Hortaleza')
    expect(describePlace({})).toBeNull()
  })
  it('pide la dirección a Nominatim con las coordenadas', async () => {
    const f = vi.fn(async (_url: string) => new Response(JSON.stringify({ address: { road: 'Puerta del Sol', house_number: '12' } })))
    vi.stubGlobal('fetch', f)
    expect(await reversePlace([-3.7035, 40.4169], 'es')).toBe('Puerta del Sol, 12')
    expect(String(f.mock.calls[0][0])).toMatch(/reverse.*lat=40\.4169.*lon=-3\.7035/)
  })
  it('si no se puede, no rompe nada', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    expect(await reversePlace([-3.7, 40.4], 'es')).toBeNull()
  })
})
