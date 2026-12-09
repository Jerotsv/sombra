import { computeAtTime, computeRoute, type RouteRequest } from './engine'

type Msg = { id: number; req: RouteRequest; shade: [number, number, number, number]; kind?: 'route' | 'time' }

self.onmessage = async (e: MessageEvent<Msg>) => {
  const { id, req, shade, kind = 'route' } = e.data
  try {
    const result = kind === 'time' ? await computeAtTime(req) : await computeRoute(req, shade)
    ;(self as unknown as Worker).postMessage({ id, ok: true, result })
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) })
  }
}
