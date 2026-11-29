import test from 'node:test';
import assert from 'node:assert/strict';
import { monthGrid, monthGrid5 } from '../js/logic.js';

test('monthGrid5: nunca más de 5 filas y salen todos los días del mes una sola vez', () => {
  for (let y = 2025; y <= 2030; y++) for (let m = 1; m <= 12; m++) {
    const ym = `${y}-${String(m).padStart(2, '0')}`, { weeks } = monthGrid5(ym);
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate(), got = weeks.flat().filter(Boolean).sort();
    assert.ok(weeks.length <= 5, ym);
    assert.equal(got.length, days, ym);
    assert.equal(new Set(got).size, days, ym);
    weeks.forEach((w) => assert.equal(w.length, 7));
  }
});

test('monthGrid5: mayo de 2027 (empieza en sábado, 6 filas) lleva el 31 al hueco del lunes de la primera fila', () => {
  assert.equal(monthGrid('2027-05').length, 6);
  const { weeks, folded } = monthGrid5('2027-05');
  assert.equal(weeks.length, 5);
  assert.equal(weeks[0][0], '2027-05-31');
  assert.deepEqual([...folded], ['2027-05-31']);
  assert.equal(weeks[0][5], '2027-05-01');
});

test('monthGrid5: un mes que ya cabe en 5 filas no cambia', () => {
  const a = monthGrid('2026-12'), b = monthGrid5('2026-12');
  assert.deepEqual(b.weeks, a); assert.equal(b.folded.size, 0);
});
