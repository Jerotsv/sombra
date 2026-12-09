// Puente entre la interfaz y el worker del motor.
import type { RouteRequest, RouteResult, TimeOption } from './engine'

let worker: Worker | null = null
let seq = 0
const pending = new Map<number, { resolve: (r: never) => void; reject: (e: Error) => void }>()

/** Si el worker no arranca o se cae (p. ej. sin memoria), todo lo pendiente falla y el siguiente intento crea otro. */
function failAll() {
  for (const p of pending.values()) p.reject(new Error('worker'))
  pending.clear()
  worker?.terminate()
  worker = null
}

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>) => {
      const p = pending.get(e.data.id)
      if (!p) return
      pending.delete(e.data.id)
      if (e.data.ok) p.resolve(e.data.result as never)
      else p.reject(new Error(e.data.error))
    }
    worker.onerror = failAll
    worker.onmessageerror = failAll
  }
  return worker
}

export function requestRoute(req: RouteRequest, shade: [number, number, number, number]): Promise<RouteResult> {
  const id = ++seq
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: resolve as (r: never) => void, reject })
    getWorker().postMessage({ id, req, shade })
  })
}

/** La misma ruta saliendo a otra hora: solo el % de sombra y la longitud (sin imagen de sombras). */
export function requestAtTime(req: RouteRequest): Promise<TimeOption> {
  const id = ++seq
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: resolve as (r: never) => void, reject })
    getWorker().postMessage({ id, req, kind: 'time' })
  })
}
