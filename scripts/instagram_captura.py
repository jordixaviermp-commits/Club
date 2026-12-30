#!/usr/bin/env python3
"""Captura diaria de las estadísticas de Instagram con la API directa de Meta
(Graph API de Facebook con token de la Página del club, host graph.facebook.com) y guardado en
`ig_snapshots` por la función `ig_save` de Supabase.

Sustituye a Windsor.ai: produce las MISMAS filas (kind/key/data) que la app ya lee
(day, media, story, account, audience); ver docs/instagram-captura.md.

SIN CLAVES EN EL CÓDIGO
  - Instagram: el proxy del entorno de Claude añade solo la cabecera
    `Authorization: Bearer <token>` a graph.facebook.com (credencial guardada con
    el formulario seguro). El script no la ve. Para una prueba manual fuera de ese
    entorno se puede poner IG_TOKEN en el entorno.
  - Supabase: el proxy añade `x-ig-token` a <proyecto>.supabase.co; la clave pública
    es la de js/config.js.

USO
  python3 -I scripts/instagram_captura.py                 # últimos 4 días + huecos recientes + publicaciones de 30 días
  python3 -I scripts/instagram_captura.py --dry-run       # no guarda; escribe las filas en --out
  python3 -I scripts/instagram_captura.py --days 30       # primera pasada / rellenar huecos

SALIDA: un resumen corto; nunca imprime claves. Código de salida:
  0 todo bien · 3 guardado pero con avisos · 2 token caducado o inválido · 1 error
"""
import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from http.client import HTTPException
from pathlib import Path

try:
    from zoneinfo import ZoneInfo
    MADRID = ZoneInfo('Europe/Madrid')
except Exception:  # pragma: no cover - sin base de zonas horarias
    MADRID = timezone(timedelta(hours=1))

HOST = os.environ.get('IG_HOST', 'https://graph.facebook.com')
VERSION = os.environ.get('IG_API_VERSION', 'v27.0')
# Con un token de Página, «me» es la Página: hay que usar el id de la cuenta de Instagram.
IG_ID = os.environ.get('IG_ID', '17841403987707094')  # @hinacoclubciclistamonzon
NORMAL_DAYS = 4
DAY_METRICS = ['views', 'reach', 'accounts_engaged', 'total_interactions', 'likes', 'comments',
               'shares', 'saves', 'reposts', 'replies', 'profile_links_taps']
DAY_KEYS = {'views': 'views', 'reach': 'reach', 'accounts_engaged': 'engaged', 'total_interactions': 'interactions',
            'likes': 'likes', 'comments': 'comments', 'shares': 'shares', 'saves': 'saves', 'reposts': 'reposts',
            'replies': 'replies', 'profile_links_taps': 'taps'}
FEED_METRICS = ['views', 'reach', 'saved', 'shares', 'total_interactions', 'follows', 'profile_visits', 'profile_activity']
REEL_METRICS = ['views', 'reach', 'saved', 'shares', 'total_interactions',
                'ig_reels_avg_watch_time', 'ig_reels_video_view_total_time', 'reels_skip_rate']
STORY_METRICS = ['views', 'reach', 'replies', 'shares', 'total_interactions', 'follows', 'profile_visits']
MEDIA_KEYS = {'views': 'views', 'reach': 'reach', 'saved': 'saves', 'shares': 'shares', 'total_interactions': 'engagement',
              'follows': 'follows', 'profile_visits': 'visits', 'profile_activity': 'activity',
              'ig_reels_avg_watch_time': 'reel_avg_watch_ms', 'ig_reels_video_view_total_time': 'reel_total_watch_ms',
              'reels_skip_rate': 'reel_skip_rate'}
STORY_KEYS = {'views': 'views', 'reach': 'reach', 'replies': 'replies', 'shares': 'shares', 'total_interactions': 'interactions'}
NAV_KEYS = {'TAP_FORWARD': 'taps_fwd', 'TAP_BACK': 'taps_back', 'TAP_EXIT': 'exits', 'SWIPE_FORWARD': 'swipe_fwd'}


