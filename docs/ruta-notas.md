# Notas de la app «Roadbook» (carpeta `ruta/`)

Para empezar una sesión nueva sin releer la conversación anterior.

## Qué es
App estática, sin servidor, para planificar una salida en bici: se sube un .gpx/.fit y calcula hora de paso, viento, tiempo, luz, subidas, muros, avituallamiento, ficha y chuleta para compartir, y exporta un .gpx con avisos para el Garmin. Vive en `ruta/` y se publica con GitHub Pages desde `main`.

## Archivos
- `ruta/app.js`: interfaz y estado (`S`). Plantillas en cadenas, eventos con `data-act` y delegación. Guarda por ruta en `localStorage`.
- `ruta/logic.js`: funciones puras (se prueban con `node`): subidas con categoría, muros, mejor hora y mejor día, plan de comida (`fuelPlan`), enlace del plan (`encodePlan`/`decodePlan`), comparar con lo real (`compareRide`), exportar GPX.
- `timeline`, `findClimbs` y los lectores de GPX/FIT viven en `ruta/lib/track.js` (`logic.js` solo los reexporta), copia de `shared/track.js`, que usa `pacing/` y debe quedar intacto salvo cambios aditivos (ver «Es independiente del club»).
- `ruta/card.js` (ficha PNG), `ruta/chuleta.js` (imagen estrecha de puertos y comida), `ruta/ruta.css`, `ruta/ejemplo.gpx` (ruta inventada para probar), `ruta/vendor/` (Leaflet).
- Pruebas: `tests/ruta.test.mjs`, `tests/ruta-robustez.test.mjs`, `tests/pacing.test.mjs`.

## Servicios externos (todos gratuitos y pueden fallar)
Open-Meteo (tiempo y altitud del terreno), Overpass/OpenStreetMap (fuentes, nombres de puertos, superficie; 3 servidores con reintento) y teselas de OpenStreetMap. **Desde el sandbox de Claude están bloqueados**: se prueban con respuestas simuladas.

## Cómo probar
- `node --test tests/*.test.mjs` (todas deben pasar).
- En el navegador: `python3 -m http.server 8765` desde la raíz, y Playwright (ya instalado) contra `http://localhost:8765/ruta/`, interceptando Open-Meteo, Overpass y las teselas.

## Cómo se publica
1. Trabajar en la rama de la sesión. Antes de publicar: `git fetch` y fusionar `main` (otra sesión toca los mismos archivos).
2. Al terminar, resumir y preguntar **«¿Lo publico?»**. Solo se publica si el usuario dice que sí.
3. PR y fusión con la API REST: `gh api repos/jordixaviermp-commits/Club/pulls -f title=… -f head=… -f base=main -F body=@archivo` y `gh api -X PUT …/pulls/N/merge -f merge_method=merge` (`gh pr` no funciona aquí).
4. Después: `git fetch && git merge --ff-only origin/main && git push`.
5. Commits con las líneas de atribución que pide la sesión. Nunca reescribir el historial ni forzar el push.
6. `sw.js` (versión de caché `CACHE = 'monzon-v…'`, que sube la otra sesión) no lista los archivos de `ruta/` en su `SHELL`, así que al tocar solo `ruta/` no hace falta subirla (ver «Instalarla como app propia»: no tiene SW propio). Si algún día se añade `ruta/` a esa lista, habrá que subirla en cada cambio.

