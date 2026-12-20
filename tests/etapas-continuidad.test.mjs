import test from 'node:test';
import assert from 'node:assert/strict';
import { demoApi, mergeStageResults } from '../js/api.js';
import { alDia, todayISO, postKeyOf, podiumsOf } from '../js/logic.js';

function day(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return todayISO(d);
}
async function fixture() {
  const mem = new Map(), api = demoApi({ getItem: (k) => mem.get(k), setItem: (k,v) => mem.set(k,v) });
  await api.signIn();
  const me = (await api.loadAll()).runners[0];
  const g = { name:'Vuelta de prueba', date:day(-1), end_date:day(1), modality:'BTT' };
  const id = await api.runnerCreate(me.code, g, 'M40');
  const stages = [{ name:'Sprint', date:day(0) },{ name:'Meta', date:day(1) }];
  await api.runnerSetStages(me.code,'reg',id,stages);
  return { api, id, code:me.code, g, stages };
}

test('la general espera al día final, las etapas se anotan por separado y nunca por adelantado', async () => {
  const { api, id, code } = await fixture();
  const today = day(0), last = day(1), after = day(2);
  const due = (d, t) => alDia(d, null, t).items.some((x) => x.id === id && x.type === 'result');
  const d = await api.runnerView(code);
  assert.equal(due(d,today),false);
  assert.equal(due(d,last),false);
  assert.equal(due(d,after),true);
  await assert.rejects(api.runnerReport(code,'reg',id,2,'M40','general',4500,5), /vuelta_en_curso/);
  await assert.rejects(api.runnerSetStageResult(code,'reg',id,2,3,7,4500), /etapa_futura/);
  await assert.rejects(api.runnerSetStageResult(code,'reg',id,1,25,2,4500), /puesto_general_no_valido/);
  await api.runnerSetStageResult(code,'reg',id,1,3,7,4500);
  assert.equal((await api.runnerView(code)).bonus.done, d.bonus.done);
});

test('una victoria sigue en su etapa al renombrar la carrera e insertar un prólogo', async () => {
  const { api, id, code, g, stages } = await fixture();
  await api.runnerSetStageResult(code,'reg',id,1,1,14,4500);
  g.name='Vuelta corregida';
  await api.runnerUpdate(code,id,g);
  const updated = [{ name:'Prólogo',date:g.date }, ...stages];
  await api.runnerSetStages(code,'reg',id,updated);
  const get = () => api.runnerStageResults(code);
  assert.deepEqual((await get()).map((x) => [x.key,x.stage,x.position]), [[postKeyOf(g),2,1]]);
  const fresh = (await api.runnerView(code)).registrations.find((r) => r.id === id).stage_info;
  fresh[1].name = 'Sprint corregido';
  await api.runnerSetStages(code,'reg',id,fresh);
  await assert.rejects(api.runnerSetStages(code,'reg',id,[]), /etapas_con_resultados/);
  assert.equal((await get())[0].stage,2);
});

test('dirección suma los podios de etapa comunicados por el corredor, sin duplicar los manuales', () => {
  const result = { runner_id:'a',position:14 };
  const race = { date:day(-1), name:'Volta', results:[result], stage_info:[{name:'Prólogo'},{name:'Sprint'}] };
  const row = { race_key:postKeyOf(race), stage:2, runner_id:'a', position:1, time_seconds:100 };
  mergeStageResults([race],[row]);
  assert.deepEqual(result.stage_positions,[null,1]);
  assert.deepEqual(result.stage_times,[null,100]);
  assert.equal(podiumsOf([{ race, res:result }]).length,1);
  result.stage_positions = [null,3];
  mergeStageResults([race],[row]);
  assert.deepEqual(result.stage_positions,[null,3]);
});
