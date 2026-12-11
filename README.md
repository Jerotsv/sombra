# Sombra · rutas a pie por la sombra

**[jerotsv.github.io/sombra](https://jerotsv.github.io/sombra/)**

Sombra calcula el camino a pie con más sombra entre dos puntos, para la fecha y la hora que elijas. Funciona en el móvil como app (PWA), en español e inglés.

- **Tres modos:** Más corta, Equilibrada y Máxima sombra. Nunca alarga el camino más de un 30 %.
- **Comparación siempre visible:** qué parte de la ruta va a la sombra frente a la más corta.
- **Cobertura:** el municipio de Madrid completo, con edificios del Catastro y el arbolado municipal. El resto de España, en beta, con edificios y árboles de OpenStreetMap.
- **¿A qué hora salgo?:** te dice si saliendo más tarde irás más a la sombra, con la sombra de cada media hora.
- **Fuentes de agua:** marcadas en el mapa, con cuántas hay cerca de la ruta.
- **Navegación:** el mapa gira hacia donde miras, avisa si te sales de la ruta (y recalcula), te dice cuándo has llegado y mantiene la pantalla encendida.
- **Vista 3D** opcional de los edificios.
- **Sin servidor:** todo se calcula en el navegador. Tu ubicación no se guarda; solo se envía, redondeada a unos 11 m, a Nominatim para saber la dirección de «Mi ubicación».

## Cómo funciona

1. Con la fecha, la hora y el lugar se calcula la posición del sol ([SunCalc](https://github.com/mourner/suncalc)).
2. Cada edificio proyecta su sombra según su altura (plantas × 3 m) y cada árbol, la de su copa. Las sombras se pintan en una cuadrícula de 2 m.
3. Cada tramo de calle se revisa a ambos lados (se puede cambiar de acera) y se anota qué parte va a la sombra.
4. Un A* sobre el grafo de calles busca el camino que menos penaliza el sol, dentro del límite de +30 %.

El cálculo va en un Web Worker para no bloquear la interfaz. La explicación completa, con limitaciones y privacidad, está en la propia app, en **Cómo funciona**.

## Tecnología

| Parte | Herramienta |
| --- | --- |
| Interfaz | React, TypeScript, Tailwind CSS v4, Vite |
| Mapa | MapLibre GL con teselas de OpenFreeMap |
| App instalable | vite-plugin-pwa |
| Búsqueda de lugares | Photon (komoot), con Nominatim de respaldo |
| Datos y publicación | GitHub Actions y GitHub Pages |

## Desarrollo

```bash
npm install
npm run data   # descarga las fuentes y genera public/data/madrid (unos 20 s y 300 MB de descarga)
npm run dev
npm test       # tests de lógica, datos e interfaz (Vitest + Testing Library)
npm run check  # tipos, revisión del código (ESLint) y tests: lo mismo que GitHub Actions antes de publicar
```

Los datos no se guardan en el repositorio: GitHub Actions los genera en cada publicación y el día 1 de cada mes ([publicar.yml](.github/workflows/publicar.yml)). Las fuentes y sus licencias están en [DATA.md](DATA.md). Las decisiones del proyecto están en [docs/decisiones.md](docs/decisiones.md).

## Licencia

Código bajo licencia [MIT](LICENSE). Los datos mantienen sus propias licencias (ver [DATA.md](DATA.md)).

Diseño y desarrollo: [Jerónimo Tostado](https://jerotsv.github.io).
