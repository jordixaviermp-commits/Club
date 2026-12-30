"""Pruebas de scripts/instagram_captura.py con una API de Instagram simulada (sin red ni claves)."""
import io
import json
import sys
import unittest
from contextlib import redirect_stdout
from datetime import date, datetime, timedelta
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
import instagram_captura as ic  # noqa: E402

ic.IG_ID = 'me'  # la API simulada responde como «me»; el id real se prueba aparte

NOW = datetime(2026, 12, 8, 23, 37, tzinfo=ic.MADRID)


def tv(name, value, results=None, keys=None):
    t = {'value': value}
    if results is not None:
        t['breakdowns'] = [{'dimension_keys': keys, 'results': [{'dimension_values': k, 'value': v} for k, v in results]}]
    return {'name': name, 'total_value': t}


class FakeApi:
    """Responde como Meta: devuelve 400 si una publicación recibe una métrica que no admite."""
    def __init__(self, bad_metric_for=None, token_bad=False):
        self.calls, self.bad, self.token_bad = [], bad_metric_for or {}, token_bad

    def __call__(self, path, params=None):
        p = params or {}
        self.calls.append((path, dict(p)))
        if self.token_bad:
            raise ic.ApiError('Invalid OAuth access token', 190, 400)
        if path == 'me':
            return {'followers_count': 944, 'follows_count': 670, 'media_count': 587}
        if path == 'me/media':
            if p.get('after') == 'c1':
                return {'data': [{'id': 'old', 'timestamp': '2026-10-01T10:00:00+0000', 'media_type': 'IMAGE', 'media_product_type': 'FEED'}]}
            return {'data': [
                {'id': 'm1', 'timestamp': '2026-12-05T10:00:00+0000', 'media_type': 'CAROUSEL_ALBUM', 'media_product_type': 'FEED',
                 'permalink': 'https://i/p/1', 'caption': 'Primera línea\nsegunda ' + 'x' * 120, 'like_count': 17, 'comments_count': 2},
                {'id': 'r1', 'timestamp': '2026-12-06T10:00:00+0000', 'media_type': 'VIDEO', 'media_product_type': 'REELS',
                 'permalink': 'https://i/r/1', 'caption': 'Reel', 'like_count': 5, 'comments_count': 0},
            ], 'paging': {'cursors': {'after': 'c1'}, 'next': 'x'}}
        if path == 'me/stories':
            return {'data': [{'id': 's1', 'timestamp': '2026-12-08T09:00:00+0000'}, {'id': 's2', 'timestamp': '2026-12-08T10:00:00+0000'}]}
        if path.endswith('/insights') and path.startswith('s'):
            if path == 's2/insights':
                raise ic.ApiError('(#10) Not enough viewers for the media to show insights', 10, 400)
            if p.get('metric') == 'navigation':
                return {'data': [tv('navigation', 25, [(['tap_forward'], 19), (['tap_back'], 4), (['tap_exit'], 1), (['swipe_forward'], 1)], ['story_navigation_action_type'])]}
            return {'data': [tv('views', 40), tv('reach', 30), tv('replies', 1), tv('shares', 2), tv('total_interactions', 5), tv('follows', 0)]}
        if path.endswith('/insights') and path[:2] in ('m1', 'r1'):
            metrics = p['metric'].split(',')
            if path[:2] in self.bad and set(metrics) & set(self.bad[path[:2]]) and len(metrics) > 1:
                raise ic.ApiError('An unknown error has occurred.', 1, 400)
            if path[:2] in self.bad and set(metrics) & set(self.bad[path[:2]]):
                raise ic.ApiError('metric not supported', 100, 400)
            vals = {'views': 615, 'reach': 400, 'saved': 3, 'shares': 4, 'total_interactions': 26, 'follows': 1, 'profile_visits': 7,
                    'profile_activity': 2, 'ig_reels_avg_watch_time': 3100, 'reels_skip_rate': 12.5}
            return {'data': [{'name': m, 'period': 'lifetime', 'values': [{'value': vals[m]}]} for m in metrics if m in vals]}
        if path == 'me/insights':
            if p.get('metric') == 'follower_count':
                return {'data': [{'name': 'follower_count', 'values': [
                    {'value': 3, 'end_time': '2026-12-07T08:00:00+0000'}, {'value': 1, 'end_time': '2026-12-08T08:00:00+0000'}]}]}
            if p.get('metric') == 'follower_demographics':
                bd = p['breakdown']
                if bd == 'age,gender':
                    return {'data': [tv('follower_demographics', 277, [(['35-44', 'M'], 164), (['35-44', 'F'], 52)], ['age', 'gender'])]}
                if bd == 'country':
                    return {'data': [tv('follower_demographics', 888, [(['ES'], 886), (['FR'], 2)], ['country'])]}
                return {'data': [tv('follower_demographics', 226, [(['Monzón, Aragón'], 226)], ['city'])]}
            if p.get('breakdown') == 'follow_type':
                return {'data': [tv('views', 100, [(['FOLLOWER'], 60), (['NON_FOLLOWER'], 40)], ['follow_type']),
                                 tv('reach', 50, [(['FOLLOWER'], 30), (['NON_FOLLOWER'], 20)], ['follow_type'])]}
            vals = {m: i + 1 for i, m in enumerate(ic.DAY_METRICS)}
            if p['since'] == ic.day_range(datetime(2026, 12, 6, tzinfo=ic.MADRID).date())[0]:
                return {'data': []}      # Meta devuelve «vacío», no ceros, si aún no hay datos
            return {'data': [tv(m, vals[m]) for m in p['metric'].split(',')]}
        raise AssertionError(f'llamada inesperada {path} {p}')


