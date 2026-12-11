# Decisiones de Sombra

Registro de las decisiones de producto y técnicas tomadas antes de empezar (diciembre de 2026), con su motivo. Si una decisión cambia, se edita aquí y se anota la fecha.

## Producto

| Tema | Decisión | Por qué |
| --- | --- | --- |
| Nombre | **Sombra** · rutas a pie por la sombra | "Por la sombra" (Marbella) y "Por la sombrita" (Monterrey) ya existen como proyectos de rutas con sombra. "Sombra" no existe como app de rutas; el subtítulo la distingue en buscadores |
| Qué hace | Calcula la ruta a pie con más sombra según la fecha y la hora | Los navegadores dan la ruta más corta, no la más fresca. Shadowmap muestra sombras pero no calcula rutas. Google Maps prueba "Preferir sombra" sin fecha de lanzamiento |
| Uso | Planificar la ruta y seguirla viendo tu posición en el mapa. Sin navegación por voz | La navegación paso a paso es un proyecto en sí misma y no aporta |
| Dispositivo | Móvil primero; en escritorio, mapa grande y panel lateral | Se usa en la calle |
| Idiomas | Español e inglés | Turistas en verano y reclutadores internacionales |
| Tema | Claro y oscuro automático según el sistema | |
| Origen de la ruta | "Mi ubicación" por defecto (con permiso); si no, buscador | La ruta se calcula en el dispositivo. Para mostrar la dirección de «Mi ubicación» se consulta Nominatim con la posición redondeada a unos 11 m |
| Hora | "Ahora" por defecto y selector de fecha y hora (los accesos "en 1 h" y "en 2 h" se quitaron, ver «Interfaz»). En invierno, sugerencia de probar un día de julio | La sombra depende de la hora y del día del año |
| Sombra frente a distancia | Tres modos: Más corta · Equilibrada (por defecto) · Máxima sombra. Rodeo máximo +30 %. Comparación siempre visible ("+4 min, 72 % de sombra frente al 31 %") | Tres posiciones se entienden mejor que un deslizador |
| Indexable | Sí (al contrario que el portfolio) | Que la encuentren buscando "ruta con sombra Madrid" |
| Estadísticas | GoatCounter, sin cookies ni banner | Coherente con la privacidad |
| Feedback | Enlace "Enviar sugerencia" (correo) en la app + lo que cuente el autor; se apunta como issues en GitHub | No habrá entrevistas: lo prueba el autor y se itera |
| Licencia del código | MIT | Los datos mantienen sus propias licencias (ver DATA.md) |
| Repositorio | Público, `Jerotsv/sombra`, publicado en `jerotsv.github.io/sombra` | |
| Portfolio | Cuando esté terminada, entra como **primer** proyecto de jerotsv.github.io, con caso de estudio | Es el proyecto más reciente |

## Alcance

**v1 — Madrid**
- Todo el municipio de Madrid, con edificios del Catastro y árboles del Ayuntamiento.
- Ruta de A a B con sombra, selector de hora, tres modos y comparación con la ruta más corta.
- Indicador de calidad de datos.
- Sección "Cómo funciona": cálculo, cobertura y calidad, fuentes y licencias, limitaciones y aviso de responsabilidad (no sustituye a los avisos de calor de AEMET), privacidad y accesibilidad.

**v2 — Ampliación**
- Resto de España en beta: calles, edificios, árboles y fuentes de OpenStreetMap en una sola consulta a Overpass (ver «v2: datos fuera de Madrid»).
- Capa de fuentes de agua potable (OpenStreetMap, `amenity=drinking_water`; no las decorativas). Las zonas verdes ya se ven en el mapa base (parques en verde).
- Vista 3D de edificios, opcional (ver «Navegación: salirse, llegar y 3D»).
- Navegación: haz hacia donde miras, mapa que gira, aviso al salirte de la ruta, llegada y pantalla encendida.
- «¿A qué hora salgo?» (ver su sección).
- Recordar la última ruta. Sin modo sin conexión completo.

## Técnica

