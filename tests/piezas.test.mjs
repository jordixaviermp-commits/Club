// Piezas comunes (js/piezas.js): formato y etiquetas que usan varias pantallas. Se prueban sin navegador.
import test from 'node:test';
import assert from 'node:assert/strict';
import { S } from '../js/core.js';
import { euros, kmShort, speedText, perDayText, pctOf, dayMon, byName, medal, modClass, discClass, discLabel, modText, place, when, raceTile, raceSub, raceDays, bar, postKey } from '../js/piezas.js';

test('euros: separador de miles español y espacio duro antes del símbolo', () => {
  assert.equal(euros(12345), '12.345\u00a0€');   // en español los miles solo se agrupan desde 5 cifras
  assert.equal(euros(1234), '1234\u00a0€');
  assert.equal(euros(null), '0 €');
});

test('kmShort, speedText y pctOf', () => {
  assert.equal(kmShort(500), '500');
  assert.match(kmShort(1500), /^1,5/);
  assert.equal(pctOf(1, 4), 25);
  assert.equal(pctOf(1, 0), 0);
  assert.match(speedText(27.26), /27,3/);
  assert.match(perDayText(2.04), /2/);
});

test('dayMon y medal', () => {
  assert.equal(dayMon('2026-03-07'), '7 mar');
  assert.equal(dayMon(''), '');
  assert.equal(medal(1), '🥇');
  assert.equal(medal(4), '');
});

test('clases y etiquetas de disciplina', () => {
  assert.equal(modClass('Carretera'), 'm-carretera');
  assert.equal(modClass(null), 'm-otra');
  assert.equal(discClass('BTT', 'XCO'), 'd-btt-xco');
  assert.equal(discClass('BTT', ''), 'd-btt-sin');
  assert.equal(discLabel('BTT', 'XCO'), 'XCO');
  assert.equal(modText({ modality: 'BTT', subtype: 'XCO' }), 'BTT · XCO');
});

test('place junta lugar, provincia y país sin repetir; when y raceDays distinguen un día de varios', () => {
  assert.match(place({ place: 'Monzón', province: 'Huesca', country: 'España' }), /Monzón/);
  const un = { date: '2026-05-02', end_date: null }, varios = { date: '2026-05-02', end_date: '2026-05-04' };
  assert.equal(raceDays(un), 0);
  assert.equal(raceDays(varios), 3);
  assert.notEqual(when(varios), when(un));
});

test('raceTile y raceSub pintan una carrera', () => {
  const g = { date: '2026-05-02', name: 'Gran Fondo', modality: 'Carretera', place: 'Monzón' };
  assert.match(raceTile(g), /rc-date m-carretera/);
  assert.match(raceTile(g, { mine: true }), /mine/);
  assert.match(raceSub(g), /Monzón/);
});

test('byName ordena por nombre sin distinguir tildes; postKey es estable', () => {
  assert.deepEqual([{ name: 'Álvaro' }, { name: 'Zoe' }, { name: 'Berta' }].sort(byName).map((x) => x.name), ['Álvaro', 'Berta', 'Zoe']);
  assert.equal(postKey({ date: '2026-05-02', name: 'Gran Fondo' }), postKey({ date: '2026-05-02', name: 'gran fondo' }));
  assert.match(bar(40), /rs-bar/);
});

test('con S vacío, las piezas que lo leen no revientan', () => {
  S.data = null;
  assert.doesNotThrow(() => raceTile({ date: '2026-05-02', modality: 'BTT' }));
});
