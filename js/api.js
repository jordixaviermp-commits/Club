// Acceso a datos. Dos versiones con la misma interfaz:
//  - Supabase (real), cuando config.js tiene URL y clave.
//  - Demostración, guardada solo en este navegador, para probar la app sin montar nada.
import { hasResult, hasReport, circuitKey, uniqueCircuits, postKeyOf, watchTbc, streakCount, newCode, todayISO, pastLimit, numDays, yearOf, SUBTYPES, parseKm, normalize, parseElev, parsePrice, cleanStages, stageTotals } from './logic.js';

/** Demo: «corrige» una crónica ordenando espacios y poniendo mayúscula y punto (la corrección real la hace Claude desde la base de datos). */
const demoPolish = (t) => { const x = String(t).trim().replace(/\s+/g, ' '); return x.charAt(0).toUpperCase() + x.slice(1) + (/[.!?]$/.test(x) ? '' : '.'); };
const TABLES = ['runners', 'registrations', 'registration_entries', 'races', 'results', 'settings', 'circuit_podiums', 'announcements', 'announcement_replies', 'correction_requests', 'social_posts', 'chronicles', 'media_mentions'];
const OPTIONAL = new Set(['circuit_podiums', 'announcements', 'announcement_replies', 'correction_requests', 'social_posts', 'chronicles', 'media_mentions']); // tablas que pueden faltar si aún no se ha ejecutado su SQL

/** Mensajes de error comprensibles. */
export function friendlyError(e) {
  const msg = String(e?.message || e || '');
  if (/enlace_no_valido/.test(msg)) return 'Este enlace ya no es válido. Pide uno nuevo a la dirección del club.';
  if (/archivo_demasiado_grande/.test(msg)) return 'El archivo es demasiado grande (máximo 5 MB).';
  if (/archivo_no_valido/.test(msg)) return 'Sube un PDF o una foto (JPG, PNG o WEBP).';
  if (/año_no_valido/.test(msg)) return 'Elige el año actual o el anterior.';
  if (/limite_ediciones/.test(msg)) return 'Ya has editado tu crónica una vez: no se puede cambiar más. Si hay algún error, díselo a la dirección y lo corrige ella.';
  if (/ya_en_proceso/.test(msg)) return 'Tu crónica ya está en proceso (la dirección la está preparando o publicando): no se puede cambiar. Si hay algún error, díselo a la dirección.';
  if (/resultado_cerrado/.test(msg)) return 'Este resultado ya está cerrado porque se publicó en redes. Si hay algún error, avisa a la dirección y lo corrige ella.';
  if (/resultado_ya_puesto/.test(msg)) return 'Para poder cambiar tu resultado falta activarlo en la base de datos. Avisa a la dirección del club.';
  if (/puesto_general_no_valido/.test(msg)) return 'El puesto en la general no puede ser menor que el de tu categoría (y llega hasta 9999). Revísalo o déjalo vacío.';
  if (/puesto_no_valido/.test(msg)) return 'Pon un puesto válido (1, 2, 3…).';
  if (/tiempo_no_valido/.test(msg)) return 'Pon un tiempo válido, por ejemplo 2:05:30 (horas:minutos:segundos).';
  if (/PGRST202|runner_report_result/.test(msg) && /tiempo|schema cache|Could not find/i.test(msg)) return 'Para guardar el tiempo falta activarlo en la base de datos. Avisa a la dirección (o guarda el resultado sin tiempo).';
  if (/faltan_resultados/.test(msg)) return `Aún faltan los resultados de ${(/faltan_resultados: ?([^\n"]*)/.exec(msg)?.[1] || 'algún inscrito').trim()}. Hasta que estén todos no se puede aprobar la crónica.`;
  if (/carrera_suspendida/.test(msg)) return 'Esta carrera se ha suspendido: no se puede poner resultado ni pasarla a resultados.';
  if (/con_resultados/.test(msg)) return 'No puedes borrarla: ya hay un resultado puesto. Si hay un error, díselo a la dirección del club.';
  if (/otros_apuntados/.test(msg)) return 'No puedes borrarla: hay más compañeros apuntados. Pídeselo a la dirección del club.';
  if (/plus_confirmado/.test(msg)) return 'La dirección ya ha confirmado este plus, así que no se puede retirar. Si hay un error, díselo a la dirección.';
  if (/PGRST202|Could not find/i.test(msg) && /runner_(update|delete)_race/.test(msg)) return 'Para editar carreras ya pasadas a resultados falta activarlo en la base de datos. Avisa a la dirección.';
  if (/vuelta_en_curso/.test(msg)) return 'La vuelta sigue en curso. Anota el resultado de la etapa y guarda la general el último día.';
  if (/etapas_con_resultados/.test(msg)) return 'Hay resultados guardados en esas etapas. Conserva cada etapa con resultados y vuelve a intentarlo.';
  if (/etapa_futura/.test(msg)) return 'Esa etapa todavía no se ha corrido.';
  if (/no_es_tuya/.test(msg)) return 'Solo puedes borrar las carreras que has añadido tú.';
  if (/conflicto_reserva/.test(msg)) return 'Ya hay un plan de alojamiento para la nueva fecha. Revisa las dos reservas antes de modificar la carrera.';
  if (/circuito_repetido/.test(msg)) return 'Ya hay un podio de esa liga para este corredor y temporada. Revisa la solicitud o la clasificación guardada.';
  if (/vuelta_en_curso/.test(msg)) return 'Espera al último día de la vuelta para pasarla a resultados.';
  if (/ya_existe/.test(msg)) return 'Ya existe: otra carrera con ese nombre ese día, un circuito ya comunicado o una petición tuya pendiente.';
  if (/sin_cambios/.test(msg)) return 'Eso es lo mismo que ya pusiste: cambia el puesto, la categoría o el tipo de podio.';
  if (/nombre_no_valido/.test(msg)) return 'Pon un nombre de carrera de al menos 3 letras.';
  if (/fecha_no_valida/.test(msg)) return 'Revisa las fechas: desde el 1 de enero del año pasado hasta, como mucho, dentro de dos años.';
  if (/demasiadas_carreras/.test(msg)) return 'Hoy ya has añadido muchas carreras. Si necesitas más, pídeselo a la dirección.';
  if (/inscripcion_cerrada/.test(msg)) return 'Ya no se puede cambiar: es una carrera demasiado antigua o ya has puesto tu resultado. Pídeselo a la dirección del club.';
  if (/PGRST202|Could not find/i.test(msg) && /runner_set_paid/.test(msg)) return 'Para marcar el pago falta activarlo en la base de datos. Avisa a la dirección.';
  if (/importe_no_valido/.test(msg)) return 'Revisa el importe: entre 0 y 10 000 euros.';
  if (/no_inscrito/.test(msg)) return 'Primero tienes que estar apuntado a esa carrera.';
  if (/PGRST202|Could not find/i.test(msg) && /admin_purge/.test(msg)) return 'Para borrar datos falta activarlo en la base de datos (SQL «limpieza»). Pídelo en el chat de Claude.';
  if (/coche_lleno/.test(msg)) return 'Ese coche ya está lleno.';
  if (/plazas_ocupadas/.test(msg)) return 'Ya hay más gente apuntada que plazas: deja más plazas o que se bajen antes.';
  if (/ya_conduces/.test(msg)) return 'En esta carrera ya llevas tu propio coche.';
  if (/carrera_cerrada/.test(msg)) return 'Esa carrera ya se ha disputado o está suspendida.';
  if (/PGRST202|Could not find/i.test(msg) && /runner_car/.test(msg)) return 'Los coches compartidos aún no están activados en la base de datos. Avisa a la dirección del club.';
  if (/nota_demasiado_larga/.test(msg)) return 'La nota es demasiado larga (máximo 1000 letras).';
  if (/no_inscrito/.test(msg)) return 'Solo puedes poner notas en las carreras en las que estás inscrito.';
  if (/PGRST202|Could not find/i.test(msg) && /runner_watch/.test(msg)) return 'Esta función aún no está activada en la base de datos. Avisa a la dirección del club.';
  if (/desnivel_no_valido|registrations_extra_check|races_extra_check|runner_watch_elev_check/.test(msg)) return 'Revisa el desnivel (entre 1 y 10 000 m) y el precio (entre 0 y 10 000 €).';
  if (/web_ya_puesta/.test(msg)) return 'Esa carrera ya tiene web, puesta por otro compañero. Si está mal, díselo a la dirección.';
  if (/enlace_web_no_valido|runner_watch_url_check|registrations_url_check|races_url_check/.test(msg)) return 'La web tiene que empezar por http:// o https://';
  if (/precio_no_valido|runner_watch_price_check/.test(msg)) return 'Revisa el precio: entre 0 y 10 000 euros.';
  if (/plazo_no_valido/.test(msg)) return 'El plazo de inscripción no puede ser después de la carrera.';
  if (/km_no_validos|runner_watch_km_check/.test(msg)) return 'La distancia tiene que estar entre 0 y 1000 km.';
  if (/demasiadas_guardadas/.test(msg)) return 'Ya tienes 60 carreras guardadas. Descarta alguna para poder guardar más.';
  if (/no_encontrada/.test(msg)) return 'Esa carrera guardada ya no existe.';
  if (/catalogo_modificado/.test(msg)) return 'Han cambiado las condiciones del pedido. Revisa la campaña, las tallas y el precio antes de confirmar de nuevo.';
  if (/cierre_modificado/.test(msg)) return 'El cierre ha cambiado en otra sesión. Actualiza antes de continuar.';
  if (/cierre_incompleto/.test(msg)) return 'No se han leído todos los datos. El cierre no se ha guardado. Vuelve a intentarlo con conexión.';
  if (/PGRST202|Could not find/i.test(msg) && /admin_save_closing/.test(msg)) return 'Falta actualizar la base de datos para guardar el cierre.';
  if (/pedido_cerrado/.test(msg)) return 'El pedido de ropa ya está cerrado. Si necesitas algo, díselo a la dirección del club.';
  if (/pedido_pagado/.test(msg)) return 'Tu pedido ya está pagado, así que no se puede cambiar. Si necesitas algo, díselo a la dirección.';
  if (/incluidas_de_mas/.test(msg)) return 'Has pedido más prendas incluidas de las que te tocan por contrato. Pide el resto como extra.';
  if (/demasiadas_unidades/.test(msg)) return 'Has pedido demasiadas unidades de una prenda.';
  if (/talla_no_valida/.test(msg)) return 'Hay una talla que ya no existe para esa prenda. Vuelve a elegirla.';
  if (/prenda_no_valida/.test(msg)) return 'Alguna prenda ya no está disponible. Actualiza y vuelve a hacer el pedido.';
  if (/PGRST202|Could not find/i.test(msg) && /runner_clothing/.test(msg)) return 'Mi ropa aún no está activada en la base de datos. Avisa a la dirección del club.';
  if (/clothing_order_lines_item_id_fkey|violates foreign key.*clothing/i.test(msg)) return 'Esa prenda ya está en algún pedido: no se puede borrar. Desactívala para que no salga más.';
  if (/solo_direccion|permission denied|42501/.test(msg)) return 'No tienes permiso para hacer esto.';
  if (/Invalid login credentials/i.test(msg)) return 'Email o contraseña incorrectos.';
  if (/duplicate key|unique/i.test(msg)) return 'Hay un corredor repetido en la misma carrera.';
  if (/Failed to fetch|NetworkError|network/i.test(msg)) return 'Sin conexión. Revisa la cobertura y vuelve a intentarlo.';
  return msg || 'Error desconocido.';
}

