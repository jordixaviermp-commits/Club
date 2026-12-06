// Mensajes por grupos (WhatsApp) para la dirección. Una pantalla = un módulo.
import { S, copyText, esc, frame, ico, parseRoute, render } from '../core.js';
import { avatar, opt, when } from '../piezas.js';
import { board, namesOf, rosterRows } from '../consultas.js';
import { groupMessage, todayISO, formatDate } from '../logic.js';

const MSG_KINDS = [['results', '🏁 Faltan resultados'], ['next', '📅 Próxima carrera'], ['idle', '💤 Sin carreras apuntadas'], ['inactive', '📲 No usan la app'], ['low', '⚠️ Bajo el mínimo'], ['all', '📣 Todo el equipo']];

function msgGroup(kind, ref) {
  const b = board();
  if (kind === 'results') {
    const list = b.pendingResults; const x = list.find((y) => y.reg.id === ref) || list[0];
    return { ids: x ? x.missing : [], extra: { race: x?.reg.name }, pick: list.map((y) => [y.reg.id, `${y.reg.name} (${y.missing.length})`]), ref: x?.reg.id, empty: 'No falta ningún resultado. 🎉' };
  }
  if (kind === 'next') {
    const today = todayISO();
    const list = S.data.registrations.filter((g) => !g.suspended && g.date >= today).sort((p, q) => p.date.localeCompare(q.date)).slice(0, 12);
    const g = list.find((y) => y.id === ref) || list[0];
    const inn = new Set((g?.entries || []).map((e) => e.runner_id));
    return { ids: g ? S.data.runners.filter((r) => !inn.has(r.id)).map((r) => r.id) : [], extra: { race: g?.name, when: g ? when(g) : '' }, pick: list.map((y) => [y.id, `${formatDate(y.date, false)} · ${y.name}`]), ref: g?.id,
      note: g ? `${inn.size} ya apuntado${inn.size === 1 ? '' : 's'}: el mensaje va a los que aún no.` : '', empty: 'No hay inscripciones próximas.' };
  }
  if (kind === 'idle') return { ids: b.idle, empty: 'Todos tienen alguna carrera apuntada. 🎉' };
  if (kind === 'inactive') return b.activity ? { ids: b.activity.filter((x) => x.level === 'never' || x.level === 'cold').map((x) => x.id), empty: 'Todos han entrado en el último mes. 🎉' }
    : { ids: [], empty: 'Falta el cambio de Supabase de actividad (2026-11-19-actividad.sql).' };
  if (kind === 'low') return { ids: rosterRows().filter((x) => x.low).map((x) => x.r.id), empty: 'Nadie está por debajo del mínimo. 🎉' };
  return { ids: [], all: true };
}

export function viewMessages() {
  const { id, rest } = parseRoute();
  const kind = MSG_KINDS.some(([k]) => k === id) ? id : 'results';
  const g = msgGroup(kind, rest);
  const key = `${kind}|${g.ref || ''}`;
  if (S.msgKey !== key) { S.msgKey = key; S.msgOff = new Set(); }
  const on = g.ids.filter((x) => !S.msgOff.has(x));
  const text = groupMessage(kind, g.all ? [] : namesOf(on), g.extra || {});
  return frame('Mensaje al equipo', `
    <div class="msg-kinds">${MSG_KINDS.map(([k, l]) => `<a class="chip${k === kind ? ' on' : ''}" href="#/mensajes/${k}">${l}</a>`).join('')}</div>
    ${g.pick?.length > 1 ? `<label class="msg-pick">${kind === 'results' ? 'Carrera' : 'Inscripción'}<select data-msg-pick="${kind}">${g.pick.map(([v, l]) => opt(v, l, g.ref)).join('')}</select></label>` : ''}
    ${g.note ? `<p class="hint">${esc(g.note)}</p>` : ''}
    ${g.all ? '' : g.ids.length ? `<section class="card"><h3>Para ${on.length} de ${g.ids.length}</h3><p class="hint">Quita a quien no quieras nombrar.</p>
      <div class="who-chips">${namesOf(g.ids).map((n) => { const r = S.data.runners.find((x) => x.name === n); const off = S.msgOff.has(r.id);
        return `<button type="button" class="who${off ? ' off' : ''}" data-act="msg-who" data-id="${r.id}" aria-pressed="${!off}">${avatar(n)}${esc(n)}</button>`; }).join('')}</div></section>`
      : `<p class="card ok-card">${esc(g.empty || 'Nadie en este grupo.')}</p>`}
    ${g.all || on.length ? `<section class="card msg-box"><label>Mensaje <small class="muted">(puedes cambiarlo antes de enviar)</small><textarea id="msg-text" rows="8">${esc(text)}</textarea></label>
      <div class="row"><button class="btn primary wa-big" data-act="msg-wa">${ico('msg')}Enviar por WhatsApp</button><button class="btn" data-act="msg-copy">Copiar</button></div>
      <p class="hint">WhatsApp se abre para que elijas el chat (el grupo del equipo o una persona). Los nombres van con viñeta para que se vea a quién va.</p></section>` : ''}`, { back: '#/hoy' });
}

/** Esta pantalla en las rutas de la dirección. */
export const views = { admin: { mensajes: viewMessages } };

// Acciones (data-act) de esta pantalla: app.js las suma a su tabla.
export const actions = {
  'msg-who'(el) { const id = el.dataset.id; S.msgOff = S.msgOff || new Set(); if (S.msgOff.has(id)) S.msgOff.delete(id); else S.msgOff.add(id); render(); },
  'msg-wa'() { const t = document.getElementById('msg-text')?.value || ''; if (t.trim()) window.open(`https://wa.me/?text=${encodeURIComponent(t)}`, '_blank', 'noopener'); },
  'msg-copy'() { copyText(document.getElementById('msg-text')?.value || '', 'Mensaje copiado: pégalo en el chat'); },
};
