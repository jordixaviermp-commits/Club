# Vigilancia diaria de la app

Una tarea programada de Claude, **«Vigilancia diaria de la app del club»**, revisa cada mañana a las **10:47 (hora de Madrid)**
que todo funciona y **avisa al móvil** (notificación de la app de Claude) solo si encuentra algo. Si todo va bien, termina con una línea
«✅ Todo en orden» y no molesta. No arregla nada: solo avisa.

Se ejecuta a las 10:47 para ir **después** de la historia de Instagram de las 10:17.

## Qué mira

Lo primero son las **tres tareas automáticas**: estadísticas de Instagram, crónicas e historias. Un día de estadísticas que falte
descuadra el resumen de fin de año. La captura nocturna repasa los últimos cuatro días y vuelve a pedir hasta siete días pendientes de los últimos 28.
Si el hueco sigue abierto, comprobar la ejecución y los permisos de Meta. Para una recuperación manual, usar `instagram_captura.py --days N` incluyendo hoy en el cómputo (ver `docs/instagram-captura.md`).


| Qué | De dónde | Gravedad |
|---|---|---|
| Base de datos despierta y la credencial de las tareas vale | `health_report()` responde | 🔴 |
| Clave de Claude (crónicas con IA): existe, es válida, tiene **saldo** y el modelo sigue vivo | `health_ai_ping()` manda una petición de 1 token (menos de una milésima de céntimo) y `health_report()` lee la respuesta | 🔴 |
| Crónicas que la IA no pudo corregir (con el motivo: sin saldo, clave, saturación…) o que se quedaron colgadas | `chronicle_posts` | 🔴 |
| Crónicas aprobadas («lista») que llevan más de 4 h sin salir en Instagram | `chronicle_posts` | 🔴 |
| Crónicas enviadas hace más de 7 días sin revisar | `chronicle_posts` | 🟡 |
| Historia «previa» de cada carrera de mañana con inscritos: consta como publicada | `historias/registro.json` (rama `claude/historias-instagram`) | 🔴 |
| **Estadísticas de Instagram completas para el resumen de fin de año:** el último día guardado es ayer y no falta ningún día desde el primero | `ig_snapshots` (sección `instagram` del informe) | 🔴 |
| Días guardados a medias (sin reproducciones o alcance) y seguidores/audiencia sin actualizar | `ig_snapshots` | 🟡 |
| Token de Instagram (Meta) responde | `graph.facebook.com` | 🔴 |
| Tareas programadas de Claude (historias, crónicas, estadísticas…): la última ejecución acabó bien y su resumen no trae «ERROR» ni «FALLIDA» | `list_triggers` + `list_events` | 🔴 |
| Tareas internas de la base (pg_cron) sin fallos ni apagadas | `cron.job_run_details` | 🔴 |
| GitHub Actions (pruebas, publicación de la web, calendarios, mantener Supabase despierto) | API pública de GitHub | 🔴 web y Supabase · 🟡 el resto |
| **Resultados sospechosos** al apuntar una carrera: tiempo de menos de 15 min (horas puestas como minutos), más de 12 h en carrera de un día, general mejor que la categoría, abandono con puesto, puesto > 500, carrera con fecha futura, sin categoría, dos carreras el mismo día | `results` + `races` | 🟡 |
| Correcciones que piden los corredores sin responder | `correction_requests` | 🟡 |

**Lo que no puede mirar:** la web publicada (`github.io`) no es accesible desde las tareas de Claude; se da por buena si el despliegue de
GitHub Pages acabó bien. El saldo de la API de Claude no tiene una consulta directa: se comprueba con la petición de 1 token
(si no hay saldo, Anthropic la rechaza con «credit balance is too low»).

## SQL (ya aplicado el 10/12/2026)

`supabase/cambios/2026-12-30-vigilancia.sql` y `2026-12-31-vigilancia-instagram.sql` (sección `instagram`): `health_report()` y `health_ai_ping()`. Solo funcionan con la cabecera secreta `x-ig-token`
(la misma de las tareas de Instagram, la pone el proxy de Claude); sin ella, nadie ve nada.

## Avisos ya conocidos

Para que no repita cada día algo que ya sabes y no quieres tocar, pide a Claude que lo añada a la lista
«AVISOS CONOCIDOS» del texto de la tarea (con `update_trigger`). Cuando lo arregles, pide que lo quite.

## Cambiar la hora o apagarla

Pídeselo a Claude: «cambia la vigilancia a las 9» o «apaga la vigilancia diaria» (es la tarea programada «Vigilancia diaria de la app del club»).