| Pieza | Elección |
| --- | --- |
| Base | React + TypeScript + Tailwind + Vite, PWA con vite-plugin-pwa |
| Mapa | MapLibre GL JS con estilos de OpenFreeMap (sin clave; atribución "© OpenMapTiles, datos de OpenStreetMap") |
| Sol | SunCalc |
| Sombras | Cuadrícula de 2 m propia (sin Turf.js): cada edificio (plantas × 3 m + 1) se barre en la dirección de la sombra y cada copa de árbol se pinta como un disco desplazado. Más rápido que operar con polígonos |
| Ruta | Grafo propio de la red peatonal + A\*; coste = metros × penalización por sol. En un Web Worker |
| Buscador | Photon (komoot), con espera entre pulsaciones. Nominatim prohíbe el autocompletado, así que solo se usa de respaldo: cuando Photon tarda más de 2,5 s, falla o no encuentra nada (el 9 dic. 2026 Photon tardaba 17–32 s). Búsquedas recordadas para no repetirlas. También da la dirección de «Mi ubicación» (una consulta por ubicación) |
| Datos de Madrid | GitHub Actions descarga y procesa Catastro y arbolado en cada publicación y una vez al mes; se sirven como teselas JSON de 0,005° (edificios, árboles y calles juntos; unos 86 MB en total). Más simple que FlatGeobuf y igual de rápido para áreas pequeñas |
| Publicación | GitHub Pages con GitHub Actions |
| Pruebas | Vitest |

Nada depende del ordenador local: el autor entrega su PC de prácticas y seguirá desde otro equipo y otra cuenta de Claude.

## Datos

- **Catastro (INSPIRE Buildings):** Madrid es el código catastral 28900 (no el INE 28079). ZIP de unos 117 MB con GML en EPSG:25830. `BuildingPart` trae `numberOfFloorsAboveGround`. Atribución: "© Dirección General del Catastro".
- **Arbolado de Madrid:** dataset "Arbolado en parques y zonas verdes de Madrid (detalle)", CC BY 4.0, EPSG:25830, con especie y altura. Sin diámetro de copa por árbol: se estima por altura y especie. Atribución: "Fuente: Ayuntamiento de Madrid – datos.madrid.es".
- **OpenStreetMap:** red peatonal, fuentes y zonas verdes. ODbL: "© colaboradores de OpenStreetMap", visible en el mapa.
- **Calles de Madrid precalculadas (9 dic. 2026):** el servidor público de Overpass devolvía 502 (saturado) en las pruebas. Por eso las calles de Madrid salen del extracto de Geofabrik (86 MB, se procesa en unos 10 s) y van en las mismas teselas. Overpass queda solo para fuera de Madrid (v2, beta).
- **Arbolado:** el CSV trae `PERIMETRO` (cm) y `ALTURA_TOTAL` (m), pero no la copa. Radio de copa = media de 0,28 × altura y 0,6 + perímetro/60, entre 1 y 9 m.

## Diseño

Seis opciones antes de programar: cuatro de estilo con la estructura estándar (mapa a pantalla completa y panel inferior) y dos con otra organización de la pantalla. Identidad propia, distinta del portfolio.


Opciones en el lienzo https://claude.ai/artifact/KvijGNkuDkjyuUs6Pwx3pz (código en docs/diseno/; los generadores opciones-gen*.mjs las crean):
- A–F: primera tanda. Descartadas: "muy típicas, todo muy blanco, muy Google Maps".
- G–I (Cianotipia, Ciudad al sol, Persiana): el mapa es el diseño. Descartadas por colores demasiado chillones.
- J–L: colores suaves.

