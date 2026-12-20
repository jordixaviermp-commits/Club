// Piezas comunes de las pantallas: formato (fechas, euros, km), etiquetas de modalidad y casillas de carrera.
// Son funciones que devuelven texto o HTML a partir de sus argumentos y del estado S: no cargan datos ni tocan el DOM.
import { CATEGORIES, CIRCUIT_SCOPES, SUBTYPES, kmText, resKeyOf, daysTo, DEFAULT_COUNTRY, normalize, cleanName, elevText, todayISO, formatDate, formatRange, numDays } from './logic.js';
import { store, S, esc, icon, ico } from './core.js';

export const opt = (value, label, sel) => `<option value="${esc(value)}"${value === sel ? ' selected' : ''}>${esc(label)}</option>`;

/** Clase de color de una modalidad: «m-carretera», «m-btt»… (colores en css/app.css). */
export const modClass = (m) => 'm-' + normalize(m || 'Otra').replace(/[^a-z]/g, '');

/** Clase de color de una disciplina (modalidad + formato): «d-btt-xco». */
export const slug = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const discClass = (m, sub) => `d-${slug(m)}-${slug(sub) || 'sin'}`;

export const discLabel = (m, sub) => (!sub ? (SUBTYPES[m] ? `${m} · sin formato` : m) : sub === 'Otra' ? `${m} · Otra` : sub);

export const modText = (x) => [x.modality, x.subtype].filter(Boolean).join(' · ');

/** Etiqueta del tipo de carrera (campeonato o circuito). */
export const typeTag = (x) => {
  const chips = [];
  if (x.race_type === 'campeonato') chips.push(`<span class="tag t-champ">${ico('trophy', 't-i')}Campeonato</span>`);
  else if (x.race_type === 'circuito') chips.push(`<span class="tag t-circ">${ico('link', 't-i')}${esc(x.circuit || 'Circuito')}</span>`);
  return chips.length ? `<p class="type-line">${chips.join('')}</p>` : '';
};

/** Campos «Disciplina» (según la modalidad: obligatoria en BTT y Carretera) y «Distancia» de los formularios. `attr` = data-f (dirección) o data-rf (corredor). */
/** Sección numerada de un formulario (cabecera de color con icono) para que se encuentre cada cosa de un vistazo. */
/** Sección plegable de un formulario: título con su resumen a la derecha; se abre al tocar (y recuerda si estaba abierta). */
export const fsecD = (key, n, icon, title, preview, body, color, openDefault = false, mark = null) => `<details class="fsec fsec-d" style="--sc:${color}" data-open-key="${key}"${(S.open?.[key] ?? openDefault) ? ' open' : ''}><summary class="fsec-h"><span class="fsec-n">${n}</span>${ico(icon)}<span class="fsec-tx"><span class="fsec-t">${title}</span><span class="fsec-p">${preview ? esc(preview) : ''}</span></span>${mark !== null ? `<span class="fsec-mk ${mark}" data-mk>${mark === 'ok' ? '✓' : mark === 'todo' ? 'Falta' : ''}</span>` : ''}${ico('chevd', 'fsec-chev')}</summary><div class="fsec-b">${body}</div></details>`;

export const fsec = (n, icon, title, body, color = '#1f6fd1') => `<section class="fsec" style="--sc:${color}"><h3 class="fsec-h"><span class="fsec-n">${n}</span>${ico(icon)}<span>${title}</span></h3><div class="fsec-b">${body}</div></section>`;

export const scopeLabel = (id) => (CIRCUIT_SCOPES.find((x) => x.id === id) || CIRCUIT_SCOPES[0]).label.toLowerCase();

export const catSelect = (attrs, sel, emptyLabel = 'Sin categoría') =>
  `<select ${attrs}>${opt('', emptyLabel, sel || '')}${CATEGORIES.map((c) => opt(c, c, sel)).join('')}</select>`;

export const byName = (a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });

export const runnerById = (id) => S.data?.runners.find((r) => r.id === id);

/** Fecha de una carrera: un día, o «sáb 12 – lun 14 jun 2027 · 3 días» si es por etapas. */
export const when = (x) => x.end_date && x.end_date > x.date ? `${formatRange(x.date, x.end_date)} · ${numDays(x.date, x.end_date)} días` : formatDate(x.date);

export const place = (x) => [...new Set([x.place, x.province, x.country && x.country !== DEFAULT_COUNTRY ? x.country : ''].filter(Boolean))].join(' · ');

export const MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export const raceDays = (x) => (x.end_date && x.end_date > x.date ? numDays(x.date, x.end_date) : 0);

/** Cajita con el día y el mes (color de la disciplina); con ✓ verde si participas o estás inscrito. */
export const raceTile = (x, { mine = false } = {}) => { const dt = new Date(`${x.date}T12:00:00Z`), n = raceDays(x);
  return `<span class="rc-date ${modClass(x.modality)}${mine ? ' mine' : ''}" aria-hidden="true"><b>${dt.getUTCDate()}</b><i>${MES3[dt.getUTCMonth()]}</i>${n ? `<small>${n} días</small>` : ''}${mine ? `<em class="rc-tick">${ico('check')}</em>` : ''}</span>${mine ? '<span class="sr-only">Participas. </span>' : ''}`; };

