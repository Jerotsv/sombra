import { describe, expect, it } from 'vitest'
import { CSP, HOSTS, runtimeCaching } from './pwa'
import { readFileSync } from 'node:fs'

const rule = (url: string) => runtimeCaching.find((r) => r.urlPattern.test(url))?.options.cacheName

describe('app instalable: qué se guarda sin conexión', () => {
  it('cada archivo va a su caché', () => {
    expect(rule('https://jerotsv.github.io/sombra/data/madrid/index.json')).toBe('datos-madrid-indice')
    expect(rule('https://jerotsv.github.io/sombra/data/madrid/-741_8083.json')).toBe('datos-madrid')
    expect(rule('https://tiles.openfreemap.org/planet/20261201/14/8000/6000.pbf')).toBe('mapa')
  })

  it('no guarda páginas ajenas que solo mencionan el mapa en la dirección', () => {
    expect(rule('https://example.com/?next=tiles.openfreemap.org')).toBeUndefined()
    expect(rule('https://nominatim.openstreetmap.org/search?q=data/madrid/index.json')).toBeUndefined()
  })

  it('todo lo guardado caduca y solo guarda respuestas correctas', () => {
    for (const r of runtimeCaching) expect(r.options.cacheableResponse.statuses).toEqual([200])
    for (const r of runtimeCaching.filter((x) => x.handler !== 'NetworkFirst')) expect(r.options.expiration?.maxAgeSeconds).toBeGreaterThan(0)
  })
})

describe('política de seguridad', () => {
  it('deja pedir datos a todos los servicios que usa la app, y a ninguno más', () => {
    const connect = CSP.split('; ').find((d) => d.startsWith('connect-src'))!
    // cada servicio que aparece en el código está en la lista
    const code = ['lib/data.ts', 'lib/geocode.ts', 'components/MapView.tsx'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n')
    for (const origin of new Set([...code.matchAll(/https:\/\/[a-z0-9.-]+/g)].map((m) => m[0]))) expect(connect, origin).toContain(origin)
    expect(connect).not.toContain('*')
    // la capa de sombra llega como imagen data: (vacía al empezar) y luego blob:
    expect(connect).toContain('data: blob:')
    expect(HOSTS.visitas.every((h) => h.startsWith('https://'))).toBe(true)
  })

  it('no permite scripts en línea ni de otros sitios (salvo el contador de visitas)', () => {
    const script = CSP.split('; ').find((d) => d.startsWith('script-src'))!
    expect(script).toBe("script-src 'self' https://gc.zgo.at")
  })

  it('el contador de visitas se carga por https', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
    expect(html).toContain('src="https://gc.zgo.at/count.js"')
    expect(html).not.toMatch(/src="\/\/gc/)
  })
})
