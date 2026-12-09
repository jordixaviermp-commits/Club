import io
import json
import os
import sys
import unittest
from contextlib import redirect_stdout
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'scripts'))
import instagram_publicar as p  # noqa: E402

URL = 'https://ejemplo.org/historia.jpg'


class FakeReq:
    def __init__(self, estados=('FINISHED',), fallo=None):
        self.calls, self.estados, self.fallo = [], list(estados), fallo

    def __call__(self, method, path, params=None):
        self.calls.append((method, path, dict(params or {})))
        if self.fallo and path.endswith(self.fallo[0]):
            raise self.fallo[1]
        if path.endswith('/media'):
            return {'id': 'C1'}
        if path == 'C1':
            return {'status_code': self.estados.pop(0) if self.estados else 'FINISHED'}
        if path.endswith('/media_publish'):
            return {'id': 'M9'}
        return {}


def run(argv, req):
    out = io.StringIO()
    with redirect_stdout(out), mock.patch.object(p.time, 'sleep'):
        code = p.main(argv, req=req)
    return code, json.loads(out.getvalue())


class Publicar(unittest.TestCase):
    def test_historia_publicada(self):
        req = FakeReq(estados=('IN_PROGRESS', 'FINISHED'))
        code, out = run([URL], req)
        self.assertEqual((code, out), (0, {'ok': True, 'media_id': 'M9'}))
        self.assertEqual(req.calls[0][2], {'image_url': URL, 'media_type': 'STORIES'})
        self.assertEqual(req.calls[-1], ('POST', f'{p.IG_ID}/media_publish', {'creation_id': 'C1'}))

    def test_solo_preparar_no_publica(self):
        req = FakeReq()
        code, out = run([URL, '--solo-preparar'], req)
        self.assertEqual(code, 0)
        self.assertFalse(out['publicado'])
        self.assertFalse(any(c[1].endswith('media_publish') for c in req.calls))

    def test_post_con_texto(self):
        req = FakeReq()
        code, _ = run([URL, '--post', '--texto', 'Crónica'], req)
        self.assertEqual(code, 0)
        self.assertEqual(req.calls[0][2], {'image_url': URL, 'caption': 'Crónica'})

    def test_contenedor_con_error(self):
        code, out = run([URL], FakeReq(estados=('ERROR',)))
        self.assertEqual(code, 1)
        self.assertFalse(out['ok'])

    def test_token_caducado(self):
        req = FakeReq(fallo=('/media', p.ApiError('Session has expired', 190, 400)))
        code, out = run([URL], req)
        self.assertEqual(code, 2)
        self.assertEqual(out['code'], 190)

    def test_sin_https(self):
        code, out = run(['http://ejemplo.org/a.jpg'], FakeReq())
        self.assertEqual(code, 1)
        self.assertFalse(out['ok'])


if __name__ == '__main__':
    unittest.main()
