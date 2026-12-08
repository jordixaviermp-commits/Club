import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

// Captura de Instagram por la API directa de Meta (scripts/instagram_captura.py), con una API simulada: sin red ni claves.
test('instagram_captura.py: pruebas de la captura (Python)', () => {
  const r = spawnSync('python3', ['-I', '-B', '-m', 'unittest', 'discover', '-s', 'tests/py', '-p', 'test_*.py'], { encoding: 'utf8' });
  assert.equal(r.status, 0, (r.stderr || '') + (r.stdout || ''));
});
