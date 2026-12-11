// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useDepartureTime } from './useDepartureTime'
import { deviceIn } from '../test/deviceZone'

const MADRID = 'Europe/Madrid'
const CANARY = 'Atlantic/Canary'

// Lo que se elige es la hora del sitio de la ruta, esté donde esté el móvil.
describe.each(['America/New_York', 'Asia/Tokyo'])('useDepartureTime con el móvil en %s', (device) => {
  deviceIn(device)
  afterEach(() => vi.useRealTimers())

  it('las 18:30 elegidas son las 18:30 de Madrid', () => {
    const { result } = renderHook(() => useDepartureTime(MADRID))
    act(() => result.current.chooseCustom('2027-07-15T18:30'))
    expect(result.current.time()).toBe(Date.parse('2027-07-15T18:30:00+02:00'))
  })

  it('en Canarias, las 18:30 de Canarias (una hora más tarde que las de Madrid)', () => {
    const { result } = renderHook(() => useDepartureTime(CANARY))
    act(() => result.current.chooseCustom('2027-07-15T18:30'))
    expect(result.current.time()).toBe(Date.parse('2027-07-15T18:30:00+01:00'))
  })

  it('una hora elegida desde la lista se enseña en la hora de Madrid', () => {
    const { result } = renderHook(() => useDepartureTime(MADRID))
    act(() => result.current.chooseAt(Date.parse('2027-07-15T19:00:00+02:00')))
    expect(result.current.custom).toBe('2027-07-15T19:00')
  })

  it('«Ahora» es el instante actual y el campo lo enseña en la hora de la ruta', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.parse('2027-07-15T18:30:00+02:00'))
    const { result, rerender } = renderHook(({ zone }) => useDepartureTime(zone), { initialProps: { zone: MADRID } })
    expect(result.current.custom).toBe('2027-07-15T18:30')
    expect(result.current.time()).toBe(Date.now())
    // La ruta pasa a Canarias: el campo enseña la hora de allí.
    rerender({ zone: CANARY })
    expect(result.current.custom).toBe('2027-07-15T17:30')
    act(() => result.current.chooseNow())
    expect(result.current.custom).toBe('2027-07-15T17:30')
  })

  it('el día del cambio de hora, las 02:30 (que no existen) pasan a las 03:30', () => {
    const { result } = renderHook(() => useDepartureTime(MADRID))
    act(() => result.current.chooseCustom('2027-03-28T02:30'))
    expect(result.current.time()).toBe(Date.parse('2027-03-28T03:30:00+02:00'))
  })
})
