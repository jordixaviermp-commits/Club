# Reels sponsors 2027 — Club Ciclista Monzón

11 reels verticales (10 de agradecimiento a sponsors + 1 llamada a nuevos sponsors para 2028) (1080×1920, 30 fps, H.264, 9,6–14 s) en `videos/`, con su portada (`*-portada.jpg`).
Textos para publicar (caption + hashtags): `captions.md`.

Cada reel tiene **su propio diseño** (paleta, tipografía, estructura y ritmo) para que, publicados seguidos, no parezcan el mismo vídeo:
01 Hinaco: póster granate con contador «+20 años» y foto a pantalla completa · 02 Huesca La Magia: postal turística a pantalla completa (lago, valle, nieve, cañón), tríptico de postales con pueblos y castillos, premios World Travel Awards y FITUR, y «España · Europa · el mundo» · 03 Prats: burdeos y oro, marco clásico, retratos de su equipo (de su propia web) y áreas en etiquetas · 04 Club: azul con burbujas y una tarjeta con el logo de cada sponsor (sacados de `img/cierre-patrocinadores.mp4`) · 05 Logicinca: industrial, negro/amarillo con cinta de peligro y paneles numerados · 06 Pedal Store: negro y lima con plato de bici, fotos reales de su tienda de Barbastro (tienda, taller, exposición) en postales torcidas y golpes rápidos · 07 Fuentes & Rosselló: tonos suaves, fotos flotantes y ritmo lento · 08 Talleres Blanco: amarillo Renault con cortes en diagonal y contador «60 años» · 09 Altoaragón: crema y verde, fotos en círculos y «+100 años» · 10 Alumbra: degradado naranja-morado con rayos de sol y anillos de 25 paneles / 10 años.
11 Súmate en 2028: marino con acento dorado; cifras 2026 del club (27 corredores, 32 carreras en 7 provincias, 52 podios; +11.000 reproducciones en Instagram en 30 días; 6 de cada 10 de la audiencia con 35–54 años), qué gana una marca, cuadrícula con los 9 logos y un hueco «TU LOGO», y llamada a escribir por mensaje directo.
Los 10 primeros terminan con «Gracias por seguir apoyando nuestro proyecto deportivo en 2027» + su @ y contacto.
El contenido sale de las webs oficiales de cada sponsor y de resultados públicos de su Instagram/Facebook. Instagram no se pudo leer entero (pide sesión).

## Para regenerar o cambiar textos
`python3 reels-sponsors-2027/generar.py` (todos) o `... generar.py logicinca` (uno). Los textos están en `datos.py` (lista `REELS`); los diseños, en `generar.py` (una función `b_<clave>` por reel). Vista previa de fotogramas: `generar.py logicinca --muestra 1,4,8`.
Las fotos de fondo son las de `fotos/<clave>/*.jpg` (se pueden sustituir). Si dejas el logo de un sponsor en `reels-sponsors-2027/logos/<clave>.png` (claves: hinaco, huescalamagia, pratsadvocats, logicinca, pedalstore, fuentesrossello, talleresblanco, altoaragon, alumbra), el script lo pone en una tarjeta blanca en la portada.

## Pendiente de revisar por la dirección
- **Fotos** (en `fotos/<clave>/`, de las webs de cada negocio con Playwright): Hinaco, Huesca La Magia (foto de prensa de la DPH con personas), Logicinca, Fuentes & Rosselló, Altoaragón (trabajadores de la tienda), Alumbra y Prats Advocats (equipo y retratos publicados en su propia web). Talleres Blanco usa capturas de su Instagram. Pedal Store: logo y 3 fotos de su tienda de Barbastro (taller y exposición) tomadas de su ficha en la Asociación de Empresarios de Guara (guara.org). El reel del club no lleva fotos.
- Conviene que cada negocio dé el visto bueno a sus fotos antes de publicar.
- Logos en `logos/`: se usan en el reel 04 (cuadrícula) y en el resto de reels (cabecera o cierre; en Hinaco y Prats sustituyen al texto del nombre). Salen del vídeo de patrocinadores del club (`img/cierre-patrocinadores.mp4`, con el fondo azul quitado); Fuentes & Rosselló y Logicinca, de sus webs (el de Logicinca es su icono con el nombre añadido debajo). Si tenéis los originales en alta (PNG/SVG), sustituidlos en esa carpeta y regenerad.
- Sin música: añádela en Instagram al publicar.
- Huesca La Magia es la marca turística de la Diputación (no una marcha ciclista). Fotos de su web oficial (huescalamagia.es); premios según nota de prensa de la DPH de 01/10/2026 (World Travel Awards: «el pasado año», es decir 2025). Algunas fotos llevan marca de agua «HUESCA»; la del castillo se recorta.
- La cuenta de Instagram del club es `@hinacoclubciclistamonzon` (comprobada, 948 seguidores). El `@hinacoccmonzon` de la lista inicial no existe; ya está corregido.
- Reel 11: las cifras salen de la base de datos del club (corredores, carreras y podios de 2026) y de las estadísticas de Instagram a 30 días (captura del 14/11/2026, redondeadas). Revisadlas y actualizadlas antes de publicar; «52 podios» cuenta todos los podios registrados (carrera suelta, general y campeonato).
- Pedal Store: el usuario público es `@pedal_store_` (una sola «r»). Su web es pedalstore.es (tiendas en Barbastro y Logroño); el teléfono del reel (974 31 26 18) es el de su bio de Instagram.
- Talleres Blanco: las fotos del reel son las dos capturas del Instagram de Renault Monzón que pasó la dirección (en la segunda salen cuatro personas posando; confirmar que pueden aparecer).
- Instagram: Firecrawl lee texto de perfiles y publicaciones, pero no devuelve sus imágenes. Para usar fotos de Instagram hay que pasarlas como captura o archivo.
- Talleres Blanco aparece como «Talleres ELANCO» en la captura por estar cortada; su nombre real es Talleres Blanco.
