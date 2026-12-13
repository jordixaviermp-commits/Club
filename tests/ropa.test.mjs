import test from 'node:test';
import assert from 'node:assert/strict';
import { groupOf, allowance, draftFromOrder, linesFromDraft, draftProblem, orderTotals, clothingSheet, sheetWorkbook, sortSizes, parseSizes } from '../js/ropa.js';
import { makeXlsx } from '../js/xlsx.js';

const mai = { id: 'mai', line: 'equipo', name: 'Maillot', price: 25, sizes: ['S', 'M', 'L'], incl_nuevo: 2, incl_renovacion: 1, incl_sin_licencia: 0, max_extra: 3, sort: 1 };
const cul = { id: 'cul', line: 'equipo', name: 'Culotte', price: 40, sizes: ['S', 'M', 'L'], incl_nuevo: 2, incl_renovacion: 1, incl_sin_licencia: 0, max_extra: 3, sort: 2 };
const ano = { id: 'ano', line: 'calle', name: 'Anorak Urban V marino', ref: '103798.331', price: 35, old_price: 63, sizes: ['S', 'M', 'L'], max_extra: 10, sort: 4 };
const pan = { id: 'pan', line: 'calle', name: 'Pantalón largo Nilo marino', ref: '100165.300', price: 15, sizes: ['S', 'M', 'L'], max_extra: 10, sort: 1 };

test('lo que incluye cada contrato', () => {
  assert.equal(allowance(mai, 'nuevo'), 2);
  assert.equal(allowance(mai, 'renovacion'), 1);
  assert.equal(allowance(mai, 'renovacion_sin_licencia'), 0);
  assert.equal(allowance(mai, null), 0);
  assert.equal(allowance({ ...mai, included: 1 }, 'nuevo'), 1, 'si el servidor ya lo calculó, manda eso');
});

test('borrador: una talla por unidad incluida, sin decidir hasta que se elige', () => {
  const items = [{ ...mai, included: 2 }, { ...cul, included: 0 }];
  const d = draftFromOrder(items, null);
  assert.deepEqual(d.inc, { mai: [null, null] });
  assert.match(draftProblem(items, d), /talla de Maillot/);
  d.inc.mai = ['M', ''];                                  // el segundo: «no lo necesito»
  d.ext.push({ item: 'mai', size: 'L', qty: 1 }, { item: 'mai', size: 'M', qty: 2 });
  assert.equal(draftProblem(items, d), '');
  const lines = linesFromDraft(d);
  assert.deepEqual(lines, [{ item: 'mai', size: 'M', qty: 1, included: true }, { item: 'mai', size: 'L', qty: 1, included: false }, { item: 'mai', size: 'M', qty: 2, included: false }]);
  assert.deepEqual(orderTotals(lines, items), { units: 4, included: 1, amount: 75 });
  d.ext.push({ item: 'mai', size: 'S', qty: 1 });
  assert.match(draftProblem(items, d), /como mucho 3/);
});

test('borrador desde un pedido guardado (y vuelta)', () => {
  const items = [{ ...mai, included: 2 }];
  const order = { note: 'hola', lines: [{ item: 'mai', size: 'M', qty: 1, included: true }, { item: 'mai', size: 'L', qty: 2, included: false }] };
  const d = draftFromOrder(items, order);
  assert.deepEqual(d.inc.mai, ['M', ''], 'la unidad incluida no pedida queda como «no la necesito»');
  assert.deepEqual(d.ext, [{ item: 'mai', size: 'L', qty: 2 }]);
  assert.equal(d.note, 'hola');
  assert.equal(draftProblem(items, { inc: {}, ext: [], note: '' }), 'No has elegido ninguna prenda.');
});

test('tallas: orden de pequeña a grande y lista escrita a mano', () => {
  assert.deepEqual(sortSizes(['XL', 'S', '3XL', 'M', 'Rara', '10 años']), ['10 años', 'S', 'M', 'XL', '3XL', 'Rara']);
  assert.deepEqual(parseSizes(' S, M ,,L; S\nXL'), ['S', 'M', 'L', 'XL']);
});

const data = {
  items: [mai, cul, ano, pan],
  runners: [{ id: 'r1', name: 'Pere Soler', contract: 'nuevo' }, { id: 'r2', name: 'Anna Puig', contract: 'renovacion' }, { id: 'r3', name: 'Joan Ferrer' }],
  orders: [
    { id: 'o1', runner_id: 'r1', line: 'calle', campaign: '2026-27', paid: true, note: 'la M es para mi hijo' },
    { id: 'o2', runner_id: 'r2', line: 'calle', campaign: '2026-27', paid: false },
    { id: 'o3', runner_id: 'r1', line: 'equipo', campaign: '2027', paid: false },
    { id: 'o9', runner_id: 'r2', line: 'calle', campaign: '2025-26', paid: true },   // campaña anterior: no cuenta
  ],
  orderLines: [
    { order_id: 'o1', item_id: 'ano', size: 'L', qty: 1, included: false, unit_price: 35 },
    { order_id: 'o1', item_id: 'ano', size: 'M', qty: 1, included: false, unit_price: 35 },
    { order_id: 'o1', item_id: 'pan', size: 'L', qty: 2, included: false, unit_price: 15 },
    { order_id: 'o2', item_id: 'ano', size: 'S', qty: 1, included: false, unit_price: 35 },
    { order_id: 'o3', item_id: 'mai', size: 'M', qty: 2, included: true, unit_price: 0 },
    { order_id: 'o3', item_id: 'mai', size: 'M', qty: 1, included: false, unit_price: 25 },
    { order_id: 'o9', item_id: 'ano', size: 'S', qty: 9, included: false, unit_price: 35 },
  ],
};