/** Formato (Critérium, XCM…) y km de la carrera, listos para guardar. */
/** Nombre para comparar: sin mayúsculas, tildes ni signos («Gran Fondo Monzón» = «gran fondo monzon»). */
/** Web de una carrera lista para guardar: añade https:// si falta; null si está vacía; '!' si no es una dirección válida. */
export const cleanWeb = (u) => { let t = String(u ?? '').trim(); if (!t) return null; if (!/^https?:\/\//i.test(t)) t = 'https://' + t; return /^https?:\/\/[^\s]+\.[^\s]+$/i.test(t) && t.length <= 500 ? t : '!'; };
const normName = (s) => normalize(String(s || '')).replace(/[^a-z0-9]/g, '');
// Misma preferencia que runner_view y runner_team: los puestos manuales de
// Dirección prevalecen; si faltan, se usan los declarados etapa a etapa.
export function mergeStageResults(races, rows = []) {
  const byKey = new Map();
  for (const x of rows) {
    const k = (x.race_key || x.key) + '|' + x.runner_id;
    if (!byKey.has(k)) byKey.set(k, new Map());
    byKey.get(k).set(x.stage, x);
  }
  for (const race of races) {
    if (!race.stage_info?.length) continue;
    const k = postKeyOf(race);
    if (!race.stages?.length) race.stages = race.stage_info.map((x) => x.name);
    for (const res of race.results || []) {
      const byStage = byKey.get(k + '|' + res.runner_id);
      if (!byStage) continue;
      const series = (field) => race.stage_info.map((_, i) => byStage.get(i + 1)?.[field] ?? null);
      res.stage_positions ??= series('position');
      res.stage_times = series('time_seconds');
      res.stage_general = series('general_position');
    }
  }
  return races;
}

// En la demo se mantienen las mismas referencias que en follow_stage_results.
// Una edición ambigua se cancela antes de tocar los datos guardados.
function moveStages(d, t, changes) {
  if (!t.date) return;
  const before = postKeyOf(t), after = postKeyOf({ ...t, ...changes });
  const rows = (d.stage_results || []).filter((x) => x.key === before);
  if (before !== after && (d.stage_results || []).some((x) => x.key === after)) throw new Error('etapas_con_resultados');
  if (Object.hasOwn(changes, 'stage_info') && t.stage_info?.length) {
    const next = changes.stage_info || [], used = new Set(), mapping = new Map();
    const results = d.results.filter((x) => x.race_id === t.id && x.stage_positions);
    t.stage_info.forEach((prev, i) => {
      if (!rows.some((x) => x.stage === i + 1) && !results.some((x) => x.stage_positions[i] != null)) return;
      let matches = prev.sid ? next.filter((x) => x.sid === prev.sid) : [];
      if (!matches.length) matches = next.filter((x) => x.name === prev.name && x.date === prev.date);
      if (matches.length !== 1 || used.has(matches[0]) || matches[0].date > todayISO()) throw new Error('etapas_con_resultados');
      used.add(matches[0]); mapping.set(i + 1, next.indexOf(matches[0]) + 1);
    });
    if (rows.some((x) => !mapping.has(x.stage))) throw new Error('etapas_con_resultados');
    for (const row of rows) row.stage = mapping.get(row.stage);
    for (const res of results) {
      const dest = next.map(() => null);
      for (const [from, to] of mapping) dest[to - 1] = res.stage_positions[from - 1] ?? null;
      res.stage_positions = dest;
    }
  }
  for (const row of rows) row.key = after;
}

function demoStagePositions(d, race, runner) {
  if (!race.stage_info?.length) return null;
  const rows = (d.stage_results || []).filter((x) => x.runner_id === runner && x.key === postKeyOf(race));
  return rows.length ? race.stage_info.map((_, i) => rows.find((x) => x.stage === i + 1)?.position ?? null) : null;
}

function applyStages(d, t, stages, isRace = false) {
  const clean = cleanStages(stages, t.date, t.end_date), tot = stageTotals(clean);
  for (const x of clean || []) x.sid ??= uuid();
  moveStages(d, t, { stage_info: clean });
  t.stage_info = clean;
  if (clean) { if (tot.km) t.km = tot.km; if (tot.elevation) t.elevation = tot.elevation; if (isRace) t.stages = clean.map((x) => x.name); }
}
const detailFields = (o) => ({ subtype: SUBTYPES[o.modality]?.includes(o.subtype) ? o.subtype : null, km: parseKm(o.km) });

/** Tipo de carrera y nombre del circuito, listos para guardar. */
const typeFields = (o) => {
  const t = ['campeonato', 'circuito'].includes(o.race_type) ? o.race_type : 'suelta';
  return { race_type: t, circuit: t === 'circuito' ? String(o.circuit || '').trim() || null : null };
};

function nest(data) {
  const entriesBy = new Map(), resultsBy = new Map();
  for (const e of data.registration_entries) (entriesBy.get(e.registration_id) || entriesBy.set(e.registration_id, []).get(e.registration_id)).push(e);
  for (const r of data.results) (resultsBy.get(r.race_id) || resultsBy.set(r.race_id, []).get(r.race_id)).push(r);
  return {
    runners: data.runners,
    registrations: data.registrations.map((g) => ({ ...g, entries: entriesBy.get(g.id) || [] })),
    races: data.races.map((r) => ({ ...r, results: resultsBy.get(r.id) || [] })),
    settings: Object.fromEntries((data.settings || []).map((x) => [x.key, x.value])),
    circuitPodiums: data.circuit_podiums || null, // null = falta el SQL de circuitos
    announcements: data.announcements || null,    // null = falta el SQL de noticias
    announcementReplies: data.announcement_replies || null,
    corrections: data.correction_requests || null,
    socialPosts: data.social_posts || null,       // null = falta el SQL de redes
    chronicles: data.chronicles || null,          // null = falta el SQL de crónicas
    media: data.media_mentions || null,           // null = falta el SQL de medios
  };
}

// ======================================================================
//  Supabase
// ======================================================================
export function supabaseApi(url, key) {
  const sb = window.supabase.createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } });
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  const all = async (t) => {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const rows = ok(await sb.from(t).select('*').range(from, from + 999));
      out.push(...rows);
      if (rows.length < 1000) return out;
    }
  };
  const rawAll = async () => Object.fromEntries(await Promise.all(TABLES.map(async (t) => {
    try { return [t, await all(t)]; } catch (e) { if (OPTIONAL.has(t)) return [t, null]; throw e; } // antes de actualizar el SQL
  })));

  return {
    mode: 'supabase',
    async session() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return null;
      const isAdmin = ok(await sb.rpc('is_admin'));
      return { email: data.session.user.email, isAdmin };
    },
    async signIn(email, password) { ok(await sb.auth.signInWithPassword({ email, password })); },
    async signOut() { await sb.auth.signOut(); },

    async loadAll() { return nest(await rawAll()); },
    async addRunners(list) {
      ok(await sb.from('runners').insert(list.map((r) => ({ name: r.name, category: r.category || null, code: newCode(),
        ...(r.contract ? { contract: r.contract } : {}) }))));
    },
    async updateRunner(id, patch) { ok(await sb.from('runners').update(patch).eq('id', id)); },
    async saveMedia(row) { const { id, ...r } = row; if (id) { ok(await sb.from('media_mentions').update(r).eq('id', id)); return id; } const res = await sb.from('media_mentions').insert(r).select('id').single(); ok(res); return res.data?.id; },
    async deleteMedia(id) { ok(await sb.from('media_mentions').delete().eq('id', id)); },
    /** Foto de una aparición (poca calidad): tabla aparte. data = «data:image/jpeg…» o null para quitarla. */
    async saveMediaPhoto(id, data) { if (data) { ok(await sb.from('media_photos').upsert({ mention_id: id, data })); ok(await sb.from('media_mentions').update({ has_photo: true }).eq('id', id)); } else { ok(await sb.from('media_photos').delete().eq('mention_id', id)); ok(await sb.from('media_mentions').update({ has_photo: false }).eq('id', id)); } },
    async getMediaPhoto(id) { const r = await sb.from('media_photos').select('data').eq('mention_id', id).maybeSingle(); return r.error ? null : r.data?.data || null; },
    async listMediaPhotos(ids) { if (!ids.length) return {}; const r = await sb.from('media_photos').select('mention_id,data').in('mention_id', ids); return r.error ? {} : Object.fromEntries((r.data || []).map((x) => [x.mention_id, x.data])); },
    async saveClosing(year, entries, expected) {
      ok(await sb.rpc('admin_save_closing', { p_year: year, p_entries: entries, p_expected: expected }));
    },
    async saveSetting(key, value) { ok(await sb.from('settings').upsert({ key, value })); },
    async listDocuments() {
      return ok(await sb.from('runner_documents').select('id,runner_id,year,title,filename,mime,size,created_at').order('year', { ascending: false }));
    },
    async uploadDocument(runnerId, year, title, filename, mime, b64) {
      return ok(await sb.rpc('upload_document', { p_runner: runnerId, p_year: year, p_title: title, p_filename: filename, p_mime: mime, p_b64: b64 }));
    },
    async getDocument(id) { return ok(await sb.rpc('get_document', { p_id: id })); },
    async listContractTemplates() { return ok(await sb.from('contract_templates').select('contract,title,filename,mime,size,updated_at')); },
    async uploadContractTemplate(contract, title, filename, mime, b64) {
      ok(await sb.rpc('upload_contract_template', { p_contract: contract, p_title: title, p_filename: filename, p_mime: mime, p_b64: b64 }));
    },
    async getContractTemplate(contract) { return ok(await sb.rpc('get_contract_template', { p_contract: contract })); },
    async deleteContractTemplate(contract) { ok(await sb.from('contract_templates').delete().eq('contract', contract)); },
    async runnerContractTemplate(code) { return ok(await sb.rpc('runner_contract_template', { p_code: code })); },
    async runnerGetContractTemplate(code) { return ok(await sb.rpc('runner_get_contract_template', { p_code: code })); },
    async deleteDocument(id) { ok(await sb.from('runner_documents').delete().eq('id', id)); },
    async regenerateCode(id) { ok(await sb.from('runners').update({ code: newCode() }).eq('id', id)); },
    async deleteRunner(id, anonymize) { ok(await sb.rpc('delete_runner', { p_id: id, p_anonymize: anonymize })); },

    // el tipo de carrera se guarda aparte (así las funciones de guardar no cambian); si falta su SQL, se ignora
    async saveRegistration(reg, entries) {
      const id = ok(await sb.rpc('save_registration', { p_reg: reg, p_entries: entries }));
      await sb.from('registrations').update(typeFields(reg)).eq('id', id);
      await sb.from('registrations').update(detailFields(reg)).eq('id', id); // se ignora si aún falta su SQL
      if (reg.suspended !== undefined) ok(await sb.from('registrations').update({ suspended: !!reg.suspended }).eq('id', id));
      if (reg.elevation !== undefined || reg.price !== undefined) await sb.from('registrations').update({ elevation: parseElev(reg.elevation), price: parsePrice(reg.price) }).eq('id', id); // se ignora si aún falta su SQL
      if (reg.url !== undefined) await sb.from('registrations').update({ url: cleanWeb(reg.url) === '!' ? null : cleanWeb(reg.url) }).eq('id', id); // la web (si falta su SQL, se ignora)
      return id;
    },
    async deleteRegistration(id) { ok(await sb.from('registrations').delete().eq('id', id)); },
    async promoteRegistration(id) { return ok(await sb.rpc('promote_registration', { p_id: id })); },
    /** La dirección pone o corrige el puesto (y el tiempo) de un corredor en una inscripción ('reg') o una carrera ('race'). position null = borrarlo. */
    async adminSetResult(kind, id, runnerId, position, podiumType, timeSeconds, generalPosition) {
      const pod = position && position <= 3 ? (podiumType || 'suelta') : null, gen = position ? (generalPosition || null) : null;
      // el puesto general solo se envía si la dirección lo ha cambiado (undefined = no tocarlo): así sigue funcionando antes de activar el cambio en la base
      const touchGen = generalPosition !== undefined || !position;
      if (kind === 'reg') ok(await sb.from('registration_entries').update({ self_position: position || null, self_dnf: false, self_podium_type: pod, self_time_seconds: position ? (timeSeconds || null) : null, self_reported_at: position ? new Date().toISOString() : null, ...(touchGen ? { self_general_position: gen } : {}) }).eq('registration_id', id).eq('runner_id', runnerId));
      else ok(await sb.from('results').update({ position: position || null, dnf: false, podium_type: pod || 'suelta', time_seconds: position ? (timeSeconds || null) : null, ...(touchGen ? { general_position: gen } : {}) }).eq('race_id', id).eq('runner_id', runnerId));
    },

    async saveRace(race, results) {
      const id = ok(await sb.rpc('save_race', { p_race: race, p_results: results }));
      for (const x of results.filter((r) => r.general_position)) {   // save_race vuelve a crear los resultados: se reponen los puestos generales
        const q = sb.from('results').update({ general_position: x.general_position }).eq('race_id', id);
        ok(await (x.runner_id ? q.eq('runner_id', x.runner_id) : q.eq('runner_name', x.runner_name)));
      }
      await sb.from('races').update(typeFields(race)).eq('id', id);
      await sb.from('races').update(detailFields(race)).eq('id', id);
      if (race.elevation !== undefined || race.price !== undefined) await sb.from('races').update({ elevation: parseElev(race.elevation), price: parsePrice(race.price) }).eq('id', id);
      if (race.url !== undefined) await sb.from('races').update({ url: cleanWeb(race.url) === '!' ? null : cleanWeb(race.url) }).eq('id', id);
      return id;
    },
    async saveAnnouncement(a) {
      const row = { title: a.title, body: a.body || '', expires_at: a.expires_at || null, ...(a.rsvp || a.id ? { rsvp: !!a.rsvp } : {}) };
      if (a.id) ok(await sb.from('announcements').update(row).eq('id', a.id)); else ok(await sb.from('announcements').insert(row));
    },
    async deleteAnnouncement(id) { ok(await sb.from('announcements').delete().eq('id', id)); },
    async saveCircuitPodium(row) { ok(await sb.from('circuit_podiums').insert(row)); },
    async confirmCircuitPodium(id) { ok(await sb.from('circuit_podiums').update({ status: 'confirmado' }).eq('id', id)); },
    async deleteCircuitPodium(id) { ok(await sb.from('circuit_podiums').delete().eq('id', id)); },
    async deleteRace(id) { ok(await sb.from('races').delete().eq('id', id)); },

    async exportAll() { return { app: 'cc-monzon', version: 1, exported_at: new Date().toISOString(), ...(await rawAll()) }; },
    async importAll(data) { ok(await sb.rpc('import_backup', { p: data })); },

    /** Puestos en la clasificación general (todas las categorías). null = falta el SQL «posicion-general»: sin ellos todo sigue igual. */
    /** Limpieza de datos antiguos (dirección): cuántas filas se borrarían hasta un año, y borrar de verdad las categorías elegidas. */
    async adminPurgeCounts(upto) { return ok(await sb.rpc('admin_purge_counts', { p_upto: upto })); },
    async adminPurge(upto, what) { return ok(await sb.rpc('admin_purge', { p_upto: upto, p_what: what })); },
    async runnerGenerals(code) { try { return ok(await sb.rpc('runner_generals', { p_code: code })) || null; } catch { return null; } },
    async runnerView(code) {
      const [d, g] = await Promise.all([sb.rpc('runner_view', { p_code: code }).then(ok), this.runnerGenerals(code)]);
      if (g && d) {
        const me = d.me?.id, by = new Map((g.results || []).filter((x) => x[1] === me).map((x) => [x[0], x[2]]));
        for (const r of d.my_results || []) if (by.has(r.race_id)) r.general_position = by.get(r.race_id);
        for (const reg of d.registrations || []) if (reg.my_result && g.regs?.[reg.id]) reg.my_result.general_position = g.regs[reg.id];
      }
      return d;
    },
    async runnerTeam(code) {
      const [d, g] = await Promise.all([sb.rpc('runner_team', { p_code: code }).then(ok), this.runnerGenerals(code)]);
      if (g && d) {
        const by = new Map((g.results || []).map((x) => [`${x[0]}|${x[1]}`, x[2]]));
        for (const r of d.races || []) for (const x of r.results || []) { const v = by.get(`${r.id}|${x.runner_id}`); if (v) x.general_position = v; }
      }
      return d;
    },
    async runnerTeamMoves(code) { try { return ok(await sb.rpc('runner_team_moves', { p_code: code })); } catch (e) { if (/PGRST202|Could not find|runner_team_moves/.test(String(e?.message))) return null; throw e; } },
    /** Crónicas ya pasadas por el corredor (claves «AAAA-MM-DD|nombre»). null = falta el SQL. */
    async runnerChronicles(code) { try { return ok(await sb.rpc('runner_chronicles', { p_code: code })); } catch { return null; } },
    // crónicas ya pasadas por CUALQUIER compañero (para que baste con que la pase uno); null si falta el SQL
    // coordenadas de la población de una carrera (las busca la dirección); si falta su SQL, se ignora
    async saveGeo(kind, id, geo) { await sb.from(kind === 'reg' ? 'registrations' : 'races').update({ lat: geo.lat, lon: geo.lon, geo_key: geo.geo_key }).eq('id', id); },
    async runnerSetUrl(code, regId, url) { ok(await sb.rpc('runner_set_registration_url', { p_code: code, p_registration: regId, p_url: url || null })); },
    async runnerWatchList(code) { try { return ok(await sb.rpc('runner_watch_list', { p_code: code })); } catch (e) { if (/PGRST202|Could not find|runner_watch/.test(String(e?.message))) return null; throw e; } },
    async runnerWatchSave(code, id, data) { return ok(await sb.rpc('runner_watch_save', { p_code: code, p_id: id || null, p_data: data })); },
    async runnerWatchDelete(code, id) { ok(await sb.rpc('runner_watch_delete', { p_code: code, p_id: id })); },
    async runnerStreaks(code) { try { return ok(await sb.rpc('runner_streaks', { p_code: code })); } catch (e) { if (/PGRST202|Could not find|runner_streaks/.test(String(e?.message))) return null; throw e; } },   // null = falta el SQL
    async runnerNotes(code) { try { return ok(await sb.rpc('runner_notes_list', { p_code: code })); } catch (e) { if (/PGRST202|Could not find|runner_notes_list/.test(String(e?.message))) return null; throw e; } },   // null = falta el SQL
    /** Coches compartidos de las próximas carreras. null = falta el SQL «coche-compartido». */
    async runnerCars(code) { try { return ok(await sb.rpc('runner_cars', { p_code: code })) || []; } catch { return null; } },
    async runnerCarSave(code, reg, seats, from, depart, note) { ok(await sb.rpc('runner_car_save', { p_code: code, p_reg: reg, p_seats: seats, p_from: from || null, p_depart: depart || null, p_note: note || null })); },
    async runnerCarDelete(code, reg) { ok(await sb.rpc('runner_car_delete', { p_code: code, p_reg: reg })); },
    async runnerCarJoin(code, offer) { ok(await sb.rpc('runner_car_join', { p_code: code, p_offer: offer })); },
    async runnerCarLeave(code, reg) { ok(await sb.rpc('runner_car_leave', { p_code: code, p_reg: reg })); },
    async runnerNoteSet(code, regId, note) { ok(await sb.rpc('runner_note_set', { p_code: code, p_registration: regId, p_note: note })); },
    async runnerPing(code) { try { await sb.rpc('runner_ping', { p_code: code }); } catch { /* sin el SQL de actividad */ } },
    async runnerChroniclesTeam(code) { try { return ok(await sb.rpc('runner_chronicles_team', { p_code: code })); } catch { return null; } },
    // publicaciones del club y cifras agregadas de Instagram (30 días) para «Impacto en redes»; null si falta su SQL
    async runnerSocialImpact(code) { try { return ok(await sb.rpc('runner_social_impact', { p_code: code })); } catch { return null; } },
    async runnerMyShift(code) { try { return ok(await sb.rpc('runner_my_shift', { p_code: code })) || null; } catch { return null; } },
    async runnerMyKit(code) { try { return ok(await sb.rpc('runner_my_kit', { p_code: code })) || null; } catch { return null; } },
    // Mi ropa (pedidos de ropa de club y de equipo). null = falta el SQL «mi-ropa»
    async runnerClothing(code) { try { return ok(await sb.rpc('runner_clothing', { p_code: code })); } catch (e) { if (/enlace_no_valido/.test(String(e?.message))) throw e; return null; } },
    async runnerClothingSave(code, line, lines, note, quote) {
      if (!quote) throw new Error('catalogo_modificado');
      ok(await sb.rpc('runner_clothing_save', { p_code: code, p_line: line, p_lines: { ...quote, lines }, p_note: note || null }));
    },
    async adminClothing() {
      try {
        const [lines, items, orders, orderLines] = await Promise.all(['clothing_lines', 'clothing_items', 'clothing_orders', 'clothing_order_lines'].map((t) => all(t)));
        return { lines, items, orders, orderLines };
      } catch { return null; }
    },
    async saveClothingLine(line, patch) { ok(await sb.from('clothing_lines').update({ ...patch, updated_at: new Date().toISOString() }).eq('line', line)); },
    async saveClothingItem(row) { const { id, ...r } = row; if (id) ok(await sb.from('clothing_items').update(r).eq('id', id)); else ok(await sb.from('clothing_items').insert(r)); },
    async deleteClothingItem(id) { ok(await sb.from('clothing_items').delete().eq('id', id)); },
    async setClothingPaid(id, paid) { ok(await sb.from('clothing_orders').update({ paid, paid_on: paid ? todayISO() : null }).eq('id', id)); },
    async deleteClothingOrder(id) { ok(await sb.from('clothing_orders').delete().eq('id', id)); },
    async runnerSetMyShift(code, group) { ok(await sb.rpc('runner_set_my_shift', { p_code: code, p_group: group || null })); },
    async runnerShiftInfo(code) { try { return ok(await sb.rpc('runner_shift_info', { p_code: code })) || null; } catch { return null; } },
    async runnerSetChronicle(code, key, done) { ok(await sb.rpc('runner_chronicle_set', { p_code: code, p_key: key, p_done: !!done })); },
    async runnerChronicleSend(code, c) {
      const args = { p_code: code, p_key: c.key, p_name: c.name, p_date: c.date || null, p_body: c.body, p_p1: c.p1 || null, p_p2: c.p2 || null };
      if (c.results?.length) Object.assign(args, { p_kind: c.kind, p_id: c.id, p_results: c.results.map((r) => (r.dnf ? { runner_id: r.runner_id, dnf: true } : { runner_id: r.runner_id, position: r.position, general: r.general, time: r.time })) });
      ok(await sb.rpc('runner_chronicle_send', args));
    },
    async runnerRaceGroup(code, kind, id) { try { return ok(await sb.rpc('runner_race_group', { p_code: code, p_kind: kind, p_id: id })); } catch { return null; } },   // null = falta el SQL
    async runnerChroPosts(code) { try { return ok(await sb.rpc('runner_chronicle_posts', { p_code: code })); } catch { return null; } },   // null = falta el SQL
    // Plan de carrera (prioridad + hotel). null = falta el SQL
    async runnerPlans(code) { try { return ok(await sb.rpc('runner_plans', { p_code: code })); } catch { return null; } },
    async runnerLodgingTeam(code) { try { return ok(await sb.rpc('runner_lodging_team', { p_code: code })); } catch { return null; } },
    async runnerPlanShare(code, key, ids, pricePp) { ok(await sb.rpc('runner_plan_share_set', { p_code: code, p_key: key, p_runner_ids: ids || [], p_price_pp: pricePp ?? null })); },
    async runnerPlanUnshare(code, owner, key) { ok(await sb.rpc('runner_plan_unshare', { p_code: code, p_owner: owner, p_key: key })); },
    async runnerPlanSave(code, p) { ok(await sb.rpc('runner_plan_save', { p_code: code, p_key: p.key, p_name: p.name, p_date: p.date || null, p_priority: p.priority || null, p_hotel: !!p.hotel, p_hotel_name: p.hotel_name || null, p_booked_on: p.booked_on || null, p_check_in: p.check_in || null, p_check_out: p.check_out || null, p_rooms: p.rooms || null, p_price: p.price ?? null, p_platform: p.platform || null, p_free_cancel: p.hotel ? !!p.free_cancel : null, p_cancel_until: p.cancel_until || null, p_notes: p.notes || null, p_town: p.hotel ? p.hotel_town || null : null, p_ref: p.hotel ? p.booking_ref || null : null })); },
    async listChroPosts() { const { data, error } = await sb.from('chronicle_posts').select('*').order('created_at', { ascending: false }); return error ? null : data; },
    async getChroPhotos(id) { return ok(await sb.from('chronicle_photos').select('ord,data').eq('post_id', id).order('ord')); },
    async updateChroPost(id, patch) { ok(await sb.from('chronicle_posts').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)); },
    async collectChroAi() { try { return ok(await sb.rpc('admin_chronicle_ai_collect')); } catch { return null; } },   // recoge las correcciones de Claude ya listas (null = sin el SQL de IA)
    async retryChroAi(id) { ok(await sb.rpc('admin_chronicle_ai_retry', { p_id: id })); },
    // Nota de prensa del final de temporada (la redacta Claude con los datos que manda la pantalla)
    async listPressNotes() { const { data, error } = await sb.from('press_notes').select('*').order('created_at', { ascending: false }); return error ? null : data; },
    async requestPressNote(year, facts, angle) { return ok(await sb.rpc('admin_press_note_request', { p_year: year, p_facts: facts, p_angle: angle || '' })); },
    async retryPressNote(id) { ok(await sb.rpc('admin_press_note_retry', { p_id: id })); },
    async collectPressNotes() { try { return ok(await sb.rpc('admin_press_note_collect')); } catch { return null; } },
    async updatePressNote(id, body) { ok(await sb.from('press_notes').update({ body, updated_at: new Date().toISOString() }).eq('id', id)); },
    async deletePressNote(id) { ok(await sb.from('press_notes').delete().eq('id', id)); },
    async deleteChroPhotos(id) { ok(await sb.from('chronicle_photos').delete().eq('post_id', id)); ok(await sb.from('chronicle_posts').update({ photos: 0 }).eq('id', id)); },
    /** Dirección: marca o desmarca la crónica de un corredor (por si la pasó y no la marcó en su perfil). */
    async setChronicle(runnerId, key, done) {
      if (done) ok(await sb.from('chronicles').upsert({ runner_id: runnerId, race_key: key }, { onConflict: 'runner_id,race_key', ignoreDuplicates: true }));
      else ok(await sb.from('chronicles').delete().eq('runner_id', runnerId).eq('race_key', key));
    },
    async runnerNews(code) { return ok(await sb.rpc('runner_news', { p_code: code })); },
    async runnerDocuments(code) { return ok(await sb.rpc('runner_documents_list', { p_code: code })); },
    async runnerGetDocument(code, id) { return ok(await sb.rpc('runner_get_document', { p_code: code, p_id: id })); },
    async adminUploadMedical(runnerId, year, filename, mime, b64) { return ok(await sb.rpc('admin_upload_medical', { p_runner: runnerId, p_year: year, p_filename: filename, p_mime: mime, p_b64: b64 })); },
    async adminUploadContract(runnerId, year, filename, mime, b64) { return ok(await sb.rpc('admin_upload_contract', { p_runner: runnerId, p_year: year, p_filename: filename, p_mime: mime, p_b64: b64 })); },
    async runnerUploadContract(code, year, filename, mime, b64) { return ok(await sb.rpc('runner_upload_contract', { p_code: code, p_year: year, p_filename: filename, p_mime: mime, p_b64: b64 })); },
    async runnerUploadMedical(code, year, filename, mime, b64) { return ok(await sb.rpc('runner_upload_medical', { p_code: code, p_year: year, p_filename: filename, p_mime: mime, p_b64: b64 })); },
    async runnerReport(code, kind, id, position, category, podiumType, timeSeconds, generalPosition, dnf = false) {
      const args = { p_code: code, p_kind: kind, p_id: id, p_position: dnf ? null : position, p_category: category || null, p_podium_type: podiumType || null };
      if (dnf) args.p_dnf = true;   // abandonó: sin puesto ni tiempo (necesita el SQL de abandonos)
      if (timeSeconds && !dnf) args.p_time = timeSeconds; // solo se envía si hay tiempo: así sigue funcionando antes de activar el cambio en la base
      ok(await sb.rpc('runner_report_result', args));
      // puesto en la general: llamada aparte (si no hay, se limpia el que hubiera; sin el SQL esa limpieza se ignora)
      if (dnf) { /* sin general */ }
      else if (generalPosition) ok(await sb.rpc('runner_set_general', { p_code: code, p_kind: kind, p_id: id, p_general: generalPosition }));
      else { try { ok(await sb.rpc('runner_set_general', { p_code: code, p_kind: kind, p_id: id, p_general: null })); } catch { /* sin el SQL */ } }
    },
    async runnerUpdate(code, id, reg) { ok(await sb.rpc('runner_update_registration', { p_code: code, p_id: id, p_reg: reg })); },
    async runnerDelete(code, id) { ok(await sb.rpc('runner_delete_registration', { p_code: code, p_id: id })); },
    /** Cualquier corredor marca (o reabre) una carrera como suspendida por la organización. */
    async runnerUpdateRace(code, id, race) { ok(await sb.rpc('runner_update_race', { p_code: code, p_id: id, p_race: race })); },
    async runnerDeleteRace(code, id) { ok(await sb.rpc('runner_delete_race', { p_code: code, p_id: id })); },
    async runnerCreate(code, reg, category) { return ok(await sb.rpc('runner_create_registration', { p_code: code, p_reg: reg, p_category: category || null })); },
    async runnerJoin(code, regId, category) { ok(await sb.rpc('runner_join', { p_code: code, p_registration: regId, p_category: category || null })); },
    async runnerLeave(code, regId) { ok(await sb.rpc('runner_leave', { p_code: code, p_registration: regId })); },
    async runnerSetPaid(code, regId, paid, amount, date) { ok(await sb.rpc('runner_set_paid', { p_code: code, p_registration: regId, p_paid: !!paid, p_amount: amount ?? null, p_date: date || null })); },
    async runnerJoinRace(code, raceId, category) { ok(await sb.rpc('runner_join_race', { p_code: code, p_race: raceId, p_category: category || null })); },
    async autoPromote() { try { return ok(await sb.rpc('auto_promote_registrations')); } catch { return 0; } },
    async runnerComplete(code, kind, id, data) { ok(await sb.rpc('runner_complete_race', { p_code: code, p_kind: kind, p_id: id, p_data: data })); },
    /** Movimientos para la dirección (inscripciones, pagos, crónicas, carreras, resultados, bajas). null = falta ejecutar el SQL. */
    async adminMovements(limit = 300) { try { return ok(await sb.rpc('admin_movements', { p_limit: limit })); } catch (e) { if (/PGRST202|Could not find|admin_movements/.test(String(e?.message))) return null; throw e; } },
    async listChanges() { try { return ok(await sb.from('change_log').select('*').order('at', { ascending: false }).limit(300)); } catch { return null; } },
    async socialView(code) { return ok(await sb.rpc('social_view', { p_code: code })); },
    async socialMark(code, key, posted) { ok(await sb.rpc('social_mark', { p_code: code, p_key: key, p_posted: !!posted })); },
    async listPosts() { try { return ok(await sb.from('social_posts').select('key,posted_at,posted_by').limit(1000)); } catch { return null; } },
    /** Estadísticas de Instagram guardadas por la captura automática (solo dirección). null = falta ejecutar el SQL. */
    async deleteIgPeriod(key) { ok(await sb.from('ig_snapshots').delete().eq('kind', 'period').eq('key', key)); },
    async listIg() {
      try {
        const out = [];
        for (let from = 0; ; from += 1000) {
          const rows = ok(await sb.from('ig_snapshots').select('kind,key,data,captured_at').range(from, from + 999));
          out.push(...rows);
          if (rows.length < 1000) return out;
        }
      } catch { return null; }
    },
    async setPosted(keys, value) {
      if (!keys.length) return;
      if (value) ok(await sb.from('social_posts').upsert(keys.map((key) => ({ key })), { onConflict: 'key', ignoreDuplicates: true }));
      else ok(await sb.from('social_posts').delete().in('key', keys));
    },
    async runnerReplyNews(code, id, answer, guests) { ok(await sb.rpc('runner_reply_news', { p_code: code, p_id: id, p_answer: answer, p_guests: guests || 0 })); },
    async runnerRequestCorrection(code, kind, id, position, category, podiumType, note) {
      return ok(await sb.rpc('runner_request_correction', { p_code: code, p_kind: kind, p_id: id, p_position: position, p_category: category || null, p_podium_type: podiumType || null, p_note: note || null }));
    },
    async runnerCorrections(code) { return ok(await sb.rpc('runner_corrections', { p_code: code })); },
    async runnerCancelCorrection(code, id) { ok(await sb.rpc('runner_cancel_correction', { p_code: code, p_id: id })); },
    async resolveCorrection(id, accept, reply) { ok(await sb.rpc('resolve_correction', { p_id: id, p_accept: !!accept, p_reply: reply || null })); },
    async runnerSetDetails(code, id, subtype, km) { ok(await sb.rpc('runner_set_race_details', { p_code: code, p_id: id, p_subtype: subtype || null, p_km: parseKm(km) })); },
    async runnerSetStages(code, kind, id, stages) { ok(await sb.rpc('runner_set_stages', { p_code: code, p_kind: kind, p_id: id, p_stages: stages })); },
    async runnerSetStageResult(code, kind, id, stage, position, general, time) { ok(await sb.rpc('runner_set_stage_result', { p_code: code, p_kind: kind, p_id: id, p_stage: stage, p_position: position, p_general: general, p_time: time })); },
    /** Dirección: los resultados por etapa y las parejas de todos (null si aún falta el SQL). */
    async adminSetStageResult(key, runnerId, stage, position, general, time) {
      if (position != null && general != null && general < position) throw new Error('puesto_general_no_valido');
      if (position == null && general == null && time == null) ok(await sb.from('stage_results').delete().eq('race_key', key).eq('runner_id', runnerId).eq('stage', stage));
      else ok(await sb.from('stage_results').upsert({ race_key: key, runner_id: runnerId, stage, position, general_position: general, time_seconds: time, updated_at: new Date().toISOString() }, { onConflict: 'race_key,runner_id,stage' }));
    },
    async adminStageData() { try { return { results: await all('stage_results'), pairs: await all('race_pairs') }; } catch { return null; } },
    async runnerSetPair(code, kind, id, partner, partnerId = null) { ok(await sb.rpc('runner_set_pair', { p_code: code, p_kind: kind, p_id: id, p_partner: partner || '', p_partner_id: partnerId || null })); },
    async runnerPairInvites(code) { return ok(await sb.rpc('runner_pair_invites', { p_code: code })) || []; },
    async runnerAnswerPair(code, key, from, accept) { ok(await sb.rpc('runner_answer_pair', { p_code: code, p_key: key, p_from: from, p_accept: !!accept })); },
    async runnerPairs(code) { return ok(await sb.rpc('runner_pairs', { p_code: code })) || []; },
    async runnerSetRelay(code, kind, id, members) { ok(await sb.rpc('runner_set_relay', { p_code: code, p_kind: kind, p_id: id, p_members: members || [] })); },
    async runnerRelays(code) { return ok(await sb.rpc('runner_relays', { p_code: code })) || []; },
    async runnerStageResults(code) { return ok(await sb.rpc('runner_stage_results', { p_code: code })) || []; },
    async adminSetStages(kind, id, stages) { ok(await sb.rpc('admin_set_stages', { p_kind: kind, p_id: id, p_stages: stages })); },
    async runnerSetType(code, id, type, circuit) { ok(await sb.rpc('runner_set_race_type', { p_code: code, p_id: id, p_type: type, p_circuit: circuit || null })); },
    async runnerProposeCircuit(code, circuit, year, position, scope) {
      return ok(await sb.rpc('runner_propose_circuit', { p_code: code, p_circuit: circuit, p_year: year, p_position: position, p_scope: scope }));
    },
    async runnerCancelCircuit(code, id) { ok(await sb.rpc('runner_cancel_circuit', { p_code: code, p_id: id })); },
  };
}