class Rows(unittest.TestCase):
    def rows(self, api=None, **kw):
        warns = []
        api = api or FakeApi()
        r = ic.build_rows(api, days=3, now=NOW, warn=warns.append, **kw)
        return r, warns, api

    def get(self, rows, kind, key):
        return next(r['data'] for r in rows if r['kind'] == kind and r['key'] == key)

    def test_cuenta_y_dias(self):
        rows, warns, _ = self.rows()
        self.assertEqual(self.get(rows, 'account', '2026-12-08'), {'followers': 944, 'following': 670, 'media': 587})
        d = self.get(rows, 'day', '2026-12-08')
        self.assertEqual((d['views'], d['reach'], d['engaged'], d['interactions'], d['likes'], d['taps']), (1, 2, 3, 4, 5, 11))
        self.assertEqual((d['views_f'], d['views_nf'], d['reach_f'], d['reach_nf']), (60, 40, 30, 20))
        self.assertNotIn('follows', d)                                      # hoy aún no ha acabado: sin dato de seguidores nuevos
        self.assertFalse(any(r['key'] == '2026-12-06' and 'views' in r['data'] for r in rows if r['kind'] == 'day'))

    def test_follower_count_se_asigna_al_dia_que_acaba(self):
        rows, _, _ = self.rows()
        # un valor con end_time 2026-12-08T08:00Z corresponde al día 7 (el día acaba a esa hora)
        self.assertEqual(self.get(rows, 'day', '2026-12-07')['follows'], 1)

    def test_publicaciones(self):
        rows, _, _ = self.rows()
        m = self.get(rows, 'media', 'm1')
        self.assertEqual((m['type'], m['product'], m['views'], m['reach'], m['likes'], m['comments'], m['saves'], m['engagement']),
                         ('CAROUSEL_ALBUM', 'FEED', 615, 400, 17, 2, 3, 26))
        self.assertTrue(m['title'].startswith('Primera línea') and '\n' not in m['title'])
        r = self.get(rows, 'media', 'r1')
        self.assertEqual((r['reel_avg_watch_ms'], r['reel_skip_rate']), (3100, 12.5))
        self.assertNotIn('visits', r)                                       # los reels no devuelven visitas
        self.assertFalse(any(x['key'] == 'old' for x in rows))               # fuera de los 30 días

    def test_etiquetas_del_texto_completo(self):
        # los patrocinadores se etiquetan al final del texto: el título (primera línea) no los lleva, las etiquetas sí
        c = '🏁 Crónica de la carrera\nResultados...\nCon el apoyo de @HinacoInmobiliaria, @pedal_store_ y @clinicafuentesyrossellomonzon.\n@hinacoinmobiliaria'
        self.assertEqual(ic.tags_of(c), ['clinicafuentesyrossellomonzon', 'hinacoinmobiliaria', 'pedal_store_'])
        self.assertEqual(ic.tags_of(None), []); self.assertEqual(ic.tags_of('sin etiquetas'), [])
        self.assertEqual(ic.tags_of('escríbenos a info@club.es'), ['club.es'])   # un correo no es una cuenta, pero el cruce con la lista de sponsors lo descarta

    def test_titulo_largo(self):
        t = ic.title_of('a' * 200)
        self.assertEqual(len(t), 90); self.assertTrue(t.endswith('…'))
        self.assertEqual(ic.title_of(None), '')

    def test_metrica_no_admitida_no_tumba_la_publicacion(self):
        rows, _, api = self.rows(FakeApi(bad_metric_for={'m1': ['profile_activity']}))
        m = self.get(rows, 'media', 'm1')
        self.assertEqual(m['views'], 615); self.assertNotIn('activity', m)

    def test_historias(self):
        rows, _, _ = self.rows()
        s = self.get(rows, 'story', 's1')
        self.assertEqual((s['views'], s['reach'], s['interactions'], s['taps_fwd'], s['taps_back'], s['exits'], s['swipe_fwd']),
                         (40, 30, 5, 19, 4, 1, 1))
        self.assertFalse(any(r['key'] == 's2' for r in rows))               # menos de 5 espectadores: sin cifras

    def test_audiencia(self):
        rows, _, _ = self.rows()
        a = self.get(rows, 'audience', '2026-12-08')
        self.assertEqual(a['gender_age'], {'M.35-44': 164, 'F.35-44': 52})
        self.assertEqual(a['country'], {'ES': 886, 'FR': 2}); self.assertEqual(a['city'], {'Monzón, Aragón': 226})

    def test_token_caducado_corta_todo(self):
        with self.assertRaises(ic.ApiError) as c:
            self.rows(FakeApi(token_bad=True))
        self.assertTrue(c.exception.token_bad)

    def test_no_se_guardan_datos_personales(self):
        rows, _, _ = self.rows()
        txt = str(rows).lower()
        for prohibido in ('username', 'access_token', 'bearer'):
            self.assertNotIn(prohibido, txt)

    def test_filas_validas_para_ig_save(self):
        rows, _, _ = self.rows()
        self.assertLessEqual(len(rows), 600)
        for r in rows:
            self.assertIn(r['kind'], ('day', 'media', 'story', 'account', 'audience'))
            self.assertTrue(r['key'] and len(r['key']) <= 200)
            self.assertTrue(r['data'])
            self.assertFalse(any(v is None or v == '' for v in r['data'].values()))

    def test_dia_con_dst(self):
        a, b = ic.day_range(datetime(2026, 10, 25).date())                   # cambio de hora: el día dura 25 h
        self.assertEqual(b - a, 25 * 3600)


