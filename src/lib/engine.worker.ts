import { computeRoute, type RouteRequest } from './engine'

self.onmessage = async (e: MessageEvent<{ id: number; req: RouteRequest; shade: [number, number, number, number] }>) => {
  const { id, req, shade } = e.data
  try {
    const result = await computeRoute(req, shade)
    ;(self as unknown as Worker).postMessage({ id, ok: true, result })
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) })
  }
}
