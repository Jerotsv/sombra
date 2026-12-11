// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { RouteRequest, RouteResult, TimeOption } from './lib/engine'
import { deviceIn } from './test/deviceZone'

// El mapa (WebGL) y el worker no existen en jsdom: se sustituyen por versiones simples.
// Último estado que la app le pasó al mapa (para comprobar el seguimiento al andar).
type MapProps = { user: [number, number] | null; follow: boolean; from: [number, number] | null; recenter: number; onDetach: () => void; navigating?: boolean; heading?: number | null; threeD?: boolean }
const mapProps = vi.hoisted(() => ({ last: null as null | MapProps }))
vi.mock('./components/MapView', () => ({
  default: (p: MapProps & { label: string }) => {
    mapProps.last = p
    return <div aria-label={p.label} />
  },
  palette: () => ({ shade: [0, 0, 0, 0], casing: '#000', sun: '#ff0' }),
}))
const requestRoute = vi.fn<(req: RouteRequest) => Promise<RouteResult>>()
const requestAtTime = vi.fn<(req: RouteRequest) => Promise<TimeOption>>()
vi.mock('./lib/client', () => ({ requestRoute: (req: RouteRequest) => requestRoute(req), requestAtTime: (req: RouteRequest) => requestAtTime(req) }))
vi.mock('./lib/data', () => ({ madridIndex: async () => ({ updated: '2026-12-09' }) }))
vi.mock('./lib/geocode', () => ({
  searchPlaces: async (q: string) => [{ name: `${q} (Madrid)`, detail: 'Madrid', p: [-3.7, 40.41] }],
  reversePlace: async () => 'Puerta del Sol, 12',
}))

import App from './App'

const result: RouteResult = { segments: [], shortest: [], length: 800, shadePct: 75, shortLength: 700, shortShadePct: 50, sunUp: true, quality: 'full', fountains: [], overlay: null }

const HERE = { coords: { longitude: -3.7038, latitude: 40.4168 } } as GeolocationPosition
const fail = (code: number) => ({ code, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }) as GeolocationPositionError

/**
 * Simula el GPS del móvil. ok: da la posición. Un número: falla con ese código (1 sin permiso, 2 sin ubicación, 3 tarda demasiado).
 * precise / approx permiten que el modo preciso (GPS) y el aproximado (wifi, red) se comporten distinto, como en un móvil real.
 */
function geolocation(ok: boolean | { precise: true | number; approx: true | number }, delay = 0) {
  const mode = ok === true ? { precise: true as const, approx: true as const } : ok === false ? { precise: 1, approx: 1 } : ok
  const calls: PositionOptions[] = []
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: (yes: PositionCallback, no: PositionErrorCallback, opts: PositionOptions = {}) => {
        calls.push(opts)
        const r = opts.enableHighAccuracy ? mode.precise : mode.approx
        setTimeout(() => (r === true ? yes(HERE) : no(fail(r))), delay)
      },
      watchPosition: () => 1,
      clearWatch: () => {},
    },
  })
  return calls
}

/** La zona de avisos del panel (el mapa tiene la suya, para los avisos de «Centrar»). */
const panelStatus = () => within(screen.getByRole('region', { name: 'Sombra' })).getByRole('status')

async function chooseDestination(text = 'Retiro') {
  const user = userEvent.setup()
  await user.type(screen.getByRole('combobox', { name: 'Destino' }), text)
  await user.click(await screen.findByRole('option', { name: new RegExp(text) }))
  return user
}

beforeEach(() => {
  requestRoute.mockReset()
  requestRoute.mockResolvedValue(result)
  requestAtTime.mockReset()
  // Más tarde, más sombra: cada media hora, 5 puntos más.
  requestAtTime.mockImplementation(async (req) => ({ time: req.time, shadePct: Math.min(100, 75 + Math.round((req.time - requestRoute.mock.calls.at(-1)![0].time) / 360000)), length: 800, sunUp: true }))
  localStorage.setItem('sombra.lang', 'es')
})

