// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import HowItWorks from './HowItWorks'

describe('Cómo funciona', () => {
  it.each(['es', 'en'] as const)('incluye todas las atribuciones obligatorias (%s)', (lang) => {
    const { container } = render(<HowItWorks lang={lang} updated="2026-12-09" onClose={vi.fn()} />)
    const text = container.textContent ?? ''
    expect(text).toContain('© Dirección General del Catastro')
    expect(text).toContain('Ayuntamiento de Madrid – datos.madrid.es')
    expect(text).toMatch(/OpenStreetMap/)
    expect(text).toMatch(/ODbL/)
    expect(text).toContain('AEMET')
    expect(text).toContain('2026-12-09')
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
})
