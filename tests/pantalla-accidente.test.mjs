// Pantalla «En caso de accidente» (js/pantallas/accidente.js): se pinta en Node con los datos de js/seguros.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { S, ui, FED_KEY } from '../js/core.js';
import { FEDERACIONES, ORDEN_FEDERACIONES } from '../js/seguros.js';
import * as accidente from '../js/pantallas/accidente.js';

ui.frame = (title, body) => `<h1>${title}</h1>${body}`;
ui.render = () => {};
globalThis.location = { hash: '#/accidente' };
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
S.session = { isAdmin: false };

test('sin federación elegida: pide elegirla y ofrece una pestaña por federación', () => {
  S.fedSeguro = null;
  const html = accidente.viewAccident();
  assert.match(html, /Elige la federación de tu licencia/);
  for (const id of ORDEN_FEDERACIONES) assert.match(html, new RegExp(`data-f="${id}"`));
});

test('con cada federación sale su nombre y el teléfono del primer paso', () => {
  for (const id of ORDEN_FEDERACIONES) {
    S.fedSeguro = id;
    const html = accidente.viewAccident();
    assert.ok(html.includes(FEDERACIONES[id].nombre), `sale la ${id}`);
    const tel = FEDERACIONES[id].accidente.pasos.find((p) => p.tel)?.tel.numero;
    if (tel) assert.ok(html.includes(tel), `sale el teléfono de ${id}`);
  }
});

test('«fed-seguro» elige la federación y la recuerda en este móvil', () => {
  accidente.actions['fed-seguro']({ dataset: { f: ORDEN_FEDERACIONES[0] } });
  assert.equal(S.fedSeguro, ORDEN_FEDERACIONES[0]);
  assert.equal(mem.get(FED_KEY), ORDEN_FEDERACIONES[0]);
});

test('«copy-text» copia el texto con el mensaje dado', async () => {
  let copiado = null;
  Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async (t) => { copiado = t; } } }, configurable: true });
  globalThis.document = { getElementById: () => ({ textContent: '', className: '' }) };
  await accidente.actions['copy-text']({ dataset: { text: '044822137', msg: 'Número de póliza copiado' } });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(copiado, '044822137');
});
