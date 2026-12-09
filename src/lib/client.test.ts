import { beforeEach, describe, expect, it, vi } from 'vitest'

// Un worker de mentira: guarda los mensajes y deja simular que se cae.
class FakeWorker {
  static last: FakeWorker | null = null
  onmessage: ((e: MessageEvent) => void) | null = null
  onerror: ((e: Event) => void) | null = null
  onmessageerror: ((e: MessageEvent) => void) | null = null
  sent: { id: number }[] = []
  terminated = false
  constructor() { FakeWorker.last = this }
  postMessage(m: { id: number }) { this.sent.push(m) }
  terminate() { this.terminated = true }
}

async function load() {
  vi.resetModules()
  vi.stubGlobal('Worker', FakeWorker)
  return import('./client')
}

const req = { from: [-3.7, 40.41] as [number, number], to: [-3.69, 40.41] as [number, number], time: 0, mode: 'balanced' as const }

beforeEach(() => { FakeWorker.last = null })

describe('puente con el motor', () => {
  it('cada respuesta llega a su petición', async () => {
    const { requestRoute, requestAtTime } = await load()
    const a = requestRoute(req, [0, 0, 0, 0])
    const b = requestAtTime(req)
    const w = FakeWorker.last!
    expect(w.sent.map((m) => m.id)).toEqual([1, 2])
    w.onmessage!({ data: { id: 2, ok: true, result: 'b' } } as MessageEvent)
    w.onmessage!({ data: { id: 1, ok: false, error: 'no-route' } } as MessageEvent)
    await expect(b).resolves.toBe('b')
    await expect(a).rejects.toThrow('no-route')
  })

  it('si el motor se cae, lo pendiente falla (no se queda «calculando») y el siguiente intento arranca otro', async () => {
    const { requestRoute } = await load()
    const a = requestRoute(req, [0, 0, 0, 0])
    const first = FakeWorker.last!
    first.onerror!(new Event('error'))
    await expect(a).rejects.toThrow('worker')
    expect(first.terminated).toBe(true)
    void requestRoute(req, [0, 0, 0, 0]).catch(() => {})
    expect(FakeWorker.last).not.toBe(first)
  })
})