describe('la app', () => {
  it('empieza en «Mi ubicación» y pide destino', async () => {
    geolocation(true)
    render(<App />)
    expect(screen.getByRole('combobox', { name: 'Origen' })).toHaveValue('Mi ubicación')
    expect(await screen.findByText('Elige origen y destino')).toBeInTheDocument()
    expect(requestRoute).not.toHaveBeenCalled()
  })

  it('al elegir destino calcula con la ubicación, la hora actual y el modo Equilibrada', async () => {
    geolocation(true)
    render(<App />)
    await chooseDestination()
    await waitFor(() => expect(requestRoute).toHaveBeenCalled())
    const req = requestRoute.mock.calls.at(-1)![0]
    expect(req.from).toEqual([-3.7038, 40.4168])
    expect(req.mode).toBe('balanced')
    expect(Math.abs(req.time - Date.now())).toBeLessThan(60_000)
    expect(await screen.findByText('75 %')).toBeInTheDocument()
  })

  it('cambiar el modo o la hora vuelve a calcular', async () => {
    geolocation(true)
    render(<App />)
    const user = await chooseDestination()
    await waitFor(() => expect(requestRoute).toHaveBeenCalledTimes(1))
    await user.click(screen.getByRole('button', { name: 'Máxima sombra' }))
    await waitFor(() => expect(requestRoute.mock.calls.at(-1)![0].mode).toBe('max'))
    fireEvent.change(screen.getByLabelText('Elegir fecha y hora'), { target: { value: '2027-07-15T18:00' } })
    await waitFor(() => expect(requestRoute.mock.calls.at(-1)![0].time).toBe(Date.parse('2027-07-15T18:00:00+02:00')))
  })

  it('si no hay permiso de ubicación, lo explica y deja escribir el origen', async () => {
    geolocation(false)
    render(<App />)
    expect(await screen.findByRole('alert')).toHaveTextContent('no tiene permiso para ver tu ubicación')
    expect(screen.getByRole('combobox', { name: 'Origen' })).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Mi ubicación' })).toBeInTheDocument()
  })

  // Fallo real en el móvil (9 dic. 2026): con permiso dado, el GPS tardaba más del límite dentro de casa y la app se rendía.
  it('si el GPS tarda demasiado, usa la ubicación aproximada en vez de rendirse', async () => {
    const calls = geolocation({ precise: 3, approx: true })
    render(<App />)
    await chooseDestination()
    await waitFor(() => expect(requestRoute).toHaveBeenCalled())
    expect(requestRoute.mock.calls.at(-1)![0].from).toEqual([-3.7038, 40.4168])
    expect(screen.queryByRole('alert')).toBeNull()
    expect(calls[0].enableHighAccuracy).toBe(true)
    expect(calls[0].timeout).toBeGreaterThanOrEqual(15000)
  })

  it('si la ubicación del móvil está apagada, lo dice', async () => {
    geolocation({ precise: 2, approx: 2 })
    render(<App />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Comprueba que la ubicación del teléfono está activada')
  })

  it('si tarda demasiado en todos los modos, propone reintentar', async () => {
    const calls = geolocation({ precise: 3, approx: 3 })
    render(<App />)
    expect(await screen.findByRole('alert')).toHaveTextContent('está tardando demasiado')
    expect(calls).toHaveLength(2) // preciso y aproximado
    await userEvent.click(screen.getByRole('button', { name: 'Mi ubicación' }))
    await waitFor(() => expect(calls).toHaveLength(4)) // lo vuelve a intentar
  })

  it('mientras busca la ubicación lo indica, y al encontrarla quita cualquier aviso', async () => {
    geolocation(true, 50)
    render(<App />)
    expect(panelStatus()).toHaveTextContent('Buscando tu ubicación…')
    await waitFor(() => expect(screen.queryAllByText('Buscando tu ubicación…')).toHaveLength(0))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('traduce el error del motor a un mensaje claro', async () => {
    geolocation(true)
    requestRoute.mockRejectedValue(new Error('no-route'))
    render(<App />)
    await chooseDestination()
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay un camino a pie entre esos dos puntos.')
  })

  it('un error desconocido da el mensaje genérico', async () => {
    geolocation(true)
    requestRoute.mockRejectedValue(new Error('Failed to fetch'))
    render(<App />)
    await chooseDestination()
    expect(await screen.findByRole('alert')).toHaveTextContent('Comprueba tu conexión')
  })

  it('recuerda la última ruta (sin guardar la ubicación)', async () => {
    geolocation(true)
    const { unmount } = render(<App />)
    await chooseDestination()
    await waitFor(() => expect(localStorage.getItem('sombra.last')).toContain('Retiro'))
    expect(localStorage.getItem('sombra.last')).not.toContain('40.4168')
    unmount()
    render(<App />)
    expect(screen.getByRole('combobox', { name: 'Destino' })).toHaveValue('Retiro (Madrid)')
  })

  it('cambia a inglés y lo recuerda', async () => {
    geolocation(true)
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(screen.getByRole('combobox', { name: 'To' })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('en')
    expect(localStorage.getItem('sombra.lang')).toBe('en')
  })

  it('«Cómo funciona» se abre con su propia dirección (#como-funciona) y se cierra', async () => {
    geolocation(true)
    render(<App />)
    await userEvent.click(screen.getByRole('link', { name: 'Cómo funciona' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Cómo funciona' })).toBeInTheDocument()
    expect(location.hash).toBe('#como-funciona')
    await userEvent.click(screen.getByRole('button', { name: 'Volver al mapa' }))
    expect(screen.queryByRole('heading', { level: 1, name: 'Cómo funciona' })).toBeNull()
  })

  it('intercambiar origen y destino', async () => {
    geolocation(false)
    render(<App />)
    const user = userEvent.setup()
    await user.type(screen.getByRole('combobox', { name: 'Origen' }), 'Atocha')
    await user.click(await screen.findByRole('option', { name: /Atocha/ }))
    await chooseDestination('Retiro')
    await user.click(screen.getByRole('button', { name: 'Intercambiar origen y destino' }))
    expect(screen.getByRole('combobox', { name: 'Origen' })).toHaveValue('Retiro (Madrid)')
    expect(screen.getByRole('combobox', { name: 'Destino' })).toHaveValue('Atocha (Madrid)')
  })

  it('al empezar la ruta sigue tu posición: cada lectura del GPS mueve tu punto en el mapa', async () => {
    geolocation(true)
    let emit: PositionCallback = () => {}
    let stopped = false
    Object.assign(navigator.geolocation, {
      watchPosition: (cb: PositionCallback) => { emit = cb; return 7 },
      clearWatch: (id: number) => { if (id === 7) stopped = true },
    })
    render(<App />)
    const user = await chooseDestination()
    await user.click(await screen.findByRole('button', { name: 'Empezar ruta' }))
    expect(mapProps.last?.follow).toBe(true)
    const walk: [number, number][] = [[-3.7040, 40.4167], [-3.7045, 40.4165], [-3.7050, 40.4163]]
    for (const [lng, lat] of walk) {
      act(() => emit({ coords: { longitude: lng, latitude: lat } } as GeolocationPosition))
      expect(mapProps.last?.user).toEqual([lng, lat])
    }
    // andar no recalcula la ruta
    const calls = requestRoute.mock.calls.length
    act(() => emit({ coords: { longitude: -3.706, latitude: 40.416 } } as GeolocationPosition))
    expect(requestRoute.mock.calls.length).toBe(calls)
    await user.click(screen.getByRole('button', { name: 'Terminar' }))
    expect(mapProps.last?.follow).toBe(false)
    expect(stopped).toBe(true)
  })

  it('al empezar pide la brújula (en iPhone, con permiso) y el mapa recibe hacia dónde miras', async () => {
    geolocation(true)
    const requestPermission = vi.fn(async () => 'granted')
    vi.stubGlobal('DeviceOrientationEvent', { requestPermission })
    Object.assign(navigator.geolocation, { watchPosition: () => 3, clearWatch: () => {} })
    try {
      render(<App />)
      const user = await chooseDestination()
      await user.click(await screen.findByRole('button', { name: 'Empezar ruta' }))
      expect(requestPermission).toHaveBeenCalled()
      expect(mapProps.last?.navigating).toBe(true)
      act(() => { window.dispatchEvent(Object.assign(new Event('deviceorientation'), { alpha: 10, webkitCompassHeading: 80 })) })
      expect(mapProps.last?.heading).toBe(80)
      await user.click(screen.getByRole('button', { name: 'Terminar' }))
      expect(mapProps.last?.navigating).toBe(false)
      expect(mapProps.last?.heading).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('sin brújula, usa la dirección en la que caminas (GPS), solo si te mueves', async () => {
    geolocation(true)
    let emit: PositionCallback = () => {}
    Object.assign(navigator.geolocation, { watchPosition: (cb: PositionCallback) => { emit = cb; return 4 }, clearWatch: () => {} })
    render(<App />)
    const user = await chooseDestination()
    await user.click(await screen.findByRole('button', { name: 'Empezar ruta' }))
    act(() => emit({ coords: { longitude: -3.704, latitude: 40.4167, heading: 200, speed: 0.1 } } as GeolocationPosition))
    expect(mapProps.last?.heading).toBeNull()
    act(() => emit({ coords: { longitude: -3.7041, latitude: 40.4166, heading: 200, speed: 1.4 } } as GeolocationPosition))
    expect(mapProps.last?.heading).toBe(200)
  })

  it('con la ruta en pantalla prueba a salir más tarde y, al elegir la hora sugerida, calcula la ruta a esa hora', async () => {
    render(<App />)
    const user = await chooseDestination()
    await waitFor(() => expect(requestAtTime).toHaveBeenCalledTimes(6))
    const base = requestRoute.mock.calls.at(-1)![0].time
    // cada media hora, hasta 3 horas después; mismo origen, destino y modo que la ruta
    expect(requestAtTime.mock.calls.map(([r]) => Math.round((r.time - base) / 60000))).toEqual([30, 60, 90, 120, 150, 180])
    expect(requestAtTime.mock.calls[0][0]).toMatchObject({ to: [-3.7, 40.41], mode: 'balanced' })
    const pick = await screen.findByRole('button', { name: /^Salir a las [0-9]{2}:[0-9]{2}$/ })
    expect(screen.getByText(/Si sales a las .*, irás un 100 % a la sombra./)).toBeInTheDocument()
    const calls = requestRoute.mock.calls.length
    await user.click(pick)
    await waitFor(() => expect(requestRoute.mock.calls.length).toBe(calls + 1))
    // la hora sugerida (2 h 30 min después), al minuto
    expect(Math.abs(requestRoute.mock.calls.at(-1)![0].time - (base + 150 * 60000))).toBeLessThan(60000)
    expect(screen.getByRole('button', { name: 'Ahora' })).not.toHaveClass('bg-sun')
  })

  describe('durante la ruta', () => {
    // Ruta en línea recta de tu posición (Sol) al destino que da el buscador.
    const DEST: [number, number] = [-3.7, 40.41]
    const line: RouteResult = { ...result, segments: [{ coords: [[-3.7038, 40.4168], DEST], shade: 1 }] }
    const at = (lng: number, lat: number, accuracy = 8) => ({ coords: { longitude: lng, latitude: lat, accuracy, heading: null, speed: null } }) as GeolocationPosition

    async function startWalking() {
      geolocation(true)
      let emit: PositionCallback = () => {}
      Object.assign(navigator.geolocation, { watchPosition: (cb: PositionCallback) => { emit = cb; return 9 }, clearWatch: () => {} })
      requestRoute.mockResolvedValue(line)
      render(<App />)
      const user = await chooseDestination()
      await user.click(await screen.findByRole('button', { name: 'Empezar ruta' }))
      return { user, walk: (p: GeolocationPosition) => act(() => emit(p)) }
    }

    it('si te sales de la ruta, avisa y recalcula desde donde estás sin dejar de seguirte', async () => {
      const { user, walk } = await startWalking()
      walk(at(-3.7030, 40.4152)) // en el camino
      expect(screen.queryByRole('alert')).toBeNull()
      walk(at(-3.7060, 40.4140)) // a unos 200 m: un salto suelto del GPS no basta
      expect(screen.queryByRole('alert')).toBeNull()
      walk(at(-3.7061, 40.4141))
      expect(screen.getByRole('alert')).toHaveTextContent('Te has salido de la ruta')
      const before = requestRoute.mock.calls.length
      await user.click(screen.getByRole('button', { name: 'Recalcular desde aquí' }))
      await waitFor(() => expect(requestRoute.mock.calls.length).toBe(before + 1))
      expect(requestRoute.mock.calls.at(-1)![0].from).toEqual([-3.7061, 40.4141])
      expect(mapProps.last?.follow).toBe(true)
      await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    })

    it('si empiezas lejos de la ruta, el mapa enseña la ruta y te sigue cuando llegas a ella', async () => {
      const { walk } = await startWalking()
      walk(at(-3.6, 40.43)) // a varios kilómetros (p. ej. en casa)
      expect(panelStatus()).toHaveTextContent('Estás a 8,8 km de la ruta')
      expect(screen.queryByText('Te has salido de la ruta')).toBeNull()
      expect(mapProps.last).toMatchObject({ follow: false, far: true, navigating: true })
      walk(at(-3.7030, 40.4152)) // ya en el camino
      expect(screen.queryByText(/de la ruta/)).toBeNull()
      expect(mapProps.last).toMatchObject({ follow: true, far: false })
    })

    it('al llegar al destino termina la ruta y enseña el resumen con el tiempo que has tardado', async () => {
      const { user, walk } = await startWalking()
      const now = Date.now()
      const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 17 * 60000) // 17 min después de empezar
      walk(at(DEST[0], DEST[1] + 0.0001)) // a unos 11 m
      clock.mockRestore()
      expect(screen.getByText('Has llegado')).toBeInTheDocument()
      expect(screen.getByText('En 17 min, con un 75 % del camino a la sombra.')).toBeInTheDocument()
      expect(mapProps.last?.navigating).toBe(false)
      await user.click(screen.getByRole('button', { name: 'Cerrar' }))
      expect(screen.queryByText('Has llegado')).toBeNull()
      expect(screen.getByRole('button', { name: 'Empezar ruta' })).toBeInTheDocument()
    })

    it('mantiene la pantalla encendida mientras dura la ruta', async () => {
      const release = vi.fn(async () => {})
      const request = vi.fn(async () => ({ release }))
      Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
      try {
        const { user } = await startWalking()
        await waitFor(() => expect(request).toHaveBeenCalledWith('screen'))
        await user.click(screen.getByRole('button', { name: 'Terminar' }))
        await waitFor(() => expect(release).toHaveBeenCalled())
      } finally {
        Reflect.deleteProperty(navigator, 'wakeLock')
      }
    })
  })

  it('la vista 3D es opcional: un botón la activa y se recuerda para la próxima vez', async () => {
    geolocation(true)
    localStorage.removeItem('sombra.3d')
    const { unmount } = render(<App />)
    const btn = screen.getByRole('button', { name: 'Vista 3D de los edificios' })
    expect(btn).toHaveAttribute('aria-pressed', 'false')
    expect(mapProps.last?.threeD).toBe(false)
    await userEvent.click(btn)
    expect(btn).toHaveAttribute('aria-pressed', 'true')
    expect(mapProps.last?.threeD).toBe(true)
    unmount()
    render(<App />)
    expect(screen.getByRole('button', { name: 'Vista 3D de los edificios' })).toHaveAttribute('aria-pressed', 'true')
    localStorage.removeItem('sombra.3d')
  })

  it('«Mi ubicación» dice dónde estás y el mapa lo marca', async () => {
    geolocation(true)
    render(<App />)
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Origen' })).toHaveValue('Mi ubicación · Puerta del Sol, 12'))
    expect(mapProps.last?.from).toEqual([-3.7038, 40.4168])
  })

  it('arriba solo está el buscador: ni el nombre «Sombra» ni el botón de idioma', () => {
    geolocation(true)
    render(<App />)
    const top = screen.getByRole('combobox', { name: 'Origen' }).closest('[data-top]') as HTMLElement
    expect(top).not.toBeNull()
    expect(within(top).queryByText('Sombra')).toBeNull()
    expect(within(top).queryByRole('button', { name: 'English' })).toBeNull()
  })

  it('el botón de centrar te devuelve a tu posición, y durante la ruta vuelve a seguirte', async () => {
    geolocation(true)
    render(<App />)
    const user = await chooseDestination()
    await user.click(await screen.findByRole('button', { name: 'Empezar ruta' }))
    expect(mapProps.last?.follow).toBe(true)
    // mueves el mapa con el dedo: deja de seguirte para no quitarte la vista
    act(() => mapProps.last!.onDetach())
    expect(mapProps.last?.follow).toBe(false)
    const before = mapProps.last!.recenter
    await user.click(screen.getByRole('button', { name: 'Centrar en mi posición' }))
    expect(mapProps.last?.recenter).toBe(before + 1)
    expect(mapProps.last?.follow).toBe(true)
  })

  it('sin ubicación, el botón de centrar la vuelve a pedir', async () => {
    const calls = geolocation({ precise: 3, approx: 3 })
    render(<App />)
    await screen.findByRole('alert')
    const n = calls.length
    await userEvent.click(screen.getByRole('button', { name: 'Centrar en mi posición' }))
    await waitFor(() => expect(calls.length).toBeGreaterThan(n))
  })

  // Fallo real en el móvil (9 dic. 2026): con el origen escrito a mano, centrar pedía la ubicación;
  // al fallar, el aviso sustituía al resultado y desaparecía «Empezar ruta».
  it('si la ubicación falla al centrar, la ruta sigue a la vista y el aviso sale aparte', async () => {
    localStorage.setItem('sombra.last', JSON.stringify({ from: { label: 'Puerta del Sol', p: [-3.7035, 40.4169] }, to: { label: 'Plaza Mayor', p: [-3.7074, 40.4155] } }))
    geolocation(false)
    render(<App />)
    expect(await screen.findByRole('button', { name: 'Empezar ruta' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Centrar en mi posición' }))
    expect(await screen.findByText(/no tiene permiso para ver tu ubicación/)).toBeInTheDocument()
    // Dentro de la zona de avisos del mapa, que ya estaba antes: así los lectores de pantalla lo leen.
    expect(screen.getByRole('status', { name: 'Avisos' })).toHaveTextContent(/no tiene permiso/)
    expect(screen.getByRole('button', { name: 'Empezar ruta' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('al centrar sin ubicación, pide primero la aproximada (rápida), indica que busca y va a ella', async () => {
    localStorage.setItem('sombra.last', JSON.stringify({ from: { label: 'Puerta del Sol', p: [-3.7035, 40.4169] }, to: { label: 'Plaza Mayor', p: [-3.7074, 40.4155] } }))
    const calls = geolocation(true, 50)
    render(<App />)
    await screen.findByRole('button', { name: 'Empezar ruta' })
    const before = mapProps.last!.recenter
    await userEvent.click(screen.getByRole('button', { name: 'Centrar en mi posición' }))
    expect(screen.getByRole('button', { name: 'Centrar en mi posición' })).toHaveAttribute('aria-busy', 'true')
    expect(calls[0].enableHighAccuracy).toBe(false)
    await waitFor(() => expect(mapProps.last!.recenter).toBe(before + 1))
    expect(mapProps.last!.user).toEqual([-3.7038, 40.4168])
    expect(screen.getByRole('button', { name: 'Centrar en mi posición' })).toHaveAttribute('aria-busy', 'false')
    expect(screen.getByRole('button', { name: 'Empezar ruta' })).toBeInTheDocument()
  })
})

describe('revisión: fallos corregidos', () => {
  const DEST: [number, number] = [-3.7, 40.41]
  const line: RouteResult = { ...result, segments: [{ coords: [[-3.7038, 40.4168], DEST], shade: 1 }] }
  const at = (lng: number, lat: number) => ({ coords: { longitude: lng, latitude: lat, accuracy: 8, heading: null, speed: null } }) as GeolocationPosition

  it('durante la ruta, si recalcular falla, sigue la ruta de antes y dice por qué', async () => {
    geolocation(true)
    let emit: PositionCallback = () => {}
    Object.assign(navigator.geolocation, { watchPosition: (cb: PositionCallback) => { emit = cb; return 9 }, clearWatch: () => {} })
    requestRoute.mockResolvedValue(line)
    render(<App />)
    const user = await chooseDestination()
    await user.click(await screen.findByRole('button', { name: 'Empezar ruta' }))
    act(() => emit(at(-3.7060, 40.4140)))
    act(() => emit(at(-3.7061, 40.4141)))
    requestRoute.mockRejectedValue(new Error('osm-busy'))
    await user.click(screen.getByRole('button', { name: 'Recalcular desde aquí' }))
    expect(await screen.findByText(/servidores de OpenStreetMap están saturados/)).toBeInTheDocument()
    // la ruta sigue en el mapa y la navegación continúa
    expect(screen.getByText('75 %')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Terminar' })).toBeInTheDocument()
  })

  it('recalcular con un origen escrito usa la posición del GPS, sin volver a pedir la ubicación', async () => {
    const calls = geolocation(true)
    let emit: PositionCallback = () => {}
    Object.assign(navigator.geolocation, { watchPosition: (cb: PositionCallback) => { emit = cb; return 9 }, clearWatch: () => {} })
    localStorage.setItem('sombra.last', JSON.stringify({ from: { label: 'Atocha', p: [-3.69, 40.406] }, to: { label: 'Retiro', p: DEST } }))
    requestRoute.mockResolvedValue(line)
    render(<App />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Empezar ruta' }))
    const asked = calls.length
    act(() => emit(at(-3.7060, 40.4140)))
    act(() => emit(at(-3.7061, 40.4141)))
    await user.click(screen.getByRole('button', { name: 'Recalcular desde aquí' }))
    await waitFor(() => expect(requestRoute.mock.calls.at(-1)![0].from).toEqual([-3.7061, 40.4141]))
    expect(calls.length).toBe(asked)
    localStorage.removeItem('sombra.last')
  })

  it('al cambiar de idioma, el error en pantalla también se traduce', async () => {
    geolocation(true)
    requestRoute.mockRejectedValue(new Error('no-route'))
    render(<App />)
    await chooseDestination()
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay un camino a pie')
    await userEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(screen.getByRole('alert')).toHaveTextContent('There is no walking path')
  })

  it('con «Ahora», al volver a la app tras un rato, la ruta se calcula con la hora nueva', async () => {
    geolocation(true)
    render(<App />)
    await chooseDestination()
    await waitFor(() => expect(requestRoute).toHaveBeenCalledTimes(1))
    const later = Date.now() + 20 * 60000
    const clock = vi.spyOn(Date, 'now').mockReturnValue(later)
    try {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
      act(() => { document.dispatchEvent(new Event('visibilitychange')) })
      await waitFor(() => expect(requestRoute).toHaveBeenCalledTimes(2))
      expect(requestRoute.mock.calls[1][0].time).toBe(later)
    } finally {
      clock.mockRestore()
    }
  })

  it('con «Cómo funciona» abierto, el mapa y el panel quedan fuera del alcance del teclado', async () => {
    geolocation(true)
    render(<App />)
    await userEvent.click(screen.getByRole('link', { name: 'Cómo funciona' }))
    expect(document.querySelector('main')).toHaveAttribute('inert')
    await userEvent.keyboard('{Escape}')
    expect(document.querySelector('main')).not.toHaveAttribute('inert')
  })
})

describe('revisión de calidad (11 dic. 2026)', () => {
  it('los avisos de «Centrar» salen en una zona de avisos que está siempre presente', () => {
    geolocation(true)
    render(<App />)
    expect(screen.getByRole('status', { name: 'Avisos' })).toBeEmptyDOMElement()
  })

  it('una última ruta guardada con un formato roto no rompe la app al abrir', async () => {
    localStorage.setItem('sombra.last', JSON.stringify({ from: { label: 'Sol', p: 'roto' }, to: { label: 7, p: [1] } }))
    geolocation(true)
    render(<App />)
    expect(screen.getByRole('combobox', { name: 'Origen' })).toHaveValue('Mi ubicación')
    expect(screen.getByRole('combobox', { name: 'Destino' })).toHaveValue('')
    expect(await screen.findByText('Elige origen y destino')).toBeInTheDocument()
  })

  it('sin geolocalización en el navegador, «Empezar ruta» avisa en vez de romper la app', async () => {
    localStorage.setItem('sombra.last', JSON.stringify({ from: { label: 'Puerta del Sol', p: [-3.7035, 40.4169] }, to: { label: 'Plaza Mayor', p: [-3.7074, 40.4155] } }))
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: undefined })
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: 'Empezar ruta' }))
    expect(screen.getByRole('button', { name: 'Terminar' })).toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'Avisos' })).toHaveTextContent('Tu móvil no está dando la ubicación')
  })
})

// Las horas son las del sitio de la ruta (Madrid), no las del móvil: alguien en Nueva York o Tokio
// que elige las 18:30 quiere las 18:30 de Madrid.
describe.each(['America/New_York', 'Asia/Tokyo'])('con el móvil en %s', (device) => {
  deviceIn(device)

  it('las 18:30 elegidas son las de Madrid, y lo dice junto a la hora', async () => {
    geolocation(true)
    render(<App />)
    await chooseDestination()
    await waitFor(() => expect(requestRoute).toHaveBeenCalled())
    expect(screen.getByText('Hora de Madrid')).toBeInTheDocument()
    expect(screen.getByLabelText('Elegir fecha y hora')).toHaveAccessibleDescription('Hora de Madrid')
    fireEvent.change(screen.getByLabelText('Elegir fecha y hora'), { target: { value: '2027-07-15T18:30' } })
    await waitFor(() => expect(requestRoute.mock.calls.at(-1)![0].time).toBe(Date.parse('2027-07-15T18:30:00+02:00')))
  })

  it('en invierno de Madrid ofrece julio, y «Probar el 15 de julio» es el 15 de julio en Madrid', async () => {
    geolocation(true)
    render(<App />)
    await chooseDestination()
    // 1 de enero a las 00:30 en Madrid: en Nueva York aún es 31 de diciembre.
    fireEvent.change(screen.getByLabelText('Elegir fecha y hora'), { target: { value: '2030-01-01T00:30' } })
    await waitFor(() => expect(requestRoute.mock.calls.at(-1)![0].time).toBe(Date.parse('2030-01-01T00:30:00+01:00')))
    await userEvent.click(await screen.findByRole('button', { name: 'Probar el 15 de julio' }))
    await waitFor(() => expect(requestRoute.mock.calls.at(-1)![0].time).toBe(Date.parse('2030-07-15T00:30:00+02:00')))
    expect(screen.getByLabelText('Elegir fecha y hora')).toHaveValue('2030-07-15T00:30')
  })

  it('las otras horas se enseñan en la hora de Madrid', async () => {
    geolocation(true)
    render(<App />)
    await chooseDestination()
    fireEvent.change(screen.getByLabelText('Elegir fecha y hora'), { target: { value: '2027-07-15T18:30' } })
    await userEvent.click(await screen.findByRole('button', { name: 'Ver otras horas' }))
    expect(await screen.findByRole('button', { name: 'Salir a las 19:00: 80 % a la sombra' })).toBeInTheDocument()
  })
})

describe('con el móvil en España', () => {
  deviceIn('Europe/Madrid')

  it('no añade ningún aviso de zona horaria', async () => {
    geolocation(true)
    render(<App />)
    await chooseDestination()
    await waitFor(() => expect(requestRoute).toHaveBeenCalled())
    expect(screen.queryByText('Hora de Madrid')).toBeNull()
    expect(screen.getByLabelText('Elegir fecha y hora')).not.toHaveAttribute('aria-describedby')
  })
})
