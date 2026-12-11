import { describe, expect, it, vi } from 'vitest'
import { initialLang, t } from './i18n'

function shape(v: unknown): unknown {
  if (typeof v === 'function') return 'function'
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, shape(x)]))
  return typeof v
}

describe('textos ES/EN', () => {
  it('los dos idiomas tienen las mismas claves', () => {
    expect(shape(t.en)).toEqual(shape(t.es))
  })

  it('ningún texto está vacío', () => {
    for (const lang of ['es', 'en'] as const) {
      const walk = (v: unknown): void => {
        if (typeof v === 'string') expect(v.trim(), lang).not.toBe('')
        else if (v && typeof v === 'object') Object.values(v).forEach(walk)
      }
      walk(t[lang])
    }
  })

  it('la diferencia de tiempo se explica bien', () => {
    expect(t.es.extra(0)).toBe('igual que la más corta')
    expect(t.es.extra(3)).toBe('+3 min que la más corta')
    expect(t.en.extra(-1)).toBe('same as the shortest')
    expect(t.es.km(1.25)).toBe('1,3 km')
    expect(t.en.km(1.25)).toBe('1.3 km')
  })

  it('el porcentaje se escribe como en cada idioma: «75 %» en español, «75%» en inglés (también en el panel plegado)', () => {
    expect(t.es.summary(75, '9 min')).toBe(`${t.es.pct(75)} a la sombra · 9 min`)
    expect(t.en.summary(75, '9 min')).toBe(`${t.en.pct(75)} in the shade · 9 min`)
  })

  it('hay un mensaje para cada error del motor', () => {
    for (const code of ['no-streets', 'no-route', 'locationDenied', 'locationUnavailable', 'locationTimeout', 'generic']) {
      expect(t.es.errors).toHaveProperty(code)
      expect(t.en.errors).toHaveProperty(code)
    }
  })
})

describe('idioma inicial', () => {
  it('usa el idioma guardado', () => {
    localStorage.setItem('sombra.lang', 'en')
    expect(initialLang()).toBe('en')
  })

  it('si no hay nada guardado, el del navegador', () => {
    vi.stubGlobal('navigator', { language: 'es-ES' })
    expect(initialLang()).toBe('es')
    vi.stubGlobal('navigator', { language: 'fr-FR' })
    expect(initialLang()).toBe('en')
    vi.unstubAllGlobals()
  })
})

describe('textos con números', () => {
  it('la distancia se redondea antes de elegir la unidad: 980 m es «1 km», no «1000 m»', async () => {
    const { t } = await import('./i18n')
    expect(t.es.away(980)).toBe('1 km')
    expect(t.es.away(640)).toBe('650 m')
    expect(t.en.away(9800)).toBe('9.8 km')
  })

  it('los errores se guardan como código y se traducen al mostrarlos', async () => {
    const { t, errorText } = await import('./i18n')
    expect(errorText(t.en, 'no-route')).toBe(t.en.errors['no-route'])
    expect(errorText(t.es, 'algo-raro')).toBe(t.es.errors.generic)
    expect(errorText(t.es, null)).toBeNull()
  })
})