export const raceSub = (x) => { const wd = new Date(`${x.date}T12:00:00Z`).toLocaleDateString('es-ES', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');
  return `${raceDays(x) ? when(x) : wd}${place(x) ? ' · ' + place(x) : ''}`; };

/** Disciplina (en su color), km, desnivel y precio: lo que falte se omite. */
export const raceMeta = (x) => [`<span class="rc-dis">${esc(x.modality === 'Otra' ? 'Carrera' : x.modality)}${x.subtype && x.subtype !== 'Otra' ? ' · ' + esc(x.subtype) : ''}</span>`,
  x.km ? `${ico('ruler')}${esc(kmText(x.km))}` : '', x.elevation ? `${ico('mountain')}${esc(elevText(x.elevation))}` : '',
  x.price !== null && x.price !== undefined && x.price !== '' ? (Number(x.price) === 0 ? 'Gratis' : esc(euros(x.price))) : ''].filter(Boolean).map((y) => `<span class="rc-mi">${y}</span>`).join(' ');/** Cuenta atrás con color: rojo hasta 7 días, ámbar hasta 30. Solo para carreras que aún no se han corrido. */

export const raceCd = (x, today = todayISO()) => { if (x.suspended || (x.end_date || x.date) < today) return '';
  if (x.date <= today && x.end_date > x.date) return '<span class="rc-cd now">En curso</span>';
  const n = daysTo(x.date);
  return `<span class="rc-cd${n <= 2 ? ' now' : n <= 7 ? ' soon' : ''}">${n <= 0 ? 'hoy' : n === 1 ? 'mañana' : n < 100 ? `en ${n} d` : `en ${Math.round(n / 30)} m`}</span>`; };

/** Cabecera de una casilla de carrera (se usa en todas las listas). */
/** Nombres con una palabra muy larga (MEGATAMPANADA): se achican un punto en vez de partirse a mitad de palabra. */
export const nameFit = (n) => { const m = Math.max(0, ...String(n).split(/[\s\-–/]+/).map((w) => w.length)); return m >= 16 ? ' xlong' : m >= 11 ? ' long' : ''; };

/** Casilla de carrera plegable (la misma de Carreras): cabecera con fecha, nombre, datos y cuenta atrás; al tocar se despliega `body`. */
export function raceFold(x, { key, mine = false, side = '', body = '', today, open = false, id = '', cls = '', noPast = false } = {}) {
  const t = today || S.runnerData?.today || todayISO(), isOpen = open || !!S.open?.[key];
  return `<details class="card race rcard ${(x.end_date || x.date) < t && !noPast ? 'past-reg ' : ''}${modClass(x.modality)}${cls ? ' ' + cls : ''}"${id ? ` id="${id}"` : ''} data-open-key="${esc(key)}"${isOpen ? ' open' : ''}>
      <summary class="rc-sum">${raceTile(x, { mine })}
        <span class="rc-main"><b class="rc-name${nameFit(x.name)}">${esc(x.name)}</b><span class="rc-sub">${esc(raceSub(x))}</span><span class="rc-meta">${raceMeta(x)}</span></span>
        <span class="rc-side">${raceCd(x, t)}${side}</span><span class="rc-chev" aria-hidden="true">${ico('chevd')}</span>
      </summary>
      <div class="rc-body">${body}</div>
    </details>`;
}

export const MOD_ICON = { Carretera: '🚴', BTT: '⛰️', Gravel: '🪨', Ciclocross: '🌲', Pista: '🏟️', Otra: '🏁' };

/** «Mis carreras»: sus carreras con resultados por temporada y las apuntadas pendientes de resultado. */
export const dayMon = (iso) => (iso ? `${Number(iso.slice(8, 10))} ${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][Number(iso.slice(5, 7)) - 1]}` : '');

/** El día siguiente (ISO): para que la segunda fecha de un par abra el calendario en el mes de la primera. */
export const nextDayISO = (iso, n = 1) => { const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

/** Cosas pendientes de la dirección. */
/** Días desde una fecha guardada (null si nunca). */
export const daysSince = (key) => { const v = store.get(key); const t = v ? Date.parse(v) : NaN; return Number.isFinite(t) ? Math.max(0, Math.floor((Date.now() - t) / 864e5)) : null; };

export const agoText = (d) => (d === null ? 'nunca desde este móvil' : d === 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`);

/** Clave estable de una carrera para la marca de «publicada» (no cambia al pasar de inscripción a resultados). */
export const postKey = (g) => `${g.date}|${normalize(g.name)}`;

/** Clave de la publicación de resultados (el aviso previo y los resultados son dos publicaciones distintas). */
export const resKey = resKeyOf;

/** Iniciales con un color propio por nombre (siempre el mismo). */
export function avatar(name, cls = '') {
  const n = cleanName(name) || '?';
  const ini = n.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  let h = 0; for (const ch of n) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `<span class="av ${cls}" style="--h:${h}" aria-hidden="true">${esc(ini)}</span>`;
}

export const medal = (p) => ['', '🥇', '🥈', '🥉'][p] || '';

export const pctOf = (n, d) => (d ? Math.round((n / d) * 100) : 0);

export const bar = (pct, cls = '') => `<span class="rs-bar ${cls}"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></span>`;

export const speedText = (n) => `${(Math.round(n * 10) / 10).toLocaleString('es-ES')} km/h`;

export const perDayText = (n) => `${(Math.round(n * 10) / 10).toLocaleString('es-ES')} km/día`;

export const ratioX = (n) => `${(n < 1 ? Math.round(n * 100) / 100 : Math.round(n * 10) / 10).toLocaleString('es-ES')}×`;

export const kmShort = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace('.', ',')}k` : `${Math.round(n)}`);

export const euros = (n) => `${Number(n || 0).toLocaleString('es-ES')}\u00a0€`;

export const dateEs = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });

export const msgBtn = (kind, ref = '', label = 'Recordar por WhatsApp') => `<a class="btn small wa" href="#/mensajes/${kind}${ref ? '/' + ref : ''}">${ico('msg')}${label}</a>`;
