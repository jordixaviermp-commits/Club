// Pantalla «Mensajes por grupos» (js/pantallas/mensajes.js): se pinta en Node con datos de la demostración.
import test from "node:test";
import assert from "node:assert/strict";
import { S, ui } from "../js/core.js";
import { demoApi } from "../js/api.js";
import * as mensajes from '../js/pantallas/mensajes.js';

globalThis.location = { hash: '#/mensajes/results' };
const mem = new Map();
const api = demoApi({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) });
await api.signIn();
ui.api = api;
ui.frame = (title, body) => `<h1>${title}</h1>${body}`;
ui.render = () => {};
S.session = { isAdmin: true };
S.data = await api.loadAll();

test('la pantalla se registra en la ruta «mensajes» y tiene sus tres acciones', () => {
  assert.equal(mensajes.views.admin.mensajes, mensajes.viewMessages);
  assert.deepEqual(Object.keys(mensajes.actions).sort(), ['msg-copy', 'msg-wa', 'msg-who']);
});

test('cada grupo de mensaje se pinta y ofrece las pestañas de grupos', () => {
  for (const k of ['results', 'next', 'idle', 'inactive', 'low']) {
    globalThis.location.hash = '#/mensajes/' + k;
    const html = mensajes.viewMessages();
    assert.match(html, /Mensaje al equipo/);
    assert.match(html, /msg-kinds/);
  }
});

test('«msg-who» quita y vuelve a poner a una persona', () => {
  ui.render = () => {};
  const el = { dataset: { id: 'x1' } };
  S.msgOff = new Set();
  mensajes.actions['msg-who'](el);
  assert.ok(S.msgOff.has('x1'));
  mensajes.actions['msg-who'](el);
  assert.ok(!S.msgOff.has('x1'));
});
