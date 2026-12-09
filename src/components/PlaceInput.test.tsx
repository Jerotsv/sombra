// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import PlaceInput from './PlaceInput'
import { clearPlaceCache, type Place } from '../lib/geocode'

const photon = {
  features: [
    { geometry: { coordinates: [-3.7038, 40.4168] }, properties: { name: 'Puerta del Sol', city: 'Madrid', district: 'Centro' } },
    { geometry: { coordinates: [-3.7074, 40.4155] }, properties: { name: 'Plaza Mayor', city: 'Madrid' } },
  ],
}

function Harness({ onPick }: { onPick: (p: Place) => void }) {
  const [v, setV] = useState('')
  return <PlaceInput label="Destino" value={v} placeholder="¿A dónde vas?" lang="es" dot="#000" onText={setV} onPick={(p) => { setV(p.name); onPick(p) }} />
}

function mockPhoton() {
  const f = vi.fn(async (_url: string) => new Response(JSON.stringify(photon)))
  vi.stubGlobal('fetch', f)
  return f
}

beforeEach(() => clearPlaceCache())

describe('buscador de lugares', () => {
  it('es un combobox con nombre accesible', () => {
    render(<Harness onPick={vi.fn()} />)
    expect(screen.getByRole('combobox', { name: 'Destino' })).toBeInTheDocument()
  })

  it('espera a que se deje de escribir y hace una sola búsqueda', async () => {
    const f = mockPhoton()
    render(<Harness onPick={vi.fn()} />)
    await userEvent.type(screen.getByRole('combobox'), 'Puerta')
    expect(await screen.findByRole('option', { name: /Puerta del Sol/ })).toBeInTheDocument()
    expect(f).toHaveBeenCalledTimes(1)
    expect(String(f.mock.calls[0][0])).toContain('q=Puerta')
    vi.unstubAllGlobals()
  })

  it('no busca con menos de 3 letras', async () => {
    const f = mockPhoton()
    render(<Harness onPick={vi.fn()} />)
    await userEvent.type(screen.getByRole('combobox'), 'Pu')
    await new Promise((r) => setTimeout(r, 600))
    expect(f).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('se puede elegir con el teclado', async () => {
    mockPhoton()
    const onPick = vi.fn()
    render(<Harness onPick={onPick} />)
    const box = screen.getByRole('combobox')
    await userEvent.type(box, 'Plaza')
    await screen.findAllByRole('option')
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ name: 'Plaza Mayor', p: [-3.7074, 40.4155] }))
    expect(screen.queryByRole('listbox')).toBeNull()
    vi.unstubAllGlobals()
  })

  it('se puede elegir con el ratón y muestra el barrio', async () => {
    mockPhoton()
    const onPick = vi.fn()
    render(<Harness onPick={onPick} />)
    await userEvent.type(screen.getByRole('combobox'), 'Puerta')
    expect(await screen.findByText('Centro, Madrid')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('option', { name: /Puerta del Sol/ }))
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ name: 'Puerta del Sol' }))
    vi.unstubAllGlobals()
  })

  it('Escape cierra la lista', async () => {
    mockPhoton()
    render(<Harness onPick={vi.fn()} />)
    await userEvent.type(screen.getByRole('combobox'), 'Puerta')
    await screen.findAllByRole('option')
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).toBeNull()
    vi.unstubAllGlobals()
  })

  it('mientras busca lo dice, para que no parezca que no hace nada', async () => {
    let answer: (r: Response) => void = () => {}
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((r) => { answer = r })))
    render(<Harness onPick={vi.fn()} />)
    await userEvent.type(screen.getByRole('combobox'), 'centro comercial')
    expect(await screen.findByRole('status')).toHaveTextContent('Buscando…')
    answer(new Response(JSON.stringify(photon)))
    expect(await screen.findByRole('option', { name: /Puerta del Sol/ })).toBeInTheDocument()
    expect(screen.queryByText('Buscando…')).toBeNull()
    vi.unstubAllGlobals()
  })

  it('si no hay resultados, lo dice', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('photon') ? { features: [] } : []))))
    render(<Harness onPick={vi.fn()} />)
    await userEvent.type(screen.getByRole('combobox'), 'zzzqqq')
    expect(await screen.findByRole('status')).toHaveTextContent('No encontramos «zzzqqq»')
    vi.unstubAllGlobals()
  })

  it('si el buscador no responde, lo dice', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    render(<Harness onPick={vi.fn()} />)
    await userEvent.type(screen.getByRole('combobox'), 'Retiro')
    expect(await screen.findByRole('status')).toHaveTextContent('El buscador no responde')
    vi.unstubAllGlobals()
  })
})

describe('sugerencias que llegan tarde', () => {
  it('si ya has salido del campo, no se abren tapando otra cosa', async () => {
    let answer: (r: Response) => void = () => {}
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((r) => { answer = r })))
    render(<Harness onPick={vi.fn()} />)
    const user = userEvent.setup()
    await user.type(screen.getByRole('combobox'), 'Sol')
    await new Promise((r) => setTimeout(r, 500)) // pasa la espera y sale la petición
    await user.tab() // sale del campo
    answer(new Response(JSON.stringify(photon)))
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-autocomplete', 'list')
  })
})
