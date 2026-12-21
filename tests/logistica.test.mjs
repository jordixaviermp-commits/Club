import test from 'node:test';
import assert from 'node:assert/strict';
import { demoApi } from '../js/api.js';
import { postKeyOf, todayISO } from '../js/logic.js';

const day = (offset) => todayISO(new Date(Date.now() + offset * 864e5));
async function init() {
  const values = new Map();
  const api = demoApi({ getItem: (k) => values.get(k), setItem: (k, v) => values.set(k, v) });
  await api.signIn();
  const [a, b] = (await api.loadAll()).runners;
  await api.signOut();
  const race = { name: 'Copa de prueba', date: day(17), modality: 'BTT' };
  const id = await api.runnerCreate(a.code, race, 'M40');
  const view = async (r) => (await api.runnerView(r.code)).registrations.find((g) => g.id === id);
  const own = async (r) => (await view(r)).entries.find((x) => x.runner_id === r.id);
  return { api, a, b, race, id, own, view };
}

test('baja del creador conserva prueba y pago personal, sin recuperar coches al volver', async () => {
  const { api, a, b, id, own, view } = await init();
  await api.runnerSetPaid(a.code, id, true, 25.15, day(-1));
  await api.runnerJoin(b.code, id, 'M50');
  await api.runnerCarSave(a.code, id, 1, 'Monzón', '07:30', '');
  await api.runnerCarJoin(b.code, (await api.runnerCars(a.code))[0].id);
  await api.runnerLeave(a.code, id);
  assert.equal((await own(b)).car_cancelled, true);
  assert.equal((await api.runnerView(a.code)).payment_history[0].paid_amount, 25.15);
  assert.equal((await api.runnerView(b.code)).payment_history.length, 0);
  await api.runnerJoin(a.code, id, 'Élite');
  assert.equal((await api.runnerCars(a.code)).length, 0);
  assert.equal((await own(a)).paid_amount, 25.15);
  assert.equal((await own(a)).paid_on, day(-1));
  assert.equal((await api.runnerView(a.code)).payment_history.length, 0);
  await api.runnerCarSave(b.code, id, 1, 'Fraga', '', '');
  assert.equal((await own(b)).car_cancelled, false);
  await api.runnerLeave(b.code, id);
  await api.runnerLeave(a.code, id);
  assert.equal((await view(a)).entries.length, 0);
});

test('la reserva compartida sigue a la carrera aplazada, con fechas originales y aviso privado', async () => {
  const { api, a, b, race, id, view } = await init();
  const booking = { ...race, key: postKeyOf(race), hotel: true, hotel_name: 'Hotel', check_in: day(16), booking_ref: 'privado' };
  await api.runnerPlanSave(a.code, booking);
  await api.runnerPlanShare(a.code, booking.key, [b.id], null);
  const next = { ...race, date: day(24), name: 'Copa nueva', suspended: true };
  await api.runnerUpdate(a.code, id, next);
  assert.ok(!(await view(a)).suspended);
  for (const r of [a, b]) {
    const [p] = await api.runnerPlans(r.code);
    assert.equal(p.key, postKeyOf(next));
    assert.equal(p.rescheduled_from, race.date);
    assert.equal(p.check_in, day(16));
    assert.equal(p.booking_ref, r === a ? 'privado' : undefined);
  }
  await api.runnerPlanSave(a.code, { ...booking, ...next, key: postKeyOf(next), check_in: day(23) });
  assert.equal((await api.runnerPlans(b.code))[0].rescheduled_from, undefined);
});
