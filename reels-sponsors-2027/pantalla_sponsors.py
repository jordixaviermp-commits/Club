#!/usr/bin/env python3
"""Pantalla final de agradecimiento a los sponsors (última imagen del carrusel de crónicas y posts).

Uso:  python3 reels-sponsors-2027/pantalla_sponsors.py
Genera en reels-sponsors-2027/pantallas/ : sponsors-4x5.png (1080x1350) y sponsors-1x1.png (1080x1080).
Los logos salen de logos/<clave>.png; para añadir o quitar un sponsor, edita SPONSORS.
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
import generar as g  # noqa: E402

BLANCO, ORO, CIAN = (255, 255, 255), (255, 211, 122), (60, 205, 245)
# (clave del logo, texto bajo el logo)
PRINCIPALES = [
    ("hinaco", "Construcción e inmobiliaria"),
    ("pratsadvocats", "Despacho de abogados"),
    ("huescalamagia", "Turismo de la provincia de Huesca"),
]
OTROS = [
    ("logicinca", "Logística integral"),
    ("pedalstore", "Tienda y taller de bicis"),
    ("fuentesrossello", "Clínica dental"),
    ("talleresblanco", "Renault y Dacia"),
    ("altoaragon", "Supermercados"),
    ("alumbra", "Energía solar y luz verde"),
]


def tarjeta(img, clave, x, y, w, h, texto, f_t, color_t, principal=False):
    from PIL import ImageFilter
    sh = Image.new("RGBA", (w + 40, h + 40), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle((20, 26, w + 20, h + 26), radius=30, fill=(0, 0, 0, 90))
    img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(12)), (x - 20, y - 20))
    oscuro = clave == "talleresblanco"
    bg = (14, 34, 66, 255) if oscuro else g.BLANCO + (255,)
    ol = ORO + (255,) if principal else ((130, 170, 220, 255) if oscuro else None)
    img.alpha_composite(g.logo_card(clave, w, h, bg=bg, r=34 if principal else 28, pad=30 if principal else 20, outline=ol), (x, y))
    tl = g.txt(g.wrap(texto, f_t, w + 30)[:2], f_t, color_t, w + 40)
    img.alpha_composite(tl, (x - 20, y + h + 8))
    return tl.height


def etiqueta(img, W, y, texto, color, tam=28):
    t = g.txt(texto, g.fnt("ExtraBold", tam), color, W, track=5)
    img.alpha_composite(t, (0, y))
    return t.height


def pantalla(W, H):
    fondo = g.grad(W, H, (12, 42, 92), (4, 16, 42), diag=True).convert("RGBA")
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    for i in range(-3, 9):
        x = i * 220
        d.polygon([(x, H), (x + 110, H), (x + 110 + 520, 0), (x + 520, 0)], fill=(255, 255, 255, 10))
    img = Image.alpha_composite(fondo, ov)

    corto = H < 1300
    y = 30 if corto else 44
    logo = g.logo_club(96 if corto else 120)
    img.alpha_composite(logo, ((W - logo.width) // 2, y))
    y += logo.height + 2
    t = g.txt("GRACIAS", g.fnt("Black", 96 if corto else 116), ORO, W)
    img.alpha_composite(t, (0, y))
    y += t.height - int(t.height * 0.14)
    s = g.txt("a los sponsors que nos acompañan en cada carrera", g.fnt("SemiBold", 36), BLANCO, W)
    img.alpha_composite(s, (0, y))
    y += 66 if corto else 74

    mx, gap = 60, 26
    cw = (W - 2 * mx - 2 * gap) // 3
    pie = 112
    # alturas según el formato
    mh, oh = (170, 96) if corto else (240, 128)
    f_m, f_o = g.fnt("Bold", 28), g.fnt("SemiBold", 23)

    etiqueta(img, W, y, "SPONSORS PRINCIPALES", ORO, 27)
    y += 42
    th = 0
    for i, (clave, texto) in enumerate(PRINCIPALES):
        th = tarjeta(img, clave, mx + i * (cw + gap), y, cw, mh, texto, f_m, BLANCO, True)
    y += mh + th + (26 if corto else 40)

    etiqueta(img, W, y, "Y TAMBIÉN CON NOSOTROS", (170, 205, 255), 24)
    y += 38
    fila = oh + 8 + int(f_o.size * 1.6) + (14 if corto else 22)
    for i, (clave, texto) in enumerate(OTROS):
        tarjeta(img, clave, mx + (i % 3) * (cw + gap), y + (i // 3) * fila, cw, oh, texto, f_o, (205, 225, 255))

    sl = g.sello(BLANCO, ORO, size=96)
    img.alpha_composite(sl, ((W - 560) // 2, H - pie + 12))
    return img.convert("RGB")


if __name__ == "__main__":
    out = AQUI / "pantallas"
    out.mkdir(exist_ok=True)
    for nombre, (w, h) in {"sponsors-4x5": (1080, 1350), "sponsors-1x1": (1080, 1080)}.items():
        pantalla(w, h).save(out / f"{nombre}.png", optimize=True)
        print(out / f"{nombre}.png")
