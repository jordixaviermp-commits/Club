import test from 'node:test';
import assert from 'node:assert/strict';
import { S } from '../js/core.js';
import { chronicleQueue, seasonModel, sinceClosing } from '../js/consultas.js';
import { directorBoard, socialAudit, stageKeyOf } from '../js/logic.js';

test('Hoy cuenta una sola vez cada crónica fallida y no indica que esté esperando publicarse', () => {
  assert.deepEqual(chronicleQueue([{ status: 'lista', ig_state: 'error' }]), { errors: 1, review: 0, ready: 0, pending: 1 });
  assert.deepEqual(chronicleQueue([
    { status: 'enviada', ai_state: 'error', ig_state: 'error' },
    { status: 'lista', ig_state: 'pendiente' }, { status: 'enviada' },
    { status: 'publicada', ai_state: 'error' },
  ]), { errors: 1, review: 1, ready: 1, pending: 2 });
});

test('Hoy dirige primero al resultado más antiguo', () => {
  const registrations = ['2026-12-19', '2026-12-07'].map((date) => ({ name: date, date, entries: [{ runner_id: 'a' }] }));
  const b = directorBoard({ registrations, runners: [{ id: 'a' }] }, '2026-12-20');
  assert.deepEqual(b.pendingResults.map((x) => x.days), [13, 1]);
});

test('Redes no limpia la historia de la etapa 2 al pasar de inscripción a resultados', () => {
  const g = { name: 'Vuelta', date: '2026-12-10', end_date: '2026-12-11' };
  const posts = [{ key: stageKeyOf(g, 2) }, { key: '2026-12-10|borrada' }];
  const reg = { ...g, entries: [{ runner_id: 'a' }], stage_info: [{ date: g.date }, { date: g.end_date }] };
  const race = { ...g, results: [{ runner_id: 'a', position: 4 }], stages: ['A', 'B'] };
  for (const [races, regs] of [[[], [reg]], [[race], []]]) {
    assert.deepEqual(socialAudit(2026, races, regs, posts, '2026-12-14').orphans, [posts[1]]);
  }
});

test('Cierre guardado conserva detalle, desnivel, CSV y tramos aunque se edite una carrera', () => {
  const race = { id: 'r', name: 'Mi carrera', date: '2026-12-07', modality: 'BTT', km: 96, elevation: 1454,
    results: [{ runner_id: 'a', runner_name: 'Persona', position: 1, general_position: 5 }] };
  S.data = {
    races: [race], runners: [{ id: 'a', name: 'Persona', contract: 'renovacion', code: 'NUNCA_EXPORTAR' }],
    registrations: [{ name: 'Próxima', date: '2026-12-30', entries: [{ runner_id: 'a', paid_amount: 80 }] }], settings: {},
  };
  const snapshot = seasonModel(2026, true);
  // Postgres jsonb puede devolver claves reordenadas.
  const frozen = JSON.parse(JSON.stringify(snapshot, (_, value) => (value && typeof value === 'object' && !Array.isArray(value))
    ? Object.fromEntries(Object.entries(value).reverse()) : value));
  assert.deepEqual(sinceClosing(seasonModel(2026), frozen), []);
  assert.doesNotMatch(JSON.stringify(frozen), /NUNCA_EXPORTAR|paid_amount/);
  const old = frozen.rows[0];
  assert.equal(old.elev, 1454);
  assert.equal(old.sheet.planned.length, 1);
  assert.equal(frozen.csv[0][0], 'Persona');
  assert.equal(frozen.rules.minimum, frozen.minimum);
  race.name = 'Modificada';
  race.km = 200;
  race.results[0].position = 12;
  assert.equal(old.sheet.results[0].x.name, 'Mi carrera');
  assert.equal(old.sheet.results[0].x.km, 96);
  assert.equal(old.sheet.results[0].y.position, 1);
  const [change] = sinceClosing(seasonModel(2026), frozen);
  assert.match(change, /km 96 → 200/);
  assert.match(change, /podios/);
  assert.match(change, /detalle de carreras/);
  assert.match(sinceClosing({ rows: [] }, frozen)[0], /ya no figura/);
});
