// Pantalla «Medios» (js/pantallas/medios.js): se pinta en Node, sin navegador, con datos de la demostración.
import test from 'node:test';
import assert from 'node:assert/strict';
import { S, ui } from '../js/core.js';
import { demoApi } from '../js/api.js';
import { seasonRaces, todayISO } from '../js/logic.js';
import * as medios from '../js/pantallas/medios.js';

const mem = new Map();
const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const api = demoApi(storage);
await api.signIn();
ui.api = api;
ui.frame = (title, body) => `<h1>${title}</h1>${body}`;       // el marco vive en app.js
ui.netTabs = () => '<nav>tabs</nav>';
ui.reload = async () => { S.data = await api.loadAll(); };
ui.render = () => {};
globalThis.location = { hash: '#/medios' };
S.session = { isAdmin: true };
await ui.reload();

test('sin apariciones: la pantalla sale con las carreras de la temporada y sin ranking', () => {
  const html = medios.viewMedia();
  assert.match(html, /Redes/);
  assert.match(html, /Sin apariciones en m/);
});

test('con una aparición: sale el medio y el contador', async () => {
  const race = seasonRaces(S.data.races, S.data.registrations, S.year, todayISO())[0];
  assert.ok(race, 'la demostración tiene una carrera este año');
  await api.saveMedia({ race_key: race.key, race_name: race.name, race_date: race.date, medium: 'Diario del Alto Aragón', kind: 'prensa', url: null });
  await ui.reload();
  const html = medios.viewMedia();
  assert.match(html, /Diario del Alto Aragón/);
  assert.match(html, /1 aparici|aparición/);
  assert.match(medios.MEDIA_LABEL.prensa, /Prensa/);
});

test('el filtro «media-f» cambia la lista', () => {
  medios.actions['media-f']({ dataset: { f: 'with' } });
  assert.equal(S.mediaF, 'with');
  assert.match(medios.viewMedia(), /Diario del Alto Aragón/);
  medios.actions['media-f']({ dataset: { f: 'without' } });
  assert.doesNotMatch(medios.viewMedia(), /md-list/);
  S.mediaF = 'all';
});

test('se registra como vista de la dirección en #/medios', () => {
  assert.equal(medios.views.admin.medios, medios.viewMedia);
});
