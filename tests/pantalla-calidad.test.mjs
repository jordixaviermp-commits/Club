// Pantalla «Calidad de datos» (js/pantallas/calidad.js): se pinta en Node con datos de la demostración.
import test from "node:test";
import assert from "node:assert/strict";
import { S, ui } from "../js/core.js";
import { demoApi } from "../js/api.js";
import * as calidad from '../js/pantallas/calidad.js';

globalThis.location = { hash: '#/calidad' };
const mem = new Map();
const api = demoApi({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) });
await api.signIn();
ui.api = api;
ui.frame = (title, body) => `<h1>${title}</h1>${body}`;
ui.render = () => {};
S.session = { isAdmin: true };
S.data = await api.loadAll();

test('la pantalla se registra en la ruta «calidad» de la dirección', () => {
  assert.equal(calidad.views.admin.calidad, calidad.viewQuality);
});

test('se pinta con el marco y sin lanzar errores', () => {
  const html = calidad.viewQuality();
  assert.match(html, /^<h1>/);
  assert.ok(html.length > 50);
});