test('hoja de ropa de club: detalle por corredor, por prenda y talla, totales y quién falta', () => {
  const s = clothingSheet(data, 'calle', '2026-27');
  assert.deepEqual(s.people.map((p) => [p.name, p.units, p.amount, p.paid]), [['Anna Puig', 1, 35, false], ['Pere Soler', 4, 100, true]]);
  assert.deepEqual(s.people[1].rows.map((x) => `${x.name} ${x.size} ${x.qty}`), ['Pantalón largo Nilo marino L 2', 'Anorak Urban V marino M 1', 'Anorak Urban V marino L 1'], 'por orden del catálogo y de talla');
  assert.deepEqual(s.perItem.map((a) => [a.name, a.bySize, a.units, a.amount]), [['Pantalón largo Nilo marino', { L: 2 }, 2, 30], ['Anorak Urban V marino', { L: 1, M: 1, S: 1 }, 3, 105]]);
  assert.deepEqual(s.sizes, ['S', 'M', 'L']);
  assert.deepEqual(s.totals, { people: 2, units: 5, included: 0, amount: 135, paid: 100, pending: 35, paidPeople: 1 });
  assert.deepEqual(s.missing.map((r) => r.name), ['Joan Ferrer']);
});

test('hoja de ropa de equipo: lo incluido no se cobra', () => {
  const s = clothingSheet(data, 'equipo', '2027');
  assert.equal(s.people[0].extras, 25);                                  // los extras
  assert.equal(s.people[0].fee, 175);                                    // más la aportación del contrato (nuevo): lo que ve el corredor
  assert.equal(s.people[0].amount, 200);                                 // = el total que paga
  assert.deepEqual(s.perItem[0], { item_id: 'mai', name: 'Maillot', ref: '', bySize: { M: 3 }, units: 3, included: 2, extra: 1, amount: 25 });
  assert.equal(s.totals.included, 2);
});

test('Excel: fórmulas de subtotal y total, y archivo .xlsx válido', () => {
  const wb = sheetWorkbook(clothingSheet(data, 'calle', '2026-27'), 'Ropa de club 2026-27');
  const det = wb[0].rows;
  const anna = det.findIndex((r) => r[0]?.v === 'Total Anna Puig');
  assert.equal(det[anna][6].f, `SUM(G${anna}:G${anna})`);
  const gt = det.find((r) => r[0]?.v === 'TOTAL GENERAL');
  assert.equal(gt[6].v, 135);
  assert.match(gt[6].f, /^G\d+\+G\d+$/);
  const bytes = makeXlsx(wb);
  assert.equal(String.fromCharCode(bytes[0], bytes[1]), 'PK');
  assert.ok(new TextDecoder().decode(bytes).includes('Pere Soler'));
});

test('grupos: verano, invierno y calle son ropa de club', () => {
  assert.deepEqual(['verano', 'invierno', 'calle', 'equipo'].map(groupOf), ['club', 'club', 'club', 'equipo']);
  assert.deepEqual(sortSizes(['6XL', '2XS', 'XL', '2XL']), ['2XS', 'XL', '2XL', '6XL']);
});

test('aportación del contrato: nuevo 175, renovación 65, sin licencia 0', async () => {
  const { CONTRACT_FEE } = await import('../js/ropa.js');
  assert.deepEqual(CONTRACT_FEE, { nuevo: 175, renovacion: 65, renovacion_sin_licencia: 0 });
});