class ApiError(Exception):
    def __init__(self, message, code=None, status=None):
        super().__init__(message)
        self.code, self.status = code, status

    @property
    def token_bad(self):
        return self.code == 190 or self.status == 401


# ----------------------------------------------------------------------------- red

def make_api(token=None, host=HOST, version=VERSION):
    """Devuelve api(ruta, parámetros) -> JSON. Reintenta fallos de red y 429/5xx (no los errores de la API)."""
    def api(path, params=None):
        url = f"{host}/{version}/{path}?{urllib.parse.urlencode(params or {})}"
        headers = {'Authorization': f'Bearer {token}'} if token else {}
        for attempt in range(3):
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as r:
                    return json.load(r)
            except urllib.error.HTTPError as e:
                body = e.read().decode('utf-8', 'replace')
                try:
                    err = json.loads(body).get('error', {})
                except ValueError:
                    err = {}
                if e.code in (429, 500, 502, 503) and attempt < 2:
                    time.sleep(5 * (attempt + 1)); continue
                raise ApiError(err.get('message') or f'HTTP {e.code}', err.get('code'), e.code)
            except (urllib.error.URLError, TimeoutError) as e:
                if attempt < 2:
                    time.sleep(5 * (attempt + 1)); continue
                raise ApiError(f'sin conexión: {e}')
    return api


# ----------------------------------------------------------------------------- utilidades

def clean(d):
    """Quita los valores nulos o vacíos (el 0 se conserva)."""
    return {k: v for k, v in d.items() if v is not None and v != '' and v != {} and v != []}


def scalar(m):
    tv = m.get('total_value')
    if tv is not None and tv.get('value') is not None:
        return tv['value']
    vals = m.get('values') or []
    return vals[0].get('value') if vals and not isinstance(vals[0].get('value'), dict) else None


def by_name(resp):
    return {m.get('name'): m for m in (resp or {}).get('data', [])}


def breakdown(m, upper=False):
    """{(valor1, valor2…): n} del primer desglose de una métrica; las claves van en mayúsculas."""
    out = {}
    for b in ((m or {}).get('total_value') or {}).get('breakdowns', []):
        for r in b.get('results', []):
            out[tuple(str(x).upper() if upper else str(x) for x in r.get('dimension_values', []))] = r.get('value')
    return out


def title_of(caption):
    first = (caption or '').strip().split('\n')[0].strip()
    return first if len(first) <= 90 else first[:89].rstrip() + '…'


def tags_of(caption):
    """Todas las cuentas @citadas en el texto completo de una publicación (minúsculas, sin repetir y sin el punto final de una frase).
    Las etiquetas de los patrocinadores van al final del texto, donde el título (solo la primera línea) no llega."""
    return sorted({h.lower().rstrip('.') for h in re.findall(r'@([A-Za-z0-9._]+)', caption or '') if h.rstrip('.')})


def day_range(day):
    """since/until (UNIX) de un día natural de Madrid."""
    a = datetime(day.year, day.month, day.day, tzinfo=MADRID)
    b = a + timedelta(days=1)
    return int(a.timestamp()), int(b.timestamp())


def insights_robust(api, path, metrics, params=None, warn=None):
    """Pide varias métricas de una vez; si Meta rechaza alguna para ese tipo de contenido, las pide una a una."""
    base = dict(params or {})
    try:
        return by_name(api(path, {**base, 'metric': ','.join(metrics)}))
    except ApiError as e:
        if e.token_bad:
            raise
    out = {}
    for m in metrics:
        try:
            out.update(by_name(api(path, {**base, 'metric': m})))
        except ApiError as e:
            if e.token_bad:
                raise
            # «Not enough viewers» (código 10) o métrica no disponible para ese contenido: es normal, se omite
    return out


# ----------------------------------------------------------------------------- construcción de filas

