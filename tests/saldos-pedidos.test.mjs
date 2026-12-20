import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoApi, supabaseApi } from '../js/api.js';
import { buildClosing, closingBalance, closingTotals, clothingQuote, refreshClothingDraft, linesFromDraft } from '../js/ropa.js';

async function setup() {
  const mem = new Map(), storage = { getItem: (k) => mem.get(k), setItem: (k, v) => mem.set(k, v) };
  const api = demoApi(storage);
  await api.signIn();
  const code = (await api.loadAll()).runners[0].code;
  return { api, code, storage };
}

test('saldo al cierre conserva la hoja antigua y devuelve el exceso de pagos', () => {
  assert.equal(closingBalance({ total: 80, pagado: 105 }), -25);
  assert.equal(closingBalance({ total: 80, pagado: 80 }), 0);
  assert.equal(closingBalance({ total: -20, pagado: 15 }), -35);
  assert.equal(closingBalance({ total: 55 }), 55);
  assert.equal(closingBalance({ saldo: 50 }), null);
  assert.deepEqual(closingTotals({ a: { total: 80, pagado: 105 }, b: { total: 83.3, pagado: 3.2 }, c: { saldo: 5 } }),
    { cobrar: 80.1, devolver: 25, incompletos: 1 });
});

test('pagar exclusivamente extras no marca la cuota del contrato como abonada', () => {
  const c = buildClosing(2027, [{ runner: { id: 'a', contract: 'renovacion' }, count: 15, amount: 50 }], {
    orders: [{ id: 'o', runner_id: 'a', line: 'equipo', campaign: '2028', paid: true }],
    orderLines: [{ order_id: 'o', qty: 1, unit_price: 25, included: false }],
  });
  assert.equal(c.a.pagado, 25);
  assert.equal(closingBalance(c.a), 15);
});

test('un fallo de lectura de ajustes no se transforma en una configuración vacía', async () => {
  const old = globalThis.window;
  globalThis.window = { supabase: { createClient: () => ({ from: (t) => ({ select: () => ({
    range: () => t === 'settings' ? { error: new Error('offline') } : { data: [] },
  }) }) }) } };
  try { await assert.rejects(supabaseApi('demo','demo').loadAll(), /offline/); }
  finally { globalThis.window = old; }
});

test('guardar y reabrir es atómico y protege los cierres de otros años', async () => {
  const { api, storage } = await setup();
  const old = { a: { carreras: 15, saldo: 50 } }, balances = { a: { total: 80, pagado: 105 } };
  await api.saveSetting('bonus_cierre', { 2026: old });
  const put = storage.setItem;
  storage.setItem = () => { throw new Error('offline'); };
  await assert.rejects(api.saveClosing(2027, balances, null), /offline/);
  storage.setItem = put;
  const before = (await api.loadAll()).settings;
  assert.deepEqual(before.bonus_cierre, { 2026: old });
  assert.equal(before.bonus_cierre_meta, undefined);
  await api.saveClosing(2027, balances, null);
  const closed = (await api.loadAll()).settings;
  assert.ok(closed.bonus_cierre_meta[2027].at);
  assert.deepEqual(closed.bonus_cierre, { 2026: old, 2027: balances });
  await assert.rejects(api.saveClosing(2027, balances, null), /cierre_modificado/);
  await assert.rejects(api.saveClosing(2027, null, old), /cierre_modificado/);
  await api.saveClosing(2027, null, balances);
  const after = (await api.loadAll()).settings;
  assert.deepEqual(after.bonus_cierre, { 2026: old });
  assert.deepEqual(after.bonus_cierre_meta, {});
});

test('cambio de precio o campaña pide confirmar el nuevo pedido sin perder la talla', async () => {
  const { api, code } = await setup();
  const catalog = await api.runnerClothing(code);
  const item = catalog.items.find((i) => i.line === 'calle');
  const draft = { inc: {}, ext: [{ item: item.id, qty: 1, size: 'L' }], note: 'ejemplo' };
  const lines = linesFromDraft(draft);
  const save = (data) => api.runnerClothingSave(code, 'calle', lines, draft.note, clothingQuote(data, 'calle', lines));
  await api.saveClothingItem({ id: item.id, price: 30 });
  await assert.rejects(save(catalog), /catalogo_modificado/);
  const updated = await api.runnerClothing(code);
  await api.saveClothingLine('calle', { campaign: '2027-28' });
  await assert.rejects(save(updated), /catalogo_modificado/);
  assert.equal((await api.adminClothing()).orders.length, 0);
  const fresh = await api.runnerClothing(code);
  assert.deepEqual(refreshClothingDraft(fresh.items.filter((i) => i.line === 'calle'), draft), draft);
  await save(fresh);
  const order = (await api.runnerClothing(code)).orders[0];
  assert.equal(order.campaign, '2027-28');
  assert.equal(order.lines[0].unit_price, 30);
  assert.equal(order.lines[0].size, 'L');
  await assert.rejects(api.runnerClothingSave(code, 'calle', [], null, clothingQuote(updated, 'calle', [])), /catalogo_modificado/);
  assert.equal((await api.adminClothing()).orders.length, 1);
});
