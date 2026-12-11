# Sombra

Web app (PWA) que calcula rutas a pie por la sombra según la fecha y la hora. Empieza por Madrid; el resto de España en beta. Proyecto de portfolio de Jerónimo Tostado (GitHub: Jerotsv), que será el primer proyecto de jerotsv.github.io.

**Antes de cambiar nada, lee `docs/decisiones.md`**: recoge el alcance (v1/v2), las tecnologías, los datos y el porqué de cada decisión. Si una decisión cambia, actualízalo.

## Cómo trabajar aquí

- Idioma: el autor habla español; la interfaz es bilingüe ES/EN.
- El autor tiene perfil UX/UI y desarrollador junior: explica las decisiones técnicas en lenguaje claro y propón opciones visuales antes de construir algo grande.
- Todo debe funcionar desde GitHub (Actions genera los datos y publica). Nada puede depender de archivos locales.
- Nunca publiques datos personales del autor (teléfono, dirección). Contacto solo por correo.
- Atribuciones obligatorias: OpenStreetMap (en el mapa), Dirección General del Catastro, Ayuntamiento de Madrid. Ver DATA.md.

## Tests

Norma del autor para todos sus proyectos: **cada cambio va con sus tests y `npm test` debe pasar antes de subir**. GitHub Actions los ejecuta antes de preparar los datos y publicar; si fallan, no se publica. Si arreglas un fallo, añade primero el test que lo reproduce.

- Lógica (Node): `src/lib/*.test.ts` (sol, sombras, ruta, geometría, carga de teselas y la consulta a OpenStreetMap fuera de Madrid, con `fetch` simulado; durante la ruta: brújula `heading`, salirse y llegar `nav`, pantalla encendida `wakelock`; la mejor hora para salir `when`; la zona horaria de la ruta `zone`). Hooks: `src/hooks/*.test.tsx`. `engine.integration.test.ts` prueba el motor entero con un barrio de mentira.
- Script de datos: la lógica está en `scripts/datos-lib.mjs` y se prueba en `scripts/datos-lib.test.mjs`. `datos-madrid.mjs` solo descarga y escribe.
- Interfaz (jsdom, con `// @vitest-environment jsdom` al principio del archivo): `src/components/*.test.tsx` y `src/App.test.tsx`. El mapa y el worker se sustituyen por versiones simples.
- Estructura de la interfaz: `App.tsx` solo une piezas. La lógica con estado está en `src/hooks/` (`useMyLocation` ubicación, `useRoute` ruta y otras horas, `useDepartureTime` hora de salida, `useNavigation` durante la ruta, `useStoredState` lo que se recuerda, `usePageState` «Cómo funciona», tema y avisos). Lo que enseña el panel sale de `sheetState()` en `Sheet.tsx`, una función sin efectos que se prueba sola.
- Los errores se guardan como código (`no-route`, `too-far`…) y se traducen al mostrarlos con `errorText()` de `i18n.ts`.
- `src/test/setup.ts`: Node 26 tapa el `localStorage` de jsdom; por eso se usa uno en memoria.
- Zona horaria: las horas son las del sitio de la ruta (`src/lib/zone.ts`, ver `docs/decisiones.md`), nunca las del móvil. No uses `getHours`, `getMonth`, `new Date(texto)` ni `toLocale…` sin `timeZone` para horas que ve el usuario. `deviceIn(zona)` de `src/test/deviceZone.ts` pone el «móvil» en otra zona (Nueva York, Tokio) para probarlo; los tests de horas usan instantes con desfase explícito (`+02:00`) para pasar igual en GitHub Actions (UTC).

## Commits

Identidad de git: "Jerónimo Tostado" <187495925+Jerotsv@users.noreply.github.com>. Mensajes de commit en español.

## Proyectos del autor (todos en GitHub, cuenta Jerotsv)

Cada repositorio tiene su propio `CLAUDE.md` con sus decisiones; léelo antes de tocar nada.

- `Jerotsv/Jerotsv.github.io`: el portfolio y el CV en PDF (https://jerotsv.github.io).
- `Jerotsv/sombra`: rutas a pie por la sombra (https://jerotsv.github.io/sombra). Primer proyecto destacado.
- `Jerotsv/toma-a-toma`: medicación familiar compartida, con Supabase y avisos en el móvil (https://jerotsv.github.io/toma-a-toma). Segundo proyecto destacado.

Normas comunes: el autor habla español y tiene perfil UX/UI (explica en lenguaje claro y en español, propón opciones antes de algo grande); cada cambio va con sus tests y CI no publica si fallan; nunca datos personales (teléfono, dirección) ni claves secretas en el código o en el chat.
