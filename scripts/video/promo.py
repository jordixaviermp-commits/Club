import sys, subprocess, math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H, FPS = 1080, 1350, 30
SP = '/tmp/claude-0/s/366230217730/scratchpad/'
PH = SP + 'fotos/'
FD = '/usr/share/fonts/opentype/inter/'
CYAN = (44, 198, 242)
DARK = (21, 48, 61)
MID = (40, 69, 86)
WHITE = (255, 255, 255)
FADE = 0.5


def font(w, s):
    return ImageFont.truetype(FD + f'InterDisplay-{w}.otf', s)


def ease(x):
    x = max(0.0, min(1.0, x))
    return 1 - (1 - x) ** 3


# ---------- photos ----------
_cache = {}
def photo(name):
    if name not in _cache:
        _cache[name] = Image.open(PH + name).convert('RGB')
    return _cache[name]


def cover(img, t, dur, zoom=(1.06, 1.18), fx=(0.5, 0.5), fy=(0.5, 0.5)):
    """Ken Burns: cover-fit crop with slow zoom and pan. fx/fy = start/end focus (0..1)."""
    p = t / dur
    z = zoom[0] + (zoom[1] - zoom[0]) * p
    iw, ih = img.size
    base = max(W / iw, H / ih)
    cw, ch = W / (base * z), H / (base * z)
    cx = fx[0] + (fx[1] - fx[0]) * p
    cy = fy[0] + (fy[1] - fy[0]) * p
    x0 = (iw - cw) * cx
    y0 = (ih - ch) * cy
    return img.resize((W, H), Image.BILINEAR, box=(x0, y0, x0 + cw, y0 + ch))


# ---------- text layers ----------
def shadow_text(draw_fn, size, blur=14, op=140):
    lay = Image.new('RGBA', size, (0, 0, 0, 0))
    sh = Image.new('RGBA', size, (0, 0, 0, 0))
    draw_fn(ImageDraw.Draw(sh), (0, 0, 0, op), 4)
    sh = sh.filter(ImageFilter.GaussianBlur(blur))
    lay.alpha_composite(sh)
    draw_fn(ImageDraw.Draw(lay), None, 0)
    return lay


def wrap(draw, text, f, maxw):
    out, line = [], ''
    for w in text.split(' '):
        tr = (line + ' ' + w).strip()
        if draw.textlength(tr, font=f) <= maxw:
            line = tr
        else:
            out.append(line); line = w
    out.append(line)
    return out


def text_layer(text, f, color=WHITE, maxw=W - 190, lh=1.08, align='left', shadow=True):
    d0 = ImageDraw.Draw(Image.new('RGB', (4, 4)))
    lines = []
    for para in text.split('\n'):
        lines += wrap(d0, para, f, maxw)
    asc = f.size
    h = int(len(lines) * asc * lh + 30)
    pad = 40
    size = (maxw + pad * 2, h + pad)

    def draw(d, sc, off):
        y = pad // 2
        for ln in lines:
            tw = d0.textlength(ln, font=f)
            x = pad if align == 'left' else (size[0] - tw) / 2
            d.text((x, y + off), ln, font=f, fill=sc or color + (255,))
            y += asc * lh

    lay = shadow_text(draw, size) if shadow else None
    if lay is None:
        lay = Image.new('RGBA', size, (0, 0, 0, 0)); draw(ImageDraw.Draw(lay), None, 0)
    return lay, pad


def kicker_layer(text, color=CYAN, size=34, spacing=7):
    f = font('Bold', size)
    d0 = ImageDraw.Draw(Image.new('RGB', (4, 4)))
    tw = sum(d0.textlength(c, font=f) + spacing for c in text)
    sz = (int(tw) + 80, size + 60)

    def draw(d, sc, off):
        x = 40
        for c in text:
            d.text((x, 20 + off), c, font=f, fill=sc or color + (255,))
            x += d0.textlength(c, font=f) + spacing

    return shadow_text(draw, sz, blur=5, op=235), 40


def overlay_grad(top=0.45, bottom=0.88, bstart=0.38, color=(10, 24, 31)):
    a = np.zeros((H, 1), dtype=np.float32)
    ys = np.linspace(0, 1, H)
    a[:, 0] = np.clip((0.22 - ys) / 0.22, 0, 1) * top
    a[:, 0] = np.maximum(a[:, 0], np.clip((ys - bstart) / (1 - bstart), 0, 1) ** 1.3 * bottom)
    return a, np.array(color, dtype=np.float32)


