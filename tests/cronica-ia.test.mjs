// Motivo por el que Claude no pudo corregir una crónica (ai_error), en palabras de la dirección.
import test from 'node:test';
import assert from 'node:assert/strict';
import { aiErrorHint } from '../js/logic.js';

test('sin motivo no se dice nada', () => {
  assert.equal(aiErrorHint(null), '');
  assert.equal(aiErrorHint('  '), '');
});

test('clave no válida, saldo agotado y modelo retirado', () => {
  assert.match(aiErrorHint('HTTP 401: invalid x-api-key'), /clave de la API.*anthropic_key/);
  assert.match(aiErrorHint('HTTP 403: forbidden'), /clave de la API/);
  assert.match(aiErrorHint('HTTP 400: Your credit balance is too low to access the Anthropic API.'), /saldo/);
  assert.match(aiErrorHint('HTTP 404: model: claude-sonnet-5-5'), /modelo.*chronicle_ai_queue/);
  assert.match(aiErrorHint('HTTP 400: model: not supported'), /modelo/);
});

test('saturación, red y respuestas que no llegan: reintentar', () => {
  for (const e of ['HTTP 529: Overloaded', 'HTTP 429: rate_limit', 'HTTP 500: api_error', 'sin respuesta: no llegó o caducó en el servidor', 'sin conexión: timeout'])
    assert.match(aiErrorHint(e), /Corregir otra vez con Claude/, e);
});

test('un error desconocido se muestra tal cual', () => {
  assert.equal(aiErrorHint('HTTP 400: max_tokens: too large'), 'HTTP 400: max_tokens: too large');
});