test('estado de la ropa por corredor: Equipo y Hoy cuentan lo mismo, y solo cuenta la campaña abierta', async () => {
  const { ropaStatus, ropaDueTotals, orderAmount } = await import('../js/ropa.js');
  const c = {
    lines: [{ line: 'equipo', campaign: '2027' }, { line: 'calle', campaign: '2026-27' }],
    orders: [
      { id: 'o1', runner_id: 'a', line: 'equipo', campaign: '2027', paid: false },   // renovación: 65 de aportación + 25 de extras
      { id: 'o2', runner_id: 'b', line: 'equipo', campaign: '2027', paid: true },    // nuevo, ya pagado
      { id: 'o3', runner_id: 'c', line: 'equipo', campaign: '2024', paid: false },   // campaña antigua: no cuenta
      { id: 'o4', runner_id: 'd', line: 'equipo', campaign: '2027', paid: false },   // sin licencia y sin extras: nada que pagar
      { id: 'o5', runner_id: 'a', line: 'calle', campaign: '2026-27', paid: false },  // ropa de club con extras
    ],
    orderLines: [
      { order_id: 'o1', included: true, qty: 1, unit_price: 25 }, { order_id: 'o1', included: false, qty: 1, unit_price: 25 },
      { order_id: 'o2', included: true, qty: 2, unit_price: 25 },
      { order_id: 'o3', included: true, qty: 1, unit_price: 25 },
      { order_id: 'o4', included: true, qty: 1, unit_price: 25 },
      { order_id: 'o5', included: false, qty: 1, unit_price: 40 },
    ],
  };
  const runners = [{ id: 'a', contract: 'renovacion' }, { id: 'b', contract: 'nuevo' }, { id: 'c', contract: 'renovacion' }, { id: 'd', contract: 'renovacion_sin_licencia' }, { id: 'e', contract: 'nuevo' }];
  const st = Object.fromEntries(runners.map((r) => [r.id, ropaStatus(c, r)]));
  assert.equal(orderAmount(c.orders[0], c.orderLines, 'renovacion'), 90);
  assert.equal(st.a.due, 130); assert.equal(st.a.dueN, 2);          // 65 + 25 del equipo, y 40 de la de club
  assert.ok(st.a.equipo);
  assert.equal(st.b.due, 0); assert.equal(st.b.equipo.paid, true);   // pagado
  assert.equal(st.c.equipo, null);                                   // la de 2024 no es de la campaña actual: «sin pedido»
  assert.equal(st.d.dueN, 0); assert.ok(st.d.equipo);                // pedido, pero sin nada que pagar
  assert.equal(st.e.equipo, null); assert.equal(st.e.orders.length, 0);
  // el total de Hoy es la suma de los de cada corredor
  const tot = ropaDueTotals(c, runners);
  assert.equal(tot.eur, runners.reduce((n, r) => n + st[r.id].due, 0));
  assert.equal(tot.orders, runners.reduce((n, r) => n + st[r.id].dueN, 0));
  assert.deepEqual(tot, { n: 1, orders: 2, eur: 130 });   // un solo corredor debe, con dos pedidos
});

test('hoja de equipo: cada corredor paga la aportación del contrato más sus extras (igual que lo ve él), también sin extras', () => {
  const mk = (id, contract, extra) => ({ r: { id, name: id, contract }, o: { id: 'o' + id, runner_id: id, line: 'equipo', campaign: '2027', paid: false },
    l: [{ order_id: 'o' + id, item_id: 'mai', size: 'M', qty: 1, included: true, unit_price: 0 }, ...(extra ? [{ order_id: 'o' + id, item_id: 'mai', size: 'M', qty: 1, included: false, unit_price: 25 }] : [])] });
  const a = mk('ren', 'renovacion', false), b = mk('nue', 'nuevo', true), c = mk('sin', 'renovacion_sin_licencia', false);
  const s = clothingSheet({ items: [mai], runners: [a.r, b.r, c.r], orders: [a.o, b.o, c.o], orderLines: [...a.l, ...b.l, ...c.l] }, 'equipo', '2027');
  const by = Object.fromEntries(s.people.map((p) => [p.name, p]));
  assert.deepEqual([by.ren.fee, by.ren.extras, by.ren.amount], [65, 0, 65]);    // renovación solo con lo incluido: 65 € que se pueden marcar como pagados
  assert.deepEqual([by.nue.fee, by.nue.extras, by.nue.amount], [175, 25, 200]);
  assert.deepEqual([by.sin.fee, by.sin.extras, by.sin.amount], [0, 0, 0]);      // sin licencia y sin extras: nada que pagar
  assert.equal(s.totals.amount, 265); assert.equal(s.totals.pending, 265); assert.equal(s.totals.paid, 0);
  a.o.paid = true;   // marcar la aportación de «ren» como pagada mueve sus 65 € de pendiente a cobrado
  const s2 = clothingSheet({ items: [mai], runners: [a.r, b.r, c.r], orders: [a.o, b.o, c.o], orderLines: [...a.l, ...b.l, ...c.l] }, 'equipo', '2027');
  assert.equal(s2.totals.paid, 65); assert.equal(s2.totals.pending, 200);
  const wb = sheetWorkbook(s, 'Ropa de equipo 2027'), det = wb[0].rows;
  const i = det.findIndex((r) => r[0]?.v === 'Total ren');
  assert.equal(det[i][6].v, 65); assert.match(det[i][6].f, /^SUM\(G\d+:G\d+\)$/);   // la aportación entra en la suma
  assert.equal(det.find((r) => r[0]?.v === 'TOTAL GENERAL')[6].v, 265);
});
