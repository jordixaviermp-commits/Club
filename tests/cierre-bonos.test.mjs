import test from 'node:test';
import assert from 'node:assert/strict';
import { yearBonuses, bonusConfigFor, closedStatus, bonusStatus } from '../js/logic.js';

const runners = [
  { id: 'a', name: 'Ana', contract: 'renovacion' },
  { id: 'b', name: 'Bea', contract: 'renovacion' },
  { id: 'c', name: 'Cris', contract: 'renovacion_sin_licencia' },
  { id: 'd', name: 'Dani', contract: 'renovacion' },
];
const race = (id, date, ids) => ({ id, date, results: ids.map((runner_id) => ({ runner_id, position: 5 })) });
const races = Array.from({ length: 10 }, (_, i) => race('r' + i, `2026-0${(i % 9) + 1}-10`, ['a', 'b']));

test('sin cierre: se calcula con las reglas (10 carreras de renovación → penalización 100)', () => {
  const rows = yearBonuses(2026, races, [], runners, bonusConfigFor({}, 2026));
  assert.equal(rows.find((r) => r.runner.id === 'a').penalty, 100);
});

test('año cerrado a mano: manda la hoja, no las carreras', () => {
  const closed = { a: { carreras: 10, saldo: 0 }, b: { carreras: 12, saldo: 50 }, c: { carreras: 5, saldo: -150 } };
  const rows = yearBonuses(2026, races, [], runners, { ...bonusConfigFor({}, 2026), closed });
  const by = Object.fromEntries(rows.map((r) => [r.runner.id, r]));
  assert.deepEqual([by.a.amount, by.a.penalty, by.a.count], [0, 0, 10]);
  assert.deepEqual([by.b.amount, by.b.penalty, by.b.count], [50, 0, 12]);
  assert.deepEqual([by.c.amount, by.c.penalty, by.c.count], [0, 150, 5]);
  assert.equal(by.c.reachesMinimum, false);
  // sin fila en un año cerrado: a 0, con sus carreras de la app
  assert.deepEqual([by.d.amount, by.d.penalty, by.d.count, by.d.closed], [0, 0, 0, true]);
});

test('closedStatus sin «carreras» usa las de la app', () => {
  const st = closedStatus(bonusStatus(7, bonusConfigFor({}, 2026), 'renovacion'), { saldo: 0 });
  assert.equal(st.count, 7);
  assert.equal(st.penalty, 0);
});