// ======================================================================
//  Demostración (localStorage). Imita las reglas de la base de datos.
// ======================================================================
const DEMO_KEY = 'monzon-demo-v1';
const uuid = () => globalThis.crypto.randomUUID();

function demoSeed() {
  const y = new Date().getFullYear();
  const mk = (name, category) => ({ id: uuid(), name, category, code: newCode(), created_at: new Date().toISOString() });
  const runners = [mk('Pere Soler', 'M40'), mk('Anna Puig', 'Élite'), mk('Jordi Vila', 'M50'),
    mk('Marta Roca', 'M30'), mk('Joan Ferrer', 'M60'), mk('Laia Serra', 'Sub-23')];
  const [pere, anna, jordi, marta, joan, laia] = runners;
  const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
  pere.last_seen = ago(20); anna.last_seen = ago(3); jordi.last_seen = ago(24 * 40); marta.last_seen = ago(24 * 6);   // actividad de ejemplo
  const off = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const race = (name, date, place, province, modality, results) => ({
    id: uuid(), name, date, place, province, country: 'España', modality, notes: null, created_at: null, results });
  const res = (r, category, position, podium_type = 'suelta') => ({ id: uuid(), runner_id: r.id, runner_name: r.name, category, position, podium_type });
  const races = [
    race('Marxa del Montseny', `${y}-03-09`, 'Sant Celoni', 'Barcelona', 'Carretera', [res(pere, 'M40', 2), res(jordi, 'M50', 5), res(anna, 'Élite', 1)]),
    race('Open BTT Osona', `${y}-04-20`, 'Vic', 'Barcelona', 'BTT', [res(marta, 'M30', 3, 'general'), res(laia, 'Sub-23', 7)]),
    race('Campionat de Catalunya CRI', `${y}-05-18`, 'Lleida', 'Lleida', 'Carretera', [res(anna, 'Élite', 2, 'campeonato'), res(joan, 'M60', 1, 'campeonato')]),
    race('Gravel Pirineus', `${y}-06-08`, 'Bourg-Madame', '', 'Gravel', [res(pere, 'M40', 4)]),
    race('Trofeu de Tardor', `${y - 1}-10-12`, 'Reus', 'Tarragona', 'Carretera', [res(pere, 'M40', 1), res(jordi, 'M50', 3)]),
  ];
  let demoMoveN = 0;   // fechas de inscripción escalonadas para que el historial del equipo tenga algo que enseñar
  const reg = (name, date, place, province, modality, ents) => ({
    id: uuid(), name, date, place, province, country: 'España', modality, notes: null, created_at: null,
    entries: ents.map(([r, c]) => ({ runner_id: r.id, category: c, created_at: new Date(Date.now() - (demoMoveN++ * 1.9 + 0.2) * 864e5).toISOString() })) });
  const registrations = [
    reg('Volta a la Cerdanya', `${y + 1}-06-14`, 'Puigcerdà', 'Girona', 'Carretera', [[pere, 'M40'], [anna, 'Élite']]),
    reg('BTT Les Garrigues', `${y + 1}-02-22`, 'Les Borges Blanques', 'Lleida', 'BTT', [[marta, 'M30']]),
    reg('Cursa de la Segarra', off(4), 'Cervera', 'Lleida', 'Carretera', [[pere, 'M40'], [jordi, 'M50'], [laia, 'Sub-23']]),
    reg('XCO Montsec', off(-5), 'Àger', 'Lleida', 'BTT', [[marta, 'M30'], [anna, 'Élite']]),
  ];
  registrations[0].url = 'https://example.org/volta-cerdanya';   // una con web puesta (por la dirección)
  // datos de ejemplo de formato, km, desnivel (m) y precio de inscripción (€)
  const extras = { 'Marxa del Montseny': ['Ciclodeportiva', 96, 1450, 28], 'Open BTT Osona': ['XCM', 44, 1100, 22], 'Campionat de Catalunya CRI': ['Contrarreloj', 38, 220, 30],
    'Gravel Pirineus': [null, 120, 2300, 45], 'Trofeu de Tardor': ['Critérium', 60, 380, 18] };
  for (const r of races) { const e = extras[r.name]; if (e) { if (e[0]) r.subtype = e[0]; r.km = e[1]; r.elevation = e[2]; r.price = e[3]; } }
  const regExtras = { 'Volta a la Cerdanya': [95, 1800, 35], 'BTT Les Garrigues': [38, 900, 20], 'Cursa de la Segarra': [70, 650, 18], 'XCO Montsec': [32, 780, 15] };
  for (const g of registrations) { const e = regExtras[g.name]; if (e) { g.km = e[0]; g.elevation = e[1]; g.price = e[2]; } }
  return {
    runners,
    registrations: [...registrations.map(({ entries, ...g }) => g),
      // lo que Pere guarda en «Por valorar» también está en Carreras, sin inscritos ni dueño
      { id: uuid(), name: 'Gran Fondo Monzón', date: off(52), end_date: null, place: 'Monzón', province: 'Huesca', country: 'España', modality: 'Carretera', subtype: 'Ciclodeportiva', km: 120, notes: null, created_at: null, created_by: null, candidate: true, url: 'https://example.org/gran-fondo', url_by: pere.id, elevation: 2100, price: 32 }],
    registration_entries: registrations.flatMap((g) => g.entries.map((e) => ({ registration_id: g.id, ...e }))),
    races: races.map(({ results, ...r }) => r),
    results: races.flatMap((r) => r.results.map((x) => ({ race_id: r.id, ...x }))),
    runner_watch: [   // carreras «por valorar» de ejemplo (de Pere)
      { id: uuid(), runner_id: pere.id, name: 'Gran Fondo Monzón', date: off(52), end_date: null, place: 'Monzón', province: 'Huesca', country: 'España', modality: 'Carretera', subtype: 'Ciclodeportiva', km: 120,
        url: 'https://example.org/gran-fondo', price: 32, elevation: 2100, deadline: off(5), notes: 'Subida larga al final. Mirar si hay avituallamiento y si encaja con la preparación.', created_at: ago(24 * 9) },
      { id: uuid(), runner_id: pere.id, name: 'BTT Les Garrigues', date: `${y + 1}-02-22`, end_date: null, place: 'Les Borges Blanques', province: 'Lleida', country: 'España', modality: 'BTT', subtype: 'XCO', km: 38,
        url: 'https://example.org/open-btt', price: 20, deadline: off(70), notes: null, created_at: ago(24 * 3) },
      { id: uuid(), runner_id: pere.id, name: 'Volta a la Cerdanya', date: `${y + 1}-06-14`, end_date: null, place: 'Puigcerdà', province: 'Girona', country: 'España', modality: 'Carretera', subtype: 'Ciclodeportiva', km: 95,
        url: null, price: null, deadline: null, notes: 'Ya hay compañeros apuntados.', created_at: ago(24 * 20) },
      { id: uuid(), runner_id: pere.id, name: 'Cronoescalada Benasque', date: off(-10), end_date: null, place: 'Benasque', province: 'Huesca', country: 'España', modality: 'Carretera', subtype: 'Contrarreloj', km: 12,
        url: null, price: 15, deadline: off(-30), notes: null, created_at: ago(24 * 60) },
    ],
  };
}

