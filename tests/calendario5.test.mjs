import test from 'node:test';
import assert from 'node:assert/strict';
import { monthGrid, monthGridFull } from '../js/logic.js';

test('monthGridFull: semanas completas de lunes a domingo, con los días del mes vecino', () => {
  for (let y = 2025; y <= 2030; y++) for (let m = 1; m <= 12; m++) {
    const ym = `${y}-${String(m).padStart(2, '0')}`, w = monthGridFull(ym), flat = w.flat();
    w.forEach((r) => assert.equal(r.length, 7, ym));
    assert.equal(w.length, monthGrid(ym).length, ym);              // las mismas filas que el calendario de siempre
    assert.equal(new Set(flat).size, flat.length, ym);
    assert.equal(new Date(flat[0] + 'T12:00:00Z').getUTCDay(), 1, ym);   // empieza en lunes
    const own = flat.filter((d) => d.startsWith(ym));
    assert.equal(own.length, new Date(Date.UTC(y, m, 0)).getUTCDate(), ym);
  }
});

test('monthGridFull: mayo de 2027 empieza el 26 de abril y acaba el 6 de junio', () => {
  const w = monthGridFull('2027-05');
  assert.equal(w.length, 6);
  assert.deepEqual(w[0], ['2027-04-26', '2027-04-27', '2027-04-28', '2027-04-29', '2027-04-30', '2027-05-01', '2027-05-02']);
  assert.deepEqual(w[5], ['2027-05-31', '2027-06-01', '2027-06-02', '2027-06-03', '2027-06-04', '2027-06-05', '2027-06-06']);
});
