import { useEffect, useRef } from 'react'
import type { Lang } from '../i18n'

const EMAIL = 'jeronimotsv@gmail.com'

interface Section { h: string; body: (string | string[])[] }

const CONTENT: Record<Lang, { title: string; lead: string; back: string; updated: string; sections: Section[]; sources: { name: string; what: string; license: string; url: string }[]; sourcesTitle: string; feedbackTitle: string; feedbackText: string; feedbackBtn: string; author: string; madeBy: string; code: string }> = {
  es: {
    title: 'Cómo funciona',
    lead: 'Sombra calcula el camino a pie con más sombra entre dos puntos, para la fecha y la hora que elijas. Esta página explica cómo lo hace, de dónde salen los datos y qué límites tiene.',
    back: 'Volver al mapa',
    updated: 'Datos de Madrid actualizados el',
    sections: [
      { h: 'Cómo se calcula la ruta', body: [[
        'Posición del sol. Con la fecha, la hora y el lugar se calcula la altura del sol sobre el horizonte y su dirección.',
        'Sombra de los edificios. Cada edificio proyecta una sombra cuya longitud depende de su altura (número de plantas × 3 m) y de la altura del sol.',
        'Sombra de los árboles. Cada árbol inventariado proyecta la sombra de su copa, estimada a partir de su altura y del grosor del tronco.',
        'Calles. Se revisa cada tramo de calle cada pocos metros y a ambos lados, porque se puede cambiar de acera. Así se obtiene qué parte del tramo va a la sombra.',
        'Ruta. Se busca el camino que menos penaliza el sol. En modo Equilibrada o Máxima sombra, la ruta nunca es más de un 30 % más larga que la más corta.',
        'Hora de salida. Se repite el cálculo saliendo cada media hora, hasta 3 horas después. Si alguna hora da al menos 10 puntos más de sombra, se sugiere; en «Ver otras horas» se ven todas.',
      ]] },
      { h: 'Cobertura y calidad de los datos', body: [
        'El indicador del panel resume los datos de la zona de la ruta:',
        ['Datos completos: edificios del Catastro con su número de plantas y el inventario de árboles del Ayuntamiento (municipio de Madrid).', 'Datos estimados (beta): resto de España. Edificios, árboles y fuentes de OpenStreetMap. Cuando un edificio no tiene altura, se estima con la de los edificios de alrededor; por eso la sombra es menos fiable.', 'Sin datos de edificios: la ruta se calcula, pero sin sombras fiables.'],
      ] },
      { h: 'Limitaciones', body: [
        'La sombra es una estimación. No tiene en cuenta toldos, soportales, obras, nubes, ni árboles plantados o talados después de la última actualización. La altura de los edificios se estima por su número de plantas. Las fuentes de agua potable son las que hay en OpenStreetMap (no incluye las decorativas): puede faltar alguna o no funcionar. Las rutas pueden medir hasta 8 km en línea recta.',
        'Sombra no sustituye a los avisos por calor de AEMET ni a las recomendaciones sanitarias. Con calor extremo, evita las horas centrales del día, bebe agua y busca lugares frescos.',
      ] },
      { h: 'Privacidad', body: [
        'Sombra es un proyecto personal sin ánimo de lucro de Jerónimo Tostado (jeronimotsv@gmail.com), responsable de los datos que se describen aquí.',
        'Tu ubicación se usa en tu dispositivo para calcular la ruta y no se guarda en ningún servidor. Para mostrar la dirección de «Mi ubicación», se envían tus coordenadas aproximadas (unos 10 m) a Nominatim (Fundación OpenStreetMap).',
        'Durante la ruta, la brújula del móvil sirve para girar el mapa hacia donde miras. Tampoco sale de tu dispositivo. En iPhone se pide permiso al pulsar «Empezar ruta»; si no lo das, el mapa usa la dirección en la que caminas.',
        'Para buscar direcciones, el texto va a Photon (komoot) y, si tarda, a Nominatim. Fuera de Madrid, se pide a Overpass (OpenStreetMap) la zona de la ruta para descargar sus calles, edificios y árboles. El mapa base se descarga de OpenFreeMap. Como en cualquier web, estos servicios y GitHub, que aloja Sombra, reciben la dirección IP de tu dispositivo y la tratan según sus propias políticas de privacidad.',
        'Las visitas se cuentan con GoatCounter, sin cookies y sin identificarte: solo página, procedencia, navegador y tamaño de pantalla, de forma agregada. Base legal: interés legítimo en saber cuánto se usa la app (art. 6.1.f RGPD).',
        'En tu dispositivo se guardan el idioma, si prefieres la vista 3D y la última ruta, solo para recordarlos.',
        'Puedes ejercer tus derechos (acceso, supresión, oposición…) escribiendo a jeronimotsv@gmail.com y reclamar ante la Agencia Española de Protección de Datos (aepd.es).',
      ] },
      { h: 'Accesibilidad', body: [
        'Intentamos seguir las pautas WCAG 2.2 de nivel AA: contraste suficiente, uso con teclado y lectores de pantalla, y respeto a la preferencia de reducir el movimiento. Si encuentras una barrera, escríbenos.',
      ] },
    ],
    sourcesTitle: 'Fuentes y licencias',
    sources: [
      { name: 'OpenStreetMap', what: 'Calles, fuentes de agua potable y mapa base; fuera de Madrid, también edificios y árboles', license: '© colaboradores de OpenStreetMap, licencia ODbL (también las teselas de calles y fuentes de Madrid que publica Sombra)', url: 'https://www.openstreetmap.org/copyright' },
      { name: 'OpenFreeMap / OpenMapTiles', what: 'Teselas del mapa base', license: 'OpenFreeMap © OpenMapTiles', url: 'https://openfreemap.org' },
      { name: 'Dirección General del Catastro', what: 'Edificios y número de plantas (INSPIRE)', license: 'Información transformada a partir de datos de la DG del Catastro. No es información catastral oficial', url: 'https://www.catastro.hacienda.gob.es' },
      { name: 'Ayuntamiento de Madrid', what: 'Inventario de arbolado', license: 'Origen de los datos: Ayuntamiento de Madrid – datos.madrid.es (CC BY 4.0), modificados', url: 'https://datos.madrid.es' },
      { name: 'Photon (komoot)', what: 'Búsqueda de direcciones', license: 'Datos de OpenStreetMap', url: 'https://photon.komoot.io' },
      { name: 'Nominatim (OpenStreetMap)', what: 'Búsqueda de respaldo y dirección de «Mi ubicación»', license: 'Datos de OpenStreetMap', url: 'https://nominatim.org' },
    ],
    feedbackTitle: 'Sugerencias y errores',
    feedbackText: '¿Una ruta con sombra que no lo es, o una idea? Escríbenos a',
    feedbackBtn: 'Enviar sugerencia',
    author: 'Diseño y desarrollo: Jerónimo Tostado. Código abierto con licencia MIT.',
    madeBy: 'Hecho por',
    code: 'Ver el código en GitHub',
  },
  en: {
    title: 'How it works',
    lead: 'Sombra finds the walking route with the most shade between two points, for the date and time you choose. This page explains how, where the data comes from and what its limits are.',
    back: 'Back to the map',
    updated: 'Madrid data updated on',
    sections: [
      { h: 'How the route is calculated', body: [[
        'Sun position. From the date, time and place we compute how high the sun is and where it is.',
        'Building shadows. Each building casts a shadow whose length depends on its height (floors × 3 m) and on the height of the sun.',
        'Tree shadows. Each surveyed tree casts the shadow of its crown, estimated from its height and trunk girth.',
        'Streets. Every stretch of street is checked every few metres on both sides, because you can switch pavements. That gives the share of each stretch in the shade.',
        'Route. We look for the path that penalises the sun the least. In Balanced or Most shade, the route is never more than 30% longer than the shortest.',
        'Departure time. The calculation is repeated leaving every half hour, up to 3 hours later. If a time gives at least 10 points more shade, it is suggested; "See other times" shows them all.',
      ]] },
      { h: 'Coverage and data quality', body: [
        'The panel indicator sums up the data around the route:',
        ['Full data: Cadastre buildings with their number of floors and the city tree inventory (city of Madrid).', 'Estimated data (beta): rest of Spain. Buildings, trees and fountains from OpenStreetMap. When a building has no height, it is estimated from the buildings around it, so shade is less reliable.', 'No building data: the route is calculated, but without reliable shade.'],
      ] },
      { h: 'Limitations', body: [
        'Shade is an estimate. It does not account for awnings, arcades, roadworks, clouds, or trees planted or removed after the last update. Building height is estimated from the number of floors. Drinking fountains are the ones mapped in OpenStreetMap (decorative fountains are not included): some may be missing or out of order. Routes can be up to 8 km in a straight line.',
        'Sombra does not replace AEMET heat warnings or health advice. In extreme heat, avoid the middle of the day, drink water and look for cool places.',
      ] },
      { h: 'Privacy', body: [
        'Sombra is a non-commercial personal project by Jerónimo Tostado (jeronimotsv@gmail.com), the controller of the data described here.',
        'Your location is used on your device to calculate the route and is not stored on any server. To show the address of «My location», your approximate coordinates (about 10 m) are sent to Nominatim (OpenStreetMap Foundation).',
        'During a route, the phone compass turns the map to face where you are looking. It never leaves your device either. On iPhone, permission is asked when you tap «Start route»; if you decline, the map uses the direction you are walking in.',
        'When you search, the text goes to Photon (komoot) and, if it is slow, to Nominatim. Outside Madrid, the route area is requested from Overpass (OpenStreetMap) to download its streets, buildings and trees. The base map is downloaded from OpenFreeMap. As with any website, these services and GitHub, which hosts Sombra, receive your device’s IP address and handle it under their own privacy policies.',
        'Visits are counted with GoatCounter, without cookies and without identifying you: only page, referrer, browser and screen size, in aggregate. Legal basis: legitimate interest in knowing how much the app is used (GDPR art. 6.1.f).',
        'Your device stores your language, whether you prefer the 3D view and your last route, only to remember them.',
        'You can exercise your rights (access, erasure, objection…) by writing to jeronimotsv@gmail.com and complain to the Spanish Data Protection Agency (aepd.es).',
      ] },
      { h: 'Accessibility', body: [
        'We aim to follow WCAG 2.2 level AA: sufficient contrast, keyboard and screen reader support, and respect for reduced motion. If you find a barrier, let us know.',
      ] },
    ],
    sourcesTitle: 'Sources and licences',
    sources: [
      { name: 'OpenStreetMap', what: 'Streets, drinking fountains and base map; outside Madrid, buildings and trees too', license: '© OpenStreetMap contributors, ODbL (as are the Madrid street and fountain tiles Sombra publishes)', url: 'https://www.openstreetmap.org/copyright' },
      { name: 'OpenFreeMap / OpenMapTiles', what: 'Base map tiles', license: 'OpenFreeMap © OpenMapTiles', url: 'https://openfreemap.org' },
      { name: 'Dirección General del Catastro', what: 'Buildings and floor counts (INSPIRE)', license: 'Transformed from Dirección General del Catastro data. Not official cadastral information', url: 'https://www.catastro.hacienda.gob.es' },
      { name: 'Ayuntamiento de Madrid', what: 'Tree inventory', license: 'Data source: Ayuntamiento de Madrid – datos.madrid.es (CC BY 4.0), modified', url: 'https://datos.madrid.es' },
      { name: 'Photon (komoot)', what: 'Address search', license: 'OpenStreetMap data', url: 'https://photon.komoot.io' },
      { name: 'Nominatim (OpenStreetMap)', what: 'Backup search and the address of «My location»', license: 'OpenStreetMap data', url: 'https://nominatim.org' },
    ],
    feedbackTitle: 'Feedback and errors',
    feedbackText: 'A “shady” route that isn’t, or an idea? Write to',
    feedbackBtn: 'Send feedback',
    author: 'Design and development: Jerónimo Tostado. Open source, MIT licence.',
    madeBy: 'Made by',
    code: 'See the code on GitHub',
  },
}

