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
SPONSORS = [
    ("hinaco", "Construcción e inmobiliaria"),
    ("huescalamagia", "Turismo de Huesca"),
    ("pratsadvocats", "Despacho de abogados"),
    ("logicinca", "Logística integral"),
    ("pedalstore", "Tienda y taller de bicis"),
    ("fuentesrossello", "Clínica dental"),
    ("talleresblanco", "Renault y Dacia"),
    ("altoaragon", "Supermercados"),
    ("alumbra", "Energía solar y luz verde"),
]


def pantalla(W, H):
    fondo = g.grad(W, H, (12, 42, 92), (4, 16, 42), diag=True).convert("RGBA")
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    for i in range(-3, 9):
        x = i * 220
        d.polygon([(x, H), (x + 110, H), (x + 110 + 520, 0), (x + 520, 0)], fill=(255, 255, 255, 10))
    img = Image.alpha_composite(fondo, ov)

    corto = H < 1300
    y = 34 if corto else 50
    logo = g.logo_club(110 if corto else 140)
    img.alpha_composite(logo, ((W - logo.width) // 2, y))
    y += logo.height + 4
    t = g.txt("GRACIAS", g.fnt("Black", 112 if corto else 132), ORO, W)
    img.alpha_composite(t, (0, y))
    y += t.height - int(t.height * 0.12)
    s = g.txt("a los sponsors que nos acompañan en cada carrera", g.fnt("SemiBold", 37), BLANCO, W)
    img.alpha_composite(s, (0, y))
    hh = y + 50

    # cuadrícula 3x3
    mx, gap = 60, 26
    cw = (W - 2 * mx - 2 * gap) // 3
    top = hh + (24 if corto else 40)
    pie = 120
    pitch = (H - top - pie) // 3
    ch = min(190, pitch - 62)
    f_s = g.fnt("SemiBold", 25)
    for i, (clave, texto) in enumerate(SPONSORS):
        c, r = i % 3, i // 3
        x = mx + c * (cw + gap)
        y = top + r * pitch
        sh = Image.new("RGBA", (cw + 40, ch + 40), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle((20, 26, cw + 20, ch + 26), radius=30, fill=(0, 0, 0, 90))
        from PIL import ImageFilter
        img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(12)), (x - 20, y - 20))
        img.alpha_composite(g.logo_card(clave, cw, ch, r=30, pad=24, bg=(14, 34, 66, 255) if clave == 'talleresblanco' else g.BLANCO + (255,), outline=(130, 170, 220, 255) if clave == 'talleresblanco' else None), (x, y))
        tl = g.txt(g.wrap(texto, f_s, cw + gap - 10)[:2], f_s, (205, 225, 255), cw + gap)
        img.alpha_composite(tl, (x - gap // 2, y + ch + 10))

    # pie
    sl = g.sello(BLANCO, ORO, size=96)
    img.alpha_composite(sl, ((W - 560) // 2, H - pie + 12))
    return img.convert("RGB")


if __name__ == "__main__":
    out = AQUI / "pantallas"
    out.mkdir(exist_ok=True)
    for nombre, (w, h) in {"sponsors-4x5": (1080, 1350), "sponsors-1x1": (1080, 1080)}.items():
        pantalla(w, h).save(out / f"{nombre}.png", optimize=True)
        print(out / f"{nombre}.png")