## Es independiente del club
Roadbook **no depende de nada fuera de `ruta/`** y no nombra al club (lo comprueba `tests/ruta-pwa.test.mjs`). Se puede copiar la carpeta entera a otro repositorio o dominio y funciona igual.
- Estilo propio: `ruta/css/tokens.css` (colores, tipografía del sistema, radios; claro y oscuro: grafito + violeta `#5b3df5`), `css/base.css` (reinicio, formularios, botones, diálogos), `ruta.css` (pantallas) y `css/estilo.css` (aspecto de tarjetas). Para cambiar el aspecto, empezar por `tokens.css`.
- `ruta/lib/track.js` es una **copia** de `shared/track.js` (que sigue usando `pacing/`); una prueba exige que sean idénticas. Si se cambia la física o los lectores, cambiar `shared/track.js` y volver a copiarlo.
- La marca se dibuja en el lienzo (`ruta/brand.js`) para la ficha y la chuleta: sin imágenes externas. El icono está en `ruta/icons/` (`mark.svg`, `icon-*.png`, `apple-touch.png`, `maskable-512.png`).
- `ruta/config.js`: `PACING_URL` en `null` oculta los botones que llevan a Pacing. Para el repositorio de origen se puede poner `'../pacing/'`.
- El club sigue enlazando a `ruta/` (y a `ruta/?fecha=AAAA-MM-DD`) desde `js/app.js`; esos textos no se tocan.
- Claves de `localStorage`: las de siempre (`ruta-*`) y el tema `roadbook-theme`. Comparten origen con el resto de GitHub Pages de la cuenta, pero no chocan con nada.

## Instalarla como app propia
- `ruta/manifest.webmanifest` (`id`, `scope` y `start_url` «./» = `/Club/ruta/`, nombre «Roadbook»). Es una app distinta de la del club, que sigue con su manifest de la raíz.
- **Sin service worker propio, a propósito:** la ruta necesita conexión para la previsión, y el `sw.js` de la raíz borra en `activate` toda caché que no se llame `monzon-vNNN`, así que un SW propio con otra caché se vaciaría solo. No se promete uso sin conexión. Si algún día se publica en su propio dominio, se puede añadir uno.
- Botón «Instalar» en la pantalla inicial (`installRow`, `installApp` en `app.js`): usa `beforeinstallprompt` si el navegador lo da; si no, pasos para Chrome o Safari y «Copiar el enlace». Se oculta en modo standalone.
- Pruebas: `tests/ruta-pwa.test.mjs`.

## Decisiones y trampas
- **Strava aparcado a petición del usuario:** se construyó y se revirtió. Strava solo deja conectar a la cuenta de quien registra la app hasta que la revisan. No rehacerlo salvo que se pida.
- **.gpx con horas de paso:** se escriben con fecha del 1 de enero de 2020, porque Garmin Connect rechaza horas futuras. Solo cuenta el tiempo entre puntos.
- **Altitud:** la del archivo (por defecto) o la del terreno (Copernicus vía Open-Meteo, 90 m, no ve puentes ni túneles). Los avisos de muro solo se calculan con la del archivo y poco ruido.
- **Subidas:** detección a dos escalas (puertos y repechos) sobre altitud limpiada; categoría por longitud × pendiente media. Los nombres vienen de OpenStreetMap y se pueden cambiar a mano.
- **Entradas ajenas** (enlaces #p=, archivos subidos): se validan y acotan; nunca confiar en ellas.
- **Trabajo con el usuario:** responder en español, sin elogios de relleno, con [Seguro]/[Probable]/[Especulando]. Consultar al asesor antes de cambiar archivos y antes de dar algo por terminado (ver `CLAUDE.md`).
- **Avituallamientos de la carrera:** son waypoints de tipo `oficial` (`S.wps`) con `water` (rellenar bidones) y `food` (`no` | `mio` | `suyo`). Vienen de los `<wpt>` del .gpx que parecen avituallamientos (`stationsFromWpts`) o de km escritos a mano (`parseKmList`). `fuelPlan` recibe `stations`: `stationTomas` mueve o añade una toma allí y quita las vecinas; con `suyo` la toma es `AVIT_FOOD` (no sale de la despensa ni de la lista para llevar). El relleno entra en `drinkObj`. El tiempo parado no se suma a las horas de paso. `parseGPX` devuelve `wpts`.
- **Poblaciones en el perfil:** `townsAlong` y `placeTowns`, de la misma consulta de Overpass que las fuentes (caché `ruta-osm3`, ahora con ciudades y habitantes).
