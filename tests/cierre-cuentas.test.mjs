import test from 'node:test';
import assert from 'node:assert/strict';
import { closingOfOrder, closingClothes } from '../js/ropa.js';

test('a qué cierre va cada pedido', () => {
  assert.equal(closingOfOrder({ line: 'equipo', campaign: '2027' }), 2026);   // va con el contrato 2027
  assert.equal(closingOfOrder({ line: 'calle', campaign: '2026-27' }), 2027);
  assert.equal(closingOfOrder({ line: 'invierno', campaign: '2027-2028' }), 2028);
  assert.equal(closingOfOrder({ line: 'verano', campaign: '2027' }), 2027);
  assert.equal(closingOfOrder({ line: 'calle', campaign: 'Primavera' }), null);
});

test('ropa de un cierre: importes y pagado', () => {
  const orders = [
    { line: 'equipo', campaign: '2027', paid: true, lines: [{ qty: 1, included: true, unit_price: 0 }, { qty: 1, included: false, unit_price: 40 }] },
    { line: 'calle', campaign: '2026-27', paid: false, lines: [{ qty: 1, included: false, unit_price: 25 }] },
  ];
  assert.deepEqual(closingClothes(2026, orders, 'renovacion').map((x) => [x.line, x.fee, x.extras, x.amount, x.paid]), [['equipo', 65, 40, 105, true]]);
  assert.deepEqual(closingClothes(2027, orders, 'renovacion').map((x) => [x.line, x.amount, x.paid, x.group]), [['calle', 25, false, 'club']]);
});
