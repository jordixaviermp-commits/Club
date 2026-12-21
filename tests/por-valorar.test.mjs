import test from 'node:test';
import assert from 'node:assert/strict';
import { demoApi } from '../js/api.js';
import { todayISO, nextYearWatch, watchTbc } from '../js/logic.js';

test('la estrella conserva el circuito al apuntarse y no publica fechas estimadas', async () => {
  const mem = new Map();
  const api = demoApi({ getItem: k => mem.get(k), setItem: (k,v) => mem.set(k,v), removeItem: k => mem.delete(k) });
  await api.signIn();
  const [{ code }] = (await api.loadAll()).runners;
  const future = new Date();
  future.setDate(future.getDate() + 30);
  const data = { name: 'XCO de prueba', date: todayISO(future), circuit: 'Liga de prueba', modality: 'BTT' };
  const id = await api.runnerWatchSave(code, null, data);
  const saved = (await api.runnerWatchList(code)).find(w => w.id === id);
  const reg = (await api.runnerView(code)).registrations.find(g => g.name === data.name);
  assert.equal(saved.circuit, data.circuit);
  assert.equal(reg.race_type, 'circuito');
  await api.runnerJoin(code, reg.id, 'M40');
  assert.equal((await api.runnerView(code)).registrations.find(g => g.id === reg.id).circuit, data.circuit);
  const next = nextYearWatch(saved);
  assert.ok(watchTbc(next));
  assert.equal(next.circuit, data.circuit);
  await api.runnerWatchSave(code, null, next);
  assert.ok(!(await api.runnerView(code)).registrations.some(g => g.date === next.date && g.name === next.name));
});
