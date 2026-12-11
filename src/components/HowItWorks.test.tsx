// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import HowItWorks from './HowItWorks'

describe('Cómo funciona', () => {
  it.each(['es', 'en'] as const)('la privacidad dice quién es el responsable, qué sale del móvil y dónde reclamar (%s)', (lang) => {
    const { container } = render(<HowItWorks lang={lang} updated={null} onClose={vi.fn()} />)
    const text = container.textContent ?? ''
    expect(text).toContain('jeronimotsv@gmail.com')
    expect(text).toMatch(/Nominatim/)
    expect(text).toMatch(lang === 'es' ? /coordenadas aproximadas/ : /approximate coordinates/)
    expect(text).toMatch(/6\.1\.f/)
    expect(text).toContain('aepd.es')
    expect(text).not.toMatch(/no quién eres|not who you are/)
  })

  it.each(['es', 'en'] as const)('incluye todas las atribuciones obligatorias (%s)', (lang) => {
    const { container } = render(<HowItWorks lang={lang} updated="2026-12-09" onClose={vi.fn()} />)
    const text = container.textContent ?? ''
    expect(text).toMatch(lang === 'es' ? /transformada a partir de datos de la DG del Catastro/ : /Transformed from Dirección General del Catastro data/)
    expect(text).toContain('Ayuntamiento de Madrid – datos.madrid.es')
    expect(text).toMatch(/OpenStreetMap/)
    expect(text).toMatch(/ODbL/)
    expect(text).toContain('AEMET')
    expect(text).toContain(lang === 'es' ? '9 de diciembre de 2026' : '9 December 2026')
  })

  it.each([['es', /brújula/], ['en', /compass/]] as const)('explica en privacidad que la brújula no sale del móvil (%s)', (lang, word) => {
    const { container } = render(<HowItWorks lang={lang} updated={null} onClose={vi.fn()} />)
    const p = [...container.querySelectorAll('p, li')].find((el) => word.test(el.textContent ?? ''))
    expect(p?.textContent).toMatch(lang === 'es' ? /no sale de tu dispositivo|Tampoco sale/ : /never leaves your device/)
  })

  it.each([['es', /Hora de salida.*cada media hora.*10 puntos/], ['en', /Departure time.*every half hour.*10 points/]] as const)('explica cómo se elige la hora de salida (%s)', (lang, re) => {
    const { container } = render(<HowItWorks lang={lang} updated={null} onClose={vi.fn()} />)
    expect(container.textContent).toMatch(re)
  })

  it('las fuentes enlazan con https y se abren aparte', () => {
    render(<HowItWorks lang="es" updated={null} onClose={vi.fn()} />)
    const external = screen.getAllByRole('link').filter((a) => a.getAttribute('target') === '_blank')
    expect(external.length).toBeGreaterThanOrEqual(5)
    for (const a of external) {
      expect(a.getAttribute('href')).toMatch(/^https:\/\//)
      expect(a.getAttribute('rel')).toContain('noreferrer')
    }
  })

  it('«Enviar sugerencia» abre el correo con asunto', () => {
    render(<HowItWorks lang="es" updated={null} onClose={vi.fn()} />)
    expect(screen.getByRole('link', { name: 'Enviar sugerencia' }).getAttribute('href')).toMatch(/^mailto:[^@]+@[^?]+\?subject=Sombra$/)
  })

  it('no muestra datos personales aparte del correo', () => {
    const { container } = render(<HowItWorks lang="es" updated={null} onClose={vi.fn()} />)
    expect(container.textContent).not.toMatch(/\+34|\b[6789]\d{8}\b|tel:/)
  })

  it('al abrirse pone el foco en el título y «Volver al mapa» cierra', async () => {
    const onClose = vi.fn()
    render(<HowItWorks lang="es" updated={null} onClose={onClose} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: 'Volver al mapa' }))
    expect(onClose).toHaveBeenCalled()
  })

  it.each([['es', 'Hecho por'], ['en', 'Made by']] as const)('la cabecera dice quién la ha hecho y enlaza al portfolio (%s)', (lang, made) => {
    const { container } = render(<HowItWorks lang={lang} updated={null} onClose={vi.fn()} />)
    const header = container.querySelector('header')!
    expect(header.querySelector('img[src$="icon.svg"]')).not.toBeNull()
    expect(header.textContent).toContain(made)
    const me = screen.getByRole('link', { name: 'Jerónimo Tostado' })
    expect(me).toHaveAttribute('href', 'https://jerotsv.github.io/')
    expect(me).toHaveAttribute('target', '_blank')
  })

  it('es un diálogo: Escape cierra y el foco vuelve a donde estaba', async () => {
    const before = document.createElement('button')
    document.body.append(before)
    before.focus()
    const onClose = vi.fn()
    const view = render(<HowItWorks lang="es" updated={null} onClose={onClose} />)
    expect(screen.getByRole('dialog', { name: 'Cómo funciona' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
    view.unmount()
    await waitFor(() => expect(before).toHaveFocus())
    before.remove()
  })

  it('enlaza al código abierto en GitHub', () => {
    render(<HowItWorks lang="es" updated={null} onClose={vi.fn()} />)
    expect(screen.getByRole('link', { name: /código/i })).toHaveAttribute('href', 'https://github.com/Jerotsv/sombra')
  })
})
