# Estadísticas de Instagram en la app

Hay **dos vías** que alimentan `ig_snapshots`:

1. **Captura automática diaria** (tarea programada de Claude «Instagram: captura de estadísticas», 23:37 hora de Madrid): guarda cada día
   las cifras en las filas `day`, `media`, `story`, `account` y `audience`. Es la que llena la pestaña **Diario** y el semáforo de «última actualización».
   Hasta diciembre de 2026 leía de **Windsor.ai** (prueba gratuita); el sustituto es la **API directa de Instagram** (ver más abajo).
2. **Modo manual** (periodos): la dirección manda a Claude una captura de Instagram → Insights y Claude **vuelca los números**
   como una fila `period` en `ig_snapshots`; la app los suma y los pinta (Redes → Instagram → Periodos). Sirve para lo que la API no da
   (espectadores únicos del periodo, altas y bajas, visitas al perfil).

SQL necesario (una vez): `supabase/cambios/2026-11-15-instagram-periodos.sql` (admite el tipo `period` en `ig_save`).

## Fila `period` (la escribe Claude con `ig_save`, desde una sesión del entorno «Club»)

`kind` = `period`, `key` = `AAAA-MM-DD_AAAA-MM-DD` (desde_hasta, ambos incluidos), `data` (solo los campos que salgan en la captura; **nada de nombres de usuario**):

| Campo | Qué es |
|---|---|
| `views` | reproducciones del periodo |
| `viewers` | espectadores (personas distintas; **no se suma** entre periodos) |
| `interactions`, `likes`, `comments`, `shares`, `saves`, `profile_visits`, `link_taps` | interacciones |
| `net_follows`, `follows`, `unfollows` | seguidores netos / altas / bajas |
| `v_story`, `v_feed`, `v_reel` | reproducciones por tipo de contenido (historias, publicaciones, reels) |
| `views_f_pct` | % de reproducciones de seguidores |
| `posts` | lista `{t: título, d: AAAA-MM-DD, v, l, c, s, k}` de contenido destacado |
| `gender`, `ages`, `cities`, `countries` | audiencia en **%** (`{M: 56, F: 17}`, `{"35-44": 31}`, `{"Monzón, Aragón": 25}`, `{ES: 98}`) |
| `approx` | lista de campos redondeados en la captura («6,9 mil» → `6900`) |
| `note` | observación (por ejemplo «captura cortada: faltan interacciones») |

Al repetir un periodo se fusionan los campos (se puede completar con otra captura del mismo periodo). Para quitar uno, el botón 🗑️ de la app.

---

## Captura y publicación con la API directa de Meta (sustituye a Windsor, gratis)

Dos scripts, solo biblioteca estándar de Python (pruebas en `tests/py/`):

- `scripts/instagram_captura.py`: estadísticas. Escribe **las mismas filas** que la app ya lee.
- `scripts/instagram_publicar.py`: publica una **historia** (o un post con `--post`) a partir de una imagen con URL pública `https://`.

Usan la Graph API de Facebook (`graph.facebook.com`, v27.0) con un **token de la Página** «Hinaco - Club Ciclista Monzón», que da acceso a su
cuenta de Instagram (`17841403987707094`). No llevan claves: el proxy del entorno de Claude añade la cabecera `Authorization: Bearer`
(credencial guardada con el formulario seguro) y la de Supabase (`x-ig-token`).

```
python3 -I scripts/instagram_captura.py                  # últimos 4 días + huecos recientes + publicaciones de 30 días + historias vivas + audiencia
python3 -I scripts/instagram_captura.py --dry-run --out /tmp/ig.json --days 7   # prueba: no guarda nada
python3 -I scripts/instagram_publicar.py https://…/historia.jpg                 # publica una historia
python3 -I scripts/instagram_publicar.py https://…/historia.jpg --solo-preparar # prueba: Meta valida la imagen, NO publica
python3 -I scripts/instagram_publicar.py https://…/foto.jpg --post --texto "…"  # post del feed (crónicas)
```
Captura: termina con `ESTADÍSTICAS GUARDADAS: ok`; salida `0` bien · `3` guardado con avisos · `2` token caducado/inválido · `1` error.
Publicación: una línea JSON `{"ok": true, "media_id": "…"}`; salida `0` bien · `2` token o permiso · `1` otro error (imagen, red…).

