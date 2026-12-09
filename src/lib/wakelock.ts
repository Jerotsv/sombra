// Pantalla encendida durante la ruta (Screen Wake Lock). Si el navegador no lo permite, no pasa nada.
// El sistema suelta el bloqueo al cambiar de app; al volver se pide otra vez.

interface Lock { release(): Promise<void> }
interface WakeLockApi { request(type: 'screen'): Promise<Lock> }

export function keepAwake(nav: Navigator = navigator, doc: Document = document): () => void {
  const api = (nav as Navigator & { wakeLock?: WakeLockApi }).wakeLock
  if (!api?.request) return () => {}
  let lock: Lock | null = null
  let done = false
  const ask = () => {
    if (done || doc.visibilityState !== 'visible') return
    api.request('screen').then((l) => {
      if (done) void l.release().catch(() => {})
      else lock = l
    }, () => {})
  }
  const onVisible = () => { if (doc.visibilityState === 'visible') ask() }
  ask()
  doc.addEventListener('visibilitychange', onVisible)
  return () => {
    done = true
    doc.removeEventListener('visibilitychange', onVisible)
    void lock?.release().catch(() => {})
    lock = null
  }
}
