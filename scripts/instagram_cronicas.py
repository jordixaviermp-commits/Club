#!/usr/bin/env python3
"""Publica solas en Instagram las crónicas que la dirección ha guardado como «lista».

Por cada crónica lista (texto final + 1 o 2 fotos), en este orden:
  1. la reserva en la base («publicando»), para que nunca salga dos veces;
  2. pasa las fotos a JPEG 1080×1350 (4:5, recorte centrado) y las sube a la rama
     `claude/cronicas-instagram` del repositorio público (Meta solo publica desde una URL pública);
  3. publica un carrusel: fotos + vídeo de cierre de patrocinadores, con el texto final y las
     etiquetas de patrocinadores que no estén ya en el texto;
  4. la marca como publicada con el enlace del post (la base borra entonces las fotos) y
     vacía la rama de fotos.
Si algo falla, la crónica queda con el error a la vista de la dirección y no se reintenta sola
(se reintenta al volver a guardarla como lista).

    python3 -I scripts/instagram_cronicas.py --repo /ruta/al/clon/de/Club     # publica
    python3 -I scripts/instagram_cronicas.py --dry-run                         # solo lista y prepara fotos

Sin claves: el proxy del entorno de Claude añade la cabecera de Meta (graph.facebook.com) y
`x-ig-token` para Supabase. Necesita Pillow (pip install pillow).
Salida: una línea por crónica y un resumen. Códigos: 0 bien (o nada que hacer), 2 token no
válido, 1 alguna crónica falló u otro error.
"""
import argparse
import base64
import io
import json
import os
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import instagram_publicar as pub  # noqa: E402
from instagram_captura import supabase_conf  # noqa: E402

REPO_WEB = 'jordixaviermp-commits/Club'
RAMA_FOTOS = 'claude/cronicas-instagram'
VIDEO_CIERRE = f'https://raw.githubusercontent.com/{REPO_WEB}/main/img/cierre-patrocinadores.mp4'
MAX_TEXTO = 2200     # límite de Instagram para el texto de una publicación
MAX_HASHTAGS = 30


def rpc(fn, args=None):
    url, key = supabase_conf()
    body = json.dumps(args or {}).encode()
    r = urllib.request.Request(f'{url}/rest/v1/rpc/{fn}', data=body, method='POST',
                               headers={'apikey': key, 'Authorization': f'Bearer {key}', 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(r, timeout=60) as resp:
            return json.load(resp)
    except urllib.error.HTTPError as e:
        txt = e.read().decode('utf-8', 'replace')[:300]
        raise pub.ApiError(f'Supabase {fn} ({e.code}): {txt}', status=e.code if 'token_no_valido' in txt else None)


def texto_final(texto, tags):
    t = (texto or '').strip()
    extra = [h for h in tags if h and h not in t]
    if extra:
        t = f'{t}\n\n{" ".join(extra)}'
    if len(t) > MAX_TEXTO:
        raise ValueError(f'el texto tiene {len(t)} caracteres y Instagram admite {MAX_TEXTO}: acórtalo')
    if t.count('#') > MAX_HASHTAGS:
        raise ValueError(f'el texto lleva más de {MAX_HASHTAGS} hashtags (Instagram no lo admite)')
    return t


def foto_jpeg(data_url):
    """data:image/…;base64,… → JPEG 1080×1350 (4:5) con recorte centrado, girado según el EXIF."""
    from PIL import Image, ImageOps
    if not str(data_url).startswith('data:image/') or ',' not in data_url:
        raise ValueError('una foto no tiene un formato válido')
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(base64.b64decode(data_url.split(',', 1)[1])))).convert('RGB')
    im = ImageOps.fit(im, (1080, 1350), Image.LANCZOS, centering=(0.5, 0.4))
    out = io.BytesIO()
    im.save(out, 'JPEG', quality=90, optimize=True)
    return out.getvalue()


def git(*args, cwd):
    subprocess.run(['git', *args], cwd=cwd, check=True, capture_output=True, text=True)


def subir(repo, ficheros):
    """Sube {nombre: bytes} como único contenido de la rama de fotos (sin historial) y devuelve las URL públicas."""
    remoto = subprocess.run(['git', '-C', repo, 'remote', 'get-url', 'origin'], check=True, capture_output=True, text=True).stdout.strip()
    with tempfile.TemporaryDirectory() as d:
        git('init', '-q', cwd=d)
        git('checkout', '-q', '--orphan', 'fotos', cwd=d)
        for nombre, datos in ficheros.items():
            Path(d, nombre).write_bytes(datos)
        Path(d, 'README.md').write_text('Fotos temporales de crónicas para Instagram. Se vacía al publicar.\n')
        git('add', '-A', cwd=d)
        git('-c', 'user.name=Claude', '-c', 'user.email=noreply@anthropic.com', 'commit', '-q', '-m', 'Fotos de crónica para Instagram', cwd=d)
        sha = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=d, check=True, capture_output=True, text=True).stdout.strip()
        git('push', '-q', '--force', remoto, f'HEAD:refs/heads/{RAMA_FOTOS}', cwd=d)
    return [f'https://raw.githubusercontent.com/{REPO_WEB}/{sha}/{n}' for n in ficheros]


