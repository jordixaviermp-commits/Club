# Reels sponsors 2027 — Club Ciclista Monzón

10 reels verticales (1080×1920, 13 s, 30 fps, H.264) en `videos/`, con su portada (`*-portada.jpg`).
Textos para publicar (caption + hashtags): `captions.md`.

Estructura de cada reel: portada con el nombre del sponsor (3 s) → 3 datos de su actividad (6 s) → «Gracias por seguir apoyando nuestro proyecto deportivo en 2027» + su @ y contacto (3,6 s).
El contenido sale de las webs oficiales de cada sponsor y de resultados públicos de su Instagram/Facebook. Instagram no se pudo leer entero (pide sesión).

## Para regenerar o cambiar textos
`python3 reels-sponsors-2027/generar.py` (todos) o `... generar.py logicinca` (uno). Los textos están en la lista `REELS` del script.
Las fotos de fondo son las de `fotos/<clave>/*.jpg` (se pueden sustituir). Si dejas el logo de un sponsor en `reels-sponsors-2027/logos/<clave>.png` (claves: hinaco, huescalamagia, pratsadvocats, logicinca, pedalstore, fuentesrossello, talleresblanco, altoaragon, alumbra), el script lo pone en una tarjeta blanca en la portada.

## Pendiente de revisar por la dirección
- **Fotos de fondo** (en `fotos/<clave>/`, sacadas de las webs de cada negocio con Playwright): Hinaco, Huesca La Magia (foto de prensa de la DPH con personas), Logicinca, Fuentes & Rosselló, Altoaragón (trabajadores de la tienda) y Alumbra. Talleres Blanco solo tiene un banner de Dacia, muy poco nítido. **Prats Advocats, Pedal Store y el reel del club no llevan foto** (Prats solo publica retratos de su equipo; Pedal Store solo lleva su logo (en `logos/`; su web solo tiene fotos de producto)): pásame fotos o logos y los añado.
- Conviene que cada negocio dé el visto bueno a sus fotos antes de publicar.
- Los reels no llevan logos.
- Sin música: añádela en Instagram al publicar.
- «Tu Reto» (Huesca La Magia): cifras de la edición presentada el 24/11/2025; confirmar si siguen igual en 2027.
- `@hinacoccmonzon` parece una cuenta del propio equipo, no un sponsor externo: el reel 04 es un «gracias a todos los sponsors».
- Pedal Store: el usuario público es `@pedal_store_` (una sola «r»). Su web es pedalstore.es (tiendas en Barbastro y Logroño); el teléfono del reel (974 31 26 18) es el de su bio de Instagram.
- Talleres Blanco: las fotos del reel son las dos capturas del Instagram de Renault Monzón que pasó la dirección (en la segunda salen cuatro personas posando; confirmar que pueden aparecer).
- Instagram: Firecrawl lee texto de perfiles y publicaciones, pero no devuelve sus imágenes. Para usar fotos de Instagram hay que pasarlas como captura o archivo.
- Talleres Blanco aparece como «Talleres ELANCO» en la captura por estar cortada; su nombre real es Talleres Blanco.
