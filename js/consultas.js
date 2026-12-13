// Consultas sobre los datos de la dirección (S.data): el panel del director, nombres, la configuración de bonos y las filas de la plantilla.
// Devuelven datos o listas a partir de S; las pantallas las usan para pintar. No cargan nada ni tocan el DOM.
import { S } from './core.js';
import { runnerById } from './piezas.js';
import { directorBoard, seenDays, seenLevel, todayISO, CONTRACTS, bonusConfigFor, yearBonuses } from './logic.js';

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
