---
name: marca-cc-monzon
description: Identidad de marca del Club Ciclista Monzón. Úsala SIEMPRE que crees o cambies algo visible o escrito del club - pantallas y CSS de la app, iconos, cabeceras, gráficos, cartelería, redes, avisos, mensajes y textos de la interfaz - para que salga con la voz, los colores y el motivo propios del club y no con un estilo genérico de app.
---

# Marca · Club Ciclista Monzón

## Esencia
Somos aficionados que compiten en serio. Cercanos y de casa, sin postureo ni corporativismo. El tono es el de un grupo de amigos que se exige en la carretera y se ríe en el café de después.

Test rápido de cualquier cosa nueva: ¿podría ser de cualquier otro club o de cualquier app de deporte? Si es que sí, falta carácter.

## Voz (castellano)
- **Tuteo siempre.** Frases cortas, verbo primero, cero relleno.
- **Cercano y claro.** Habla como un compañero de club, no como una administración. Nada de «Estimado socio», «Proceda a…» ni «Su solicitud ha sido registrada».
- **Competitivo sin épica vacía.** Se puede decir «a por ello» o «buena salida». No se usan frases de póster motivacional.
- **Vocabulario del pelotón** cuando encaja y sin forzarlo: rodar, tirar, grupeta, rueda, puerto, salida, meta, podio, avituallamiento, cuadrilla.
- **Errores y avisos: dices qué pasó y qué hacer**, sin culpar. Ejemplo: «Falta el archivo. Elige uno y vuelve a subir.» y no «Error: operación no válida».
- Emojis: casi nunca. Como mucho uno por mensaje, y solo en celebraciones (podio, victoria).
- Escribe «Monzón» siempre con tilde en textos. El logo lo lleva en minúsculas sin tilde y no se toca.

| Evitar | Preferir |
|---|---|
| Su inscripción ha sido tramitada correctamente | Ya estás apuntado. Nos vemos en la salida |
| No se han encontrado resultados | Aún no hay resultados de esta carrera |
| Error al guardar | No se ha podido guardar. Prueba otra vez |

## Color
Fuente única de verdad: las variables de `css/app.css`. No inventes tonos nuevos en un componente; usa o añade una variable.

| Rol | Claro | Oscuro | Origen |
|---|---|---|---|
| Azul pizarra (`--accent`) | `#284556` | `#2cc6f2` | Fondo del escudo |
| Cian (`--brand-cyan`) | `#00a9d6` | `#2cc6f2` | Escudo y bici |
| Cielo (nuevo, `--cielo`) | `#a9cbe3` aprox. | `#17475f` | Tela del maillot |
| Niebla (nuevo, `--niebla`) | `#e4eef5` aprox. | `#15303d` | Blanco azulado del maillot |

[Probable] Los dos tonos «Cielo» y «Niebla» están tomados a ojo de capturas del configurador del maillot, que se ven oscurecidas. Confirma el valor exacto en la ficha de Gobik antes de fijarlos.

Reglas:
- Pizarra y cian son los protagonistas. Cielo y niebla son el segundo plano: fondos de cabecera, tarjetas destacadas, portadas.
- **No uses colores de patrocinadores como acento de marca.** El rojo del logo de Hinaco, por ejemplo, no es del club.
- El rojo queda reservado para error (`--bad`). Verde y ámbar, solo para estado.
- Contraste mínimo AA (4.5:1 en texto). Comprueba claro y oscuro.

## Motivo propio: «la tela»
Lo que hace único al club es el maillot: una acuarela de nubes azul cielo sobre una trama de puntos de malla. Ese es nuestro motivo visual, y ninguna otra app lo tiene. Úsalo con moderación, nunca debajo de texto largo.

```css
.tela {
  background-color: var(--niebla);
  background-image:
    radial-gradient(ellipse at 20% 25%, rgba(255,255,255,.75), transparent 55%),
    radial-gradient(ellipse at 80% 75%, rgba(40,69,86,.16), transparent 60%),
    radial-gradient(rgba(40,69,86,.18) 1px, transparent 1.3px);
  background-size: auto, auto, 6px 6px;
}
```
Dónde sí: portadas (`.mem-cover`, `.hero`), cabecera de la pantalla de inicio, podios, tarjeta de resumen anual, estados vacíos, cartelería y fondos de redes.
Dónde no: formularios, tablas, listas largas, botones.

Segundo motivo: la **silueta del castillo de Monzón** del escudo. Sirve de marca de agua o de separador en estados vacíos y en la pantalla de carga. Vectorízalo desde el escudo original, no desde el PNG.

## Logo
- Escudo circular (`icons/logo.png`). Siempre circular, con el aro blanco en cabeceras oscuras (ya está en `header.top .logo`).
- No lo estires, no lo recoloques, no le añadas sombras ni efectos.
- Deja libre un margen igual a la altura de la «m» del texto.
- Mínimo 30 px en pantalla. Por debajo, no lo muestres.
- Pendiente: pedir el escudo en SVG para versión en oscuro y para impresión.

## Tipografía
- Cuerpo: **Inter** (ya está local en `css/fonts/`).
- Titulares con carácter: Inter 800, tracking ajustado (`letter-spacing: -.01em`), en minúsculas como el logo o en mayúsculas solo para etiquetas cortas. Cifras grandes con `tnum`.
- No añadas otra familia sin guardar el archivo en `css/fonts/` con su licencia: la app funciona sin conexión.

## Patrocinadores
Los logos de patrocinadores van en su sitio (maillot, sección de patrocinadores) y se muestran siempre tal cual los entrega cada marca. No los recolorees. No pueden condicionar la paleta ni el estilo de la app.

## Lista antes de dar algo por terminado
1. ¿Suena a un compañero del club o a un formulario del ayuntamiento?
2. ¿Usa solo variables de color existentes (o una nueva declarada en `:root` y en el tema oscuro)?
3. ¿Hay al menos un elemento propio (tela, castillo, escudo) en las pantallas de bienvenida o de celebración?
4. ¿Se ve bien en claro, en oscuro y en móvil estrecho (320 px)?
5. ¿El logo se ha respetado?