def vaciar(repo):
    try:
        subir(repo, {})
    except Exception as e:  # no es grave: la siguiente subida la sustituye
        print(f'  aviso: no se pudo vaciar la rama de fotos ({e})')


def publicar_una(c, tags, req, repo, dry=False, solo_preparar=False):
    texto = texto_final(c.get('texto'), tags)
    fotos = c.get('fotos') or []
    if not fotos:
        raise ValueError('no tiene fotos: Instagram necesita al menos una (publícala a mano o pide una foto)')
    jpgs = {f'{c["id"]}-{i + 1}.jpg': foto_jpeg(f) for i, f in enumerate(fotos[:2])}
    if dry:
        return {'fotos': len(jpgs), 'caracteres': len(texto)}
    urls = subir(repo, jpgs)
    try:
        cid = pub.preparar_carrusel(req, [('IMAGE', u) for u in urls] + [('VIDEO', VIDEO_CIERRE)], texto)
        if solo_preparar:
            return {'contenedor': cid, 'publicado': False}
        mid = pub.publicar(req, cid)
        return {'media_id': mid, 'enlace': pub.enlace(req, mid)}
    finally:
        vaciar(repo)


def main(argv=None, req=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--repo', help='clon del repositorio Club con permiso para subir (para las fotos)')
    ap.add_argument('--dry-run', action='store_true', help='solo lista las crónicas listas y prepara las fotos: no sube ni publica nada')
    ap.add_argument('--solo-preparar', action='store_true', help='sube las fotos y prepara el carrusel en Meta, pero NO publica ni cambia nada en la base')
    a = ap.parse_args(argv)
    if not a.dry_run and not (a.repo and Path(a.repo, '.git').exists()):
        print('ERROR: falta --repo con un clon de jordixaviermp-commits/Club'); return 1
    req = req or pub.make_request(os.environ.get('IG_TOKEN'))
    try:
        d = rpc('ig_cronicas_listas')
    except pub.ApiError as e:
        print(f'ERROR: {e}'); return 2 if e.status else 1
    tags, cronicas = d.get('tags') or [], d.get('cronicas') or []
    if not cronicas:
        print('No hay crónicas listas para publicar.'); return 0
    fallos = 0
    for c in cronicas:
        nombre = f'{c.get("carrera")} ({c.get("fecha")})'
        reservada = False
        try:
            if not (a.dry_run or a.solo_preparar):
                if not rpc('ig_cronica_estado', {'p_id': c['id'], 'p_estado': 'publicando'}):
                    print(f'- {nombre}: saltada (ya la está publicando otra ejecución)'); continue
                reservada = True
            r = publicar_una(c, tags, req, a.repo, a.dry_run, a.solo_preparar)
            if reservada:
                linea = f'- {nombre}: PUBLICADA · media_id {r["media_id"]} · {r.get("enlace") or "sin enlace"}'
                try:
                    rpc('ig_cronica_estado', {'p_id': c['id'], 'p_estado': 'publicada', 'p_media': r['media_id'], 'p_url': r.get('enlace')})
                except pub.ApiError as e:
                    # Ya está en Instagram: NO se anota como error (eso permitiría volver a publicarla). Queda «publicando».
                    fallos += 1
                    print(f'{linea}\n  AVISO: no se pudo marcar como publicada en la app ({e}); márcala a mano con «Ya publicada» y NO la vuelvas a guardar como lista')
                    continue
                print(linea)
            else:
                print(f'- {nombre}: prueba ok · {json.dumps(r, ensure_ascii=False)}')
        except (pub.ApiError, ValueError, OSError, subprocess.CalledProcessError) as e:
            fallos += 1
            msg = str(e) if not isinstance(e, subprocess.CalledProcessError) else f'git: {(e.stderr or "").strip()[:200]}'
            print(f'- {nombre}: FALLIDA · {msg}')
            if reservada:
                try:
                    rpc('ig_cronica_estado', {'p_id': c['id'], 'p_estado': 'error', 'p_error': msg[:500]})
                except pub.ApiError as e2:
                    print(f'  aviso: no se pudo anotar el error en la base ({e2})')
            if isinstance(e, pub.ApiError) and e.token_bad:
                print('ERROR: el token de Instagram ha caducado o no tiene permiso (ver docs/instagram-captura.md)'); return 2
    print(f'Crónicas: {len(cronicas) - fallos} bien, {fallos} con error.')
    return 1 if fallos else 0


if __name__ == '__main__':
    sys.exit(main())