**Elegida (9 dic. 2026): J · Piedra y pizarra.** Ciudad al sol en piedra arenisca (#CBC2B4), edificios #E2DCD2, sombra en azul pizarra (#34495A), acento amarillo pálido (#E9C77B), papel #F4F1EC, tinta #22303B. Tipografía Figtree. Estructura estándar: mapa a pantalla completa y panel inferior en pizarra.

## Interfaz (tras probarla en el móvil, 9 dic. 2026)

- Arriba solo el buscador: sin el nombre «Sombra» ni el botón de idioma (el idioma se elige solo según el del móvil; el cambio está abajo, junto a «Cómo funciona», y desaparece durante la ruta).
- Hora: «Ahora» o una fecha y hora concretas. Se quitaron «En 1 h» y «En 2 h» porque no aportaban.
- La raya del panel lo pliega (tocar o deslizar) a una línea de resumen para ver el mapa entero.
- Botón de centrar: durante la ruta, si mueves el mapa con el dedo deja de seguirte; centrar te devuelve y vuelve a seguirte. Sin ubicación, la vuelve a pedir.

## v2: datos fuera de Madrid (9 dic. 2026)

- **Se descarta el Catastro al momento.** El servicio WFS de edificios admite CORS, pero es demasiado lento para el móvil: una manzana de Sevilla (200 × 250 m) tarda 17 s y pesa 3,7 MB sin comprimir, y un barrio de 1 km² no responde en 2 minutos.
- **OpenStreetMap en su lugar.** En España los edificios de OSM se importaron del Catastro, y muchos llevan el número de plantas. Una sola consulta a Overpass trae calles, edificios, árboles y fuentes: 1 km² del centro de Sevilla, unos 400 KB y 30 s. Allí había 2.900 edificios (un tercio con plantas) y 1.400 árboles.
- **Altura:** la etiqueta `height`; si no, plantas × 3 m + 1 m. Si no hay ninguna de las dos, la mediana de los edificios medidos de la zona (con al menos 5) o una por el tipo: casa 7 m, garaje o caseta 3 m y el resto 10 m.
- **Árboles:** altura de OSM o 8 m; copa por `diameter_crown` o con la misma fórmula que en Madrid.
- **Servidores:** cuatro de Overpass por orden (overpass-api.de, private.coffee, mail.ru y kumi; private.coffee y kumi comparten máquina), cada uno con 75 s de espera como máximo. Una respuesta con aviso de error o sin datos cuenta como fallo. Si fallan todos, se da una segunda vuelta tras 2,5 s; si vuelve a fallar, el panel dice que OpenStreetMap está saturado. En las pruebas del 9 dic. 2026, overpass-api.de tenía bloqueada la red de la oficina y private.coffee/kumi tenían la base de datos caída: solo respondía mail.ru.
- Si se cambia la hora o el modo mientras se descarga la zona, se espera a esa descarga en vez de pedirla otra vez (los servidores limitan las peticiones por persona).
- El indicador dice «Datos estimados (beta)». Si el cálculo pasa de 5 s, el panel explica que fuera de Madrid puede tardar hasta un minuto.
- **Fuentes de agua:** en Madrid salen del extracto de OSM y van en las teselas (2.588); fuera, de la misma consulta. Se marcan en el mapa desde el zoom 14 y el panel dice cuántas hay cerca de la ruta.
- **Vista 3D:** hecha más tarde como opción (ver «Navegación: salirse, llegar y 3D»).

## Capa de sombra (9 dic. 2026)

- En modo oscuro y en invierno (casi todo a la sombra), la capa se veía como un rectángulo negro y parecía que el mapa no cargaba. Ahora es más transparente en modo oscuro (opacidad 120 de 255) y sus bordes se difuminan a lo largo de 50 m, así que la zona calculada ya no se ve como una caja.

## Navegación: haz y mapa que gira (9 dic. 2026)

Petición del autor tras probarla: al pulsar «Empezar ruta», el punto debía cambiar para dar feedback, y el mapa debía girar para que quedes «detrás» del punto.

- **Al empezar**, el punto pulsa una vez (sin animación si el sistema pide reducir movimiento). Aparece un haz azul, un cono de unos 70° que se difumina, hacia donde miras. Se eligió el haz y no un triángulo porque la brújula del móvil falla a menudo 15–30° en la ciudad: un cono ancho no promete más precisión de la que hay, y sirve también parado.
- **El mapa gira** con tu orientación y tu punto baja en la pantalla (22 % de la parte visible) para ver más camino por delante. Si mueves el mapa con el dedo deja de seguirte; «Centrar» te devuelve, otra vez girado. Al terminar se vuelve a ver la ruta entera con el norte arriba.
- **Orientación:** la brújula (Android, `deviceorientationabsolute`; iPhone, `webkitCompassHeading` con permiso, que se pide al pulsar «Empezar ruta»). Sin brújula, el rumbo del GPS cuando caminas a más de 0,7 m/s. Sin ninguno, el punto sin haz y el mapa sin girar.
- **Suavizado:** se mezcla cada lectura con la anterior y el mapa solo se mueve si el giro pasa de 4°, como mucho cada 150 ms, para que no tiemble.
- **Margen derecho** del encuadre en el móvil: 72 px, para que el botón de centrar no tape el destino.

## Navegación: salirse, llegar y 3D (9 dic. 2026)

- **Salirse de la ruta:** a más de 40 m del camino en dos lecturas seguidas del GPS (una sola puede ser un salto). Las lecturas con más de 50 m de error no cuentan. El panel avisa «Te has salido de la ruta» con «Recalcular desde aquí», que calcula de nuevo desde tu posición sin dejar de seguirte. El mapa no se aleja para enseñar la ruta nueva.
- **Lejos de la ruta** (a más de 300 m; p. ej. la buscas desde casa y pulsas «Empezar ruta»): visto en el móvil el 9 dic. 2026, el mapa te seguía a ti y la ruta quedaba fuera, con el aviso «Te has salido». Ahora el mapa enseña la ruta y el panel dice «Estás a 9,1 km de la ruta». Cuando llegas a ella, vuelve a seguirte solo. Se ofrece recalcular desde donde estás hasta 3 km; más lejos sería otra ruta.
- **Llegar:** a menos de 25 m del destino. Termina la ruta y el panel dice «Has llegado», con el tiempo real desde que pulsaste «Empezar ruta» y el % de sombra.
- **Sombra con el mapa alejado:** la capa cubre solo la zona de la ruta y de lejos se veía como un cuadro oscuro. Se desvanece entre el zoom 14 y el 12.
- **Pantalla encendida** durante la ruta (Screen Wake Lock). Se pide otra vez al volver a la app y se suelta al terminar.
- **Vista 3D opcional:** botón «3D» encima del de centrar; se recuerda. Edificios del mapa base (OpenMapTiles, `render_height`) levantados e inclinación de 55°. Al cambiar de vista se vuelve a encuadrar la ruta. Con el mapa inclinado, MapLibre encuadra como si fuera plano: la ruta se centra en la parte visible y se aleja 0,25 niveles de zoom.

## ¿A qué hora salgo? (9 dic. 2026)

- Con la ruta en pantalla, se calcula la misma ruta saliendo más tarde: cada media hora, hasta 3 horas después, solo de día. Se hace en segundo plano y una hora cada vez, para que la ruta no tarde más y un cambio de origen, destino u hora no tenga que esperar.
- El motor reutiliza la zona ya descargada y no genera la imagen de sombras: solo devuelve el % de sombra y la longitud (`computeAtTime`).
- Diseño elegido entre tres bocetos (fila de horas, barras, sugerencia): **una sugerencia** («Si sales a las 21:00, irás un 85 % a la sombra», con «Salir a las 21:00») que solo aparece si otra hora gana al menos 10 puntos. «Ver otras horas» abre **barras** por hora; tocar una calcula la ruta a esa hora.
- La lógica de elegir la mejor hora está en `src/lib/when.ts`.

## Revisión general (9 dic. 2026)

Repaso de todo el código antes de darlo por terminado. Lo que cambió y por qué:

| Tema | Decisión | Por qué |
|---|---|---|
| Fallos de red | Una tesela o el índice que fallan no se recuerdan: la ruta da «No se han podido descargar los datos» y el siguiente intento los vuelve a pedir | Antes, un corte de red dejaba la zona sin edificios toda la sesión, sin avisar |
| Límites | Rutas de hasta 8 km en línea recta; origen y destino a menos de 25 m son «el mismo sitio»; Overpass, como mucho 2 min y medio | Más lejos no es un paseo y la zona no cabe en la memoria del móvil |
| GPS impreciso | Una lectura con más de 50 m de error no cambia nada: ni «Has llegado» ni «Te has salido» | Dentro de un edificio la ubicación por Wi-Fi da saltos de cientos de metros |
| Sombra de los árboles | Elipse que se alarga con el sol bajo, en vez de un círculo | Es la forma real de la sombra de una copa |
| Calles peatonales | Con dos lados también en Madrid, igual que fuera | Las dos fuentes de datos daban rutas distintas para la misma calle |
| Código de la interfaz | La lógica con estado en hooks (`src/hooks`); lo que enseña el panel sale de una función sin efectos (`sheetState`) | App.tsx tenía 330 líneas con todo mezclado; ahora cada pieza se prueba sola |
| Errores | Se guardan como código y se traducen al mostrarlos | Al cambiar de idioma, el error se quedaba en el idioma anterior |
| Lectores de pantalla | Una sola zona de avisos, siempre presente; «Te has salido» y los errores, como alerta | Los avisos que aparecían y desaparecían a veces no se leían, o se leían dos veces |
| Actualizaciones de la app | La versión nueva se instala por detrás y se usa al volver a abrirla | Antes la página se recargaba sola, también a mitad de una ruta |
| Seguridad | Política de seguridad (CSP) en la web publicada: solo scripts propios y el contador; datos solo de los servicios que se usan | Si alguien colara un script, no podría enviar datos a otro sitio |
| Datos mensuales | Descargas con reintentos y sin archivos a medias; si alguna fuente llega con menos de la mitad de lo normal, no se publica | Mejor seguir con los datos del mes anterior que publicar un Madrid sin árboles |
| Revisión automática | ESLint (TypeScript y reglas de los hooks de React) y comprobación de tipos en GitHub Actions; Dependabot avisa de versiones nuevas una vez al mes | Errores que los tests no ven |
| Dependencias | Vite, Vitest y React tienen versiones mayores nuevas; no se actualizan en esta revisión | Cambiar de versión mayor es un trabajo aparte, con sus propias pruebas |
| Municipios vecinos (11 dic. 2026) | Las teselas de Madrid solo se usan si al menos un 30 % de la zona tiene edificios o árboles; si no, se usa OpenStreetMap como fuera de Madrid | Las teselas llevan también las calles de Pozuelo, Alcobendas, Leganés…, sin edificios: allí la ruta salía «Datos completos» y casi toda al sol |
| Sin conexión (11 dic. 2026) | Si no llega ni el índice de Madrid, el error es «No se han podido descargar los datos» | Antes se intentaba Overpass y se decía que OpenStreetMap estaba saturado |
| Tareas programadas | GitHub desactiva el «cron» mensual si el repositorio pasa 60 días sin cambios: se reactiva en Actions | Si no, los datos dejan de actualizarse sin avisar |

## Hora del sitio de la ruta (11 dic. 2026)

- Las fechas y horas son las **del sitio de la ruta, no las del móvil**. Antes, alguien en Nueva York que elegía las 18:30 calculaba las 18:30 de Nueva York (00:30 en Madrid: de noche, sin sombra).
- La zona sale de `zoneAt(lng, lat)` en `src/lib/zone.ts`: `Europe/Madrid` (península, Baleares, Ceuta y Melilla) o `Atlantic/Canary` (Canarias, una hora menos). Decide el origen; si no hay, el destino; si no, tu posición; si no, Madrid. Para una ruta en otro país bastaría con añadir su zona ahí.
- Se aplica al selector de fecha y hora, a «¿A qué hora salgo?», al aviso de invierno y a «Probar el 15 de julio». «Ahora» sigue siendo el instante actual, enseñado en la hora del sitio.
- Cambio de hora: si la hora no existe (las 02:30 del día de primavera) pasa a las 03:30, como el reloj; si se repite (otoño), se toma la primera.
- Si el móvil marca otra hora que el sitio, junto al selector sale «Hora de Madrid» / «Madrid time» (o «Hora de Canarias»). En España no sale nada.
- Sin dependencias nuevas: se hace con `Intl.DateTimeFormat` y su `timeZone`.
