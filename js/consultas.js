// Consultas sobre los datos de la dirección (S.data): el panel del director, nombres, la configuración de bonos y las filas de la plantilla.
// Devuelven datos o listas a partir de S; las pantallas las usan para pintar. No cargan nada ni tocan el DOM.
import { S } from './core.js';
import { runnerById, euros } from './piezas.js';
import { directorBoard, seenDays, seenLevel, todayISO, CONTRACTS, bonusConfigFor, yearBonuses, contractLabel, seasonStats, yearOf, seasonByRunner } from './logic.js';

export const board = () => directorBoard({ races: S.data.races, registrations: S.data.registrations, runners: S.data.runners }, todayISO());

export const namesOf = (ids) => ids.map((id) => runnerById(id)?.name).filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'));

// Si el año está cerrado a mano (ajuste «bonus_cierre»), lleva los saldos fijados: `yearBonuses` los usa en vez de calcular.
export const bonusCfg = (year) => ({ ...bonusConfigFor(S.data?.settings?.bonus, year), closed: S.data?.settings?.bonus_cierre?.[year] || null });

/** Datos de cada corredor para la lista de la plantilla (bono de este año, carreras, estado). */
export function rosterRows() {
  const year = new Date().getFullYear();
  const counts = new Map();
  for (const r of S.data.races) for (const x of r.results) if (x.runner_id) counts.set(x.runner_id, (counts.get(x.runner_id) || 0) + 1);
  const bonusBy = new Map(yearBonuses(year, S.data.races, S.data.registrations, S.data.runners, bonusCfg(year), S.data.circuitPodiums || []).map((b) => [b.runner.id, b]));
  return S.data.runners.map((r) => { const b = bonusBy.get(r.id);
    const seen = Object.prototype.hasOwnProperty.call(r, 'last_seen') ? seenLevel(seenDays(r.last_seen)) : null;
    return { r, b, total: counts.get(r.id) || 0, noContract: !CONTRACTS.some((c) => c.id === r.contract), low: !!b && !b.reachesMinimum, withBonus: !!b?.tier, noApp: seen === 'never' || seen === 'cold' }; });
}

/** Cada crónica solo genera una tarea, aunque falle y además esté pendiente de revisión. */
export const chronicleFailed = (p) => p.status !== 'publicada' && (p.ig_state === 'error' || p.ai_state === 'error');
export function chronicleQueue(rows = []) {
  let errors = 0, review = 0, ready = 0;
  for (const p of rows) {
    if (chronicleFailed(p)) errors++;
    else if (p.status === 'enviada') review++;
    else if (p.status === 'lista') ready++;
  }
  return { errors, review, ready, pending: errors + review };
}

/** Solo las columnas visibles de las hojas. No guardar en el informe códigos de acceso, pagos ni notas. */
function reportDetails(year) {
  const sheets = new Map();
  const sheet = (id) => {
    if (!sheets.has(id)) sheets.set(id, { results: [], planned: [] });
    return sheets.get(id);
  };
  for (const race of S.data.races) {
    if (yearOf(race.date) !== year) continue;
    const { id, date, end_date, name, race_type, circuit, place, province, modality, subtype, km, elevation } = race;
    for (const res of race.results || []) {
      if (!res.runner_id) continue;
      const { position, general_position, time_seconds, dnf, category, stage_positions } = res;
      sheet(res.runner_id).results.push({
        x: { id, date, end_date, name, race_type, circuit, place, province, modality, subtype, km, elevation },
        y: { position, general_position, time_seconds, dnf, category, stage_positions: stage_positions?.slice() },
      });
    }
  }
  for (const g of S.data.registrations) {
    if (yearOf(g.date) !== year || g.suspended) continue;
    for (const e of g.entries || []) {
      if (e.runner_id && !e.self_position && !e.self_dnf) sheet(e.runner_id).planned.push({ id: g.id, name: g.name, date: g.date, end_date: g.end_date });
    }
  }
  const byDate = (a, b) => a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id));
  for (const d of sheets.values()) {
    d.results.sort((a, b) => byDate(a.x, b.x));
    d.planned.sort(byDate);
  }
  return sheets;
}

