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

- Lógica (Node): `src/lib/*.test.ts` (sol, sombras, ruta, geometría, carga de teselas y la consulta a OpenStreetMap fuera de Madrid, con `fetch` simulado; durante la ruta: brújula `heading`, salirse y llegar `nav`, pantalla encendida `wakelock`; la mejor hora para salir `when`). `engine.integration.test.ts` prueba el motor entero con un barrio de mentira.
- Script de datos: la lógica está en `scripts/datos-lib.mjs` y se prueba en `scripts/datos-lib.test.mjs`. `datos-madrid.mjs` solo descarga y escribe.
- Interfaz (jsdom, con `// @vitest-environment jsdom` al principio del archivo): `src/components/*.test.tsx` y `src/App.test.tsx`. El mapa y el worker se sustituyen por versiones simples.
- `src/test/setup.ts`: Node 26 tapa el `localStorage` de jsdom; por eso se usa uno en memoria.

## Commits

Identidad de git: "Jerónimo Tostado" <187495925+Jerotsv@users.noreply.github.com>. Mensajes de commit en español.
