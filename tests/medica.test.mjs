import test from 'node:test';
import assert from 'node:assert/strict';
import { medicalStatus } from '../js/logic.js';

test('revisión médica: vale el año en que se hace y el siguiente', () => {
  assert.deepEqual(medicalStatus(2025, 2025), { state: 'ok', done: 2025, until: 2026, renew: 2027 });
  assert.equal(medicalStatus(2025, 2026).state, 'last');   // último año: en 2027 toca renovar
  assert.equal(medicalStatus(2025, 2027).state, 'expired');
  assert.equal(medicalStatus(2026, 2026).state, 'ok');
  assert.equal(medicalStatus(2026, 2027).state, 'last');
  assert.equal(medicalStatus(2026, 2027).renew, 2028);
});
test('revisión médica: sin dato o dato absurdo', () => {
  for (const v of [null, undefined, '', 'x', 12]) assert.equal(medicalStatus(v, 2026).state, 'none');
});