def build_account(api, today):
    r = api(IG_ID, {'fields': 'followers_count,follows_count,media_count'})
    return [{'kind': 'account', 'key': today, 'data': clean({'followers': r.get('followers_count'),
             'following': r.get('follows_count'), 'media': r.get('media_count')})}]


def build_days(api, days, today_d, warn, extra_days=()):
    rows, ok = [], 0
    dates = {today_d - timedelta(days=i) for i in range(days)}
    dates.update(extra_days)
    for d in sorted(dates, reverse=True):
        since, until = day_range(d)
        p = {'period': 'day', 'metric_type': 'total_value', 'since': since, 'until': until}
        data = {}
        try:
            for name, m in insights_robust(api, f'{IG_ID}/insights', DAY_METRICS, p).items():
                if name in DAY_KEYS:
                    data[DAY_KEYS[name]] = scalar(m)
            ok += 1
        except ApiError as e:
            if e.token_bad: raise
            warn(f'día {d}: {e}')
        try:   # seguidores / no seguidores (el desglose solo vale para estas dos métricas)
            r = by_name(api(f'{IG_ID}/insights', {**p, 'metric': 'views,reach', 'breakdown': 'follow_type'}))
            for name, suf in (('views', 'views'), ('reach', 'reach')):
                b = breakdown(r.get(name), True)
                data[f'{suf}_f'] = b.get(('FOLLOWER',))
                data[f'{suf}_nf'] = b.get(('NON_FOLLOWER',))
        except ApiError as e:
            if e.token_bad: raise
            warn(f'día {d} (seguidores/no seguidores): {e}')
        if clean(data):
            rows.append({'kind': 'day', 'key': d.isoformat(), 'data': clean(data)})
    # seguidores nuevos por día: serie temporal (necesita 100+ seguidores)
    try:
        a, _ = day_range(min(dates))
        _, b = day_range(today_d)
        r = by_name(api(f'{IG_ID}/insights', {'metric': 'follower_count', 'period': 'day', 'metric_type': 'time_series',
                                               'since': a, 'until': b}))
        for v in (r.get('follower_count') or {}).get('values', []):
            end = datetime.fromisoformat(v['end_time'].replace('Z', '+00:00').replace('+0000', '+00:00'))
            key = (end - timedelta(days=1)).date().isoformat()
            for row in rows:
                if row['key'] == key and v.get('value') is not None:
                    row['data']['follows'] = v['value']
    except (ApiError, KeyError, ValueError) as e:
        if isinstance(e, ApiError) and e.token_bad: raise
        warn(f'seguidores nuevos por día: {e}')
    return rows, ok


def build_media(api, media_days, now, warn):
    rows, after = [], None
    limit_ts = now - timedelta(days=media_days)
    while True:
        r = api(f'{IG_ID}/media', clean({'fields': 'id,timestamp,media_type,media_product_type,permalink,caption,like_count,comments_count',
                                         'limit': 50, 'after': after}))
        stop = False
        for m in r.get('data', []):
            ts = datetime.fromisoformat(m['timestamp'].replace('Z', '+00:00').replace('+0000', '+00:00'))
            if ts < limit_ts:
                stop = True; continue
            product = m.get('media_product_type') or 'FEED'
            if product == 'STORY':
                continue
            metrics = REEL_METRICS if product == 'REELS' else FEED_METRICS
            data = {'ts': m['timestamp'], 'type': m.get('media_type'), 'product': product, 'link': m.get('permalink'),
                    'title': title_of(m.get('caption')), 'tags': tags_of(m.get('caption')), 'likes': m.get('like_count'), 'comments': m.get('comments_count')}
            for name, mm in insights_robust(api, f"{m['id']}/insights", metrics, warn=warn).items():
                if name in MEDIA_KEYS:
                    data[MEDIA_KEYS[name]] = scalar(mm)
            rows.append({'kind': 'media', 'key': m['id'], 'data': clean(data)})
        after = ((r.get('paging') or {}).get('cursors') or {}).get('after')
        if stop or not after or not (r.get('paging') or {}).get('next'):
            return rows


