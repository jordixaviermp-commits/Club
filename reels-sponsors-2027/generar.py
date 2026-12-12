#!/usr/bin/env python3
"""Genera los reels (1080x1920, 30 fps) de los sponsors del Club Ciclista Monzón para 2027.

Cada reel tiene su propio diseño (paleta, tipografía, estructura y ritmo) para que,
publicados seguidos, no parezcan el mismo vídeo con otro texto.

Uso:
    python3 reels-sponsors-2027/generar.py                          # todos
    python3 reels-sponsors-2027/generar.py logicinca                # solo uno (por clave)
    python3 reels-sponsors-2027/generar.py logicinca --muestra 1,4,8   # solo PNG de esos segundos

Los textos están en datos.py; las fotos en fotos/<clave>/; los logos (opcionales) en logos/<clave>.png.
Necesita: Pillow, numpy, ffmpeg y la fuente Inter (/usr/share/fonts/opentype/inter).
"""
import math
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
from datos import REELS, escribir_captions  # noqa: E402

RAIZ = AQUI.parent
W, H, FPS = 1080, 1920, 30
INTER = Path("/usr/share/fonts/opentype/inter")
SERIF = {
    "r": "/usr/share/fonts/truetype/crosextra/Caladea-Regular.ttf",
    "b": "/usr/share/fonts/truetype/crosextra/Caladea-Bold.ttf",
    "i": "/usr/share/fonts/truetype/crosextra/Caladea-Italic.ttf",
    "bi": "/usr/share/fonts/truetype/crosextra/Caladea-BoldItalic.ttf",
}
BLANCO = (255, 255, 255)
MENSAJE = "por seguir apoyando nuestro proyecto deportivo en 2027"

# ------------------------------------------------------------------ utilidades
_f = {}


def fnt(peso, tam, serif=None):
    k = (peso, tam, serif)
    if k not in _f:
        ruta = SERIF[serif] if serif else str(INTER / f"InterDisplay-{peso}.otf")
        _f[k] = ImageFont.truetype(ruta, tam)
    return _f[k]


def c01(x):
    return max(0.0, min(1.0, x))


def eo(x):
    x = c01(x)
    return 1 - (1 - x) ** 3


def eio(x):
    x = c01(x)
    return 3 * x * x - 2 * x ** 3


def eb(x):
    x = c01(x)
    c = 1.70158
    return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2


def lerp(a, b, x):
    return a + (b - a) * x


def wrap(t, f, w):
    pal, lin, act = t.split(), [], ""
    for p in pal:
        pr = (act + " " + p).strip()
        if f.getlength(pr) <= w or not act:
            act = pr
        else:
            lin.append(act)
            act = p
    if act:
        lin.append(act)
    return lin


def fit(t, peso, mx, w, ml, mn=36, serif=None):
    for s in range(mx, mn - 1, -2):
        f = fnt(peso, s, serif)
        l = wrap(t, f, w)
        if len(l) <= ml and all(f.getlength(x) <= w for x in l):
            return f, l
    f = fnt(peso, mn, serif)
    return f, wrap(t, f, w)


def tlen(s, f, track):
    return f.getlength(s) if not track else sum(f.getlength(c) for c in s) + track * (len(s) - 1)


