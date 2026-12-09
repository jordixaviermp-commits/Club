#!/usr/bin/env python3
"""Publica una historia (o una publicación) en el Instagram del club con la API directa de Meta.

Sustituye a la acción create_story de Windsor. Solo usa la biblioteca estándar.

    python3 -I scripts/instagram_publicar.py https://…/historia.jpg              # publica la historia
    python3 -I scripts/instagram_publicar.py https://…/historia.jpg --solo-preparar
    python3 -I scripts/instagram_publicar.py https://…/foto.jpg --post --texto "Crónica…"

La imagen tiene que estar en una dirección pública (JPEG). El token NO va en este
script: el proxy del entorno de Claude añade la cabecera Authorization para
graph.facebook.com. Para probar fuera de ese entorno, pon el token en IG_TOKEN.

--solo-preparar crea el contenedor (Meta descarga y valida la imagen y comprueba los
permisos) pero NO publica nada: sirve para probar sin que salga nada en Instagram.
El contenedor caduca solo a las 24 h.

Salida: una línea JSON. Con éxito {"ok":true,"media_id":"…"} (o "contenedor" con
--solo-preparar). Códigos: 0 bien, 2 token no válido o sin permiso, 1 cualquier otro error.
"""
import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

HOST = os.environ.get('IG_HOST', 'https://graph.facebook.com')
VERSION = os.environ.get('IG_API_VERSION', 'v27.0')
IG_ID = os.environ.get('IG_ID', '17841403987707094')


class ApiError(Exception):
    def __init__(self, message, code=None, status=None):
        super().__init__(message)
        self.code, self.status = code, status

    @property
    def token_bad(self):
        # 190 = token caducado o no válido; 10 y 200 = falta permiso; 401/403 = rechazo
        return self.code in (190, 10, 200) or self.status in (401, 403)


def make_request(token=None, host=HOST, version=VERSION, timeout=60):
    """Devuelve req(method, path, params) → dict. Reintenta 429/5xx y fallos de red."""
    def req(method, path, params=None):
        url = f'{host}/{version}/{path}'
        data = None
        params = {k: v for k, v in (params or {}).items() if v is not None}
        if method == 'GET':
            if params:
                url += '?' + urllib.parse.urlencode(params)
        else:
            data = urllib.parse.urlencode(params).encode()
        headers = {'Accept': 'application/json'}
        if token:
            headers['Authorization'] = f'Bearer {token}'
        last = None
        for intento in range(3):
            r = urllib.request.Request(url, data=data, method=method, headers=headers)
            try:
                with urllib.request.urlopen(r, timeout=timeout) as resp:
                    return json.loads(resp.read().decode() or '{}')
            except urllib.error.HTTPError as e:
                try:
                    err = json.loads(e.read().decode()).get('error', {})
                except Exception:
                    err = {}
                last = ApiError(err.get('message') or f'HTTP {e.code}', err.get('code'), e.code)
                if e.code == 429 or e.code >= 500:
                    time.sleep(5 * (intento + 1))
                    continue
                raise last
            except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
                last = ApiError(f'red: {e}')
                time.sleep(5 * (intento + 1))
        raise last
    return req


def preparar(req, image_url, post=False, texto=None):
    """Crea el contenedor y espera a que Meta termine de procesar la imagen."""
    params = {'image_url': image_url}
    if post:
        params['caption'] = texto
    else:
        params['media_type'] = 'STORIES'
    cid = req('POST', f'{IG_ID}/media', params).get('id')
    if not cid:
        raise ApiError('Meta no devolvió el id del contenedor')
    for _ in range(12):  # hasta ~60 s; las imágenes suelen estar listas al momento
        st = req('GET', cid, {'fields': 'status_code'}).get('status_code')
        if st in (None, 'FINISHED'):
            return cid
        if st in ('ERROR', 'EXPIRED'):
            raise ApiError(f'el contenedor quedó en {st} (¿imagen no válida o no pública?)')
        time.sleep(5)
    raise ApiError('el contenedor no terminó de procesarse en 60 s')


def esperar(req, cid, intentos=12, pausa=5):
    """Espera a que Meta termine de procesar un contenedor (los vídeos tardan más)."""
    for _ in range(intentos):
        st = req('GET', cid, {'fields': 'status_code'}).get('status_code')
        if st in (None, 'FINISHED'):
            return cid
        if st in ('ERROR', 'EXPIRED'):
            raise ApiError(f'el contenedor quedó en {st} (¿archivo no válido o no público?)')
        time.sleep(pausa)
    raise ApiError(f'el contenedor no terminó de procesarse en {intentos * pausa} s')


def preparar_carrusel(req, items, texto):
    """items = [('IMAGE'|'VIDEO', url), …] (2 a 10). Crea cada elemento y el carrusel con el texto."""
    if not 2 <= len(items) <= 10:
        raise ApiError('un carrusel necesita entre 2 y 10 elementos')
    hijos = []
    for tipo, url in items:
        params = {'is_carousel_item': 'true'}
        if tipo == 'VIDEO':
            params.update(media_type='VIDEO', video_url=url)
        else:
            params['image_url'] = url
        cid = req('POST', f'{IG_ID}/media', params).get('id')
        if not cid:
            raise ApiError('Meta no devolvió el id de un elemento del carrusel')
        esperar(req, cid, intentos=36 if tipo == 'VIDEO' else 12)
        hijos.append(cid)
    cid = req('POST', f'{IG_ID}/media', {'media_type': 'CAROUSEL', 'children': ','.join(hijos), 'caption': texto}).get('id')
    if not cid:
        raise ApiError('Meta no devolvió el id del carrusel')
    return esperar(req, cid, intentos=48)   # con vídeo, el carrusel tarda en quedar listo (hasta 4 min)


def enlace(req, mid):
    """Enlace público (permalink) de una publicación ya hecha; None si Meta no lo da."""
    try:
        return req('GET', mid, {'fields': 'permalink'}).get('permalink')
    except ApiError:
        return None


def publicar(req, cid):
    mid = req('POST', f'{IG_ID}/media_publish', {'creation_id': cid}).get('id')
    if not mid:
        raise ApiError('Meta no devolvió el id de la publicación')
    return mid


def main(argv=None, req=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('image_url', help='dirección pública de la imagen JPEG')
    ap.add_argument('--post', action='store_true', help='publicación normal en el perfil en vez de historia')
    ap.add_argument('--texto', help='texto de la publicación (solo con --post)')
    ap.add_argument('--solo-preparar', action='store_true', help='crea el contenedor pero NO publica')
    a = ap.parse_args(argv)
    if not a.image_url.startswith('https://'):
        print(json.dumps({'ok': False, 'error': 'la imagen tiene que ser una dirección https pública'}, ensure_ascii=False))
        return 1
    req = req or make_request(os.environ.get('IG_TOKEN'))
    try:
        cid = preparar(req, a.image_url, a.post, a.texto)
        if a.solo_preparar:
            print(json.dumps({'ok': True, 'contenedor': cid, 'publicado': False}, ensure_ascii=False))
            return 0
        mid = publicar(req, cid)
    except ApiError as e:
        print(json.dumps({'ok': False, 'error': str(e), 'code': e.code, 'status': e.status}, ensure_ascii=False))
        return 2 if e.token_bad else 1
    print(json.dumps({'ok': True, 'media_id': mid}, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    sys.exit(main())