def build_stories(api, warn):
    rows = []
    for s in api(f'{IG_ID}/stories', {'fields': 'id,timestamp'}).get('data', []):
        data = {'ts': s.get('timestamp')}
        for name, m in insights_robust(api, f"{s['id']}/insights", STORY_METRICS).items():
            if name in STORY_KEYS:
                data[STORY_KEYS[name]] = scalar(m)
        try:
            nav = by_name(api(f"{s['id']}/insights", {'metric': 'navigation', 'breakdown': 'story_navigation_action_type'}))
            for (k,), v in breakdown(nav.get('navigation'), True).items():
                if k in NAV_KEYS:
                    data[NAV_KEYS[k]] = v
        except ApiError as e:
            if e.token_bad: raise
        if len(clean(data)) > 1:      # solo con fecha = aún sin cifras (menos de 5 espectadores)
            rows.append({'kind': 'story', 'key': s['id'], 'data': clean(data)})
    return rows


def build_audience(api, today, warn):
    base = {'metric': 'follower_demographics', 'period': 'lifetime', 'metric_type': 'total_value', 'timeframe': 'this_month'}
    data = {}
    for field, bd in (('gender_age', 'age,gender'), ('country', 'country'), ('city', 'city')):
        try:
            m = by_name(api(f'{IG_ID}/insights', {**base, 'breakdown': bd})).get('follower_demographics')
            keys = [k for b in ((m or {}).get('total_value') or {}).get('breakdowns', []) for k in b.get('dimension_keys', [])]
            res = {}
            for vals, n in breakdown(m).items():
                if field == 'gender_age':
                    kv = dict(zip(keys, vals))
                    if 'gender' in kv and 'age' in kv:
                        res[f"{kv['gender'].upper()}.{kv['age']}"] = n
                else:
                    res[vals[0]] = n
            data[field] = res
        except ApiError as e:
            if e.token_bad: raise
            warn(f'audiencia ({field}): {e}')
    return [{'kind': 'audience', 'key': today, 'data': clean(data)}] if clean(data) else []


def build_rows(api, days=NORMAL_DAYS, media_days=30, now=None, warn=print, extra_days=()):
    now = now or datetime.now(MADRID)
    today_d = now.astimezone(MADRID).date()
    today = today_d.isoformat()
    rows = build_account(api, today)
    drows, _ = build_days(api, days, today_d, warn, extra_days)
    rows += drows + build_media(api, media_days, now, warn)
    for fn, args in ((build_stories, (api, warn)), (build_audience, (api, today, warn))):
        try:
            rows += fn(*args)
        except ApiError as e:
            if e.token_bad: raise
            warn(f'{fn.__name__}: {e}')
    return rows


# ----------------------------------------------------------------------------- guardado

def supabase_conf():
    url, key = os.environ.get('SUPABASE_URL'), os.environ.get('SUPABASE_KEY')
    cfg = Path(__file__).resolve().parent.parent / 'js' / 'config.js'
    if (not url or not key) and cfg.exists():
        t = cfg.read_text(encoding='utf-8')
        url = url or (re.search(r"SUPABASE_URL:\s*'([^']+)'", t) or [None, None])[1]
        key = key or (re.search(r"SUPABASE_KEY:\s*'([^']+)'", t) or [None, None])[1]
    if not url or not key:
        raise SystemExit('ERROR: falta la dirección o la clave pública de Supabase (js/config.js)')
    return url.rstrip('/'), key


