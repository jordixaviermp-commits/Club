#!/usr/bin/env python3
"""Imagen de la ropa del club con pedido y precios para corredores (para el WhatsApp del equipo).

Uso:  python3 reels-sponsors-2027/ropa_equipo.py   ->  pantallas/ropa-equipo.png (1080x1620)
Fotos de las prendas en fotos/ropa/ (imágenes oficiales de Joma). Edita PRENDAS para cambiar precios o cantidades.
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
import generar as g  # noqa: E402

NAVY, ROJO, GRIS = (16, 42, 92), (200, 30, 45), (125, 135, 150)
# (foto, nombre, referencia, unidades del pedido, precio normal, precio corredores)
PRENDAS = [
    ("pantalon", "Pantalón largo Nilo marino", "100165.300", 15, 27, 15),
    ("chaqueta", "Chaqueta Winner marino y blanco", "103816.332", 15, 25, 15),
    ("bermuda", "Bermuda Open III marino", "102252.331", 10, 20, 10),
    ("anorak", "Anorak Urban V marino", "103798.331", 35, 63, 35),
]


def euros(n):
    return f"{n:.2f}".replace(".", ",") + " €"


def main():
    W, H = 1080, 1620
    img = g.grad(W, H, (247, 249, 253), (228, 235, 247)).convert("RGBA")
    d = ImageDraw.Draw(img)
    # cabecera
    d.rectangle((0, 0, W, 250), fill=NAVY)
    lg = g.logo_club(130)
    img.alpha_composite(lg, (60, 60))
    img.alpha_composite(g.txt("ROPA CLUB", g.fnt("Black", 66), g.BLANCO, 800, "l"), (220, 56))
    img.alpha_composite(g.txt("CICLISTA MONZÓN", g.fnt("Black", 66), (255, 211, 122), 800, "l"), (220, 124))
    img.alpha_composite(g.txt("Pedido y precios para corredores", g.fnt("SemiBold", 40), NAVY, W), (0, 276))

    y0, alto, sep = 372, 262, 24
    f_n, f_r, f_u = g.fnt("Bold", 40), g.fnt("Medium", 28), g.fnt("SemiBold", 30)
    for i, (foto, nombre, ref, uds, antes, ahora) in enumerate(PRENDAS):
        y = y0 + i * (alto + sep)
        sh = Image.new("RGBA", (W - 80, alto + 40), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle((20, 24, W - 100, alto + 20), radius=36, fill=(16, 42, 92, 55))
        img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(14)), (20, y - 20))
        img.alpha_composite(g.rr(W - 120, alto, g.BLANCO + (255,), 34), (60, y))
        # foto de la prenda (fondo gris claro de la ficha)
        ph = Image.open(AQUI / "fotos" / "ropa" / f"{foto}.jpg").convert("RGB").resize((alto - 24, alto - 24), Image.LANCZOS)
        m = g.rmask(alto - 24, alto - 24, 26)
        img.paste(ph, (72, y + 12), m)
        # datos
        x = 72 + alto - 24 + 30
        img.alpha_composite(g.txt(g.wrap(nombre, f_n, 330), f_n, NAVY, 340, "l"), (x - 12, y + 34))
        img.alpha_composite(g.txt(f"Ref. {ref}", f_r, GRIS, 340, "l"), (x - 12, y + 140))
        img.alpha_composite(g.pill(f"Pedido: {uds} uds.", f_u, (225, 233, 248, 255), NAVY, 22, 8), (x, y + 188))
        # precios
        px = W - 60 - 250
        a = euros(antes).replace(",00", "")
        ta = g.txt(a, g.fnt("Bold", 40), GRIS, 250)
        img.alpha_composite(ta, (px, y + 30))
        w_a = int(g.fnt("Bold", 40).getlength(a))
        ImageDraw.Draw(img).line((px + (250 - w_a) // 2 - 6, y + 30 + 28, px + (250 + w_a) // 2 + 6, y + 30 + 28), fill=GRIS + (255,), width=4)
        img.alpha_composite(g.txt(euros(ahora).replace(",00", ""), g.fnt("Black", 84), ROJO, 250), (px, y + 86))
        img.alpha_composite(g.pill(f"−{antes - ahora} €", g.fnt("ExtraBold", 28), (214, 242, 224, 255), (14, 110, 60), 20, 6), (px + (250 - 130) // 2, y + 196))

    # pie
    yp = y0 + 4 * (alto + sep) + 6
    img.alpha_composite(g.txt("Precio por prenda", g.fnt("Medium", 28), GRIS, W), (0, yp))
    out = AQUI / "pantallas"
    out.mkdir(exist_ok=True)
    img.convert("RGB").save(out / "ropa-equipo.png", optimize=True)
    print(out / "ropa-equipo.png")


if __name__ == "__main__":
    main()
