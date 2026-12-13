import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildClosing } from '../js/ropa.js';

const runner = (id, contract) => ({ id, name: id, contract });
test('cierre: bono, contrato del año siguiente, ropa de equipo y de club, pagado y total', () => {
  const rows = [
    { runner: runner('a', 'renovacion'), count: 15, amount: 50, penalty: 0 },
    { runner: runner('b', 'renovacion'), count: 4, amount: 0, penalty: 100 },
    { runner: runner('c', 'nuevo'), count: 20, amount: 100, penalty: 0 },
    { runner: runner('d', 'renovacion_sin_licencia'), count: 0, amount: 0, penalty: 0 },
  ];
  const clo = {
    orders: [{ id: 'o1', runner_id: 'a', line: 'equipo', campaign: '2028', paid: true }, { id: 'o2', runner_id: 'a', line: 'calle', campaign: '2026-27', paid: false },
      { id: 'o3', runner_id: 'b', line: 'equipo', campaign: '2027', paid: false }, { id: 'o4', runner_id: 'c', line: 'calle', campaign: '2026-27', paid: false }],
    orderLines: [{ order_id: 'o1', qty: 1, unit_price: 0, included: true }, { order_id: 'o1', qty: 2, unit_price: 20, included: false },
      { order_id: 'o2', qty: 1, unit_price: 25, included: false }, { order_id: 'o3', qty: 1, unit_price: 40, included: false }, { order_id: 'o4', qty: 1, unit_price: 25, included: false }],
  };
  const c = buildClosing(2027, rows, clo);
  assert.deepEqual(c.a, { carreras: 15, saldo: 50, contrato: 65, ropa: 40, club: 25, pagado: 105, total: 80 });
  assert.deepEqual(c.b, { carreras: 4, saldo: -100, contrato: 65, ropa: 0, club: 0, pagado: 0, total: 165 });   // el pedido de equipo 2027 era del cierre 2026
  assert.equal(c.c, undefined);   // las altas no entran
  assert.deepEqual(c.d, { carreras: 0, saldo: 0, contrato: 0, ropa: 0, club: 0, pagado: 0, total: 0 });
});

test('cierre: un alta del año ya renovado lleva su alta; si no la pagó, suma al total', () => {
  const rows = [{ runner: runner('n', 'renovacion'), count: 12, amount: 50, penalty: 0 }, { runner: runner('p', 'renovacion'), count: 12, amount: 50, penalty: 0 }];
  const clo = { orders: [{ id: 'e1', runner_id: 'n', line: 'equipo', campaign: '2027', paid: false }, { id: 'e2', runner_id: 'p', line: 'equipo', campaign: '2027', paid: true }],
    orderLines: [{ order_id: 'e1', qty: 1, unit_price: 0, included: true }, { order_id: 'e1', qty: 1, unit_price: 15, included: false }, { order_id: 'e2', qty: 1, unit_price: 0, included: true }] };
  const c = buildClosing(2027, rows, clo, { x: {} });
  assert.deepEqual(c.n.alta, { contrato: 175, ropa: 15, pagado: false });
  assert.equal(c.n.total, 65 + 190 - 50);
  assert.deepEqual(c.p.alta, { contrato: 175, ropa: 0, pagado: true });
  assert.equal(c.p.total, 15);
  assert.equal(buildClosing(2027, rows, clo, { n: {}, p: {} }).n.alta, undefined);   // ya tenía cierre el año anterior: no es alta
});