/** «2026-12-09» → «9 de diciembre de 2026» / «9 December 2026». */
export function formatDate(iso: string, lang: Lang): string {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  return new Date(y, m - 1, d).toLocaleDateString(lang === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

/** Página a pantalla completa sobre el mapa: se comporta como un diálogo (Escape cierra y el foco vuelve a donde estaba). */
export default function HowItWorks({ lang, updated, onClose }: { lang: Lang; updated: string | null; onClose: () => void }) {
  const c = CONTENT[lang]
  const heading = useRef<HTMLHeadingElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    heading.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current() }
    addEventListener('keydown', onKey)
    return () => {
      removeEventListener('keydown', onKey)
      // Al siguiente instante: el mapa deja de estar bloqueado (inert) justo después de cerrar.
      setTimeout(() => { if (before?.isConnected) before.focus() }, 0)
    }
  }, [])
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="how-title" className="fixed inset-0 z-30 overflow-y-auto bg-paper text-ink">
      <div className="mx-auto max-w-[680px] px-5 pt-5 pb-16">
        <button onClick={onClose} className="mb-6 flex h-11 items-center gap-2 rounded-xl border-[1.5px] border-paper-rule px-4 font-semibold">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
          {c.back}
        </button>
        <header>
          <div className="mb-5 flex items-center gap-3">
            <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={48} height={48} className="size-12 shrink-0 rounded-[13px]" />
            <p className="leading-tight">
              <span className="block text-lg font-bold">Sombra</span>
              <span className="block text-sm text-mute">
                {c.madeBy}{' '}
                <a href="https://jerotsv.github.io/" target="_blank" rel="noreferrer" className="font-semibold text-ink underline underline-offset-2">Jerónimo Tostado</a>
              </span>
            </p>
          </div>
          <h1 id="how-title" ref={heading} tabIndex={-1} className="text-[40px] leading-[1.05] font-bold tracking-tight [text-wrap:balance] focus:outline-none">{c.title}</h1>
          <p className="mt-4 text-[17px] leading-relaxed text-mute">{c.lead}</p>
        </header>

        {c.sections.map((s) => (
          <section key={s.h} className="mt-10">
            <h2 className="text-[22px] font-bold">{s.h}</h2>
            {s.body.map((b, i) =>
              Array.isArray(b) ? (
                <ol key={i} className="mt-3 list-decimal space-y-2 pl-5 text-base leading-relaxed marker:font-bold marker:text-mute">
                  {b.map((li) => <li key={li}>{li}</li>)}
                </ol>
              ) : (
                <p key={i} className="mt-3 text-base leading-relaxed">{b}</p>
              ),
            )}
          </section>
        ))}

        <section className="mt-10">
          <h2 className="text-[22px] font-bold">{c.sourcesTitle}</h2>
          <ul className="mt-3 divide-y divide-paper-rule border-y border-paper-rule">
            {c.sources.map((s) => (
              <li key={s.name} className="py-3">
                <a href={s.url} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2">{s.name}</a>
                <span className="block text-[15px] text-mute">{s.what}. {s.license}</span>
              </li>
            ))}
          </ul>
          {updated && <p className="mt-3 text-sm text-mute">{c.updated} {formatDate(updated, lang)}.</p>}
        </section>

        <section className="mt-10 rounded-2xl bg-slate p-5 text-on-slate">
          <h2 className="text-[22px] font-bold">{c.feedbackTitle}</h2>
          <p className="mt-2 text-base">{c.feedbackText} <span className="font-semibold">{EMAIL}</span>.</p>
          <a href={`mailto:${EMAIL}?subject=Sombra`} className="mt-4 inline-flex h-12 items-center rounded-xl bg-sun px-5 font-bold text-slate-deep">{c.feedbackBtn}</a>
        </section>

        <p className="mt-8 text-sm text-mute">
          {c.author}{' '}
          <a href="https://github.com/Jerotsv/sombra" target="_blank" rel="noreferrer" className="font-semibold text-ink underline underline-offset-2">{c.code}</a>
        </p>
      </div>
    </div>
  )
}