class Recovery(unittest.TestCase):
    def test_selects_only_recent_missing_or_incomplete_dates(self):
        today = date(2026, 12, 30)
        report = {'instagram': {'huecos': ['2026-12-29', '2026-12-26', '2026-12-01', '2027-01-01'],
                                'dias_incompletos': ['2026-12-26', '2026-12-24']}}
        with mock.patch.object(ic, 'supabase_conf', return_value=('https://example.invalid', 'test')), \
                mock.patch.object(ic.urllib.request, 'urlopen', return_value=io.BytesIO(json.dumps(report).encode())) as op:
            dates = ic.recent_gaps(today)
        self.assertEqual(dates, [date(2026, 12, 26), date(2026, 12, 24)])
        self.assertEqual(op.call_args[0][0].full_url, 'https://example.invalid/rest/v1/rpc/health_report')
        api = FakeApi()
        rows, _ = ic.build_days(api, 4, today, self.fail, dates)
        self.assertEqual([r['key'] for r in rows], [f'2026-12-{n}' for n in (30, 29, 28, 27, 26, 24)])
        self.assertEqual(api.calls[-1][1]['since'], ic.day_range(date(2026, 12, 24))[0])

    def test_limit_and_year_change(self):
        today = date(2027, 1, 2)
        report = {'instagram': {'huecos': [(today - timedelta(days=i)).isoformat() for i in range(1, 25)],
                                'dias_incompletos': []}}
        with mock.patch.object(ic, 'supabase_conf', return_value=('https://example.invalid', 'test')), \
                mock.patch.object(ic.urllib.request, 'urlopen', return_value=io.BytesIO(json.dumps(report).encode())):
            self.assertEqual(ic.recent_gaps(today), [today - timedelta(days=i) for i in range(4, 11)])

    def capture(self, args=(), gap_error=None, token_bad=False, short_save=False):
        output = io.StringIO()
        with mock.patch.object(ic, 'datetime', wraps=datetime) as clock, \
                mock.patch.object(ic, 'recent_gaps', side_effect=gap_error, return_value=[date(2026, 12, 26)]) as gaps, \
                mock.patch.object(ic, 'make_api', return_value=FakeApi(token_bad=token_bad)), \
                mock.patch.object(ic, 'save', side_effect=lambda rows: len(rows) - int(short_save)) as save, \
                redirect_stdout(output):
            clock.now.return_value = datetime(2026, 12, 30, 23, 37, tzinfo=ic.MADRID)
            code = ic.main(args)
        rows = save.call_args[0][0] if save.called else []
        return code, output.getvalue(), gaps.called, [r['key'] for r in rows if r['kind'] == 'day']

    def test_default_recovers_26_without_rewriting_25(self):
        code, output, checked, dates = self.capture()
        self.assertEqual(code, 0)
        self.assertTrue(checked)
        self.assertEqual(dates, [f'2026-12-{n}' for n in (30, 29, 28, 27, 26)])
        self.assertIn('recuperados: 2026-12-26', output)

    def test_dry_run_and_explicit_range_do_not_read_private_report(self):
        self.assertEqual(self.capture(['--dry-run'])[2:], (False, []))
        self.assertEqual(self.capture(['--days', '1'])[2:], (False, ['2026-12-30']))

    def test_report_failure_preserves_routine_capture(self):
        code, output, _, dates = self.capture(gap_error=TimeoutError('sensitive'))
        self.assertEqual((code, len(dates)), (3, 4))
        self.assertNotIn('sensitive', output)

    def test_invalid_token_does_not_save(self):
        code, _, _, dates = self.capture(token_bad=True)
        self.assertEqual((code, dates), (2, []))

    def test_short_save_is_not_reported_as_success(self):
        code, output, _, _ = self.capture(short_save=True)
        self.assertEqual(code, 1)
        self.assertNotIn('recuperados', output)


class Defaults(unittest.TestCase):
    def test_por_defecto_graph_facebook_y_cuenta_del_club(self):
        import importlib, os
        old = {k: os.environ.pop(k, None) for k in ('IG_HOST', 'IG_ID')}
        try:
            m = importlib.reload(ic)
            self.assertEqual(m.HOST, 'https://graph.facebook.com')
            self.assertEqual(m.IG_ID, '17841403987707094')
        finally:
            for k, v in old.items():
                if v is not None:
                    os.environ[k] = v
            importlib.reload(ic).IG_ID = 'me'


if __name__ == '__main__':
    unittest.main()
