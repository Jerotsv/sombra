# Datos

`scripts/datos-madrid.mjs` descarga las fuentes en `data-raw/` y escribe teselas JSON en `public/data/madrid/`. Ninguna de las dos carpetas se sube al repositorio. GitHub Actions las genera en cada publicación y una vez al mes.

## Fuentes

| Fuente | Qué aporta | Licencia y atribución |
| --- | --- | --- |
| [Catastro INSPIRE, Buildings](https://www.catastro.hacienda.gob.es/webinspire/index.html), municipio 28900 (Madrid) | Huella de cada parte de edificio y número de plantas sobre rasante | Uso libre con atribución: «© Dirección General del Catastro» |
| [Arbolado en parques y zonas verdes de Madrid](https://datos.madrid.es/) (dataset 300761) | Posición, altura y perímetro del tronco de unos 785.000 árboles | CC BY 4.0: «Fuente: Ayuntamiento de Madrid – datos.madrid.es» |
| [OpenStreetMap](https://www.openstreetmap.org/copyright), extracto de Geofabrik para la Comunidad de Madrid | Calles y caminos peatonales | ODbL: «© colaboradores de OpenStreetMap» |
| [OpenFreeMap](https://openfreemap.org) | Mapa base (teselas vectoriales) | © OpenMapTiles, datos de OpenStreetMap |
| [Photon](https://photon.komoot.io) | Búsqueda de direcciones (en tiempo real) | Datos de OpenStreetMap |
| [Nominatim](https://nominatim.org) | Búsqueda de respaldo si Photon tarda más de 2,5 s, y dirección de «Mi ubicación» | Datos de OpenStreetMap |

Fuera de Madrid (beta), las calles, los edificios, los árboles y las fuentes se piden al momento a [Overpass](https://overpass-api.de) (OpenStreetMap, ODbL). La altura de cada edificio sale de `height` o `building:levels`; si no hay, se estima con la mediana de los de alrededor. La app lo indica con «Datos estimados (beta)».

Las fuentes de agua potable de Madrid (`amenity=drinking_water`) salen del mismo extracto de OpenStreetMap que las calles y van en las teselas (campo `f`).

## Transformaciones

- **Edificios:** solo el anillo exterior de cada parte con al menos una planta y 6 m² de superficie. Altura = plantas × 3 m + 1 m (cubierta). Se pasan de ETRS89 / UTM 30N (EPSG:25830) a WGS84.
- **Árboles:** solo los de 2 m o más. Altura limitada a 40 m. El radio de copa se estima como la media entre el 28 % de la altura y 0,6 m + perímetro/60 cm, entre 1 y 9 m.
- **Calles:** vías `highway` transitables a pie (sin `foot=no` ni acceso privado), agrupadas en cuatro tipos según su anchura. Se miran ambas aceras a 0, 4,5, 6 u 8 m del eje.

## Formato de las teselas

Las teselas miden 0,005° × 0,005° (unos 420 × 555 m). Cada archivo `i_j.json` cubre la longitud `i × 0,005` y la latitud `j × 0,005`. Las coordenadas son enteros en millonésimas de grado relativas a esa esquina.

```json
{
  "b": [[altura_dm, x0, y0, x1, y1, ...]],
  "t": [[x, y, altura_dm, radio_copa_dm]],
  "w": [[tipo, x0, y0, x1, y1, ...]],
  "f": [[x, y]]
}
```

`b`: edificios (altura en decímetros y contorno). `t`: árboles (altura y radio de copa en decímetros). `w`: calles (tipo: 0 senda, 1 calle normal, 2 calle ancha, 3 avenida). `f`: fuentes de agua potable. `w` y `f` pueden faltar si la tesela no tiene.

`index.json` lista las teselas disponibles y la fecha de actualización. En diciembre de 2026 había 4397 teselas, unos 86 MB en total.

## Comprobaciones

Antes de escribir las teselas, el script comprueba que cada fuente llega completa: si hay menos de la mitad de los edificios, árboles, calles o fuentes habituales, o faltan columnas en el CSV del arbolado, se para y GitHub Actions no publica (la web sigue con los datos anteriores). Las descargas se reintentan tres veces y se escriben en un archivo `.part` que solo se renombra al terminar.
