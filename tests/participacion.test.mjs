import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoApi } from '../js/api.js';
import { yearBonuses, bonusConfigFor, directorBoard } from '../js/logic.js';

const year = new Date().getFullYear();
const runners = ['Ana', 'Bea'].map((name) => ({ id: name, name, code: name, contract: 'renovacion' }));
const row = { runner_id: 'Ana', year, circuit: 'Copa Aragón', status: 'confirmado', position: 2 };
function data(extra = {}) {
  const snapshot = { runners, races: [], results: [], registrations: [], registration_entries: [], ...extra };
  return demoApi({ getItem: (key) => key.endsWith('-admin') ? null : JSON.stringify(snapshot), setItem() {} });
}

test('la jornada 12 puede ser un abandono, también antes del traspaso a resultados', () => {
  const races = Array.from({ length: 11 }, (_, i) => ({ date: '2026-03-' + String(i + 1).padStart(2, '0'), results: [{ runner_id: 'Ana', position: 7 }] }));
  const g = { date: '2026-04-04', name: 'Clásica', entries: [{ runner_id: 'Ana', self_dnf: true }, { runner_id: 'Bea' }] };
  const bonus = (rs, gs) => yearBonuses(2026, rs, gs, runners, bonusConfigFor({}, 2026))[0];
  const a = bonus(races, [g]);
  const b = bonus([...races, { ...g, results: [{ runner_id: 'Ana', dnf: true }] }], []);
  assert.equal(a.count, 12);
  assert.equal(a.planned, 0);
  assert.equal(a.amount, 50);
  assert.equal(a.penalty, 0);
  assert.deepEqual(a, b);
  assert.deepEqual(directorBoard({ registrations: [g], runners }, '2026-04-05').pendingResults[0].missing, ['Bea']);
});

test('la plaza sin puesto ni abandono no da jornadas ni en Dirección ni en Mi temporada', async () => {
  const race = { id: 'r', date: year + '-01-01', name: 'Prueba' };
  const api = data({ races: [race], results: [{ race_id: race.id, runner_id: 'Ana', position: null }] });
  await api.signIn();
  const { races } = await api.loadAll();
  const rows = yearBonuses(year, races, [], runners, bonusConfigFor({}, year));
  assert.equal(rows.find((r) => r.runner.id === 'Ana').count, 0);
  assert.equal((await api.runnerView('Ana')).bonus.done, 0);
});

test('un podio ya grabado solo suma una vez y no se duplica desde Dirección ni desde el corredor', async () => {
  const rows = [row, { ...row, circuit: 'COPA-ARAGON' }];
  const api = data({ circuit_podiums: rows });
  await api.signIn();
  const by = yearBonuses(year, [], [], runners, bonusConfigFor({}, year), rows);
  assert.equal(by.find((r) => r.runner.id === 'Ana').extra, 4);
  assert.equal((await api.runnerView('Ana')).bonus.extra, 4);
  await assert.rejects(api.saveCircuitPodium({ ...row, circuit: 'Copa  Aragon' }), /circuito_repetido/);
  await assert.rejects(api.runnerProposeCircuit('Ana', 'copa aragon', year, 1, 'absoluta'), /ya_existe|circuito_repetido/);
  await api.saveCircuitPodium({ ...row, runner_id: 'Bea' });
  assert.equal((await api.runnerView('Bea')).bonus.extra, 4);
});

test('a los ocho días se conserva la inscripción y el pago del compañero que falta', async () => {
  const race = { id: 'g', name: 'Carrera', date: '2020-05-01' };
  const api = data({ registrations: [race], registration_entries: [
    { runner_id: 'Ana', registration_id: 'g', self_position: 5 },
    { runner_id: 'Bea', registration_id: 'g', paid_at: race.date, paid_amount: 25 },
  ] });
  await api.signIn();
  assert.equal(await api.autoPromote(), 0);
  const b = await api.runnerView('Bea');
  assert.equal(b.registrations[0].entries.find((e) => e.runner_id === 'Bea').paid_amount, 25);
  await api.adminSetResult('reg', 'g', 'Bea', 8);
  assert.equal(await api.autoPromote(), 1);
  assert.equal(await api.autoPromote(), 0);
  assert.equal((await api.loadAll()).races[0].results.length, 2);
});