Comprobado el 9/12/2026: el día 6/12 da exactamente las mismas cifras que Windsor, y Meta aceptó una historia de prueba con `--solo-preparar`.

### Por qué así (y no con el portfolio)

La cuenta de Instagram y la Página están en el portfolio «Zona Sport - CC.Monzón», que tiene una **restricción de publicidad** («actividad inusual»)
que impide añadir o compartir activos. Por eso fallaba la configuración de tipo **token de usuario del sistema** (exige portfolio). La que funciona es
una configuración de **token de usuario**: el acceso se hereda del perfil de Facebook de Jordi («Mi Ar»), que administra la Página, sin pasar por ningún portfolio.

- App de Meta: **CC Monzón** (`1174784441609469`), en modo desarrollo. Administradores: el perfil del club «Hinacoclub Ciclistamonzon» y «Mi Ar».
- Configuración buena: **«Token usuario club»** (`2256075281997513`), en *Inicio de sesión con Facebook para empresas → Ajustes*.
  Permisos: `pages_show_list`, `pages_read_engagement`, `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights`.
- La configuración antigua `1182717904691618` (token de sistema) no sirve mientras dure la restricción; no borrarla.
- No borrar el perfil «Hinacoclub Ciclistamonzon»: es quien creó la app.

### Qué cambia frente a Windsor

| Campo | Con la API directa |
|---|---|
| `day`: `views reach interactions engaged likes comments shares saves reposts replies taps views_f/nf reach_f/nf` | igual (una consulta por día natural de Madrid) |
| `day.follows` (seguidores nuevos del día) | `follower_count`; necesita 100+ seguidores. El día en curso no lo trae hasta que acaba |
| `day.unfollows` | **no se captura** (`follows_and_unfollows` no comprobada; antes tampoco era fiable) |
| `media` | igual; `engagement` = `total_interactions` de Meta (puede no coincidir con el `media_engagement` de Windsor) |
| `media` de reels | `reel_avg_watch_ms`, `reel_total_watch_ms`, `reel_skip_rate` (la app aún no los usa); sin `visits` ni `activity` |
| `story` | igual; Meta no da cifras si la historia tiene menos de 5 espectadores (se omite la fila) |
| `audience` | `follower_demographics`, periodo «este mes» (30 días), top 45 por desglose |
| Histórico | las cifras diarias se pueden pedir hacia atrás con `--days`; las historias siguen siendo solo 24 h |

Al repetir una fecha, `ig_save` actualiza los campos recibidos y conserva los que Meta haya omitido.

### Recuperación de días pendientes

La captura normal consulta los últimos cuatro días, incluido hoy, en horario de Madrid.
También comprueba en `health_report()` qué días faltan o están incompletos. Pide a Meta hasta siete fechas adicionales por ejecución
dentro de los últimos 28 días, empezando por las más recientes. Solo incorpora los valores que devuelve Meta.
Las cifras de cuenta y audiencia se guardan en la fecha real de consulta. No se asignan las cifras de hoy a fechas anteriores.
Si falla el informe, la captura conserva la ventana habitual y avisa. Con `--days N` se usa el intervalo explícito.
Una prueba con `--dry-run` no consulta el informe ni escribe en la base.

### Comprobar la vigencia del acceso

