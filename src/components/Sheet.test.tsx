// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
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
  fountains: [],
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
    onLang: vi.fn(),
    ...over,
  }
  render(<Sheet {...props} />)
  return props
}

describe('panel inferior', () => {
  it('sin destino se presenta: icono, nombre y para qué sirve', () => {
    setup({ hasDestination: false, result: null })
    expect(screen.getByText('Sombra')).toBeInTheDocument()
    expect(screen.getByText(t.es.subtitle)).toBeInTheDocument()
    const icon = document.querySelector('img[src$="icon.svg"]')
    expect(icon).not.toBeNull()
    expect(icon).toHaveAttribute('alt', '') // decorativo: el nombre ya está escrito al lado
  })

  it('con una ruta ya no se presenta (el espacio es para el resultado)', () => {
    setup()
    expect(screen.queryByText('Sombra')).toBeNull()
    expect(document.querySelector('img[src$="icon.svg"]')).toBeNull()
  })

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
    expect(screen.getByRole('status')).toHaveTextContent(t.es.calculating)
  })

  it('si el cálculo tarda, explica que fuera de Madrid se descargan los edificios', () => {
    vi.useFakeTimers()
    try {
      setup({ loading: true })
      expect(screen.getByRole('status')).toHaveTextContent(t.es.calculating)
      act(() => { vi.advanceTimersByTime(5000) })
      expect(screen.getByRole('status')).toHaveTextContent(t.es.calculatingSlow)
    } finally {
      vi.useRealTimers()
    }
  })

  it('cuenta las fuentes de agua cerca de la ruta, y no dice nada si no hay', () => {
    const props = setup({ result: { ...result, fountains: [[-3.7, 40.4], [-3.71, 40.41]] } })
    expect(screen.getByText('2 fuentes de agua potable cerca de la ruta')).toBeInTheDocument()
    cleanup()
    setup({ ...props, result })
    expect(screen.queryByText(/fuentes? de agua/)).toBeNull()
    expect(t.es.fountains(1)).toBe('1 fuente de agua potable cerca de la ruta')
    expect(t.en.fountains(3)).toBe('3 drinking fountains near the route')
  })

  it('fuera de Madrid la calidad dice que es una estimación en beta', () => {
    setup({ result: { ...result, quality: 'partial' } })
    expect(screen.getByText('Datos estimados (beta)')).toBeInTheDocument()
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

  it('la hora es «Ahora» o una fecha y hora concretas (sin «En 1 h» ni «En 2 h»)', async () => {
    const p = setup({ timeChoice: 'custom' })
    expect(screen.queryByRole('button', { name: /En 1 h|En 2 h/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: t.es.now }))
    expect(p.onTime).toHaveBeenCalledWith('now')
  })

  it('la raya de arriba pliega el panel para ver el mapa, y lo vuelve a abrir', async () => {
    setup()
    const handle = screen.getByRole('button', { name: t.es.collapse })
    expect(handle).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(handle)
    // plegado: queda una línea con el resumen; los controles se esconden
    expect(screen.queryByRole('group', { name: t.es.modeGroup })).toBeNull()
    expect(screen.queryByRole('button', { name: t.es.start })).toBeNull()
    expect(screen.getByRole('button', { name: t.es.expand })).toHaveTextContent('80 % a la sombra · 12 min')
    await userEvent.click(screen.getByRole('button', { name: t.es.expand }))
    expect(screen.getByRole('group', { name: t.es.modeGroup })).toBeInTheDocument()
  })

  it('también se pliega deslizando la raya hacia abajo y se abre deslizando hacia arriba', () => {
    setup()
    const handle = screen.getByRole('button', { name: t.es.collapse })
    // jsdom no tiene PointerEvent: se usa un MouseEvent con el mismo nombre, que React recibe igual.
    const swipe = (el: HTMLElement, y0: number, y1: number) => {
      fireEvent(el, new MouseEvent('pointerdown', { bubbles: true, clientY: y0 }))
      fireEvent(el, new MouseEvent('pointerup', { bubbles: true, clientY: y1 }))
      fireEvent.click(el)
    }
    swipe(handle, 500, 580)
    const open = screen.getByRole('button', { name: t.es.expand })
    swipe(open, 700, 620)
    expect(screen.getByRole('group', { name: t.es.modeGroup })).toBeInTheDocument()
  })

  it('plegado sin ruta, invita a elegir destino', async () => {
    setup({ hasDestination: false, result: null })
    await userEvent.click(screen.getByRole('button', { name: t.es.collapse }))
    expect(screen.getByText(t.es.emptyTitle)).toBeInTheDocument()
  })

  it('el cambio de idioma está abajo, junto a «Cómo funciona»', async () => {
    const onLang = vi.fn()
    setup({ onLang })
    await userEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(onLang).toHaveBeenCalled()
  })

  it('al seguir la ruta no se ofrece cambiar de idioma', () => {
    setup({ following: true, onLang: vi.fn() })
    expect(screen.queryByRole('button', { name: 'English' })).toBeNull()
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

  it('fuera de la ruta avisa y ofrece recalcular (también con el panel plegado)', async () => {
    const onReroute = vi.fn()
    setup({ following: true, offRoute: true, onReroute })
    expect(screen.getByRole('alert')).toHaveTextContent(t.es.offRoute)
    await userEvent.click(screen.getByRole('button', { name: t.es.reroute }))
    expect(onReroute).toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: t.es.collapse }))
    expect(screen.getByText(t.es.offRoute)).toBeInTheDocument()
  })

  it('lejos de la ruta dice a cuánto estás; ofrece recalcular solo si no es demasiado lejos', async () => {
    const onReroute = vi.fn()
    setup({ following: true, far: 9800, onReroute })
    expect(screen.getByRole('status')).toHaveTextContent('Estás a 9,8 km de la ruta')
    expect(screen.getByText(t.es.farHint)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t.es.reroute })).toBeNull()
    cleanup()
    setup({ following: true, far: 640, onReroute })
    expect(screen.getByRole('status')).toHaveTextContent('Estás a 650 m de la ruta')
    await userEvent.click(screen.getByRole('button', { name: t.es.reroute }))
    expect(onReroute).toHaveBeenCalled()
  })

  it('si el móvil está en otra zona horaria, dice de qué hora se habla junto al selector', () => {
    setup({ zoneHint: 'Hora de Canarias' })
    expect(screen.getByLabelText('Elegir fecha y hora')).toHaveAccessibleDescription('Hora de Canarias')
    cleanup()
    setup({ zoneHint: null })
    expect(screen.queryByText(/^Hora de/)).toBeNull()
  })

  describe('¿A qué hora salgo?', () => {
    const at = (hhmm: string) => Date.parse(`2027-07-15T${hhmm}:00+02:00`) // hora de Madrid
    const opt = (hhmm: string, shadePct: number, sunUp = true) => ({ time: at(hhmm), shadePct, length: 1400, sunUp })
    // La ruta elegida (a las 18:30) va un 80 % a la sombra.
    const times = [opt('19:00', 78), opt('19:30', 88), opt('20:00', 92), opt('22:30', 100, false)]

    it('si salir más tarde da claramente más sombra, lo sugiere y se puede elegir esa hora', async () => {
      const onPickTime = vi.fn()
      setup({ times, onPickTime })
      expect(screen.getByText('Si sales a las 20:00, irás un 92 % a la sombra.')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Salir a las 20:00' }))
      expect(onPickTime).toHaveBeenCalledWith(at('20:00'))
    })

    it('en una ruta en Canarias, las horas son las de Canarias (una menos)', () => {
      setup({ times, zone: 'Atlantic/Canary' })
      expect(screen.getByText('Si sales a las 19:00, irás un 92 % a la sombra.')).toBeInTheDocument()
    })

    it('si no gana claramente, no sugiere nada', () => {
      setup({ times: [opt('19:00', 80)] })
      expect(screen.queryByText(/Si sales a las/)).toBeNull()
    })

    it('«Ver otras horas» enseña una barra por hora (solo de día); tocar una calcula la ruta a esa hora', async () => {
      const onPickTime = vi.fn()
      setup({ times, onPickTime })
      await userEvent.click(screen.getByRole('button', { name: 'Ver otras horas' }))
      const bars = within(screen.getByRole('group', { name: 'Sombra según la hora' })).getAllByRole('button')
      expect(bars.map((b) => b.getAttribute('aria-label'))).toEqual([
        'Salir a las 18:30: 80 % a la sombra',
        'Salir a las 19:00: 78 % a la sombra',
        'Salir a las 19:30: 88 % a la sombra',
        'Salir a las 20:00: 92 % a la sombra',
      ])
      expect(bars[0]).toHaveAttribute('aria-current', 'true')
      await userEvent.click(bars[2])
      expect(onPickTime).toHaveBeenCalledWith(at('19:30'))
      await userEvent.click(screen.getByRole('button', { name: 'Ocultar horas' }))
      expect(screen.queryByRole('group', { name: 'Sombra según la hora' })).toBeNull()
    })

    it('de noche, o mientras se calcula, no aparece', () => {
      setup({ times: null })
      expect(screen.queryByRole('button', { name: 'Ver otras horas' })).toBeNull()
      cleanup()
      setup({ times, result: { ...result, sunUp: false } })
      expect(screen.queryByRole('button', { name: 'Ver otras horas' })).toBeNull()
    })

    it('en inglés', () => {
      expect(t.en.whenSuggest('20:00', 92)).toBe('If you leave at 20:00, 92% of the way will be in the shade.')
      expect(t.en.clock(at('20:00'))).toBe('20:00')
    })
  })

  it('al llegar enseña el resumen y se cierra', async () => {
    const onCloseArrived = vi.fn()
    setup({ arrived: { pct: 80, minutes: 14 }, onCloseArrived })
    expect(screen.getByRole('status')).toHaveTextContent('Has llegado')
    expect(screen.getByText('En 14 min, con un 80 % del camino a la sombra.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: t.es.close }))
    expect(onCloseArrived).toHaveBeenCalled()
    expect(t.en.arrivedText(80, t.en.minutes(12))).toBe('In 12 min, with 80% of the way in the shade.')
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

describe('estado del panel', () => {
  it('plegado mientras recalcula no enseña el resultado anterior como si fuera el nuevo', async () => {
    setup({ loading: true })
    await userEvent.click(screen.getByRole('button', { name: t.es.collapse }))
    expect(screen.getByRole('button', { name: t.es.expand })).toHaveTextContent(t.es.calculating)
  })

  it('plegado con un error, dice el error', async () => {
    setup({ error: t.es.errors['no-route'] })
    await userEvent.click(screen.getByRole('button', { name: t.es.collapse }))
    expect(screen.getByRole('button', { name: t.es.expand })).toHaveTextContent(t.es.errors['no-route'])
  })

  it('una sola zona de avisos anuncia el resultado a los lectores de pantalla', () => {
    setup()
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.getByRole('status')).toHaveTextContent('80 % a la sombra · 12 min')
  })

  it('durante la ruta, si recalcular falla, lo dice y sigue con la ruta de antes', () => {
    setup({ following: true, error: t.es.errors.generic })
    expect(screen.getByRole('alert')).toHaveTextContent(t.es.errors.generic)
    expect(screen.getByText('80 %')).toBeInTheDocument()
  })

  it('en inglés el porcentaje va sin espacio', () => {
    setup({ d: t.en })
    expect(screen.getByText('80%')).toBeInTheDocument()
  })

  it('el modo elegido se distingue por algo más que el fondo (borde de sol)', () => {
    setup()
    expect(screen.getByRole('button', { name: t.es.modes.balanced })).toHaveClass('border-sun')
  })

  it('el campo de fecha espera a que dejes de escribir antes de recalcular', () => {
    vi.useFakeTimers()
    try {
      const p = setup({ timeChoice: 'custom' })
      const input = screen.getByLabelText(t.es.pickTime)
      fireEvent.change(input, { target: { value: '2027-07-15T18:00' } })
      fireEvent.change(input, { target: { value: '2027-07-15T18:30' } })
      expect(p.onCustomTime).not.toHaveBeenCalled()
      act(() => { vi.advanceTimersByTime(400) })
      expect(p.onCustomTime).toHaveBeenCalledTimes(1)
      expect(p.onCustomTime).toHaveBeenCalledWith('2027-07-15T18:30')
    } finally {
      vi.useRealTimers()
    }
  })

  it('al terminar la ruta el foco no se pierde: va al botón principal', async () => {
    const props = { d: t.es, hasDestination: true, timeChoice: 'now' as const, customTime: '2026-07-15T12:00', mode: 'balanced' as const, result, loading: false, error: null, showWinterHint: false, onTime: vi.fn(), onCustomTime: vi.fn(), onMode: vi.fn(), onStart: vi.fn(), onStop: vi.fn(), onTryJuly: vi.fn(), onHow: vi.fn(), onLang: vi.fn() }
    const view = render(<Sheet {...props} following />)
    screen.getByRole('button', { name: t.es.stop }).focus()
    view.rerender(<Sheet {...props} following={false} />)
    expect(screen.getByRole('button', { name: t.es.start })).toHaveFocus()
  })
})
