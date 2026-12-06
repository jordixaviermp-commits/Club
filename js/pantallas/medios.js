// Medios de comunicación (dirección): en qué medio salió cada carrera y qué día. Una pantalla = un módulo.
import { S, esc, icon, ico, parseRoute, toast, confirmAction, download, run, infoDialog, yearPicker, photoToJpeg, api, render, frame, ui } from '../core.js';
import { yearOf, availableYears, toCsv, seasonRaces, mediaStats, MEDIA_KINDS, todayISO, formatDate } from '../logic.js';

// Lo que sigue en app.js (se enchufa al arrancar):
const reload = (...a) => ui.reload(...a);
const netTabs = (...a) => ui.netTabs(...a);

// ======================================================================
//  Medios de comunicación (dirección): en qué medio salió cada carrera y qué día
// ======================================================================

export const MEDIA_LABEL = Object.fromEntries(MEDIA_KINDS);
export const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
function mediaCsv(year) {
  const rows = (S.data.media || []).filter((m) => yearOf(m.race_date) === year).sort((a, b) => a.race_date.localeCompare(b.race_date) || a.published_on.localeCompare(b.published_on));
  return toCsv(rows.map((m) => [m.race_name, m.race_date, m.medium, MEDIA_LABEL[m.kind] || m.kind, m.published_on, m.url || '', m.has_photo ? 'Sí' : '', m.notes || '']), ['Carrera', 'Fecha de la carrera', 'Medio', 'Tipo', 'Fecha de publicación', 'Enlace', 'Foto', 'Notas']);
}
/** Ventana para anotar (o cambiar) una aparición en medios. Devuelve los datos (con `photo`: undefined = sin cambios, texto «data:image…» = foto nueva, null = quitarla), 'del' para borrarla o null si cancela. */
function askMedia(race, cur) {
  return new Promise((resolve) => {
    const dlg = document.getElementById('dialog'), known = [...new Set((S.data.media || []).map((m) => m.medium.trim()))].sort((a, b) => a.localeCompare(b, 'es'));
    let photo, shown = null;   // photo: lo que se devolverá; shown: la que se ve ahora (la ya guardada o la nueva)
    dlg.innerHTML = `<form method="dialog" class="dlg dlg-media"><h2>${ico('share')} ${cur ? 'Cambiar la aparición' : 'Salió en medios'}</h2><p><b>${esc(race.name)}</b> · ${esc(formatDate(race.date, false))}</p>
      <label>Medio<input name="medium" required maxlength="120" list="media-known" autocomplete="off" placeholder="Diario del Alto Aragón, Radio Monzón…" value="${esc(cur?.medium || '')}"><datalist id="media-known">${known.map((k) => `<option value="${esc(k)}">`).join('')}</datalist></label>
      <div class="grid2"><label>Tipo<select name="kind">${MEDIA_KINDS.map(([k, l]) => `<option value="${k}"${(cur?.kind || 'prensa') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label>Día de publicación<input type="date" name="day" required min="${esc(race.date)}" value="${esc(cur?.published_on || (todayISO() >= race.date ? todayISO() : race.date))}"></label></div>
      <fieldset class="md-proof"><legend>Prueba <small class="muted">(enlace, foto o las dos)</small></legend>
        <label>Enlace<input name="url" type="text" inputmode="url" maxlength="500" placeholder="https://…" value="${esc(cur?.url || '')}"></label>
        <div class="md-photo"><label class="md-ph" data-empty="1">${ico('camera')}<span>Foto de la noticia<small>se guarda con poca calidad</small></span><img alt="" hidden><input type="file" accept="image/*" name="photo" hidden></label>
          <button type="button" class="md-ph-x" data-md-del aria-label="Quitar la foto" title="Quitar la foto" hidden>${icon('M18 6L6 18M6 6l12 12')}</button></div>
        <p class="muted small md-ph-note">La foto sale en la memoria de la temporada como prueba. Una captura de la noticia basta.</p></fieldset>
      <label>Nota <small class="muted">(opcional)</small><input name="notes" maxlength="500" placeholder="Foto grande, entrevista, mención en portada…" value="${esc(cur?.notes || '')}"></label>
      <div class="dlg-actions"><button value="ok" class="btn primary">Guardar</button>${cur ? '<button value="del" class="btn danger ghost" formnovalidate>Borrar</button>' : ''}<button value="" class="btn ghost" formnovalidate>Cancelar</button></div></form>`;
    const lab = dlg.querySelector('.md-ph'), img = lab.querySelector('img'), x = dlg.querySelector('[data-md-del]');
    const paint = (src) => { shown = src; img.hidden = !src; if (src) img.src = src; else img.removeAttribute('src'); lab.classList.toggle('has', !!src); lab.dataset.empty = src ? '' : '1'; x.hidden = !src; };
    if (cur?.has_photo) api.getMediaPhoto(cur.id).then((d) => { if (d && photo === undefined && dlg.open) paint(d); }).catch(() => {});
    dlg.onchange = async (ev) => { const f = ev.target.closest('input[name="photo"]')?.files?.[0]; if (!f) return;
      try { photo = await photoToJpeg(f, 1000, { limit: 300000, q0: 0.55, qMin: 0.35, tries: 7 }); paint(photo); } catch (e) { toast(e?.message || 'No se pudo leer la foto', true); } };
    dlg.onclick = (ev) => { if (!ev.target.closest('[data-md-del]')) return; ev.preventDefault(); photo = null; lab.querySelector('input').value = ''; paint(null); };   // quitar la foto (la ya guardada o la recién elegida)
    dlg.onclose = () => {
      dlg.onchange = null; dlg.onclick = null;
      const v = dlg.returnValue; if (v === 'del') return resolve('del'); if (v !== 'ok') return resolve(null);
      const f = (n) => dlg.querySelector(`[name="${n}"]`).value.trim();
      resolve({ medium: f('medium'), kind: f('kind'), published_on: f('day'), url: cleanWebUrl(f('url')) || null, notes: f('notes') || null, photo });
    };
    dlg.returnValue = '';
    dlg.showModal(); dlg.querySelector('input[name="medium"]')?.focus();
  });
}
/** Guarda (o quita) la foto de una aparición; si falta el SQL de las fotos, avisa sin perder la aparición. */
async function saveMediaPhotoSafe(id, photo) { try { await api.saveMediaPhoto(id, photo); } catch (e) { toast('La aparición se guardó, pero falta activar las fotos: ejecuta 2026-12-17-medios-foto.sql en Supabase.', true); } }
/** Carga las fotos de las apariciones para la memoria (una vez) y repinta. */
export async function loadMediaPhotos(ids) { S.mediaPhotos = {}; try { S.mediaPhotos = await api.listMediaPhotos(ids); } catch { S.mediaPhotos = {}; } if (parseRoute().view === 'memoria') render(); }
const cleanWebUrl = (u) => { const t = String(u || '').trim(); if (!t) return ''; return /^https?:\/\//i.test(t) ? t : `https://${t}`; };

export function viewMedia() {
  const head = (inner) => frame('Redes', `${netTabs('med')}${inner}`, { actions: S.data.media ? `<button class="icon-btn" data-act="media-csv" aria-label="Descargar la lista en CSV" title="Descargar CSV">${ico('download')}</button>` : '' });
  if (S.data.media === null || S.data.media === undefined) return head('<p class="card warn">Aún no está activado: falta ejecutar en Supabase <code>supabase/cambios/2026-12-06-medios.sql</code> (1 trozo).</p>');
  const years = availableYears(S.data.races); if (!years.includes(S.year)) S.year = years[0];
  const year = S.year, today = todayISO(), races = seasonRaces(S.data.races, S.data.registrations, year, today), st = mediaStats(S.data.media, races, year);
  const f = S.mediaF || 'all', by = new Map(); for (const m of st.rows) (by.get(m.race_key) || by.set(m.race_key, []).get(m.race_key)).push(m);
  const list = races.filter((r) => (f === 'with' ? by.has(r.key) : f === 'without' ? !by.has(r.key) : true)).sort((a, b) => b.date.localeCompare(a.date));
  const tile = (ic, label, val, sub = '') => `<div class="md-tile">${ico(ic)}<b>${val}</b><span>${label}</span>${sub ? `<em>${sub}</em>` : ''}</div>`;
  const row = (m) => `<li><span class="md-k ${esc(m.kind)}">${esc(MEDIA_LABEL[m.kind] || m.kind)}</span><span class="md-n"><b>${esc(m.medium)}</b><small class="muted">${esc(formatDate(m.published_on, false))}${m.notes ? ' · ' + esc(m.notes) : ''}</small></span>${m.has_photo ? `<button type="button" class="icon-btn" data-act="media-photo" data-id="${esc(m.id)}" aria-label="Ver la foto de la noticia" title="Ver la foto">${ico('camera')}</button>` : ''}${m.url ? `<a class="icon-btn" href="${esc(m.url)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir la noticia en ${esc(hostOf(m.url) || 'la web')}" title="${esc(hostOf(m.url))}">${ico('ext')}</a>` : ''}<button type="button" class="icon-btn" data-act="media-edit" data-id="${esc(m.id)}" aria-label="Cambiar">${ico('pen')}</button></li>`;
  const card = (r) => { const ms = by.get(r.key) || [];
    return `<article class="card md-race${ms.length ? ' has' : ''}"><div class="md-h"><span class="md-ck">${ms.length ? ico('check') : ico('ban')}</span><span class="md-t"><b>${esc(r.name)}</b><small class="muted">${esc(formatDate(r.date, false))}${r.place ? ' · ' + esc(r.place) : ''}</small></span>
      <button type="button" class="btn small${ms.length ? '' : ' primary'}" data-act="media-add" data-key="${esc(r.key)}">${ico('plus')}${ms.length ? 'Otra' : 'Salió en medios'}</button></div>
      ${ms.length ? `<ul class="md-list">${ms.map(row).join('')}</ul>` : '<p class="muted small md-none">Sin apariciones en medios.</p>'}</article>`; };
  return head(`${yearPicker(years)}
    <div class="md-tiles">${tile('share', st.total === 1 ? 'aparición' : 'apariciones', st.total)}${tile('book', st.media === 1 ? 'medio' : 'medios', st.media)}${tile('flag', 'carreras con medios', `${st.coveredN}/${st.racesN}`, st.racesN ? `${st.pct} %` : '')}</div>
    <div class="years md-f">${[['all', 'Todas'], ['with', `Con medios (${st.coveredN})`], ['without', `Sin medios (${st.racesN - st.coveredN})`]].map(([k, l]) => `<button class="chip${f === k ? ' on' : ''}" data-act="media-f" data-f="${k}">${l}</button>`).join('')}</div>
    ${list.length ? list.map(card).join('') : `<p class="empty">${st.racesN ? 'Nada en esta lista.' : 'Aún no hay carreras en ' + year + '.'}</p>`}
    ${st.byMedium.length ? `<h2 class="sec-h">${ico('bars')} Por medio <small>(${year})</small></h2><ol class="md-rank">${st.byMedium.map((x) => `<li><b>${esc(x.name)}</b><span>${x.n}</span></li>`).join('')}</ol>
      <p class="muted small">${MEDIA_KINDS.filter(([k]) => st.byKind[k]).map(([k, l]) => `${l}: ${st.byKind[k]}`).join(' · ')}. La estadística completa sale también en la Memoria para patrocinadores.</p>` : '<p class="muted small">Cuando anotes apariciones saldrá aquí el resumen por medio, y en la Memoria para patrocinadores.</p>'}`);
}

/** Esta pantalla en las rutas de la dirección (#/medios). */
export const views = { admin: { medios: viewMedia } };

// Acciones (data-act) de esta pantalla: app.js las suma a su tabla.
export const actions = {
  'media-f'(el) { S.mediaF = el.dataset.f; render(); },
  'media-csv'() { download(`monzon-medios-${S.year}.csv`, mediaCsv(S.year), 'text/csv;charset=utf-8'); },
  async 'media-add'(el) {
    const r = seasonRaces(S.data.races, S.data.registrations, S.year, todayISO()).find((x) => x.key === el.dataset.key); if (!r) return;
    const v = await askMedia(r, null); if (!v || v === 'del') return;
    const { photo, ...row } = v;
    await run(async () => { const id = await api.saveMedia({ race_key: r.key, race_name: r.name, race_date: r.date, ...row }); if (photo) await saveMediaPhotoSafe(id, photo); await reload(); }, '📰 Aparición anotada');
    render();
  },
  async 'media-edit'(el) {
    const m = (S.data.media || []).find((x) => x.id === el.dataset.id); if (!m) return;
    const v = await askMedia({ name: m.race_name, date: m.race_date }, m); if (!v) return;
    if (v === 'del') { if (!await confirmAction('Borrar la aparición', `Se quitará <b>${esc(m.medium)}</b> de «${esc(m.race_name)}».`, 'Sí, borrar')) return; await run(async () => { await api.deleteMedia(m.id); await reload(); }, 'Aparición borrada'); }
    else { const { photo, ...row } = v; await run(async () => { await api.saveMedia({ id: m.id, ...row }); if (photo !== undefined && (photo || m.has_photo)) await saveMediaPhotoSafe(m.id, photo); S.mediaPhotos = undefined; await reload(); }, 'Aparición guardada'); }
    render();
  },
  async 'media-photo'(el) {   // la foto de una aparición, en grande
    const m = (S.data.media || []).find((x) => x.id === el.dataset.id); if (!m) return;
    const d = await api.getMediaPhoto(m.id).catch(() => null); if (!d) return toast('No se pudo cargar la foto', true);
    await infoDialog(m.medium, `<p class="muted small">${esc(m.race_name)} · ${esc(formatDate(m.published_on, false))}</p><img class="md-big" src="${esc(d)}" alt="Foto de la noticia en ${esc(m.medium)}">${m.url ? `<p><a href="${esc(m.url)}" target="_blank" rel="noopener noreferrer">${ico('link')} Abrir el enlace</a></p>` : ''}`);
  },
};
