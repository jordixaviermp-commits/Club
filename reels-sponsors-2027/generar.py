#!/usr/bin/env python3
"""Genera los reels (1080x1920, 13 s) de los sponsors del Club Ciclista Monzón para 2027.

Uso:
    python3 reels-sponsors-2027/generar.py            # todos
    python3 reels-sponsors-2027/generar.py logicinca  # solo uno (por clave)

Si existe reels-sponsors-2027/logos/<clave>.png (fondo transparente o blanco),
se pone en una tarjeta blanca en la portada y en el cierre del reel.
Salida: reels-sponsors-2027/videos/<NN>-<clave>.mp4 y captions.md
Necesita: Pillow, numpy, ffmpeg y la fuente Inter (/usr/share/fonts/opentype/inter).
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parent
W, H, FPS = 1080, 1920, 30
DUR = 13.0
NFR = int(DUR * FPS)
FUENTES = Path("/usr/share/fonts/opentype/inter")

NAVY = (8, 30, 66)
AZUL = (14, 84, 160)
CIELO = (92, 181, 255)
ORO = (255, 211, 122)
BLANCO = (255, 255, 255)

# --------------------------------------------------------------------------
# Contenido de cada reel. Todos los datos salen de las webs oficiales o de los
# resultados públicos de Instagram/Facebook de cada sponsor (ver README.md).
# --------------------------------------------------------------------------
REELS = [
    dict(
        clave="hinaco", nombre="HINACO", etiqueta="Constructora · Inmobiliaria",
        handle="@hinacoinmobiliaria", contacto="hinaco.es", acento=(150, 20, 28),
        hechos=[
            "Más de 20 años siendo referente de la construcción en Huesca",
            "Constructora y promotora: fiabilidad, pericia técnica y plazos cumplidos",
            "Obra nueva en Monzón, Huesca y Lleida",
        ],
        caption="🏠 @hinacoinmobiliaria sigue con nosotros en 2027.\n\nMás de 20 años construyendo en Huesca y promoviendo obra nueva en Monzón, Huesca y Lleida. Gracias por seguir apostando por nuestro proyecto deportivo. 💙🚴",
    ),
    dict(
        clave="huescalamagia", nombre="HUESCA LA MAGIA", etiqueta="Tu Provincia · Diputación de Huesca",
        handle="@huescalamagia", contacto="dphuesca.es", acento=(196, 150, 40),
        hechos=[
            "Tu Reto: 8 rutas cicloturistas por las comarcas del Alto Aragón",
            "1.000 km y casi 14.000 m de desnivel positivo en el programa",
            "Quebrantahuesos, La Magia del Grial… Huesca, destino ciclista",
        ],
        caption="🏞️ @huescalamagia sigue con nosotros en 2027.\n\nLa provincia de Huesca es un escenario único para la bici: rutas, montaña y territorio. Gracias por apoyar el ciclismo de base y nuestro proyecto deportivo. 💙🚴",
        nota="Cifras de «Tu Reto» tomadas de la edición presentada por la DPH el 24/11/2025; revisar si cambian en 2027.",
    ),
    dict(
        clave="pratsadvocats", nombre="PRATS ADVOCATS", etiqueta="Despacho de abogados",
        handle="@pratsadvocats", contacto="pratsadvocats.com", acento=(134, 36, 100),
        hechos=[
            "Tráfico, familia, laboral, penal, civil, mercantil y administrativo",
            "Divorcios, herencias, impagados y accidentes de tráfico",
            "Defensa de sus clientes en toda España",
        ],
        caption="⚖️ @pratsadvocats sigue con nosotros en 2027.\n\nUn despacho que defiende a sus clientes en toda España y que sigue defendiendo también nuestros colores. Gracias por vuestro apoyo al proyecto deportivo. 💙🚴",
    ),
    dict(
        clave="club", nombre="GRACIAS, SPONSORS", etiqueta="Hinaco · Club Ciclista Monzón",
        handle="@hinacoccmonzon", contacto="clubciclistamonzon.com", acento=(14, 84, 160),
        hechos=[
            "Hinaco · Huesca La Magia · Prats Advocats",
            "Logicinca · Pedal Store · Fuentes & Rosselló",
            "Talleres Blanco · Altoaragón · Alumbra Energía",
        ],
        titulo_hechos="Siguen con nosotros", nombre_cierre="A TODOS LOS SPONSORS",
        caption="🚲 Seguimos juntos en 2027.\n\nGracias a @hinacoinmobiliaria @huescalamagia @pratsadvocats @logicinca @pedal_store_ @clinicafuentesyrossellomanacor @renaultmonzon @superaltoaragon @alumbraenergia por seguir apoyando nuestro proyecto deportivo. Sin vosotros no habría equipo. 💙",
    ),
    dict(
        clave="logicinca", nombre="LOGICINCA", etiqueta="Logística integral · Monzón",
        handle="@logicinca", contacto="logicinca.com · 679 47 58 14", acento=(30, 90, 168),
        hechos=[
            "Almacenamiento de todo tipo de materiales",
            "Picking, packaging y logística inversa",
            "Expediciones a demanda y sin horarios de carga y descarga",
        ],
        caption="🚛 @logicinca sigue con nosotros en 2027.\n\nLogística integral en el polígono La Armentera de Monzón: almacenaje, picking, packaging y expediciones a demanda. Gracias por rodar con nosotros. 💙🚴",
    ),
    dict(
        clave="pedalstore", nombre="PEDAL STORE", etiqueta="Tienda de bicicletas · Barbastro y Logroño",
        handle="@pedal_store_", contacto="pedalstore.es · 974 31 26 18", acento=(70, 70, 76),
        hechos=[
            "Tienda de bicicletas en Barbastro y Logroño",
            "Taller especializado y asesoramiento real",
            "Orbea, Scott, Amflow, Crussis… MTB, carretera, gravel y eléctricas",
        ],
        caption="🔧 @pedal_store_ sigue con nosotros en 2027.\n\nTienda de bicicletas en Barbastro y Logroño con taller especializado y marcas como Orbea, Scott, Amflow o Crussis. Gracias por seguir al pie del cañón con nuestro proyecto deportivo. 💙🚴",
    ),
    dict(
        clave="fuentesrossello", nombre="FUENTES & ROSSELLÓ", etiqueta="Clínica dental · Manacor y Monzón",
        handle="@clinicafuentesyrossellomanacor", contacto="clinicafuentesrossello.com · 974 401 754", acento=(30, 140, 150),
        hechos=[
            "Cuidamos de tu salud y estética dental",
            "Una clínica hecha para que te sientas como en casa",
            "Última tecnología, sin necesidad de desplazarte",
        ],
        caption="🦷 @clinicafuentesyrossellomanacor sigue con nosotros en 2027.\n\nSalud y estética dental en Manacor y Monzón, con la última tecnología y trato cercano. Gracias por apoyar nuestro proyecto deportivo. 💙🚴",
    ),
    dict(
        clave="talleresblanco", nombre="TALLERES BLANCO", etiqueta="Renault · Dacia · 60 años en Monzón",
        handle="@renaultmonzon", contacto="renaultmonzon.com · 974 401 496", acento=(236, 190, 30),
        hechos=[
            "Concesionario oficial Renault y Dacia",
            "Celebran en 2026 su 60 aniversario en Monzón",
            "Taller, recambios y ocasión en toda la provincia de Huesca",
        ],
        caption="🚗 @renaultmonzon sigue con nosotros en 2027.\n\nServicio oficial Renault y Dacia en Monzón (60 años en 2026): taller, recambios y ocasión. Gracias por acompañar a nuestro equipo en cada kilómetro. 💙🚴",
    ),
    dict(
        clave="altoaragon", nombre="SUPERMERCADOS ALTOARAGÓN", etiqueta="Los supermercados que cuidan de ti",
        handle="@superaltoaragon", contacto="superaltoaragon.es", acento=(60, 130, 60),
        hechos=[
            "Producto fresco, de calidad y de cerca",
            "Más de 100 años alimentando a Huesca",
            "Cuídate y come bien: ¿qué comer después de entrenar?",
        ],
        caption="🛒 @superaltoaragon sigue con nosotros en 2027.\n\nProducto fresco, de calidad y #decerca desde hace más de 100 años. Gracias por llenar nuestros bidones… y nuestras despensas. 💙🚴",
    ),
    dict(
        clave="alumbra", nombre="ALUMBRA ENERGÍA", etiqueta="Luz 100 % verde · Autoconsumo solar",
        handle="@alumbraenergia", contacto="alumbraenergia.es · 900 908 885", acento=(224, 96, 34),
        hechos=[
            "Placas solares llave en mano: instalación y mantenimiento",
            "Garantías: 10 años en inversores y 25 años en paneles",
            "Parque solar El Cascabel: 3,07 MWp en Monzón",
        ],
        caption="⚡ @alumbraenergia sigue con nosotros en 2027.\n\nAutoconsumo solar y luz 100 % renovable, también aquí en Monzón. Gracias por darnos energía para seguir pedaleando. 💙🚴",
    ),
]

# --------------------------------------------------------------------------
# Utilidades de dibujo
# --------------------------------------------------------------------------
_cache_fuentes = {}


def fuente(peso, tam):
    k = (peso, tam)
    if k not in _cache_fuentes:
        _cache_fuentes[k] = ImageFont.truetype(str(FUENTES / f"InterDisplay-{peso}.otf"), tam)
    return _cache_fuentes[k]


def ease_out(t):
    t = max(0.0, min(1.0, t))
    return 1 - (1 - t) ** 3


def ease_back(t):
    t = max(0.0, min(1.0, t))
    c = 1.70158
    return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2


def envolver(texto, f, ancho):
    palabras, lineas, act = texto.split(), [], ""
    for p in palabras:
        prueba = (act + " " + p).strip()
        if f.getlength(prueba) <= ancho or not act:
            act = prueba
        else:
            lineas.append(act)
            act = p
    if act:
        lineas.append(act)
    return lineas


def ajustar(texto, peso, tam_max, ancho, max_lineas, tam_min=40):
    """Mayor tamaño de fuente en el que el texto cabe en max_lineas."""
    for tam in range(tam_max, tam_min - 1, -4):
        f = fuente(peso, tam)
        lin = envolver(texto, f, ancho)
        if len(lin) <= max_lineas and all(f.getlength(l) <= ancho for l in lin):
            return f, lin
    f = fuente(peso, tam_min)
    return f, envolver(texto, f, ancho)


def capa_texto(lineas, f, color, ancho, centrado=True, interlineado=1.12, sombra=True):
    alto_l = int(f.size * interlineado)
    img = Image.new("RGBA", (ancho, alto_l * len(lineas) + 20), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for i, l in enumerate(lineas):
        x = (ancho - f.getlength(l)) / 2 if centrado else 0
        y = i * alto_l + 6
        if sombra:
            d.text((x + 3, y + 5), l, font=f, fill=(0, 10, 30, 110))
        d.text((x, y), l, font=f, fill=color + (255,))
    return img


def pegar(base, capa, x, y, alfa=1.0, escala=1.0):
    if alfa <= 0.01:
        return
    if escala != 1.0:
        nw, nh = max(1, int(capa.width * escala)), max(1, int(capa.height * escala))
        capa = capa.resize((nw, nh), Image.BILINEAR)
        x += (int(capa.width / escala) - nw) // 2
        y += (int(capa.height / escala) - nh) // 2
    a = capa.getchannel("A")
    if alfa < 1.0:
        a = a.point(lambda p: int(p * alfa))
    base.paste(capa.convert("RGB"), (int(x), int(y)), a)


def pastilla(texto, f, fondo, color, pad_x=44, pad_y=22):
    w = int(f.getlength(texto)) + pad_x * 2
    h = f.size + pad_y * 2
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, w - 1, h - 1), radius=h // 2, fill=fondo + (255,))
    d.text((pad_x, pad_y - 4), texto, font=f, fill=color + (255,))
    return img


def logo_club(diam):
    p = RAIZ / "icons" / "logo.png"
    base = Image.new("RGBA", (diam, diam), (0, 0, 0, 0))
    d = ImageDraw.Draw(base)
    d.ellipse((0, 0, diam - 1, diam - 1), fill=BLANCO + (255,))
    if p.exists():
        lg = Image.open(p).convert("RGBA")
        lado = int(diam * 0.86)
        lg = lg.resize((lado, lado), Image.LANCZOS)
        base.alpha_composite(lg, ((diam - lado) // 2, (diam - lado) // 2))
    return base


def tarjeta_logo(clave, ancho=760, alto=300):
    p = AQUI / "logos" / f"{clave}.png"
    if not p.exists():
        return None
    img = Image.new("RGBA", (ancho, alto), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, ancho - 1, alto - 1), radius=40, fill=BLANCO + (255,))
    lg = Image.open(p).convert("RGBA")
    lg.thumbnail((ancho - 80, alto - 60), Image.LANCZOS)
    img.alpha_composite(lg, ((ancho - lg.width) // 2, (alto - lg.height) // 2))
    return img


def tarjeta_foto(clave, ancho=840, alto=560):
    """Foto encuadrada (sin recortar a vertical) con esquinas redondeadas: fotos/<clave>/tarjeta.jpg."""
    p = AQUI / "fotos" / clave / "tarjeta.jpg"
    if not p.exists():
        return None
    im = Image.open(p).convert("RGB")
    k = max(ancho / im.width, alto / im.height)
    im = im.resize((int(im.width * k + 1), int(im.height * k + 1)), Image.LANCZOS)
    x, y = (im.width - ancho) // 2, (im.height - alto) // 2
    im = im.crop((x, y, x + ancho, y + alto))
    out = Image.new("RGBA", (ancho + 16, alto + 16), (0, 0, 0, 0))
    d = ImageDraw.Draw(out)
    d.rounded_rectangle((0, 0, ancho + 15, alto + 15), radius=44, fill=BLANCO + (255,))
    m = Image.new("L", (ancho, alto), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, ancho - 1, alto - 1), radius=36, fill=255)
    out.paste(im, (8, 8), m)
    return out


def cargar_fotos(clave):
    """Fotos de fotos/<clave>/*.jpg ajustadas (cover) a un lienzo algo mayor que el reel."""
    out = []
    for p in sorted(q for q in (AQUI / "fotos" / clave).glob("*.jpg") if q.stem != "tarjeta"):
        im = Image.open(p).convert("RGB")
        k = max(W / im.width, H / im.height)
        if k > 3.0:  # fuente de poca resolución: se suaviza para que no se vean píxeles
            im = im.filter(ImageFilter.GaussianBlur(radius=min(10, 1.2 * k)))
        k *= 1.0
        im = im.resize((max(W, int(im.width * k + 1)), max(H, int(im.height * k + 1))), Image.LANCZOS)
        out.append(im)
    return out


def marco_foto(im, t, i):
    z = 1.0 + 0.10 * min(1.0, t / DUR)
    cw, ch = W / z, H / z
    sobra_x = im.width - cw
    desp = (0.5 + 0.18 * (t / DUR - 0.5) * (1 if i % 2 == 0 else -1))
    x0, y0 = sobra_x * desp, (im.height - ch) / 2
    return im.resize((W, H), Image.BILINEAR, box=(x0, y0, x0 + cw, y0 + ch))


_NAVY_IMG = Image.new("RGB", (W, H), NAVY)


def con_fotos(f, fotos, t):
    if t < T1:
        pesos = [1, 0, 0]
    elif t < T2:
        pesos = [max(0.0, 1 - (t - T1) / 0.4), min(1.0, (t - T1) / 0.4), 0]
    else:
        pesos = [0, max(0.0, 1 - (t - T2) / 0.4), min(1.0, (t - T2) / 0.4)]
    for i, w in enumerate(pesos):
        if w <= 0:
            continue
        ft = Image.blend(marco_foto(fotos[i % len(fotos)], t, i), _NAVY_IMG, 0.50)
        f = Image.blend(f, ft, 0.95 * w)
    return f


def fondo_animado():
    """Gradiente azul + franjas diagonales periódicas (se desplazan para dar movimiento)."""
    P = 360
    yy, xx = np.mgrid[0 : H + P, 0:W].astype(np.float32)
    t = np.clip(yy / (H + P), 0, 1)[..., None]
    a, b = np.array(NAVY, np.float32), np.array(AZUL, np.float32)
    g = a * (1 - t) + b * t
    fase = ((xx + yy) % P) / P
    franja = (fase < 0.16).astype(np.float32)[..., None]
    g = g * (1 - 0.10 * franja) + np.array(CIELO, np.float32) * 0.10 * franja
    return Image.fromarray(g.astype(np.uint8), "RGB"), P


# --------------------------------------------------------------------------
# Construcción de un reel
# --------------------------------------------------------------------------
def preparar(r):
    ac = r["acento"]
    ac_txt = ac if sum(ac) > 150 else tuple(min(255, c + 90) for c in ac)
    C = {}
    # --- Escena 1: portada
    C["pill"] = pastilla("SPONSORS 2027", fuente("ExtraBold", 44), ORO, NAVY)
    C["logo_club"] = logo_club(300)
    f, lin = ajustar(r["nombre"], "Black", 150, 940, 1 if (AQUI / "fotos" / r["clave"] / "tarjeta.jpg").exists() else 2, 60)
    C["nombre"] = capa_texto(lin, f, BLANCO, 960)
    f, lin = ajustar(r["etiqueta"], "SemiBold", 62, 900, 2, 38)
    C["etiqueta"] = capa_texto(lin, f, ORO, 960)
    f, lin = ajustar("SIGUE CON NOSOTROS EN 2027", "ExtraBold", 88, 940, 2, 50)
    C["sigue"] = capa_texto(lin, f, BLANCO, 1000)
    C["tarjeta_logo"] = tarjeta_logo(r["clave"])
    C["tarjeta_foto"] = tarjeta_foto(r["clave"])
    # --- Escena 2: hechos
    titulo = r.get("titulo_hechos", r["nombre"])
    f, lin = ajustar(titulo, "ExtraBold", 78, 920, 2, 44)
    C["cab"] = capa_texto(lin, f, BLANCO, 960)
    tarjetas = []
    for i, h in enumerate(r["hechos"], 1):
        f, lin = ajustar(h, "Bold", 58, 720, 3, 38)
        alto = max(250, int(f.size * 1.18) * len(lin) + 90)
        t = Image.new("RGBA", (960, alto), (0, 0, 0, 0))
        d = ImageDraw.Draw(t)
        d.rounded_rectangle((0, 0, 959, alto - 1), radius=36, fill=(255, 255, 255, 245))
        d.rounded_rectangle((0, 0, 40, alto - 1), radius=20, fill=ac + (255,))
        d.rectangle((24, 0, 40, alto - 1), fill=ac + (255,))
        # número
        d.ellipse((72, alto // 2 - 48, 168, alto // 2 + 48), fill=ac + (255,))
        fn = fuente("Black", 52)
        num = str(i)
        d.text((120 - fn.getlength(num) / 2, alto // 2 - 38), num, font=fn, fill=BLANCO if sum(ac) < 520 else NAVY)
        ft = fuente("Bold", f.size)
        y0 = (alto - int(f.size * 1.18) * len(lin)) // 2 - 2
        for k, l in enumerate(lin):
            d.text((204, y0 + k * int(f.size * 1.18)), l, font=ft, fill=NAVY + (255,))
        tarjetas.append(t)
    C["tarjetas"] = tarjetas
    # --- Escena 3: cierre
    C["gracias"] = capa_texto(["GRACIAS"], fuente("Black", 220), BLANCO, 1000)
    f, lin = ajustar(r.get("nombre_cierre", r["nombre"]), "ExtraBold", 92, 940, 2, 48)
    C["gnombre"] = capa_texto(lin, f, ORO, 1000)
    f, lin = ajustar("por seguir apoyando nuestro proyecto deportivo en 2027", "SemiBold", 66, 900, 3, 44)
    C["apoyo"] = capa_texto(lin, f, BLANCO, 1000)
    fh = fuente("ExtraBold", 62 if len(r["handle"]) < 22 else 44)
    C["handle"] = pastilla(r["handle"], fh, BLANCO, NAVY, 48, 24)
    f, lin = ajustar(r["contacto"], "Medium", 52, 940, 2, 34)
    C["contacto"] = capa_texto(lin, f, (210, 232, 255), 1000, sombra=False)
    C["club_peq"] = logo_club(130)
    C["club_txt"] = capa_texto(["CLUB CICLISTA MONZÓN"], fuente("ExtraBold", 40), BLANCO, 700, centrado=False)
    C["hash"] = capa_texto(["#SeguimosJuntos2027"], fuente("Bold", 42), ORO, 700, centrado=False)
    C["fotos"] = cargar_fotos(r["clave"])
    C["ac"] = ac
    C["ac_txt"] = ac_txt
    return C


T1, T2, T3 = 3.0, 9.4, DUR  # cambios de escena (s)


def fotograma(t, C, bg, P):
    off = int(t * 90) % P  # el fondo avanza
    f = bg.crop((0, off, W, off + H))
    if C["fotos"]:
        f = con_fotos(f, C["fotos"], t)
    ac = C["ac"]
    d = ImageDraw.Draw(f)
    # barra de acento inferior (progreso)
    prog = int(W * min(1.0, t / DUR))
    d.rectangle((0, 0, W, 14), fill=ac)
    d.rectangle((0, 0, prog, 14), fill=ORO)

    def entra(inicio, dur=0.55):
        return ease_out((t - inicio) / dur)

    if t < T1 + 0.25:  # ---------------- portada
        fade_out = 1.0 if t < T1 else max(0.0, 1 - (t - T1) / 0.25)
        a = fade_out
        hay_foto = C["tarjeta_foto"] is not None
        k = entra(0.05)
        pegar(f, C["pill"], (W - C["pill"].width) // 2, (400 if C["tarjeta_logo"] is None and not hay_foto else 255) - 40 * (1 - k), a * k)
        k = ease_back((t - 0.15) / 0.6)
        if not hay_foto:
            pegar(f, C["logo_club"], (W - 300) // 2, 540 if C["tarjeta_logo"] is None else 400, a * min(1, k * 2), max(0.01, k))
        k = entra(0.55)
        y0 = 920
        hay_logo = C["tarjeta_logo"] is not None
        if hay_logo:  # el logo ya dice el nombre: se quita el texto repetido
            pegar(f, C["tarjeta_logo"], (W - 760) // 2, 740 - 50 * (1 - k), a * k)
            y0 = 1080
        else:
            if hay_foto:
                pegar(f, C["tarjeta_foto"], (W - 856) // 2, 385 - 50 * (1 - k), a * k)
                y0 = 985
            pegar(f, C["nombre"], 60, y0 + 70 * (1 - k), a * k)
        k = entra(1.0)
        y1 = y0 + (0 if hay_logo else C["nombre"].height + 10)
        pegar(f, C["etiqueta"], 60, y1 + 40 * (1 - k), a * k)
        k = entra(1.6)
        y2 = y1 + C["etiqueta"].height + 70
        pegar(f, C["sigue"], 40, y2 + 40 * (1 - k), a * k)
        w = int(520 * ease_out((t - 1.9) / 0.7))
        d.rounded_rectangle(((W - w) // 2, y2 + C["sigue"].height + 30, (W + w) // 2, y2 + C["sigue"].height + 44), radius=7, fill=ORO)
    if T1 - 0.1 < t < T2 + 0.3:  # ---------------- hechos
        a = min(1.0, (t - (T1 - 0.1)) / 0.3) * (1.0 if t < T2 else max(0.0, 1 - (t - T2) / 0.3))
        pegar(f, C["cab"], 60, 340, a)
        d.rounded_rectangle((60 + 20, 340 + C["cab"].height + 8, 60 + 20 + 160, 340 + C["cab"].height + 20), radius=6, fill=ORO)
        y = 340 + C["cab"].height + 80
        for i, tj in enumerate(C["tarjetas"]):
            ini = T1 + 0.25 + i * 2.0
            k = entra(ini, 0.6)
            pegar(f, tj, 60 + int(700 * (1 - k)), y, a * min(1, k * 1.5))
            y += tj.height + 44
    if t > T2 - 0.1:  # ---------------- cierre
        a = min(1.0, (t - (T2 - 0.1)) / 0.3)
        k = ease_back((t - T2) / 0.7)
        pegar(f, C["gracias"], 40, 400, a, max(0.01, 0.6 + 0.4 * k))
        k = entra(T2 + 0.4)
        pegar(f, C["gnombre"], 40, 680 + 50 * (1 - k), a * k)
        yb = 680 + C["gnombre"].height + 30
        k = entra(T2 + 0.8)
        pegar(f, C["apoyo"], 40, yb + 50 * (1 - k), a * k)
        yb += C["apoyo"].height + 60
        k = ease_back((t - (T2 + 1.3)) / 0.6)
        pegar(f, C["handle"], (W - C["handle"].width) // 2, yb, a * min(1, k * 1.5), max(0.01, k))
        yb += C["handle"].height + 40
        k = entra(T2 + 1.7)
        pegar(f, C["contacto"], 40, yb + 30 * (1 - k), a * k)
        k = entra(T2 + 2.1)
        pegar(f, C["club_peq"], 120, 1380 + 40 * (1 - k), a * k)
        pegar(f, C["club_txt"], 280, 1395 + 40 * (1 - k), a * k)
        pegar(f, C["hash"], 280, 1445 + 40 * (1 - k), a * k)
    return f


def renderizar(r, num):
    C = preparar(r)
    bg, P = fondo_animado()
    destino = AQUI / "videos"
    destino.mkdir(exist_ok=True)
    salida = destino / f"{num:02d}-{r['clave']}.mp4"
    cmd = [
        "ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
        "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-shortest",
        "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-profile:v", "high", "-movflags", "+faststart",
        "-c:a", "aac", "-b:a", "96k", "-t", f"{DUR}", str(salida),
    ]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for n in range(NFR):
        p.stdin.write(fotograma(n / FPS, C, bg, P).tobytes())
    p.stdin.close()
    if p.wait() != 0:
        raise SystemExit(f"ffmpeg falló con {r['clave']}")
    # miniatura de portada (fotograma a 2,6 s) y fotograma de cierre para revisar
    fotograma(2.6, C, bg, P).save(destino / f"{num:02d}-{r['clave']}-portada.jpg", quality=88)
    return salida


def escribir_captions():
    L = ["# Textos para publicar los reels (Instagram)\n",
         "Todos van con `#SeguimosJuntos2027` y mencionan al sponsor. Revisa cada texto antes de publicar.\n"]
    for i, r in enumerate(REELS, 1):
        L.append(f"\n## {i:02d} · {r['nombre'].title()}  —  `videos/{i:02d}-{r['clave']}.mp4`\n")
        L.append(r["caption"] + "\n\n#SeguimosJuntos2027 #ClubCiclistaMonzón #Monzón #Huesca #Ciclismo #Patrocinadores\n")
        if r.get("nota"):
            L.append(f"\n> ⚠️ {r['nota']}\n")
    (AQUI / "captions.md").write_text("\n".join(L), encoding="utf-8")


if __name__ == "__main__":
    solo = sys.argv[1] if len(sys.argv) > 1 else None
    for i, r in enumerate(REELS, 1):
        if solo and r["clave"] != solo:
            continue
        print("→", r["clave"], flush=True)
        print("  ", renderizar(r, i), flush=True)
    escribir_captions()
