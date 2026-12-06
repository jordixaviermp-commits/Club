// Pantalla «Mi ropa» (js/pantallas/ropa.js): se pinta en Node, sin navegador, con un `S` de ejemplo y datos de la demostración.
import test from 'node:test';
import assert from 'node:assert/strict';
import { S, ui } from '../js/core.js';
import { demoApi } from '../js/api.js';
import * as ropa from '../js/pantallas/ropa.js';

const mem = new Map();
const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const api = demoApi(storage);
await api.signIn();                       // la demostración solo da la lista de corredores a la dirección
const runner = (await api.loadAll()).runners[0];

ui.api = api;
ui.frame = (title, body) => `<h1>${title}</h1>${body}`;          // el marco (pestañas, cabecera) vive en app.js
ui.previewBanner = () => '';
ui.render = () => {};
globalThis.location = { hash: '#/ropa' };
S.code = runner.code;
S.runnerData = { me: runner };

test('carga los pedidos de ropa del corredor y pinta la lista de pedidos', async () => {
  await ropa.loadClothing(true);
  assert.ok(S.clo, 'la demostración devuelve el catálogo');
  const html = ropa.viewRunnerClothes();
  assert.match(html, /Vestuario/);
  assert.match(html, /Ropa de club/);
  assert.match(html, /Ropa de equipo/);
});

test('la ropa de equipo enseña las prendas del catálogo', async () => {
  await ropa.loadClothing(true);
  globalThis.location = { hash: '#/ropa/equipo' };
  const html = ropa.viewRunnerClothes();
  assert.match(html, /Ropa de equipo/);
  assert.match(html, /Maillot/);
  assert.match(html, /Culotte/);
  globalThis.location = { hash: '#/ropa' };
});

test('añadir y quitar una prenda extra cambia el borrador (acción mr-add / mr-del)', async () => {
  await ropa.loadClothing(true);
  const item = S.clo.items.find((i) => i.line === 'equipo' && i.max_extra > 0);
  assert.ok(item);
  const before = S.cloDraft.equipo.ext.length;
  ropa.actions['mr-add']({ dataset: { line: 'equipo', item: item.id } });
  assert.equal(S.cloDraft.equipo.ext.length, before + 1);
  ropa.actions['mr-del']({ dataset: { line: 'equipo', i: String(before) } });
  assert.equal(S.cloDraft.equipo.ext.length, before);
});

test('la sección «Mi ropa» de Mi temporada sale sin pedidos y con ellos', async () => {
  await ropa.loadClothing(true);
  assert.equal(typeof ropa.miRopaSection(), 'string');
  assert.equal(typeof ropa.myClothesCard(), 'string');
});