Los [60 días de Meta](https://developers.facebook.com/docs/facebook-login/guides/access-tokens/get-long-lived/) corresponden
al identificador de usuario ampliado. El identificador de Página obtenido a partir de él puede no tener fecha de caducidad.
La retirada de permisos o un cambio de rol pueden invalidar el acceso. El aviso por antigüedad de 45 días es preventivo.
Antes de sustituir la credencial, comprobar en el [depurador de Meta](https://developers.facebook.com/tools/debug/accesstoken/)
el tipo **Página**, el estado válido, la aplicación, la caducidad y, por separado, la fecha de acceso a los datos.
Mantener la comprobación de funcionamiento aunque la caducidad figure como «Nunca».

Si hace falta volver a autorizar el acceso, usar el perfil administrador que ya tiene acceso a la página.

1. En el [explorador de Graph](https://developers.facebook.com/tools/explorer/) elegir **CC Monzón**, **Token de usuario** y la configuración **Token usuario club**. Confirmar los permisos indicados arriba.
2. En la información del token de usuario, abrir la herramienta de identificadores y pulsar **Ampliar token de acceso**.
3. En el explorador, usar el identificador de usuario ampliado en su campo específico y hacer una consulta GET a `me/accounts?fields=name,instagram_business_account,access_token`. No incluir credenciales en la URL del navegador.
4. Elegir la Página del club y comprobar que el identificador de Instagram coincide con el de la cuenta del club. Comprobar la credencial de Página en el depurador. No pegarla en chats, archivos ni registros.
5. Validar la lectura de estadísticas y los permisos de publicación antes de sustituir la credencial de Página en el formulario seguro del entorno para `graph.facebook.com` (Bearer). Verificar después con `instagram_captura.py --dry-run` y una captura normal.

La tarea «Vigilancia semanal: token de Instagram» y los recordatorios se administran fuera de este repositorio.
Solo ajustar las alertas por antigüedad una vez verificada la vigencia de la credencial realmente guardada.

### Texto de las tareas programadas

Los scripts se descargan de la rama `main` de este repositorio (público) con `curl` desde `raw.githubusercontent.com`. No apuntar nunca las tareas a una rama temporal (`ccr-*`): si se borra, la captura y las publicaciones dejan de funcionar sin avisar.

Estadísticas (diaria):
```
Eres quien guarda las estadísticas de Instagram del Club Ciclista Monzón en la base de datos privada del club. Responde en castellano. No inventes ningún dato. No escribas ni muestres ninguna clave.
1. mkdir -p /tmp/ig/scripts /tmp/ig/js && B=https://raw.githubusercontent.com/jordixaviermp-commits/Club/main && curl -fsSL "$B/scripts/instagram_captura.py" -o /tmp/ig/scripts/instagram_captura.py && curl -fsSL "$B/js/config.js" -o /tmp/ig/js/config.js
2. python3 -I /tmp/ig/scripts/instagram_captura.py   (el HTTPS pasa por un proxy que añade solo las cabeceras secretas: NO las añadas tú ni las busques)
3. Código 0: termina con «ESTADÍSTICAS GUARDADAS: ok». 3: guardó, pero repite los avisos. 2: «ERROR: revisar validez de la credencial de Página y acceso a los datos (docs/instagram-captura.md)» y para. Otro: repite el error; si es de red o 5xx, espera 60 s y reintenta UNA vez.
4. Resumen final con las líneas que imprime el script. No hagas nada más.
```

Historias: en el paso de publicar, en lugar de la acción `create_story` de Windsor:
```
python3 -I /tmp/ig/scripts/instagram_publicar.py <URL pública de la imagen>
→ guarda el "media_id" de la línea JSON. Salida 2 = revisar credencial y permisos (avisar y no reintentar); 1 = espera 60 s y reintenta UNA vez.
```

Crónicas (cada 2 horas de 9 a 23): publica las que la dirección aprueba con «📤 Aprobar y publicar» (en la base, status «lista») (ver `scripts/instagram_cronicas.py` y
`supabase/cambios/2026-12-19-cronica-auto-instagram.sql`). Las fotos se suben un momento a la rama `claude/cronicas-instagram`
(sin historial; se vacía al publicar), porque Meta solo publica desde una URL pública. Prueba sin publicar: `--dry-run`.
```
python3 -I /tmp/ig/scripts/instagram_cronicas.py --repo <clon de Club>
```


---

## Anexo: captura con Windsor (método anterior)


Windsor solo da los **últimos 30 días** de la cuenta, y las **historias solo 24 horas**. Por eso una tarea automática
guarda cada día una foto de las cifras en la base de datos (tabla privada `ig_snapshots`, solo la lee la dirección).

## Qué se guarda (una fila por `kind` + `key`, el campo `data` es JSON; se quitan los valores vacíos)

| kind | key | data |
|---|---|---|
| `day` | `AAAA-MM-DD` | `views, reach, follows, taps, interactions, engaged, likes, comments, shares, saves, replies, views_f, views_nf, reach_f, reach_nf, unfollows` |
| `media` | id de la publicación | `ts, type, product, link, title, views, reach, likes, comments, saves, shares, visits, follows, engagement, activity` (+ `reel_*` si hay reels) |
| `story` | id de la historia | `ts, views, reach, replies, shares, interactions, taps_fwd, taps_back, exits, swipe_fwd` |
| `account` | `AAAA-MM-DD` | `followers, following, media` |
| `audience` | `AAAA-MM-DD` | `gender_age {"F.25-34": n…}, country {"ES": n…}, city {"Monzón, Aragón": n…}` |

No se guarda nada personal: ni nombres de usuario ni el texto de los comentarios, solo los números y el **título** de cada publicación (primera línea de su texto, máx. 90 caracteres).

## Campos de Windsor que funcionan con esta cuenta (conexión «Instagram Login»)

- Cuenta: `username followers_count follows_count media_count`.
- Día: `date views reach_1d follower_count_1d profile_links_taps total_interactions accounts_engaged likes comments shares saves reposts replies`
  y, aparte, `date views_followers views_non_followers reach_followers reach_non_followers follows_and_unfollows`.
- Publicación: `media_id timestamp media_type media_product_type media_permalink media_caption media_views media_reach media_like_count media_comments_count media_saved media_shares media_engagement media_profile_visits media_follows media_profile_activity` y, para reels, `media_reel_avg_watch_time media_reel_skip_rate media_reel_total_watch_time media_reel_total_interactions`.
- Historia: `story_id story_timestamp story_views story_reach story_replies story_shares story_interactions story_taps_forward story_taps_back story_exits story_swipe_forward`.
- Audiencia: `audience_gender_age_name/size`, `audience_country_name/size`, `city` + `audience_city_size`.
- **No usar** `media_reposts` ni `media_total_like_count` / `media_total_comments_count` (esta conexión no los devuelve), ni los campos marcados «Deprecated».

## Cómo guarda la tarea (sin claves en el código)

`POST https://<proyecto>.supabase.co/rest/v1/rpc/ig_save` con el cuerpo `{"p_rows": [ {"kind":…, "key":…, "data":{…}}, … ]}`, la cabecera
`apikey` / `Authorization: Bearer` con la clave pública de `js/config.js` y la cabecera `x-ig-token`, que **añade sola la credencial guardada en
el entorno de Claude** (la tarea nunca ve su valor). Sin el token correcto, la función rechaza el guardado. Máximo 600 filas por llamada.
Al repetir una fila se **fusionan** los campos (no se pisa con vacíos).

## Puesta en marcha

1. Ejecutar en Supabase `supabase/cambios/2026-11-14-instagram.sql` (Copy raw file, pegar, Run). Al final sale el **token**: copiarlo.
2. Dárselo a Claude con el formulario seguro de credenciales (cabecera `x-ig-token`, host del proyecto Supabase). No pegarlo en el chat.
3. Claude crea la tarea diaria y hace una primera captura de los últimos 30 días.
4. La pestaña de la app (Redes → Instagram) lee `ig_snapshots`.

## Qué enseña la pestaña de Instagram frente a la app (Insights)

| Insights de Instagram | En la app del club | Cómo |
|---|---|---|
| **Resumen**: visualizaciones, gráfico por día, interacciones, seguidores | ✅ | `day` + `account` |
| Visualizaciones de seguidores / no seguidores | ✅ | `day` |
| Visualizaciones por tipo de contenido (historias, publicaciones, reels) | ⚠️ parcial | publicaciones y reels desde `media`; historias solo desde que se capturan |
| Seguidores netos del periodo (altas − bajas) | ❌ por ahora | Windsor no da las bajas de forma fiable; solo se guarda el nº de seguidores de cada día |
| Espectadores únicos del periodo (cuentas distintas en 30 días) | ❌ | la API solo da el alcance de cada día, que no se puede sumar |
| **Contenido**: publicaciones, historias, reels | ✅ | `media` y `story` |
| Mejores publicaciones por cada métrica, tipo, día y franja horaria | ✅ | calculado |
| **Audiencia**: género, edad, ciudades, países | ✅ | `audience` |
| «Horas más activas» de los seguidores | ❌ | Instagram no lo ofrece por la API |
| Visitas al perfil, clics en la web | ❌ | Instagram los ha retirado de la API (solo «toques en enlaces») |

Lo que no se pueda obtener por la API solo puede apuntarse a mano mirando Insights en el móvil.

## Límites de Windsor (prueba gratuita) y alternativa

- Solo da los últimos **30 días**: lo anterior a la primera captura (15/10/2026) no se puede recuperar con la prueba.
- La captura debe ejecutarse **al menos una vez a la semana** (mejor a diario) para no perder días ni historias.
- Alternativa sin Windsor: la API directa de Instagram, descrita arriba (ver «Comprobar la vigencia del acceso»).
