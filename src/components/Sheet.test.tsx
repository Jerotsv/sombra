// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Sheet from './Sheet'
import { t } from '../i18n'
import type { RouteResult } from '../lib/engine'

const result: RouteResult = {
  segments: [],
  shortest: [],
  length: 960, // 12 min
  shadePct: 80,
  shortLength: 800, // 10 min
  shortShadePct: 40,
  sunUp: true,
  quality: 'full',
  overlay: null,
}

function setup(over: Partial<Parameters<typeof Sheet>[0]> = {}) {
  const props = {
    d: t.es,
    hasDestination: true,
    timeChoice: 'now' as const,
    customTime: '2026-07-15T12:00',
    mode: 'balanced' as const,
    result,
    loading: false,
    error: null,
    following: false,
    showWinterHint: false,
    onTime: vi.fn(),
    onCustomTime: vi.fn(),
    onMode: vi.fn(),
    onStart: vi.fn(),
    onStop: vi.fn(),
    onTryJuly: vi.fn(),
    onHow: vi.fn(),
    ...over,
  }
  render(<Sheet {...props} />)
  return props
}

describe('panel inferior', () => {
  it('sin destino invita a elegirlo', () => {
    setup({ hasDestination: false, result: null })
    expect(screen.getByText(t.es.emptyTitle)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t.es.start })).toBeNull()
  })

  it('un error se ve aunque aún no haya destino (p. ej. sin permiso de ubicación)', () => {
    setup({ hasDestination: false, result: null, error: t.es.errors.locationDenied })
    expect(screen.getByRole('alert')).toHaveTextContent(t.es.errors.locationDenied)
  })

  it('mientras calcula lo anuncia a los lectores de pantalla', () => {
    setup({ loading: true })
    expect(screen.getByText(t.es.calculating).closest('[aria-live]')).toBeInTheDocument()
  })

  it('un error se muestra como alerta', () => {
    setup({ error: t.es.errors['no-route'] })
    expect(screen.getByRole('alert')).toHaveTextContent(t.es.errors['no-route'])
  })

  it('muestra el % de sombra, el tiempo y la comparación con la más corta', () => {
    setup()
    expect(screen.getByText('80 %')).toBeInTheDocument()
    expect(screen.getByText('12 min')).toBeInTheDocument()
    expect(screen.getByText('+2 min que la más corta')).toBeInTheDocument()
    // más corta: 480 m al sol = 6 min; esta: 192 m al sol = 2,4 min → 4 min menos al sol
    expect(screen.getByText(/40 % · 4 min menos al sol/)).toBeInTheDocument()
    expect(screen.getByText(t.es.quality.full)).toBeInTheDocument()
  })

  it('de noche explica que todo va a la sombra y no compara', () => {
    setup({ result: { ...result, sunUp: false, shadePct: 100, shortShadePct: 100 } })
    expect(screen.getByText(t.es.night)).toBeInTheDocument()
    expect(screen.queryByText(t.es.thisRoute)).toBeNull()
  })

  it('los modos son botones con estado pulsado', async () => {
    const p = setup()
    expect(screen.getByRole('button', { name: t.es.modes.balanced })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: t.es.modes.max })).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(screen.getByRole('button', { name: t.es.modes.max }))
    expect(p.onMode).toHaveBeenCalledWith('max')
  })

  it('los botones de hora llaman con su opción', async () => {
    const p = setup()
    await userEvent.click(screen.getByRole('button', { name: t.es.in2h }))
    expect(p.onTime).toHaveBeenCalledWith('2h')
  })

  it('el selector de fecha tiene nombre accesible', () => {
    setup()
    expect(screen.getByLabelText(t.es.pickTime)).toHaveAttribute('type', 'datetime-local')
  })

  it('en invierno ofrece probar julio', async () => {
    const p = setup({ showWinterHint: true })
    await userEvent.click(screen.getByRole('button', { name: t.es.tryJuly }))
    expect(p.onTryJuly).toHaveBeenCalled()
  })

  it('al seguir la ruta solo queda «Terminar»', async () => {
    const p = setup({ following: true })
    expect(screen.queryByRole('group', { name: t.es.modeGroup })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: t.es.stop }))
    expect(p.onStop).toHaveBeenCalled()
  })

  it('«Cómo funciona» abre la explicación', async () => {
    const p = setup()
    await userEvent.click(screen.getByRole('link', { name: t.es.how }))
    expect(p.onHow).toHaveBeenCalled()
  })

  it('funciona en inglés', () => {
    setup({ d: t.en })
    expect(screen.getByRole('button', { name: 'Start route' })).toBeInTheDocument()
    expect(screen.getByText('+2 min vs the shortest')).toBeInTheDocument()
  })
})