def txt(lines, f, color, w=None, align="c", lh=1.12, sombra=None, track=0):
    if isinstance(lines, str):
        lines = [lines]
    w = w or int(max(tlen(l, f, track) for l in lines)) + 24
    step = int(f.size * lh)
    img = Image.new("RGBA", (w, step * len(lines) + int(f.size * 0.35)), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for i, l in enumerate(lines):
        L = tlen(l, f, track)
        x = (w - L) / 2 if align == "c" else ((w - L - 12) if align == "r" else 12)
        y = i * step
        for col, ox, oy in ([sombra] if sombra else []) + [(color, 0, 0)]:
            xx = x + ox
            if track:
                for ch in l:
                    d.text((xx, y + oy), ch, font=f, fill=col)
                    xx += f.getlength(ch) + track
            else:
                d.text((xx, y + oy), l, font=f, fill=col)
    return img


def rr(w, h, fill, r=24, outline=None, ow=4):
    img = Image.new("RGBA", (int(w), int(h)), (0, 0, 0, 0))
    ImageDraw.Draw(img).rounded_rectangle((0, 0, w - 1, h - 1), radius=r, fill=fill, outline=outline, width=ow if outline else 0)
    return img


def pill(texto, f, bg, fg, px=44, py=18, outline=None, ow=4):
    w, h = int(f.getlength(texto)) + 2 * px, int(f.size) + 2 * py
    img = rr(w, h, bg, h // 2, outline, ow)
    ImageDraw.Draw(img).text((px, py - int(f.size * 0.1)), texto, font=f, fill=fg)
    return img


def plate(lines, f, fg, bg, w, px=32, py=22, align="l", r=0, track=0, h=None):
    if isinstance(lines, str):
        lines = wrap(lines, f, w - 2 * px - 24)
    t = txt(lines, f, fg, w - 2 * px, align, track=track)
    hh = h or t.height + 2 * py
    img = rr(w, hh, bg, r)
    img.alpha_composite(t, (px, max(0, (hh - t.height) // 2)))
    return img


def rotar(img, deg):
    return img.rotate(deg, expand=True, resample=Image.BICUBIC)


def paste(img, lay, x, y, a=1.0):
    if a <= 0.01:
        return
    al = lay.getchannel("A")
    if a < 1:
        al = al.point(lambda p, a=a: int(p * a))
    img.paste(lay.convert("RGB"), (int(x), int(y)), al)


class It:
    """Elemento con entrada animada (up, down, left, right, pop, slam, fade, none) y salida con fundido."""

    def __init__(s, layer, x, y, t0, t1=None, anim="up", dur=0.5, out=0.3, cx=True):
        s.layer, s.x, s.y, s.t0, s.t1, s.anim, s.dur, s.out, s.cx = layer, x, y, t0, t1, anim, dur, out, cx

    def draw(s, img, t):
        if t < s.t0 or (s.t1 is not None and t > s.t1 + s.out):
            return
        p = (t - s.t0) / s.dur
        e = eo(p)
        a, sc, dx, dy = c01(p * 2), 1.0, 0, 0
        an = s.anim
        if an == "up":
            dy, a = 80 * (1 - e), c01(p * 1.6)
        elif an == "down":
            dy, a = -80 * (1 - e), c01(p * 1.6)
        elif an == "left":
            dx, a = -460 * (1 - e), c01(p * 3)
        elif an == "right":
            dx, a = 460 * (1 - e), c01(p * 3)
        elif an == "pop":
            sc, a = 0.55 + 0.45 * eb(p), c01(p * 3)
        elif an == "slam":
            sc, a = 1 + 0.6 * (1 - eo(p * 1.4)), c01(p * 4)
        elif an == "none":
            a = 1.0
        if s.t1 is not None and t > s.t1:
            a *= 1 - c01((t - s.t1) / s.out)
        lay = s.layer
        ox = oy = 0
        if abs(sc - 1) > 0.005:
            lay = lay.resize((max(1, int(lay.width * sc)), max(1, int(lay.height * sc))), Image.BILINEAR)
            ox, oy = (s.layer.width - lay.width) / 2, (s.layer.height - lay.height) / 2
        x = (s.x - s.layer.width / 2 if s.cx else s.x) + dx + ox
        paste(img, lay, x, s.y + dy + oy, a)


_ph = {}


def foto(clave, nombre):
    k = (clave, nombre)
    if k not in _ph:
        im = Image.open(AQUI / "fotos" / clave / f"{nombre}.jpg").convert("RGB")
        im.thumbnail((1920, 1920))
        _ph[k] = im
    return _ph[k]


def kb(im, w, h, t, dur, z0=1.0, z1=1.12, px=0.5, py=0.5):
    z = lerp(z0, z1, c01(t / dur))
    k = max(w / im.width, h / im.height)
    cw, ch = w / k / z, h / k / z
    x0, y0 = (im.width - cw) * px, (im.height - ch) * py
    return im.resize((w, h), Image.BILINEAR, box=(x0, y0, x0 + cw, y0 + ch))


def rmask(w, h, r, corners=None):
    m = Image.new("L", (w, h), 0)
    kw = {"corners": corners} if corners else {}
    ImageDraw.Draw(m).rounded_rectangle((0, 0, w - 1, h - 1), radius=r, fill=255, **kw)
    return m


def omask(d):
    m = Image.new("L", (d, d), 0)
    ImageDraw.Draw(m).ellipse((0, 0, d - 1, d - 1), fill=255)
    return m


def grad(w, h, c1, c2, diag=False):
    y = np.linspace(0, 1, h)[:, None]
    x = np.linspace(0, 1, w)[None, :]
    t = (x * 0.4 + y * 0.6) if diag else (y + 0 * x)
    a = np.array(c1, np.float32)[None, None, :] * (1 - t[..., None]) + np.array(c2, np.float32)[None, None, :] * t[..., None]
    return Image.fromarray(a.astype(np.uint8), "RGB")


def logo_club(d):
    base = Image.new("RGBA", (d, d), (0, 0, 0, 0))
    ImageDraw.Draw(base).ellipse((0, 0, d - 1, d - 1), fill=BLANCO + (255,))
    p = RAIZ / "icons" / "logo.png"
    if p.exists():
        lg = Image.open(p).convert("RGBA").resize((int(d * 0.86), int(d * 0.86)), Image.LANCZOS)
        base.alpha_composite(lg, ((d - lg.width) // 2, (d - lg.height) // 2))
    return base


def sello(ink, ink2=None, size=96):
    img = Image.new("RGBA", (640, size), (0, 0, 0, 0))
    img.alpha_composite(logo_club(size), (0, 0))
    img.alpha_composite(txt("CLUB CICLISTA MONZÓN", fnt("ExtraBold", 34), ink, 520, "l"), (size + 14, 4))
    img.alpha_composite(txt("#SeguimosJuntos2027", fnt("Bold", 32), ink2 or ink, 520, "l"), (size + 14, 46))
    return img


def logo_tarjeta(clave, w=760, h=300, bg=BLANCO, r=40):
    p = AQUI / "logos" / f"{clave}.png"
    if not p.exists():
        return None
    img = rr(w, h, bg + (255,), r)
    lg = Image.open(p).convert("RGBA")
    lg.thumbnail((w - 80, h - 60), Image.LANCZOS)
    img.alpha_composite(lg, ((w - lg.width) // 2, (h - lg.height) // 2))
    return img


def cierre(r, t0, y, fg, fm, cg, cm, pbg, pfg, cc, ink, x=540, align="c", width=960, nombre=None, fn=None, cn=None,
           anim_g="pop", gap=22):
    """Bloque de cierre: GRACIAS, (nombre), mensaje, @usuario, contacto y sello del club."""
    its, cxm = [], align == "c"
    g = txt("GRACIAS", fg, cg, width, align)
    its.append(It(g, x, y, t0, anim=anim_g, cx=cxm))
    y += g.height - int(fg.size * 0.1)
    if nombre:
        n = txt(wrap(nombre, fn, width - 24), fn, cn, width, align)
        its.append(It(n, x, y, t0 + 0.35, anim="up", cx=cxm))
        y += n.height + gap // 2
    m = txt(wrap(MENSAJE, fm, width - 40), fm, cm, width, align)
    its.append(It(m, x, y, t0 + 0.7, anim="up", cx=cxm))
    y += m.height + gap
    fh = fnt("ExtraBold", 58 if len(r["handle"]) < 22 else 40)
    hp = pill(r["handle"], fh, pbg, pfg)
    its.append(It(hp, x if cxm else x + hp.width / 2, y, t0 + 1.1, anim="pop", cx=True))
    y += hp.height + gap
    c = txt(r["contacto"], fnt("Medium", 42), cc, width, align)
    its.append(It(c, x, y, t0 + 1.5, anim="fade", cx=cxm))
    y += c.height + gap + 6
    s = sello(ink)
    its.append(It(s, x - s.width / 2 if cxm else x, y, t0 + 1.9, anim="up", cx=False))
    return its


def logo_card(clave, w, h, bg=BLANCO + (255,), r=28, pad=26, outline=None):
    """Tarjeta con el logo del sponsor (bg=None: logo suelto, sin tarjeta)."""
    lg = Image.open(AQUI / "logos" / f"{clave}.png").convert("RGBA")
    p = pad if bg else 0
    k = min((w - 2 * p) / lg.width, (h - 2 * p) / lg.height)
    lg = lg.resize((max(1, int(lg.width * k)), max(1, int(lg.height * k))), Image.LANCZOS)
    if not bg:
        return lg
    c = rr(w, h, bg, r, outline, 5)
    c.alpha_composite(lg, ((w - lg.width) // 2, (h - lg.height) // 2))
    return c


def runner(bg, items, pre=None, post=None):
    def fn(t):
        img = bg(t)
        if pre:
            pre(img, t)
        for it in items:
            it.draw(img, t)
        if post:
            post(img, t)
        return img

    return fn


# ------------------------------------------------------------------ 01 HINACO · póster
def b_hinaco(r):
    D = 12.0
    ROJO, ROJO2, CREMA = (140, 16, 24), (80, 8, 14), (247, 239, 224)
    A, B = foto("hinaco", "1"), foto("hinaco", "3")
    panel = grad(W, H, ROJO, ROJO2)

    def bg(t):
        img = kb(A, W, H, t, D, 1.0, 1.15)
        if t > 5.0:
            e = eio((t - 5.0) / 0.7)
            if e > 0:
                img.paste(kb(B, W, H, t - 5, D, 1.05, 1.16).crop((0, 0, int(W * e), H)), (0, 0))
        yp = int(lerp(H, 1010, eio((t - 0.3) / 0.7)))
        if yp < H:
            img.paste(panel.crop((0, 0, W, H - yp)), (0, yp))
            ImageDraw.Draw(img).rectangle((0, yp, W, yp + 10), fill=CREMA)
        return img

    def post(img, t):
        if 1.0 <= t <= 5.3:
            n = int(20 * eo((t - 1.0) / 1.4) + 0.5)
            a = c01((t - 1.0) * 4) * (1 - c01((t - 4.9) / 0.4))
            paste(img, txt("+%d" % n, fnt("Black", 380), CREMA, 900, "l"), 48, 1020 + 40 * (1 - eo((t - 1.0) / 0.5)), a)

    f_l = fnt("Bold", 56)

    def linea(t):
        lin = wrap(t, f_l, 820)
        lay = Image.new("RGBA", (960, int(f_l.size * 1.2) * len(lin) + 16), (0, 0, 0, 0))
        ImageDraw.Draw(lay).rectangle((12, 20, 40, 48), fill=CREMA)
        lay.alpha_composite(txt(lin, f_l, CREMA, 860, "l", lh=1.2), (66, 0))
        return lay

    items = [
        It(logo_card("hinaco", 440, 143, None), 60, 280, 0.7, anim="left", cx=False),
        It(txt(["años construyendo", "en la provincia de Huesca"], fnt("Bold", 54), CREMA, 960, "l", lh=1.15), 60, 1400, 1.2, 4.9, anim="up", cx=False),
        It(linea(r["hechos"][2]), 50, 1090, 5.1, 9.0, anim="left", cx=False),
        It(linea(r["hechos"][1]), 50, 1300, 5.9, 9.0, anim="left", cx=False),
        It(txt("GRACIAS", fnt("Black", 210), CREMA, 960, "l"), 48, 1030, 9.2, anim="slam", cx=False),
        It(txt(wrap(MENSAJE, fnt("SemiBold", 52), 900), fnt("SemiBold", 52), CREMA, 960, "l"), 48, 1260, 9.6, anim="up", cx=False),
        It(pill(r["handle"], fnt("ExtraBold", 56), CREMA + (255,), ROJO), 60, 1410, 10.0, anim="pop", cx=False),
        It(sello(CREMA), 60, 1530, 10.4, anim="up", cx=False),
    ]
    return D, runner(bg, items, post=post), 6.5


# ------------------------------------------------------------------ 02 HUESCA LA MAGIA · postal turística
def b_huesca(r):
    D = 18.0
    TEAL, SAND = (6, 34, 40), (255, 228, 166)
    segs = [(0, 1.5, "lanuza", .5, 0), (1.5, 3.0, "ordesa", .4, 0), (3.0, 4.5, "nieve", .5, 0), (4.5, 6.0, "canon", .5, 0),
            (6.0, 8.8, None, 0, 0), (8.8, 12.4, "lanuza", .3, .62), (12.4, 14.0, "canon", .5, .55), (14.0, D, "ordesa", .3, .78)]
    fondo = grad(W, H, (10, 54, 60), (4, 24, 30))
    yy = np.linspace(0, 1, H)[:, None] * np.ones((1, W))
    m = np.clip(1 - yy / 0.5, 0, 1) * 165 + np.clip((yy - 0.55) / 0.45, 0, 1) * 185
    scrim = Image.fromarray(m.astype(np.uint8), "L")
    negro = Image.new("RGB", (W, H), (3, 16, 20))
    tinte = Image.new("RGB", (W, H), TEAL)

    def render(i, t):
        s, e, n, px, dim = segs[i]
        if n is None:
            return fondo.copy()
        img = kb(foto("huescalamagia", n), W, H, t - s, e - s + 0.4, 1.0, 1.1, px, 0.5)
        if dim:
            return Image.blend(img, tinte, dim)
        img.paste(negro, (0, 0), scrim)
        return img

    def bg(t):
        i = max(k for k, sg in enumerate(segs) if sg[0] <= t)
        img = render(i, t)
        if i > 0 and t - segs[i][0] < 0.4:
            img = Image.blend(render(i - 1, segs[i - 1][1] - 0.001), img, eio((t - segs[i][0]) / 0.4))
        return img

    def post(img, t):
        ImageDraw.Draw(img).rectangle((34, 34, W - 35, H - 35), outline=(255, 255, 255), width=3)

    items = [
        It(txt("TU PROVINCIA", fnt("Medium", 38), BLANCO, 960, track=14), 540, 262, 0.2, 3.2, anim="fade"),
        It(txt("HUESCA", fnt("b", 190, "b"), BLANCO, 960), 540, 305, 0.3, 3.2, anim="up"),
        It(txt("la Magia", fnt("bi", 130, "bi"), SAND, 960), 540, 505, 0.6, 3.2, anim="up"),
        It(txt(wrap("La marca de turismo de la provincia de Huesca", fnt("SemiBold", 42), 900), fnt("SemiBold", 42), BLANCO, 960), 540, 690, 1.0, 3.2, anim="fade"),
    ]
    for s0, lab in [(0, "Actividades de aventura"), (1.5, "Parques naturales"), (3.0, "Deportes de nieve"), (4.5, "Excursiones")]:
        items.append(It(pill(lab, fnt("Bold", 46), BLANCO + (255,), TEAL, 40, 16), 540, 1440, s0 + 0.15, s0 + 1.35, anim="up", dur=0.35, out=0.15))
    # tríptico de postales
    items.append(It(txt("Pueblos, castillos y montaña", fnt("i", 66, "i"), SAND, 960), 540, 262, 6.1, 8.5, anim="fade"))
    cards = [("otono", None, -4, 120, 360, "left"), ("alquezar", None, 3, 330, 780, "right"), ("castillo", 0.86, -3, 120, 1200, "left")]
    for k, (n, rec, ang, x, y, an) in enumerate(cards):
        im = foto("huescalamagia", n)
        if rec:
            im = im.crop((0, 0, im.width, int(im.height * rec)))
        cw, ch = 640, 390
        card = rr(cw + 28, ch + 28, BLANCO + (255,), 6)
        card.paste(kb(im, cw, ch, 0, 1, 1, 1), (14, 14))
        items.append(It(rotar(card, ang), x, y, 6.2 + k * 0.3, 8.5, anim=an, cx=False, dur=0.5))
    # premios
    wl = fit("Mejor destino de turismo de aventura de Europa y del Mundo", "b", 92, 880, 5, 54, "b")
    wt = txt(wl[1], wl[0], BLANCO, 960, lh=1.08)
    fl = fit("Premio FITUR de Turismo Activo", "b", 110, 880, 4, 54, "b")
    ft = txt(fl[1], fl[0], BLANCO, 960, lh=1.08)
    items += [
        It(txt("WORLD TRAVEL AWARDS", fnt("SemiBold", 40), SAND, 960, track=8), 540, 640, 8.9, 10.7, anim="fade"),
        It(wt, 540, 710, 9.1, 10.7, anim="up"),
        It(txt("FITUR · REVISTA AIRELIBRE", fnt("SemiBold", 40), SAND, 960, track=8), 540, 640, 10.9, 12.3, anim="fade"),
        It(ft, 540, 710, 11.1, 12.3, anim="up"),
        It(txt("Mejor Producto de Turismo Activo · 2026", fnt("Medium", 44), BLANCO, 960), 540, 710 + ft.height + 24, 11.5, 12.3, anim="fade"),
        It(txt("Proyectando Huesca por", fnt("Medium", 50), BLANCO, 960), 540, 600, 12.5, 13.9, anim="fade"),
        It(txt("ESPAÑA", fnt("b", 160, "b"), SAND, 960), 540, 690, 12.6, 13.9, anim="slam", dur=0.35),
        It(txt("EUROPA", fnt("b", 160, "b"), BLANCO, 960), 540, 880, 12.9, 13.9, anim="slam", dur=0.35),
        It(txt("EL MUNDO", fnt("b", 160, "b"), SAND, 960), 540, 1070, 13.2, 13.9, anim="slam", dur=0.35),
    ]
    items += cierre(r, 14.2, 500, fnt("b", 170, "b"), fnt("i", 56, "i"), BLANCO, BLANCO, BLANCO + (255,), TEAL, SAND, BLANCO,
                    nombre="Tu Provincia Huesca la Magia", fn=fnt("bi", 64, "bi"), cn=SAND, anim_g="up")
    items.append(It(logo_card("huescalamagia", 440, 200), 540, 262, 14.3, anim="pop"))
    return D, runner(bg, items, post=post), 1.3


# ------------------------------------------------------------------ 03 PRATS · elegante
def b_prats(r):
    D = 12.8
    B1, B2, MARF, ORO = (78, 20, 58), (32, 6, 26), (246, 240, 230), (208, 174, 114)
    base = grad(W, H, B1, B2)
    d0 = ImageDraw.Draw(base)
    d0.rectangle((34, 236, W - 34, 1590), outline=ORO, width=3)
    d0.rectangle((50, 252, W - 50, 1574), outline=ORO, width=1)
    eq_g = foto("pratsadvocats", "tarjeta")
    ret = [foto("pratsadvocats", f"equipo{i}") for i in (1, 2, 3)]
    CW, CH, CX, CY = 840, 560, 120, 700

    def bg(t):
        return base.copy()

    def pre(img, t):
        w = int(520 * eo((t - 0.7) / 0.8))
        if w > 0:
            ImageDraw.Draw(img).line(((W - w) // 2, 548, (W + w) // 2, 548), fill=ORO, width=3)
        if 1.3 <= t <= 5.8:
            a = c01((t - 1.3) / 0.6) * (1 - c01((t - 5.4) / 0.4))
            dy = 60 * (1 - eo((t - 1.3) / 0.7))
            im = kb(eq_g, CW, CH, t - 1.3, 6, 1.0, 1.1)
            borde = rr(CW + 16, CH + 16, ORO + (255,), 40)
            borde.paste(im, (8, 8), rmask(CW, CH, 34))
            paste(img, borde, CX - 8, CY + dy, a)
        for i, im0 in enumerate(ret):
            t0 = 5.8 + i * 0.3
            if t0 <= t <= 9.6:
                a = c01((t - t0) / 0.5) * (1 - c01((t - 9.2) / 0.4))
                dy = 90 * (1 - eo((t - t0) / 0.7))
                w_, h_ = 300, 470
                im = kb(im0, w_, h_, t - t0, 4, 1.0, 1.1, 0.5, 0.25)
                arc = Image.new("RGBA", (w_ + 12, h_ + 12), (0, 0, 0, 0))
                arc.paste(ORO + (255,), (0, 0), rmask(w_ + 12, h_ + 12, 150, (True, True, False, False)))
                arc.paste(im, (6, 6), rmask(w_, h_, 146, (True, True, False, False)))
                paste(img, arc, 78 + i * 340, 690 + dy, a)

    items = [
        It(logo_card("pratsadvocats", 620, 270, MARF + (255,)), 540, 262, 0.2, anim="up"),
        It(txt("DESPACHO DE ABOGADOS · LLEIDA", fnt("Medium", 30), MARF, 960, track=6), 540, 570, 1.0, anim="fade"),
        It(txt(wrap(r["hechos"][2], fnt("i", 54, "i"), 840), fnt("i", 54, "i"), MARF, 960, lh=1.18), 540, 1320, 2.0, 5.4, anim="up"),
    ]
    areas = ["Tráfico", "Familia", "Laboral", "Penal", "Civil", "Mercantil", "Administrativo"]
    f_a = fnt("SemiBold", 40)
    for fi, fila in enumerate([areas[:4], areas[4:]]):
        chips = [pill(a, f_a, None, MARF, 34, 14, outline=ORO, ow=3) for a in fila]
        tot = sum(c.width for c in chips) + 22 * (len(chips) - 1)
        x = 540 - tot / 2
        for ci, c in enumerate(chips):
            items.append(It(c, x, 1260 + fi * 100, 6.5 + (fi * 4 + ci) * 0.28, 9.2, anim="pop", cx=False))
            x += c.width + 22
    t0 = 9.5
    items += [
        It(txt("Gracias", fnt("bi", 200, "bi"), MARF, 960), 540, 640, t0, anim="up"),
        It(txt(wrap(MENSAJE, fnt("i", 56, "i"), 800), fnt("i", 56, "i"), MARF, 960, lh=1.2), 540, 900, t0 + 0.5, anim="up"),
        It(pill(r["handle"], fnt("ExtraBold", 54), ORO + (255,), B2), 540, 1130, t0 + 1.0, anim="pop"),
        It(txt(r["contacto"], fnt("Medium", 42), MARF, 960), 540, 1260, t0 + 1.4, anim="fade"),
        It(sello(MARF, ORO), 220, 1400, t0 + 1.8, anim="up", cx=False),
    ]
    return D, runner(bg, items, pre=pre), 3.0


# ------------------------------------------------------------------ 04 CLUB · gracias a todos (logos)
def b_club(r):
    D = 13.0
    NAVY, ORO = (8, 30, 66), (255, 211, 122)
    base = grad(W, H, (80, 170, 250), (150, 214, 255))
    rng = np.random.default_rng(7)
    burb = [(rng.uniform(0, W), rng.uniform(0, 1), rng.uniform(40, 130), rng.uniform(60, 160)) for _ in range(16)]

    def bg(t):
        img = base.copy().convert("RGBA")
        ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)
        for x, ph, rad, sp in burb:
            y = (H + rad) - ((ph * (H + 300) + t * sp) % (H + 300 + rad * 2))
            d.ellipse((x - rad, y - rad, x + rad, y + rad), fill=(255, 255, 255, 38))
        img.alpha_composite(ov)
        return img.convert("RGB")

    items = [
        It(txt("#SeguimosJuntos2027", fnt("ExtraBold", 40), NAVY, 960, track=3), 540, 250, 0.2, anim="fade"),
        It(logo_club(300), 540, 305, 0.3, 9.4, anim="pop", dur=0.7),
        It(txt("SEGUIMOS", fnt("Black", 140), NAVY, 1000), 540, 640, 1.0, 9.4, anim="slam"),
        It(txt("JUNTOS", fnt("Black", 140), BLANCO, 1000, sombra=((8, 30, 66, 255), 6, 7)), 540, 765, 1.4, 9.4, anim="slam"),
        It(pill("EN 2027", fnt("Black", 70), ORO + (255,), NAVY, 56, 16), 540, 905, 1.9, 9.4, anim="pop"),
    ]
    orden = ["hinaco", "huescalamagia", "pratsadvocats", "logicinca", "pedalstore", "fuentesrossello",
             "talleresblanco", "altoaragon", "alumbra"]
    CW, CH, GAP, Y0, PITCH = 300, 160, 18, 1060, 175
    angs = [-2, 1.5, -1.5, 2, -1, 1.5, -2, 1.5, -1.5]
    x0 = 540 - (3 * CW + 2 * GAP) / 2
    for k, clave in enumerate(orden):
        fondo = NAVY + (255,) if clave == "talleresblanco" else BLANCO + (255,)
        card = rr(CW, CH, fondo, 26)
        lg = Image.open(AQUI / "logos" / f"{clave}.png").convert("RGBA")
        lg.thumbnail((CW - 44, CH - 40), Image.LANCZOS)
        card.alpha_composite(lg, ((CW - lg.width) // 2, (CH - lg.height) // 2))
        card = rotar(card, angs[k])
        x = x0 + (k % 3) * (CW + GAP) + CW / 2 - card.width / 2
        y = Y0 + (k // 3) * PITCH + CH / 2 - card.height / 2
        items.append(It(card, x, y, 3.0 + k * 0.45, anim="slam", cx=False))
    t0 = 9.6
    items += [
        It(txt("GRACIAS", fnt("Black", 190), NAVY, 1000), 540, 400, t0, anim="slam"),
        It(txt("A TODOS LOS SPONSORS", fnt("ExtraBold", 62), BLANCO, 1000, sombra=((8, 30, 66, 255), 4, 5)), 540, 605, t0 + 0.4, anim="up"),
        It(txt(wrap(MENSAJE, fnt("SemiBold", 48), 880), fnt("SemiBold", 48), NAVY, 1000), 540, 700, t0 + 0.8, anim="up"),
        It(pill("clubciclistamonzon.com", fnt("ExtraBold", 46), NAVY + (255,), BLANCO, 38, 14), 540, 860, t0 + 1.2, anim="pop"),
    ]
    return D, runner(bg, items), 4.8


# ------------------------------------------------------------------ 05 LOGICINCA · industrial
def b_logicinca(r):
    D = 11.0
    ACERO, AMAR, NEG = (22, 30, 40), (255, 196, 0), (12, 12, 12)
    fotos = [foto("logicinca", n) for n in ("1", "2", "3")]
    tint = Image.new("RGB", (W, H), ACERO)
    haz = Image.new("RGB", (W + 120, 60), NEG)
    dh = ImageDraw.Draw(haz)
    for x in range(-60, W + 180, 60):
        dh.polygon([(x, 0), (x + 30, 0), (x + 60, 60), (x + 30, 60)], fill=AMAR)
    scan = Image.new("RGBA", (W, 8), AMAR + (110,))

    def bg(t):
        i = 0 if t < 2.9 else (1 if t < 5.8 else 2)
        t_l = t - (0, 2.9, 5.8)[i]
        img = Image.blend(kb(fotos[i], W, H, t_l, 4, 1.0, 1.14, (0.35, 0.65, 0.5)[i], 0.5), tint, 0.55)
        for tc in (2.9, 5.8):
            if tc <= t < tc + 0.25:
                x = int(W * eo((t - tc) / 0.25))
                ImageDraw.Draw(img).rectangle((x - 40, 0, x, H), fill=AMAR)
        off = int(t * 90) % 60
        img.paste(haz.crop((off, 0, off + W, 60)), (0, 235))
        img.paste(haz.crop((60 - off, 0, 60 - off + W, 60)), (0, 1500))
        paste(img, scan, 0, 300 + int((t * 420) % 1150))
        return img

    items = [
        It(plate("LOGICINCA", fnt("Black", 124), NEG, AMAR + (255,), 760, 34, 14), 60, 330, 0.3, 8.1, anim="left", cx=False, out=0.2),
        It(plate("LOGÍSTICA INTEGRAL · MONZÓN", fnt("Bold", 40), BLANCO, ACERO + (235,), 760, 34, 16, track=3), 60, 490, 0.6, 8.1, anim="left", cx=False, out=0.2),
    ]
    f_b = fnt("Bold", 50)
    for i, h in enumerate(r["hechos"]):
        bar = rr(960, 190, ACERO + (238,), 0)
        sq = rr(170, 190, AMAR + (255,), 0)
        sq.alpha_composite(txt("%02d" % (i + 1), fnt("Black", 90), NEG, 170), (0, 38))
        bar.alpha_composite(sq, (0, 0))
        lin = wrap(h, f_b, 740)[:3]
        bar.alpha_composite(txt(lin, f_b, BLANCO, 760, "l", lh=1.15), (190, max(8, (190 - int(f_b.size * 1.15) * len(lin)) // 2 - 4)))
        items.append(It(bar, 60, 700 + i * 220, 2.0 + i * 1.5, 8.0, anim="left", cx=False, dur=0.4))
    t0 = 8.3
    items += [
        It(plate("GRACIAS", fnt("Black", 190), NEG, AMAR + (255,), 960, 40, 8, "c"), 60, 560, t0, anim="slam", cx=False),
        It(plate(wrap(MENSAJE, fnt("SemiBold", 50), 840), fnt("SemiBold", 50), BLANCO, ACERO + (240,), 960, 40, 24, "c"), 60, 835, t0 + 0.4, anim="left", cx=False),
        It(plate(r["handle"], fnt("ExtraBold", 56), NEG, AMAR + (255,), 960, 40, 16, "c"), 60, 1060, t0 + 0.8, anim="right", cx=False),
        It(plate("POL. LA ARMENTERA · 679 47 58 14", fnt("Bold", 38), BLANCO, ACERO + (240,), 960, 40, 16, "c", track=2), 60, 1190, t0 + 1.1, anim="left", cx=False),
        It(sello(BLANCO, AMAR), 250, 1340, t0 + 1.5, anim="up", cx=False),
        It(logo_card("logicinca", 300, 215), 60, 330, 8.5, anim="pop", cx=False),
    ]
    return D, runner(bg, items), 3.5


# ------------------------------------------------------------------ 06 PEDAL STORE · street con tienda real
def b_pedal(r):
    D = 12.4
    NEG, LIME, GRIS = (10, 10, 10), (204, 255, 0), (44, 44, 44)

    def anillo(d, cx, cy, rad, n, ang, w):
        pts = []
        for i in range(n * 2):
            a = ang + i * math.pi / n
            rr_ = rad if i % 2 == 0 else rad * 0.9
            pts.append((cx + rr_ * math.cos(a), cy + rr_ * math.sin(a)))
        pts.append(pts[0])
        d.line(pts, fill=GRIS, width=w, joint="curve")

    def bg(t):
        img = Image.new("RGB", (W, H), NEG)
        d = ImageDraw.Draw(img)
        anillo(d, 880, 820, 640, 42, t * 0.35, 10)
        anillo(d, 880, 820, 380, 26, -t * 0.55, 8)
        d.ellipse((810, 750, 950, 890), outline=GRIS, width=8)
        return img

    def tarjeta(nombre, ang):
        cw, ch = 860, 560
        c = rr(cw + 28, ch + 28, BLANCO + (255,), 10)
        c.paste(kb(foto("pedalstore", nombre), cw, ch, 0, 1, 1, 1), (14, 14))
        cinta = rr(190, 46, LIME + (235,), 4)
        c.alpha_composite(rotar(cinta, 3), (c.width // 2 - 95, -8))
        return rotar(c, ang)

    lg = logo_tarjeta("pedalstore", 640, 250, BLANCO, 36)
    items = []
    if lg:
        items.append(It(rotar(lg, -5), 540, 290, 0.2, 7.9, anim="slam", out=0.12))
    fases = [("tienda1", -2.5, 0.5, 2.9), ("taller", 2.0, 2.9, 5.4), ("tienda2", -1.5, 5.4, 7.9)]
    f_s = fnt("Black", 58)
    cols = [(LIME, NEG), (BLANCO, NEG), (LIME, NEG)]
    angs = [-3, 2.5, -2]
    for i, (nom, ang, t0, t1) in enumerate(fases):
        items.append(It(tarjeta(nom, ang), 540, 620, t0, t1, anim="slam", dur=0.4, out=0.12))
        lin = [["TU TIENDA EN BARBASTRO", "CALLE GRAUS 54"], ["TALLER ESPECIALIZADO", "Y MONTAJE A MEDIDA"], ["BICIS DE PRUEBA", "Y ALQUILER"]][i]
        st = plate(lin, f_s, cols[i][1], cols[i][0] + (255,), 920, 30, 20, "l", 10)
        items.append(It(rotar(st, angs[i]), 540, 1290, t0 + 0.35, t1, anim="slam", dur=0.35, out=0.12))

    def post(img, t):
        if 7.95 <= t < 8.4:
            a = 0.95 * (1 - (t - 7.95) / 0.45)
            img.paste(Image.blend(img, Image.new("RGB", (W, H), LIME), a), (0, 0))

    t0 = 8.1
    items += [
        It(txt("GRACIAS", fnt("Black", 200), LIME, 1000), 540, 340, t0, anim="slam", dur=0.35),
        It(txt(["SEGUIMOS", "RODANDO", "JUNTOS EN", "2027"], fnt("Black", 118), BLANCO, 1000, lh=1.0), 540, 630, t0 + 0.4, anim="slam", dur=0.35),
        It(txt(wrap(MENSAJE, fnt("SemiBold", 40), 860), fnt("SemiBold", 40), (190, 190, 190), 1000), 540, 1130, t0 + 0.9, anim="up"),
        It(pill(r["handle"], fnt("ExtraBold", 58), LIME + (255,), NEG), 540, 1250, t0 + 1.2, anim="pop"),
        It(txt(r["contacto"], fnt("Bold", 42), BLANCO, 1000), 540, 1375, t0 + 1.6, anim="fade"),
        It(sello(BLANCO, LIME), 220, 1470, t0 + 2.0, anim="up", cx=False),
    ]
    return D, runner(bg, items, post=post), 3.4


# ------------------------------------------------------------------ 07 FUENTES & ROSSELLÓ · suave
def b_fuentes(r):
    D = 14.0
    LINO, TEAL, INK = (244, 250, 250), (22, 124, 134), (18, 66, 74)
    base = grad(W, H, LINO, (222, 240, 242))
    blobs = Image.new("RGBA", (W + 400, H + 400), (0, 0, 0, 0))
    db = ImageDraw.Draw(blobs)
    db.ellipse((60, 160, 760, 860), fill=(120, 205, 212, 60))
    db.ellipse((700, 800, 1440, 1540), fill=(22, 124, 134, 40))
    db.ellipse((200, 1500, 900, 2200), fill=(150, 220, 226, 70))
    blobs = blobs.filter(ImageFilter.GaussianBlur(40))
    ph = [foto("fuentesrossello", n) for n in ("1", "2", "3")]
    specs = [(70, 470, 600, 400, 0.8), (560, 650, 450, 560, 1.6), (70, 960, 520, 340, 2.4)]
    masks = [rmask(s[2], s[3], 44) for s in specs]
    sombras = []
    for (x, y, w, h, _) in specs:
        sh = Image.new("RGBA", (w + 40, h + 40), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle((20, 26, w + 20, h + 26), radius=44, fill=(18, 66, 74, 70))
        sombras.append(sh.filter(ImageFilter.GaussianBlur(14)))

    def bg(t):
        img = base.copy()
        paste(img, blobs, -200 + 30 * math.sin(t * 0.5), -200 + 40 * math.cos(t * 0.4), 1.0)
        return img

    def pre(img, t):
        for i, (x, y, w, h, t0) in enumerate(specs):
            if t < t0 or t > 11.2:
                continue
            a = c01((t - t0) / 0.6) * (1 - c01((t - 10.8) / 0.4))
            dy = 70 * (1 - eo((t - t0) / 0.8)) + 9 * math.sin(t * 1.3 + i * 2)
            lay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
            lay.paste(kb(ph[i], w, h, t - t0, 12, 1.0, 1.12), (0, 0), masks[i])
            paste(img, sombras[i], x - 20, y - 20 + dy, a)
            paste(img, lay, x, y + dy, a)

    f_t, l_t = fit("Fuentes & Rosselló", "b", 104, 940, 1, 60, "b")
    items = [
        It(txt(l_t, f_t, TEAL, 960), 540, 245, 0.2, anim="up"),
        It(txt(r["etiqueta"], fnt("Medium", 40), INK, 960), 540, 375, 0.5, anim="fade"),
    ]
    f_f = fnt("Medium", 54)
    for i, h in enumerate(r["hechos"]):
        t0 = 3.6 + i * 2.55
        items.append(It(txt(wrap(h, f_f, 880), f_f, INK, 960, lh=1.2), 540, 1370, t0, t0 + 2.2, anim="up", out=0.3))
    t0 = 11.2
    items += [
        It(txt("Gracias", fnt("bi", 210, "bi"), TEAL, 960), 540, 430, t0, anim="up"),
        It(txt(wrap(MENSAJE, fnt("Medium", 56), 820), fnt("Medium", 56), INK, 960, lh=1.2), 540, 740, t0 + 0.5, anim="up"),
        It(pill(r["handle"], fnt("ExtraBold", 40), TEAL + (255,), BLANCO, 36, 18), 540, 990, t0 + 1.0, anim="pop"),
        It(txt(r["contacto"], fnt("Medium", 42), INK, 960), 540, 1100, t0 + 1.4, anim="fade"),
        It(txt("monzon@dentalfuentesyrossello.com", fnt("Medium", 40), INK, 960), 540, 1165, t0 + 1.6, anim="fade"),
        It(sello(INK, TEAL), 220, 1280, t0 + 1.8, anim="up", cx=False),
        It(logo_card("fuentesrossello", 460, 190, outline=TEAL + (255,)), 540, 1400, t0 + 0.6, anim="pop"),
    ]
    return D, runner(bg, items, pre=pre), 4.5


# ------------------------------------------------------------------ 08 TALLERES BLANCO · amarillo Renault
def b_talleres(r):
    D = 11.8
    AMAR, NEG = (255, 204, 0), (14, 14, 14)
    ph = [foto("talleresblanco", "1"), foto("talleresblanco", "2")]
    PY0, PY1 = 250, 860
    poli = [(0, PY0 + 90), (W, PY0), (W, PY1 - 90), (0, PY1)]
    pm = Image.new("L", (W, PY1 - PY0), 0)
    ImageDraw.Draw(pm).polygon([(x, y - PY0) for x, y in poli], fill=255)

    def bg(t):
        img = Image.new("RGB", (W, H), AMAR)
        d = ImageDraw.Draw(img)
        dx = int(-W * (1 - eo((t - 0.1) / 0.7)))
        d.polygon([(x + 16 + dx, y + 16) for x, y in poli], fill=NEG)
        im = kb(ph[0], W, PY1 - PY0, t, D, 1.0, 1.16, 0.5, 0.2)
        if t > 5.4:
            e2 = eio((t - 5.4) / 0.6)
            im2 = kb(ph[1], W, PY1 - PY0, t - 5.4, D, 1.05, 1.16, 0.5, 0.15)
            im.paste(im2.crop((int(W * (1 - e2)), 0, W, PY1 - PY0)), (int(W * (1 - e2)), 0))
        img.paste(im, (dx, PY0), pm)
        if t >= 8.4:
            y = int(lerp(H, 0, eio((t - 8.4) / 0.7)))
            d.rectangle((0, y, W, H), fill=NEG)
        return img

    def post(img, t):
        if 0.9 <= t <= 5.6:
            n = max(1, int(60 * eo((t - 0.9) / 1.6) + 0.5))
            a = c01((t - 0.9) * 4) * (1 - c01((t - 5.2) / 0.4))
            paste(img, txt(str(n), fnt("Black", 440), NEG, 960), 60, 880, a)

    items = [
        It(plate("AÑOS DE TALLERES BLANCO EN MONZÓN", fnt("Black", 38), AMAR, NEG + (255,), 960, 30, 22, "c"), 60, 1360, 2.4, 5.2, anim="right", cx=False),
        It(plate(r["hechos"][0], fnt("Black", 56), AMAR, NEG + (255,), 960, 40, 26), 60, 900, 5.6, 8.3, anim="left", cx=False),
        It(plate(r["hechos"][2], fnt("Black", 56), NEG, BLANCO + (255,), 960, 40, 26), 60, 1160, 6.3, 8.3, anim="right", cx=False),
    ]
    items += cierre(r, 8.9, 490, fnt("Black", 220), fnt("SemiBold", 54), AMAR, BLANCO, AMAR + (255,), NEG, (200, 200, 200), BLANCO,
                    nombre="TALLERES BLANCO", fn=fnt("Black", 84), cn=BLANCO, anim_g="slam")
    items.append(It(logo_card("talleresblanco", 340, 210, None), 540, 245, 9.0, anim="pop"))
    return D, runner(bg, items, post=post), 3.5


# ------------------------------------------------------------------ 09 ALTOARAGÓN · fresco
def b_altoaragon(r):
    D = 12.6
    CREMA, VERDE, VERDE2, AMA = (255, 246, 224), (44, 124, 54), (26, 84, 38), (250, 200, 40)
    ph = [foto("altoaragon", n) for n in ("1", "2", "3")]
    base = Image.new("RGB", (W, H), CREMA)
    d0 = ImageDraw.Draw(base)
    d0.ellipse((560, 1180, 1500, 2120), fill=(230, 242, 214))
    d0.ellipse((-420, 160, 360, 940), fill=(255, 236, 190))
    cent = [(220, 690), (540, 800), (860, 690)]
    DI = 330

    def bg(t):
        img = base.copy()
        if t >= 10.7:
            rad = int(2300 * eio((t - 10.7) / 0.9))
            ImageDraw.Draw(img).ellipse((540 - rad, 1100 - rad, 540 + rad, 1100 + rad), fill=VERDE)
        return img

    def pre(img, t):
        for i, (cx, cy) in enumerate(cent):
            t0 = 0.8 + i * 0.5
            if t < t0 or t > 10.9:
                continue
            a = c01((t - t0) / 0.4) * (1 - c01((t - 10.5) / 0.4))
            s = max(40, int(DI * (0.5 + 0.5 * eb((t - t0) / 0.7))))
            im = kb(ph[i], DI, DI, t - t0, 12, 1.0, 1.16).resize((s, s), Image.BILINEAR)
            lay = Image.new("RGBA", (s + 28, s + 28), (0, 0, 0, 0))
            ImageDraw.Draw(lay).ellipse((0, 0, s + 27, s + 27), fill=AMA + (255,))
            lay.paste(im, (14, 14), omask(s))
            paste(img, lay, cx - (s + 28) / 2, cy - (s + 28) / 2 + 14 * math.sin(t * 1.8 + i * 2), a)

    def post(img, t):
        if 2.5 <= t <= 7.4:
            n = int(100 * eo((t - 2.5) / 1.8) + 0.5)
            a = c01((t - 2.5) * 4) * (1 - c01((t - 7.0) / 0.4))
            paste(img, txt(["+" + str(n)], fnt("Black", 330), VERDE, 960), 60, 1000 + 40 * (1 - eo((t - 2.5) / 0.5)), a)

    def tick(texto):
        f = fnt("Bold", 54)
        lin = wrap(texto, f, 760)[:3]
        lay = Image.new("RGBA", (960, int(f.size * 1.2) * len(lin) + 20), (0, 0, 0, 0))
        dl = ImageDraw.Draw(lay)
        dl.ellipse((10, 10, 100, 100), fill=VERDE + (255,))
        dl.line([(30, 56), (50, 76), (82, 36)], fill=BLANCO + (255,), width=12, joint="curve")
        lay.alpha_composite(txt(lin, f, VERDE2, 800, "l", lh=1.2), (130, 6))
        return lay

    items = [
        It(txt("SUPERMERCADOS", fnt("Bold", 46), VERDE, 960, track=9), 540, 250, 0.1, anim="fade"),
        It(txt("ALTOARAGÓN", fnt("Black", 126), VERDE, 1000), 540, 300, 0.3, anim="up"),
        It(txt("años alimentando a Huesca", fnt("Black", 62), VERDE2, 960), 540, 1330, 3.0, 7.0, anim="up"),
        It(tick(r["hechos"][0]), 60, 1020, 7.5, 10.6, anim="left", cx=False),
        It(tick(r["hechos"][2]), 60, 1230, 8.3, 10.6, anim="left", cx=False),
    ]
    items += cierre(r, 11.1, 460, fnt("Black", 200), fnt("SemiBold", 54), BLANCO, BLANCO, AMA + (255,), VERDE2, (225, 245, 225), BLANCO,
                    nombre="Supermercados Altoaragón", fn=fnt("Bold", 70), cn=AMA, anim_g="pop")
    items.append(It(logo_card("altoaragon", 480, 190, pad=14), 540, 250, 11.6, anim="pop"))
    return D, runner(bg, items, pre=pre, post=post), 3.6


# ------------------------------------------------------------------ 10 ALUMBRA · energía
def b_alumbra(r):
    D = 27.6
    NAR, MOR = (244, 112, 28), (104, 40, 146)
    base = grad(W, H, NAR, MOR, diag=True).convert("RGBA")
    ORG = (930, 330)
    CREMA = (255, 240, 214)

    def bg(t):
        img = base.copy()
        ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)
        N = 14
        for i in range(N):
            a0 = t * 0.12 + i * 2 * math.pi / N
            a1 = a0 + math.pi / N * 0.8
            d.polygon([ORG, (ORG[0] + 2600 * math.cos(a0), ORG[1] + 2600 * math.sin(a0)),
                       (ORG[0] + 2600 * math.cos(a1), ORG[1] + 2600 * math.sin(a1))], fill=(255, 255, 255, 30))
        d.ellipse((ORG[0] - 210, ORG[1] - 210, ORG[0] + 210, ORG[1] + 210), fill=(255, 255, 255, 40))
        img.alpha_composite(ov)
        return img.convert("RGB")

    # fotos de su web: (nombre, x, y, w, h, t0, t1)
    fotos = [("hogar", 100, 420, 880, 520, 3.9, 9.0), ("bateria", 100, 420, 880, 400, 9.3, 14.7),
             ("parque", 100, 420, 880, 500, 14.9, 20.4), ("industria", 100, 420, 880, 500, 17.9, 23.3)]
    ph = {n: foto("alumbra", n) for n, *_ in fotos}
    mk = {n: rmask(w, h, 44) for n, x, y, w, h, *_ in fotos}

    def pre(img, t):
        for n, x, y, w, h, t0, t1 in fotos:
            if t < t0 or t > t1 + 0.4:
                continue
            a = c01((t - t0) / 0.5) * (1 - c01((t - t1) / 0.4))
            dy = 60 * (1 - eo((t - t0) / 0.7))
            lay = Image.new("RGBA", (w + 16, h + 16), (255, 255, 255, 255))
            lay = rr(w + 16, h + 16, (255, 255, 255, 255), 52)
            lay.paste(kb(ph[n], w, h, t - t0, t1 - t0 + 1, 1.0, 1.1), (8, 8), mk[n])
            paste(img, lay, x - 8, y - 8 + dy, a)

    def tx(s, peso, tam, col=BLANCO, w=960, **k):
        f = fnt(peso, tam)
        return txt(wrap(s, f, w - 40) if isinstance(s, str) else s, f, col, w, **k)

    sh = ((60, 10, 90, 150), 5, 6)
    chip = lambda s, t, w=900: plate(s, fnt("Bold", 40), MOR, BLANCO + (255,), w, r=44, align="c", px=26, py=16)
    items = []
    # 1 · presentación
    items += [
        It(logo_card("alumbra", 600, 240, pad=16), 540, 330, 0.1, 3.7, anim="pop"),
        It(tx(["ENERGÍA SOLAR", "Y LUZ 100 % VERDE"], "Black", 100, lh=1.0, sombra=sh), 540, 690, 0.5, 3.7, anim="up"),
        It(tx("Hogares · Empresas · Parques solares", "SemiBold", 46), 540, 1010, 1.0, 3.7, anim="fade"),
        It(tx("+20.000", "Black", 170, sombra=sh), 540, 1170, 1.5, 3.7, anim="slam"),
        It(tx("usuarios ya tienen su luz con Alumbra · 4,6 en Google", "SemiBold", 44), 540, 1410, 1.9, 3.7, anim="up"),
    ]
    # 2 · hogares
    items += [
        It(pill("PARA TU CASA", fnt("ExtraBold", 40), BLANCO + (255,), MOR, 40, 14), 540, 300, 3.8, 9.0, anim="pop"),
        It(tx("alumbra Conecta", "Black", 96, sombra=sh), 540, 965, 4.3, 9.0, anim="up"),
        It(tx("Placas solares + batería incluida", "SemiBold", 48), 540, 1080, 4.7, 9.0, anim="fade"),
        It(tx("desde 5.900 €", "Black", 124, sombra=sh), 540, 1155, 5.1, 9.0, anim="slam"),
        It(tx("+ IVA · 8 paneles · 4,76 kWp", "Medium", 40), 540, 1310, 5.5, 9.0, anim="fade"),
        It(chip("Deducción de hasta el 60 % en el IRPF", 0), 540, 1395, 6.3, 9.0, anim="left"),
        It(chip("Bonificación del IBI según tu ayuntamiento", 0), 540, 1490, 6.9, 9.0, anim="right"),
    ]
    # 3 · batería
    items += [
        It(pill("SIN TEJADO · SIN PLACAS", fnt("ExtraBold", 40), BLANCO + (255,), MOR, 40, 14), 540, 300, 9.3, 14.7, anim="pop"),
        It(tx("BaterIA SGI", "Black", 104, sombra=sh), 540, 860, 9.6, 14.7, anim="up"),
        It(tx("Fotovoltaica para los que no tienen tejado", "Bold", 46), 540, 985, 10.0, 14.7, anim="fade"),
        It(chip("1 · Se carga cuando la luz es barata", 0), 540, 1140, 10.4, 12.5, anim="left"),
        It(chip("2 · La usa tu casa cuando el precio sube", 0), 540, 1255, 11.0, 12.5, anim="right"),
        It(chip("3 · Respaldo si se va la luz", 0), 540, 1370, 11.6, 12.5, anim="left"),
        It(tx("−30 %", "Black", 230, sombra=sh), 540, 1100, 12.8, 14.7, anim="slam"),
        It(tx("en tu factura de la luz*", "Bold", 54), 540, 1370, 13.1, 14.7, anim="up"),
        It(tx("BaterIA desde 2.556 € antes de descuentos", "Medium", 38), 540, 1470, 13.3, 14.7, anim="fade"),
        It(tx("*Según Alumbra Energía", "Medium", 32, col=CREMA), 540, 1540, 13.4, 14.7, anim="fade"),
    ]
    # 4 · empresas y parques
    items += [
        It(pill("EN NUESTRA TIERRA", fnt("ExtraBold", 40), BLANCO + (255,), MOR, 40, 14), 540, 300, 14.9, 23.3, anim="pop"),
        It(tx("Parque solar El Cascabel", "Bold", 58), 540, 965, 15.2, 17.6, anim="up"),
        It(tx("3,07 MWp", "Black", 190, sombra=sh), 540, 1055, 15.4, 17.6, anim="slam"),
        It(tx("Monzón · 203 seguidores solares", "Medium", 44), 540, 1295, 15.8, 17.6, anim="fade"),
        It(tx("Litera Meat · Binéfar", "Bold", 58), 540, 965, 17.9, 20.4, anim="up"),
        It(tx("4,79 MWp", "Black", 190, sombra=sh), 540, 1055, 18.1, 20.4, anim="slam"),
        It(tx("sobre suelo · el centro cubre el 40 % de su consumo con sol propio", "Medium", 42), 540, 1295, 18.5, 20.4, anim="fade"),
        It(tx("alumbra SinInversión", "Bold", 58), 540, 965, 20.6, 23.3, anim="up"),
        It(tx("0 €", "Black", 190, sombra=sh), 540, 1055, 20.8, 23.3, anim="slam"),
        It(tx("para empresas desde 20 kWp: el ahorro paga tu instalación", "Medium", 42), 540, 1295, 21.2, 23.3, anim="fade"),
    ]
    items += cierre(r, 23.5, 500, fnt("Black", 210), fnt("SemiBold", 54), BLANCO, BLANCO, BLANCO + (255,), MOR, BLANCO, BLANCO,
                    nombre="ALUMBRA ENERGÍA", fn=fnt("Black", 76), cn=(255, 232, 160), anim_g="slam")
    items.append(It(logo_card("alumbra", 500, 200, pad=14), 540, 255, 23.7, anim="pop"))
    return D, runner(bg, items, pre=pre), 1.8


# ------------------------------------------------------------------ 11 SÚMATE 2028 · llamada a nuevos sponsors
def b_sumate(r):
    D = 23.0
    NAVY, NAVY2, ORO, CIAN = (8, 30, 66), (20, 54, 108), (255, 211, 122), (60, 205, 245)
    base = grad(W, H, (10, 38, 84), (4, 16, 40))
    def _f(n, fb):
        return n if (AQUI / "fotos" / "club" / f"{n}.jpg").exists() else fb

    # Fotos de fondo: si existen fotos/club/hook.jpg, beneficios.jpg o cierre.jpg (corredores de bici), se usan en su tramo
    segs = [(0, 3.0, _f("hook", "peloton"), .62, .5, .55), (3.0, 9.6, None, 0, .5, .5),
            (9.6, 14.4, None, 0, .5, .5), (14.4, 17.6, _f("beneficios", None), .68, .5, .45), (17.6, D, _f("cierre", None), .72, .5, .4)]
    azul = Image.new("RGB", (W, H), (6, 24, 56))

    def render(i, t):
        s0, e0, n, dim, px, py = segs[i]
        img = base.copy()
        if n:
            img = kb(foto("club", n), W, H, t - s0, e0 - s0 + 0.4, 1.0, 1.1, px, py)
            img = Image.blend(img, azul, dim)
        img = img.convert("RGBA")
        ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)
        for k in range(7):
            x = ((k * 240 + t * 55) % (W + 600)) - 300
            d.polygon([(x, 0), (x + 90, 0), (x - 500 + 90, H), (x - 500, H)], fill=(255, 255, 255, 10))
        img.alpha_composite(ov)
        return img.convert("RGB")

    def bg(t):
        i = max(k for k, sg in enumerate(segs) if sg[0] <= t)
        img = render(i, t)
        if i > 0 and t - segs[i][0] < 0.4:
            img = Image.blend(render(i - 1, segs[i - 1][1] - 0.001), img, eio((t - segs[i][0]) / 0.4))
        return img

    def fnum(n):
        return f"{int(n):,}".replace(",", ".")

    items = [
        It(txt("EQUIPO CICLISTA · CC HINACO PRATS", fnt("Bold", 38), ORO, 960, track=6), 540, 330, 0.2, 2.9, anim="fade"),
        It(txt("¿TU MARCA", fnt("Black", 170), BLANCO, 1000), 540, 470, 0.5, 2.9, anim="slam"),
        It(txt("EN 2028?", fnt("Black", 170), ORO, 1000), 540, 660, 1.0, 2.9, anim="slam"),
        It(logo_club(250), 540, 930, 1.5, 2.9, anim="pop"),
        It(txt(wrap("Buscamos sponsors para nuestro equipo ciclista en 2028", fnt("SemiBold", 52), 820), fnt("SemiBold", 52), BLANCO, 1000), 540, 1240, 1.9, 2.9, anim="up"),
    ]
    # cifras
    stats = [(65, "", "carreras en 2026, en 8 provincias"), (32, "", "podios, 10 de ellos victorias"),
             (4987, "", "km recorridos en competición"), (20000, "+", "reproducciones en Instagram en 2 meses")]
    CWd, CHt = 460, 290
    pos = [(70, 580), (550, 580), (70, 890), (550, 890)]
    items.append(It(txt("NUESTRO 2026 EN CIFRAS", fnt("Black", 66), BLANCO, 1000), 540, 390, 3.1, 9.4, anim="up"))
    t_stat = []
    for k, ((val, pre_, lab), (x, y)) in enumerate(zip(stats, pos)):
        t0 = 3.5 + k * 0.8
        t_stat.append((t0, val, pre_, x + CWd / 2, y))
        card = rr(CWd, CHt, NAVY2 + (255,), 30, CIAN + (255,), 3)
        fl = fnt("Medium", 40)
        card.alpha_composite(txt(wrap(lab, fl, CWd - 60), fl, BLANCO, CWd), (0, 190))
        items.append(It(card, x, y, t0, 9.4, anim="pop", cx=False, dur=0.45))
    items += [
        It(txt("6 de cada 10 en nuestra audiencia", fnt("Bold", 46), BLANCO, 980), 540, 1250, 7.0, 9.4, anim="up"),
        It(txt("tienen entre 35 y 54 años", fnt("Bold", 46), ORO, 980), 540, 1310, 7.3, 9.4, anim="up"),
        It(txt("Monzón · Zaragoza · Lleida · Barbastro · Huesca", fnt("Medium", 38), (190, 210, 240), 980), 540, 1405, 7.8, 9.4, anim="fade"),
    ]

    def post(img, t):
        for t0, val, pre_, cx, y in t_stat:
            if t0 + 0.2 <= t <= 9.4 + 0.3:
                p = eo((t - t0 - 0.2) / 1.1)
                a = c01((t - t0) * 4) * (1 - c01((t - 9.4) / 0.3))
                n = pre_ + fnum(val * p)
                f = fnt("Black", 120 if len(n) < 6 else 100)
                paste(img, txt(n, f, ORO, 460), cx - 230, y + 40, a)

    # carrusel: cómo luce el maillot con los sponsors
    def tarjeta(n, pie):
        im = Image.open(AQUI / "fotos" / "club" / f"{n}.jpg").convert("RGB").resize((900, 900), Image.LANCZOS).convert("RGBA")
        m = Image.new("L", (900, 900), 0)
        ImageDraw.Draw(m).rounded_rectangle((0, 0, 899, 899), 40, fill=255)
        c = Image.new("RGBA", (900, 980), (0, 0, 0, 0))
        c.paste(im, (0, 0), m)
        ImageDraw.Draw(c).rounded_rectangle((0, 0, 899, 899), 40, outline=ORO + (255,), width=5)
        return c
    items += [
        It(txt("ASÍ LUCE TU MARCA", fnt("Black", 70), BLANCO, 1000), 540, 330, 9.7, 14.3, anim="up"),
        It(tarjeta("equipo-ruta", ""), 90, 450, 10.0, 12.3, anim="left", cx=False, dur=0.45),
        It(tarjeta("equipo-mtb", ""), 90, 450, 12.3, 14.3, anim="right", cx=False, dur=0.45),
        It(txt("En ruta y en MTB, con los logos de", fnt("SemiBold", 44), BLANCO, 1000), 540, 1380, 10.4, 14.3, anim="up"),
        It(txt("nuestros sponsors en el maillot", fnt("SemiBold", 44), ORO, 1000), 540, 1440, 10.6, 14.3, anim="up"),
    ]

    # ventajas
    items.append(It(txt("QUÉ GANA TU MARCA", fnt("Black", 68), BLANCO, 1000), 540, 420, 14.4, 17.4, anim="up"))
    ventajas = ["Tu logo en la equipación del equipo", "Tu logo en el cierre de cada crónica de carrera", "Un reel como este, para tu marca"]
    f_v = fnt("Bold", 52)
    for i, v in enumerate(ventajas):
        bar = rr(960, 190, NAVY2 + (255,), 36, CIAN + (255,), 3)
        c = rr(120, 120, ORO + (255,), 60)
        c.alpha_composite(txt(str(i + 1), fnt("Black", 80), NAVY, 120), (0, 6))
        bar.alpha_composite(c, (36, 35))
        lin = wrap(v, f_v, 700)[:3]
        t_ = txt(lin, f_v, BLANCO, 720, "l", lh=1.12)
        bar.alpha_composite(t_, (190, max(8, (190 - t_.height) // 2 + 2)))
        items.append(It(bar, 60, 560 + i * 235, 14.7 + i * 0.5, 17.4, anim="left" if i % 2 == 0 else "right", cx=False, dur=0.45))
    # logos + llamada
    items.append(It(txt("YA CONFÍAN EN NOSOTROS", fnt("Bold", 40), ORO, 960, track=6), 540, 340, 17.6, anim="fade"))
    orden = ["hinaco", "huescalamagia", "pratsadvocats", "logicinca", "pedalstore", "fuentesrossello",
             "talleresblanco", "altoaragon", "alumbra"]
    cw, ch, gap = 180, 112, 14
    x0 = 540 - (5 * cw + 4 * gap) / 2
    for k in range(10):
        x = x0 + (k % 5) * (cw + gap)
        y = 420 + (k // 5) * (ch + gap)
        if k < 9:
            c = logo_card(orden[k], cw, ch, (NAVY2 if orden[k] == "talleresblanco" else BLANCO) + (255,), 20, 12)
            items.append(It(c, x, y, 17.7 + k * 0.12, anim="slam", cx=False, dur=0.3))
        else:
            c = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
            d = ImageDraw.Draw(c)
            for xx in range(18, cw - 18, 24):
                d.line((xx, 3, min(xx + 14, cw - 18), 3), fill=ORO + (255,), width=4)
                d.line((xx, ch - 4, min(xx + 14, cw - 18), ch - 4), fill=ORO + (255,), width=4)
            for yy in range(14, ch - 14, 22):
                d.line((3, yy, 3, min(yy + 12, ch - 14)), fill=ORO + (255,), width=4)
                d.line((cw - 4, yy, cw - 4, min(yy + 12, ch - 14)), fill=ORO + (255,), width=4)
            c.alpha_composite(txt("TU LOGO", fnt("Black", 36), ORO, cw), (0, 30))
            items.append(It(c, x, y, 19.0, anim="pop", cx=False, dur=0.5))
    items += [
        It(txt("SÚMATE AL", fnt("Black", 110), BLANCO, 1000), 540, 760, 19.4, anim="slam", dur=0.35),
        It(txt("PROYECTO 2028", fnt("Black", 110), ORO, 1000), 540, 880, 19.7, anim="slam", dur=0.35),
        It(txt("Escríbenos por mensaje directo", fnt("SemiBold", 48), BLANCO, 1000), 540, 1050, 20.2, anim="up"),
        It(pill(r["handle"], fnt("ExtraBold", 46), ORO + (255,), NAVY, 40, 18), 540, 1130, 20.5, anim="pop"),
        It(txt(r["contacto"], fnt("Bold", 46), BLANCO, 1000), 540, 1260, 20.9, anim="fade"),
        It(sello(BLANCO, ORO), 220, 1390, 21.3, anim="up", cx=False),
    ]
    return D, runner(bg, items, post=post), 2.4


BUILD = {
    "hinaco": b_hinaco, "huescalamagia": b_huesca, "pratsadvocats": b_prats, "club": b_club, "logicinca": b_logicinca,
    "pedalstore": b_pedal, "fuentesrossello": b_fuentes, "talleresblanco": b_talleres, "altoaragon": b_altoaragon, "alumbra": b_alumbra,
    "sumate2028": b_sumate,
}


def renderizar(r, num):
    D, fn, tcover = BUILD[r["clave"]](r)
    destino = AQUI / "videos"
    destino.mkdir(exist_ok=True)
    salida = destino / f"{num:02d}-{r['clave']}.mp4"
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
           "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-shortest",
           "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-profile:v", "high", "-movflags", "+faststart",
           "-c:a", "aac", "-b:a", "96k", "-t", f"{D}", str(salida)]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for n in range(int(D * FPS)):
        p.stdin.write(fn(n / FPS).tobytes())
    p.stdin.close()
    if p.wait() != 0:
        raise SystemExit(f"ffmpeg falló con {r['clave']}")
    fn(tcover).save(destino / f"{num:02d}-{r['clave']}-portada.jpg", quality=88)
    return salida


def muestras(r, tiempos):
    _, fn, _ = BUILD[r["clave"]](r)
    d = Path(os.environ.get("REEL_MUESTRAS", AQUI / "_muestras"))
    d.mkdir(parents=True, exist_ok=True)
    for t in tiempos:
        fn(float(t)).save(d / f"{r['clave']}_{float(t):05.2f}.png")


if __name__ == "__main__":
    argv = sys.argv[1:]
    mues = None
    if "--muestra" in argv:
        i = argv.index("--muestra")
        mues = argv[i + 1].split(",")
        argv = argv[:i] + argv[i + 2:]
    solo = argv[0] if argv else None
    for i, r in enumerate(REELS, 1):
        if solo and r["clave"] != solo:
            continue
        if mues:
            muestras(r, mues)
            continue
        print("→", r["clave"], flush=True)
        print("  ", renderizar(r, i), flush=True)
    if not mues:
        escribir_captions()