/** Cifras de una temporada: filas por corredor y totales. Es lo que se guarda al congelar el cierre. */
function seasonTotals(rows, year) {
  const t = rows.reduce((n, r) => ({ races: n.races + r.races, p: [n.p[0] + r.p[0], n.p[1] + r.p[1], n.p[2] + r.p[2]], km: n.km + r.km, time: n.time + r.time, timed: n.timed + r.timed,
    pay: n.pay + (r.b?.amount || 0), pen: n.pen + (r.b?.penalty || 0) }), { races: 0, p: [0, 0, 0], km: 0, time: 0, timed: 0, pay: 0, pen: 0 });
  return { ...t, podiums: t.p[0] + t.p[1] + t.p[2], bal: t.pay - t.pen, clubRaces: S.data.races.filter((r) => yearOf(r.date) === year).length,
    runners: rows.filter((r) => r.id).length, raced: rows.filter((r) => r.races).length };
}
export function seasonModel(year, archive = false) {
  const sheets = reportDetails(year);
  const cfg = bonusCfg(year);
  const bonus = yearBonuses(year, S.data.races, S.data.registrations, S.data.runners, cfg, S.data.circuitPodiums || []);
  const bOf = new Map(bonus.map((b) => [b.runner.id, b]));
  const rows = seasonStats(year, S.data.races, S.data.runners, contractLabel).map((r) => { const b = bOf.get(r.id);
    return { id: r.id, name: r.name, cat: r.cat, contract: r.contract, races: r.races, days: r.days, p: r.p, podiums: r.podiums, km: r.km, elev: r.elev, sheet: sheets.get(r.id) || { results: [], planned: [] }, time: r.time, timed: r.timed, provinces: r.provinces,
      b: b ? { count: b.bonusCount, extra: b.extra, reach: b.reachesMinimum, missing: b.missingToMinimum, closed: !!b.closed, tier: b.tier ? b.tier.races : null, top: b.tiers.at(-1)?.races || 1,
        amount: b.amount, penalty: b.penalty, planned: b.planned } : null }; });
  const model = { year, date: todayISO(), minimum: cfg.minimum, rows, tot: seasonTotals(rows, year) };
  if (archive) {
    // Solo los tramos del informe; no copiar saldos de otras temporadas.
    const { minimum, tiers, tiersByContract, penalty, circuitExtra } = cfg;
    model.rules = { minimum, tiers, tiersByContract, penalty, circuitExtra };
    model.previous = seasonModel(year - 1).tot;
    model.csv = seasonByRunner(year, S.data.races, S.data.runners, contractLabel, bonus);
  }
  return model;
}


// JSONB puede reordenar las claves y omitir valores indefinidos. Comparar por contenido.
const signature = (value) => JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map((key) => [key, v[key]])) : v);

/** Cambios desde el cierre congelado (por corredor). */
export function sinceClosing(live, frozen) {
  const old = new Map(frozen.rows.map((r) => [r.id || r.name, r]));
  const out = [];
  for (const r of live.rows) {
    const o = old.get(r.id || r.name);
    old.delete(r.id || r.name);
    if (!o) { out.push(`${r.name}: nuevo (${r.races} carreras)`); continue; }
    const d = [];
    if (o.races !== r.races) d.push(`carreras ${o.races} → ${r.races}`);
    if ((o.b?.amount || 0) !== (r.b?.amount || 0)) d.push(`bono ${euros(o.b?.amount || 0)} → ${euros(r.b?.amount || 0)}`);
    if ((o.b?.penalty || 0) !== (r.b?.penalty || 0)) d.push(`penalización ${euros(o.b?.penalty || 0)} → ${euros(r.b?.penalty || 0)}`);
    if (o.name !== r.name || o.cat !== r.cat || o.contract !== r.contract) d.push('ficha o contrato');
    if (o.km !== r.km) d.push(`km ${o.km} → ${r.km}`);
    if (o.elev != null && o.elev !== r.elev) d.push('desnivel');
    if (o.time !== r.time || o.timed !== r.timed) d.push('tiempo');
    if (signature(o.p) !== signature(r.p)) d.push('podios');
    if (o.days !== r.days) d.push('días de carrera');
    if (signature(o.b) !== signature(r.b) && o.b?.amount === r.b?.amount && o.b?.penalty === r.b?.penalty) d.push('cómputo del bono');
    if (o.sheet && signature(o.sheet) !== signature(r.sheet)) d.push('detalle de carreras');
    if (d.length) out.push(`${r.name}: ${d.join(', ')}`);
  }
  for (const r of old.values()) out.push(`${r.name}: ya no figura en el informe actual`);
  return out;
}