/** Lo que borraría la limpieza hasta un año (inclusive): lo anterior al 1 de enero siguiente; las carreras que se prolongan al año siguiente se conservan. */
function purgeCounts(d, upto) {
  if (!Number.isInteger(upto) || upto < 2000 || upto > 2100) throw new Error('datos_no_validos');
  const c = `${upto + 1}-01-01`, old = (x) => (x.end_date || x.date) < c;
  const races = new Set(d.races.filter(old).map((r) => r.id)), regs = new Set(d.registrations.filter(old).map((g) => g.id));
  return { races: races.size, results: d.results.filter((x) => races.has(x.race_id)).length, circuits: (d.circuit_podiums || []).filter((x) => x.year <= upto).length,
    regs: regs.size, entries: d.registration_entries.filter((e) => regs.has(e.registration_id)).length, notes: (d.runner_notes || []).filter((x) => regs.has(x.registration_id)).length,
    cars: (d.car_offers || []).filter((x) => regs.has(x.registration_id)).length,
    marks: (d.chronicles || []).filter((x) => String(x.race_key).slice(0, 10) < c).length + (d.social_posts || []).filter((x) => (String(x.key).match(/\d{4}-\d{2}-\d{2}/)?.[0] || c) < c).length + (d.correction_requests || []).filter((x) => x.race_date && x.race_date < c).length,
    log: (d.change_log || []).filter((x) => String(x.at).slice(0, 10) < c).length };
}
export function demoApi(storage = globalThis.localStorage) {
  let mem = null;
  const load = () => {
    if (mem) return mem;
    try { mem = JSON.parse(storage.getItem(DEMO_KEY)); } catch { mem = null; }
    if (!mem || !Array.isArray(mem.runners)) { mem = demoSeed(); save(); }
    return mem;
  };
  const save = () => { try { storage.setItem(DEMO_KEY, JSON.stringify(mem)); } catch { /* sin almacenamiento */ } };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  let admin = false;
  try { admin = storage.getItem(DEMO_KEY + '-admin') === '1'; } catch { /* nada */ }
  const requireAdmin = () => { if (!admin) throw new Error('solo_direccion'); };
  const storeOwnDoc = (me, title, year, filename, mime, b64) => {
    if (!me) throw new Error('no_existe');
    const d = load(); const medical = title === 'Revisión médica';
    d.documents = (d.documents || []).filter((x) => !(x.runner_id === me.id && x.title === title && (medical || x.year === year)));
    const doc = { id: uuid(), runner_id: me.id, year, title, filename, mime, size: Math.round(b64.length * 0.75), created_at: new Date().toISOString(), b64 };
    if (medical && !(me.medical_year >= year)) me.medical_year = year;
    d.documents.push(doc); save(); return doc.id;
  };
  /** Mi ropa en la demostración: catálogo de partida (el mismo que crea el SQL) y pedidos. */
  const clothing = () => {
    const d = load();
    if (!d.clothing_lines || d.clothing_lines.some((l) => l.line === 'club')) {   // (la primera versión de pruebas tenía una sola «club»)
      const sz = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'], it = (line, name, ref, price, old_price, sort, x = {}) => ({ id: uuid(), line, name, ref, price, old_price, sizes: sz, incl_nuevo: 0, incl_renovacion: 0, incl_sin_licencia: 0, max_extra: 10, kit_col: null, sort, active: true, ...x });
      const big = ['2XS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'];
      d.clothing_lines = [{ line: 'verano', title: 'Ropa de verano', campaign: '2027', is_open: false, deadline: null, info: 'Maillots, culottes, guantes, gorras y más ropa de verano del club. Precio de socio (tarifa 2026). También tallas de niño.' },
        { line: 'invierno', title: 'Ropa de invierno', campaign: '2026-27', is_open: false, deadline: null, info: 'Chaquetas, maillot y culotte largos y guantes de invierno del club. Precio de socio.' },
        { line: 'calle', title: 'Ropa de calle', campaign: '2026-27', is_open: true, deadline: null, info: 'Pantalón, chaqueta, bermuda y anorak del club a precio de corredor.' },
        { line: 'equipo', title: 'Ropa de equipo', campaign: '2027', is_open: true, deadline: null, info: 'Lo que incluye tu contrato va dentro de tu aportación; los extras se pagan aparte.' }];
      d.clothing_items = [it('verano', "Maillot Rocket", null, 35, null, 1, { sizes: ["2XS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "6XL"], info: "Regular fit · 20 a 35 ºC" }), it('verano', "Maillot CX Pro 4.0", null, 35, null, 2, { sizes: ["3XS", "2XS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL"], info: "Perfect fit · 22 a 35 ºC" }), it('verano', "Maillot Carrera 3.0", null, 40, null, 3, { sizes: ["2XS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL"], info: "Ultra fit · 25 a 38 ºC" }), it('verano', "Maillot manga larga Vanquish", null, 40, null, 4, { sizes: ["3XS", "2XS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL"], info: "Perfect fit · 15 a 23 ºC" }), it('verano', "Maillot manga larga Hyder", null, 50, null, 5, { sizes: ["2XS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL"], info: "Perfect fit · 8 a 16 ºC" }), it('verano', "Chaleco Plus 2.0", null, 30, null, 6, { sizes: ["2XS", "XS", "S", "M", "L", "XL", "2XL"], info: "Perfect fit · 10 a 18 ºC" }), it('verano', "Cortavientos/lluvia ligera Selkie", null, 55, null, 7, { sizes: ["2XS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL"], info: "Regular fit · 8 a 16 ºC" }), it('verano', "Culotte Absolute K10", null, 50, null, 8, { sizes: ["2XS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL"], info: "17 a 35 ºC" }), it('verano', "Camiseta interior sin mangas Second Skin", null, 20, null, 9, { sizes: ["2XS", "XS", "S", "M", "L", "XL", "2XL"], info: "15 a 30 ºC" }), it('verano', "Guantes verano Viper", null, 20, null, 10, { sizes: ["XS", "S", "M", "L", "XL", "2XL"], info: "15 a 35 ºC" }), it('verano', "Guante entretiempo Eagle 2.0", null, 15, null, 11, { sizes: ["XS", "S", "M", "L", "XL", "2XL"], info: "12 a 27 ºC" }), it('verano', "Rodilleras térmicas Kaba", null, 15, null, 12, { sizes: ["2XS", "XS", "S", "M", "L", "XL", "2XL"], info: "8 a 18 ºC" }), it('verano', "Pernera térmica Kaba", null, 20, null, 13, { sizes: ["2XS", "XS", "S", "M", "L", "XL", "2XL"], info: "8 a 18 ºC" }), it('verano', "Manguitos Natsu (ligero verano)", null, 15, null, 14, { sizes: ["2XS", "XS", "S", "M", "L", "XL", "2XL"], info: "15 a 25 ºC" }), it('verano', "Calcetín Climb (18 cm)", null, 8, null, 15, { sizes: ["XS", "S-M", "L-XL"], info: "20 a 38 ºC" }), it('verano', "Gorra Vintage", null, 12, null, 16, { sizes: ["Única"], info: null }), it('verano', "Gorra Trucker 3.0", null, 15, null, 17, { sizes: ["Única"], info: null }), it('verano', "Camiseta Essential manga corta", null, 15, null, 18, { sizes: ["XS", "S", "M", "L", "XL", "2XL"], info: null }), it('verano', "Maillot Rocket (niño)", null, 25, null, 19, { sizes: ["2 años", "4 años", "6 años", "8 años", "10 años", "12 años", "14 años", "16 años"], info: "Regular fit · 20 a 35 ºC" }), it('verano', "Culotte corto Avant con tirantes (niño)", null, 30, null, 20, { sizes: ["4 años", "6 años", "8 años", "10 años", "12 años", "14 años", "16 años"], info: "15 a 35 ºC" }),
        it('calle', 'Pantalón largo Nilo marino', '100165.300', 15, 27, 1), it('calle', 'Chaqueta Winner marino-blanco', '103816.332', 15, 25, 2), it('calle', 'Bermuda Open III marino', '102252.331', 10, 20, 3), it('calle', 'Anorak Urban V marino', '103798.331', 35, 63, 4),
        it('invierno', 'Chaqueta Artic', null, 65, null, 1, { sizes: [...big, '5XL', '6XL'], info: 'Regular fit · -2 a 12 ºC' }), it('invierno', 'Chaqueta Skimo', null, 80, null, 2, { sizes: [...big, '5XL', '6XL'], info: 'Perfect fit · 0 a 12 ºC' }),
        it('invierno', 'Maillot largo Hyder', null, 50, null, 3, { sizes: big, info: 'Perfect fit · 8 a 16 ºC' }), it('invierno', 'Chaqueta contra lluvia ligera Selkie', null, 60, null, 4, { sizes: big, info: 'Regular fit · 8 a 16 ºC' }),
        it('invierno', 'Culotte largo Absolute', null, 65, null, 5, { sizes: big, info: '0 a 15 ºC' }), it('invierno', 'Guante invierno Grizzly', null, 25, null, 6, { sizes: big.slice(0, 7), info: '5 a 12 ºC' }),
        it('equipo', 'Maillot', null, 25, null, 1, { info: 'Carrera', incl_nuevo: 2, incl_renovacion: 1, max_extra: 3, kit_col: 'kit_jersey' }), it('equipo', 'Culotte', null, 40, null, 2, { info: 'Absolute', incl_nuevo: 2, incl_renovacion: 1, max_extra: 3, kit_col: 'kit_bibs' }),
        it('equipo', 'Manga larga Hyder', null, 45, null, 3, { incl_nuevo: 1, max_extra: 3 }), it('equipo', 'Calcetines aero (par)', null, 15, null, 4, { info: 'Vortex', sizes: sz.slice(0, 6), incl_nuevo: 1, incl_renovacion: 1, max_extra: 3, kit_col: 'kit_socks' }),
        it('equipo', 'Camiseta del sponsor', null, 0, null, 5, { info: 'Essential', sizes: sz.slice(0, 6), incl_nuevo: 1, incl_renovacion: 1, incl_sin_licencia: 1, max_extra: 0 })];
      d.clothing_orders = []; d.clothing_order_lines = []; save();
    }
    return { lines: d.clothing_lines, items: d.clothing_items, orders: d.clothing_orders, orderLines: d.clothing_order_lines };
  };
  const persistClothing = (c) => { const d = load(); d.clothing_lines = c.lines; d.clothing_items = c.items; d.clothing_orders = c.orders; d.clothing_order_lines = c.orderLines; save(); };
  const clothingIncluded = (i, contract) => Number({ nuevo: i.incl_nuevo, renovacion: i.incl_renovacion, renovacion_sin_licencia: i.incl_sin_licencia }[contract]) || 0;
  // Como los triggers del servidor: una baja separa el pago de la participación
  // y avisa a los ocupantes. Al volver se recupera el pago, nunca la plaza.
  function withdrawCar(d, reg, driver) {
    const offer = (d.car_offers || []).find((x) => x.registration_id === reg && x.driver_id === driver);
    if (!offer) return;
    const riders = new Set((d.car_riders || []).filter((x) => x.offer_id === offer.id).map((x) => x.runner_id));
    for (const e of d.registration_entries) if (e.registration_id === reg && riders.has(e.runner_id)) e.car_cancelled = true;
    d.car_riders = (d.car_riders || []).filter((x) => x.offer_id !== offer.id);
    d.car_offers = d.car_offers.filter((x) => x !== offer);
  }
  function archiveEntry(d, e) {
    const reg = e.registration_id, rid = e.runner_id;
    withdrawCar(d, reg, rid);
    d.car_riders = (d.car_riders || []).filter((x) => x.registration_id !== reg || x.runner_id !== rid);
    if (!e.paid_at) return;
    const g = d.registrations.find((x) => x.id === reg);
    if (g) (d.payment_archive ||= []).push({ registration_id: reg, runner_id: rid, name: g.name, date: g.date, paid_at: e.paid_at, paid_amount: e.paid_amount ?? null });
  }
  function restoreEntry(d, reg, rid) {
    const i = (d.payment_archive || []).findIndex((e) => e.registration_id === reg && e.runner_id === rid);
    if (i < 0) return {};
    const [e] = d.payment_archive.splice(i, 1);
    return { paid_at: e.paid_at, paid_amount: e.paid_amount };
  }
  function moveHotel(d, g, next) {
    if (!g.date) return;
    const old = g.date + '|' + normalize(g.name), key = next.date + '|' + normalize(next.name);
    if (old === key) return;
    const plans = (d.race_plan || []).filter((x) => x.key === old);
    if (plans.some((p) => d.race_plan.some((q) => q.runner_id === p.runner_id && q.key === key))) throw new Error('conflicto_reserva');
    for (const p of plans) {
      if (p.hotel && g.date !== next.date) p.rescheduled_from ||= g.date;
      Object.assign(p, { key, name: next.name, date: next.date });
    }
  }
  /** Apunta una línea en el historial de la demostración. */
  const logc = (actor, action, summary) => {
    const d = load(); d.change_log = d.change_log || [];
    d.change_log.push({ id: uuid(), at: new Date().toISOString(), actor, entity: 'race', action, summary });
    d.change_log = d.change_log.slice(-300);
  };
  /** Pasa a resultados tras una semana, solo cuando todos los inscritos han respondido. */
  const autoPromote = () => {
    const d = load(); const t = new Date(); t.setDate(t.getDate() - 7); const limit = todayISO(t); let n = 0;
    for (const g of [...d.registrations]) {
      if (g.suspended || (g.end_date || g.date) >= limit) continue;
      const ents = d.registration_entries.filter((e) => e.registration_id === g.id);
      if (!ents.length || !ents.every(hasReport)) continue;
      const { created_at, ...rest } = g;
      const race = { ...rest, ...(g.stage_info ? { stages: g.stage_info.map((x) => x.name) } : {}), id: uuid(), created_at: new Date().toISOString() };
      d.races.push(race);
      for (const e of ents) {
        const rn = d.runners.find((r) => r.id === e.runner_id);
        d.results.push({ id: uuid(), race_id: race.id, runner_id: e.runner_id, runner_name: rn?.name || '?', category: e.category || null, position: e.self_position || null, dnf: !!e.self_dnf,
          podium_type: e.self_position <= 3 ? (e.self_podium_type || 'suelta') : 'suelta', time_seconds: e.self_time_seconds || null, general_position: e.self_general_position || null, self_reported: true });
      }
      for (const e of ents) archiveEntry(d, e);
      d.registrations = d.registrations.filter((x) => x.id !== g.id);
      d.registration_entries = d.registration_entries.filter((e) => e.registration_id !== g.id);
      logc('Sistema', 'auto_resultados', `pasó sola a resultados: ${g.name} (${g.date})`); n++;
    }
    if (n) save();
    return n;
  };
  /** Lo guardado en «Por valorar» se crea también en Carreras (sin inscritos ni dueño) para que otros la encuentren y no se duplique. */
  const publishWatch = (d, r, runnerId) => {
    if (r.date < todayISO() || watchTbc(r)) return;
    const have = d.registrations.find((g) => g.date === r.date && normName(g.name) === normName(r.name));
    if (have?.candidate && r.circuit && !have.circuit) Object.assign(have, { race_type: 'circuito', circuit: r.circuit });
    if (have) { if (r.url && !have.url) { have.url = r.url; have.url_by = runnerId; } if (have.elevation == null && r.elevation) have.elevation = r.elevation; if (have.price == null && r.price != null) have.price = r.price; return; }   // ya existe: si no tenía web y este corredor la conoce, queda para todos
    d.registrations.push({ id: uuid(), name: r.name, date: r.date, end_date: r.end_date, place: r.place, province: r.province, country: r.country || 'España', modality: r.modality, subtype: r.subtype, km: r.km,
      notes: null, created_at: new Date().toISOString(), created_by: null, candidate: true, ...(r.circuit ? { race_type: 'circuito', circuit: r.circuit } : {}), url: r.url || null, url_by: r.url ? runnerId : null, elevation: r.elevation || null, price: r.price ?? null });
  };
  /** Quita las candidatas sin inscritos que ya nadie valora o que ya pasaron. */
  const cleanCandidates = (d) => {
    const hasEntries = (g) => d.registration_entries.some((e) => e.registration_id === g.id);
    d.registrations = d.registrations.filter((g) => !(g.candidate && !hasEntries(g) && (g.date < todayISO() || !(d.runner_watch || []).some((w) => w.date === g.date && normName(w.name) === normName(g.name)))));
  };
  const fields = (o) => ({
    name: String(o.name || '').trim(), date: o.date, end_date: o.end_date && o.end_date > o.date ? o.end_date : null, place: o.place?.trim() || null, province: o.province?.trim() || null,
    country: o.country?.trim() || null, modality: o.modality || 'Carretera', notes: o.notes?.trim() || null,
    ...(o.race_type !== undefined ? typeFields(o) : {}),
    ...(o.suspended !== undefined ? { suspended: !!o.suspended } : {}),
    ...(o.url !== undefined ? { url: cleanWeb(o.url) === '!' ? null : cleanWeb(o.url) } : {}),
    ...(o.elevation !== undefined ? { elevation: parseElev(o.elevation) } : {}),
    ...(o.price !== undefined ? { price: parsePrice(o.price) } : {}),
    ...(o.subtype !== undefined || o.km !== undefined ? detailFields(o) : {}),
    ...(o.stages !== undefined ? { stages: o.stages?.length ? o.stages : null } : {}) });
  const byCode = (code) => {
    const r = load().runners.find((x) => x.code === code);
    if (!r) throw new Error('enlace_no_valido');
    return r;
  };
  const openReg = (id) => {
    const g = load().registrations.find((x) => x.id === id);
    if (!g || g.date < pastLimit()) throw new Error('inscripcion_cerrada');
    return g;
  };

  return {
    mode: 'demo',
    async session() { return admin ? { email: 'demo', isAdmin: true } : null; },
    async signIn() { admin = true; try { storage.setItem(DEMO_KEY + '-admin', '1'); } catch { /* nada */ } },
    async signOut() { admin = false; try { storage.removeItem(DEMO_KEY + '-admin'); } catch { /* nada */ } },
    async resetDemo() { mem = demoSeed(); save(); },

    async loadAll() { requireAdmin(); autoPromote(); const { runner_watch, ...d } = load(); return clone(nest({ circuit_podiums: [], announcements: [], announcement_replies: [], correction_requests: [], social_posts: [], chronicles: [], media_mentions: [], ...d })); },
    async autoPromote() { requireAdmin(); return autoPromote(); },
    async adminMovements(limit = 300) {
      requireAdmin(); const d = load(), nm = Object.fromEntries(d.runners.map((r) => [r.id, r.name])), out = [];
      const fd = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
      for (const e of d.registration_entries) { const g = d.registrations.find((x) => x.id === e.registration_id); if (!g || !nm[e.runner_id]) continue;
        if (e.created_at) out.push({ at: e.created_at, who: nm[e.runner_id], kind: 'inscripcion', text: `se inscribió en ${g.name} (${fd(g.date)})` });
        if (e.paid_at) out.push({ at: e.paid_at, who: nm[e.runner_id], kind: 'pago', text: `marcó como pagada su inscripción en ${g.name}` }); }
      for (const c of d.chronicles || []) if (c.done_at && nm[c.runner_id]) out.push({ at: c.done_at, who: nm[c.runner_id], kind: 'cronica', text: `pasó la crónica de ${c.race_key.split('|')[1].replace(/\b\w/g, (m) => m.toUpperCase())} (${c.race_key.split('|')[0]})` });
      for (const l of d.change_log || []) out.push({ at: l.at, who: l.actor, kind: l.action === 'baja' ? 'baja' : l.entity === 'result' ? 'resultado' : l.entity === 'chronicle' ? 'cronica' : ['race', 'registration'].includes(l.entity) ? 'carrera' : 'otro', text: l.summary });
      return clone(out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit));
    },
    async listChanges() { requireAdmin(); return clone([...(load().change_log || [])].sort((a, b) => b.at.localeCompare(a.at))); },
    async runnerComplete(code, kind, id, data) {
      const me = byCode(code); const d = load();
      const x = kind === 'reg' ? d.registrations.find((g) => g.id === id) : d.races.find((r) => r.id === id);
      const mine = kind === 'reg' ? true   // una inscripción la completa cualquier corredor (solo lo que falta)
        : d.results.some((r) => r.race_id === id && r.runner_id === me.id);
      if (!x || !mine) throw new Error('no_es_tuya');
      const done = [];
      const fill = (k, v) => { if (v === null || v === undefined || v === '') return; if (x[k] === null || x[k] === undefined || x[k] === '') { x[k] = v; done.push(`${k}: ${v}`); } };
      fill('place', String(data.place || '').trim()); fill('province', String(data.province || '').trim());
      fill('subtype', SUBTYPES[x.modality]?.includes(data.subtype) ? data.subtype : null); fill('km', parseKm(data.km));
      fill('elevation', parseElev(data.elevation)); fill('price', parsePrice(data.price));
      if (done.length) { logc(me.name, 'update', `cambió ${kind === 'reg' ? 'la inscripción' : 'la carrera'} ${x.name}: ${done.join('; ')}`); save(); }
    },
    async addRunners(list) {
      requireAdmin();
      for (const r of list) load().runners.push({ id: uuid(), name: r.name, category: r.category || null, code: newCode(), created_at: new Date().toISOString(), contract: r.contract || null });
      save();
    },
    async updateRunner(id, patch) { requireAdmin(); Object.assign(load().runners.find((r) => r.id === id), patch); save(); },
    async saveMedia(row) { requireAdmin(); const d = load(); d.media_mentions = d.media_mentions || []; let id = row.id; if (id) { const m = d.media_mentions.find((x) => x.id === id); if (m) Object.assign(m, row); } else { id = 'mm-' + Math.random().toString(36).slice(2, 10); d.media_mentions.push({ ...row, id, has_photo: false, created_at: new Date().toISOString() }); } save(); return id; },
    async deleteMedia(id) { requireAdmin(); const d = load(); d.media_mentions = (d.media_mentions || []).filter((x) => x.id !== id); d.media_photos = (d.media_photos || []).filter((x) => x.mention_id !== id); save(); },
    async saveMediaPhoto(id, data) { requireAdmin(); const d = load(); d.media_photos = (d.media_photos || []).filter((x) => x.mention_id !== id); if (data) d.media_photos.push({ mention_id: id, data }); const m = (d.media_mentions || []).find((x) => x.id === id); if (m) m.has_photo = !!data; save(); },
    async getMediaPhoto(id) { requireAdmin(); return (load().media_photos || []).find((x) => x.mention_id === id)?.data || null; },
    async listMediaPhotos(ids) { requireAdmin(); return Object.fromEntries((load().media_photos || []).filter((x) => ids.includes(x.mention_id)).map((x) => [x.mention_id, x.data])); },
    async listDocuments() { requireAdmin(); return clone((load().documents || []).map(({ b64, ...m }) => m)); },
    async uploadDocument(runnerId, year, title, filename, mime, b64) {
      requireAdmin(); const d = load(); d.documents = d.documents || [];
      const doc = { id: uuid(), runner_id: runnerId, year, title: title || 'Contrato', filename, mime, size: Math.round(b64.length * 0.75), created_at: new Date().toISOString(), b64 };
      d.documents.push(doc); save(); return doc.id;
    },
    async getDocument(id) { requireAdmin(); const x = (load().documents || []).find((y) => y.id === id); if (!x) throw new Error('no_existe'); return { filename: x.filename, mime: x.mime, b64: x.b64 }; },
    async deleteDocument(id) { requireAdmin(); const d = load(); d.documents = (d.documents || []).filter((x) => x.id !== id); save(); },
    async listContractTemplates() { requireAdmin(); return clone((load().contract_templates || []).map(({ b64, ...m }) => m)); },
    async uploadContractTemplate(contract, title, filename, mime, b64) {
      requireAdmin(); const d = load();
      d.contract_templates = (d.contract_templates || []).filter((x) => x.contract !== contract).concat([{ contract, title: title || 'Contrato', filename, mime, size: Math.round(b64.length * 0.75), updated_at: new Date().toISOString(), b64 }]);
      save();
    },
    async getContractTemplate(contract) { requireAdmin(); const x = (load().contract_templates || []).find((y) => y.contract === contract); if (!x) throw new Error('no_existe'); return { filename: x.filename, mime: x.mime, b64: x.b64 }; },
    async deleteContractTemplate(contract) { requireAdmin(); const d = load(); d.contract_templates = (d.contract_templates || []).filter((x) => x.contract !== contract); save(); },
    async runnerContractTemplate(code) {
      const me = byCode(code); const x = (load().contract_templates || []).find((y) => y.contract === me.contract);
      if (!x) return null; const { b64, ...m } = x; return clone(m);
    },
    async runnerGetContractTemplate(code) {
      const me = byCode(code); const x = (load().contract_templates || []).find((y) => y.contract === me.contract);
      if (!x) throw new Error('no_existe'); return { filename: x.filename, mime: x.mime, b64: x.b64 };
    },
    async runnerDocuments(code) { const me = byCode(code); return clone((load().documents || []).filter((x) => x.runner_id === me.id).map(({ b64, runner_id, ...m }) => m)); },
    // Subida del corredor o de la dirección: misma lógica que la base (el certificado sustituye al anterior y sube el año; el firmado sustituye al de su temporada).
    async runnerUploadContract(code, year, filename, mime, b64) { return storeOwnDoc(byCode(code), 'Contrato firmado', year, filename, mime, b64); },
    async runnerUploadMedical(code, year, filename, mime, b64) { return storeOwnDoc(byCode(code), 'Revisión médica', year, filename, mime, b64); },
    async adminUploadContract(runnerId, year, filename, mime, b64) { requireAdmin(); return storeOwnDoc(load().runners.find((r) => r.id === runnerId), 'Contrato firmado', year, filename, mime, b64); },
    async adminUploadMedical(runnerId, year, filename, mime, b64) { requireAdmin(); return storeOwnDoc(load().runners.find((r) => r.id === runnerId), 'Revisión médica', year, filename, mime, b64); },
    async runnerGetDocument(code, id) {
      const me = byCode(code); const x = (load().documents || []).find((y) => y.id === id && y.runner_id === me.id);
      if (!x) throw new Error('no_es_tuya'); return { filename: x.filename, mime: x.mime, b64: x.b64 };
    },
    async saveClosing(year, entries, expected) {
      requireAdmin();
      const d = load(), settings = d.settings || [];
      const current = (key) => ({ ...(settings.find((x) => x.key === key)?.value || {}) });
      const balances = current('bonus_cierre'), meta = current('bonus_cierre_meta');
      if (year < 2027 || JSON.stringify(balances[year] ?? null) !== JSON.stringify(expected)) throw new Error('cierre_modificado');
      if (entries === null) {
        if (!meta[year] || !expected) throw new Error('cierre_modificado');
        delete balances[year]; delete meta[year];
      } else {
        if (expected || !Object.keys(entries).length) throw new Error('cierre_modificado');
        balances[year] = clone(entries); meta[year] = { at: todayISO() };
      }
      const updated = settings.filter((x) => !['bonus_cierre', 'bonus_cierre_meta'].includes(x.key))
        .concat([{ key: 'bonus_cierre', value: balances }, { key: 'bonus_cierre_meta', value: meta }]);
      storage.setItem(DEMO_KEY, JSON.stringify({ ...d, settings: updated }));
      d.settings = updated;
    },
    async saveSetting(key, value) {
      requireAdmin(); const d = load(); d.settings = (d.settings || []).filter((x) => x.key !== key).concat([{ key, value: clone(value) }]); save();
    },
    async regenerateCode(id) { requireAdmin(); load().runners.find((r) => r.id === id).code = newCode(); save(); },
    async deleteRunner(id, anonymize) {
      requireAdmin(); const d = load();
      for (const r of d.results) if (r.runner_id === id) { r.runner_id = null; if (anonymize) r.runner_name = 'Corredor eliminado'; }
      for (const e of d.registration_entries.filter((x) => x.runner_id === id)) archiveEntry(d, e);
      d.payment_archive = (d.payment_archive || []).filter((e) => e.runner_id !== id);
      d.registration_entries = d.registration_entries.filter((e) => e.runner_id !== id);
      d.runners = d.runners.filter((r) => r.id !== id);
      save();
    },

    async saveRegistration(reg, entries) {
      requireAdmin(); const d = load();
      let g = reg.id && d.registrations.find((x) => x.id === reg.id);
      if (!g) { g = { id: uuid(), created_at: new Date().toISOString() }; d.registrations.push(g); }
      moveHotel(d, g, reg);
      moveStages(d, g, fields(reg));
      Object.assign(g, fields(reg));
      const prev = new Map(d.registration_entries.filter((e) => e.registration_id === g.id).map((e) => [e.runner_id, e]));
      for (const e of prev.values()) if (!entries.some((x) => x.runner_id === e.runner_id)) archiveEntry(d, e);
      d.registration_entries = d.registration_entries.filter((e) => e.registration_id !== g.id) // como la base de datos: se conserva el resultado propio
        .concat(entries.map((e) => ({ ...(prev.get(e.runner_id) || { created_at: null, ...restoreEntry(d, g.id, e.runner_id) }), registration_id: g.id, runner_id: e.runner_id, category: e.category || null })));
      save(); return g.id;
    },
    async deleteRegistration(id) {
      requireAdmin(); const d = load();
      for (const e of d.registration_entries.filter((x) => x.registration_id === id)) archiveEntry(d, e);
      d.registrations = d.registrations.filter((g) => g.id !== id);
      d.registration_entries = d.registration_entries.filter((e) => e.registration_id !== id);
      save();
    },
    async adminSetResult(kind, id, runnerId, position, podiumType, timeSeconds, generalPosition) {
      requireAdmin(); const d = load();
      const pod = position && position <= 3 ? (podiumType || 'suelta') : null, gen = position ? (generalPosition || null) : null;
      if (kind === 'reg') { const e = d.registration_entries.find((x) => x.registration_id === id && x.runner_id === runnerId); if (!e) throw new Error('no_existe');
        Object.assign(e, { self_position: position || null, self_dnf: false, self_podium_type: pod, self_time_seconds: position ? (timeSeconds || null) : null, self_general_position: gen }); }
      else { const r = d.results.find((x) => x.race_id === id && x.runner_id === runnerId); if (!r) throw new Error('no_existe');
        Object.assign(r, { position: position || null, dnf: false, podium_type: pod || 'suelta', time_seconds: position ? (timeSeconds || null) : null, general_position: gen }); }
      save();
    },
    async promoteRegistration(id) {
      requireAdmin(); const d = load();
      const g = d.registrations.find((x) => x.id === id);
      if (g?.suspended) throw new Error('carrera_suspendida');
      if (g?.end_date > todayISO() && d.registration_entries.some((e) => e.registration_id === id)) throw new Error('vuelta_en_curso');
      const race = { ...g, id: uuid(), ...(g.stage_info ? { stages: g.stage_info.map((x) => x.name) } : {}) };
      d.races.push(race);
      for (const e of d.registration_entries.filter((x) => x.registration_id === id)) {
        const rn = d.runners.find((r) => r.id === e.runner_id);
        d.results.push({ id: uuid(), race_id: race.id, runner_id: e.runner_id, runner_name: rn.name, category: e.category,
          position: e.self_position || null, podium_type: e.self_position && e.self_position <= 3 ? (e.self_podium_type || 'suelta') : 'suelta',
          time_seconds: e.self_time_seconds || null, general_position: e.self_general_position || null, dnf: !!e.self_dnf, self_reported: !!(e.self_position || e.self_dnf) });
      }
      save(); await this.deleteRegistration(id); return race.id;
    },

    async saveRace(race, results) {
      requireAdmin(); const d = load();
      const ids = results.map((r) => r.runner_id).filter(Boolean);
      if (new Set(ids).size !== ids.length) throw new Error('duplicate key');
      let r = race.id && d.races.find((x) => x.id === race.id);
      if (!r) { r = { id: uuid(), created_at: new Date().toISOString() }; d.races.push(r); }
      moveStages(d, r, fields(race));
      Object.assign(r, fields(race));
      d.results = d.results.filter((x) => x.race_id !== r.id).concat(results.map((x) => ({
        id: uuid(), race_id: r.id, runner_id: x.runner_id || null, runner_name: x.runner_name, category: x.category || null,
        position: x.position ?? null, general_position: x.general_position || null, podium_type: x.podium_type || 'suelta', stage_positions: x.stage_positions || null, time_seconds: x.time_seconds || null, self_reported: !!x.self_reported, dnf: !!x.dnf })));
      save(); return r.id;
    },
    async deleteRace(id) {
      requireAdmin(); const d = load();
      d.races = d.races.filter((r) => r.id !== id);
      d.results = d.results.filter((r) => r.race_id !== id);
      save();
    },

    async saveAnnouncement(a) {
      requireAdmin(); const d = load(); d.announcements = d.announcements || [];
      const row = { title: String(a.title || '').trim(), body: String(a.body || ''), expires_at: a.expires_at || null, rsvp: !!a.rsvp };
      if (row.title.length < 3) throw new Error('Pon un título de al menos 3 letras.');
      const prev = a.id && d.announcements.find((x) => x.id === a.id);
      if (prev) Object.assign(prev, row); else d.announcements.push({ id: uuid(), created_at: new Date().toISOString(), ...row });
      save();
    },
    async deleteAnnouncement(id) { requireAdmin(); const d = load(); d.announcements = (d.announcements || []).filter((x) => x.id !== id); save(); },
    async runnerNews(code) {
      const me = byCode(code); const t = todayISO(); const reps = load().announcement_replies || [];
      return clone((load().announcements || []).filter((x) => !x.expires_at || x.expires_at >= t).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 30).map((n) => {
        const mine = reps.find((r) => r.announcement_id === n.id && r.runner_id === me.id), all = reps.filter((r) => r.announcement_id === n.id);
        return { ...n, rsvp: !!n.rsvp, my_answer: mine?.answer || null, my_guests: mine?.guests ?? null,
          yes_count: all.filter((r) => r.answer === 'si').reduce((c, r) => c + 1 + r.guests, 0), no_count: all.filter((r) => r.answer === 'no').length,
          yes_list: all.filter((r) => r.answer === 'si').map((r) => ({ name: load().runners.find((x) => x.id === r.runner_id)?.name || '?', guests: r.guests || 0 })).sort((x, y) => x.name.localeCompare(y.name, 'es')) };
      }));
    },
    async socialView(code) {
      const d = load(); if (!code || (d.settings || []).find((x) => x.key === 'social')?.value?.code !== code) throw new Error('enlace_no_valido');
      const t = todayISO(); const a = new Date(); a.setDate(a.getDate() - 1); const lim1 = todayISO(a); const b = new Date(); b.setDate(b.getDate() + 45); const lim2 = todayISO(b);
      const c = new Date(); c.setDate(c.getDate() - 21); const lim3 = todayISO(c);
      const nm = (id) => d.runners.find((r) => r.id === id)?.name;
      const base = (x) => ({ name: x.name, date: x.date, end_date: x.end_date || null, place: x.place || null, province: x.province || null, country: x.country || null,
        modality: x.modality, subtype: x.subtype || null, km: x.km ?? null, race_type: x.race_type || 'suelta', circuit: x.circuit || null });
      return clone({ today: t,
        upcoming: d.registrations.filter((g) => !g.suspended && (g.end_date || g.date) >= lim1 && g.date <= lim2 && d.registration_entries.some((e) => e.registration_id === g.id))
          .sort((x, y) => x.date.localeCompare(y.date) || x.name.localeCompare(y.name))
          .map((g) => ({ ...base(g), people: d.registration_entries.filter((e) => e.registration_id === g.id).map((e) => nm(e.runner_id)).filter(Boolean).sort((p, q) => p.localeCompare(q)),
            people_cat: d.registration_entries.filter((e) => e.registration_id === g.id).map((e) => nm(e.runner_id) && `${nm(e.runner_id)}${e.category ? ` (${e.category})` : ''}`).filter(Boolean).sort((p, q) => p.localeCompare(q)) })),
        recent: d.races.filter((r) => r.date >= lim3 && r.date <= t && d.results.some((x) => x.race_id === r.id)).sort((x, y) => y.date.localeCompare(x.date))
          .map((r) => ({ ...base(r), participants: d.results.filter((x) => x.race_id === r.id).length,
            podium: d.results.filter((x) => x.race_id === r.id && x.position >= 1 && x.position <= 3).sort((p, q) => p.position - q.position).map((x) => ({ position: x.position, name: x.runner_name, category: x.category || null })) })),
        posted: (d.social_posts || []).map((x) => x.key) });
    },
    async socialMark(code, key, posted) {
      const d = load(); if (!code || (d.settings || []).find((x) => x.key === 'social')?.value?.code !== code) throw new Error('enlace_no_valido');
      d.social_posts = (d.social_posts || []).filter((x) => x.key !== key);
      if (posted) d.social_posts.push({ key, posted_at: new Date().toISOString(), posted_by: 'Redes' });
      save();
    },
    async listPosts() { requireAdmin(); return clone(load().social_posts || []); },
    async listIg() { requireAdmin(); return clone(load().ig_snapshots || []); },
    // Nota de prensa (demo): la «respuesta de Claude» llega a los 2 segundos con un texto de ejemplo hecho con los datos
    async listPressNotes() { requireAdmin(); return clone((load().press_notes || []).sort((a, b) => b.created_at.localeCompare(a.created_at))); },
    async requestPressNote(year, facts, angle) { requireAdmin(); const d = load(); d.press_notes = d.press_notes || []; const id = 'pn' + Date.now(); d.press_notes.push({ id, year, facts, angle: angle || '', body: '', ai_state: 'pendiente', ai_at: new Date().toISOString(), ai_error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }); save(); return id; },
    async retryPressNote(id) { requireAdmin(); const d = load(), n = (d.press_notes || []).find((x) => x.id === id); if (n) { n.ai_state = 'pendiente'; n.ai_at = new Date().toISOString(); n.ai_error = null; save(); } },
    async collectPressNotes() { requireAdmin(); const d = load(); let c = 0; for (const n of d.press_notes || []) if (n.ai_state === 'pendiente' && Date.now() - Date.parse(n.ai_at) > 2000) { n.ai_state = 'hecho'; n.body = `Titular de ejemplo de la temporada ${n.year}\n\n(Texto de prueba del modo demostración.)\n\n${String(n.facts).split('\n').slice(0, 6).join('\n')}`; c++; } if (c) save(); return c; },
    async updatePressNote(id, body) { requireAdmin(); const d = load(), n = (d.press_notes || []).find((x) => x.id === id); if (n) { n.body = body; n.updated_at = new Date().toISOString(); save(); } },
    async deletePressNote(id) { requireAdmin(); const d = load(); d.press_notes = (d.press_notes || []).filter((x) => x.id !== id); save(); },
    async deleteIgPeriod(key) { requireAdmin(); const d = load(); d.ig_snapshots = (d.ig_snapshots || []).filter((x) => !(x.kind === 'period' && x.key === key)); save(); },
    async setPosted(keys, value) {
      requireAdmin(); const d = load(); const set = new Set(keys);
      d.social_posts = (d.social_posts || []).filter((x) => !set.has(x.key));
      if (value) for (const key of keys) d.social_posts.push({ key, posted_at: new Date().toISOString(), posted_by: 'Dirección' });
      save();
    },
    async runnerReplyNews(code, id, answer, guests) {
      const me = byCode(code); const d = load(); const n = (d.announcements || []).find((x) => x.id === id);
      if (!n || !n.rsvp || (n.expires_at && n.expires_at < todayISO())) throw new Error('inscripcion_cerrada');
      if (!['si', 'no'].includes(answer)) throw new Error('tipo_no_valido');
      d.announcement_replies = (d.announcement_replies || []).filter((r) => !(r.announcement_id === id && r.runner_id === me.id));
      d.announcement_replies.push({ announcement_id: id, runner_id: me.id, answer, guests: answer === 'si' ? Math.max(0, Math.min(Number(guests) || 0, 10)) : 0 });
      save();
    },
    async runnerRequestCorrection(code, kind, id, position, category, podiumType, note) {
      const me = byCode(code); const d = load(); d.correction_requests = d.correction_requests || [];
      if (!Number.isInteger(position) || position < 1 || position > 999) throw new Error('puesto_no_valido');
      let old = null, name = '', date = null;
      if (kind === 'reg') { const e = d.registration_entries.find((x) => x.registration_id === id && x.runner_id === me.id); const g = d.registrations.find((x) => x.id === id); old = e?.self_position ?? null; name = g?.name; date = g?.date; }
      else { const x = d.results.find((r) => r.race_id === id && r.runner_id === me.id); const r = d.races.find((q) => q.id === id); old = x?.position ?? null; name = r?.name; date = r?.date; }
      if (old === null || old === undefined) throw new Error('no_es_tuya');
      if (old === position && !category && !podiumType) throw new Error('sin_cambios');
      if (d.correction_requests.some((c) => c.runner_id === me.id && c.target_id === id && c.status === 'pendiente')) throw new Error('ya_existe');
      const row = { id: uuid(), runner_id: me.id, kind, target_id: id, race_name: name, race_date: date, old_position: old, new_position: position, new_category: category || null,
        new_podium_type: position <= 3 ? (podiumType || 'suelta') : null, note: String(note || '').trim().slice(0, 300) || null, status: 'pendiente', reply: null, created_at: new Date().toISOString(), resolved_at: null };
      d.correction_requests.push(row);
      logc(me.name, 'correccion', `pidió corregir su puesto en ${name}: ${old}º → ${position}º`); save(); return row.id;
    },
    async runnerCorrections(code) {
      const me = byCode(code);
      return clone((load().correction_requests || []).filter((c) => c.runner_id === me.id).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 20).map(({ runner_id, ...c }) => c));
    },
    async runnerCancelCorrection(code, id) {
      const me = byCode(code); const d = load();
      if (!(d.correction_requests || []).some((c) => c.id === id && c.runner_id === me.id && c.status === 'pendiente')) throw new Error('no_es_tuya');
      d.correction_requests = d.correction_requests.filter((c) => c.id !== id); save();
    },
    async resolveCorrection(id, accept, reply) {
      requireAdmin(); const d = load(); const c = (d.correction_requests || []).find((x) => x.id === id && x.status === 'pendiente');
      if (!c) throw new Error('no_existe');
      if (accept) {
        const pod = c.new_position <= 3 ? (c.new_podium_type || 'suelta') : null; let n = 0;
        if (c.kind === 'reg') { const e = d.registration_entries.find((x) => x.registration_id === c.target_id && x.runner_id === c.runner_id);
          if (e) { Object.assign(e, { self_position: c.new_position, self_dnf: false, self_podium_type: pod }); if (c.new_category) e.category = c.new_category; n = 1; } }
        if (!n) { const race = c.kind === 'race' ? d.races.find((r) => r.id === c.target_id) : d.races.find((r) => r.name === c.race_name && r.date === c.race_date);
          const x = race && d.results.find((r) => r.race_id === race.id && r.runner_id === c.runner_id);
          if (x) { Object.assign(x, { position: c.new_position, dnf: false, podium_type: pod || 'suelta', self_reported: true }); if (c.new_category) x.category = c.new_category; n = 1; } }
        if (!n) throw new Error('no_existe');
      }
      Object.assign(c, { status: accept ? 'aceptada' : 'rechazada', reply: String(reply || '').trim().slice(0, 300) || null, resolved_at: new Date().toISOString() });
      logc('Dirección', 'correccion', `${accept ? 'aceptó' : 'rechazó'} la corrección de ${d.runners.find((r) => r.id === c.runner_id)?.name} en ${c.race_name}: ${c.old_position}º → ${c.new_position}º`);
      save();
    },
    async saveCircuitPodium(row) {
      requireAdmin(); const d = load(); d.circuit_podiums = d.circuit_podiums || [];
      if (d.circuit_podiums.some((c) => c.runner_id === row.runner_id && c.year === row.year && circuitKey(c.circuit) === circuitKey(row.circuit))) throw new Error('circuito_repetido');
      d.circuit_podiums.push({ id: uuid(), status: 'confirmado', by_runner: false, scope: 'categoria', created_at: new Date().toISOString(), ...row }); save();
    },
    async confirmCircuitPodium(id) { requireAdmin(); const c = (load().circuit_podiums || []).find((x) => x.id === id); if (c) c.status = 'confirmado'; save(); },
    async deleteCircuitPodium(id) { requireAdmin(); const d = load(); d.circuit_podiums = (d.circuit_podiums || []).filter((x) => x.id !== id); save(); },

    async exportAll() { requireAdmin(); const { runner_watch, ...rest } = clone(load()); return { app: 'cc-monzon', version: 1, exported_at: new Date().toISOString(), ...rest }; },   // lo «por valorar» es personal: no va en la copia
    async importAll(data) {
      requireAdmin();
      const keep = load().settings || [];
      mem = Object.fromEntries(TABLES.map((t) => [t, clone(data[t] || [])]));
      if (!data.settings) mem.settings = keep;
      save();
    },

    async runnerView(code) {
      const me = byCode(code); autoPromote(); const d = load();
      return clone({
        me: { id: me.id, name: me.name, category: me.category, medical_year: me.medical_year ?? null }, today: todayISO(),
        payment_history: (d.payment_archive || []).filter((a) => a.runner_id === me.id)
          .map(({ name, date, paid_at, paid_amount }) => ({ name, date, paid_on: paid_at.slice(0, 10), paid_amount })).sort((a, b) => b.date.localeCompare(a.date)),
        my_results: d.results.filter((x) => x.runner_id === me.id).map((x) => {
          const r = d.races.find((y) => y.id === x.race_id);
          return r && { race_id: r.id, name: r.name, date: r.date, end_date: r.end_date || null, place: r.place, province: r.province,
            country: r.country, modality: r.modality, stages: r.stages || null, stage_info: r.stage_info || null, race_type: r.race_type || 'suelta', circuit: r.circuit || null, subtype: r.subtype || null, km: r.km ?? null, elevation: r.elevation ?? null, price: r.price ?? null, lat: r.lat ?? null, lon: r.lon ?? null, geo_key: r.geo_key ?? null,
            notes: r.notes || null, mine_created: r.created_by === me.id, others: d.results.filter((y) => y.race_id === r.id && y.runner_id !== me.id).length,
            category: x.category, position: x.position,
            podium_type: x.podium_type, stage_positions: x.stage_positions || demoStagePositions(d, r, x.runner_id), time_seconds: x.time_seconds || null, general_position: x.general_position || null, self_reported: !!x.self_reported, dnf: !!x.dnf };
        }).filter(Boolean).sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name)),
        bonus_closed: (() => { const c = (d.settings || []).find((x) => x.key === 'bonus_cierre')?.value?.[new Date().getFullYear()]; // igual que runner_view
          return c ? (c[me.id] || { saldo: 0 }) : null; })(),
        closings: (() => { const all = (d.settings || []).find((x) => x.key === 'bonus_cierre')?.value || {}; // igual que runner_view
          const mine = Object.fromEntries(Object.entries(all).filter(([, v]) => v?.[me.id]).map(([y, v]) => [y, v[me.id]])); return Object.keys(mine).length ? mine : null; })(),
        circuits: (d.circuit_podiums || []).filter((c) => c.runner_id === me.id).map(({ runner_id, created_at, ...c }) => c),
        bonus: (() => { // igual que runner_view en la base de datos
          const year = new Date().getFullYear();
          const cfg = (d.settings || []).find((x) => x.key === 'bonus')?.value?.[year] || null;
          const days = (x) => numDays(x.date, x.end_date);
          const { nuevos = [], ...pub } = cfg || {};
          return {
            extra: uniqueCircuits((d.circuit_podiums || []).filter((c) => c.runner_id === me.id && c.year === year && c.status === 'confirmado')).length * (cfg?.circuitExtra ?? 4),
            year, config: cfg ? pub : null, contract: me.contract || null,
            nuevo: me.contract === 'nuevo' || (!me.contract && nuevos.includes(me.id)),
            done: d.results.filter((x) => x.runner_id === me.id && hasResult(x)).map((x) => d.races.find((r) => r.id === x.race_id))
              .filter((r) => r && yearOf(r.date) === year).reduce((n, r) => n + days(r), 0)
              + d.registration_entries.filter((e) => e.runner_id === me.id && (e.self_position || e.self_dnf)).map((e) => d.registrations.find((g) => g.id === e.registration_id))
                .filter((g) => g && !g.suspended && yearOf(g.date) === year).reduce((n, g) => n + days(g), 0),
            planned: d.registration_entries.filter((e) => e.runner_id === me.id && !e.self_position && !e.self_dnf).map((e) => d.registrations.find((g) => g.id === e.registration_id))
              .filter((g) => g && !g.suspended && yearOf(g.date) === year).reduce((n, g) => n + days(g), 0),
            suspended: d.registration_entries.filter((e) => e.runner_id === me.id).map((e) => d.registrations.find((g) => g.id === e.registration_id))
              .filter((g) => g && g.suspended && yearOf(g.date) === year).reduce((n, g) => n + days(g), 0),
          };
        })(),
        registrations: [...d.registrations].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name)).map((g) => ({
          ...g, mine_created: g.created_by === me.id, url_mine: !!g.url && g.url_by === me.id,
          my_result: (() => { const e = d.registration_entries.find((x) => x.registration_id === g.id && x.runner_id === me.id && (x.self_position || x.self_dnf));
            return e ? { position: e.self_position || null, dnf: !!e.self_dnf, podium_type: e.self_podium_type, time_seconds: e.self_time_seconds || null, general_position: e.self_general_position || null } : null; })(),
          entries: d.registration_entries.filter((e) => e.registration_id === g.id).map((e) => {
            const rn = d.runners.find((r) => r.id === e.runner_id);
            return { runner_id: e.runner_id, name: rn?.name, category: e.category, car_cancelled: e.runner_id === me.id && !!e.car_cancelled, paid: !!e.paid_at, paid_amount: e.runner_id === me.id ? (e.paid_amount ?? null) : null,
              paid_on: e.runner_id === me.id && e.paid_at ? String(e.paid_at).slice(0, 10) : null, joined_on: e.runner_id === me.id && e.created_at ? String(e.created_at).slice(0, 10) : null };
          }).sort((a, b) => a.name.localeCompare(b.name)),
        })),
      });
    },
    async runnerReport(code, kind, id, position, category, podiumType, timeSeconds, generalPosition, dnf = false) {
      const me = byCode(code); const d = load();
      const pubKeys = new Set((d.chronicle_posts || []).filter((x) => x.status === 'publicada').map((x) => x.race_key));
      const closed = (() => { if (kind === 'reg') { const g = d.registrations.find((x) => x.id === id), e = d.registration_entries.find((x) => x.registration_id === id && x.runner_id === me.id); return !!(g && e && (e.self_position || e.self_dnf) && pubKeys.has(`${g.date}|${String(g.name).toLowerCase().replace(/\s+/g, ' ').trim()}`)); } const r = d.races.find((x) => x.id === id), x = d.results.find((y) => y.race_id === id && y.runner_id === me.id); return !!(r && x && (x.position || x.dnf) && pubKeys.has(`${r.date}|${String(r.name).toLowerCase().replace(/\s+/g, ' ').trim()}`)); })();
      if (closed) throw new Error('resultado_cerrado');
      if (dnf) { position = null; timeSeconds = null; generalPosition = null; }
      else if (!Number.isInteger(position) || position < 1) throw new Error('puesto_no_valido');
      if (generalPosition != null && (!Number.isInteger(generalPosition) || generalPosition < position || generalPosition > 9999)) throw new Error('puesto_general_no_valido');
      if (timeSeconds != null && (!Number.isInteger(timeSeconds) || timeSeconds < 1 || timeSeconds > 3600000)) throw new Error('tiempo_no_valido');
      const pod = !dnf && position <= 3 ? (podiumType || 'suelta') : null;
      if (kind === 'reg') {
        const e = d.registration_entries.find((x) => x.registration_id === id && x.runner_id === me.id);
        const g = d.registrations.find((x) => x.id === id);
        if (g?.suspended) throw new Error('carrera_suspendida');
        if (!e || !g || g.date > todayISO()) throw new Error('no_es_tuya');
        if (g.end_date > todayISO()) throw new Error('vuelta_en_curso');
        const old = e.self_position;
        Object.assign(e, { self_position: position, self_dnf: !!dnf, self_podium_type: pod, self_time_seconds: timeSeconds || null, self_general_position: generalPosition || null, self_reported_at: new Date().toISOString() });
        if (category) e.category = category;
        logc(me.name, 'resultado', old ? `cambió su resultado: ${old}º → ${position}º en ${g.name}` : `puso su resultado: ${position}º en ${g.name}`);
      } else {
        const r = d.results.find((x) => x.race_id === id && x.runner_id === me.id);
        if (!r) throw new Error('no_es_tuya');
        if (d.races.find((x) => x.id === id)?.end_date > todayISO()) throw new Error('vuelta_en_curso');
        const old = r.position;
        Object.assign(r, { position, dnf: !!dnf, podium_type: pod || 'suelta', time_seconds: timeSeconds || null, general_position: generalPosition || null, self_reported: true });
        if (category) r.category = category;
        logc(me.name, 'resultado', old ? `cambió su resultado: ${old}º → ${position}º en ${d.races.find((x) => x.id === id)?.name}` : `puso su resultado: ${position}º en ${d.races.find((x) => x.id === id)?.name}`);
      }
      d.correction_requests = (d.correction_requests || []).filter((c) => !(c.runner_id === me.id && c.target_id === id && c.status === 'pendiente'));
      // relevos: el resultado se copia a los compañeros del club del equipo (los que no tenían resultado o tenían ese mismo puesto)
      { const t = kind === 'reg' ? d.registrations.find((x) => x.id === id) : d.races.find((x) => x.id === id), key = t && `${t.date}|${normalize(t.name)}`, rel = d.race_relays || [];
        const mates = new Set(rel.filter((x) => x.key === key && x.runner_id === me.id).map((x) => x.member_id).filter(Boolean));
        for (const x of rel.filter((y) => y.key === key && y.member_id === me.id)) { mates.add(x.runner_id); for (const y of rel.filter((z) => z.key === key && z.runner_id === x.runner_id && z.member_id)) mates.add(y.member_id); }
        mates.delete(me.id);
        for (const mid of mates) {
          const m = kind === 'reg' ? d.registration_entries.find((x) => x.registration_id === id && x.runner_id === mid) : d.results.find((x) => x.race_id === id && x.runner_id === mid); if (!m) continue;
          const cur = kind === 'reg' ? m.self_position : m.position, curDnf = kind === 'reg' ? !!m.self_dnf : !!m.dnf;
          if (!((cur == null && !curDnf) || (cur === position && curDnf === !!dnf))) continue;
          if (kind === 'reg') Object.assign(m, { self_position: position, self_dnf: !!dnf, self_podium_type: pod, self_time_seconds: timeSeconds || null, self_general_position: generalPosition || null, self_reported_at: new Date().toISOString() });
          else Object.assign(m, { position, dnf: !!dnf, podium_type: pod || 'suelta', time_seconds: timeSeconds || null, general_position: generalPosition || null, self_reported: true });
        } }
      save();
    },
    async runnerUpdate(code, id, reg) {
      const me = byCode(code); const d = load();
      const g = d.registrations.find((x) => x.id === id);
      if (!g) throw new Error('no_existe');
      const name = String(reg.name || '').replace(/\s+/g, ' ').trim();
      if (name.length < 3) throw new Error('nombre_no_valido');
      if (!reg.date) throw new Error('fecha_no_valida');
      if (d.registrations.some((x) => x.id !== id && x.date === reg.date && x.name.toLowerCase() === name.toLowerCase())) throw new Error('ya_existe');
      moveStages(d, g, fields({ ...reg, name }));
      moveHotel(d, g, { name, date: reg.date });
      Object.assign(g, fields({ ...reg, name, suspended: g.suspended })); logc(me.name, 'update', `cambió la inscripción ${name}`); save();
    },
    async runnerDelete(code, id) {
      const me = byCode(code); const d = load();
      if (!d.registrations.some((x) => x.id === id && x.created_by === me.id)) throw new Error('no_es_tuya');
      if (d.registration_entries.some((e) => e.registration_id === id && e.runner_id !== me.id)) throw new Error('otros_apuntados');
      if (d.registration_entries.some((e) => e.registration_id === id && (e.self_position || e.self_dnf))) throw new Error('con_resultados');
      for (const e of d.registration_entries.filter((x) => x.registration_id === id)) archiveEntry(d, e);
      d.registrations = d.registrations.filter((x) => x.id !== id);
      d.registration_entries = d.registration_entries.filter((e) => e.registration_id !== id); save();
    },
    async runnerUpdateRace(code, id, race) {
      const me = byCode(code); const d = load();
      const r = d.races.find((x) => x.id === id);
      if (!r) throw new Error('no_existe');
      const name = String(race.name || '').replace(/\s+/g, ' ').trim();
      if (name.length < 3 || name.length > 120) throw new Error('nombre_no_valido');
      if (!race.date || race.date < pastLimit() || race.date > todayISO()) throw new Error('fecha_no_valida');
      if (race.end_date && (race.end_date < race.date || numDays(race.date, race.end_date) > 31)) throw new Error('fecha_no_valida');
      if (d.races.some((x) => x.id !== id && x.date === race.date && x.name.toLowerCase() === name.toLowerCase())) throw new Error('ya_existe');
      moveStages(d, r, fields({ ...race, name }));
      Object.assign(r, fields({ ...race, name }));
      logc(me.name, 'update', `cambió la carrera ${name}`); save();
    },
    async runnerDeleteRace(code, id) {
      const me = byCode(code); const d = load();
      const r = d.races.find((x) => x.id === id && x.created_by === me.id);
      if (!r) throw new Error('no_es_tuya');
      if (d.results.some((x) => x.race_id === id && x.runner_id !== me.id)) throw new Error('otros_apuntados');
      if (d.results.some((x) => x.race_id === id)) throw new Error('con_resultados');
      d.races = d.races.filter((x) => x.id !== id);
      d.results = d.results.filter((x) => x.race_id !== id);
      logc(me.name, 'delete', `borró la carrera ${r.name} (${r.date})`); save();
    },
    async setChronicle(runnerId, key, done) {
      requireAdmin(); const d = load(); d.chronicles = (d.chronicles || []).filter((x) => !(x.runner_id === runnerId && x.race_key === key));
      if (done) d.chronicles.push({ runner_id: runnerId, race_key: key, done_at: new Date().toISOString() });
      save();
    },
    async saveGeo(kind, id, geo) { requireAdmin(); const d = load(); const x = (kind === 'reg' ? d.registrations : d.races).find((r) => r.id === id); if (x) { Object.assign(x, { lat: geo.lat, lon: geo.lon, geo_key: geo.geo_key }); save(); } },
    async runnerSetUrl(code, regId, url) {
      const me = byCode(code), d = load(), g = d.registrations.find((x) => x.id === regId);
      if (!g) throw new Error('no_existe');
      const u = cleanWeb(url); if (u === '!') throw new Error('enlace_web_no_valido');
      g.url = u; g.url_by = u ? me.id : null; save();
    },
    async runnerWatchList(code) { const me = byCode(code); return clone((load().runner_watch || []).filter((w) => w.runner_id === me.id).map(({ runner_id, ...w }) => w).sort((a, b) => a.date.localeCompare(b.date))); },
    async runnerWatchSave(code, id, data) {
      const me = byCode(code), d = load(); d.runner_watch = d.runner_watch || [];
      const name = String(data.name || '').replace(/\s+/g, ' ').trim();
      if (name.length < 3 || name.length > 120) throw new Error('nombre_no_valido');
      if (!data.date || data.date < pastLimit()) throw new Error('fecha_no_valida');
      if (data.end_date && data.end_date < data.date) throw new Error('fecha_no_valida');
      if (data.deadline && data.deadline > data.date) throw new Error('plazo_no_valido');
      if (data.url && !/^https?:\/\/\S+$/i.test(String(data.url).trim())) throw new Error('enlace_web_no_valido');
      const price = data.price === '' || data.price == null ? null : Number(data.price);
      if (price != null && !(price >= 0 && price <= 10000)) throw new Error('precio_no_valido');
      const km = parseKm(data.km);
      const row = { name, circuit: String(data.circuit || '').trim().slice(0, 120) || null, date: data.date, end_date: data.end_date && data.end_date !== data.date ? data.end_date : null, place: String(data.place || '').trim() || null, province: String(data.province || '').trim() || null,
        country: String(data.country || '').trim() || null, modality: data.modality || 'Carretera', subtype: data.subtype || null, km, url: String(data.url || '').trim() || null, price, deadline: data.deadline || null,
        notes: String(data.notes || '').trim().slice(0, 500) || null, elevation: parseElev(data.elevation) };
      if (!id) {
        const same = d.runner_watch.find((w) => w.runner_id === me.id && w.date === row.date && normName(w.name) === normName(name));
        if (same) return same.id;
        if (d.runner_watch.filter((w) => w.runner_id === me.id).length >= 60) throw new Error('demasiadas_guardadas');
        const w = { id: uuid(), runner_id: me.id, created_at: new Date().toISOString(), ...row }; d.runner_watch.push(w); publishWatch(d, row, me.id); save(); return w.id;
      }
      const w = d.runner_watch.find((x) => x.id === id && x.runner_id === me.id); if (!w) throw new Error('no_encontrada');
      Object.assign(w, row); publishWatch(d, row, me.id); cleanCandidates(d); save(); return w.id;
    },
    async runnerStreaks(code) {
      byCode(code); const d = load(), today = todayISO(), key = (date, name) => `${date}|${normalize(name)}`, done = new Set((d.chronicles || []).map((c) => c.race_key));
      return d.runners.map((r) => {
        const items = [
          ...d.results.filter((x) => x.runner_id === r.id).map((x) => { const rc = d.races.find((y) => y.id === x.race_id); return rc && { date: rc.end_date || rc.date, complete: !!x.position && done.has(key(rc.date, rc.name)) }; }),
          ...d.registration_entries.filter((e) => e.runner_id === r.id).map((e) => { const g = d.registrations.find((y) => y.id === e.registration_id); return g && (g.end_date || g.date) < today && !g.suspended && { date: g.end_date || g.date, complete: !!e.self_position && done.has(key(g.date, g.name)) }; }),
        ].filter(Boolean);
        return { id: r.id, name: r.name, streak: streakCount(items, today) };
      }).filter((x) => x.streak > 0).sort((a, b) => b.streak - a.streak || a.name.localeCompare(b.name, 'es'));
    },
    async adminPurgeCounts(upto) { requireAdmin(); return purgeCounts(load(), upto); },
    async adminPurge(upto, what) {
      requireAdmin(); const d = load();
      if (!Number.isInteger(upto) || upto < 2000 || upto > 2100 || !Array.isArray(what) || !what.every((x) => ['races', 'regs', 'marks', 'log'].includes(x))) throw new Error('datos_no_validos');
      const n = purgeCounts(d, upto), c = `${upto + 1}-01-01`, old = (x) => (x.end_date || x.date) < c;
      if (what.includes('races')) { const ids = new Set(d.races.filter(old).map((r) => r.id)); d.races = d.races.filter((r) => !ids.has(r.id)); d.results = d.results.filter((r) => !ids.has(r.race_id)); d.circuit_podiums = (d.circuit_podiums || []).filter((x) => x.year > upto); }
      if (what.includes('regs')) { const ids = new Set(d.registrations.filter(old).map((g) => g.id)); d.registrations = d.registrations.filter((g) => !ids.has(g.id)); d.registration_entries = d.registration_entries.filter((e) => !ids.has(e.registration_id));
        d.car_offers = (d.car_offers || []).filter((o) => !ids.has(o.registration_id)); d.car_riders = (d.car_riders || []).filter((o) => !ids.has(o.registration_id)); d.runner_notes = (d.runner_notes || []).filter((o) => !ids.has(o.registration_id)); }
      if (what.includes('marks')) { d.chronicles = (d.chronicles || []).filter((x) => String(x.race_key).slice(0, 10) >= c); d.social_posts = (d.social_posts || []).filter((x) => (String(x.key).match(/\d{4}-\d{2}-\d{2}/)?.[0] || c) >= c); d.correction_requests = (d.correction_requests || []).filter((x) => !(x.race_date && x.race_date < c)); }
      if (what.includes('log')) d.change_log = (d.change_log || []).filter((x) => String(x.at).slice(0, 10) >= c);
      logc('Dirección', 'borrado', `borró datos hasta ${upto} (${what.join(', ')})`);
      save(); return { upto, what, counts: n };
    },
    async runnerCars(code) {
      byCode(code); const d = load(), today = todayISO();
      const ins = (reg, rid) => d.registration_entries.some((e) => e.registration_id === reg && e.runner_id === rid);   // como en la base de datos: si se borra de la carrera, su coche o su plaza desaparecen
      return clone((d.car_offers || []).filter((o) => ins(o.registration_id, o.driver_id) && d.registrations.some((g) => g.id === o.registration_id && (g.end_date || g.date) >= today)).map((o) => ({
        id: o.id, reg: o.registration_id, driver_id: o.driver_id, driver: d.runners.find((r) => r.id === o.driver_id)?.name || '?', seats: o.seats, from: o.from_place || null, depart: o.depart || null, note: o.note || null,
        riders: (d.car_riders || []).filter((x) => x.offer_id === o.id && ins(x.registration_id, x.runner_id)).map((x) => ({ id: x.runner_id, name: d.runners.find((r) => r.id === x.runner_id)?.name || '?' })).sort((a, b) => a.name.localeCompare(b.name, 'es')) })));
    },
    async runnerCarSave(code, reg, seats, from, depart, note) {
      const me = byCode(code), d = load(); d.car_offers = d.car_offers || []; d.car_riders = d.car_riders || [];
      const g = d.registrations.find((x) => x.id === reg);
      if (!d.registration_entries.some((e) => e.registration_id === reg && e.runner_id === me.id)) throw new Error('no_inscrito');
      if (!g || g.suspended || (g.end_date || g.date) < todayISO()) throw new Error('carrera_cerrada');
      if (!Number.isInteger(seats) || seats < 1 || seats > 8) throw new Error('datos_no_validos');
      let o = d.car_offers.find((x) => x.registration_id === reg && x.driver_id === me.id);
      if (o && d.car_riders.filter((x) => x.offer_id === o.id).length > seats) throw new Error('plazas_ocupadas');
      d.car_riders = d.car_riders.filter((x) => !(x.registration_id === reg && x.runner_id === me.id));
      d.registration_entries.find((e) => e.registration_id === reg && e.runner_id === me.id).car_cancelled = false;
      const f = { seats, from_place: String(from || '').trim().slice(0, 60) || null, depart: String(depart || '').trim().slice(0, 30) || null, note: String(note || '').trim().slice(0, 80) || null };
      if (o) Object.assign(o, f); else d.car_offers.push({ id: uuid(), registration_id: reg, driver_id: me.id, created_at: new Date().toISOString(), ...f });
      save();
    },
    async runnerCarDelete(code, reg) {
      withdrawCar(load(), reg, byCode(code).id); save();
    },
    async runnerCarJoin(code, offer) {
      const me = byCode(code), d = load(); d.car_offers = d.car_offers || []; d.car_riders = d.car_riders || [];
      const o = d.car_offers.find((x) => x.id === offer); if (!o) throw new Error('no_existe');
      if (o.driver_id === me.id || d.car_offers.some((x) => x.registration_id === o.registration_id && x.driver_id === me.id)) throw new Error('ya_conduces');
      if (!d.registration_entries.some((e) => e.registration_id === o.registration_id && e.runner_id === me.id)) throw new Error('no_inscrito');
      const g = d.registrations.find((x) => x.id === o.registration_id);
      if (!g || g.suspended || (g.end_date || g.date) < todayISO()) throw new Error('carrera_cerrada');
      if (d.car_riders.filter((x) => x.offer_id === offer && x.runner_id !== me.id).length >= o.seats) throw new Error('coche_lleno');
      d.car_riders = d.car_riders.filter((x) => !(x.registration_id === o.registration_id && x.runner_id === me.id));
      d.registration_entries.find((e) => e.registration_id === o.registration_id && e.runner_id === me.id).car_cancelled = false;
      d.car_riders.push({ offer_id: offer, registration_id: o.registration_id, runner_id: me.id, created_at: new Date().toISOString() });
      save();
    },
    async runnerCarLeave(code, reg) {
      const me = byCode(code), d = load(); d.car_riders = (d.car_riders || []).filter((x) => !(x.registration_id === reg && x.runner_id === me.id)); save();
    },
    async runnerNotes(code) {
      const me = byCode(code), d = load(); d.runner_notes = d.runner_notes || [];
      return Object.fromEntries(d.runner_notes.filter((n) => n.runner_id === me.id).map((n) => [n.registration_id, n.note]));
    },
    async runnerNoteSet(code, regId, note) {
      const me = byCode(code), d = load(); d.runner_notes = d.runner_notes || [];
      const n = String(note || '').trim();
      if (n.length > 1000) throw new Error('nota_demasiado_larga');
      d.runner_notes = d.runner_notes.filter((x) => !(x.runner_id === me.id && x.registration_id === regId));
      if (n) {
        if (!d.registration_entries.some((e) => e.registration_id === regId && e.runner_id === me.id)) throw new Error('no_inscrito');
        d.runner_notes.push({ runner_id: me.id, registration_id: regId, note: n });
      }
      save();
    },
    async runnerWatchDelete(code, id) { const me = byCode(code), d = load(); d.runner_watch = (d.runner_watch || []).filter((w) => !(w.id === id && w.runner_id === me.id)); cleanCandidates(d); save(); },
    async runnerPing(code) { const me = byCode(code); me.last_seen = new Date().toISOString(); save(); },
    async runnerChronicles(code) { const me = byCode(code); return clone((load().chronicles || []).filter((x) => x.runner_id === me.id).map((x) => x.race_key)); },
    async runnerMyShift(code) { return byCode(code).shift_group || null; },
    async runnerMyKit(code) { const r = byCode(code); return { jersey: r.kit_jersey || null, bibs: r.kit_bibs || null, socks: r.kit_socks || null }; },
    async runnerClothing(code) {
      const me = byCode(code), c = clothing(), inc = (i) => clothingIncluded(i, me.contract);
      const cur = (o) => c.lines.some((l) => l.line === o.line && l.campaign === o.campaign);
      const mine = c.orders.filter((o) => o.runner_id === me.id && cur(o));
      const used = new Set(c.orderLines.filter((l) => mine.some((o) => o.id === l.order_id)).map((l) => l.item_id));
      return clone({
        contract: me.contract || null,
        pay: (load().settings || []).find((x) => x.key === 'clothing_pay')?.value || null,
        lines: c.lines.map((l) => ({ ...l, is_open: l.is_open && (!l.deadline || l.deadline >= todayISO()) })),
        items: c.items.filter((i) => i.active || used.has(i.id)).sort((a, b) => a.line.localeCompare(b.line) || a.sort - b.sort)
          .map((i) => ({ id: i.id, line: i.line, name: i.name, ref: i.ref, price: i.price, old_price: i.old_price, sizes: i.sizes, included: inc(i), max_extra: i.max_extra, kit_col: i.kit_col, info: i.info || null, active: i.active })),
        orders: mine.map((o) => ({ line: o.line, campaign: o.campaign, note: o.note, paid: o.paid, updated_at: o.updated_at,
          lines: c.orderLines.filter((l) => l.order_id === o.id).map((l) => ({ item: l.item_id, size: l.size, qty: l.qty, included: l.included, unit_price: l.unit_price })) })),
      });
    },
    async runnerClothingSave(code, line, lines, note, quote) {
      const me = byCode(code), c = clothing(), l = c.lines.find((x) => x.line === line);
      if (!l) throw new Error('datos_no_validos');
      if (!quote || quote.campaign !== l.campaign || quote.contract !== (me.contract || null) || lines.some(({ item }) => {
        const it = c.items.find((i) => i.id === item && i.line === line && i.active);
        return !it || quote.prices?.[item] !== Number(it.price);
      })) throw new Error('catalogo_modificado');
      if (!l.is_open || (l.deadline && l.deadline < todayISO())) throw new Error('pedido_cerrado');
      let o = c.orders.find((x) => x.runner_id === me.id && x.line === line && x.campaign === l.campaign);
      if (o?.paid) throw new Error('pedido_pagado');
      if (!lines.length) { if (o) { c.orders = c.orders.filter((x) => x !== o); c.orderLines = c.orderLines.filter((x) => x.order_id !== o.id); } persistClothing(c); return; }
      const per = new Map();
      for (const x of lines) {
        const it = c.items.find((i) => i.id === x.item);
        if (!it || it.line !== line || !it.active) throw new Error('prenda_no_valida');
        if (!it.sizes.includes(x.size)) throw new Error('talla_no_valida');
        if (!(x.qty >= 1 && x.qty <= 20)) throw new Error('datos_no_validos');
        const p = per.get(it.id) || per.set(it.id, { it, inc: 0, ext: 0 }).get(it.id); p[x.included ? 'inc' : 'ext'] += x.qty;
      }
      for (const { it, inc, ext } of per.values()) { if (inc > clothingIncluded(it, me.contract)) throw new Error('incluidas_de_mas'); if (ext > it.max_extra) throw new Error('demasiadas_unidades'); }
      const now = new Date().toISOString();
      if (o) Object.assign(o, { note: note || null, updated_at: now }); else c.orders.push(o = { id: uuid(), runner_id: me.id, line, campaign: l.campaign, note: note || null, paid: false, paid_on: null, created_at: now, updated_at: now });
      c.orderLines = c.orderLines.filter((x) => x.order_id !== o.id);
      for (const x of lines) { const it = c.items.find((i) => i.id === x.item); c.orderLines.push({ order_id: o.id, item_id: x.item, size: x.size, qty: x.qty, included: !!x.included, unit_price: x.included ? 0 : it.price }); }
      for (const col of ['kit_jersey', 'kit_bibs', 'kit_socks']) {
        const hit = lines.filter((x) => c.items.find((i) => i.id === x.item)?.kit_col === col).sort((a, b) => Number(b.included) - Number(a.included))[0];
        if (hit) me[col] = hit.size;
      }
      persistClothing(c);
    },
    async adminClothing() { requireAdmin(); const c = clothing(); return clone({ lines: c.lines, items: c.items, orders: c.orders, orderLines: c.orderLines }); },
    async saveClothingLine(line, patch) { requireAdmin(); const c = clothing(); Object.assign(c.lines.find((x) => x.line === line), patch); persistClothing(c); },
    async saveClothingItem(row) { requireAdmin(); const c = clothing(); if (row.id) Object.assign(c.items.find((x) => x.id === row.id), row); else c.items.push({ incl_nuevo: 0, incl_renovacion: 0, incl_sin_licencia: 0, max_extra: 10, kit_col: null, active: true, ...row, id: uuid() }); persistClothing(c); },
    async deleteClothingItem(id) { requireAdmin(); const c = clothing(); if (c.orderLines.some((l) => l.item_id === id)) throw new Error('clothing_order_lines_item_id_fkey'); c.items = c.items.filter((x) => x.id !== id); persistClothing(c); },
    async setClothingPaid(id, paid) { requireAdmin(); const c = clothing(); Object.assign(c.orders.find((x) => x.id === id), { paid, paid_on: paid ? todayISO() : null }); persistClothing(c); },
    async deleteClothingOrder(id) { requireAdmin(); const c = clothing(); c.orders = c.orders.filter((x) => x.id !== id); c.orderLines = c.orderLines.filter((x) => x.order_id !== id); persistClothing(c); },
    async runnerSetMyShift(code, group) { const r = byCode(code); if (!r.shift_enabled) throw new Error('no_permitido'); if (group && !/^E[1-5]$/.test(group)) throw new Error('datos_no_validos'); r.shift_group = group || null; save(); },
    async runnerShiftInfo(code) { const r = byCode(code); return { enabled: !!r.shift_enabled, group: r.shift_group || null }; },
    async runnerSocialImpact(code) {
      byCode(code); const d = load(), snaps = d.ig_snapshots || [];
      const periods = snaps.filter((x) => x.kind === 'period' && /^\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(x.key));
      const strip = (o) => { const c = { ...(o || {}) }; for (const k of ['posts', 'gender', 'ages', 'cities', 'countries', 'top_hours', 'note', 'approx']) delete c[k]; return c; };
      const acc = snaps.filter((x) => x.kind === 'account' && x.data?.followers != null).sort((a, b) => b.key.localeCompare(a.key))[0];
      const ig_rows = [...periods.map((x) => ({ kind: 'period', key: x.key, data: strip(x.data) })), ...(acc ? [{ kind: 'account', key: acc.key, data: { followers: acc.data.followers } }] : []),
        ...(snaps.filter((x) => x.kind === 'day').map((x) => ({ kind: 'day', key: x.key, data: { views: x.data?.views, reach: x.data?.reach, interactions: x.data?.interactions, follows: x.data?.follows, views_f: x.data?.views_f, views_nf: x.data?.views_nf } })))];
      return { posted: (d.social_posts || []).map((x) => x.key), ig_rows };
    },
    async runnerChroniclesTeam(code) {
      const me = byCode(code), d = load(), by = new Map();
      for (const x of d.chronicles || []) { const cur = by.get(x.race_key); const nm = d.runners.find((r) => r.id === x.runner_id)?.name || '?'; if (!cur || (x.runner_id === me.id && !cur.mine)) by.set(x.race_key, { key: x.race_key, by: nm, mine: x.runner_id === me.id || !!cur?.mine, at: x.done_at || null, pub: (d.chronicle_posts || []).some((p) => p.race_key === x.race_key && p.status === 'publicada'), pub_at: (d.chronicle_posts || []).filter((p) => p.race_key === x.race_key && p.status === 'publicada').map((p) => p.published_at || p.updated_at || null).filter(Boolean).sort().pop() || null, text: (d.chronicle_posts || []).find((p) => p.race_key === x.race_key && p.status === 'publicada')?.final_text || null, url: (d.chronicle_posts || []).find((p) => p.race_key === x.race_key && p.status === 'publicada' && p.post_url)?.post_url || null }); else if (x.runner_id === me.id) cur.mine = true; }
      return clone([...by.values()]);
    },
    async runnerChronicleSend(code, c) {
      const me = byCode(code), d = load(); d.chronicle_posts = d.chronicle_posts || []; d.chronicle_photos = d.chronicle_photos || [];
      if (!String(c.body || '').trim()) throw new Error('datos_no_validos');
      for (const r of c.results || []) {   // resultados de los compañeros (solo los que aún no tienen el suyo)
        if (r.runner_id === me.id) continue;
        if (!r.dnf && !(r.position >= 1 && r.general >= r.position && r.time >= 1)) throw new Error('datos_no_validos');
        if (c.kind === 'reg') { const e = (d.registration_entries || []).find((x) => x.registration_id === c.id && x.runner_id === r.runner_id); if (e && !e.self_position && !e.self_dnf) Object.assign(e, r.dnf ? { self_dnf: true, self_reported_at: new Date().toISOString() } : { self_position: r.position, self_general_position: r.general, self_time_seconds: r.time, self_podium_type: r.position <= 3 ? 'suelta' : null, self_reported_at: new Date().toISOString() }); }
        else { const x = (d.results || []).find((y) => y.race_id === c.id && y.runner_id === r.runner_id); if (x && !x.position && !x.dnf) Object.assign(x, r.dnf ? { dnf: true, self_reported: true } : { position: r.position, general_position: r.general, time_seconds: r.time, self_reported: true }); }
      }
      let p = d.chronicle_posts.find((x) => x.runner_id === me.id && x.race_key === c.key);
      if (p && p.status !== 'enviada') throw new Error('ya_en_proceso');
      if (p && (p.edits || 0) >= 1) throw new Error('limite_ediciones');
      if (p) { p.edits = (p.edits || 0) + 1; p.edited_at = new Date().toISOString(); p.final_text = null; d.change_log = d.change_log || []; d.change_log.push({ id: 'cl-' + Math.random().toString(36).slice(2, 8), at: new Date().toISOString(), actor: me.name, entity: 'chronicle', entity_id: p.id, action: 'editó', summary: `editó su crónica de ${c.name || p.race_name} (2.ª y última versión): revísala` }); }
      if (!p) { p = { id: 'cp-' + Math.random().toString(36).slice(2, 10), runner_id: me.id, race_key: c.key, race_name: c.name || 'Carrera', race_date: c.date || null, status: 'enviada', final_text: null, admin_notes: null, photos: 0, created_at: new Date().toISOString() }; d.chronicle_posts.push(p); }
      p.body = String(c.body).trim(); p.updated_at = new Date().toISOString();
      if (c.p1 || c.p2) { d.chronicle_photos = d.chronicle_photos.filter((x) => x.post_id !== p.id); [c.p1, c.p2].filter(Boolean).forEach((data, i) => d.chronicle_photos.push({ post_id: p.id, ord: i + 1, data })); }
      p.photos = d.chronicle_photos.filter((x) => x.post_id === p.id).length;
      if (!p.final_text) { p.final_text = demoPolish(p.body); p.ai_state = 'hecho'; }   // en la demo la «corrección» es solo ordenar el texto
      d.chronicles = d.chronicles || []; if (!d.chronicles.some((x) => x.runner_id === me.id && x.race_key === c.key)) d.chronicles.push({ runner_id: me.id, race_key: c.key, done_at: new Date().toISOString() });
      save();
    },
    async runnerRaceGroup(code, kind, id) {
      const me = byCode(code), d = load(), name = (rid) => (d.runners.find((r) => r.id === rid) || {}).name || 'Corredor';
      if (kind === 'reg') return (d.registration_entries || []).filter((e) => e.registration_id === id).map((e) => ({ runner_id: e.runner_id, name: name(e.runner_id), category: e.category || null, position: e.self_position || null, general: e.self_general_position || null, time: e.self_time_seconds || null, dnf: !!e.self_dnf, me: e.runner_id === me.id })).sort((a, b) => (b.me - a.me) || a.name.localeCompare(b.name));
      return (d.results || []).filter((x) => x.race_id === id && x.runner_id).map((x) => ({ runner_id: x.runner_id, name: x.runner_name || name(x.runner_id), category: x.category || null, position: x.position || null, general: x.general_position || null, time: x.time_seconds || null, dnf: !!x.dnf, me: x.runner_id === me.id })).sort((a, b) => (b.me - a.me) || a.name.localeCompare(b.name));
    },
    async runnerPlans(code) {
      const me = byCode(code), d = load(), name = (id) => (d.runners.find((r) => r.id === id) || {}).name;
      const per = (x) => (x.price_pp != null ? x.price_pp : x.price != null ? Math.round((x.price / (1 + (x.shared || []).length)) * 100) / 100 : null);
      const own = (d.race_plan || []).filter((x) => x.runner_id === me.id).map(({ runner_id, ...r }) => ({ ...r, shared: (r.shared || []).map((id) => ({ id, name: name(id) })) }));
      const tagged = (d.race_plan || []).filter((x) => x.hotel && (x.shared || []).includes(me.id)).map((x) => ({ key: x.key, name: x.name, date: x.date, rescheduled_from: x.rescheduled_from, hotel: true, hotel_name: x.hotel_name, hotel_town: x.hotel_town || null, booked_on: x.booked_on, check_in: x.check_in, check_out: x.check_out,
        rooms: x.rooms, price: per(x), platform: x.platform, free_cancel: x.free_cancel, cancel_until: x.cancel_until, shared_by: { id: x.runner_id, name: name(x.runner_id) } }));
      return [...own, ...tagged].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    },
    async runnerLodgingTeam(code) {
      const me = byCode(code), d = load(), today = new Date().toISOString().slice(0, 10), name = (id) => (d.runners.find((r) => r.id === id) || {}).name;
      return (d.race_plan || []).filter((x) => x.hotel && x.runner_id !== me.id && !(x.shared || []).includes(me.id) && (x.date || today) >= today).map((x) => ({ key: x.key, runner_id: x.runner_id, name: name(x.runner_id), with: (x.shared || []).map(name).sort(),
        hotel_name: x.hotel_name, hotel_town: x.hotel_town || null, check_in: x.check_in, check_out: x.check_out, rooms: x.rooms, price: x.price_pp != null ? x.price_pp : x.price != null ? Math.round((x.price / (1 + (x.shared || []).length)) * 100) / 100 : null, platform: x.platform, free_cancel: x.free_cancel, cancel_until: x.cancel_until }));
    },
    async runnerPlanShare(code, key, ids, pricePp) {
      const me = byCode(code), d = load(), x = (d.race_plan || []).find((q) => q.runner_id === me.id && q.key === key && q.hotel); if (!x) throw new Error('sin_hotel');
      const ok2 = [...new Set((ids || []).filter((id) => id !== me.id && d.runners.some((r) => r.id === id)))]; if (ok2.length > 8) throw new Error('demasiados');
      x.shared = ok2; x.price_pp = pricePp ?? null; save();
    },
    async runnerPlanUnshare(code, owner, key) { const me = byCode(code), x = (load().race_plan || []).find((q) => q.runner_id === owner && q.key === key); if (x) { x.shared = (x.shared || []).filter((id) => id !== me.id); save(); } },
    async runnerPlanSave(code, p) {
      const me = byCode(code), d = load(); d.race_plan = d.race_plan || [];
      const old = d.race_plan.find((x) => x.runner_id === me.id && x.key === p.key);
      d.race_plan = d.race_plan.filter((x) => !(x.runner_id === me.id && x.key === p.key));
      if (p.priority && ![1, 2, 3].includes(+p.priority)) throw new Error('datos_no_validos');
      if (p.hotel && p.check_in && p.check_out && p.check_out < p.check_in) throw new Error('datos_no_validos');
      if (p.priority || p.hotel || (p.notes || '').trim()) d.race_plan.push({ runner_id: me.id, key: p.key, name: p.name, date: p.date || null, priority: p.priority ? +p.priority : null, hotel: !!p.hotel,
        hotel_name: p.hotel ? p.hotel_name || null : null, hotel_town: p.hotel ? p.hotel_town || null : null, booking_ref: p.hotel ? (p.booking_ref || '').trim() || null : null, booked_on: p.hotel ? p.booked_on || null : null, check_in: p.hotel ? p.check_in || null : null, check_out: p.hotel ? p.check_out || null : null,
        rooms: p.hotel ? p.rooms || null : null, price: p.hotel ? p.price ?? null : null, platform: p.hotel ? p.platform || null : null, free_cancel: p.hotel ? !!p.free_cancel : null,
        cancel_until: p.hotel && p.free_cancel ? p.cancel_until || null : null, notes: (p.notes || '').trim() || null, shared: p.hotel ? old?.shared || [] : [], price_pp: p.hotel ? old?.price_pp ?? null : null });
      save();
    },
    async runnerChroPosts(code) { const me = byCode(code); return (load().chronicle_posts || []).filter((x) => x.runner_id === me.id).map((x) => ({ key: x.race_key, name: x.race_name, body: x.body, status: x.status, photos: x.photos, final: ['lista', 'publicada'].includes(x.status) ? (x.final_text || null) : null, pub_at: x.published_at || null, edits: x.edits || 0 })); },
    async listChroPosts() { requireAdmin(); return clone((load().chronicle_posts || []).map((x) => ({ post_url: null, ...x })).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))); },
    async getChroPhotos(id) { requireAdmin(); return clone((load().chronicle_photos || []).filter((x) => x.post_id === id).sort((a, b) => a.ord - b.ord)); },
    async updateChroPost(id, patch) {
      requireAdmin(); const d = load(), p = (d.chronicle_posts || []).find((x) => x.id === id);
      const was = p?.status; if (p) Object.assign(p, patch, { updated_at: new Date().toISOString() }); if (p && patch.status === 'publicada' && was !== 'publicada') p.published_at = new Date().toISOString(); else if (p && patch.status && patch.status !== 'publicada') p.published_at = null; save();
      // publicada: si la inscripción ya se disputó y todos tienen resultado, pasa sola a Carreras hechas (como en la base de datos)
      if (p && patch.status === 'publicada' && was !== 'publicada') {
        const g = d.registrations.find((x) => !x.suspended && `${x.date}|${String(x.name).toLowerCase().replace(/\s+/g, ' ').trim()}` === p.race_key);
        const ents = g ? d.registration_entries.filter((e) => e.registration_id === g.id) : [];
        if (g && (g.end_date || g.date) < todayISO() && ents.length && ents.every((e) => e.self_position || e.self_dnf)) { try { await this.promoteRegistration(g.id); } catch { /* sigue la regla de los 7 días */ } }
      }
    },
    async collectChroAi() { requireAdmin(); return 0; },
    async retryChroAi(id) { requireAdmin(); const p = (load().chronicle_posts || []).find((x) => x.id === id); if (p) { p.final_text = demoPolish(p.body) + (p.admin_notes ? ' ' + demoPolish(p.admin_notes) : ''); p.ai_state = 'hecho'; save(); } },
    async deleteChroPhotos(id) { requireAdmin(); const d = load(); d.chronicle_photos = (d.chronicle_photos || []).filter((x) => x.post_id !== id); const p = (d.chronicle_posts || []).find((x) => x.id === id); if (p) p.photos = 0; save(); },
    async runnerSetChronicle(code, key, done) {
      const me = byCode(code), d = load(); d.chronicles = (d.chronicles || []).filter((x) => (done ? !(x.runner_id === me.id && x.race_key === key) : x.race_key !== key));   // deshacer = pendiente para todos
      if (done) d.chronicles.push({ runner_id: me.id, race_key: key, done_at: new Date().toISOString() });
      save();
    },
    async runnerTeam(code) {
      byCode(code); const d = load();
      return clone({
        runners: d.runners.map((r) => ({ id: r.id, name: r.name })).sort((a, b) => a.name.localeCompare(b.name)),
        races: d.races.map((r) => ({ id: r.id, name: r.name, date: r.date, end_date: r.end_date || null, place: r.place, province: r.province,
          country: r.country, modality: r.modality, stages: r.stages || null, stage_info: r.stage_info || null, race_type: r.race_type || 'suelta', circuit: r.circuit || null, subtype: r.subtype || null, km: r.km ?? null, elevation: r.elevation ?? null, price: r.price ?? null, lat: r.lat ?? null, lon: r.lon ?? null, geo_key: r.geo_key ?? null,
          results: d.results.filter((x) => x.race_id === r.id).map((x) => ({ runner_id: x.runner_id, runner_name: x.runner_name,
            category: x.category, position: x.position, podium_type: x.podium_type, stage_positions: x.stage_positions || demoStagePositions(d, r, x.runner_id), time_seconds: x.time_seconds || null, general_position: x.general_position || null })) })),
      });
    },
    async runnerTeamMoves(code) {
      byCode(code); const d = load(), nm = Object.fromEntries(d.runners.map((r) => [r.id, r.name]));
      return clone(d.registration_entries.filter((e) => e.created_at).map((e) => { const g = d.registrations.find((x) => x.id === e.registration_id); return g && !g.suspended ? { runner_id: e.runner_id, name: nm[e.runner_id], race_id: g.id, race: g.name, date: g.date, modality: g.modality, subtype: g.subtype || null, province: g.province || null, at: e.created_at } : null; })
        .filter(Boolean).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 60));
    },
    async runnerCreate(code, reg, category) {
      const me = byCode(code); const d = load();
      const name = String(reg.name || '').replace(/\s+/g, ' ').trim();
      if (name.length < 3 || name.length > 120) throw new Error('nombre_no_valido');
      if (!reg.date || reg.date < pastLimit()) throw new Error('fecha_no_valida');
      if (reg.end_date && reg.end_date < reg.date) throw new Error('fecha_no_valida');
      const race = reg.date < todayISO() && d.races.find((x) => x.date === reg.date && normName(x.name) === normName(name));
      if (race) { // ya está en resultados: se le añade a esa
        if (!d.results.some((x) => x.race_id === race.id && x.runner_id === me.id)) d.results.push({ id: uuid(), race_id: race.id, runner_id: me.id, runner_name: me.name, category: category || null, position: null, podium_type: 'suelta' });
        save(); return race.id;
      }
      let g = d.registrations.find((x) => x.date === reg.date && normName(x.name) === normName(name));
      if (!g) {
        g = { id: uuid(), created_at: new Date().toISOString(), created_by: me.id, ...fields({ ...reg, name }) };
        if (g.url) g.url_by = me.id;
        d.registrations.push(g);
      }
      if (reg.url && cleanWeb(reg.url) !== '!' && !g.url) { g.url = cleanWeb(reg.url); g.url_by = me.id; }
      if (g.elevation == null && parseElev(reg.elevation)) g.elevation = parseElev(reg.elevation);
      if (g.price == null && parsePrice(reg.price) != null) g.price = parsePrice(reg.price);
      const existing = d.registration_entries.find((e) => e.registration_id === g.id && e.runner_id === me.id);
      if (existing) existing.category = category || null;
      else d.registration_entries.push({ ...restoreEntry(d, g.id, me.id), registration_id: g.id, runner_id: me.id, category: category || null, created_at: new Date().toISOString() });
      g.candidate = false;
      if (g.created_by === me.id) logc(me.name, 'insert', `creó la inscripción ${g.name} (${g.date})`);
      save(); return g.id;
    },
    async runnerJoin(code, regId, category) {
      const me = byCode(code); openReg(regId); const d = load();
      const prev = d.registration_entries.find((e) => e.registration_id === regId && e.runner_id === me.id); // como la base de datos: solo cambia la categoría
      d.registration_entries = d.registration_entries.filter((e) => !(e.registration_id === regId && e.runner_id === me.id));
      d.registration_entries.push({ ...(prev || { created_at: new Date().toISOString(), ...restoreEntry(d, regId, me.id) }), registration_id: regId, runner_id: me.id, category: category || null });
      const gj = d.registrations.find((x) => x.id === regId); if (gj) gj.candidate = false;
      save();
    },
    async runnerSetPaid(code, regId, paid, amount, date) {
      const me = byCode(code); const d = load();
      const e = d.registration_entries.find((x) => x.registration_id === regId && x.runner_id === me.id);
      if (!e) throw new Error('no_inscrito');
      if (amount != null && (!(amount >= 0) || amount > 10000)) throw new Error('importe_no_valido');
      if (paid) { e.paid_at = date ? `${date}T12:00:00.000Z` : (e.paid_at || new Date().toISOString()); e.paid_amount = amount ?? null; } else { e.paid_at = null; e.paid_amount = null; }
      save();
    },
    async runnerJoinRace(code, raceId, category) {
      const me = byCode(code); const d = load();
      const race = d.races.find((x) => x.id === raceId);
      if (!race || (race.end_date || race.date) > todayISO() || race.date < pastLimit()) throw new Error('inscripcion_cerrada');
      if (!d.results.some((x) => x.race_id === raceId && x.runner_id === me.id)) {
        d.results.push({ id: uuid(), race_id: raceId, runner_id: me.id, runner_name: me.name, category: category || null, position: null, podium_type: 'suelta' });
        logc(me.name, 'la_hizo', `se añadió a ${race.name} (la hizo)`);
      }
      save();
    },
    async runnerSetStages(code, kind, id, stages) {
      const me = byCode(code), d = load(), t = kind === 'reg' ? d.registrations.find((x) => x.id === id) : d.races.find((x) => x.id === id);
      if (!t) throw new Error('no_existe');
      if (kind === 'race' && !(d.results || []).some((x) => x.race_id === id && x.runner_id === me.id)) throw new Error('no_es_tuya');
      applyStages(d, t, stages, kind === 'race'); save();
    },
    async runnerSetStageResult(code, kind, id, stage, position, general, time) {
      const me = byCode(code), d = load(), t = kind === 'reg' ? d.registrations.find((x) => x.id === id) : d.races.find((x) => x.id === id);
      if (!t) throw new Error('no_existe');
      const mine = kind === 'reg' ? (d.registration_entries || []).some((e) => e.registration_id === id && e.runner_id === me.id) : (d.results || []).some((x) => x.race_id === id && x.runner_id === me.id);
      if (!mine) throw new Error('no_es_tuya');
      const st = t.stage_info?.[stage - 1];
      if (!st) throw new Error('datos_no_validos');
      if (st.date > todayISO()) throw new Error('etapa_futura');
      if (position != null && general != null && general < position) throw new Error('puesto_general_no_valido');
      if ((position != null && (position < 1 || position > 9999)) || (general != null && (general < 1 || general > 9999)) || (time != null && (time < 1 || time > 86400))) throw new Error('datos_no_validos');
      const key = `${t.date}|${normalize(t.name)}`; d.stage_results = (d.stage_results || []).filter((x) => !(x.key === key && x.runner_id === me.id && x.stage === stage));
      if (position != null || general != null || time != null) d.stage_results.push({ key, runner_id: me.id, stage, position: position ?? null, general: general ?? null, time: time ?? null });
      save();
    },
    async runnerStageResults(code) {
      const me = byCode(code), d = load(); return (d.stage_results || []).filter((x) => x.runner_id === me.id).map((x) => ({ key: x.key, stage: x.stage, position: x.position, general: x.general ?? null, time: x.time }));
    },
    async runnerSetPair(code, kind, id, partner, partnerId = null) {
      const me = byCode(code), d = load(), t = kind === 'reg' ? d.registrations.find((x) => x.id === id) : d.races.find((x) => x.id === id);
      if (!t) throw new Error('no_existe');
      const mine = kind === 'reg' ? (d.registration_entries || []).some((e) => e.registration_id === id && e.runner_id === me.id) : (d.results || []).some((x) => x.race_id === id && x.runner_id === me.id);
      if (!mine) throw new Error('no_es_tuya');
      let p = String(partner || '').trim().slice(0, 60);
      if (partnerId) { const o = d.runners.find((x) => x.id === partnerId); if (!o || o.id === me.id) throw new Error('datos_no_validos'); p = o.name; }
      const key = `${t.date}|${normalize(t.name)}`; d.race_pairs = (d.race_pairs || []).filter((x) => !(x.key === key && x.runner_id === me.id));
      if (p) d.race_pairs.push({ key, runner_id: me.id, partner: p, partner_id: partnerId || null, status: null });
      save();
    },
    async runnerSetRelay(code, kind, id, members) {
      const me = byCode(code), d = load(), t = kind === 'reg' ? d.registrations.find((x) => x.id === id) : d.races.find((x) => x.id === id);
      if (!t) throw new Error('no_existe');
      const mine = kind === 'reg' ? (d.registration_entries || []).some((e) => e.registration_id === id && e.runner_id === me.id) : (d.results || []).some((x) => x.race_id === id && x.runner_id === me.id);
      if (!mine) throw new Error('no_es_tuya');
      if (!Array.isArray(members) || members.length > 40) throw new Error('datos_no_validos');
      const key = `${t.date}|${normalize(t.name)}`; d.race_relays = (d.race_relays || []).filter((x) => !(x.key === key && x.runner_id === me.id));
      for (const m of members) {
        let name = String(m?.name || '').trim().slice(0, 60); const mid = m?.id || null;
        if (mid) { const o = d.runners.find((x) => x.id === mid); if (!o || o.id === me.id) continue; name = o.name; }
        if (name && !d.race_relays.some((x) => x.key === key && x.runner_id === me.id && x.member === name)) d.race_relays.push({ key, runner_id: me.id, member: name, member_id: mid });
      }
      save();
    },
    async runnerRelays(code) {
      const me = byCode(code), d = load(), all = d.race_relays || [], seen = new Set();
      return all.filter((x) => x.runner_id === me.id || x.member_id === me.id).flatMap((x) => {
        const k = `${x.key}#${x.runner_id}`; if (seen.has(k)) return []; seen.add(k);
        return [{ key: x.key, owner_id: x.runner_id, owner: d.runners.find((r) => r.id === x.runner_id)?.name || '', mine: x.runner_id === me.id,
          members: all.filter((y) => y.key === x.key && y.runner_id === x.runner_id).sort((p, q) => p.member.localeCompare(q.member, 'es')).map((y) => ({ name: y.member, id: y.member_id || null })) }];
      });
    },
    async adminSetStageResult(key, runnerId, stage, position, general, time) {
      if (position != null && general != null && general < position) throw new Error('puesto_general_no_valido');
      requireAdmin(); const d = load(); d.stage_results = (d.stage_results || []).filter((x) => !(x.key === key && x.runner_id === runnerId && x.stage === stage));
      if (position != null || general != null || time != null) d.stage_results.push({ key, runner_id: runnerId, stage, position, general, time });
      save();
    },
    async adminStageData() {
      requireAdmin(); const d = load();
      return { results: (d.stage_results || []).map((x) => ({ race_key: x.key, runner_id: x.runner_id, stage: x.stage, position: x.position, general_position: x.general ?? null, time_seconds: x.time })), pairs: (d.race_pairs || []).map((x) => ({ race_key: x.key, runner_id: x.runner_id, partner: x.partner })) };
    },
    async runnerPairs(code) { const me = byCode(code), d = load(); return (d.race_pairs || []).filter((x) => x.runner_id === me.id).map((x) => ({ key: x.key, partner: x.partner, partner_id: x.partner_id || null, status: x.status || null })); },
    async runnerPairInvites(code) {
      const me = byCode(code), d = load(), ps = d.race_pairs || [];
      return ps.filter((x) => x.partner_id === me.id && !x.status && !ps.some((m) => m.key === x.key && m.runner_id === me.id && m.status === 'confirmada'))
        .map((x) => ({ key: x.key, from_id: x.runner_id, from_name: d.runners.find((r) => r.id === x.runner_id)?.name || '', stages: (d.stage_results || []).filter((s) => s.key === x.key && s.runner_id === x.runner_id).length }));
    },
    async runnerAnswerPair(code, key, from, accept) {
      const me = byCode(code), d = load(), ps = d.race_pairs || (d.race_pairs = []), inv = ps.find((x) => x.key === key && x.runner_id === from && x.partner_id === me.id);
      if (!inv) throw new Error('no_existe');
      if (!accept) { inv.status = 'rechazada'; save(); return; }
      inv.status = 'confirmada';
      const o = d.runners.find((r) => r.id === from), mine = ps.find((x) => x.key === key && x.runner_id === me.id);
      if (mine) Object.assign(mine, { partner: o?.name || '', partner_id: from, status: 'confirmada' }); else ps.push({ key, runner_id: me.id, partner: o?.name || '', partner_id: from, status: 'confirmada' });
      d.stage_results = d.stage_results || [];
      for (const s of d.stage_results.filter((x) => x.key === key && x.runner_id === from)) if (!d.stage_results.some((x) => x.key === key && x.runner_id === me.id && x.stage === s.stage)) d.stage_results.push({ ...s, runner_id: me.id });
      save();
    },
    async adminSetStages(kind, id, stages) {
      requireAdmin(); const d = load(), t = kind === 'reg' ? d.registrations.find((x) => x.id === id) : d.races.find((x) => x.id === id);
      if (!t) throw new Error('no_existe'); applyStages(d, t, stages, kind === 'race'); save();
    },
    async runnerSetDetails(code, id, subtype, km) {
      byCode(code); const g = load().registrations.find((x) => x.id === id);
      if (!g) throw new Error('no_existe');
      Object.assign(g, detailFields({ modality: g.modality, subtype, km })); save();
    },
    async runnerSetType(code, id, type, circuit) {
      byCode(code); const g = load().registrations.find((x) => x.id === id);
      if (!g) throw new Error('no_existe');
      Object.assign(g, typeFields({ race_type: type, circuit })); save();
    },
    async runnerProposeCircuit(code, circuit, year, position, scope) {
      const me = byCode(code); const d = load(); d.circuit_podiums = d.circuit_podiums || [];
      const name = String(circuit || '').replace(/\s+/g, ' ').trim();
      if (name.length < 3) throw new Error('nombre_no_valido');
      if (![1, 2, 3].includes(position)) throw new Error('puesto_no_valido');
      if (d.circuit_podiums.some((c) => c.runner_id === me.id && c.year === year && circuitKey(c.circuit) === circuitKey(name))) throw new Error('ya_existe');
      const row = { id: uuid(), runner_id: me.id, year, circuit: name, position, scope: scope || 'categoria', status: 'pendiente', by_runner: true, created_at: new Date().toISOString() };
      d.circuit_podiums.push(row); save(); return row.id;
    },
    async runnerCancelCircuit(code, id) {
      const me = byCode(code); const d = load();
      if (!(d.circuit_podiums || []).some((c) => c.id === id && c.runner_id === me.id && c.status === 'pendiente')) throw new Error('no_es_tuya');
      d.circuit_podiums = d.circuit_podiums.filter((c) => c.id !== id); save();
    },
    async runnerLeave(code, regId) {
      const me = byCode(code); const g = openReg(regId); const d = load();
      if (g.date < todayISO() && d.registration_entries.some((e) => e.registration_id === regId && e.runner_id === me.id && (e.self_position || e.self_dnf))) throw new Error('inscripcion_cerrada');
      const entry = d.registration_entries.find((e) => e.registration_id === regId && e.runner_id === me.id);
      if (!entry) return;
      archiveEntry(d, entry);
      d.registration_entries = d.registration_entries.filter((e) => e !== entry);
      (d.change_log ||= []).push({ id: uuid(), at: new Date().toISOString(), actor: me.name, entity: 'registration', entity_id: regId, action: 'baja', summary: `se borró de ${g.name} (${g.date})` });
      save();
    },
  };
}