def recent_gaps(today):
    """Del informe privado sólo usamos fechas. Nunca registrar su contenido."""
    url, key = supabase_conf()
    req = urllib.request.Request(f'{url}/rest/v1/rpc/health_report', data=b'{}', method='POST',
                                 headers={'apikey': key, 'Authorization': f'Bearer {key}', 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=15) as resp:
        report = json.load(resp)['instagram']
    missing, partial = report['huecos'], report['dias_incompletos']
    if not isinstance(missing, list) or not isinstance(partial, list):
        raise ValueError('informe de Instagram incompleto')
    dates = {date.fromisoformat(k) for k in missing + partial}
    # La ventana habitual ya incluye hoy y los tres días anteriores.
    # Limitar las consultas extra y la serie de seguidores a menos de un mes.
    return sorted((d for d in dates if NORMAL_DAYS <= (today - d).days < 28), reverse=True)[:7]


def save(rows):
    url, key = supabase_conf()
    saved = 0
    for i in range(0, len(rows), 200):
        body = json.dumps({'p_rows': rows[i:i + 200]}).encode()
        req = urllib.request.Request(f'{url}/rest/v1/rpc/ig_save', data=body, method='POST',
                                     headers={'apikey': key, 'Authorization': f'Bearer {key}', 'Content-Type': 'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                saved += int(json.load(r))
        except urllib.error.HTTPError as e:
            raise ApiError(f'ig_save rechazó el guardado ({e.code}): {e.read().decode("utf-8", "replace")[:200]}', status=e.code)
    return saved


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--days', type=int, help='días incluyendo hoy. Por defecto, 4 y los huecos recientes al guardar')
    ap.add_argument('--media-days', type=int, default=30, help='antigüedad máxima de las publicaciones a refrescar')
    ap.add_argument('--dry-run', action='store_true', help='no guarda en Supabase')
    ap.add_argument('--out', help='escribe las filas en este fichero JSON')
    a = ap.parse_args(argv)
    if a.days is not None and a.days < 1:
        ap.error('--days debe ser positivo')
    avisos = []
    warn = lambda m: avisos.append(str(m))
    now = datetime.now(MADRID)
    extra = []
    if a.days is None and not a.dry_run:
        try:
            extra = recent_gaps(now.date())
        except (OSError, HTTPException, ValueError, KeyError, TypeError):
            warn('No se pudo consultar la lista de huecos. Se mantiene la captura habitual de 4 días.')
    try:
        rows = build_rows(make_api(os.environ.get('IG_TOKEN')), a.days or NORMAL_DAYS, a.media_days,
                          now=now, warn=warn, extra_days=extra)
    except ApiError as e:
        print(('ERROR: el token de Instagram ha caducado o no es válido (renovarlo, ver docs/instagram-captura.md)'
               if e.token_bad else f'ERROR: {e}'))
        return 2 if e.token_bad else 1
    if a.out:
        Path(a.out).write_text(json.dumps(rows, ensure_ascii=False), encoding='utf-8')
    if not any(r['kind'] == 'day' for r in rows):
        print('ERROR: Instagram no devolvió cifras diarias (¿token sin permiso de estadísticas o cuenta con menos de 100 seguidores?)'); return 1
    if not a.dry_run:
        try:
            saved = save(rows)
        except ApiError as e:
            print(f'ERROR: {e}'); return 1
        print(f'filas guardadas: {saved}')
        if saved != len(rows):
            print('ERROR: Supabase no confirmó todas las filas. Revisar la captura antes de darla por completa.')
            return 1
        if extra:
            complete = {r['key'] for r in rows if r['kind'] == 'day' and {'views', 'reach'} <= r['data'].keys()}
            for d in extra:
                if d.isoformat() in complete:
                    print(f'Datos diarios recuperados: {d}')
                else:
                    warn(f'{d}: Meta aún no devolvió visualizaciones y alcance completos')
    count = {k: sum(1 for r in rows if r['kind'] == k) for k in ('day', 'media', 'story', 'account', 'audience')}
    acc = next((r['data'].get('followers') for r in rows if r['kind'] == 'account'), None)
    print('día {day} · publicación {media} · historia {story} · cuenta {account} · audiencia {audience}'.format(**count))
    print(f'seguidores actuales: {acc}')
    for m in avisos:
        print(f'aviso: {m}')
    if not a.dry_run and not avisos:
        print('ESTADÍSTICAS GUARDADAS: ok')
    return 3 if avisos else 0


if __name__ == '__main__':
    sys.exit(main())
