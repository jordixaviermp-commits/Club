// Actividad: quién usa la app (dirección). Una pantalla = un módulo.
import { esc, frame, go, ico } from '../core.js';
import { avatar, bar, byName, msgBtn, runnerById } from '../piezas.js';
import { board } from '../consultas.js';
import { seenText } from '../logic.js';

export function viewActivity() {
  const b = board();
  if (!b.activity) return frame('Actividad', `<section class="card warn"><h2>Falta un cambio en Supabase</h2>
    <p>Para saber quién abre la app hay que ejecutar <b>supabase/cambios/2026-11-19-actividad.sql</b> en el editor SQL de Supabase. Desde ese momento se apunta la última vez que cada corredor entra con su enlace.</p></section>`, { back: '#/hoy' });
  const groups = [['hot', 'Activos esta semana', 'green'], ['warm', 'Este mes', 'blue'], ['cold', 'Hace más de un mes', 'amber'], ['never', 'No la han abierto nunca', 'red']];
  const by = (lv) => b.activity.filter((x) => x.level === lv).map((x) => ({ ...x, r: runnerById(x.id) })).filter((x) => x.r)
    .sort((p, q) => (p.days ?? 1e9) - (q.days ?? 1e9) || byName(p.r, q.r));
  const n = (lv) => b.activity.filter((x) => x.level === lv).length;
  const tot = b.activity.length || 1;
  return frame('Actividad', `
    <section class="card act-sum"><div class="act-bar">${groups.map(([lv, , tone]) => n(lv) ? `<span class="t-${tone}" style="flex:${n(lv)}">${n(lv)}</span>` : '').join('')}</div>
      <div class="act-leg">${groups.map(([lv, label, tone]) => `<span class="t-${tone}"><i></i>${label} <b>${n(lv)}</b></span>`).join('')}</div>
      <p class="hint">Cuenta cada vez que el corredor abre la app con su enlace personal. ${Math.round((n('hot') / tot) * 100)} % activos esta semana.</p></section>
    ${groups.map(([lv, label, tone]) => { const list = by(lv); if (!list.length) return '';
      return `<h2 class="sec-h t-${tone}"><i class="seen s-${lv}"></i> ${label} <span class="muted">(${list.length})</span></h2>
      <ul class="plist">${list.map((x) => `<li><a href="#/corredor/${x.r.id}">${avatar(x.r.name)}<span><b>${esc(x.r.name)}</b><small>${esc(seenText(x.days))}${x.r.category ? ' · ' + esc(x.r.category) : ''}</small></span>${ico('go')}</a></li>`).join('')}</ul>
      ${lv === 'cold' || lv === 'never' ? `<p class="center">${msgBtn('inactive')}</p>` : ''}`; }).join('')}`, { back: '#/hoy' });
}

/** Esta pantalla en las rutas de la dirección. */
export const views = { admin: { actividad: viewActivity } };