def apply_grad(img, g):
    a, col = g
    arr = np.asarray(img, dtype=np.float32)
    arr = arr * (1 - a[:, :, None]) + col * a[:, :, None]
    return Image.fromarray(arr.astype(np.uint8))


def put(frame, lay, x, y, alpha):
    if alpha <= 0:
        return
    if alpha < 1:
        r, g, b, a = lay.split()
        a = a.point(lambda v: int(v * alpha))
        lay = Image.merge('RGBA', (r, g, b, a))
    frame.paste(lay, (int(x), int(y)), lay)


# ---------- logo / sponsors ----------
LOGO = Image.open('/home/user/Club/icons/logo.png').convert('RGBA')


def logo(sz):
    return LOGO.resize((sz, sz), Image.LANCZOS)


def tile(name, w=300, h=190):
    im = Image.open(SP + 'spons/' + name + '.png').convert('RGBA')
    bg = Image.new('RGBA', im.size, (255, 255, 255, 255)); bg.alpha_composite(im)
    bg = bg.convert('RGB').resize((w, h), Image.LANCZOS)
    m = Image.new('L', (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, w - 1, h - 1), 22, fill=255)
    out = bg.convert('RGBA'); out.putalpha(m)
    return out


# ---------- scene builders ----------
# each scene: dict(dur, render(frame_t) -> RGB Image)
def photo_scene(name, dur, items, zoom=(1.06, 1.18), fx=(0.5, 0.5), fy=(0.5, 0.5), grad=None, show_logo=False):
    img = photo(name)
    g = overlay_grad(**(grad or {}))
    built = []
    for it in items:
        lay, pad = it['layer']
        built.append((lay, pad, it))
    lg = logo(120) if show_logo else None

    def render(t):
        fr = apply_grad(cover(img, t, dur, zoom, fx, fy), g).convert('RGBA')
        for lay, pad, it in built:
            p = ease((t - it['at']) / 0.7)
            put(fr, lay, it['x'] - pad, it['y'] - pad + (1 - p) * 38, p)
        if lg is not None:
            put(fr, lg, 80, 90, ease(t / 0.6))
        return fr.convert('RGB')

    return dict(dur=dur, render=render)


def item(layer, x, y, at):
    return dict(layer=layer, x=x, y=y, at=at)


def stats_scene(dur):
    bg = Image.new('RGB', (W, H))
    arr = np.zeros((H, W, 3), dtype=np.float32)
    ys = np.linspace(0, 1, H)[:, None]
    arr[:] = (np.array(DARK) * (1 - ys) + np.array(MID) * ys)[:, None, :].reshape(H, 1, 3)
    bg = Image.fromarray(arr.astype(np.uint8))
    d = ImageDraw.Draw(bg)
    # soft diagonal stripes
    for k in range(-4, 8):
        d.polygon([(k * 260, H), (k * 260 + 120, H), (k * 260 + 120 + 700, 0), (k * 260 + 700, 0)], fill=None)
    kick, kp = kicker_layer('EL CLUB EN CIFRAS')
    stats = [(1988, '', 'año de fundación'), (150, '+', 'socios activos'), (35, '+', 'años de historia'), (3, '', 'disciplinas')]
    fnum, flab = font('Black', 150), font('Medium', 38)
    cells = [(90, 480), (570, 480), (90, 880), (570, 880)]

    def render(t):
        fr = bg.copy().convert('RGBA')
        put(fr, kick, 90 - kp, 170 - kp, ease(t / 0.5))
        title, tp = TEXT_STATS_TITLE
        put(fr, title, 90 - tp, 230 - tp + (1 - ease(t / 0.6)) * 30, ease(t / 0.6))
        for i, ((val, pre, lab), (cx, cy)) in enumerate(zip(stats, cells)):
            at = 0.5 + i * 0.35
            p = ease((t - at) / 1.1)
            if p <= 0:
                continue
            v = int(round(val * p)) if val != 1988 else int(round(1900 + 88 * p))
            lay = Image.new('RGBA', (470, 330), (0, 0, 0, 0))
            dd = ImageDraw.Draw(lay)
            dd.text((0, 0), f'{pre}{v}', font=fnum, fill=CYAN + (255,))
            dd.rounded_rectangle((4, 180, 84, 188), 4, fill=WHITE + (255,))
            dd.text((0, 210), lab, font=flab, fill=WHITE + (235,))
            put(fr, lay, cx, cy + (1 - p) * 30, min(1, p * 1.6))
        return fr.convert('RGB')

    return dict(dur=dur, render=render)


