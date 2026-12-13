"""Pruebas de scripts/instagram_cronicas.py sin red: Meta, Supabase y la subida de fotos simulados."""
import base64
import io
import os
import sys
import unittest
from contextlib import redirect_stdout
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'scripts'))
import instagram_cronicas as ic  # noqa: E402
import instagram_publicar as pub  # noqa: E402

try:
    from PIL import Image
except ImportError:  # pragma: no cover
    Image = None


def foto(w=600, h=800):
    b = io.BytesIO()
    Image.new('RGB', (w, h), (200, 30, 30)).save(b, 'JPEG')
    return 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()


class FakeMeta:
    def __init__(self):
        self.calls, self.n = [], 0

    def __call__(self, method, path, params=None):
        self.calls.append((method, path, dict(params or {})))
        if path.endswith('/media'):
            self.n += 1
            return {'id': f'C{self.n}'}
        if path.endswith('/media_publish'):
            return {'id': 'M1'}
        if path == 'M1':
            return {'permalink': 'https://www.instagram.com/p/abc/'}
        return {'status_code': 'FINISHED'}


@unittest.skipIf(Image is None, 'sin Pillow')
class Cronicas(unittest.TestCase):
    def run_main(self, cronicas, argv=('--repo', '.'), meta=None, estado_ok=True, publicar_falla=None):
        rpcs = []
        self.quitadas, self.registro = [], []

        def rpc(fn, args=None):
            rpcs.append((fn, args))
            if fn == 'ig_cronicas_listas':
                return {'tags': ['@patro1', '@patro2'], 'cronicas': cronicas}
            if fn == 'ig_cronica_estado' and args['p_estado'] == 'publicada' and estado_ok == 'falla_marcar':
                raise pub.ApiError('Supabase caído')
            return estado_ok is not False
        meta = meta or FakeMeta()
        out = io.StringIO()
        with mock.patch.object(ic, 'rpc', rpc), mock.patch.object(ic, 'subir', lambda repo, f: [f'https://x/{n}' for n in f]), \
                mock.patch.object(ic, 'quitar', lambda repo, n: self.quitadas.extend(n)), mock.patch.object(ic, 'registrar', lambda repo, e: self.registro.append(e)), mock.patch.object(ic.Path, 'exists', lambda self: True), \
                mock.patch.object(pub.time, 'sleep', lambda s: None), redirect_stdout(out):
            if publicar_falla:
                with mock.patch.object(pub, 'publicar', side_effect=publicar_falla):
                    code = ic.main(list(argv), req=meta)
            else:
                code = ic.main(list(argv), req=meta)
        return code, rpcs, meta, out.getvalue()

    def cron(self, **kw):
        c = {'id': 'P1', 'key': '2026-12-10|prueba 7', 'carrera': 'Prueba 7', 'fecha': '2026-12-10', 'texto': 'Gran carrera @patro1', 'fotos': [foto(), foto(1200, 800)]}
        c.update(kw)
        return c

    def test_publica_carrusel_con_cierre_y_texto_tal_cual(self):
        code, rpcs, meta, out = self.run_main([self.cron()])
        self.assertEqual(code, 0, out)
        hijos = [c for c in meta.calls if c[2].get('is_carousel_item')]
        self.assertEqual([('video_url' in c[2]) for c in hijos], [False, False, False])   # el cierre es una imagen, no un vídeo
        self.assertEqual(hijos[2][2]['image_url'], ic.IMAGEN_CIERRE)
        self.assertTrue(ic.IMAGEN_CIERRE.endswith('/img/cierre-patrocinadores.jpg'))
        car = next(c for c in meta.calls if c[2].get('media_type') == 'CAROUSEL')
        self.assertEqual(car[2]['caption'], 'Gran carrera @patro1')   # tal cual: las etiquetas las pone la app al aprobar
        estados = [a['p_estado'] for f, a in rpcs if f == 'ig_cronica_estado']
        self.assertEqual(estados, ['publicando', 'publicada'])
        self.assertEqual(rpcs[-1][1]['p_url'], 'https://www.instagram.com/p/abc/')
        self.assertIn('PUBLICADA', out)
        self.assertEqual(self.registro[0]['key'], '2026-12-10|prueba 7')
        self.assertEqual(self.registro[0]['fotos'], ['P1-1.jpg', 'P1-2.jpg'])
        self.assertEqual(self.quitadas, [])

    def test_reservada_por_otra_ejecucion_se_salta(self):
        code, rpcs, meta, out = self.run_main([self.cron()], estado_ok=False)
        self.assertEqual(code, 0)
        self.assertFalse(any(c[1].endswith('/media_publish') for c in meta.calls))
        self.assertIn('saltada', out)

    def test_sin_fotos_queda_en_error(self):
        code, rpcs, meta, out = self.run_main([self.cron(fotos=[])])
        self.assertEqual(code, 1)
        self.assertEqual([a['p_estado'] for f, a in rpcs if f == 'ig_cronica_estado'], ['publicando', 'error'])
        self.assertEqual(meta.calls, [])

    def test_texto_demasiado_largo(self):
        code, rpcs, meta, out = self.run_main([self.cron(texto='a' * 2300)])
        self.assertEqual(code, 1)
        self.assertIn('2200', out)

    def test_dry_run_no_reserva_ni_publica(self):
        code, rpcs, meta, out = self.run_main([self.cron()], argv=('--dry-run',))
        self.assertEqual(code, 0)
        self.assertEqual([f for f, a in rpcs], ['ig_cronicas_listas'])
        self.assertEqual(meta.calls, [])

    def test_si_no_se_puede_marcar_no_se_anota_error(self):
        code, rpcs, meta, out = self.run_main([self.cron()], estado_ok='falla_marcar')
        self.assertEqual(code, 1)
        self.assertNotIn('error', [a['p_estado'] for f, a in rpcs if f == 'ig_cronica_estado'])
        self.assertIn('NO la vuelvas a guardar', out)

    def test_token_caducado_para(self):
        code, rpcs, meta, out = self.run_main([self.cron(), self.cron(id='P2')], publicar_falla=pub.ApiError('caducado', 190))
        self.assertEqual(code, 2)
        self.assertEqual(self.quitadas, ['P1-1.jpg', 'P1-2.jpg'])   # no se publicó: se quitan las fotos subidas
        self.assertEqual(self.registro, [])
        self.assertEqual(sum(1 for f, a in rpcs if f == 'ig_cronica_estado' and a['p_estado'] == 'publicando'), 1)

    def test_foto_4_5(self):
        jpg = ic.foto_jpeg(foto(1200, 800))
        self.assertEqual(Image.open(io.BytesIO(jpg)).size, (1080, 1350))


if __name__ == '__main__':
    unittest.main()
