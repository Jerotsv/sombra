// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { RouteRequest, RouteResult } from './lib/engine'

// El mapa (WebGL) y el worker no existen en jsdom: se sustituyen por versiones simples.
vi.mock('./components/MapView', () => ({
  default: (p: { label: string }) => <div aria-label={p.label} />,
  palette: () => ({ shade: [0, 0, 0, 0], casing: '#000', sun: '#ff0' }),
}))
const requestRoute = vi.fn<(req: RouteRequest) => Promise<RouteResult>>()
vi.mock('./lib/client', () => ({ requestRoute: (req: RouteRequest) => requestRoute(req) }))
vi.mock('./lib/data', () => ({ madridIndex: async () => ({ updated: '2026-12-09' }) }))
vi.mock('./lib/geocode', () => ({
  searchPlaces: async (q: string) => [{ name: `${q} (Madrid)`, detail: 'Madrid', p: [-3.7, 40.41] }],
}))

import App from './App'

const result: RouteResult = { segments: [], shortest: [], length: 800, shadePct: 75, shortLength: 700, shortShadePct: 50, sunUp: true, quality: 'full', overlay: null }

function geolocation(ok: boolean) {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: (yes: PositionCallback, no: PositionErrorCallback) =>
        ok ? yes({ coords: { longitude: -3.7038, latitude: 40.4168 } } as GeolocationPosition) : no({ code: 1 } as GeolocationPositionError),
      watchPosition: () => 1,
      clearWatch: () => {},
    },
  })
}

async function chooseDestination(text = 'Retiro') {
  const user = userEvent.setup()
  await user.type(screen.getByRole('combobox', { name: 'Destino' }), text)
  await user.click(await screen.findByRole('option', { name: new RegExp(text) }))
  return user
}

beforeEach(() => {
  requestRoute.mockReset()
  requestRoute.mockResolvedValue(result)
  localStorage.setItem('sombra.lang', 'es')
})

describe('la app', () => {
  it('empieza en «Mi ubicación» y pide destino', () => {
    geolocation(true)
    render(<App />)
    expect(screen.getByRole('combobox', { name: 'Origen' })).toHaveValue('Mi ubicación')
    expect(screen.getByText('Elige origen y destino')).toBeInTheDocument()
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
    await user.click(screen.getByRole('button', { name: 'En 1 h' }))
    await waitFor(() => expect(requestRoute.mock.calls.at(-1)![0].time - Date.now()).toBeGreaterThan(3500e3))
  })

  it('si no hay permiso de ubicación, lo explica y deja escribir el origen', async () => {
    geolocation(false)
    render(<App />)
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos obtener tu ubicación')
    expect(screen.getByRole('combobox', { name: 'Origen' })).toHaveValue('')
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
})
