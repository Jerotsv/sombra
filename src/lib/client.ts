// Puente entre la interfaz y el worker del motor.
import type { RouteRequest, RouteResult } from './engine'

let worker: Worker | null = null
let seq = 0
const pending = new Map<number, { resolve: (r: RouteResult) => void; reject: (e: Error) => void }>()

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: RouteResult; error?: string }>) => {
      const p = pending.get(e.data.id)
      if (!p) return
      pending.delete(e.data.id)
      if (e.data.ok) p.resolve(e.data.result!)
      else p.reject(new Error(e.data.error))
    }
  }
  return worker
}

export function requestRoute(req: RouteRequest, shade: [number, number, number, number]): Promise<RouteResult> {
  const id = ++seq
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    getWorker().postMessage({ id, req, shade })
  })
}