TEXT_STATS_TITLE = text_layer('Más de 35 años\nde pasión', font('ExtraBold', 70), shadow=False)


def cta_scene(dur):
    arr = np.zeros((H, W, 3), dtype=np.float32)
    ys = np.linspace(0, 1, H)[:, None]
    arr[:] = (np.array(DARK) * (1 - ys) + np.array(MID) * ys)[:, None, :].reshape(H, 1, 3)
    bg = Image.fromarray(arr.astype(np.uint8))
    lg = logo(170)
    title, tp = text_layer('¿Listo para unirte al equipo?', font('ExtraBold', 74), align='left', shadow=False)
    sub, sp_ = text_layer('Más de 150 ciclistas apasionados.\nCarretera, montaña o duatlón: hay un sitio para ti.', font('Medium', 38), color=(215, 232, 240), shadow=False, lh=1.25)
    btn = Image.new('RGBA', (560, 118), (0, 0, 0, 0))
    ImageDraw.Draw(btn).rounded_rectangle((0, 0, 559, 117), 59, fill=CYAN + (255,))
    ImageDraw.Draw(btn).text((280, 59), 'Hazte socio', font=font('ExtraBold', 52), fill=DARK + (255,), anchor='mm')
    url, up = text_layer('clubciclistamonzon.com', font('SemiBold', 40), color=CYAN, shadow=False)
    names = ['hinaco', 'supermercado-alto-aragon', 'recambios-revenga', 'big-mat-ochoa', 'fuentes-rosello', 'alumbra', 'ciria', 'rpm', 'proyd']
    tiles = [tile(n, 290, 96) for n in names]
    wl, wp = text_layer('CON EL APOYO DE', font('Bold', 28), color=(160, 190, 205), shadow=False)

    def render(t):
        fr = bg.copy().convert('RGBA')
        put(fr, lg, 90, 110 + (1 - ease(t / 0.6)) * 20, ease(t / 0.6))
        put(fr, title, 90 - tp, 330 - tp + (1 - ease((t - 0.2) / 0.6)) * 30, ease((t - 0.2) / 0.6))
        put(fr, sub, 90 - sp_, 560 - sp_ + (1 - ease((t - 0.5) / 0.6)) * 30, ease((t - 0.5) / 0.6))
        pb = ease((t - 0.9) / 0.5)
        s = 0.9 + 0.1 * pb
        b2 = btn.resize((int(560 * s), int(118 * s)), Image.LANCZOS)
        put(fr, b2, 90 + (560 - b2.width) / 2, 730 + (118 - b2.height) / 2, pb)
        put(fr, url, 90 - up, 880 - up, ease((t - 1.1) / 0.5))
        put(fr, wl, 90 - wp, 960 - wp, ease((t - 1.4) / 0.5))
        for i, tl in enumerate(tiles):
            p = ease((t - 1.5 - i * 0.07) / 0.45)
            put(fr, tl, 90 + (i % 3) * 305 - 0, 1010 + (i // 3) * 108 + (1 - p) * 16, p)
        return fr.convert('RGB')

    return dict(dur=dur, render=render)


# ---------- storyboard ----------
BIG = font('ExtraBold', 88)
MED = font('ExtraBold', 76)
SUB = font('Medium', 40)


def T(text, f, **k):
    return text_layer(text, f, **k)


def K(text):
    return kicker_layer(text)


scenes = [
    photo_scene('hero-main.jpg', 4.2, [
        item(K('CLUB CICLISTA MONZÓN · ARAGÓN'), 90, 640, 0.4),
        item(T('Pedaleando\njuntos\ndesde 1988', font('Black', 118), lh=1.0), 90, 700, 0.7),
        item(T('Carretera, montaña y duatlón\nen el corazón del Cinca Medio', SUB, lh=1.25), 90, 1110, 1.4),
    ], zoom=(1.0, 1.1), fx=(0.12, 0.42), show_logo=True, grad=dict(bstart=0.42)),
    photo_scene('foto05.jpg', 4.0, [
        item(K('1979'), 90, 830, 0.3),
        item(T('Todo empezó con seis amigos y una bicicleta', MED, lh=1.05), 90, 900, 0.5),
        item(T('Domingos por los caminos del Cinca Medio,\nsaliendo de la vieja azucarera de Monzón', SUB, lh=1.25), 90, 1140, 1.1),
    ], fx=(0.3, 0.6), grad=dict(bstart=0.5)),
    photo_scene('galeria61.jpg', 4.0, [
        item(K('ENERO DE 1988'), 90, 830, 0.3),
        item(T('Nace el Club Ciclista Boscos Monzón', MED, lh=1.05), 90, 900, 0.5),
        item(T('Más de 150 socios en su primer año', SUB), 90, 1130, 1.1),
    ], zoom=(1.0, 1.1), fx=(0.2, 0.7), grad=dict(bstart=0.5)),
    stats_scene(4.0),
    photo_scene('galeria07.jpg', 3.2, [
        item(K('01 · CARRETERA'), 90, 870, 0.2),
        item(T('Salidas semanales y\ncompetición por toda Aragón', font('ExtraBold', 62), lh=1.1), 90, 940, 0.4),
        item(T('Sede del Campeonato de Aragón de carretera 2003', font('Medium', 36)), 90, 1160, 0.9),
    ], zoom=(1.0, 1.1), fx=(0.55, 0.45), grad=dict(bstart=0.55)),
    photo_scene('foto25.jpg', 3.2, [
        item(K('02 · MOUNTAIN BIKE'), 90, 870, 0.2),
        item(T('Campeones de Aragón\ndesde 2005', font('ExtraBold', 62), lh=1.1), 90, 940, 0.4),
        item(T('Rutas por el Pirineo y el Prepirineo aragonés', font('Medium', 36)), 90, 1120, 0.9),
    ], fx=(0.35, 0.65), grad=dict(bstart=0.55)),
    photo_scene('foto40.jpg', 3.2, [
        item(K('03 · DUATLÓN'), 90, 870, 0.2),
        item(T('Segunda división nacional\ndesde 2014', font('ExtraBold', 62), lh=1.1), 90, 940, 0.4),
        item(T('Ciclismo y carrera a pie, en los mejores escenarios', font('Medium', 36)), 90, 1120, 0.9),
    ], fx=(0.5, 0.5), fy=(0.7, 0.3), grad=dict(bstart=0.55)),
    photo_scene('foto15.jpg', 3.6, [
        item(K('PALMARÉS'), 90, 760, 0.2),
        item(T('Trofeo Ciudad de Monzón', font('ExtraBold', 68), lh=1.05), 90, 830, 0.4),
        item(T('Trofeo San Mateo', font('ExtraBold', 68), lh=1.05), 90, 940, 0.8),
        item(T('Pruebas de referencia en el calendario ciclista aragonés', font('Medium', 36)), 90, 1090, 1.3),
    ], fx=(0.5, 0.5), fy=(0.8, 0.2), grad=dict(bstart=0.42)),
    photo_scene('foto50.jpg', 3.4, [
        item(K('POPULAR · SOCIAL · AMATEUR'), 90, 850, 0.2),
        item(T('Sin presión de resultados.\nSolo ganas de rodar.', font('ExtraBold', 66), lh=1.08), 90, 920, 0.4),
        item(T('Salidas sociales, cicloturismo y triatlón amateur', font('Medium', 36)), 90, 1140, 1.0),
    ], fx=(0.4, 0.6), grad=dict(bstart=0.5)),
    cta_scene(6.2),
]

# timeline
starts, acc = [], 0.0
for s in scenes:
    starts.append(acc); acc += s['dur']
TOTAL = acc
N = int(TOTAL * FPS) - 1


def frame_at(t):
    cur = None
    for i, s in enumerate(scenes):
        lt = t - starts[i]
        if lt < 0:
            break
        if lt > s['dur'] + (FADE if i < len(scenes) - 1 else 0):
            continue
        img = s['render'](min(lt, s['dur']) if i < len(scenes) - 1 and lt > s['dur'] else lt)
        if i > 0 and lt < FADE:
            a = ease(lt / FADE)
            img = Image.blend(cur, img, a) if cur is not None else img
        cur = img
    return cur


def main(out, limit=None, only=None):
    cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
           '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
           '-t', f'{TOTAL:.2f}', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-profile:v', 'high',
           '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '128k', '-shortest', out]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for n in range(N if not limit else limit):
        p.stdin.write(frame_at(n / FPS).tobytes())
    p.stdin.close(); p.wait()


if __name__ == '__main__':
    if sys.argv[1] == 'stills':
        for tt in [float(x) for x in sys.argv[3:]]:
            frame_at(tt).save(f'{sys.argv[2]}still_{tt:05.1f}.jpg', quality=88)
    else:
        main(sys.argv[1])
