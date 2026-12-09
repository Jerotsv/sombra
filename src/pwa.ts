// Configuración de la app instalable (PWA) y de la política de seguridad. La usa vite.config.ts
// y está aquí, en src, para poder probarla (pwa.test.ts).

/** Servicios externos a los que la app pide datos (ver «Privacidad» en «Cómo funciona»). */
export const HOSTS = {
  mapa: 'https://tiles.openfreemap.org',
  buscador: ['https://photon.komoot.io', 'https://nominatim.openstreetmap.org'],
  overpass: ['https://overpass-api.de', 'https://overpass.private.coffee', 'https://maps.mail.ru', 'https://overpass.kumi.systems'],
  visitas: ['https://gc.zgo.at', 'https://jerots.goatcounter.com'],
}

const DAY = 24 * 60 * 60

/**
 * Qué se guarda para usar sin conexión. Las reglas se prueban en orden: la primera que encaja manda.
 * - index.json (la fecha de los datos): primero la red, para enterarse de los datos nuevos.
 * - Teselas de Madrid: lo guardado al momento y se actualiza por detrás.
 * - Mapa base de OpenFreeMap: igual, solo respuestas correctas y como mucho un mes.
 */
export const runtimeCaching = [
  {
    urlPattern: /\/data\/madrid\/index\.json$/,
    handler: 'NetworkFirst' as const,
    options: { cacheName: 'datos-madrid-indice', networkTimeoutSeconds: 4, cacheableResponse: { statuses: [200] } },
  },
  {
    urlPattern: /\/data\/madrid\/-?\d+_-?\d+\.json$/,
    handler: 'StaleWhileRevalidate' as const,
    options: { cacheName: 'datos-madrid', expiration: { maxEntries: 300, maxAgeSeconds: 45 * DAY }, cacheableResponse: { statuses: [200] } },
  },
  {
    urlPattern: /^https:\/\/tiles\.openfreemap\.org\//,
    handler: 'StaleWhileRevalidate' as const,
    options: { cacheName: 'mapa', expiration: { maxEntries: 500, maxAgeSeconds: 30 * DAY }, cacheableResponse: { statuses: [200] } },
  },
]

/**
 * Política de seguridad (CSP) de la web publicada: solo se cargan scripts propios y el contador de visitas,
 * y solo se piden datos a los servicios de HOSTS. MapLibre crea su worker desde un «blob:» y pone estilos en línea.
 */
export const CSP = [
  "default-src 'self'",
  `script-src 'self' ${HOSTS.visitas[0]}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${HOSTS.mapa}`,
  "font-src 'self'",
  // data: y blob:: MapLibre descarga así la imagen de la capa de sombra (la que calcula el motor).
  `connect-src 'self' data: blob: ${[HOSTS.mapa, ...HOSTS.buscador, ...HOSTS.overpass, ...HOSTS.visitas].join(' ')}`,
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "manifest-src 'self'",
  "base-uri 'self'",
  "form-action 'none'",
  "object-src 'none'",
].join('; ')
