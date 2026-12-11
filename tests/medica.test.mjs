import test from 'node:test';
import assert from 'node:assert/strict';
import { medicalStatus } from '../js/logic.js';

test('revisión médica: vale el año en que se hace y el siguiente', () => {
  assert.deepEqual(medicalStatus(2025, 2025), { state: 'ok', done: 2025, until: 2026, renew: 2027 });
  assert.equal(medicalStatus(2025, 2026).state, 'last');   // último año: en 2027 toca renovar
  assert.equal(medicalStatus(2025, 2027).state, 'expired');
  assert.equal(medicalStatus(2026, 2026).state, 'ok');
  assert.equal(medicalStatus(2026, 2027).state, 'last');
  assert.equal(medicalStatus(2026, 2027).renew, 2028);
});
test('revisión médica: sin dato o dato absurdo', () => {
  for (const v of [null, undefined, '', 'x', 12]) assert.equal(medicalStatus(v, 2026).state, 'none');
});

import { storyFile, parseStoryLog } from '../js/logic.js';
test('historias: nombre del fichero de la imagen como lo genera la tarea automática', () => {
  assert.equal(storyFile({ carrera: 'Prova 3', fecha: '2026-11-24', pagina: 1 }), '2026-11-24-prova-3-1.jpg');
  assert.equal(storyFile({ carrera: 'PROVA 4', fecha: '2026-11-30', pagina: 2 }), '2026-11-30-prova-4-2.jpg');
  assert.equal(storyFile({ carrera: 'Volta a Catalunya · Montsià', fecha: '2027-03-01', etapa: 3, pagina: 1 }), '2027-03-01-volta-a-catalunya-montsia-e3-1.jpg');
  assert.equal(storyFile({ carrera: 'Hola', fecha: '2026-11-29', etapa: 1, pagina: 1 }), '2026-11-29-hola-1.jpg');   // la etapa 1 no lleva sufijo
});
test('historias: el registro conserva las imágenes de cada entrada', () => {
  const log = parseStoryLog({ historias: [{ carrera: 'Prova', fecha: '2026-11-20', pagina: 1, publicada: '2026-11-19' }, { carrera: 'Prova', fecha: '2026-11-20', pagina: 2, publicada: '2026-11-19' }, { carrera: 'Prova', fecha: '2026-11-20', etapa: 2, pagina: 1, publicada: '2026-11-20' }] });
  const pre = [...log.byKey.entries()].find(([k]) => !k.includes('|e'))[1];
  assert.deepEqual(pre.pics.map((p) => p.file), ['2026-11-20-prova-1.jpg', '2026-11-20-prova-2.jpg']);
  assert.equal([...log.byKey.entries()].find(([k]) => k.endsWith('|e2'))[1].pics[0].etapa, 2);
});

import { resultDay } from '../js/logic.js';
test('resultados: a partir de las 13:00 la carrera de hoy ya cuenta como disputada', () => {
  const at = (h, m = 0) => new Date(2026, 11, 12, h, m);
  assert.equal(resultDay('2026-12-12', at(9, 30)), '2026-12-12');      // por la mañana, hoy sigue siendo hoy
  assert.equal(resultDay('2026-12-12', at(12, 59)), '2026-12-12');
  assert.equal(resultDay('2026-12-12', at(13, 0)), '2026-12-13');      // desde la 1 del mediodía: la de hoy ya es «pasada»
  assert.equal(resultDay('2026-12-31', at(18)), '2027-01-01');         // cambio de año
  assert.equal(resultDay(undefined, at(18)), undefined);
});

import { SUBTYPES, guessSubtype } from '../js/logic.js';
test('relevos: es un formato de BTT y de Carretera y se adivina por el nombre', () => {
  assert.ok(SUBTYPES.BTT.includes('Relevos') && SUBTYPES.Carretera.includes('Relevos'));
  assert.equal(SUBTYPES.BTT.at(-1), 'Otra');   // «Otra» sigue siendo la última
  assert.equal(guessSubtype('Campionat de relleus BTT', 'BTT'), 'Relevos');
  assert.equal(guessSubtype('Relevos Monzón 24 h', 'BTT'), 'Relevos');
  assert.equal(guessSubtype('Open Relay Team', 'Carretera'), 'Relevos');
  assert.equal(guessSubtype('Open XCM Graus', 'BTT'), 'XCM');   // lo de antes no cambia
});
