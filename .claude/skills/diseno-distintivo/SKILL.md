---
name: diseno-distintivo
description: Método para diseñar pantallas, componentes, cartelería y gráficos del Club Ciclista Monzón con carácter propio y no con el aspecto genérico de plantilla. Úsala SIEMPRE que se pida diseñar, rediseñar, mejorar el aspecto o crear una vista nueva (portada, tarjeta, podio, calendario, ficha, resumen, cartel, post). Se combina con la skill marca-cc-monzon, que aporta voz, color y motivos.
---

# Diseño distintivo

Lo genérico sale solo si empiezas a escribir CSS sin una idea. Este método obliga a tener la idea antes del código. Lee antes `marca-cc-monzon`: ahí están los colores, la voz y los motivos (la tela, el castillo).

## 1. Antes de tocar nada: un concepto
Escribe en 3 líneas, antes de cualquier código:
1. **Qué momento humano es esta pantalla** (no «un listado», sino «el domingo por la noche mirando quién ha quedado en el podio»).
2. **Qué objeto del ciclismo la representa.** Elige uno y úsalo de verdad como estructura, no como adorno.
3. **La única cosa que se recordará.** Un elemento grande y reconocible.

Objetos del mundo del ciclismo para tirar de ellos:
- **Dorsal:** número grande, alfiletes en las esquinas, papel con textura. Sirve para inscripciones y para identificar al corredor.
- **Perfil de altimetría:** la silueta del puerto como forma de fondo o de gráfico. Sirve para carreras y rutas.
- **Roadbook / hoja de ruta:** columnas de km, desnivel y puntos de paso. Sirve para detalle de carrera.
- **Clasificación / pizarra de tiempos:** filas con cifras tabulares y huecos de tiempo, como en una meta.
- **Cinta de manillar, pegatina de bidón, etiqueta del maillot:** formatos pequeños y con carácter para insignias y estados.
- **Mapa y trazo GPX:** la línea de la ruta como elemento gráfico.
- **Maillot:** la tela y su trama de puntos (ver marca).

## 2. Lo que delata una plantilla (evítalo salvo razón escrita)
- Tarjetas blancas con la misma esquina redondeada y sombra suave repetidas en toda la pantalla.
- Cabecera centrada con título, subtítulo y botón, seguida de tres tarjetas iguales.
- Degradado morado-azul, efecto cristal y círculos difuminados de fondo.
- Iconos de emoji o de librería puestos delante de cada título.
- Un solo peso y tamaño de letra para casi todo, con jerarquía que solo cambia el gris.
- Todo alineado al centro, con el mismo espaciado en cada bloque.
- Botones de acción con la misma forma de píldora en todas partes.
- Etiquetas «badge» de colores pastel por todos lados.

[Seguro] Cada una de estas cosas por separado es válida. Lo que genera el aspecto «igual a todo» es acumularlas sin una idea que las ordene.

## 3. Recursos para romper el patrón
- **Escala dramática.** Un número, un dorsal o una posición muy grande (4 a 8 veces el texto base) y el resto pequeño. Contraste de tamaño antes que contraste de color.
- **Composición asimétrica.** Alinea a un borde, deja un lado vacío con intención, desplaza o sobresale un elemento fuera de su caja. Una rejilla rota en un punto es mejor que cinco rejillas perfectas.
- **Densidad variable.** Una zona muy aireada junto a otra apretada y técnica (tipo tabla de tiempos).
- **Formas con significado.** Cortes diagonales de la inclinación de un puerto, silueta de montaña o de castillo, esquinas de dorsal con muescas. Evita el «radio 14 px a todo».
- **Tipografía con jerarquía real.** Pesos extremos (400 frente a 800), mayúsculas pequeñas con tracking para etiquetas, cifras tabulares para tiempos y posiciones.
- **Color con disciplina.** Un dominante, un acento y mucho neutro. El acento aparece pocas veces y siempre con significado.
- **Textura donde cuenta.** La tela del maillot en portadas y podios. Fuera de ahí, superficies limpias.
- **Detalle de oficio.** Líneas finas tipo plano técnico, numeración de etapas con ceros a la izquierda (01, 02), marcas de km en los bordes. Un detalle así dice «lo hizo alguien del club».
- **Movimiento con propósito.** Una entrada escalonada al cargar o un trazo que se dibuja (la ruta) vale más que diez microanimaciones. Respeta `prefers-reduced-motion`.

## 4. Proceso
1. **Mira lo que ya hay** en `css/app.css` y reutiliza variables y componentes. No rehagas todo el estilo de golpe: aplica el diseño a la pantalla pedida.
2. **Plantea 2 o 3 conceptos distintos** en una línea cada uno y recomienda uno. Si el usuario no elige, sigue con el recomendado.
3. **Prueba del cambio de club:** si pones otro nombre y otro escudo y la pantalla sigue valiendo, es genérica. Rehazla.
4. **Construye** con HTML y CSS sin dependencias nuevas (la app es estática y funciona sin conexión).
5. **Verifica con captura real**, no a ojo: Playwright con Chromium, ancho 390 px y 320 px, claro y oscuro. Revisa que no se corte nada, que el contraste sea AA y que los toques midan al menos 44 px.
6. **Revisa la voz:** los textos de la pantalla siguen el tono de `marca-cc-monzon`.

## 5. Límites del proyecto
- Sin paso de compilación ni librerías nuevas. Las fuentes nuevas solo si se guardan en `css/fonts/` con su licencia.
- Móvil primero (se instala como app) y tema oscuro siempre.
- Accesibilidad: contraste AA, no depender solo del color, foco visible.
- Si una idea vistosa rompe el uso real (lectura rápida de resultados, inscribirse con una mano), gana el uso. La originalidad no puede costar utilidad.
