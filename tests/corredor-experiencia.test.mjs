import test from 'node:test';
import assert from 'node:assert/strict';
import { freeRace, alDia } from '../js/logic.js';

const reg = (id, date, price, paid = false) => ({ id, date, price, name: id, entries: [{ runner_id: 'a', paid }] });
const athlete = (registrations, my_results = []) => ({ me: { id: 'a' }, registrations, my_results });
test('Corredor · precio cero no pide pago y precio sin informar sigue sin confirmar', () => {
  for (const price of [0, '0', '0,00 €', '0.00']) assert.equal(freeRace({ price }), true);
  for (const price of [false, null, '', '  ', undefined, '5,00 €']) assert.equal(freeRace({ price }), false);
  const a = athlete([reg('gratis', '2026-03-30', 0), reg('pagada', '2026-03-29', 10, true), reg('por ver', '2026-04-02', null)]);
  const out = alDia(a, null, '2026-03-28', 2026);
  assert.deepEqual(out.items.map((x) => x.id), ['por ver']);
  assert.equal(out.next.id, 'por ver');
  assert.equal(out.counts.pay, 1);
});
test('Corredor · los resultados y crónicas de años anteriores no aparecen al día en curso', () => {
  const d = athlete([reg('vieja', '2025-11-10', 0)], [{ race_id: 'anterior', date: '2025-10-12', name: 'Otro' }]);
  assert.equal(alDia(d, new Set(), '2026-03-28', 2026).total, 0);
  assert.deepEqual(alDia(d, new Set(), '2026-03-28', 2025).counts, { result: 2, cron: 2, pay: 0 });
  assert.equal(alDia(d, null, '2026-03-28').total, 2);
});
test('Corredor · en diciembre se mantiene el aviso de pago cercano de enero', () => {
  const d = athlete([reg('puente', '2027-01-03', 15), reg('lejos', '2027-01-28', 5)]);
  assert.equal(alDia(d, null, '2026-12-30', 2026).next.id, 'puente');
  assert.equal(alDia(d, null, '2026-12-30', 2025).total, 0);
});
test('Corredor · el aviso rojo de mañana precede al resultado todavía en plazo', () => {
  const d = athlete([reg('mañana', '2026-06-02', 20), reg('ayer', '2026-05-31', 0)]);
  assert.equal(alDia(d, null, '2026-06-01', 2026).next.id, 'mañana');
});
test('Corredor · el corte de las 13 h no adelanta el pago ni pierde el de Año Nuevo', () => {
  const d = { ...athlete([reg('fin', '2027-01-01', 15), reg('lejano', '2027-01-08', 40)]), today: '2026-12-31' };
  const out = alDia(d, null, '2027-01-01', 2026);
  assert.equal(out.counts.pay, 1);
  assert.equal(out.next.in, 1);
});
