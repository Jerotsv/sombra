// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { keepAwake } from './wakelock'

const flush = () => new Promise((r) => setTimeout(r, 0))

function fakeNav() {
  const release = vi.fn(async () => {})
  const request = vi.fn(async () => ({ release }))
  return { nav: { wakeLock: { request } } as unknown as Navigator, request, release }
}

describe('pantalla encendida', () => {
  it('pide mantener la pantalla encendida y la suelta al terminar', async () => {
    const { nav, request, release } = fakeNav()
    const stop = keepAwake(nav, document)
    await flush()
    expect(request).toHaveBeenCalledWith('screen')
    stop()
    expect(release).toHaveBeenCalled()
  })

  it('al volver a la app la vuelve a pedir', async () => {
    const { nav, request } = fakeNav()
    const stop = keepAwake(nav, document)
    await flush()
    document.dispatchEvent(new Event('visibilitychange'))
    await flush()
    expect(request).toHaveBeenCalledTimes(2)
    stop()
    document.dispatchEvent(new Event('visibilitychange'))
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('sin la función en el navegador, no falla', () => {
    expect(() => keepAwake({} as Navigator, document)()).not.toThrow()
  })

  it('si se termina antes de que llegue el permiso, lo suelta en cuanto llega', async () => {
    const { nav, release } = fakeNav()
    keepAwake(nav, document)()
    await flush()
    expect(release).toHaveBeenCalled()
  })
})
