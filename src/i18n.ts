import { CANARY_ZONE, DEFAULT_ZONE } from './lib/zone'

export type Lang = 'es' | 'en'

/** El nombre corto de una zona para el aviso junto a la hora: «Madrid», «Canarias»… */
function place(zone: string, canary: string): string {
  if (zone === CANARY_ZONE) return canary
  return (zone.split('/').pop() ?? zone).replace(/_/g, ' ')
}

/** Distancia redondeada: de 50 en 50 m y, desde 1 km, en km con un decimal (980 m → «1 km»). */
function away(m: number, locale: string): string {
  const r = Math.round(m / 50) * 50
  return r < 1000 ? `${r} m` : `${(Math.round(m / 100) / 10).toLocaleString(locale, { maximumFractionDigits: 1 })} km`
}

export const t = {
  es: {
    title: 'Sombra',
    subtitle: 'rutas a pie por la sombra',
    map: 'Mapa',
    pct: (n: number) => `${n} %`,
    from: 'Origen',
    to: 'Destino',
    myLocation: 'Mi ubicación',
    toPlaceholder: '¿A dónde vas?',
    fromPlaceholder: 'Calle, plaza o lugar',
    swap: 'Intercambiar origen y destino',
    now: 'Ahora',
    collapse: 'Ocultar panel',
    expand: 'Mostrar panel',
    summary: (pct: number, time: string) => `${pct} % a la sombra · ${time}`,
    recenter: 'Centrar en mi posición',
    notice: 'Avisos',
    view3d: 'Vista 3D de los edificios',
    pickTime: 'Elegir fecha y hora',
    modes: { short: 'Más corta', balanced: 'Equilibrada', max: 'Máxima sombra' },
    modeGroup: 'Preferencia de ruta',
    shadeOfWay: 'del camino a la sombra',
    thisRoute: 'Esta ruta',
    shortest: 'Más corta',
    start: 'Empezar ruta',
    stop: 'Terminar',
    following: 'Siguiendo tu posición',
    offRoute: 'Te has salido de la ruta',
    /** La hora de un instante en la zona de la ruta (no la del móvil). */
    clock: (t: number, zone: string = DEFAULT_ZONE) => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: zone }),
    /** Junto al selector, solo si el móvil está en otra zona: de qué hora hablamos. */
    zoneTime: (zone: string) => `Hora de ${place(zone, 'Canarias')}`,
    whenSuggest: (time: string, pct: number) => `Si sales a las ${time}, irás un ${pct} % a la sombra.`,
    leaveAt: (time: string) => `Salir a las ${time}`,
    otherTimes: 'Ver otras horas',
    hideTimes: 'Ocultar horas',
    shadeByTime: 'Sombra según la hora',
    timeBar: (time: string, pct: number) => `Salir a las ${time}: ${pct} % a la sombra`,
    farFromRoute: (dist: string) => `Estás a ${dist} de la ruta`,
    farHint: 'El mapa te enseña la ruta. Cuando llegues a ella, te seguirá.',
    away: (m: number) => away(m, 'es-ES'),
    reroute: 'Recalcular desde aquí',
    arrived: 'Has llegado',
    arrivedText: (pct: number, time: string) => `En ${time}, con un ${pct} % del camino a la sombra.`,
    quality: { full: 'Datos completos', partial: 'Datos estimados (beta)', none: 'Sin datos de edificios' },
    how: 'Cómo funciona',
    calculating: 'Calculando sombras…',
    calculatingSlow: 'Descargando los edificios de la zona. Fuera de Madrid puede tardar hasta un minuto.',
    fountains: (n: number) => (n === 1 ? '1 fuente de agua potable cerca de la ruta' : `${n} fuentes de agua potable cerca de la ruta`),
    locating: 'Buscando tu ubicación…',
    searching: 'Buscando…',
    noResults: (q: string) => `No encontramos «${q}». Prueba con una calle o un barrio.`,
    searchDown: 'El buscador no responde. Inténtalo de nuevo en un momento.',
    emptyTitle: 'Elige origen y destino',
    emptyText: 'Te propondremos el camino con más sombra para la hora que elijas.',
    night: 'A esa hora el sol no está sobre el horizonte: todo el camino va a la sombra.',
    winterHint: 'En invierno apenas hay sol que esquivar. Prueba un día de julio.',
    tryJuly: 'Probar el 15 de julio',
    errors: {
      'no-streets': 'No encontramos calles peatonales cerca de ese punto.',
      'no-route': 'No hay un camino a pie entre esos dos puntos.',
      'osm-busy': 'Los servidores de OpenStreetMap están saturados y no pudimos descargar la zona. Inténtalo de nuevo en un minuto.',
      network: 'No se han podido descargar los datos de la zona. Comprueba tu conexión e inténtalo de nuevo.',
      'too-far': 'Está demasiado lejos para ir andando: Sombra calcula rutas de hasta 8 km en línea recta.',
      'same-place': 'El origen y el destino están en el mismo sitio.',
      locationDenied: 'Sombra no tiene permiso para ver tu ubicación. Actívalo en los ajustes del navegador o escribe una dirección de origen.',
      locationUnavailable: 'Tu móvil no está dando la ubicación. Comprueba que la ubicación del teléfono está activada o escribe una dirección de origen.',
      recenterDenied: 'Sombra no tiene permiso para ver tu ubicación. Actívalo en los ajustes del navegador.',
      recenterUnavailable: 'Tu móvil no está dando la ubicación. Comprueba que está activada.',
      recenterTimeout: 'La ubicación está tardando. Vuelve a pulsar para reintentar.',
      locationTimeout: 'La ubicación está tardando demasiado. Pulsa «Mi ubicación» para reintentar o escribe una dirección de origen.',
      generic: 'No se pudo calcular la ruta. Comprueba tu conexión e inténtalo de nuevo.',
    },
    extra: (m: number) => (m <= 0 ? 'igual que la más corta' : `+${m} min que la más corta`),
    lessSun: (m: number) => `${m} min menos al sol`,
    minutes: (m: number) => `${m} min`,
    km: (k: number) => `${k.toLocaleString('es-ES', { maximumFractionDigits: 1 })} km`,
    close: 'Cerrar',
    langSwitch: 'English',
  },
  en: {
    title: 'Sombra',
    subtitle: 'shade-first walking routes',
    map: 'Map',
    pct: (n: number) => `${n}%`,
    from: 'From',
    to: 'To',
    myLocation: 'My location',
    toPlaceholder: 'Where to?',
    fromPlaceholder: 'Street, square or place',
    swap: 'Swap start and destination',
    now: 'Now',
    collapse: 'Hide panel',
    expand: 'Show panel',
    summary: (pct: number, time: string) => `${pct}% in the shade · ${time}`,
    recenter: 'Center on my position',
    notice: 'Notices',
    view3d: '3D view of buildings',
    pickTime: 'Pick date and time',
    modes: { short: 'Shortest', balanced: 'Balanced', max: 'Most shade' },
    modeGroup: 'Route preference',
    shadeOfWay: 'of the way in the shade',
    thisRoute: 'This route',
    shortest: 'Shortest',
    start: 'Start route',
    stop: 'Finish',
    following: 'Following your position',
    offRoute: 'You are off the route',
    clock: (t: number, zone: string = DEFAULT_ZONE) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: zone }),
    zoneTime: (zone: string) => `${place(zone, 'Canary Islands')} time`,
    whenSuggest: (time: string, pct: number) => `If you leave at ${time}, ${pct}% of the way will be in the shade.`,
    leaveAt: (time: string) => `Leave at ${time}`,
    otherTimes: 'See other times',
    hideTimes: 'Hide times',
    shadeByTime: 'Shade by departure time',
    timeBar: (time: string, pct: number) => `Leave at ${time}: ${pct}% in the shade`,
    farFromRoute: (dist: string) => `You are ${dist} from the route`,
    farHint: 'The map shows the route. Once you reach it, it will follow you.',
    away: (m: number) => away(m, 'en-GB'),
    reroute: 'Recalculate from here',
    arrived: 'You have arrived',
    arrivedText: (pct: number, time: string) => `In ${time}, with ${pct}% of the way in the shade.`,
    quality: { full: 'Full data', partial: 'Estimated data (beta)', none: 'No building data' },
    how: 'How it works',
    calculating: 'Casting shadows…',
    calculatingSlow: 'Downloading the buildings around you. Outside Madrid this can take up to a minute.',
    fountains: (n: number) => (n === 1 ? '1 drinking fountain near the route' : `${n} drinking fountains near the route`),
    locating: 'Finding your location…',
    searching: 'Searching…',
    noResults: (q: string) => `We couldn't find «${q}». Try a street or a neighbourhood.`,
    searchDown: 'Search is not responding. Try again in a moment.',
    emptyTitle: 'Choose start and destination',
    emptyText: 'We will suggest the shadiest way for the time you pick.',
    night: 'The sun is below the horizon at that time: the whole way is in the shade.',
    winterHint: 'There is little sun to dodge in winter. Try a day in July.',
    tryJuly: 'Try 15 July',
    errors: {
      'no-streets': 'We could not find walkable streets near that point.',
      'no-route': 'There is no walking path between those two points.',
      'osm-busy': 'The OpenStreetMap servers are busy and we could not download the area. Try again in a minute.',
      network: 'The data for this area could not be downloaded. Check your connection and try again.',
      'too-far': 'That is too far to walk: Sombra plans routes of up to 8 km in a straight line.',
      'same-place': 'The start and the destination are in the same place.',
      locationDenied: 'Sombra is not allowed to see your location. Allow it in your browser settings or type a starting address.',
      locationUnavailable: 'Your phone is not providing a location. Check that location is turned on or type a starting address.',
      recenterDenied: 'Sombra is not allowed to see your location. Allow it in your browser settings.',
      recenterUnavailable: 'Your phone is not providing a location. Check that location is on.',
      recenterTimeout: 'Your location is taking a while. Tap again to retry.',
      locationTimeout: 'Finding your location is taking too long. Tap «My location» to try again or type a starting address.',
      generic: 'The route could not be calculated. Check your connection and try again.',
    },
    extra: (m: number) => (m <= 0 ? 'same as the shortest' : `+${m} min vs the shortest`),
    lessSun: (m: number) => `${m} min less in the sun`,
    minutes: (m: number) => `${m} min`,
    km: (k: number) => `${k.toLocaleString('en-GB', { maximumFractionDigits: 1 })} km`,
    close: 'Close',
    langSwitch: 'Español',
  },
} as const

export type Dict = (typeof t)['es'] | (typeof t)['en']

export function initialLang(): Lang {
  try {
    const saved = localStorage.getItem('sombra.lang')
    if (saved === 'es' || saved === 'en') return saved
  } catch { /* sin almacenamiento */ }
  return navigator.language?.toLowerCase().startsWith('es') ? 'es' : 'en'
}

/** Texto de un error a partir de su código (se traduce al mostrarlo: cambia con el idioma). */
export function errorText(d: Dict, code: string | null): string | null {
  if (!code) return null
  return (d.errors as Record<string, string>)[code] ?? d.errors.generic
}
