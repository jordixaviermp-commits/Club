// Planificar ruta: interfaz. Las reglas están en logic.js; el tiempo viene de Open-Meteo y el mapa de OpenStreetMap.
import * as R from './logic.js';
import { buildCard } from './card.js';
import { buildCheatSheet } from './chuleta.js';

const main = document.getElementById('main');
const dialog = document.getElementById('dialog');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { /* sin almacenamiento */ } },
};
const K_REC = 'ruta-recientes', K_LAST = 'ruta-ultima';

// ---------- Formatos ----------
const nf1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const km = (m) => nf1.format(m / 1000);
const int = (x) => Math.round(x).toLocaleString('es-ES');
const hm = (ms) => new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const dur = (ms) => { const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const dayName = (ms) => new Date(ms).toLocaleDateString('es-ES', { weekday: 'long' }).replace(/^./, (c) => c.toUpperCase());
const dayShort = (ms) => new Date(ms).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '');
const pct = (g) => `${nf1.format(g * 100)} %`;
const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
const compass = (d) => COMPASS[Math.round(d / 22.5) % 16];
const KIND = { cara: 'De cara', lateral: 'Lateral', favor: 'A favor', poco: 'Poco viento' };
const localInput = (ms) => { const d = new Date(ms); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const defaultStart = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d.getTime(); };
// «ruta/?fecha=AAAA-MM-DD»: desde una carrera de la app del club, la salida empieza ese día a las 9:00 (se puede cambiar)
const paramStart = () => { const f = new URLSearchParams(location.search).get('fecha'); if (!/^\d{4}-\d{2}-\d{2}$/.test(f || '')) return null; const t = new Date(f + 'T09:00:00').getTime(); return t > Date.now() - 3600000 ? t : null; };
const startOfDay = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };

let toastTimer;
function toast(msg, error = false) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = `toast show${error ? ' error' : ''}`;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = 'toast'; }, 3500);
}

const WP_TYPES = [
  ['avit', '🍌', 'Avituallamiento', 'Food'], ['oficial', '🏁', 'Avituallamiento oficial', 'Food'],
  ['agua', '💧', 'Agua', 'Drinking Water'], ['inicio', '⛰️', 'Inicio de puerto', 'Summit'],
  ['fin', '🚩', 'Fin de puerto', 'Summit'], ['peligro', '⚠️', 'Zona peligrosa', 'Danger Area'],
  ['bajada', '↘️', 'Bajada técnica', 'Danger Area'], ['cruce', '🔀', 'Cruce o desvío', 'Navaid, Blue'],
  ['bar', '☕', 'Bar o tienda', 'Restaurant'], ['reagrupa', '👥', 'Reagrupamiento', 'Flag, Blue'],
  ['foto', '📷', 'Foto o mirador', 'Scenic Area'], ['auxilio', '➕', 'Primeros auxilios', 'Medical Facility'],
  ['otro', '📍', 'Otro', 'Flag, Blue'],
];
const wpType = (id) => WP_TYPES.find((t) => t[0] === id) || WP_TYPES[WP_TYPES.length - 1];

// ---------- Estado ----------
const SVG = { up: 'M12 16V4M7 9l5-5 5 5M4 20h16', hist: 'M12 7v5l3 2M3 12a9 9 0 1 0 3-6.7M3 4v5h5', bolt: 'M13 2L4 14h7l-1 8 9-12h-7z' };
const svg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${SVG[k]}"/></svg>`;
const S = {
  id: null, name: '', raw: null, reversed: false, track: null, climbs: [], samples: [], tl: null, etas: [], along: null,
  surf: null, sLoading: false, sErr: '', sProg: '',
  eleSrc: 'file', dem: null, demLoading: false, demErr: '', fountains: null, fLoading: false, fErr: '',
  climbSel: null,
  start: paramStart() || defaultStart(), stage: 'setup', range: null, climbView: 'medianas', profColor: 'subidas',
  pace: { mode: 'speed', kmh: 27, pFlat: 200, pClimb: 220, rider: 72, bike: 8, terrain: 'road', stopsPH: 0 },
  wx: null, wxKey: '', wxErr: '', wxLoading: false,
  view: 'completa', mode: 'viento', arrowsKm: 4, wps: [], addingWp: false,
  feeding: false, gph: 90, every: 30, feedOnMap: true, feedMode: 'smart', custom: null,
  cnames: {}, // nombres de puertos puestos a mano, por la posición de la cima
  fuel: null, // avituallamiento de la ruta: bidones, rellenos, lo que se lleva y las tomas (null = por defecto)
  exp: { wps: true, climbs: false, tomas: false, times: false, fuentes: true, walls: true }, walls: [], wallsWhy: '', cursorD: null,
  charts: ['viento', 'temp', 'lluvia', 'humedad', 'uv'], bgProfile: true, tCursor: null,
  profAxis: 'km', showFont: true, showKm: false, zoomOn: false, zoomW: 5, zoomLock: null,
  mapFood: true, mapWps: true, mapClimbs: true, mapArrows: true, windAnim: false, open: {}, cb: (() => { try { return localStorage.getItem('ruta-daltonismo') === '1'; } catch { return false; } })(),
};
let meMarker = null;
let map = null, mapLayer = null, arrowLayer = null, kmLayer = null, cursorMarker = null, fitted = false;

function saveLast() {
  if (!S.id) return;
  store.set(K_LAST, { id: S.id, start: S.start, pace: S.pace, eleSrc: S.eleSrc, stage: S.stage, range: S.range, climbView: S.climbView, profColor: S.profColor, reversed: S.reversed, wps: S.wps,
    gph: S.gph, every: S.every, feeding: S.feeding, view: S.view, mode: S.mode, charts: S.charts, bgProfile: S.bgProfile, profAxis: S.profAxis, showFont: S.showFont, showKm: S.showKm, feedOnMap: S.feedOnMap, zoomOn: S.zoomOn, zoomW: S.zoomW, mapFood: S.mapFood, mapWps: S.mapWps, mapClimbs: S.mapClimbs, mapArrows: S.mapArrows, windAnim: S.windAnim, open: S.open, feedMode: S.feedMode, fuel: S.fuel, cnames: S.cnames });
}
function saveRecent(id, name, pts, dem = null) {
  let list = store.get(K_REC, []).filter((r) => r.id !== id);
  list.unshift({ id, name, pts, dem, at: Date.now() });
  list = list.slice(0, 8);
  while (list.length && !store.set(K_REC, list)) list.pop(); // si no cabe, se van quitando las más antiguas
}

// ---------- Cálculos ----------
function build() {
  S.cmp = null; // la comparación guardada apunta a subidas y distancias de la ruta anterior
  const useDem = S.eleSrc === 'dem' && S.dem && S.dem.length === S.raw.length;
  const src = S.raw.map(([lat, lon, ele], i) => ({ lat, lon, ele: useDem ? S.dem[i] : ele }));
  const pts = S.reversed ? src.reverse() : src;
  S.full = R.buildTrack(pts);
  // «planificar solo un tramo»: se queda con los puntos entre los dos tiradores del perfil
  if (S.range) {
    const [a, b] = S.range;
    const part = S.full.points.filter((p) => p.d >= a && p.d <= b).map((p) => ({ lat: p.lat, lon: p.lon, ele: p.ele }));
    if (part.length > 1) S.track = R.buildTrack(part); else { S.range = null; S.track = S.full; }
  } else S.track = S.full;
  S.climbs = R.findClimbs(S.track.points);
  S.wallsWhy = R.wallsUnavailable(S.track, S.eleSrc);
  S.walls = S.wallsWhy ? [] : R.findWalls(S.track.points);
  S.samples = R.samplePoints(S.track.points);
  retime();
}
const paceOpts = () => {
  const p = S.pace;
  return p.mode === 'power'
    ? { mode: 'power', pFlat: p.pFlat, pClimb: p.pClimb, rider: p.rider, bike: p.bike, terrain: p.terrain, stopsPerHour: p.stopsPH }
    : { mode: 'speed', flatKmh: p.kmh, terrain: p.terrain, stopsPerHour: p.stopsPH };
};
const paceText = () => (S.pace.mode === 'power' ? `${S.pace.pFlat} W en llano, ${S.pace.pClimb} W en subidas, ${S.pace.rider + S.pace.bike} kg` : `${nf1.format(S.pace.kmh).replace(/,0$/, '')} km/h de media`);
function etasFor(start) { return S.samples.map((s) => start + R.timeAt(S.track.points, S.tl.t, s.d)); }
function retime() {
  S.tl = R.timeline(S.track.points, paceOpts());
  S.etas = etasFor(S.start);
  // la previsión solo vale si es de estos mismos puntos (al elegir un tramo o invertir el sentido cambian)
  S.along = S.wx && S.wxKey === wxKeyNow() ? R.weatherAlong(S.samples, S.etas, S.wx) : null;
}
const wxKeyNow = () => `${S.samples.map((q) => `${q.lat.toFixed(3)},${q.lon.toFixed(3)}`).join(';')}|${startOfDay(S.start)}`;
const at = (d) => S.start + R.timeAt(S.track.points, S.tl.t, d);
const wxAt = (d) => {
  if (!S.along) return null;
  let best = S.along[0];
  for (const w of S.along) if (Math.abs(w.d - d) < Math.abs(best.d - d)) best = w;
  return best;
};

async function fetchWeather() {
  const from = startOfDay(S.start), to = startOfDay(S.start) + 86400000 + S.tl.total;
  const key = wxKeyNow();
  if (key === S.wxKey && S.wx) return;
  if (from - Date.now() > 15 * 86400000) {
    S.wx = null; S.wxKey = ''; S.wxErr = 'La previsión llega hasta 16 días: vuelve a mirarlo más cerca de la fecha.'; S.along = null;
    return update();
  }
  S.wxLoading = true; S.wxErr = ''; update();
  try {
    const res = await fetch(`${R.forecastUrl(S.samples, from, to)}&daily=sunrise,sunset`);
    const json = await res.json();
    if (!res.ok || json.error) throw new Error(json.reason || `Error ${res.status}`);
    S.wx = json; S.wxKey = key;
  } catch (e) {
    S.wx = null; S.wxErr = `No se ha podido cargar la previsión (${e.message}). Revisa la conexión.`;
  }
  S.wxLoading = false;
  retime(); update();
  // si mientras cargaba se cambió el día, la hora o el tramo, esta previsión ya no vale: se pide la que toca
  if (!S.wxErr && key !== wxKeyNow()) fetchWeather();
}

/** Altitud del modelo del terreno para el track (Open-Meteo, de 100 en 100 puntos). */
async function fetchDem() {
  if (S.demLoading) return;
  S.demLoading = true; S.demErr = ''; update();
  try {
    let d = 0;
    const pts = S.raw.map(([lat, lon], i) => { if (i) d += R.haversine(S.raw[i - 1][0], S.raw[i - 1][1], lat, lon); return { lat, lon, d }; });
    const samples = R.demSamples(pts);
    const elevs = [];
    let waited = false;
    for (const url of R.demUrls(samples)) {
      let res = await fetch(url), j = await res.json().catch(() => ({}));
      // pasado el límite por minuto de Open-Meteo: se espera un minuto y se reintenta una sola vez
      if (!waited && R.isMinuteLimit(res.status, j.reason)) {
        waited = true; S.demWait = true; update();
        await new Promise((ok) => setTimeout(ok, 61000));
        S.demWait = false; update();
        res = await fetch(url); j = await res.json().catch(() => ({}));
      }
      if (!res.ok || !Array.isArray(j.elevation)) throw new Error(j.reason || `Error ${res.status}`);
      elevs.push(...j.elevation);
    }
    S.dem = R.applyDem(pts, samples, elevs).map((e) => Math.round(e * 10) / 10);
    saveRecent(S.id, S.name, S.raw, S.dem);
  } catch (e) {
    S.demErr = `No se ha podido cargar la altitud del terreno (${e.message}).`;
    if (S.track?.hasEle) S.eleSrc = 'file';
  }
  S.demLoading = false; S.demWait = false;
  build(); update(); fetchWeather();
}

// ---------- Consultas a OpenStreetMap (Overpass) ----------
// Servidores públicos de Overpass, por orden. Si uno falla o está ocupado se prueba el siguiente.
const OVERPASS = [
  ['principal', 'https://overpass-api.de/api/interpreter'],
  ['private.coffee', 'https://overpass.private.coffee/api/interpreter'],
  ['mail.ru', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'],
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/**
 * Hace la consulta probando los servidores por orden (con un reintento tras unos segundos si dicen que
 * están ocupados). Devuelve { json } o { error } con lo que ha dicho cada servidor, para enseñarlo tal cual.
 */
async function overpass(query, timeoutMs = 75000) {
  const body = `data=${encodeURIComponent(query)}`, why = [];
  for (const [name, url] of OVERPASS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs);
      let r;
      try {
        const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body, signal: ctl.signal });
        r = R.readOverpass(res.status, await res.text());
      } catch (e) {
        r = { error: e.name === 'AbortError' ? 'no ha contestado a tiempo' : 'no se ha podido conectar (sin cobertura o bloqueado)', retry: false };
      } finally { clearTimeout(timer); }
      if (r.json) return { json: r.json };
      if (attempt === 0 && r.retry) { await sleep(4000); continue; }
      why.push(`${name}: ${r.error}`);
      break;
    }
  }
  return { error: why.join('; ') };
}

/** Fuentes de agua de OpenStreetMap a menos de 500 m (se guardan por ruta; «Buscar las más recientes» las vuelve a pedir). */
const K_FONT = 'ruta-osm3'; // fuentes y, en la misma consulta, collados, picos y poblaciones (puertos y perfil)
store.del('ruta-fuentes'); store.del('ruta-osm2'); // cachés anteriores: sin ciudades ni habitantes
async function fetchFountains(force = false) {
  if (S.fLoading || !S.full) return;
  const cache = store.get(K_FONT, {});
  if (!force && cache[S.id]) { S.fountains = cache[S.id]; return; }
  S.fLoading = true; S.fErr = ''; renderFountains();
  const { json, error } = await overpass(R.fountainsQuery(S.full.points));
  S.fLoading = false;
  if (!json) { S.fErr = `No se han podido buscar las fuentes en OpenStreetMap. ${error}.`; return renderFountains(); }
  // solo se guarda lo que sirve (agua a ≤ 600 m y nombres a ≤ 1,2 km del track, con las etiquetas justas): así no se llena el móvil
  const elements = R.trimOsm(json.elements || [], S.full.points);
  S.fountains = { at: Date.now(), elements };
  const all = { ...cache, [S.id]: S.fountains };
  const keys = Object.keys(all);
  while (keys.length > 10) delete all[keys.shift()];
  while (keys.length && !store.set(K_FONT, all)) delete all[keys.shift()];
  update();
}
/** Firme de la ruta (carretera, pista, sendero) desde OpenStreetMap, por trozos de ~30 km; se guarda por ruta y sentido. */
const K_SURF = 'ruta-superficie';
const surfKey = () => `${S.id}|${S.reversed ? 'r' : 'n'}`;
async function fetchSurface(force = false) {
  if (S.sLoading || !S.full) return;
  const cache = store.get(K_SURF, {});
  if (!force && cache[surfKey()]) { S.surf = cache[surfKey()]; return update(); }
  const key = surfKey(), P = S.full.points, chunks = R.surfaceChunks(P);
  S.sLoading = true; S.sErr = ''; S.surf = { at: Date.now(), segs: [] };
  const failed = []; let lastErr = '';
  for (let k = 0; k < chunks.length; k++) {
    if (key !== surfKey()) { S.sLoading = false; return; } // se ha cambiado de ruta o de sentido
    S.sProg = `Buscando en OpenStreetMap qué es carretera, pista o sendero (unos 30 a 45 segundos por cada 30 km). Van ${k + 1} de ${chunks.length} trozo${chunks.length > 1 ? 's' : ''} de unos ${Math.round((chunks[0][1] - chunks[0][0]) / 1000)} km.`;
    surfStatus();
    const [d0, d1] = chunks[k];
    if (k) await sleep(1500); // sin prisa entre trozos: los servidores públicos limitan las consultas seguidas
    const { json, error } = await overpass(R.surfaceQuery(P, d0, d1));
    if (!json) {
      // ese trozo queda «sin datos», pero se sigue con los demás
      S.surf.segs.push({ d0, d1, cls: '' });
      failed.push(`km ${Math.round(d0 / 1000)}-${Math.round(d1 / 1000)}`); lastErr = error;
    } else S.surf.segs.push(...R.matchSurface(P, json.elements || [], d0, d1));
    if (S.mode === 'superficie' || k === chunks.length - 1) update();
  }
  S.sLoading = false; S.sProg = '';
  if (failed.length) {
    S.sErr = `No se ha podido saber la superficie ${failed.length === chunks.length ? 'de ninguna parte de la ruta' : `de ${failed.join(', ')}`}. ${lastErr}.`;
    return update(); // no se guarda: al reintentar se vuelve a pedir
  }
  const all = { ...cache, [key]: S.surf }, keys = Object.keys(all);
  while (keys.length > 10) delete all[keys.shift()];
  store.set(K_SURF, all);
  update();
}
/** Tramos de firme en las distancias del track que se planifica (por si es solo un tramo). */
function surfSegs() {
  if (!S.surf) return [];
  const off = S.range ? S.range[0] : 0, len = S.track.distance;
  return S.surf.segs.map((g) => ({ d0: Math.max(0, g.d0 - off), d1: Math.min(len, g.d1 - off), cls: g.cls })).filter((g) => g.d1 > g.d0);
}
const SURF = { carretera: 'Carretera', pista: 'Pista', sendero: 'Sendero', '': 'Sin datos' };
const SURF_COL = { std: { carretera: '#4b5563', pista: '#b5651d', sendero: '#2e7d32', '': '#c7cdd3' }, cb: { carretera: '#4b5563', pista: '#e69f00', sendero: '#56b4e9', '': '#c7cdd3' } };
const surfColor = (c) => (S.cb ? SURF_COL.cb : SURF_COL.std)[c];
function surfStatus() { const el = document.getElementById('surfstatus'); if (el) el.innerHTML = S.sProg ? `<em>${esc(S.sProg)}</em>` : S.sErr ? `<span class="bad">${esc(S.sErr)}</span> <button class="linkbtn" data-act="surf-reload">Reintentar</button>` : ''; }

/** Nombre de una subida: el tuyo si lo has puesto, si no el de OpenStreetMap (collado, pico o pueblo), o ''. */
let NAMES = { key: null, list: [] };
function climbName(c) {
  const manual = R.manualName(S.cnames, S.track.points, c);
  if (manual) return manual;
  if (!S.fountains) return '';
  if (NAMES.key !== S.climbs || NAMES.at !== S.fountains.at) NAMES = { key: S.climbs, at: S.fountains.at, list: R.climbNames(S.fountains.elements, S.track.points, S.climbs) };
  return NAMES.list[S.climbs.indexOf(c)]?.name || '';
}

const fountains = () => (S.fountains ? R.parseFountains({ elements: S.fountains.elements }, S.track.points) : []);
/** Poblaciones por las que pasa la ruta (de la misma consulta de OpenStreetMap), por orden de importancia. */
let TOWNS = { key: null, at: null, list: [] };
function towns() {
  if (!S.fountains) return [];
  if (TOWNS.key !== S.track || TOWNS.at !== S.fountains.at) TOWNS = { key: S.track, at: S.fountains.at, list: R.townsAlong(S.fountains.elements, S.track.points) };
  return TOWNS.list;
}

/** Salida y puesta del sol del día de salida (en el primer punto), si la previsión las trae. */
function sunTimes(startMs = S.start) {
  const first = Array.isArray(S.wx) ? S.wx[0] : S.wx;
  const d = first?.daily;
  if (!d) return null;
  const i = d.time.findIndex((t) => t * 1000 <= startMs && startMs < t * 1000 + 86400000);
  return i < 0 ? null : { rise: d.sunrise[i] * 1000, set: d.sunset[i] * 1000 };
}
const darkMinutes = (start, end) => { const s = sunTimes(start); return s ? Math.max(0, s.rise - start) / 60000 + Math.max(0, end - s.set) / 60000 : 0; };

// ---------- Mejor hora de salida ----------
const BEST = { open: false, sel: null };
/** Salidas posibles del día (cada 15 min, con previsión para toda la ruta): la de menos viento de cara y lluvia, con luz. */
function bestOfDay(day) {
  const first = Array.isArray(S.wx) ? S.wx[0] : S.wx;
  const last = first?.hourly?.time?.length ? first.hourly.time[first.hourly.time.length - 1] * 1000 : 0;
  let best = null;
  for (let st = Math.max(day, Math.ceil(Date.now() / 900000) * 900000); st < day + 86400000; st += 900000) {
    if (st + S.tl.total > last) break;
    const wx = R.weatherAlong(S.samples, etasFor(st), S.wx);
    const score = R.departureScore(wx, darkMinutes(st, st + S.tl.total));
    if (!best || score < best.score) best = { st, score, w: wx[0] };
  }
  return best;
}
// ---------- Mejor día de los próximos 7 ----------
// Una sola petición ligera (12 puntos, 8 días, pocas variables) por ruta; se guarda 45 min y se vuelve a calcular sola si cambia el ritmo.
const WEEK = { json: null, samples: null, at: 0, key: '', loading: false, err: '', memo: null };
const weekKey = () => { const p0 = S.track.points[0]; return `${p0.lat.toFixed(3)},${p0.lon.toFixed(3)}|${Math.round(S.track.distance / 100)}|${new Date().toDateString()}`; };
async function fetchWeek() {
  if (WEEK.loading || !S.track) return;
  const key = weekKey();
  if (WEEK.json && WEEK.key === key && Date.now() - WEEK.at < 45 * 60000) return;
  WEEK.loading = true; WEEK.err = ''; if (BEST.open && dialog.open) renderBest();
  try {
    const samples = R.samplePoints(S.track.points, { max: 12, minStep: 3000 });
    const res = await fetch(R.weekUrl(samples, startOfDay(Date.now()), 8)), json = await res.json();
    if (!res.ok || json.error) throw new Error(json.reason || `Error ${res.status}`);
    Object.assign(WEEK, { json, samples, at: Date.now(), key, memo: null }); // la clave de cuando se pidió, no la de la ruta de ahora
  } catch (e) { WEEK.err = `No se ha podido cargar la previsión de los próximos días (${e.message}).`; }
  WEEK.loading = false; if (BEST.open && dialog.open) renderBest();
}
function weekDays() {
  if (!WEEK.json) return null;
  const k = `${Math.round(S.tl.total / 60000)}|${WEEK.at}`;
  if (WEEK.memo?.k !== k) {
    const P = S.track.points, offsets = WEEK.samples.map((q) => R.timeAt(P, S.tl.t, q.d));
    const base = new Date(); base.setHours(0, 0, 0, 0);
    const days = [...Array(8)].map((_, i) => { const d = new Date(base); d.setDate(d.getDate() + i); return d.getTime(); });
    WEEK.memo = { k, days: R.bestDays(WEEK.json, WEEK.samples, offsets, S.tl.total, days, { step: 3600000 }) };
  }
  return WEEK.memo.days;
}
function weekHtml() {
  let inner;
  if (WEEK.err) inner = `<p class="warn">${esc(WEEK.err)} <button class="linkbtn" data-act="week-retry">Reintentar</button></p>`;
  else if (WEEK.loading || !WEEK.json) inner = '<p class="hint">Mirando los próximos días…</p>';
  else {
    const days = weekDays();
    const cand = days.map((d, i) => ({ d, i })).filter((x) => !x.d.none && x.i <= 4);
    const bestI = cand.length ? cand.reduce((b, x) => (x.d.score < b.d.score ? x : b)).i : -1;
    const label = (d, i) => (i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : dayShort(d.day));
    inner = `<div class="weekstrip">${days.map((d, i) => (d.none
      ? `<div class="daycard none"><b>${label(d, i)}</b><small>sin salida posible</small></div>`
      : `<button class="daycard${i === bestI ? ' best' : ''}${startOfDay(S.start) === d.day ? ' cur' : ''}" data-act="best-apply" data-st="${d.st}">
        <b>${label(d, i)}</b>${i === bestI ? '<em>★ Mejor día</em>' : ''}<span class="ic">${R.weatherLabel(d.code)[0] || '☀️'}</span>
        <span class="hr">Salir a las ${hm(d.st)}</span><small>${int(d.tmin)}–${int(d.tmax)} °C</small>
        <small>${d.headShare >= 0.1 ? `de cara ${int(d.headShare * 100)} %` : 'sin viento de cara'} · hasta ${int(d.maxWind)} km/h</small>
        <small>${d.rain >= 10 ? `lluvia ${int(d.rain)} %` : 'sin lluvia'}</small>${d.darkMin > 15 ? `<small class="bad">⚠ ${int(d.darkMin)} min de noche</small>` : ''}<small class="muted">${d.reliability}</small></button>`)).join('')}</div>
      <p class="hint">Cada día, con la mejor hora de salida con luz (menos viento de cara, lluvia, frío y calor). Pasados 3 o 4 días, la previsión es solo orientativa.</p>`;
  }
  return `<div class="weekbox"><b>Próximos días</b>${inner}</div>`;
}
function openBest() { BEST.open = true; BEST.sel = null; renderBest(); if (!dialog.open) dialog.showModal(); fetchWeek(); }
function renderBest() {
  const day = startOfDay(S.start), today = startOfDay(Date.now());
  const label = day === today ? 'Hoy' : day === today + 86400000 ? 'Mañana' : dayShort(day);
  let body;
  if (S.wxErr) body = `<p class="warn">${esc(S.wxErr)}</p>`;
  else if (!S.wx || S.wxLoading) body = '<p class="hint">Cargando la previsión…</p>';
  else {
    const best = bestOfDay(day);
    const first = Array.isArray(S.wx) ? S.wx[0] : S.wx, h = first.hourly;
    const hourAt = (k, ms) => R.interpHourly(h.time, h[k], ms);
    const sel = BEST.sel ?? best?.st ?? null;
    body = `${best ? `<div class="tip">Para toda la salida, con luz, menos viento y menos lluvia: <b>a las ${hm(best.st)}</b>, ${int(best.w.temp)} °C y viento de ${int(best.w.wind)} km/h al salir.
        <br><button class="btn small" data-act="best-apply" data-st="${best.st}">Salir a las ${hm(best.st)}</button></div>`
      : '<p class="warn">Ese día ya no da tiempo a hacer la ruta con la previsión disponible.</p>'}
      ${sel !== null ? `<p class="readout"><b>${hm(sel)}</b>: ${int(hourAt('temperature_2m', sel))} °C, viento ${int(hourAt('wind_speed_10m', sel))} km/h (rachas ${int(hourAt('wind_gusts_10m', sel))} km/h), lluvia ${int(hourAt('precipitation_probability', sel) ?? 0)} %</p>` : ''}
      ${dayChart(day, h, sel)}
      ${sel !== null ? `<button class="btn primary block" data-act="best-apply" data-st="${sel}">Salir a las ${hm(sel)}</button>` : ''}
      <div class="legend"><span><i style="background:#e8711a"></i>Temperatura (°C, eje izquierdo)</span><span><i style="background:var(--accent)"></i>Viento (km/h, eje derecho)</span><span><i style="background:#9cc7ef"></i>Lluvia (probabilidad)</span><span><i style="background:#f5c518"></i>Luz del día</span></div>
      <p class="hint">Toca la gráfica para elegir otra hora.</p>`;
  }
  dialog.innerHTML = `<div class="dlg best"><h3>Mejor hora de salida <button class="linkbtn" data-act="best-close" aria-label="Cerrar">✕</button></h3>
    ${weekHtml()}<div class="daynav"><button class="btn small" data-act="best-day" data-n="-1" ${day <= today ? 'disabled' : ''} aria-label="Día anterior">‹</button><b>${label}</b>
      <button class="btn small" data-act="best-day" data-n="1" ${day >= today + 14 * 86400000 ? 'disabled' : ''} aria-label="Día siguiente">›</button></div>${body}</div>`;
}
const DW = 340, DH = 180, DP = { l: 30, r: 30, t: 16, b: 22 };
function dayChart(day, h, sel) {
  const xs = (ms) => DP.l + ((ms - day) / 86400000) * (DW - DP.l - DP.r);
  const idx = h.time.map((t, i) => [t * 1000, i]).filter(([ms]) => ms >= day && ms <= day + 86400000);
  if (!idx.length) return '';
  const temps = idx.map(([, i]) => h.temperature_2m[i]), winds = idx.map(([, i]) => h.wind_speed_10m[i]);
  const tLo = Math.floor(Math.min(...temps) / 5) * 5, tHi = Math.ceil((Math.max(...temps) + 0.1) / 5) * 5;
  const wHi = Math.max(10, Math.ceil(Math.max(...winds) / 10) * 10);
  const yT = (v) => DP.t + (1 - (v - tLo) / (tHi - tLo || 1)) * (DH - DP.t - DP.b);
  const yW = (v) => DP.t + (1 - v / wHi) * (DH - DP.t - DP.b);
  const base = DH - DP.b;
  const bars = idx.map(([ms, i]) => { const p = h.precipitation_probability?.[i] ?? 0; const hgt = (p / 100) * (base - DP.t) * 0.45; return p ? `<rect x="${xs(ms) - 3}" y="${base - hgt}" width="6" height="${hgt}" fill="#9cc7ef"/>` : ''; }).join('');
  const sun = sunTimes(day + 12 * 3600000);
  const light = sun ? `<rect x="${xs(sun.rise)}" y="${DP.t - 8}" width="${xs(sun.set) - xs(sun.rise)}" height="4" fill="#f5c518"/>` : '';
  const line = (vals, y, color) => `<polyline points="${idx.map(([ms], k) => `${xs(ms).toFixed(1)},${y(vals[k]).toFixed(1)}`).join(' ')}" fill="none" stroke="${color}" stroke-width="2"/>`;
  const ticks = [0, 6, 12, 18].map((hh) => `<text x="${xs(day + hh * 3600000)}" y="${DH - 6}" text-anchor="middle">${String(hh).padStart(2, '0')}:00</text><line x1="${xs(day + hh * 3600000)}" x2="${xs(day + hh * 3600000)}" y1="${DP.t}" y2="${base}" stroke="var(--line)"/>`).join('');
  const lt = [tLo, (tLo + tHi) / 2, tHi].map((v) => `<text x="${DP.l - 4}" y="${yT(v) + 3}" text-anchor="end" style="fill:#e8711a">${int(v)}°</text>`).join('');
  const rt = [0, wHi / 2, wHi].map((v) => `<text x="${DW - DP.r + 4}" y="${yW(v) + 3}" style="fill:var(--accent)">${int(v)}</text>`).join('');
  const cur = sel !== null && sel >= day && sel <= day + 86400000 ? `<line x1="${xs(sel)}" x2="${xs(sel)}" y1="${DP.t - 8}" y2="${base}" stroke="var(--text)" stroke-dasharray="4 3"/>` : '';
  return `<svg class="daychart" id="daychart" data-day="${day}" viewBox="0 0 ${DW} ${DH}" role="img" aria-label="Tiempo del día">${ticks}${light}${bars}${line(temps, yT, '#e8711a')}${line(winds, yW, 'var(--accent)')}${lt}${rt}${cur}</svg>`;
}
function dayPick(ev) {
  const svg = ev.target.closest('#daychart'), r = svg.getBoundingClientRect(), day = +svg.dataset.day;
  const fx = ((ev.clientX - r.left) / r.width) * DW;
  const ms = day + Math.max(0, Math.min(1, (fx - DP.l) / (DW - DP.l - DP.r))) * 86400000;
  BEST.sel = Math.min(day + 86400000 - 900000, Math.round(ms / 900000) * 900000);
  renderBest();
}

// ---------- Inicio ----------
function renderHome() {
  document.body.classList.remove('has-bar');
  windAnimStop();
  document.getElementById('change').hidden = true;
  if (map) { map.remove(); map = null; }
  const last = store.get(K_LAST, null);
  const rec = store.get(K_REC, []);
  const lastRoute = last && rec.find((r) => r.id === last.id);
  main.innerHTML = `
    <p class="intro">Sube el track, di cuándo sales y mira el viento, el tiempo y las subidas a la hora a la que pasas por cada sitio.</p>
    <div class="step"><b>1</b><h2>Track</h2></div>
    ${lastRoute ? `<div class="resume">¿Sigues con <b>${esc(lastRoute.name)}</b> donde lo dejaste?
      <div class="row"><button class="btn" data-act="resume">Seguir</button><button class="linkbtn" data-act="forget">No</button></div></div>` : ''}
    <button class="pick" data-act="file"><span class="ic">${svg('up')}</span><span><b>Archivo</b><span>Sube el archivo .gpx o .fit de la ruta que quieres planificar.</span></span></button>
    <input type="file" id="file" accept=".gpx,.fit,application/gpx+xml,application/octet-stream" hidden>
    <button class="pick" data-act="recent"><span class="ic">${svg('hist')}</span><span><b>Recientes</b><span>Las rutas que ya has planificado en este móvil u ordenador, para repetirlas.</span></span></button>
    <p>¿Sin track a mano? <button class="linkbtn" data-act="example">Probar con una ruta de ejemplo</button></p>
    ${installRow()}
    ${foot()}`;
}
// ---------- Instalar como app propia ----------
const APP_URL = () => `${location.origin}${location.pathname.replace(/[^/]*$/, '')}`;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let INSTALL_EVT = null;
const installRow = () => (isStandalone() ? '' : `<div class="installrow"><span>📲</span><span><b>Instala Roadbook en el móvil</b><small>Como una app más, sin pasar por la app del club.</small></span><button class="btn small" data-act="install">Instalar</button></div>`);
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); INSTALL_EVT = e; });
window.addEventListener('appinstalled', () => { INSTALL_EVT = null; document.querySelector('.installrow')?.remove(); toast('App instalada'); });
if (/[?&]app=1\b/.test(location.search)) document.documentElement.classList.add('solo'); // abierta desde su icono: sin el «‹» de volver al club
async function installApp() {
  if (INSTALL_EVT) {
    const ev = INSTALL_EVT; INSTALL_EVT = null;
    try { ev.prompt(); await ev.userChoice; return; } catch { /* sin aviso del navegador: instrucciones */ }
  }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  dialog.innerHTML = `<div class="dlg"><h3>Instalar Roadbook <button class="linkbtn" data-act="close">✕</button></h3>
    ${ios ? `<ol class="steps"><li>Abre esta página en <b>Safari</b>.</li><li>Toca <b>Compartir</b> (el cuadrado con la flecha).</li><li>Elige <b>Añadir a pantalla de inicio</b>.</li></ol>`
      : `<ol class="steps"><li>Abre esta página en <b>Chrome</b>.</li><li>Toca el menú <b>⋮</b> de arriba a la derecha.</li><li>Elige <b>Instalar aplicación</b> (o «Añadir a pantalla de inicio»).</li></ol>`}
    <p class="hint">Si usas otro navegador y no aparece, prueba con Chrome (Android) o Safari (iPhone).</p>
    <p>Enlace de la app: <b class="wrapurl">${esc(APP_URL())}</b></p>
    <div class="row"><button class="btn primary" data-act="install-copy">Copiar el enlace</button></div></div>`;
  if (!dialog.open) dialog.showModal();
}
const foot = () => `<p class="foot">Previsión: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> · Mapa © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>.
  El track y tus ajustes se guardan solo en este dispositivo. · <button class="linkbtn" data-act="cb">Colores para daltonismo: ${S.cb ? 'sí' : 'no'}</button></p>`;

async function readFile(file) {
  try {
    const isFit = /\.fit$/i.test(file.name);
    const parsed = isFit ? R.parseFIT(await file.arrayBuffer()) : R.parseGPX(await file.text());
    if (parsed.points.length < 2) throw new Error('no tiene puntos con posición');
    openRoute(parsed.name || file.name.replace(/\.(gpx|fit)$/i, ''), parsed.points);
    // avituallamientos que trae el archivo como waypoints: se añaden (rellenar agua sí, parar a comer no)
    const st = R.stationsFromWpts(parsed.wpts, S.track.points);
    if (st.length) {
      S.wps.push(...st.map((x) => ({ d: x.d, type: 'oficial', name: x.name, water: true, food: 'no' })));
      S.wps.sort((a, b) => a.d - b.d); update();
      toast(`El archivo trae ${st.length} avituallamiento${st.length > 1 ? 's' : ''}: añadido${st.length > 1 ? 's' : ''}. Elige en cuáles paras en el paso 4.`);
    }
  } catch (e) { toast(`No se ha podido leer el archivo: ${e.message}`, true); }
}
function openRoute(name, points, settings = null) {
  const pts = Array.isArray(points[0]) ? points : R.decimate(points, 4000);
  const id = settings?.id || `r${Date.now().toString(36)}`;
  Object.assign(S, { id, name, raw: pts, dem: settings?.dem || null, eleSrc: 'file', demErr: '', fountains: null, fErr: '', surf: null, sErr: '', sProg: '', reversed: false, range: null, stage: 'setup', wps: [], feeding: false, custom: null, fuel: null, cnames: {}, wx: null, wxKey: '', wxErr: '', cursorD: null, tCursor: null, cmp: null });
  if (settings) {
    for (const k of ['start', 'pace', 'eleSrc', 'stage', 'range', 'climbView', 'profColor', 'reversed', 'wps', 'gph', 'every', 'feeding', 'view', 'mode', 'charts', 'bgProfile', 'profAxis', 'showFont', 'showKm', 'feedOnMap', 'zoomOn', 'zoomW', 'mapFood', 'mapWps', 'mapClimbs', 'mapArrows', 'windAnim', 'open', 'feedMode', 'custom', 'fuel', 'cnames']) if (settings[k] !== undefined) S[k] = settings[k];
    migrateFuel();
    if (settings.flat && !settings.pace) S.pace = { ...S.pace, kmh: settings.flat }; // ajustes guardados por la versión anterior
    if (S.start < Date.now() - 3600000) { const d = new Date(S.start); const n = new Date(defaultStart()); n.setHours(d.getHours(), d.getMinutes()); S.start = n.getTime(); }
  }
  saveRecent(id, name, pts);
  fitted = false;
  build();
  // sin altitud en el archivo: se usa la del terreno
  if (!S.track.hasEle) { S.eleSrc = 'dem'; if (!S.dem) fetchDem(); else build(); }
  if (S.eleSrc === 'dem' && S.dem) build();
  render(); fetchWeather();
}
function showRecent() {
  const rec = store.get(K_REC, []);
  dialog.innerHTML = `<div class="dlg"><h3>Recientes <button class="linkbtn" data-act="close">Cerrar</button></h3>
    ${rec.length ? `<ul class="mini-list">${rec.map((r) => `<li><div><b>${esc(r.name)}</b><small class="muted">${new Date(r.at).toLocaleDateString('es-ES')}</small></div>
      <span class="row"><button class="btn small" data-act="open-rec" data-id="${r.id}">Abrir</button><button class="btn small ghost" data-act="del-rec" data-id="${r.id}" aria-label="Quitar">✕</button></span></li>`).join('')}</ul>`
      : '<p class="muted">Aún no has planificado ninguna ruta en este dispositivo.</p>'}</div>`;
  dialog.showModal();
}

// ---------- Primer menú: track, salida y ritmo ----------
function render() { if (S.stage === 'plan') renderPlan(); else renderSetup(); }
function salidaHtml() {
  return `<label>Hora de salida <input type="datetime-local" id="start" value="${localInput(S.start)}"></label>
    <button class="btn block" data-act="best">Mejor hora</button>
    <div class="shift"><span>${dayName(S.start)}</span> · <button class="linkbtn" data-act="shift" data-min="-15">−15 min</button> <button class="linkbtn" data-act="shift" data-min="15">+15 min</button></div>`;
}
function ritmoHtml() {
  const p = S.pace;
  const num = (k, label, unit, min, max, step = 1) => `<label>${label}<span class="unit"><input type="number" data-pace="${k}" value="${p[k]}" min="${min}" max="${max}" step="${step}" inputmode="decimal"><span>${unit}</span></span></label>`;
  return `<p class="lbl">Cómo calcular el tiempo</p>
    <div class="seg"><button data-pace-mode="speed" class="${p.mode === 'speed' ? 'on' : ''}">Velocidad media</button><button data-pace-mode="power" class="${p.mode === 'power' ? 'on' : ''}">Potencia y peso</button></div>
    ${p.mode === 'power' ? `<div class="grid2">${num('pFlat', 'Potencia en llano', 'W', 60, 500)}${num('rider', 'Peso del ciclista, equipado', 'kg', 30, 150)}${num('bike', 'Peso de la bici, con bidones', 'kg', 5, 30)}${num('pClimb', 'Potencia en subidas', 'W', 60, 600)}</div>`
      : num('kmh', 'Velocidad media', 'km/h', 10, 50, 0.5)}
    <p class="lbl">Terreno</p>
    <div class="seg">${Object.entries(R.TERRAIN).map(([k, v]) => `<button data-terrain="${k}" class="${p.terrain === k ? 'on' : ''}">${v.label}</button>`).join('')}</div>
    <p class="hint">${p.mode === 'power' ? 'Potencias medias, no normalizadas. La de subidas se aplica desde el 3 % de pendiente. En las bajadas (desde el −3 %) se cuentan 100 W: casi no se pedalea.'
      : `La media es la de llano y sin viento: subiendo vas más lento y bajando más rápido (como mucho ${R.TERRAIN[p.terrain].vmax} km/h).`}</p>
    <p class="lbl">Paradas (min por hora)</p>
    <div class="seg">${[0, 5, 10, 15].map((m) => `<button data-stops="${m}" class="${p.stopsPH === m ? 'on' : ''}">${m}</button>`).join('')}</div>
    ${calNote()}`;
}
const arriveHtml = () => `<p class="arrive">Llegada <mark>${hm(S.start + S.tl.total)}</mark></p>
  <p class="muted">${dur(S.tl.total)} · ${km(S.track.distance)} km · ${int(S.track.gain)} m+ · ${nf1.format(S.track.distance / S.tl.moving * 3600)} km/h sin viento</p>`;
function eleHtml() {
  const q = S.full?.quality || {};
  const noisy = S.eleSrc === 'file' && q.noise >= 4;
  const note = S.demWait ? 'Open-Meteo pide esperar: en un minuto se vuelve a pedir la altitud del terreno…'
    : S.demLoading ? 'Cargando la altitud del terreno…'
    : S.eleSrc === 'dem' ? 'Modelo del terreno Copernicus (90 m): uniforme para cualquier track, pero no ve puentes ni túneles (se corrigen solos los saltos de ida y vuelta).'
    : !S.track.hasEle ? 'El archivo no trae altitud.'
    : `La que trae el archivo${q.noise ? ` (ruido ±${nf1.format(q.noise)} m${q.repaired ? `, ${q.repaired} salto${q.repaired > 1 ? 's' : ''} de túnel o puente arreglado${q.repaired > 1 ? 's' : ''}` : ''})` : ''}.`;
  return `<p class="lbl">Altitud</p>
    <div class="seg"><button data-elesrc="file" class="${S.eleSrc === 'file' ? 'on' : ''}" ${S.track.hasEle ? '' : 'disabled'}>Del archivo</button><button data-elesrc="dem" class="${S.eleSrc === 'dem' ? 'on' : ''}">Del terreno</button></div>
    <p class="hint">${note}</p>
    ${noisy ? '<p class="warn">La altitud de este archivo tiene mucho ruido (suele pasar con el GPS del móvil o del reloj). Prueba con la del terreno: el desnivel y las subidas saldrán más fiables.</p>' : ''}
    ${S.demErr ? `<p class="warn">${esc(S.demErr)}</p>` : ''}`;
}
function renderSetup() {
  document.body.classList.remove('has-bar');
  windAnimStop();
  document.getElementById('change').hidden = true;
  if (map) { map.remove(); map = null; }
  const t = S.track;
  main.innerHTML = `
    <p class="intro">Sube el track, di cuándo sales y mira el viento, el tiempo y las subidas a la hora a la que pasas por cada sitio.</p>
    <div class="step"><b>1</b><h2>Track</h2></div>
    <button class="linkbtn" data-act="home">← Archivo o Recientes</button>
    <div class="chosen"><b>${esc(S.name)}</b> · ${km(t.distance)} km · ${int(t.gain)} m+${S.range ? ` <small class="muted">(solo un tramo)</small>` : ''}<br><button class="linkbtn" data-act="home">Elegir otra</button></div>
    <p class="hint">En el sentido del track. Si vas a hacerla al revés, dale la vuelta.</p>
    <button class="btn" data-act="reverse">Invertir sentido</button>
    ${eleHtml()}
    <div class="step"><b>2</b><h2>Salida</h2></div>${salidaHtml()}
    <div class="step"><b>3</b><h2>Ritmo</h2></div>${ritmoHtml()}
    <div id="arrive">${arriveHtml()}</div>
    <button class="btn go" data-act="go">Ver la previsión</button>
    <button class="btn block pacing-go" data-act="to-pacing">${svg('bolt')}Vatios y nutrición (Pacing)</button>
    ${foot()}`;
}

// ---------- Planificación ----------
function renderPlan() {
  document.getElementById('change').hidden = false;
  windAnimStop();
  if (map) { map.remove(); map = null; }
  main.innerHTML = `
    <div id="top"></div>
    <div id="s1"></div>
    <div class="step"><b>2</b><h2>Mapa, perfil y subidas</h2></div>
    <section class="card2" id="mapcard">
      <div class="cardhead"><h3>El mapa</h3></div>
      <div class="colorby"><span class="lbl">Colorear por</span><div class="seg" id="modes">${[['viento', 'Viento'], ['rachas', 'Rachas'], ['temp', 'Temp.'], ['superficie', 'Firme']].map(([k, l]) => `<button data-mode="${k}">${l}</button>`).join('')}</div></div>
      <div id="legend" class="legend"></div>
      <p class="hint" id="surfstatus"></p>
      <div class="map-wrap" id="mapwrap"><div id="map"></div><div class="hint-map" id="maphint" hidden>Toca el track donde quieras el waypoint · <button class="linkbtn" style="color:inherit" data-act="cancelwp">Cancelar</button></div>
        <div class="windbadge" id="windbadge" hidden></div></div>
      <details class="more"><summary>¿Qué significan los colores?</summary><p class="hint" id="mapexp"></p></details>
      <div class="cardfoot"><button class="btn small" data-act="addwp">+ Waypoint en el mapa</button><small class="muted">Qué se ve en el mapa: botón «Capas», arriba a la derecha del mapa.</small></div>
    </section>
    <section class="card2" id="profbox">
      <div class="cardhead"><h3>El perfil</h3><button class="btn small icon-only" data-act="prof-full" aria-label="Perfil a pantalla completa" title="Pantalla completa">⛶</button></div>
      <div id="rangebar"></div>
      <div class="prof-tools"><div class="tg"><span class="lbl">Eje</span><div class="seg mini" id="profaxis"></div></div><div class="tg"><span class="lbl">Color</span><div class="seg mini" id="profcolor"></div></div></div>
      <p id="pinfo" class="readout">Toca el perfil para ver la hora, el tiempo y el viento en ese punto.</p>
      <div id="profile"></div>
      <div id="pzoom"></div>
      <p class="hint">Toca para ampliar · arrastra los extremos para quedarte con un tramo.</p>
    </section>
    <div id="climbs"></div>
    <div id="fountains"></div>
    <div id="rest"></div>
    ${foot()}
    <div class="bottombar"><button class="barbtn cc" data-act="bar-export">Al ciclocomputador</button><button class="barbtn share" data-act="card">⇪ Compartir</button></div>`;
  document.body.classList.add('has-bar');
  initMap();
  update();
  fetchFountains().then(() => fetchSurface());
}

function update() {
  if (!S.track) return;
  saveLast();
  if (BEST.open && dialog.open) renderBest();
  if (S.stage !== 'plan') return renderSetup();
  renderTop(); renderSummary(); renderLegend(); drawMap(); windBadge(); if (S.windAnim) { windAnimToggle(); windCanvasReset(); } renderProfile(); renderClimbs(); renderFountains(); renderRest();
  document.querySelectorAll('#modes button').forEach((b) => b.classList.toggle('on', b.dataset.mode === S.mode));
}

function renderTop() {
  const t = S.track;
  document.getElementById('top').innerHTML = `
    <div class="title-row"><h2>${esc(S.name)}</h2><p class="muted">${dayShort(S.start)} · ${km(t.distance)} km · ${int(t.gain)} m+ · ${R.TERRAIN[S.pace.terrain].label.toLowerCase()}</p>
      ${S.range ? `<p class="hint">Solo el tramo del km ${km(S.range[0])} al ${km(S.range[1])} de ${km(S.full.distance)} km. <button class="linkbtn" data-act="range-off">Volver a la ruta entera</button></p>` : ''}</div>
    <div class="panel">
      ${salidaHtml()}
      <details><summary>Ritmo: <b>${paceText()}</b></summary><div style="margin-top:.6rem">${ritmoHtml()}</div></details>
      <div class="row" style="margin-top:.6rem"><button class="btn" data-act="reverse">Invertir sentido</button><button class="btn pacing-go" data-act="to-pacing">${svg('bolt')}Pacing</button></div>
    </div>
    <div class="seg" id="view"><button data-view="sencilla" class="${S.view === 'sencilla' ? 'on' : ''}">Sencilla</button><button data-view="completa" class="${S.view === 'completa' ? 'on' : ''}">Completa</button></div>
    <p class="hint">${S.view === 'completa' ? 'Todo: tiempo detallado, avituallamiento y exportar.' : 'Solo el resumen, el mapa y las subidas.'}</p>`;
}

function hardest() {
  return S.climbs.reduce((b, c) => (!b || c.gain > b.gain ? c : b), null);
}

function renderSummary() {
  const t = S.track, total = S.tl.total, end = S.start + total;
  const moving = S.tl.moving;
  let wind = '<span class="muted">cargando la previsión…</span>', temp = wind, rain = wind, light = wind;
  if (S.wxErr) wind = temp = rain = light = `<span class="bad">${esc(S.wxErr)}</span>`;
  else if (S.along) {
    const a = S.along.filter((w) => w.wind !== undefined);
    const max = Math.max(...a.map((w) => w.wind)), gust = Math.max(...a.map((w) => w.gust));
    const head = headShare();
    const word = max < 12 ? 'flojo' : max < 25 ? 'moderado' : 'fuerte';
    wind = `${word}, máx. ${int(max)} km/h (rachas ${int(gust)}), ${head >= 0.005 ? `de cara el ${int(head * 100)} %` : 'sin viento de cara'}`;
    const temps = a.map((w) => w.temp), feels = a.map((w) => w.feels).filter((v) => v !== null && v !== undefined);
    temp = `${int(Math.min(...temps))} a ${int(Math.max(...temps))} °C${feels.length ? `, sensación ${int(Math.min(...feels))} °C` : ''}`;
    const wet = a.reduce((b, w) => (w.rainProb > (b?.rainProb ?? -1) ? w : b), null);
    rain = !wet || wet.rainProb < 10 ? 'sin lluvia prevista' : `hasta el ${int(wet.rainProb)} % hacia las ${hm(wet.eta)}`;
    const sun = sunTimes();
    if (!sun) light = '—';
    else if (S.start < sun.rise) light = `<span class="bad">sales de noche</span> (amanece a las ${hm(sun.rise)})`;
    else if (end > sun.set) light = `<span class="bad">llegas de noche</span> (se pone el sol a las ${hm(sun.set)})`;
    else light = `con luz de día (se pone el sol a las ${hm(sun.set)})`;
  }
  const h = hardest();
  document.getElementById('s1').innerHTML = `
    <div class="step"><b>1</b><h2>Salida</h2></div>
    <div class="facts">
      <div><small>Salida</small><b>${hm(S.start)}</b></div><div><small>Llegada</small><b><mark>${hm(end)}</mark></b></div><div><small>Duración</small><b>${dur(total)}</b></div>
      <div><small>Distancia</small><b>${km(t.distance)} km</b></div><div><small>Desnivel</small><b>${int(t.gain)} m</b></div><div><small>Media</small><b>${nf1.format(t.distance / 1000 / (moving / 3600000))} km/h</b></div>
    </div>
    ${S.wxLoading ? '<p class="hint">Cargando la previsión…</p>' : ''}
    ${t.hasEle ? '' : '<p class="warn">Este track no trae altitud: los tiempos son como si fuera llano.</p>'}
    ${(() => { const df = R.difficulty(t); return `<details class="fact" data-k="dureza"><summary><b>Dureza</b> ${df.label}, ${df.points} puntos</summary><p>1 punto por cada 10 m de desnivel, 1 por cada 2 km y 5 más por cada km de rampa por encima del 8 % (aquí ${nf1.format(df.steepKm)} km). Muy suave hasta 40, suave hasta 80, moderada hasta 130, exigente hasta 200, muy exigente hasta 300 y extrema por encima.</p></details>`; })()}
    <details class="fact" data-k="viento"><summary><b>Viento</b> ${wind}</summary><p>A la hora a la que pasas por cada punto y respecto a tu dirección de marcha. «De cara» es si viene a menos de 45° de tu frente; con menos de 6 km/h cuenta como «poco viento». El porcentaje es de la distancia.</p></details>
    <details class="fact" data-k="temp"><summary><b>Temperatura</b> ${temp}</summary><p>Temperatura a 2 m en cada punto a tu hora de paso.</p></details>
    <details class="fact" data-k="lluvia"><summary><b>Lluvia</b> ${rain}</summary><p>La probabilidad más alta de precipitación a lo largo de la ruta.</p></details>
    ${(() => {
      if (!S.surf || (S.sLoading && !S.surf.segs.length)) return S.sLoading ? '<details class="fact" data-k="superficie"><summary><b>Superficie</b> <span class="muted">buscando en OpenStreetMap…</span></summary></details>' : '';
      const sh = R.surfaceShare(surfSegs(), t.distance), parts = ['carretera', 'pista', 'sendero'].filter((k) => sh[k] >= 0.005).map((k) => `${int(sh[k] * 100)} % ${k}`);
      return `<details class="fact" data-k="superficie"><summary><b>Superficie</b> ${parts.join(', ') || 'sin datos'}${S.sLoading ? ' <span class="muted">(aún buscando)</span>' : ''}</summary><p>Según OpenStreetMap: el camino más cercano al track que va en su misma dirección${sh[''] >= 0.01 ? `; sin datos en el ${int(sh[''] * 100)} %` : ''}. Datos del ${new Date(S.surf.at).toLocaleDateString('es-ES')}. <button class="linkbtn" data-act="surf-reload">Volver a buscar</button></p></details>`;
    })()}
    <details class="fact" data-k="luz"><summary><b>Luz</b> ${light}</summary><p>Con la salida y la puesta de sol del día, en el punto de salida.</p></details>
    ${(() => {
      if (!S.climbs.length) return '';
      const byCat = {}; for (const c of S.climbs) { const k = catOf(c); byCat[k] = (byCat[k] || 0) + 1; }
      const order = ['HC', '1', '2', '3', '4'], parts = order.filter((k) => byCat[k]).map((k) => `${byCat[k]} de ${k === 'HC' ? 'especial' : `${k}ª`}`);
      if (byCat['']) parts.push(`${byCat['']} repecho${byCat[''] > 1 ? 's' : ''}`);
      const asc = S.climbs.reduce((a, c) => a + c.gain, 0);
      return `<details class="fact" data-k="puertos"><summary><b>Puertos</b> ${parts.join(', ')}</summary><p>En subidas se acumulan ${int(asc)} m de los ${int(t.gain)} m de desnivel de la ruta. ${S.wallsWhy ? `No se buscan muros: ${S.wallsWhy}.` : S.walls.length ? `Hay ${S.walls.length} muro${S.walls.length > 1 ? 's' : ''} (tramos de más del 12 %), marcados en rojo en el perfil.` : 'No hay muros (tramos de más del 12 %).'} Toca una subida en la lista de abajo para ver su perfil kilómetro a kilómetro.</p></details>`;
    })()}
    <details class="fact" data-k="subida"><summary><b>Subida más dura</b> ${h ? `${climbName(h) ? `${esc(climbName(h))}, ` : ''}${km(h.length)} km al ${pct(h.avg)}` : 'ninguna'}</summary>
      <p>${h ? `Empieza en el km ${km(h.start)}, la pasas entre las ${hm(at(h.start))} y las ${hm(at(h.end))}. Sube ${int(h.gain)} m, máx. ${pct(h.max)}.` : 'No hay subidas de 40 m o más al 2,5 % o más, ni puertos largos y tendidos.'}</p></details>`;
}

// ---------- Mapa ----------
function initMap() {
  map = L.map('map', { zoomControl: true, attributionControl: true });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(map);
  mapLayer = L.layerGroup().addTo(map);
  arrowLayer = L.layerGroup().addTo(map);
  kmLayer = L.layerGroup().addTo(map);
  map.on('zoomend', () => { drawArrows(); drawKm(); });
  // botones del mapa: pantalla completa y dónde estoy (a la izquierda, con el zoom)
  const Tools = L.Control.extend({ options: { position: 'topleft' }, onAdd() {
    const box = L.DomUtil.create('div', 'leaflet-bar maptools');
    box.innerHTML = `<a href="#" role="button" data-act="map-full" title="Pantalla completa" aria-label="Mapa a pantalla completa">⛶</a>
      <a href="#" role="button" data-act="map-me" title="Dónde estoy" aria-label="Dónde estoy">⌖</a>`;
    L.DomEvent.disableClickPropagation(box);
    return box;
  } });
  new Tools().addTo(map);
  // «Capas»: todo lo que se dibuja sobre el recorrido y sus ajustes, en un solo sitio (también a pantalla completa)
  const Layers = L.Control.extend({ options: { position: 'topright' }, onAdd() {
    const box = L.DomUtil.create('div', 'leaflet-bar maplayers');
    box.innerHTML = `<a href="#" role="button" data-act="layers" title="Qué se ve en el mapa" aria-label="Capas: qué se ve en el mapa" class="layersbtn">Capas ▾<i class="dot" hidden></i></a><div class="layerpanel" id="layerpanel" hidden></div>`;
    L.DomEvent.disableClickPropagation(box); L.DomEvent.disableScrollPropagation(box);
    L.DomEvent.on(box, 'pointerdown touchstart mousedown', L.DomEvent.stopPropagation); // arrastrar el deslizador no mueve el mapa
    return box;
  } });
  new Layers().addTo(map);
  layersUi();
  map.on('click', () => { const lp = document.getElementById('layerpanel'); if (lp) lp.hidden = true; });
  map.on('locationfound', (e) => {
    meMarker?.remove();
    meMarker = L.circleMarker(e.latlng, { radius: 8, color: '#fff', weight: 3, fillColor: '#1e88e5', fillOpacity: 1 }).bindTooltip('Estás aquí').addTo(map);
    map.setView(e.latlng, Math.max(map.getZoom(), 13));
  });
  map.on('locationerror', () => toast('No se ha podido saber dónde estás (permiso de ubicación)', true));
  map.on('move zoom resize', () => windCanvasReset());
  map.on('click', (e) => {
    if (!S.addingWp) return;
    const d = R.nearestD(S.track.points, e.latlng.lat, e.latlng.lng);
    setAdding(false); wpDialog(d);
  });
}
function setAdding(on) {
  S.addingWp = on;
  document.getElementById('maphint').hidden = !on;
  if (on) document.getElementById('map').scrollIntoView({ behavior: 'smooth', block: 'center' });
}
// colores del track: normales o para daltonismo (azul y naranja en vez de verde y rojo)
const PAL = {
  std: { cara: '#d92d20', lateral: '#f08c2a', favor: '#16a34a', poco: '#9aa4ad', cold: [235, 80, 48], hot: [0, 80, 48] },
  cb: { cara: '#d55e00', lateral: '#e6b300', favor: '#0072b2', poco: '#9aa4ad', cold: [210, 75, 42], hot: [28, 95, 50] },
};
const pal = () => (S.cb ? PAL.cb : PAL.std);
/** Escala de temperatura de la propia ruta (de su mínima a su máxima), para que se vean las diferencias. */
function tempRange() {
  const v = (S.along || []).map((w) => w.temp).filter((x) => x !== undefined && x !== null);
  if (!v.length) return [0, 35];
  const lo = Math.min(...v), hi = Math.max(...v);
  return hi - lo < 2 ? [lo - 1, hi + 1] : [lo, hi];
}
function tempColor(t) {
  const [lo, hi] = tempRange(), f = Math.max(0, Math.min(1, (t - lo) / (hi - lo))), { cold, hot } = pal();
  return `hsl(${Math.round(cold[0] + (hot[0] - cold[0]) * f)} ${Math.round(cold[1] + (hot[1] - cold[1]) * f)}% ${Math.round(cold[2] + (hot[2] - cold[2]) * f)}%)`;
}
const gustColor = (g) => { const f = Math.max(0, Math.min(1, g / 60)); return S.cb ? `hsl(${Math.round(210 - 182 * f)} 85% 45%)` : `hsl(${Math.round(120 - 120 * f)} 75% 42%)`; };
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
function segColor(w) {
  if (!w || w.wind === undefined) return css('--accent') || '#284556';
  if (S.mode === 'temp') return tempColor(w.temp);
  if (S.mode === 'rachas') return gustColor(w.gust);
  return pal()[w.rel.kind];
}
/** Parte de la distancia con viento de cara (sin contar el «poco viento»). */
function headShare() {
  if (!S.along) return 0;
  const cuts = S.samples.map((q) => q.d);
  let head = 0;
  for (let k = 0; k < cuts.length - 1; k++) if (S.along[k]?.rel?.kind === 'cara') head += cuts[k + 1] - cuts[k];
  return head / (S.track.distance || 1);
}
const sw = (c, l) => `<span><i style="background:${c}"></i>${l}</span>`;
function renderLegend() {
  const el = document.getElementById('legend');
  const p = pal();
  if (S.mode === 'superficie') {
    el.innerHTML = `<b>Track</b>${['carretera', 'pista', 'sendero', ''].map((k) => sw(surfColor(k), SURF[k])).join('')}`;
  } else if (S.mode === 'temp') {
    const [lo, hi] = tempRange();
    el.innerHTML = `<span>${int(lo)} °C</span><span class="scale" style="background:linear-gradient(90deg,${tempColor(lo)},${tempColor((lo + hi) / 2)},${tempColor(hi)})"></span><span>${int(hi)} °C</span>`;
  } else if (S.mode === 'rachas') el.innerHTML = `<span>0 km/h</span><span class="scale" style="background:linear-gradient(90deg,${gustColor(0)},${gustColor(30)},${gustColor(60)})"></span><span>60+ km/h</span>`;
  else {
    const a = (S.along || []).filter((w) => w.wind !== undefined);
    const rng = a.length ? ` (${int(Math.min(...a.map((w) => w.wind)))} a ${int(Math.max(...a.map((w) => w.wind)))} km/h)` : '';
    el.innerHTML = `<b>Flechas</b><span>hacia dónde sopla; más grandes, más viento${rng}</span><br><b>Track</b>${sw(p.cara, 'De cara')}${sw(p.lateral, 'Lateral')}${sw(p.poco, 'Poco viento')}${sw(p.favor, 'Favorable')}`;
  }
  const exp = document.getElementById('mapexp');
  surfStatus();
  if (exp) exp.textContent = S.mode === 'superficie' ? 'El color del track es el firme según OpenStreetMap: carretera asfaltada, pista de tierra o grava, o sendero. Puede faltar o estar mal etiquetado en algún tramo.'
    : S.mode === 'temp' ? 'El color del track es la temperatura estimada en cada tramo a tu hora de paso, de la más fría a la más cálida de la ruta.'
    : S.mode === 'rachas' ? 'El color del track son las rachas de viento previstas en cada tramo a tu hora de paso.'
    : 'El color del track es cómo te pilla el viento en cada tramo: de cara, lateral, a favor o tan flojo que casi no se nota.';
}
/** Recuadro del mapa con el viento en el punto marcado (o al salir). */
function windBadge() {
  const el = document.getElementById('windbadge');
  if (!el) return;
  const d = S.cursorD ?? 0, w = wxAt(d);
  if (!w || w.wind === undefined) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<svg viewBox="0 0 24 24" style="transform:rotate(${(w.windFrom + 180) % 360}deg)"><path d="M12 2 20 20 12 15 4 20Z"/></svg><b>${compass(w.windFrom)} ${int(w.wind)} km/h</b>`;
  el.title = S.cursorD === null ? 'Viento al salir' : `Viento en el km ${km(d)}`;
}

function drawMap() {
  if (!map) return;
  mapLayer.clearLayers();
  const P = S.track.points;
  if (!fitted) { map.fitBounds(L.latLngBounds(P.map((p) => [p.lat, p.lon])), { padding: [16, 16] }); fitted = true; }
  const cuts = S.samples.map((s) => s.d);
  const piece = (d0, d1, color) => { const a = R.indexAt(P, d0), b = R.indexAt(P, d1); L.polyline(P.slice(Math.max(0, a - 1), b + 1).map((p) => [p.lat, p.lon]), { color, weight: 6, opacity: .9 }).addTo(mapLayer); };
  if (S.mode === 'superficie' && S.surf) {
    // por firme: tramos de carretera, pista y sendero; lo que aún no se sabe, en gris claro
    const segs = surfSegs(), known = segs.length ? segs[segs.length - 1].d1 : 0;
    for (const g of segs) piece(g.d0, g.d1, surfColor(g.cls));
    if (known < S.track.distance) piece(known, S.track.distance, '#c7cdd3');
  } else {
    // un tramo por punto de previsión, coloreado con el tiempo de ese punto
    for (let k = 0; k < cuts.length - 1; k++) piece(cuts[k], cuts[k + 1], S.mode === 'superficie' ? '#c7cdd3' : segColor(S.along?.[k]));
  }
  drawArrows();
  drawKm();
  if (S.mapClimbs) shown().forEach((c) => {
    const p = R.pointAt(P, c.start), k = catOf(c);
    L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', iconSize: [24, 24], html: `<div class="cnum" style="background:${catColor(c)};color:${catInk(c)}">${climbNo(c)}</div>` }) })
      .bindPopup(`<b>${climbName(c) ? `${esc(climbName(c))} (${climbNo(c)})` : `Subida ${climbNo(c)}`}</b> · ${R.catLabel(k)}<br>km ${km(c.start)} · ${km(c.length)} km al ${pct(c.avg)}<br>${hm(at(c.start))} → ${hm(at(c.end))}`).addTo(mapLayer);
  });
  if (S.mapWps || S.addingWp) S.wps.forEach((w, i) => {
    const p = R.pointAt(P, w.d);
    L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', iconSize: [24, 24], html: `<div class="cnum wp">${wpType(w.type)[1]}</div>` }) })
      .bindPopup(`<b>${esc(w.name)}</b><br>km ${km(w.d)} · ${hm(at(w.d))}<br><button class="linkbtn" data-act="del-wp" data-i="${i}">Quitar</button>`).addTo(mapLayer);
  });
  if (S.feeding && S.mapFood) feeding().forEach((f, i) => {
    const p = R.pointAt(P, f.d);
    L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', iconSize: [28, 28], html: `<div class="cnum toma">${tomaIcons(f).slice(0, 4)}</div>` }) })
      .bindPopup(`<b>Toma ${i + 1} · ${hm(S.start + f.ms)}</b><br>${f.items.map((it) => `${it.n > 1 ? `${it.n}× ` : ''}${esc(it.food?.name || '?')}`).join(' + ')}<br>km ${km(f.d)} · ${int(f.grams)} g<br><button class="linkbtn" data-act="toma-open" data-i="${i}">Cambiar</button>`).addTo(mapLayer);
  });
  if (S.showFont) fountains().forEach((f) => {
    L.marker([f.lat, f.lon], { icon: L.divIcon({ className: '', iconSize: [22, 22], html: '<div class="cnum fuente">💧</div>' }) })
      .bindPopup(`<b>${esc(f.name || f.kind)}</b><br>km ${km(f.d)} · ${hm(at(f.d))}<br>${f.off < 30 ? 'En la ruta' : `A ${int(f.off)} m de la ruta`}`).addTo(mapLayer);
  });
  const s = P[0], e = P[P.length - 1];
  L.circleMarker([s.lat, s.lon], { radius: 7, color: '#fff', weight: 2, fillColor: '#16a34a', fillOpacity: 1 }).bindTooltip('Salida').addTo(mapLayer);
  L.circleMarker([e.lat, e.lon], { radius: 7, color: '#fff', weight: 2, fillColor: '#111', fillOpacity: 1 }).bindTooltip('Llegada').addTo(mapLayer);
  cursorMarker = null;
}

// ---------- Perfil ----------
const PW = 720, PH = 260, PAD = { l: 40, r: 14, t: 26, b: 40 };
const DRAG = { side: null, d: null };
const shown = () => R.climbFilter(S.climbs, S.climbView);
const climbNo = (c) => S.climbs.indexOf(c) + 1;
const catOf = (c) => R.climbCategory(c);
const catColor = (c) => (S.cb ? R.CAT_COLOR_CB : R.CAT_COLOR)[catOf(c)];
const catInk = (c) => (S.cb ? (['', '4'].includes(catOf(c)) ? '#111' : '#fff') : (['3', ''].includes(catOf(c)) ? '#111' : '#fff'));
/** Posición en el perfil: por distancia («por km») o por tiempo de paso («por horas»). */
const frac = (d) => (S.profAxis === 'horas' ? R.timeAt(S.track.points, S.tl.t, d) / (S.tl.total || 1) : d / S.track.distance);
const unfrac = (f) => (S.profAxis === 'horas' ? R.distAtTime(S.track.points, S.tl.t, f * S.tl.total) : f * S.track.distance);
const px = (d) => PAD.l + frac(d) * (PW - PAD.l - PAD.r);
/**
 * Dibujo del perfil entre d0 y d1 (todo el track, o el tramo de la lupa). `zoom`: vista ampliada, con su
 * propia escala de altitud, el % cada 500 m y sin tiradores ni horas arriba.
 */
function profileSvg({ d0 = 0, d1 = S.track.distance, zoom = false, W = PW, H = PH } = {}) {
  const t = S.track, P = t.points, total = t.distance, span = d1 - d0 || 1;
  let mn = Infinity, mx = -Infinity;
  for (let d = d0; d <= d1; d += Math.max(20, span / 400)) { const e = R.pointAt(P, d).es; if (e < mn) mn = e; if (e > mx) mx = e; }
  const unit = zoom ? (mx - mn > 200 ? 50 : 20) : 50;
  const lo = Math.floor((mn - (zoom ? 10 : 20)) / unit) * unit, hi = Math.ceil((mx + (zoom ? 25 : 20)) / unit) * unit;
  const L0 = PAD.l, L1 = W - PAD.r;
  const t0 = R.timeAt(P, S.tl.t, d0), t1 = R.timeAt(P, S.tl.t, d1);
  const f = (d) => (S.profAxis === 'horas' ? (R.timeAt(P, S.tl.t, d) - t0) / ((t1 - t0) || 1) : (d - d0) / span);
  const x = (d) => L0 + f(d) * (L1 - L0);
  const y = (e) => PAD.t + (1 - (e - lo) / (hi - lo || 1)) * (H - PAD.t - PAD.b);
  const base = H - PAD.b, inR = (d) => d >= d0 - 1 && d <= d1 + 1;
  const step = Math.max(zoom ? 15 : 60, span / 360);
  const area = (a, b, fill) => {
    a = Math.max(a, d0); b = Math.min(b, d1); if (b <= a) return '';
    const pts = [`${x(a).toFixed(1)},${base}`];
    for (let d = a; d < b; d += step) pts.push(`${x(d).toFixed(1)},${y(R.pointAt(P, d).es).toFixed(1)}`);
    pts.push(`${x(b).toFixed(1)},${y(R.pointAt(P, b).es).toFixed(1)}`, `${x(b).toFixed(1)},${base}`);
    return `<polygon points="${pts.join(' ')}" fill="${fill}"/>`;
  };
  let fills = '';
  if (S.profColor === 'pendiente' || zoom) {
    const seg = zoom ? (span > 6000 ? 250 : 100) : step * 2;
    for (let d = d0; d < d1; d += seg) {
      const e2 = Math.min(d1, d + seg), g = (R.pointAt(P, e2).es - R.pointAt(P, d).es) / (e2 - d || 1);
      fills += area(d, e2, zoom && S.profColor !== 'pendiente' ? (shown().some((c) => d >= c.start && d < c.end) ? R.gradeColor(g) : 'var(--prof-base)') : R.gradeColor(g));
    }
  } else {
    fills = area(d0, d1, 'var(--prof-base)') + shown().map((c) => area(c.start, c.end, catColor(c))).join('');
  }
  let outline = '';
  for (let d = d0; d <= d1; d += step) outline += `${x(d).toFixed(1)},${y(R.pointAt(P, d).es).toFixed(1)} `;
  outline += `${x(d1).toFixed(1)},${y(R.pointAt(P, d1).es).toFixed(1)}`;
  // muros: el perfil se pinta en rojo grueso donde hay tramos de más del 12 %
  let wallLines = '';
  for (const w of S.walls) {
    if (w.end < d0 || w.start > d1) continue;
    const pts = []; for (let d = Math.max(w.start, d0); d <= Math.min(w.end, d1); d += 10) pts.push(`${x(d).toFixed(1)},${y(R.pointAt(P, d).es).toFixed(1)}`);
    if (pts.length > 1) wallLines += `<polyline points="${pts.join(' ')}" fill="none" stroke="#c1121f" stroke-width="${zoom ? 5 : 4}" stroke-linecap="round"/>`;
  }
  const yTicks = []; const ys = Math.max(unit, Math.ceil((hi - lo) / 4 / unit) * unit);
  for (let e = lo; e <= hi; e += ys) yTicks.push(`<line x1="${L0}" x2="${L1}" y1="${y(e)}" y2="${y(e)}" stroke="var(--line)"/><text x="${L0 - 5}" y="${y(e) + 4}" text-anchor="end">${e}</text>`);
  const xs = span > 100000 ? 20000 : span > 40000 ? 10000 : span > 15000 ? 5000 : span > 6000 ? 1000 : 500;
  const xTicks = []; for (let d = Math.ceil(d0 / xs) * xs; d <= d1; d += xs) xTicks.push(`<text x="${x(d)}" y="${base + 13}" text-anchor="middle">${xs < 1000 ? km(d) : d / 1000}</text>`);
  let hl = '';
  if (!zoom) {
    // horas de paso arriba: salida, horas en punto con sitio y llegada
    const tAt = (ms) => R.distAtTime(P, S.tl.t, ms);
    const hours = [[0, hm(S.start), 'start']];
    for (let h = Math.ceil(S.start / 3600000) * 3600000; h < S.start + S.tl.total; h += 3600000) {
      const xx = x(tAt(h - S.start));
      if (xx - x(0) > 50 && x(total) - xx > 50) hours.push([tAt(h - S.start), hm(h), 'middle']);
    }
    hours.push([total, hm(S.start + S.tl.total), 'end']);
    hl = hours.map(([d, l, a]) => `<text x="${x(d)}" y="${PAD.t - 10}" text-anchor="${a}" class="hr">${l}</text>`).join('');
  } else {
    hl = `<text x="${L0}" y="${PAD.t - 10}" class="hr">${hm(at(d0))}</text><text x="${L1}" y="${PAD.t - 10}" text-anchor="end" class="hr">${hm(at(d1))}</text>`;
  }
  const nums = shown().filter((c) => c.end > d0 && c.start < d1).map((c) => {
    const mid = (Math.max(c.start, d0) + Math.min(c.end, d1)) / 2, nm = zoom ? climbName(c) : '';
    return `<text x="${x(mid)}" y="${y(Math.min(c.top, R.pointAt(P, Math.min(c.end, d1)).es + 30)) - 6}" text-anchor="middle" style="font-weight:700;fill:var(--text)">${climbNo(c)}${nm ? ` · ${esc(nm)}` : ''}</text>`;
  }).join('');
  // en la lupa: el % de cada tramo de 500 m (o de 250 m si es muy corta)
  let pcts = '';
  if (zoom) {
    const seg = span > 6000 ? 1000 : span > 2500 ? 500 : 250;
    for (let d = Math.floor(d0 / seg) * seg; d < d1; d += seg) {
      const a = Math.max(d, d0), b = Math.min(d + seg, d1);
      if (b - a < seg * 0.5) continue;
      const g = (R.pointAt(P, b).es - R.pointAt(P, a).es) / (b - a);
      pcts += `<text x="${(x(a) + x(b)) / 2}" y="${Math.min(y(R.pointAt(P, a).es), y(R.pointAt(P, b).es)) - 5}" text-anchor="middle" class="pc">${nf1.format(g * 100)}</text>`;
    }
  }
  let strip = '';
  if (S.mode === 'superficie') {
    for (const g of surfSegs()) if (g.d1 > d0 && g.d0 < d1) strip += `<rect x="${x(Math.max(g.d0, d0))}" y="${base + 20}" width="${x(Math.min(g.d1, d1)) - x(Math.max(g.d0, d0)) + .5}" height="9" fill="${surfColor(g.cls)}"/>`;
    strip += `<text x="${L0 - 5}" y="${base + 28}" text-anchor="end">Firme</text>`;
  } else if (S.along) {
    const cuts = S.samples.map((s) => s.d);
    for (let k = 0; k < cuts.length - 1; k++) if (cuts[k + 1] > d0 && cuts[k] < d1) strip += `<rect x="${x(Math.max(cuts[k], d0))}" y="${base + 20}" width="${x(Math.min(cuts[k + 1], d1)) - x(Math.max(cuts[k], d0)) + .5}" height="9" fill="${segColor(S.along[k])}"/>`;
    strip += `<text x="${L0 - 5}" y="${base + 28}" text-anchor="end">${S.mode === 'temp' ? 'Temp.' : S.mode === 'rachas' ? 'Rachas' : 'Viento'}</text>`;
  }
  const feeds = S.feeding && S.feedOnMap ? feeding().map((fd, i) => (inR(fd.d) ? `<g class="ptoma" data-act="toma-open" data-i="${i}"><circle cx="${x(fd.d)}" cy="${base - 10}" r="9" fill="#fff4c2" stroke="#e6b300" stroke-width="1.5"/><text x="${x(fd.d)}" y="${base - 5.5}" text-anchor="middle" style="font-size:11px">${[...tomaIcons(fd)][0]}</text></g>` : '')).join('') : '';
  const drops = (S.showFont ? fountains() : []).filter((fo) => inR(fo.d)).map((fo) => `<text x="${x(fo.d)}" y="${base - 2}" text-anchor="middle" style="font-size:13px">💧</text>`).join('');
  const flags = zoom ? '' : stations().filter((st) => inR(st.d)).map((st) => `<text x="${x(st.d)}" y="${base - 2}" text-anchor="middle" style="font-size:13px">🏁</text>`).join('');
  const pins = zoom ? S.wps.filter((w) => inR(w.d)).map((w) => `<text x="${x(w.d)}" y="${PAD.t + 14}" text-anchor="middle" style="font-size:13px">${wpType(w.type)[1]}</text><line x1="${x(w.d)}" x2="${x(w.d)}" y1="${PAD.t + 18}" y2="${base}" stroke="var(--accent)" stroke-dasharray="2 3"/>`).join('') : '';
  // poblaciones arriba, para orientarse: de la más a la menos importante, mientras quepan sin pisarse
  // (en el perfil entero sin aldeas; en la lupa, todas)
  const tw = towns().filter((tn) => inR(tn.d) && (zoom || tn.place !== 'hamlet'));
  const townLbl = R.placeTowns(tw, x, (n) => n.length * 6.3 + 4, { x0: L0, x1: L1 }).map((tn) => {
    const ty = PAD.t + 11, ey = y(R.pointAt(P, tn.d).es);
    return `<g class="town"><line x1="${tn.x.toFixed(1)}" x2="${tn.x.toFixed(1)}" y1="${ty + 4}" y2="${ey.toFixed(1)}" stroke="var(--muted)" stroke-dasharray="1.5 2.5" opacity=".8"/><text x="${tn.cx.toFixed(1)}" y="${ty}" text-anchor="middle">${esc(tn.name)}</text></g>`;
  }).join('');
  let cur = '';
  if (S.cursorD !== null && inR(S.cursorD)) {
    const cy = y(R.pointAt(P, S.cursorD).es);
    cur = `<line x1="${x(S.cursorD)}" x2="${x(S.cursorD)}" y1="${PAD.t}" y2="${base}" stroke="var(--text)" stroke-dasharray="3 3"/><circle cx="${x(S.cursorD)}" cy="${cy}" r="5" fill="var(--accent)" stroke="#fff" stroke-width="2"/>`;
  }
  let extra = '';
  if (!zoom) {
    // tiradores para planificar solo un tramo
    const da = DRAG.side === 'a' && DRAG.d !== null ? DRAG.d : 0, db = DRAG.side === 'b' && DRAG.d !== null ? DRAG.d : total;
    const dim = `${da > 0 ? `<rect x="${L0}" y="${PAD.t}" width="${x(da) - L0}" height="${base - PAD.t}" fill="var(--bg)" opacity=".7"/>` : ''}${db < total ? `<rect x="${x(db)}" y="${PAD.t}" width="${x(total) - x(db)}" height="${base - PAD.t}" fill="var(--bg)" opacity=".7"/>` : ''}`;
    const handle = (side, d) => `<g data-handle="${side}" class="handle"><rect x="${x(d) - 18}" y="${PAD.t}" width="36" height="${base - PAD.t}" fill="transparent"/>
      <line x1="${x(d)}" x2="${x(d)}" y1="${PAD.t}" y2="${base}" stroke="var(--text)" stroke-width="2"/><rect x="${x(d) - 7}" y="${(PAD.t + base) / 2 - 22}" width="14" height="44" rx="7" fill="var(--card)" stroke="var(--text)" stroke-width="2"/></g>`;
    const dragLbl = DRAG.side && DRAG.d !== null ? `<text x="${x(DRAG.d)}" y="${PAD.t + 14}" text-anchor="${DRAG.side === 'a' ? 'start' : 'end'}" class="drag">km ${km(DRAG.d)}</text>` : '';
    extra = `${dim}${handle('a', da)}${handle('b', db)}${dragLbl}`;
  }
  // un rectángulo de la zona que muestra la lupa, en el perfil completo
  const zbox = !zoom && S.zoomOn && S.cursorD !== null ? (() => { const [a, b] = zoomRange(); return `<rect x="${x(a)}" y="${PAD.t}" width="${Math.max(2, x(b) - x(a))}" height="${base - PAD.t}" fill="var(--accent)" opacity=".1" stroke="var(--accent)" stroke-opacity=".5"/>`; })() : '';
  return `<svg class="profile${zoom ? ' zoomsvg' : ''}" id="${zoom ? 'zsvg' : 'psvg'}" data-d0="${d0}" data-d1="${d1}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${zoom ? 'Detalle ampliado del perfil' : 'Perfil de elevación'}">
    ${yTicks.join('')}${zbox}${fills}<polyline points="${outline}" fill="none" stroke="var(--prof-line)" stroke-width="${zoom ? 2.2 : 1.6}"/>${wallLines}${townLbl}${pcts}${nums}${xTicks.join('')}${hl}<text x="${L1}" y="${base + 13}" text-anchor="end">${zoom ? '' : 'km'}</text>${strip}${pins}${flags}${feeds}${drops}${cur}${extra}</svg>`;
}
/** Tramo de la lupa: el ancho elegido centrado en el punto marcado, sin salirse del track. */
function zoomRange() {
  if (S.zoomLock) return S.zoomLock;
  const total = S.track.distance, w = Math.min(total, (S.zoomW || 5) * 1000), c = S.cursorD ?? 0;
  const a = Math.max(0, Math.min(total - w, c - w / 2));
  return [a, a + w];
}
/** Aviso del tramo elegido, pegado al perfil: dónde estás dentro de la ruta y cómo volver a la ruta entera. */
function renderRangeBar() {
  const el = document.getElementById('rangebar');
  if (!el) return;
  if (!S.range) { el.innerHTML = ''; return; }
  const [a, b] = S.range, T = S.full.distance;
  el.innerHTML = `<div class="rangebar"><div class="rbtext"><b>✂ Solo el tramo del km ${km(a)} al ${km(b)}</b> <small>(de ${km(T)} km)</small></div>
    <div class="rbtrack"><i style="left:${(a / T) * 100}%;width:${((b - a) / T) * 100}%"></i></div>
    <button class="btn small primary" data-act="range-off">Volver a la ruta entera</button></div>`;
}
function renderProfile() {
  document.getElementById('profile').innerHTML = `${profileSvg()}
    ${S.profColor === 'pendiente'
      ? '<div class="legend"><b>Pendiente</b><span><i style="background:var(--g1)"></i>&lt; 3 % y bajadas</span><span><i style="background:var(--g2)"></i>3-6 %</span><span><i style="background:var(--g3)"></i>6-9 %</span><span><i style="background:var(--g4)"></i>9-12 %</span><span><i style="background:var(--g5)"></i>&gt; 12 %</span></div>'
      : catLegend()}
    ${S.mode === 'superficie' ? `<div class="legend"><b>Franja (igual que el mapa): firme</b>${['carretera', 'pista', 'sendero', ''].map((k) => sw(surfColor(k), SURF[k])).join('')}</div>`
      : S.mode === 'temp' || S.mode === 'rachas' ? `<div class="legend"><b>Franja (igual que el mapa): ${S.mode === 'temp' ? 'temperatura' : 'rachas'}</b></div>`
      : `<div class="legend"><b>Franja (igual que el mapa): viento</b>${sw(pal().cara, 'De cara')}${sw(pal().lateral, 'Lateral')}${sw(pal().poco, 'Poco viento')}${sw(pal().favor, 'Favorable')}</div>`}`;
  const pc = document.getElementById('profcolor');
  if (pc) pc.innerHTML = [['subidas', 'Subidas'], ['pendiente', 'Pendiente']].map(([k, l]) => `<button data-profcolor="${k}" class="${S.profColor === k ? 'on' : ''}">${l}</button>`).join('');
  const pa = document.getElementById('profaxis');
  if (pa) pa.innerHTML = [['km', 'Km'], ['horas', 'Horas']].map(([k, l]) => `<button data-act="prof-axis" data-v="${k}" class="${S.profAxis === k ? 'on' : ''}">${l}</button>`).join('');
  renderRangeBar();
  renderZoom();
}
/** Lupa: el detalle ampliado de la zona tocada en el perfil. */
function renderZoom() {
  const el = document.getElementById('pzoom');
  if (!el) return;
  if (!S.zoomOn || S.cursorD === null) { el.innerHTML = ''; return; }
  const [a, b] = zoomRange();
  el.innerHTML = `<div class="zoombox">
    <div class="zhead"><b>Detalle · km ${km(a)} a ${km(b)}</b>
      <span class="ztools"><button class="btn small" data-act="zoom-pan" data-n="-1" aria-label="Más atrás">‹</button>
        ${[2, 5, 10].map((w) => `<button class="btn small${(S.zoomW || 5) === w ? ' on' : ''}" data-act="zoom-w" data-w="${w}">${w} km</button>`).join('')}
        <button class="btn small" data-act="zoom-pan" data-n="1" aria-label="Más adelante">›</button>
        <button class="btn small" data-act="zoom-close" aria-label="Cerrar la lupa">✕</button></span></div>
    ${profileSvg({ d0: a, d1: b, zoom: true, H: 300 })}
    <div class="row"><button class="btn small" data-act="wp-here" data-d="${S.cursorD}">+ Waypoint en el km ${km(S.cursorD)}</button>
      <span class="hint">Los números son el % de cada tramo. Toca o arrastra para moverte.</span></div></div>`;
}
// ---------- Animación del viento (partículas que se mueven con el viento previsto) ----------
const ANIM = { canvas: null, raf: 0, parts: [], field: [] };
function windAnimToggle() { if (S.windAnim && S.mapArrows && S.along && map?._loaded) windAnimStart(); else windAnimStop(); }
function windAnimStop() { cancelAnimationFrame(ANIM.raf); ANIM.raf = 0; ANIM.canvas?.remove(); ANIM.canvas = null; ANIM.parts = []; }
function windCanvasReset() {
  if (!ANIM.canvas || !map?._loaded) return;
  const size = map.getSize();
  ANIM.canvas.width = size.x; ANIM.canvas.height = size.y;
  ANIM.field = (S.along || []).filter((w) => w.wind !== undefined).map((w) => {
    const p = map.latLngToContainerPoint([w.lat, w.lon]), to = ((w.windFrom + 180) * Math.PI) / 180;
    return { x: p.x, y: p.y, u: Math.sin(to) * w.wind, v: -Math.cos(to) * w.wind };
  });
  ANIM.parts = [];
}
function windAnimStart() {
  if (ANIM.canvas || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const cv = document.createElement('canvas');
  cv.className = 'windanim';
  map.getContainer().appendChild(cv);
  ANIM.canvas = cv; windCanvasReset();
  const ctx = cv.getContext('2d');
  const near = (x, y) => { let b = null, bd = Infinity; for (const f of ANIM.field) { const dd = (f.x - x) ** 2 + (f.y - y) ** 2; if (dd < bd) { bd = dd; b = f; } } return b; };
  const spawn = () => { const f = ANIM.field[Math.floor(Math.random() * ANIM.field.length)]; return { x: f.x + (Math.random() - 0.5) * 220, y: f.y + (Math.random() - 0.5) * 220, age: Math.floor(Math.random() * 80), life: 60 + Math.random() * 60 }; };
  const step = () => {
    if (!ANIM.canvas) return;
    if (!document.hidden && ANIM.field.length) {
      ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = 'rgba(0,0,0,.09)'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = 'rgba(30,60,90,.55)'; ctx.lineWidth = 1.6;
      while (ANIM.parts.length < 260) ANIM.parts.push(spawn());
      ctx.beginPath();
      for (const p of ANIM.parts) {
        const f = near(p.x, p.y), k = 0.09; // píxeles por fotograma por km/h
        const nx = p.x + f.u * k, ny = p.y + f.v * k;
        ctx.moveTo(p.x, p.y); ctx.lineTo(nx, ny);
        p.x = nx; p.y = ny; p.age++;
        if (p.age > p.life || nx < 0 || ny < 0 || nx > cv.width || ny > cv.height) Object.assign(p, spawn(), { age: 0 });
      }
      ctx.stroke();
    }
    ANIM.raf = requestAnimationFrame(step);
  };
  ANIM.raf = requestAnimationFrame(step);
}

function toggleProfFull() {
  const box = document.getElementById('profbox');
  const on = !box.classList.contains('full');
  box.classList.toggle('full', on); document.body.classList.toggle('noscroll', on);
  const btn = box.querySelector('[data-act=prof-full]'); if (btn) btn.textContent = on ? '✕' : '⛶';
}
function catLegend() {
  const cats = [...new Set(shown().map(catOf))].sort((a, b) => ['', '4', '3', '2', '1', 'HC'].indexOf(a) - ['', '4', '3', '2', '1', 'HC'].indexOf(b));
  return cats.length ? `<div class="legend">${cats.map((k) => `<span><i style="background:${(S.cb ? R.CAT_COLOR_CB : R.CAT_COLOR)[k]}"></i>${R.catLabel(k)}</span>`).join('')}</div>` : '';
}
function dFromEvent(ev) {
  const r = document.getElementById('psvg').getBoundingClientRect();
  const fx = ((ev.clientX - r.left) / r.width) * PW;
  return Math.max(0, Math.min(S.track.distance, unfrac(Math.max(0, Math.min(1, (fx - PAD.l) / (PW - PAD.l - PAD.r))))));
}
function handleMove(ev) {
  const d = dFromEvent(ev), total = S.track.distance, minGap = Math.min(2000, total / 4);
  DRAG.d = DRAG.side === 'a' ? Math.min(d, total - minGap) : Math.max(d, minGap);
  renderProfile();
}
function handleUp() {
  const side = DRAG.side, d = DRAG.d;
  DRAG.side = null; DRAG.d = null;
  if (d === null || (side === 'a' && d < 100) || (side === 'b' && d > S.track.distance - 100)) return renderProfile();
  const off = S.range ? S.range[0] : 0;
  const a = side === 'a' ? off + d : off, b = side === 'b' ? off + d : off + S.track.distance;
  setRange([a, b]);
}
/** Planifica solo el tramo [a, b] (en km de la ruta entera), o toda la ruta con null. */
function setRange(r) {
  const oldOff = S.range ? S.range[0] : 0, newOff = r ? r[0] : 0, newLen = r ? r[1] - r[0] : S.full.distance;
  S.wps = S.wps.map((w) => ({ ...w, d: w.d + oldOff - newOff })).filter((w) => w.d >= 0 && w.d <= newLen);
  S.range = r; if (S.fuel) { S.fuel.tomas = null; S.fuel.refills = []; } S.cursorD = null; S.tCursor = null; fitted = false;
  build(); update(); fetchWeather();
  toast(r ? `Planificando del km ${km(r[0])} al ${km(r[1])}` : 'Planificando toda la ruta');
}
function profilePick(ev) {
  const svg = document.getElementById('psvg');
  if (!svg) return;
  if (!S.zoomOn) { S.zoomOn = true; saveLast(); }
  focusAt(dFromEvent(ev));
}
/** Tocar o arrastrar en la lupa: mueve el punto dentro de su tramo (agrupando los redibujados en un fotograma). */
let zoomRaf = 0;
function zoomPick(ev) {
  const svg = ev.target.closest('#zsvg'); if (!svg) return;
  const r = svg.getBoundingClientRect(), d0 = +svg.dataset.d0, d1 = +svg.dataset.d1;
  const fx = Math.max(0, Math.min(1, (((ev.clientX - r.left) / r.width) * PW - PAD.l) / (PW - PAD.l - PAD.r)));
  const P = S.track.points;
  const d = S.profAxis === 'horas' ? R.distAtTime(P, S.tl.t, R.timeAt(P, S.tl.t, d0) + fx * (R.timeAt(P, S.tl.t, d1) - R.timeAt(P, S.tl.t, d0))) : d0 + fx * (d1 - d0);
  cancelAnimationFrame(zoomRaf);
  zoomRaf = requestAnimationFrame(() => focusAtKeepZoom(d, d0, d1));
}
/** Como focusAt, pero sin mover la ventana de la lupa (para que no «persiga» al dedo). */
function focusAtKeepZoom(d, d0, d1) { S.zoomLock = [d0, d1]; focusAt(d); S.zoomLock = null; }
/**
 * Flechas del viento: una cada «Flechas cada» km como mucho, y nunca más juntas que su tamaño en
 * pantalla (al alejar el mapa se omiten; al acercarlo salen más). Tocar una abre su viento y marca
 * ese punto en el perfil y en las gráficas.
 */
/**
 * Kilómetros sobre el recorrido (y una flechita con el sentido de la marcha entre cada dos). La
 * separación se adapta al zoom (1, 2, 5, 10, 20 o 50 km) para que no se pisen. Tocar uno marca ese
 * punto en el perfil y deja añadir un waypoint justo ahí.
 */
/** Panel de capas del mapa y el punto en el botón cuando hay alguna apagada. */
const LAYERS = [['mapArrows', 'Flechas de viento'], ['showKm', 'Kilómetros y sentido'], ['showFont', 'Fuentes (también en el perfil)'], ['mapFood', 'Tomas de comida'], ['mapWps', 'Tus waypoints'], ['mapClimbs', 'Números de las subidas']];
function layersUi() {
  const lp = document.getElementById('layerpanel');
  if (lp) {
    const row = ([k, l]) => `<label class="check"><input type="checkbox" data-layer="${k}" ${S[k] ? 'checked' : ''}> ${l}</label>`;
    lp.innerHTML = `<b>En el mapa</b>
      ${row(LAYERS[0])}
      <div class="sub${S.mapArrows ? '' : ' off'}"><label class="row" style="flex-direction:row;align-items:center;gap:.4rem">Una cada <input type="range" id="arrows" min="2" max="10" step="1" value="${S.arrowsKm}" style="flex:1" ${S.mapArrows ? '' : 'disabled'}> <span id="arrowsv">${S.arrowsKm} km</span></label>
        <label class="check"><input type="checkbox" id="windanim" ${S.windAnim ? 'checked' : ''} ${S.mapArrows ? '' : 'disabled'}> Animar el viento</label></div>
      ${LAYERS.slice(1).map(row).join('')}
      <div class="row lpbtns"><button class="btn small" data-act="layers-none">Ver solo el recorrido</button><button class="btn small" data-act="layers-all">Ver todo</button></div>`;
  }
  const dot = document.querySelector('.layersbtn .dot');
  if (dot) dot.hidden = LAYERS.every(([k]) => S[k]);
}
/** Aplica un cambio de capas: dibuja de nuevo lo que haga falta y sincroniza el panel, la tarjeta de fuentes y el perfil. */
function layersApplied() {
  saveLast(); layersUi();
  if (!S.mapArrows && S.windAnim) { S.windAnim = false; windAnimStop(); }
  drawMap(); renderProfile(); renderFountains();
}

function drawKm() {
  if (!kmLayer) return;
  kmLayer.clearLayers();
  if (!S.showKm || !S.track || !map?._loaded) return;
  const P = S.track.points, total = S.track.distance, off = S.range ? S.range[0] : 0;
  const a = map.latLngToLayerPoint([P[0].lat, P[0].lon]);
  // píxeles por km aproximados en este zoom
  const pk = R.pointAt(P, Math.min(total, 1000)), b = map.latLngToLayerPoint([pk.lat, pk.lon]);
  const pxPerKm = Math.max(1e-3, a.distanceTo(b) / (Math.min(total, 1000) / 1000));
  const step = [1, 2, 5, 10, 20, 50].find((k) => k * pxPerKm >= 46) || 50;
  const first = Math.ceil(off / 1000 / step) * step * 1000 - off;
  const placed = [];
  for (let d = first; d <= total + 1; d += step * 1000) {
    const p = R.pointAt(P, Math.min(d, total)), kmLabel = Math.round((d + off) / 1000);
    // la etiqueta va a la derecha del sentido de la marcha: en una ida y vuelta, la ida queda a un lado y la vuelta al otro
    const hd = (R.headingAt(P, Math.min(d, total), 200) * Math.PI) / 180, dx = Math.cos(hd) * 17, dy = Math.sin(hd) * 17;
    const c = map.latLngToLayerPoint([p.lat, p.lon]).add([dx, dy]);
    if (placed.some((q) => q.distanceTo(c) < 24)) continue;
    placed.push(c);
    L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', iconSize: [30, 20], iconAnchor: [15 - dx, 10 - dy], html: `<div class="kmmark">${kmLabel}</div>` }), zIndexOffset: 300, keyboard: false })
      .on('click', () => focusAt(Math.min(d, total)))
      .bindPopup(() => `<div class="wpop"><b>km ${km(d + off)} · ${hm(at(Math.min(d, total)))}</b><br>Elevación ${int(p.es)} m<br><button class="linkbtn" data-act="wp-here" data-d="${Math.min(d, total)}">+ Añadir waypoint aquí</button></div>`)
      .addTo(kmLayer);
    // flechita del sentido, a mitad de camino hasta el siguiente km marcado
    const dm = d + (step * 1000) / 2;
    if (dm < total) {
      const q = R.pointAt(P, dm), h = R.headingAt(P, dm, Math.min(300, step * 250));
      L.marker([q.lat, q.lon], { interactive: false, keyboard: false, icon: L.divIcon({ className: '', iconSize: [16, 16], iconAnchor: [8, 8], html: `<div class="kmdir" style="transform:rotate(${h}deg)">▲</div>` }) }).addTo(kmLayer);
    }
  }
}

function drawArrows() {
  if (!arrowLayer) return;
  arrowLayer.clearLayers();
  if (!S.along || !S.track || !map?._loaded || !S.mapArrows) return;
  const P = S.track.points, placed = [];
  for (let d = S.arrowsKm * 500; d < S.track.distance; d += S.arrowsKm * 1000) {
    const p = R.pointAt(P, d), w = wxAt(d);
    if (!w || w.wind === undefined) continue;
    const size = Math.round(26 + Math.min(28, w.wind * 0.95)); // de 26 px (calma) a 54 px (30 km/h o más)
    const px = map.latLngToLayerPoint([p.lat, p.lon]);
    if (placed.some((q) => q.distanceTo(px) < size + 16)) continue;
    placed.push(px);
    const html = `<div class="warrow" style="width:${size}px;height:${size}px">
      <svg viewBox="0 0 24 24" style="transform:rotate(${(w.windFrom + 180) % 360}deg)"><path d="M12 1.5 21.5 12.5h-5.8V22.5H8.3V12.5H2.5Z" fill="${segColor(w)}" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>
      <span class="wspeed">${int(w.wind)}</span></div>`;
    L.marker([p.lat, p.lon], { icon: L.divIcon({ className: 'warrow-wrap', iconSize: [size, size], iconAnchor: [size / 2, size / 2], html }), zIndexOffset: -500, riseOnHover: true, keyboard: false })
      .on('click', () => focusAt(d))
      .bindPopup(() => windPopup(d, w), { offset: [0, -size / 2 + 4], autoPanPadding: [20, 20] })
      .addTo(arrowLayer);
  }
}
/** Viento en una flecha del mapa: de dónde viene, cuánto y cómo te pilla. */
function windPopup(d, w) {
  const r = w.rel;
  const how = r.kind === 'cara' ? `<b class="k-cara">De cara</b>: te frena como ${int(Math.max(0, r.head))} km/h de frente`
    : r.kind === 'favor' ? `<b class="k-favor">A favor</b>: te empuja como ${int(Math.max(0, -r.head))} km/h`
    : `<b class="k-lateral">Cruzado</b> desde la ${r.side}${Math.abs(r.head) >= 3 ? `, algo ${r.head > 0 ? 'de cara' : 'a favor'}` : ''}`;
  return `<div class="wpop"><b>km ${km(d)} · ${hm(at(d))}</b><br>
    💨 ${int(w.wind)} km/h del ${compass(w.windFrom)} · rachas ${int(w.gust)} km/h<br>${how}<br>
    <small class="muted">${int(w.temp)} °C · lluvia ${int(w.rainProb ?? 0)} %</small></div>`;
}
/** Marca un punto de la ruta en el perfil, en el mapa y en las gráficas del tiempo. */
function focusAt(d) {
  S.cursorD = d;
  windBadge();
  S.tCursor = at(d) - S.start;
  const p = R.pointAt(S.track.points, d), w = wxAt(d);
  const g = R.gradeAt(S.track.points, d, 100);
  let txt = `<b>${km(d)} km, ${hm(at(d))}</b> · Elevación: <b>${int(p.es)} m</b><br>Pendiente: ${pct(g)}`;
  if (w && w.wind !== undefined) {
    txt += ` · Temperatura: ${int(w.temp)} °C${w.feels !== null && w.feels !== undefined ? ` (sensación ${int(w.feels)} °C)` : ''}`;
    const comp = Math.abs(w.rel.head) >= 0.5 ? ` (${int(Math.abs(w.rel.head))} km/h de componente)` : '';
    txt += `<br>Viento: ${int(w.wind)} km/h del ${compass(w.windFrom)}, ${w.rel.kind === 'cara' ? 'de cara' : w.rel.kind === 'favor' ? 'favorable' : w.rel.kind === 'poco' ? 'poco viento' : 'lateral'}${comp} · rachas ${int(w.gust)} km/h`;
  }
  document.getElementById('pinfo').innerHTML = txt;
  renderProfile();
  if (map) {
    if (!cursorMarker) cursorMarker = L.circleMarker([p.lat, p.lon], { radius: 8, color: '#fff', weight: 3, fillColor: '#284556', fillOpacity: 1 }).addTo(mapLayer);
    else cursorMarker.setLatLng([p.lat, p.lon]);
  }
  renderCharts();
}

function renderFountains() {
  const el = document.getElementById('fountains');
  if (!el) return;
  const list = S.fountains ? fountains() : [];
  const when = S.fountains ? new Date(S.fountains.at).toLocaleDateString('es-ES') : '';
  el.innerHTML = `<div class="card2"><div class="cardhead"><h3>💧 Fuentes${S.fountains ? ` (${list.length})` : ''}</h3><label class="check sw"><input type="checkbox" id="showfont" ${S.showFont ? 'checked' : ''}> En mapa y perfil</label></div>
    ${S.fLoading ? '<p class="hint">Buscando fuentes de agua en OpenStreetMap… (puede tardar unos segundos por cada 30 km)</p>' : ''}
    ${S.fErr ? `<p class="warn">${esc(S.fErr)}</p>` : ''}
    ${S.fountains ? `<p>${list.length ? `<b>${list.length}</b> fuente${list.length > 1 ? 's' : ''}` : 'Ninguna fuente'} a menos de 500 m de la ruta <span class="muted">(datos de OpenStreetMap del ${when})</span>.
      <button class="linkbtn" data-act="fuentes-reload">Buscar las más recientes</button></p>
      ${list.length ? `<details class="fuentes-det" data-sec="fuentes" ${S.open.fuentes ? 'open' : ''}><summary><span class="when-closed">Ver las ${list.length} fuente${list.length > 1 ? 's' : ''}</span><span class="when-open">Ocultar la lista</span></summary>
        <ul class="mini-list fuentes">${list.map((f) => `<li class="tappable"><button class="sv-item" data-act="fuente-go" data-d="${f.d}">
        <b>km ${km(f.d)} · ${esc(f.name || f.kind)}</b><small class="muted">${hm(at(f.d))} · ${f.off < 30 ? 'en la ruta' : `a ${int(f.off)} m de la ruta`}${f.name ? ` · ${f.kind.toLowerCase()}` : ''}${f.unsure ? ' · puede no tener agua siempre' : ''}</small></button></li>`).join('')}</ul></details>
        <p class="hint">Son las que alguien ha marcado como agua potable en OpenStreetMap: puede faltar alguna o estar cerrada. Si conoces una que no sale, se puede añadir en openstreetmap.org.</p>` : ''}`
      : (!S.fLoading && !S.fErr ? '<p class="hint">Aún no se han buscado.</p>' : '')}</div>`;
}

function renderClimbs() {
  const el = document.getElementById('climbs');
  if (!S.climbs.length) { el.innerHTML = '<p class="hint">Sin subidas: nada que suba 20 m o más al 3 % o más.</p>'; return; }
  const list = shown();
  const n = (w) => R.climbFilter(S.climbs, w).length;
  if (S.climbSel === null || S.climbSel === undefined || !S.climbs[S.climbSel] || !list.includes(S.climbs[S.climbSel])) {
    const h = list.reduce((b, c) => (!b || c.gain > b.gain ? c : b), null);
    S.climbSel = h ? S.climbs.indexOf(h) : null;
  }
  el.innerHTML = `<h3>Subidas ${list.length}</h3>
    <div class="seg tabs3">${[['todas', 'Todas'], ['medianas', 'Medianas y grandes'], ['grandes', 'Solo grandes']].map(([k, l]) => `<button data-climbview="${k}" class="${S.climbView === k ? 'on' : ''}">${l} (${n(k)})</button>`).join('')}</div>
    <details class="more"><summary>Cómo se calculan</summary><p class="hint">Se buscan en dos escalas. <b>Puertos</b>: sobre el perfil suavizado, de un punto bajo a una cima, aunque por el camino haya bajaditas (hasta 35 m o el 30 % de lo subido, como mucho 80 m); así una subida larga que va «a escalones» cuenta entera. <b>Repechos</b>: las subidas cortas que quedan fuera de los puertos.
      El inicio y el final son los que dan más peso a la subida (desnivel × pendiente): un llano largo delante o detrás queda fuera.
      Cuentan desde 40 m al 2,5 %, los repechos pequeños desde 20 m al 3 % (en «Todas») y los puertos tendidos desde 150 m al 2 % o 200 m al 1,5 %.
      La categoría sale de longitud × pendiente media, como en Strava: 4ª desde 8.000 (p. ej. 2 km al 4 %), 3ª desde 16.000, 2ª desde 32.000, 1ª desde 64.000 y especial desde 80.000.</p></details>
    ${list.length ? `<div class="climbs-row">${list.map((c) => {
      const w = wxAt(c.end), i = S.climbs.indexOf(c);
      return `<button class="climb${i === S.climbSel ? ' sel' : ''}" data-act="climb-go" data-i="${i}" data-d="${c.start}"><span class="n" style="background:${catColor(c)};color:${catInk(c)}">${climbNo(c)}</span><span>${climbName(c) ? `<b class="cname">${esc(climbName(c))}</b>` : ''}<b>km ${km(c.start)}</b>
        <small>${km(c.length)} km · ${pct(c.avg)} · ${int(c.gain)} m</small><small>${hm(at(c.start))} → ${hm(at(c.end))}${w && w.wind !== undefined ? ` · ${int(w.temp)} °C` : ''}</small></span></button>`;
    }).join('')}</div>${climbCard()}` : '<p class="hint">Ninguna con este filtro.</p>'}`;
}
/** Ficha de la subida elegida: datos, tramos más duros y perfil kilómetro a kilómetro con su pendiente. */
function climbCard() {
  const c = S.climbs[S.climbSel];
  if (!c) return '';
  const P = S.track.points, det = R.climbDetail(P, c), k = catOf(c);
  const what = c.kind === 'puerto' || c.gain >= 100 ? 'Puerto' : 'Repecho';
  const hard = [det.hardest1k && `Kilómetro más duro: <b>${pct(det.hardest1k.grade)}</b> (km ${km(det.hardest1k.d0)}–${km(det.hardest1k.d1)})`,
    det.hardest500 && `500 m más duros: <b>${pct(det.hardest500.grade)}</b>`, `Rampa máx.: <b>${pct(c.max)}</b> (100 m)`].filter(Boolean);
  const inWalls = S.walls.filter((w) => w.start < c.end && w.end > c.start);
  if (inWalls.length) hard.push(`<span class="wallnote">Muros (más del 12 %): ${inWalls.map((w) => `km ${km(w.start)} · ${nf1.format(w.avg * 100)} % · ${int(Math.round(w.length / 10) * 10)} m`).join('; ')}</span>`);
  // perfil del puerto: barras por tramo, coloreadas por pendiente y con el % encima
  const W = 640, H = 220, L = 34, Rr = 8, T = 26, B = 30;
  const lo = Math.floor((R.pointAt(P, c.start).es - 10) / 50) * 50, hi = Math.ceil((c.top + 25) / 50) * 50;
  const x = (d) => L + ((d - c.start) / (c.end - c.start || 1)) * (W - L - Rr), y = (e) => T + (1 - (e - lo) / (hi - lo || 1)) * (H - T - B);
  let bars = '';
  for (const s of det.splits) {
    const e0 = R.pointAt(P, s.d0).es, e1 = R.pointAt(P, s.d1).es, col = R.gradeColor(s.grade);
    let pts = `${x(s.d0)},${H - B} `;
    for (let d = s.d0; d < s.d1; d += 25) pts += `${x(d).toFixed(1)},${y(R.pointAt(P, d).es).toFixed(1)} `;
    pts += `${x(s.d1)},${y(e1)} ${x(s.d1)},${H - B}`;
    bars += `<polygon points="${pts}" fill="${col}" stroke="var(--card)" stroke-width="1.5"/>`;
    if (x(s.d1) - x(s.d0) > 26) bars += `<text x="${(x(s.d0) + x(s.d1)) / 2}" y="${Math.min(y(e0), y(e1)) - 6}" text-anchor="middle" class="pc">${nf1.format(s.grade * 100)}</text>`;
  }
  const ticks = [];
  for (let e = lo; e <= hi; e += Math.max(50, Math.ceil((hi - lo) / 4 / 50) * 50)) ticks.push(`<line x1="${L}" x2="${W - Rr}" y1="${y(e)}" y2="${y(e)}" stroke="var(--line)"/><text x="${L - 4}" y="${y(e) + 4}" text-anchor="end">${e}</text>`);
  let lastX = -99;
  const kms = det.splits.map((s) => { const xx = x(s.d0); if (xx - lastX < 34 || x(c.end) - xx < 40) return ''; lastX = xx; return `<text x="${xx}" y="${H - B + 14}" text-anchor="middle">${km(s.d0)}</text>`; }).join('') + `<text x="${x(c.end)}" y="${H - B + 14}" text-anchor="end">${km(c.end)}</text>`;
  return `<div class="climbcard">
    <div class="cc-head"><span class="n" style="background:${catColor(c)};color:${catInk(c)}">${climbNo(c)}</span><div>${climbName(c) ? `<b class="ccname">${esc(climbName(c))}</b>` : ''}<b>${what} ${k ? `de ${R.catLabel(k).toLowerCase()}` : 'sin categoría'}</b> <button class="linkbtn small" data-act="climb-rename" data-i="${S.climbs.indexOf(c)}">${climbName(c) ? 'Cambiar nombre' : 'Ponerle nombre'}</button>
      <small>km ${km(c.start)} → ${km(c.end)} · ${km(c.length)} km al ${pct(c.avg)} · ${int(c.gain)} m · cima a ${int(c.top)} m</small>
      <small>Pasas de ${hm(at(c.start))} a ${hm(at(c.end))} (${dur(at(c.end) - at(c.start))})</small></div></div>
    <p class="cc-hard">${hard.join(' · ')}</p>
    <svg class="climbsvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Perfil de la subida con la pendiente de cada tramo">${ticks.join('')}${bars}${kms}</svg>
    <div class="legend"><span><i style="background:var(--g1)"></i>&lt; 3 %</span><span><i style="background:var(--g2)"></i>3-6 %</span><span><i style="background:var(--g3)"></i>6-9 %</span><span><i style="background:var(--g4)"></i>9-12 %</span><span><i style="background:var(--g5)"></i>&gt; 12 %</span><span class="muted">Tramos de ${det.splits.length && det.splits[0].d1 - det.splits[0].d0 >= 950 ? '1 km' : `${int(det.splits[0]?.d1 - det.splits[0]?.d0 || 0)} m`}</span></div>
  </div>`;
}

// ---------- Tiempo, avituallamiento y exportar ----------
// ---------- Avituallamiento: despensa, bidones y plan por toma ----------
const K_PANTRY = 'ruta-despensa';
const FUEL_DEF = () => ({ v: 2, bottlesN: 2, bottleMl: 600, drink: 'isot', refillWith: 'agua', mlh: null, refills: [], onlyStock: false, stock: {}, tomas: null });
/** Despensa (global, en este dispositivo): alimentos por defecto con tus cambios y los que añadas, y cuáles usas. */
function pantry() {
  const saved = store.get(K_PANTRY, null) || {};
  const edits = saved.edits || {}, own = saved.own || [];
  const list = [...R.FOODS_DEFAULT.map((f) => ({ ...f, ...(edits[f.id] || {}) })), ...own];
  const on = saved.on || { gel: true, gelcaf: true, barrita: true, platano: true, gomi: true, sales: true };
  return list.map((f) => ({ ...f, on: !!on[f.id] }));
}
function savePantry(fn) { const saved = store.get(K_PANTRY, null) || {}; fn(saved); store.set(K_PANTRY, saved); }
const foodsById = () => Object.fromEntries(pantry().map((f) => [f.id, f]));
const fuel = () => (S.fuel ||= FUEL_DEF());
/** Tomas guardadas con el formato anterior ({ms, grams, what}): se pasan al nuevo sin perderlas. */
function migrateFuel() {
  if (!S.custom || (S.fuel && S.fuel.tomas)) { S.custom = null; return; }
  const byId = foodsById(), map = { gel: 'gel', bar: 'barrita', bid: 'isot', fruta: 'platano' };
  const F = fuel();
  F.tomas = S.custom.map((c) => {
    const f = byId[map[c.what]];
    const food = f ? { ...f, hc: c.grams || f.hc } : { id: 'gen', name: c.label || 'Toma', abbr: (c.label || 'Toma').slice(0, 6), icon: '🍴', kind: 'gel', hc: c.grams || 0, na: 0, caf: 0 };
    return { ms: c.ms, items: [{ id: food.id, n: 1, food }] };
  });
  S.custom = null;
}
const meanTemp = () => { const a = (S.along || []).filter((w) => w.temp !== undefined && w.temp !== null); return a.length ? a.reduce((x, w) => x + w.temp, 0) / a.length : null; };
const mlPerHour = () => fuel().mlh || R.drinkPerHour(meanTemp());
/** Avituallamientos de la carrera (waypoints «Avituallamiento oficial»): dónde, a qué hora y qué haces en cada uno. */
const FOOD_AT = [['no', 'Paso sin comer'], ['mio', 'Como lo mío'], ['suyo', 'Como de lo que dan']];
function stations() {
  return S.wps.map((w, i) => ({ w, i })).filter(({ w }) => w.type === 'oficial' && w.d <= S.track.distance)
    .map(({ w, i }) => ({ i, d: w.d, ms: R.timeAt(S.track.points, S.tl.t, w.d), name: w.name, food: w.food || 'no', water: w.water !== false }));
}
const stationRefills = () => stations().filter((x) => x.water && x.ms > 0 && x.ms < S.tl.total);
function drinkObj() {
  const F = fuel(), byId = foodsById();
  return R.drinkPlan(S.tl.total, { mlh: mlPerHour(), bottles: R.makeBottles(F.bottlesN, F.bottleMl, byId[F.drink]), refills: [...F.refills.map((r) => r.ms), ...stationRefills().map((x) => x.ms)], refill: byId[F.refillWith] });
}
const cafMax = () => (S.pace.mode === 'power' ? 3 * S.pace.rider : 200);
/** Tomas: las tuyas (si has tocado alguna) o el plan automático con tu despensa. */
function feeding() {
  const F = fuel(), byId = foodsById(), P = S.track.points, T = S.tl.total;
  let tomas;
  if (F.tomas) tomas = F.tomas.map((x) => ({ ...x, ms: Math.min(x.ms, T), items: x.items.map((it) => ({ ...it, food: it.food || byId[it.id] })) }));
  else {
    const foods = pantry().filter((f) => f.on && f.kind !== 'bebida');
    tomas = R.fuelPlan(P, S.tl.t, { gph: S.gph, everyMin: S.every, smart: S.feedMode === 'smart', foods, stock: F.onlyStock ? F.stock : null, drink: drinkObj(), cafMax: cafMax(), tempC: meanTemp(), stations: stations() })
      .map((x) => ({ ...x, items: x.items.map((it) => ({ ...it, food: it.id === R.AVIT_FOOD.id ? { ...R.AVIT_FOOD, hc: it.hc } : byId[it.id] })) }));
  }
  return tomas.map((x) => ({ ...x, d: R.distAtTime(P, S.tl.t, x.ms), grams: x.items.reduce((a, it) => a + (it.food?.hc || 0) * it.n, 0) }));
}
const tomaLabel = (f) => R.fuelLabel(f.items, foodsById());
const tomaIcons = (f) => f.items.filter((it) => it.food).map((it) => it.food.icon).join('') || '🍴';
/** Pasa a lista propia (la primera vez que se toca una toma), con una copia de cada alimento. */
function own() { const F = fuel(); if (!F.tomas) F.tomas = feeding().map((f) => ({ ms: f.ms, items: f.items.map((it) => ({ id: it.id, n: it.n, food: it.food })) })); return F.tomas; }
/** Si hay tomas propias, pregunta antes de rehacer el plan. */
/** Un alimento propio desaparece: la bebida y el relleno vuelven a los de siempre y se olvidan sus unidades. */
function dropFood(id) { const F = fuel(); if (F.drink === id) F.drink = 'isot'; if (F.refillWith === id) F.refillWith = 'agua'; if (F.stock) delete F.stock[id]; }
const keepOwn = () => !fuel().tomas || confirm('Esto rehace el plan automático y pierdes los cambios que has hecho en las tomas. ¿Seguir?');

// ---------- Gráficas del tiempo en la ruta ----------
const CHARTS = {
  viento: { title: 'Viento', series: [['wind', 'Viento', 'km/h'], ['gust', 'Rachas', 'km/h']] },
  temp: { title: 'Temperatura', series: [['temp', 'Temperatura', '°C'], ['feels', 'Sensación térmica', '°C']] },
  lluvia: { title: 'Precipitación y nubes', series: [['rainProb', 'Prob. precipitación', '%'], ['clouds', 'Cobertura de nubes', '%']], range: [0, 100] },
  humedad: { title: 'Humedad y punto de rocío', series: [['hum', 'Humedad', '%'], ['dew', 'Punto de rocío', '°C']] },
  uv: { title: 'Índice UV y luz diurna', series: [['uv', 'Índice UV', '']], daylight: true },
  mm: { title: 'Lluvia acumulada por hora', series: [['rain', 'Precipitación', 'mm']], min0: true },
};
const CW = 360, CH = 190, CP = { l: 34, r: 10, t: 24, b: 8 };
const KIND_BG_STD = { cara: '#f3b4ae', lateral: '#f8d2ab', favor: '#a9dcb8', poco: '#dfe3e8' };
const KIND_BG_CB = { cara: '#f2c2a0', lateral: '#f5e3a0', favor: '#a9cbe6', poco: '#dfe3e8' };
const KIND_BG = new Proxy({}, { get: (_, k) => (S.cb ? KIND_BG_CB : KIND_BG_STD)[k] });
const SERIES_COLOR = ['var(--accent)', '#e8711a'];
function niceTicks(lo, hi, n = 4) {
  const span = hi - lo || 1, raw = span / n, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw);
  const a = Math.floor(lo / step) * step, out = [];
  for (let v = a; ; v += step) { out.push(+v.toFixed(6)); if (v >= hi - step * 1e-6) break; }
  return out;
}
function chartSvg(id) {
  const c = CHARTS[id], A = S.along.filter((w) => w.wind !== undefined), total = S.tl.total;
  const tx = (ms) => CP.l + (ms / total) * (CW - CP.l - CP.r);
  const vals = c.series.flatMap(([k]) => A.map((w) => w[k]).filter((v) => v !== null && v !== undefined));
  if (!vals.length) return '<p class="hint">Sin datos para esta gráfica.</p>';
  let lo = c.range ? c.range[0] : Math.min(...vals), hi = c.range ? c.range[1] : Math.max(...vals);
  if (c.min0 || id === 'uv' || id === 'viento') lo = 0;
  if (hi - lo < 1) hi = lo + 1;
  const ticks = niceTicks(lo, hi);
  lo = ticks[0]; hi = ticks[ticks.length - 1];
  const y = (v) => CP.t + (1 - (v - lo) / (hi - lo)) * (CH - CP.t - CP.b);
  const base = CH - CP.b;
  let g = '';
  // perfil de fondo coloreado por el viento
  if (S.bgProfile) {
    const t = S.track, P = t.points, N = 160, eh = (t.maxEle - t.minEle) || 1;
    const ey = (e) => base - ((e - t.minEle) / eh) * (base - CP.t) * 0.85;
    for (let k = 0; k < N; k++) {
      const d1 = (k / N) * t.distance, d2 = ((k + 1) / N) * t.distance, w = wxAt((d1 + d2) / 2);
      const x1 = tx(R.timeAt(P, S.tl.t, d1)), x2 = tx(R.timeAt(P, S.tl.t, d2));
      g += `<polygon points="${x1.toFixed(1)},${base} ${x1.toFixed(1)},${ey(R.pointAt(P, d1).es).toFixed(1)} ${x2.toFixed(1)},${ey(R.pointAt(P, d2).es).toFixed(1)} ${x2.toFixed(1)},${base}" fill="${KIND_BG[w?.rel?.kind] || '#dde3e8'}" stroke="none" opacity=".75"/>`;
    }
  }
  if (c.daylight) A.forEach((w, i) => { if (i < A.length - 1 && w.isDay) g += `<rect x="${tx(w.eta - S.start)}" y="${CP.t - 9}" width="${tx(A[i + 1].eta - S.start) - tx(w.eta - S.start) + .5}" height="5" fill="#f5c518"/>`; });
  const grid = ticks.map((v) => `<line x1="${CP.l}" x2="${CW - CP.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${CP.l - 4}" y="${y(v) + 3.5}" text-anchor="end">${nf1.format(v).replace(/,0$/, '')}</text>`).join('');
  // horas arriba: salida, cada hora en punto y llegada
  const hours = [[0, hm(S.start)]];
  for (let h = Math.ceil(S.start / 3600000) * 3600000; h < S.start + total; h += 3600000) if (tx(h - S.start) - tx(0) > 30 && tx(total) - tx(h - S.start) > 30) hours.push([h - S.start, hm(h)]);
  hours.push([total, hm(S.start + total)]);
  const hl = hours.map(([ms, l], i) => `<line x1="${tx(ms)}" x2="${tx(ms)}" y1="${CP.t}" y2="${base}" stroke="var(--line)" stroke-dasharray="2 3"/><text x="${tx(ms)}" y="${CP.t - 12}" text-anchor="${i === hours.length - 1 ? 'end' : i ? 'middle' : 'start'}">${l}</text>`).join('');
  const lines = c.series.map(([k], si) => {
    const pts = A.filter((w) => w[k] !== null && w[k] !== undefined).map((w) => `${tx(w.eta - S.start).toFixed(1)},${y(w[k]).toFixed(1)}`).join(' ');
    return `<polyline points="${pts}" fill="none" stroke="${SERIES_COLOR[si]}" stroke-width="2.2" ${si ? 'stroke-dasharray="5 4"' : ''} stroke-linejoin="round"/>`;
  }).join('');
  let cur = '';
  if (S.tCursor !== null) {
    const x = tx(S.tCursor);
    cur = `<line x1="${x}" x2="${x}" y1="${CP.t}" y2="${base}" stroke="var(--muted)"/>` + c.series.map(([k], si) => {
      const v = valueAt(k, S.tCursor);
      return v === null ? '' : `<circle cx="${x}" cy="${y(v)}" r="4.5" fill="${SERIES_COLOR[si]}" stroke="#fff" stroke-width="1.5"/>`;
    }).join('');
  }
  return `<svg class="wchart" viewBox="0 0 ${CW} ${CH}" role="img" aria-label="${esc(c.title)}">${g}${grid}${hl}${lines}${cur}</svg>`;
}
/** Valor de una serie en el instante ms (desde la salida), interpolando entre puntos de previsión. */
function valueAt(k, ms) {
  const A = S.along.filter((w) => w[k] !== null && w[k] !== undefined);
  if (!A.length) return null;
  const t = S.start + ms;
  if (t <= A[0].eta) return A[0][k];
  for (let i = 1; i < A.length; i++) if (A[i].eta >= t) { const f = (t - A[i - 1].eta) / (A[i].eta - A[i - 1].eta || 1); return A[i - 1][k] + (A[i][k] - A[i - 1][k]) * f; }
  return A[A.length - 1][k];
}
function chartsHtml() {
  const ms = S.tCursor ?? null;
  const dAt = (m) => { const P = S.track.points, t = S.tl.t; let i = 1; while (i < t.length - 1 && t[i] < m) i++; const f = (m - t[i - 1]) / (t[i] - t[i - 1] || 1); return P[i - 1].d + (P[i].d - P[i - 1].d) * f; };
  const fmt = (v, u) => `${u === '°C' || u === 'mm' ? nf1.format(v) : int(v)}${u ? (u === '%' ? ' %' : ' ' + u) : ''}`;
  const blocks = S.charts.map((id, ci) => {
    const c = CHARTS[id];
    const read = ms !== null ? `<p class="readout">${km(dAt(ms))} km, ${hm(S.start + ms)} · ${c.series.map(([k, l, u]) => { const v = valueAt(k, ms); return v === null ? '' : `${l}: <b>${fmt(v, u)}</b>`; }).filter(Boolean).join(' · ')}</p>`
      : '<p class="readout muted">Toca o arrastra en la gráfica para ver el valor en cada momento.</p>';
    return `<div class="wblock">
      <div class="whead"><select data-chart="${ci}" aria-label="Cambiar gráfica">${Object.entries(CHARTS).map(([k, v]) => `<option value="${k}" ${k === id ? 'selected' : ''}>${v.title}</option>`).join('')}</select>
        <button class="linkbtn small" data-act="chart-del" data-i="${ci}">Ocultar</button></div>
      <div class="legend">${c.series.map(([, l], si) => `<span><i class="${si ? 'dash' : ''}" style="background:${SERIES_COLOR[si]}"></i>${l}</span>`).join('')}${c.daylight ? '<span><i style="background:#f5c518"></i>Luz diurna</span>' : ''}${S.bgProfile ? ['cara', 'lateral', 'poco', 'favor'].map((k) => sw(KIND_BG[k], `Viento: ${KIND[k].toLowerCase()}`)).join('') : ''}</div>
      ${read}${chartSvg(id)}</div>`;
  }).join('');
  const left = Object.keys(CHARTS).filter((k) => !S.charts.includes(k));
  return `${blocks}<div class="row" style="margin-top:.6rem">${left.length ? `<select id="chart-add" aria-label="Añadir un gráfico"><option value="">+ Añadir un gráfico</option>${left.map((k) => `<option value="${k}">${CHARTS[k].title}</option>`).join('')}</select>
    <button class="linkbtn" data-act="chart-all">Ver todos</button>` : ''}</div>`;
}
function renderCharts() { const el = document.getElementById('wcharts'); if (el && S.along) el.innerHTML = chartsHtml(); }
function chartPick(ev) {
  const svg = ev.target.closest('.wchart');
  const r = svg.getBoundingClientRect();
  const fx = ((ev.clientX - r.left) / r.width) * CW;
  S.tCursor = Math.max(0, Math.min(S.tl.total, ((fx - CP.l) / (CW - CP.l - CP.r)) * S.tl.total));
  renderCharts();
}

/** Sección 4: objetivo, despensa, bidones, plan por toma, totales y lista para llevar. */
function fuelHtml(tomas) {
  const F = fuel(), byId = foodsById(), T = S.tl.total, P = pantry();
  const drink = drinkObj(), tot = R.fuelTotals(tomas, byId, T, { gph: S.gph, drink });
  const target = (S.gph * T) / 3600000, pctHc = Math.min(130, Math.round((tot.hc / (target || 1)) * 100));
  const hrs = T / 3600000, mlh = mlPerHour(), tC = meanTemp();
  const runKm = drink.runOut !== null ? R.distAtTime(S.track.points, S.tl.t, drink.runOut) : null;
  const sts = stations(), stRef = stationRefills(), nRef = F.refills.length + stRef.length;
  // el próximo avituallamiento antes de quedarte sin agua en el que no rellenas: se propone marcarlo
  const stNext = runKm !== null ? sts.filter((x) => !x.water && x.d <= runKm + 300).pop() : null;
  // fuente más cercana después de quedarte sin agua (si las hay)
  const fNext = runKm !== null ? fountains().filter((f) => f.d <= runKm + 300).sort((a, b) => b.d - a.d)[0] || fountains().find((f) => f.d > runKm) : null;
  const opts = [[60, '60 g/h', 'Hasta 2,5 h o ritmo suave'], [90, '90 g/h', 'Marchas y tiradas largas'], [120, '120 g/h', 'Solo con el intestino entrenado']];
  const drinks = P.filter((f) => f.kind === 'bebida'), eatable = P.filter((f) => f.kind !== 'bebida');
  // lista para llevar: unidades por alimento
  const need = {};
  for (const tk of tomas) for (const it of tk.items) { const k = it.food?.id || it.id; if (k === R.AVIT_FOOD.id) continue; need[k] = need[k] || { f: it.food || byId[it.id], n: 0 }; need[k].n += it.n; }
  const pack = Object.values(need).filter((x) => x.f).sort((a, b) => b.n - a.n);
  return `
    <h3>Hidratos por hora</h3>
    <div class="opts">${opts.map(([v, a, b]) => `<button data-gph="${v}" class="${S.gph === v ? 'on' : ''}"><b>${a}</b><small>${b}</small></button>`).join('')}
      <button data-act="gph-manual" class="${![60, 90, 120].includes(S.gph) ? 'on' : ''}"><b>Manual</b><small>${![60, 90, 120].includes(S.gph) ? `${S.gph} g/h` : 'Tu cantidad'}</small></button></div>
    <details class="more"><summary>¿Por qué no te pedimos el peso?</summary><p class="hint">Los hidratos que aprovechas por hora no dependen de lo que pesas, sino de lo que absorbe el intestino, y eso se entrena. Elige según la intensidad de la salida y lo que estés acostumbrado a tomar. Más de 90 g/h, solo si lo has probado entrenando.</p></details>

    <h3>Tu despensa <button class="linkbtn small" data-act="pantry-edit">Elegir y editar</button></h3>
    ${eatable.some((f) => f.on)
      ? `<div class="pantry">${eatable.filter((f) => f.on).map((f) => `<div class="food on"><span class="fi">${f.icon}</span><span><b>${esc(f.name)}</b><small>${f.hc ? `${f.hc} g HC` : f.kind === 'sales' ? `${f.na} mg sodio` : f.caf ? `${f.caf} mg cafeína` : 'sin cantidad'}</small></span><button class="food-x" data-act="pantry-toggle" data-id="${esc(f.id)}" aria-label="Quitar ${esc(f.name)} de la despensa">✕</button></div>`).join('')}</div>
        <p class="hint">Solo salen los que llevas. El plan los reparte por ti. Con «Elegir y editar» añades, cambias nombres y gramos, o quitas alimentos.</p>`
      : '<p class="warn-inline">No has elegido ningún alimento: el plan solo repartirá la bebida. Pulsa «Elegir y editar» para escoger lo que llevas.</p>'}
    ${eatable.some((f) => f.on && !f.hc && f.kind !== 'sales' && f.kind !== 'cafeina') ? '<p class="warn-inline">Hay alimentos sin gramos: no suman a tu nutrición. Ponlos en «Elegir y editar».</p>' : ''}
    <label class="check"><input type="checkbox" id="onlystock" ${F.onlyStock ? 'checked' : ''}> Planificar solo con las unidades que llevo</label>
    ${F.onlyStock ? `<div class="stock">${eatable.filter((f) => f.on).map((f) => `<div class="carry"><b>${f.icon} ${esc(f.name)}</b><span class="stepper"><button class="icon-btn" data-act="stock" data-id="${esc(f.id)}" data-n="-1">−</button><b>${F.stock[f.id] || 0}</b><button class="icon-btn" data-act="stock" data-id="${esc(f.id)}" data-n="1">+</button></span></div>`).join('')}</div>` : ''}

    <h3>Avituallamientos de la carrera</h3>
    ${sts.length ? `<ul class="mini-list stations">${sts.map((x) => `<li><div><b>🏁 ${esc(x.name)}</b><small class="muted">km ${km(x.d)} · ${hm(S.start + x.ms)}</small>
        <div class="strow"><label class="check"><input type="checkbox" data-stwater="${x.i}" ${x.water ? 'checked' : ''}> 💧 Relleno</label>
        <select data-stfood="${x.i}" aria-label="Comida en ${esc(x.name)}">${FOOD_AT.map(([v, l]) => `<option value="${v}" ${x.food === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
        <button class="btn small ghost" data-act="del-wp" data-i="${x.i}" aria-label="Quitar ${esc(x.name)}">✕</button></li>`).join('')}</ul>`
      : '<p class="hint">Si la carrera tiene avituallamientos, apúntalos y el plan los tiene en cuenta: rellenas los bidones allí y, si quieres, comes de lo que dan.</p>'}
    <div class="row"><input id="stkm" type="text" inputmode="decimal" placeholder="Km: 42, 85, 131" aria-label="Kilómetros de los avituallamientos" style="flex:1;min-width:8rem"><button class="btn small" data-act="st-add">Añadir</button></div>
    ${sts.length ? `<p class="hint">«Como lo mío»: paras y la toma cae allí, con lo que llevas. «Como de lo que dan»: esa toma no sale de tus bolsillos (los gramos son lo que te toca hasta la siguiente toma). Ojo: el rato que pares no se suma a las horas de paso.${F.tomas ? ' Con tus propias tomas, los cambios de comida se ven al volver al plan automático.' : ''}</p>` : ''}

    <h3>Bidones y agua</h3>
    <div class="carry"><b>Bidones</b><span class="stepper"><button class="icon-btn" data-act="bottles" data-n="-1" ${F.bottlesN ? '' : 'disabled'}>−</button><b>${F.bottlesN}</b><button class="icon-btn" data-act="bottles" data-n="1">+</button></span>
      <select data-fuel="bottleMl">${[500, 600, 750, 950].map((v) => `<option value="${v}" ${F.bottleMl === v ? 'selected' : ''}>${v} ml</option>`).join('')}</select></div>
    <div class="grid2"><label>Con<select data-fuel="drink">${drinks.map((f) => `<option value="${esc(f.id)}" ${F.drink === f.id ? 'selected' : ''}>${f.icon} ${esc(f.name)}${f.hc ? ` (${f.hc} g/${f.ml} ml)` : ''}</option>`).join('')}</select></label>
      <label>Al rellenar<select data-fuel="refillWith">${drinks.map((f) => `<option value="${esc(f.id)}" ${F.refillWith === f.id ? 'selected' : ''}>${f.icon} ${esc(f.name)}</option>`).join('')}</select></label></div>
    <label class="inline">Bebes <input type="number" data-fuel="mlh" value="${Math.round(mlh)}" min="200" max="1500" step="50" inputmode="numeric" style="width:6rem"> ml/h
      <small class="muted">${F.mlh ? '(tu cantidad)' : `(orientativo${tC !== null ? ` con ${int(tC)} °C de media` : ''})`}</small></label>
    <p class="${drink.runOut !== null ? 'bad' : ''}">${drink.runOut !== null
      ? `Te quedas sin agua hacia el <b>km ${km(runKm)}</b> (${hm(S.start + drink.runOut)}). Para toda la salida necesitas unos ${nf1.format(drink.need / 1000)} l y llevas ${nf1.format(drink.carried / 1000)} l.`
      : `Te llega el agua para toda la salida (unos ${nf1.format(drink.need / 1000)} l${nRef ? `, con ${nRef} relleno${nRef > 1 ? 's' : ''}${stRef.length ? ` (${stRef.length} en avituallamientos)` : ''}` : ''}).`}</p>
    ${drink.runOut !== null && !F.bottlesN ? '<p class="hint">Sin bidones: añade al menos uno arriba.</p>' : ''}
    ${stNext ? `<button class="btn small" data-act="st-water" data-i="${stNext.i}">🏁 Rellenar en el avituallamiento del km ${km(stNext.d)}</button>` : ''}
    ${drink.runOut !== null && F.bottlesN && runKm > 500 ? `<div class="row">${fNext && fNext.d > 300 ? `<button class="btn small" data-act="refill-add" data-d="${fNext.d}">💧 Rellenar en la fuente del km ${km(fNext.d)}</button>` : ''}
      <button class="btn small" data-act="refill-add" data-d="${runKm > 4000 ? runKm - 3000 : runKm * 0.8}">Rellenar en el km ${km(runKm > 4000 ? runKm - 3000 : runKm * 0.8)}${fNext ? '' : ' (en un pueblo o bar)'}</button></div>` : ''}
    ${F.refills.length ? `<ul class="mini-list">${F.refills.map((r, i) => `<li><div><b>💧 Relleno en el km ${km(R.distAtTime(S.track.points, S.tl.t, r.ms))}</b><small class="muted">${hm(S.start + r.ms)} · con ${esc(byId[F.refillWith]?.name || 'agua').toLowerCase()}</small></div><button class="btn small ghost" data-act="refill-del" data-i="${i}" aria-label="Quitar">✕</button></li>`).join('')}</ul>` : ''}

    <h3>Reparto de las tomas</h3>
    <div class="seg narrow"><button data-feedmode="smart" class="${S.feedMode === 'smart' ? 'on' : ''}">Inteligente</button><button data-feedmode="manual" class="${S.feedMode === 'manual' ? 'on' : ''}">Cada X min</button></div>
    <label style="flex-direction:row;align-items:center;gap:.6rem">Una toma cada <select id="every">${[20, 30, 40, 45, 60].map((m) => `<option value="${m}" ${S.every === m ? 'selected' : ''}>${m} min</option>`).join('')}</select></label>
    <details class="more"><summary>Cómo hace el plan</summary><p class="hint">La primera toma a los 25 minutos y después cada ${S.every} minutos${S.feedMode === 'smart' ? ', moviendo cada una hasta 8 minutos para que no caiga en una bajada ni en una rampa dura' : ''}. En cada toma elige uno o dos alimentos de tu despensa para llegar a ${S.gph} g/h, contando lo que bebes; lo que falte o sobre pasa a la siguiente. Sólidos solo en los primeros dos tercios y en llano; geles en las subidas y al final; cafeína a partir de la mitad (como mucho ${int(cafMax())} mg); no repite el mismo alimento dos tomas seguidas; con calor, una pastilla de sales cada hora (cada hora y media si no). Valores orientativos: ajústalos a lo que toleras entrenando.</p></details>
    ${F.tomas ? '<p class="hint">Estás usando tus propias tomas. <button class="linkbtn" data-act="fuel-auto">Volver al plan automático</button></p>' : ''}

    <div class="fuelsum">
      <div class="hcbar"><i style="width:${Math.min(100, pctHc)}%" class="${pctHc < 85 ? 'lo' : pctHc > 115 ? 'hi' : ''}"></i></div>
      <p><b>${int(tot.hc)} g</b> de hidratos de ${int(target)} g (${pctHc} %) · ${nf1.format(tot.hc / hrs)} g/h</p>
      <div class="facts"><div><small>Tomas</small><b>${tomas.length}</b></div><div><small>Sodio</small><b>${int(tot.na / hrs)} mg/h</b></div><div><small>Cafeína</small><b>${int(tot.caf)} mg</b></div></div>
      ${tot.low.length ? `<p class="warn-inline">Te quedas corto en la hora ${tot.low.map((h) => `${h + 1}ª`).join(', ')} (menos del 80 % de lo previsto).</p>` : ''}
      ${tot.caf > cafMax() ? `<p class="warn-inline">Más de ${int(cafMax())} mg de cafeína: mucho para una sola salida.</p>` : ''}
    </div>
    <label class="check"><input type="checkbox" id="feedmap" ${S.feedOnMap ? 'checked' : ''}> Ver las tomas en el perfil (en el mapa, con el botón de capas)</label>
    <details class="fuentes-det tomas-det" data-sec="tomas" ${S.open.tomas ? 'open' : ''}><summary><span class="when-closed">Ver las ${tomas.length} toma${tomas.length === 1 ? '' : 's'}, una por una</span><span class="when-open">Ocultar las tomas</span></summary>
    <ul class="mini-list tomas">${tomas.map((f, i) => `<li class="tappable"><button class="sv-item tomarow" data-act="toma-open" data-i="${i}">
      <span class="ti">${tomaIcons(f)}</span><span class="tt"><b>${hm(S.start + f.ms)} · km ${km(f.d)}</b><small>${f.items.map((it) => `${it.n > 1 ? `${it.n}× ` : ''}${esc(it.food?.name || '?')}`).join(' + ') || 'Nada'}</small><small class="muted">${f.station !== undefined ? `🏁 En el avituallamiento${f.station ? ` ${esc(f.station)}` : ''} · ` : ''}Aviso: «${esc(tomaLabel(f))}»${f.moved ? ` · movida para no caer en ${f.moved === 'bajada' ? 'la bajada' : 'la rampa'}` : ''}</small></span><b class="tg">${int(f.grams)} g</b></button></li>`).join('')}</ul></details>
    <button class="btn" data-act="toma-add">+ Añadir una toma</button>

    <h3>Lista para llevar</h3>
    <ul class="packlist">${pack.map((x) => `<li><span>${x.f.icon}</span><b>${x.n}×</b> ${esc(x.f.name)}</li>`).join('')}
      <li><span>${byId[F.drink]?.icon || '💧'}</span><b>${F.bottlesN}×</b> bidón de ${F.bottleMl} ml con ${esc((byId[F.drink]?.name || 'agua').toLowerCase())}</li>
      ${F.refills.length ? `<li><span>💧</span>${F.refills.length} relleno${F.refills.length > 1 ? 's' : ''} con ${esc((byId[F.refillWith]?.name || 'agua').toLowerCase())}</li>` : ''}</ul>
    <button class="btn small" data-act="pack-copy">Copiar la lista</button>
    <p class="hint">Guía orientativa: los gramos son los habituales de cada alimento; cámbialos por los de tu marca en «Elegir y editar». El sodio y lo que bebes varían mucho de una persona a otra.</p>
    <button class="linkbtn" data-act="feed-off">Quitar el avituallamiento</button>`;
}
/** Panel para cambiar una toma: hora, alimentos (+/−), añadir alimento o quitarla. */
function tomaSheet(i) {
  const tk = feeding()[i];
  if (!tk) return;
  const timeOpts = (sel) => { let o = ''; for (let m = 5; m * 60000 < S.tl.total; m += 5) { const ms = m * 60000; o += `<option value="${ms}" ${Math.abs(ms - sel) < 150000 ? 'selected' : ''}>${hm(S.start + ms)}</option>`; } return o; };
  dialog.innerHTML = `<div class="dlg sheet"><h3>Toma ${i + 1} · km ${km(tk.d)} <button class="linkbtn" data-act="close">✕</button></h3>
    <label class="inline">A las <select data-tomatime="${i}">${timeOpts(tk.ms)}</select></label>
    <ul class="mini-list">${tk.items.map((it, j) => `<li><div><b>${it.food?.icon || ''} ${esc(it.food?.name || '?')}</b><small class="muted">${it.food?.hc || 0} g HC${it.food?.na ? ` · ${it.food.na} mg sodio` : ''}${it.food?.caf ? ` · ${it.food.caf} mg cafeína` : ''}</small></div>
      <span class="stepper"><button class="icon-btn" data-act="toma-item" data-i="${i}" data-j="${j}" data-n="-1">−</button><b>${it.n}</b><button class="icon-btn" data-act="toma-item" data-i="${i}" data-j="${j}" data-n="1">+</button></span></li>`).join('')}</ul>
    <label>Añadir<select data-tomaadd="${i}"><option value="">Elige un alimento…</option>${pantry().filter((f) => f.kind !== 'bebida').map((f) => `<option value="${esc(f.id)}">${f.icon} ${esc(f.name)} (${f.hc} g)</option>`).join('')}</select></label>
    <p class="hint">Aviso en el ciclocomputador: «${esc(tomaLabel(tk))}» · ${int(tk.grams)} g de hidratos</p>
    <div class="row"><button class="btn danger ghost small" data-act="toma-del" data-i="${i}">Quitar esta toma</button><button class="btn primary" data-act="close" style="margin-left:auto">Listo</button></div></div>`;
  if (!dialog.open) dialog.showModal();
}
/** Editor de la despensa: gramos de cada alimento, usarlo o no, añadir los tuyos y volver a los de fábrica. */
function pantrySheet() {
  const keep = dialog.querySelector('.sheet')?.scrollTop || 0;
  dialog.innerHTML = `<div class="dlg sheet"><h3>Alimentos y gramos <button class="linkbtn" data-act="close">✕</button></h3>
    <p class="hint">Pon los valores de tu marca (vienen en el envase). HC = hidratos de carbono por unidad. Los cambios valen para el plan automático; las tomas que ya has cambiado a mano guardan los valores que tenían.</p>
    <div class="pantry-ed">${pantry().map((f) => `<div class="pe"><span class="fi">${f.icon}</span><input class="pe-name" maxlength="30" data-pf="${esc(f.id)}" data-k="name" value="${esc(f.name)}" aria-label="Nombre">
      ${f.kind === 'bebida' ? '' : `<label class="pe-on"><input type="checkbox" data-pon="${esc(f.id)}" ${f.on ? 'checked' : ''}> Lo llevo</label>`}
      <label>HC g<input type="number" min="0" max="150" data-pf="${esc(f.id)}" data-k="hc" value="${f.hc}" inputmode="numeric"></label>
      <label>Sodio mg<input type="number" min="0" max="2000" step="10" data-pf="${esc(f.id)}" data-k="na" value="${f.na}" inputmode="numeric"></label>
      <label>Cafeína mg<input type="number" min="0" max="400" step="5" data-pf="${esc(f.id)}" data-k="caf" value="${f.caf}" inputmode="numeric"></label>
      ${f.kind === 'bebida' ? `<label>ml<input type="number" min="100" max="1000" step="50" data-pf="${esc(f.id)}" data-k="ml" value="${f.ml}" inputmode="numeric"></label>` : ''}
      ${f.id.startsWith('mio-') ? `<button class="linkbtn pe-del" data-act="pantry-del" data-id="${esc(f.id)}">Borrar</button>` : ''}</div>`).join('')}</div>
    <h3>Añadir un alimento tuyo</h3>
    <div class="grid2"><label>Nombre<input id="pn-name" maxlength="30" placeholder="Ej.: Membrillo"></label><label>Icono<select id="pn-icon">${['🍴', '🍪', '🥐', '🍯', '🥔', '🍎', '🧇', '🥤', '⚡'].map((x) => `<option>${x}</option>`).join('')}</select></label>
      <label>Tipo<select id="pn-kind"><option value="solido">Sólido</option><option value="gel">Gel o blando</option><option value="bebida">Bebida (bidón)</option><option value="sales">Sales</option></select></label><label>HC g<input id="pn-hc" type="number" min="0" max="150" value="25" inputmode="numeric"></label></div>
    <div class="row"><button class="btn" data-act="pantry-add">Añadir</button><button class="linkbtn" data-act="pantry-reset" style="margin-left:auto">Volver a los valores de fábrica</button></div></div>`;
  if (!dialog.open) dialog.showModal();
  const sh = dialog.querySelector('.sheet'); if (sh) sh.scrollTop = keep;
}

function renderRest() {
  const el = document.getElementById('rest');
  if (S.view !== 'completa') { el.innerHTML = ''; return; }
  let wxHtml;
  if (S.wxErr) wxHtml = `<p class="warn">${esc(S.wxErr)}</p><button class="btn" data-act="retry">Reintentar</button>`;
  else if (!S.along) wxHtml = '<p class="hint">Cargando la previsión…</p>';
  else wxHtml = `<label class="check"><input type="checkbox" id="bgprof" ${S.bgProfile ? 'checked' : ''}> Perfil de la ruta de fondo</label>
    <div id="wcharts">${chartsHtml()}</div>
    <details class="fact"><summary><b>Ver la tabla</b></summary><div class="wrap-x"><table class="wx"><thead><tr><th>Hora</th><th>Km</th><th></th><th>Temp.</th><th>Lluvia</th><th>Viento (rachas)</th></tr></thead><tbody>
    ${S.along.filter((w) => w.wind !== undefined).map((w) => { const [ic, lab] = R.weatherLabel(w.code); return `<tr><td><b>${hm(w.eta)}</b></td><td class="k">${km(w.d)}</td><td title="${lab}">${ic}</td>
      <td>${int(w.temp)}°</td><td>${int(w.rainProb ?? 0)} %${w.rain >= 0.1 ? ` <small class="muted">${nf1.format(w.rain)} mm</small>` : ''}</td>
      <td><span class="pill ${w.rel.kind}">${KIND[w.rel.kind]}</span> ${int(w.wind)} <small class="muted">(${int(w.gust)}) ${compass(w.windFrom)}</small></td></tr>`; }).join('')}
    </tbody></table></div></details>`;

  const tomas = S.feeding ? feeding() : [];
  const avit = S.feeding ? fuelHtml(tomas) : `<p>Qué comer y beber, cuándo y dónde en tus ${dur(S.tl.total)} de salida, con tus alimentos.</p><button class="btn" data-act="feed-on">Calcular</button>`;

  const name15 = S.name.slice(0, 15);
  el.innerHTML = `
    <details class="sec" id="sec-tiempo" data-sec="tiempo" ${S.open.tiempo ? 'open' : ''}><summary class="sechead"><span class="stepb">3</span><span class="sect"><b>Tiempo en la ruta</b><small>Viento, temperatura, lluvia, humedad y UV, kilómetro a kilómetro</small></span><span class="ver">${S.open.tiempo ? 'Cerrar' : 'Ver'}</span></summary>${wxHtml}</details>
    <details class="sec" id="sec-avit" data-sec="avit" ${S.open.avit ? 'open' : ''}><summary class="sechead"><span class="stepb">4</span><span class="sect"><b>Avituallamiento</b><small>Cuánto comer y beber, y dónde</small></span><span class="ver">${S.open.avit ? 'Cerrar' : 'Ver'}</span></summary>${avit}</details>
    <details class="sec" id="sec-export" data-sec="export" ${S.open.export ? 'open' : ''}><summary class="sechead"><span class="stepb">5</span><span class="sect"><b>Al ciclocomputador y compartir</b><small>Con las tomas y tus waypoints como avisos al llegar</small></span><span class="ver">${S.open.export ? 'Cerrar' : 'Ver'}</span></summary>
    <p>Descarga la ruta con tus waypoints para Garmin Connect, Wahoo, Karoo, iGPSport y otros.</p>
    ${S.wps.length ? `<ul class="mini-list">${S.wps.map((w, i) => `<li><div><b>${wpType(w.type)[1]} ${esc(w.name)}</b><small class="muted">km ${km(w.d)} · ${hm(at(w.d))}</small></div><button class="btn small ghost" data-act="del-wp" data-i="${i}" aria-label="Quitar">✕</button></li>`).join('')}</ul>` : ''}
    <button class="btn small" data-act="addwp">+ Añadir waypoint</button>
    <div class="export" style="margin-top:1rem">
      <label>Nombre de la ruta en el ciclocomputador<input id="expname" maxlength="40" value="${esc(name15)}"></label>
      <label class="check"><input type="checkbox" data-exp="wps" ${S.exp.wps ? 'checked' : ''}> Tus waypoints (${S.wps.length})</label>
      <label class="check"><input type="checkbox" data-exp="climbs" ${S.exp.climbs ? 'checked' : ''}> Inicio de cada subida (${S.climbs.length})</label>
      <label class="check"><input type="checkbox" data-exp="walls" ${S.exp.walls && !S.wallsWhy ? 'checked' : ''} ${S.wallsWhy ? 'disabled' : ''}> Avisos de muro: tramos de más del 12 % (${S.walls.length})</label>
      ${S.wallsWhy ? `<p class="hint">Sin avisos de muro: ${esc(S.wallsWhy)}.</p>` : ''}
      <label class="check"><input type="checkbox" data-exp="tomas" ${S.exp.tomas ? 'checked' : ''} ${S.feeding ? '' : 'disabled'}> Tus avisos de avituallamiento (${tomas.length})</label>
      <label class="check"><input type="checkbox" data-exp="fuentes" ${S.exp.fuentes ? 'checked' : ''}> Fuentes de agua (${fountains().length})</label>
      <label class="check"><input type="checkbox" data-exp="times" ${S.exp.times ? 'checked' : ''}> Horas de paso previstas (para el «compañero virtual»; van con fecha de 2020 para que Garmin las acepte, el ritmo es el mismo)</label>
      <button class="btn primary" data-act="gpx">Descargar .gpx</button>
      <h3 style="margin-top:1rem">Pásasela a tu grupeta</h3>
      <p class="hint">Una ficha en imagen con el mapa del viento, el perfil con las subidas y el tiempo, lista para el grupo de WhatsApp.</p>
      <button class="btn wa" data-act="card">🖼️ Crear la ficha para compartir</button>
      <button class="btn" data-act="chuleta" style="margin-top:.5rem">📋 Chuleta: puertos y comida para llevar</button>
      <label class="check"><input type="checkbox" data-exp="cardgpx" ${S.exp.cardgpx ? 'checked' : ''}> Adjuntar también el .gpx</label>
      <button class="linkbtn" data-act="whatsapp">Enviar solo el texto por WhatsApp</button>
      <h3 style="margin-top:1rem">Enlace del plan</h3>
      <p class="hint">Quien lo abra ve esta misma ruta con tu hora y tu ritmo, sin subir ningún archivo. No se guarda en ningún servidor: va todo dentro del enlace.</p>
      <div class="row"><button class="btn" data-act="link-copy">🔗 Copiar enlace</button><button class="btn" data-act="link-share">Compartir enlace</button></div>
    </div></details>
    <details class="sec" id="sec-compare" data-sec="compare" ${S.open.compare ? 'open' : ''}><summary class="sechead"><span class="stepb">6</span><span class="sect"><b>Después de la salida</b><small>Compara lo previsto con lo que has hecho y afina tu ritmo</small></span><span class="ver">${S.open.compare ? 'Cerrar' : 'Ver'}</span></summary>
      <p class="hint">Sube la actividad que grabó tu ciclocomputador (.fit o .gpx con horas). La app la sitúa sobre esta ruta, te dice cuánto te has desviado de lo previsto y, si quieres, ajusta tu ritmo para la próxima.</p>
      <button class="btn" data-act="ride-pick">Subir mi salida (.fit o .gpx)</button>
      <input type="file" id="ridefile" accept=".gpx,.fit,application/gpx+xml,application/octet-stream" hidden>
      <div id="cmpres">${cmpHtml()}</div>
      ${calList().length ? `<p class="hint">Tienes ${calList().length} salida${calList().length > 1 ? 's' : ''} guardada${calList().length > 1 ? 's' : ''} para calibrar. <button class="linkbtn" data-act="cal-clear">Borrar el historial</button></p>` : ''}
    </details>`;
}

function exportGPX() {
  const name = (document.getElementById('expname')?.value || S.name).trim() || 'Ruta';
  const P = S.track.points, wps = [];
  const pt = (d) => R.pointAt(P, d);
  if (S.exp.wps) S.wps.forEach((w) => { const p = pt(w.d); wps.push({ lat: p.lat, lon: p.lon, name: w.name, desc: `${wpType(w.type)[2]} · km ${km(w.d)}`, sym: wpType(w.type)[3] }); });
  if (S.exp.walls && !S.wallsWhy) S.walls.forEach((w) => {
    const d = Math.max(0, w.start - 150), p = pt(d); // el aviso salta 150 m antes de que empiece
    wps.push({ lat: p.lat, lon: p.lon, name: R.wallLabel(w), desc: `Muro del ${Math.round(w.avg * 100)} por ciento, ${Math.round(w.length)} m, empieza en el km ${km(w.start)}`, sym: 'Danger Area' });
  });
  if (S.exp.climbs) S.climbs.forEach((c, i) => { const p = pt(c.start), nm = climbName(c); wps.push({ lat: p.lat, lon: p.lon, name: nm ? R.garminName(nm) : `Subida ${i + 1}`, desc: `${nm ? `${nm} - ` : ''}${km(c.length)} km al ${pct(c.avg)}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, ''), sym: 'Summit' }); });
  if (S.exp.tomas && S.feeding) {
    feeding().forEach((f) => {
      const p = pt(f.d), onlyDrink = f.items.length && f.items.every((it) => it.food?.kind === 'bebida');
      const desc = `${hm(S.start + f.ms)} · ${f.items.map((it) => `${it.n > 1 ? `${it.n}x ` : ''}${it.food?.name || ''}`).join(' + ')} · ${Math.round(f.grams)} g`.replace(/·/g, '-').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, '');
      wps.push({ lat: p.lat, lon: p.lon, name: tomaLabel(f), desc, sym: onlyDrink ? 'Drinking Water' : 'Food' });
    });
    for (const r of [...fuel().refills, ...stationRefills()]) { const p = pt(R.distAtTime(P, S.tl.t, r.ms)); wps.push({ lat: p.lat, lon: p.lon, name: 'Rellenar agua', desc: hm(S.start + r.ms), sym: 'Drinking Water' }); }
  }
  if (S.exp.fuentes) fountains().forEach((f) => wps.push({ lat: f.lat, lon: f.lon, name: (f.name || f.kind).slice(0, 15), desc: `${f.kind} · km ${km(f.d)}`, sym: 'Drinking Water' }));
  const text = R.toGPX(name, P, wps, S.exp.times ? { startMs: S.start, t: S.tl.t } : {});
  const file = `${name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-') || 'ruta'}.gpx`;
  return { text, file };
}
function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/gpx+xml' }));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function shareText() {
  const t = S.track, end = S.start + S.tl.total;
  const lines = [`🚴 ${S.name}`, `📅 ${dayName(S.start)} ${new Date(S.start).toLocaleDateString('es-ES')} · salida ${hm(S.start)}, llegada ${hm(end)}`,
    `📏 ${km(t.distance)} km · ⛰️ ${int(t.gain)} m+ · ${paceText()}`];
  const h = hardest();
  if (h) lines.push(`🔺 Subida más dura: ${km(h.length)} km al ${pct(h.avg)} (km ${km(h.start)})`);
  if (S.along) {
    const a = S.along.filter((w) => w.wind !== undefined);
    lines.push(`🌡️ ${int(Math.min(...a.map((w) => w.temp)))}-${int(Math.max(...a.map((w) => w.temp)))} °C · 💨 máx. ${int(Math.max(...a.map((w) => w.wind)))} km/h · 🌧️ ${int(Math.max(...a.map((w) => w.rainProb ?? 0)))} %`);
  }
  return lines.join('\n');
}

// ---------- Después de la salida: comparar y calibrar ----------
const K_CAL = 'ruta-calibrado';
const calList = () => { const v = store.get(K_CAL, []); return Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []; };
/** Tu ritmo calibrado para este terreno y modo: la mediana de las últimas 5 salidas sin grupo ni mucho viento de cara. */
function calibrated(terrain, mode) {
  const ok = calList().filter((x) => x.terrain === terrain && x.mode === mode && !x.group && (x.wind === null || x.wind <= 15));
  if (!ok.length) return null;
  const n = Math.min(5, ok.length), md = (k) => R.medianOf(ok.map((x) => x[k]).filter((v) => typeof v === 'number' && Number.isFinite(v)));
  if (mode === 'power') { const f = md('pFlat'), c = md('pClimb'); return Number.isFinite(f) && Number.isFinite(c) ? { n, pFlat: Math.max(60, Math.min(500, Math.round(f))), pClimb: Math.max(60, Math.min(600, Math.round(c))) } : null; }
  const k = md('kmh');
  return Number.isFinite(k) ? { n, kmh: Math.max(10, Math.min(50, Math.round(k * 10) / 10)) } : null;
}
const calNote = () => {
  const c = calibrated(S.pace.terrain, S.pace.mode);
  if (!c) return '';
  const txt = S.pace.mode === 'power' ? `${c.pFlat} W en llano y ${c.pClimb} W en subidas` : `${nf1.format(c.kmh)} km/h de media`;
  return `<div class="calnote">✔ <b>Tu ritmo calibrado</b> (mediana de ${c.n} salida${c.n > 1 ? 's' : ''} en ${R.TERRAIN[S.pace.terrain].label.toLowerCase()}): ${txt}. <button class="linkbtn" data-act="cal-use">Usarlo</button></div>`;
};
function cmpHtml() {
  const X = S.cmp;
  if (!X) return '';
  const { c, fit, head } = X, pc = c.ratio - 1, sign = (v) => `${v > 0 ? '+' : ''}${nf1.format(v)}`;
  const p = S.pace, np = fit.pace;
  const fitTxt = p.mode === 'power' ? `Con lo que has hecho, tus vatios serían <b>${np.pFlat} W en llano y ${np.pClimb} W en subidas</b> (ahora: ${p.pFlat} y ${p.pClimb}).`
    : `Con lo que has hecho, tu media en llano sería de <b>${nf1.format(np.kmh)} km/h</b> (ahora: ${nf1.format(p.kmh)}).`;
  const blocked = X.group || (head !== null && head > 15);
  const stopsNear = [0, 5, 10, 15].reduce((b, v) => (Math.abs(v - c.stopsPH) < Math.abs(b - c.stopsPH) ? v : b), 0);
  return `<div class="cmp">
    <p><b>${esc(X.name)}</b> · ${dayShort(c.t0)} · ${km(c.dB - c.dA)} km reconocidos</p>
    <div class="facts"><div><small>Previsto</small><b>${dur(c.planMoving)}</b></div><div><small>Real</small><b>${dur(c.realMoving)}</b></div><div><small>Diferencia</small><b class="${Math.abs(pc) > 0.08 ? 'bad' : ''}">${sign(pc * 100)} %</b></div></div>
    <p class="hint">Tiempos en movimiento (sin contar paradas). Parado: <b>${dur(c.stopsMs)}</b> (${nf1.format(c.stopsPH)} min por hora).${c.watts !== null ? ` Potencia media real: <b>${int(c.watts)} W</b>.` : ''}${head !== null ? ` Viento de cara medio previsto ese día: ${int(head)} km/h.` : ''}</p>
    ${c.warn.map((w) => `<p class="warn">${esc(w)}</p>`).join('')}
    ${c.rows.length ? `<div class="wrap-x"><table class="wx cmptab"><thead><tr><th>Subida</th><th>Prev.</th><th>Real</th><th></th>${c.rows.some((r) => r.watts !== null) ? '<th>W</th>' : ''}</tr></thead><tbody>
      ${c.rows.map((r) => { const cl = S.climbs[r.i]; return `<tr><td><b>${climbNo(cl)}</b> ${esc(climbName(cl) || `km ${km(cl.start)}`)}</td><td>${dur(r.planMs)}</td><td>${dur(r.realMs)}</td><td class="${Math.abs(r.pct) > 10 ? 'bad' : ''}">${sign(r.pct)} %</td>${c.rows.some((x) => x.watts !== null) ? `<td>${r.watts !== null ? int(r.watts) : ''}</td>` : ''}</tr>`; }).join('')}</tbody></table></div>` : ''}
    <p>${fitTxt}</p>
    <label class="check"><input type="checkbox" id="cmpgroup" ${X.group ? 'checked' : ''}> Fue en grupo (ir a rueda cambia mucho el ritmo)</label>
    ${blocked ? `<p class="hint">${X.group ? 'Al ser en grupo' : 'Con tanto viento de cara'}, esta salida no se guardará en tu historial para calibrar; sí puedes usarla ahora.</p>` : '<p class="hint">Se guardará en tu historial: con 2 o 3 salidas, la app te ofrecerá tu ritmo calibrado.</p>'}
    <div class="row"><button class="btn primary" data-act="cmp-apply">Usar este ritmo</button>${c.stopsPH >= 3 ? `<button class="btn" data-act="cmp-stops" data-v="${stopsNear}">Poner ${stopsNear} min/h de paradas</button>` : ''}</div>
    <p class="hint">El viento no entra en el cálculo del tiempo: una salida con mucho viento sale más lenta de lo que eres.</p></div>`;
}
async function readRide(file) {
  try {
    const isFit = /\.fit$/i.test(file.name);
    const ride = isFit ? R.parseRideFIT(await file.arrayBuffer()) : R.parseRideGPX(await file.text());
    if (ride.length < 10) throw new Error(isFit ? 'el archivo no trae puntos con posición y hora' : 'el archivo no trae horas: es una ruta, no una actividad grabada');
    const tl0 = R.timeline(S.track.points, { ...paceOpts(), stopsPerHour: 0, stopsMin: 0 });
    const c = R.compareRide(S.track.points, tl0, ride, S.climbs);
    const sameDay = startOfDay(c.t0) === startOfDay(S.start);
    const a = (S.along || []).filter((w) => w.wind !== undefined);
    const head = sameDay && a.length ? a.reduce((x, w) => x + Math.max(0, w.rel.head), 0) / a.length : null;
    S.cmp = { c, fit: R.fitPace(S.track.points, c.dA, c.dB, c.realMoving, S.pace), head, name: file.name.replace(/\.(fit|gpx)$/i, ''), group: false };
    S.open.compare = true; update();
    document.getElementById('cmpres')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) { toast(`No se ha podido comparar: ${e.message}`, true); }
}
function cmpApply() {
  const X = S.cmp; if (!X) return;
  const np = X.fit.pace, save = !X.group && (X.head === null || X.head <= 15) && !X.c.warn.length && !X.saved;
  if (save) {
    X.saved = true; // si se pulsa dos veces no se duplica la salida en el historial
    const list = calList();
    list.push({ at: Date.now(), name: X.name, terrain: np.terrain, mode: np.mode, kmh: np.kmh ?? null, pFlat: np.pFlat ?? null, pClimb: np.pClimb ?? null, wind: X.head === null ? null : Math.round(X.head), group: false });
    store.set(K_CAL, list.slice(-12));
  }
  S.pace = { ...S.pace, ...np }; retime(); update();
  toast(save ? 'Ritmo actualizado y guardado en tu historial' : X.saved ? 'Ritmo actualizado' : 'Ritmo actualizado (no se guarda en el historial)');
}

// ---------- Chuleta (puertos y comida en una imagen estrecha) ----------
const CHU = { blob: null, url: '' };
async function openChuleta() {
  dialog.innerHTML = '<div class="dlg"><h3>Chuleta <button class="linkbtn" data-act="close">✕</button></h3><p class="hint">Preparando la imagen…</p></div>';
  if (!dialog.open) dialog.showModal();
  try {
    const P = S.track.points, F = fuel();
    const puertos = R.climbFilter(S.climbs, 'medianas').map((c) => ({
      n: climbNo(c), name: climbName(c) || `Subida ${climbNo(c)}`, km0: c.start / 1000, km1: c.end / 1000, len: c.length, avg: c.avg, gain: c.gain, t0: at(c.start), t1: at(c.end), color: catColor(c),
      walls: S.walls.filter((w) => w.start < c.end && w.end > c.start).map((w) => `km ${km(w.start)} (${Math.round(w.avg * 100)} %)`) }));
    const items = [];
    if (S.feeding) for (const f of feeding()) items.push({ km: f.d, ms: S.start + f.ms, icon: [...tomaIcons(f)].slice(0, 2).join(''), title: f.items.map((it) => `${it.n > 1 ? `${it.n}× ` : ''}${it.food?.name || '?'}`).join(' + ') || 'Comer', sub: `${int(f.grams)} g de hidratos` });
    const fts = fountains();
    for (const f of fts) items.push({ km: f.d, ms: at(f.d), icon: '💧', title: f.name || f.kind, sub: f.off < 30 ? 'en la ruta' : `a ${int(f.off)} m de la ruta` });
    const refills = S.feeding ? [...F.refills.map((r) => r.ms), ...stationRefills().map((x) => x.ms)].map((ms) => ({ d: R.distAtTime(P, S.tl.t, ms), ms: S.start + ms })) : [];
    for (const r of refills) items.push({ km: r.d, ms: r.ms, icon: '🔄', title: 'Rellenar bidones', sub: `con ${(foodsById()[F.refillWith]?.name || 'agua').toLowerCase()}` });
    if (S.feeding) { const dr = drinkObj(); if (dr.runOut !== null) { const d = R.distAtTime(P, S.tl.t, dr.runOut); items.push({ km: d, ms: S.start + dr.runOut, icon: '⚠️', title: 'Aquí se te acaba el agua', sub: 'busca dónde rellenar' }); } }
    items.sort((a, b) => a.km - b.km);
    const { blob } = await buildCheatSheet({
      name: S.name, club: 'Club Ciclista Monzón', start: S.start, total: S.tl.total, track: S.track, tl: S.tl, puertos, items,
      marks: { tomas: S.feeding ? feeding().map((f) => f.d) : [], aguas: [...fts.map((f) => f.d), ...refills.map((r) => r.d)], muros: S.walls.map((w) => [w.start, w.end]) },
      footer: `Planificada con la app del Club Ciclista Monzón · ${new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}` });
    if (CHU.url) URL.revokeObjectURL(CHU.url);
    CHU.blob = blob; CHU.url = URL.createObjectURL(blob);
    if (!dialog.open) return;
    dialog.innerHTML = `<div class="dlg cardlg"><h3>Chuleta <button class="linkbtn" data-act="close">✕</button></h3>
      <p class="hint">Para llevarla en el móvil, pegada al cuadro o impresa: puertos con su hora de paso y todo lo de comer y beber por kilómetro.</p>
      <div class="cardprev"><img src="${CHU.url}" alt="Chuleta de la ruta: puertos, comida y agua"></div>
      <button class="btn wa block" data-act="chu-share">Compartir</button>
      <button class="btn block" data-act="chu-save">Descargar la imagen</button></div>`;
  } catch (e) { dialog.innerHTML = `<div class="dlg"><h3>Chuleta <button class="linkbtn" data-act="close">✕</button></h3><p class="warn">No se ha podido crear la imagen (${esc(e.message)}).</p></div>`; }
}
const chuName = () => `chuleta-${S.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-') || 'ruta'}.png`;
async function shareChuleta() {
  if (!CHU.blob) return;
  const files = [new File([CHU.blob], chuName(), { type: 'image/png' })];
  try {
    if (navigator.canShare?.({ files })) await navigator.share({ title: `Chuleta · ${S.name}`, files });
    else { saveBlob(chuName(), CHU.blob); toast('Este navegador no comparte imágenes: la he descargado'); }
  } catch (err) { if (err.name !== 'AbortError') { saveBlob(chuName(), CHU.blob); toast('No se ha podido compartir: imagen descargada'); } }
}

// ---------- Enlace del plan ----------
/** Enlace que contiene la ruta entera y tus ajustes (en el sentido de la marcha; el tramo elegido va aparte). */
async function planLink() {
  if (typeof CompressionStream !== 'function') throw new Error('este navegador es demasiado antiguo para crear el enlace');
  const plan = { name: S.name.slice(0, 60), start: S.start, pace: S.pace, range: S.range, cnames: S.cnames,
    wps: S.wps.map((w) => ({ d: Math.round(w.d), type: w.type, name: w.name, ...(w.type === 'oficial' ? { food: w.food || 'no', water: w.water !== false } : {}) })) };
  const code = await R.encodePlan(plan, S.full.points, { max: 250 });
  return `${location.href.split('#')[0]}#p=${code}`;
}
async function linkAction(share) {
  try {
    const url = await planLink(), kb = (url.length / 1000).toFixed(1).replace('.', ',');
    const note = url.length > 2600 ? ` Es largo (${kb} KB): si WhatsApp lo corta, comparte mejor el .gpx.` : ` (${kb} KB)`;
    if (share && navigator.share) { try { await navigator.share({ title: S.name, text: `Plan de ruta: ${S.name}`, url }); } catch (e) { if (e.name !== 'AbortError') throw e; } }
    else { await navigator.clipboard.writeText(url); toast(`Enlace copiado.${note}`); }
  } catch (e) { toast(`No se ha podido crear el enlace (${e.message})`, true); }
}
/** Al abrir la página con un enlace de plan (#p=…): se lee, se enseña lo que es y se pregunta antes de abrirlo. */
let SHARED = null;
async function sharedFromHash() {
  const m = /^#p=(.+)$/.exec(location.hash);
  if (!m) return;
  try {
    SHARED = { plan: await R.decodePlan(m[1]), code: m[1] };
  } catch (e) { history.replaceState(null, '', location.pathname + location.search); return toast(`No se ha podido abrir el enlace: ${e.message}`, true); }
  const pl = SHARED.plan;
  dialog.innerHTML = `<div class="dlg"><h3>Plan compartido <button class="linkbtn" data-act="close">✕</button></h3>
    <p><b>${esc(pl.name)}</b></p>
    <p class="muted">${nf1.format(pl.km)} km · salida ${dayName(pl.start)} ${new Date(pl.start).toLocaleDateString('es-ES')} a las ${hm(pl.start)}${pl.wps.length ? ` · ${pl.wps.length} aviso${pl.wps.length > 1 ? 's' : ''}` : ''}</p>
    <p class="hint">Se abrirá como una ruta nueva en este dispositivo; no cambia las que ya tienes.</p>
    <div class="row"><button class="btn primary" data-act="shared-open">Abrir el plan</button><button class="btn" data-act="close">Ahora no</button></div></div>`;
  dialog.showModal();
}
function openShared() {
  if (!SHARED) return;
  const pl = SHARED.plan; let h = 0; for (const ch of SHARED.code) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  dialog.close(); SHARED = null; history.replaceState(null, '', location.pathname + location.search);
  openRoute(pl.name, pl.points, { id: `l-${h.toString(36)}`, start: pl.start, pace: pl.pace, range: pl.range, wps: pl.wps, cnames: pl.cnames, stage: 'setup' });
}

// ---------- Ficha para compartir ----------
const CARD = { blob: null, url: '' };
async function openCard() {
  dialog.innerHTML = '<div class="dlg"><h3>Ficha para compartir <button class="linkbtn" data-act="close">✕</button></h3><p class="hint">Preparando la imagen…</p></div>';
  if (!dialog.open) dialog.showModal();
  const t = S.track, end = S.start + S.tl.total;
  const lines = [
    `${dayName(S.start)} ${new Date(S.start).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}. Salida a las ${hm(S.start)}, llegada hacia las ${hm(end)}.`,
    `${km(t.distance)} km y ${int(t.gain)} m de desnivel, unas ${dur(S.tl.total)}.`,
  ];
  if (S.along) {
    const a = S.along.filter((w) => w.wind !== undefined);
    if (a.length) {
      const head = Math.round((a.filter((w) => w.rel.kind === 'cara').length / a.length) * 100), rain = Math.max(...a.map((w) => w.rainProb ?? 0));
      lines.push(`${int(Math.min(...a.map((w) => w.temp)))} a ${int(Math.max(...a.map((w) => w.temp)))} °C · viento hasta ${int(Math.max(...a.map((w) => w.wind)))} km/h${head ? `, ${head} % de cara` : ''} · ${rain < 10 ? 'sin lluvia prevista' : `lluvia hasta ${int(rain)} %`}`);
    }
  }
  const h = hardest();
  try {
    const { blob, tiles } = await buildCard({
      name: S.name, club: 'Club Ciclista Monzón', logo: '../icons/logo.png', start: S.start, track: t, tl: S.tl, samples: S.samples, along: S.along, lines,
      climbs: shown().map((c) => ({ start: c.start, end: c.end, top: c.top, n: climbNo(c), color: catColor(c) })),
      hard: h ? `Subida más dura: ${km(h.length)} km al ${pct(h.avg)}` : '',
      footer: S.along ? `Previsión de Open-Meteo del ${new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}` : '',
    });
    if (CARD.url) URL.revokeObjectURL(CARD.url);
    CARD.blob = blob; CARD.url = URL.createObjectURL(blob);
    if (!dialog.open) return;
    dialog.innerHTML = `<div class="dlg cardlg"><h3>Ficha para compartir <button class="linkbtn" data-act="close">✕</button></h3>
      ${tiles ? '' : '<p class="hint">No se ha podido cargar el fondo del mapa (sin conexión con OpenStreetMap): la ruta sale sobre fondo liso.</p>'}
      <div class="cardprev"><img src="${CARD.url}" alt="Ficha de la ruta: mapa con el viento, perfil y tiempo"></div>
      <button class="btn wa block" data-act="card-share">Compartir${S.exp.cardgpx ? ' con el .gpx' : ''}</button>
      <button class="btn block" data-act="card-save">Descargar la imagen</button>
      <button class="btn block" data-act="chuleta">📋 Chuleta: puertos y comida para llevar</button>
      <button class="btn block" data-act="link-share">🔗 Compartir el enlace del plan</button></div>`;
  } catch (e) {
    dialog.innerHTML = `<div class="dlg"><h3>Ficha para compartir <button class="linkbtn" data-act="close">✕</button></h3><p class="warn">No se ha podido crear la imagen (${esc(e.message)}).</p></div>`;
  }
}
const cardName = () => `${S.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-') || 'ruta'}.png`;
function saveBlob(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
async function shareCard() {
  if (!CARD.blob) return;
  const files = [new File([CARD.blob], cardName(), { type: 'image/png' })];
  if (S.exp.cardgpx) { const { text, file } = exportGPX(); files.push(new File([text], file, { type: 'application/gpx+xml' })); }
  try {
    if (navigator.canShare?.({ files })) await navigator.share({ title: S.name, text: shareText(), files });
    else if (navigator.canShare?.({ files: files.slice(0, 1) })) { await navigator.share({ title: S.name, text: shareText(), files: files.slice(0, 1) }); if (S.exp.cardgpx) toast('Este móvil no deja adjuntar el .gpx: descárgalo y adjúntalo a mano'); }
    else { saveBlob(cardName(), CARD.blob); toast('Este navegador no comparte imágenes: la he descargado para que la adjuntes'); }
  } catch (err) { if (err.name !== 'AbortError') { saveBlob(cardName(), CARD.blob); toast('No se ha podido compartir: imagen descargada'); } }
}

function wpDialog(d) {
  let type = 'avit';
  dialog.innerHTML = `<form class="dlg" method="dialog" id="wpform"><h3>Nuevo waypoint <small class="muted">km ${km(d)}</small> <button type="button" class="linkbtn" data-act="close">✕</button></h3>
    <p class="hint">Qué hay en este punto</p>
    <div class="types">${WP_TYPES.map(([id, ic, lab]) => `<button type="button" data-type="${id}" class="${id === type ? 'on' : ''}">${ic} ${lab}</button>`).join('')}</div>
    <label>Nombre del aviso<input id="wpname" maxlength="15" value="Avituallamiento"></label>
    <p class="hint">Es lo que te enseña el ciclocomputador al llegar: hasta 15 caracteres, lo que admite Garmin.</p>
    <label>Kilómetro<input id="wpkm" type="number" step="0.1" min="0" max="${(S.track.distance / 1000).toFixed(1)}" value="${(d / 1000).toFixed(1)}" inputmode="decimal"></label>
    <button class="btn primary block" type="submit" style="margin-top:1rem">Añadir waypoint</button></form>`;
  dialog.showModal();
  dialog.querySelector('.types').addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]'); if (!b) return;
    const old = wpType(type)[2]; type = b.dataset.type;
    dialog.querySelectorAll('.types button').forEach((x) => x.classList.toggle('on', x === b));
    const inp = dialog.querySelector('#wpname');
    if (!inp.value || inp.value === old.slice(0, 15)) inp.value = wpType(type)[2].slice(0, 15);
  });
  dialog.querySelector('#wpform').addEventListener('submit', () => {
    const kmv = parseFloat(String(dialog.querySelector('#wpkm').value).replace(',', '.'));
    const dd = Number.isFinite(kmv) ? Math.max(0, Math.min(S.track.distance, kmv * 1000)) : d;
    S.wps.push({ d: dd, type, name: dialog.querySelector('#wpname').value.trim() || wpType(type)[2].slice(0, 15) });
    S.wps.sort((a, b) => a.d - b.d);
    update(); toast('Waypoint añadido');
  });
}

// ---------- Eventos ----------
document.getElementById('change').addEventListener('click', () => { S.stage = 'setup'; saveLast(); render(); window.scrollTo(0, 0); });
dialog.addEventListener('close', () => { BEST.open = false; });
document.addEventListener('toggle', (e) => { const k = e.target?.dataset?.sec; if (k) { S.open[k] = e.target.open; const v = e.target.querySelector(':scope > summary .ver'); if (v) v.textContent = e.target.open ? 'Cerrar' : 'Ver'; saveLast(); } }, true);

document.addEventListener('click', async (e) => {
  const mode = e.target.closest('[data-mode]');
  if (mode) { S.mode = mode.dataset.mode; return update(); }
  const view = e.target.closest('[data-view]');
  if (view) { S.view = view.dataset.view; return update(); }
  const pm = e.target.closest('[data-pace-mode]');
  if (pm) { S.pace.mode = pm.dataset.paceMode; retime(); return update(); }
  const ter = e.target.closest('[data-terrain]');
  if (ter) { S.pace.terrain = ter.dataset.terrain; retime(); return update(); }
  const st = e.target.closest('[data-stops]');
  if (st) { S.pace.stopsPH = +st.dataset.stops; retime(); return update(); }
  const es_ = e.target.closest('[data-elesrc]');
  if (es_ && !es_.disabled) { S.eleSrc = es_.dataset.elesrc; if (S.eleSrc === 'dem' && !S.dem) return fetchDem(); build(); return update(); }
  const cv = e.target.closest('[data-climbview]');
  if (cv) { S.climbView = cv.dataset.climbview; return update(); }
  const pc = e.target.closest('[data-profcolor]');
  if (pc) { S.profColor = pc.dataset.profcolor; saveLast(); return renderProfile(); }
  const fm = e.target.closest('[data-feedmode]');
  if (fm) { if (!keepOwn()) return; S.feedMode = fm.dataset.feedmode; fuel().tomas = null; return update(); }
  const gph = e.target.closest('[data-gph]');
  if (gph) { if (!keepOwn()) return; S.gph = +gph.dataset.gph; fuel().tomas = null; return update(); }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  if (act === 'file') document.getElementById('file').click();
  else if (act === 'install') installApp();
  else if (act === 'install-copy') { try { await navigator.clipboard.writeText(APP_URL()); toast('Enlace copiado'); } catch { toast('No se ha podido copiar', true); } }
  else if (act === 'recent') showRecent();
  else if (act === 'close') dialog.close();
  else if (act === 'example') {
    try { const res = await fetch('ejemplo.gpx'); const g = R.parseGPX(await res.text()); openRoute(g.name, g.points); }
    catch { toast('No se ha podido cargar la ruta de ejemplo', true); }
  } else if (act === 'resume' || act === 'open-rec') {
    const last = store.get(K_LAST, null);
    const id = act === 'resume' ? last?.id : b.dataset.id;
    const r = store.get(K_REC, []).find((x) => x.id === id);
    if (dialog.open) dialog.close();
    if (r) openRoute(r.name, r.pts, act === 'resume' ? { ...last, dem: r.dem } : { id: r.id, dem: r.dem });
  } else if (act === 'forget') { store.del(K_LAST); renderHome(); }
  else if (act === 'del-rec') { store.set(K_REC, store.get(K_REC, []).filter((x) => x.id !== b.dataset.id)); showRecent(); }
  else if (act === 'best') openBest();
  else if (act === 'best-close') dialog.close();
  else if (act === 'week-retry') { WEEK.json = null; fetchWeek(); }
  else if (act === 'best-day') { S.start += +b.dataset.n * 86400000; BEST.sel = null; retime(); update(); fetchWeather(); }
  else if (act === 'best-apply') { S.start = +b.dataset.st; dialog.close(); retime(); update(); fetchWeather(); toast(`Salida a las ${hm(S.start)}`); }
  else if (act === 'go') { S.stage = 'plan'; saveLast(); render(); window.scrollTo(0, 0); }
  else if (act === 'home') { S.track = null; S.id = null; renderHome(); window.scrollTo(0, 0); }
  else if (act === 'range-off') { setRange(null); }
  else if (act === 'fuentes-reload') fetchFountains(true);
  else if (act === 'fuente-go') { focusAt(+b.dataset.d); document.getElementById('profile').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  else if (act === 'surf-reload') fetchSurface(true);
  else if (act === 'bar-export') { S.view = 'completa'; S.open.export = true; update(); document.getElementById('sec-export')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  else if (act === 'cb') { S.cb = !S.cb; try { localStorage.setItem('ruta-daltonismo', S.cb ? '1' : '0'); } catch { /* sin almacenamiento */ } render(); }
  else if (act === 'prof-axis') { S.profAxis = b.dataset.v; saveLast(); renderProfile(); }
  else if (act === 'prof-full') toggleProfFull();
  else if (act === 'map-full') { e.preventDefault(); document.getElementById('mapwrap').classList.toggle('full'); document.body.classList.toggle('noscroll'); setTimeout(() => map.invalidateSize(), 50); }
  else if (act === 'wp-here') { map?.closePopup(); wpDialog(+b.dataset.d); }
  else if (act === 'map-me') { e.preventDefault(); map.locate({ enableHighAccuracy: true, timeout: 10000 }); }
  else if (act === 'layers') { e.preventDefault(); const lp = document.getElementById('layerpanel'); if (lp) { lp.hidden = !lp.hidden; layersUi(); } }
  else if (act === 'layers-none') { for (const [k] of LAYERS) S[k] = false; layersApplied(); }
  else if (act === 'layers-all') { for (const [k] of LAYERS) S[k] = true; layersApplied(); }
  else if (act === 'zoom-w') { S.zoomW = +b.dataset.w; saveLast(); renderProfile(); }
  else if (act === 'zoom-pan') { const w = (S.zoomW || 5) * 1000; focusAt(Math.max(0, Math.min(S.track.distance, (S.cursorD ?? 0) + +b.dataset.n * w * 0.8))); }
  else if (act === 'zoom-close') { S.zoomOn = false; saveLast(); renderProfile(); }
  else if (act === 'ride-pick') document.getElementById('ridefile').click();
  else if (act === 'cmp-apply') cmpApply();
  else if (act === 'cmp-stops') { S.pace.stopsPH = +b.dataset.v; retime(); update(); toast(`Paradas: ${b.dataset.v} min por hora`); }
  else if (act === 'cal-use') { const c = calibrated(S.pace.terrain, S.pace.mode); if (c) { if (S.pace.mode === 'power') { S.pace.pFlat = c.pFlat; S.pace.pClimb = c.pClimb; } else S.pace.kmh = c.kmh; retime(); update(); toast('Ritmo calibrado aplicado'); } }
  else if (act === 'cal-clear') { if (confirm('¿Borrar las salidas guardadas para calibrar?')) { store.del(K_CAL); update(); } }
  else if (act === 'chuleta') openChuleta();
  else if (act === 'chu-share') shareChuleta();
  else if (act === 'chu-save') { if (CHU.blob) saveBlob(chuName(), CHU.blob); }
  else if (act === 'link-copy') linkAction(false);
  else if (act === 'link-share') linkAction(true);
  else if (act === 'shared-open') openShared();
  else if (act === 'climb-rename') {
    const c = S.climbs[+b.dataset.i]; if (!c) return;
    const v = prompt('Nombre de esta subida (déjalo vacío para usar el de OpenStreetMap)', climbName(c));
    if (v === null) return;
    const key = R.summitKey(S.track.points, c);
    for (const k of Object.keys(S.cnames)) if (R.manualName({ [k]: 1 }, S.track.points, c)) delete S.cnames[k];
    if (v.trim()) S.cnames[key] = v.trim().slice(0, 40);
    saveLast(); update();
  }
  else if (act === 'climb-go') { S.climbSel = +b.dataset.i; renderClimbs(); focusAt(+b.dataset.d); document.querySelector('.climbcard')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  else if (act === 'shift') { S.start += +b.dataset.min * 60000; retime(); update(); fetchWeather(); }
  else if (act === 'to-pacing') {   // pasa el track (ya limpio, en su sentido y solo el tramo elegido) a Pacing: vatios, tiempo y nutrición
    try { localStorage.setItem('pacing-route', JSON.stringify({ name: S.name || 'Mi ruta', pts: R.decimate(S.track.points, 3500) })); } catch { return toast('No se pudo pasar la ruta a Pacing'); }
    location.href = '../pacing/?de=ruta';
  }
  else if (act === 'reverse') { S.surf = null; setTimeout(() => S.stage === 'plan' && fetchSurface(), 0); S.range = null; S.reversed = !S.reversed; S.wps = S.wps.map((w) => ({ ...w, d: S.track.distance - w.d })).sort((a, c) => a.d - c.d); fitted = true; build(); update(); fetchWeather(); toast(S.reversed ? 'Ruta en sentido contrario' : 'Ruta en su sentido original'); }
  else if (act === 'addwp') setAdding(true);
  else if (act === 'cancelwp') setAdding(false);
  else if (act === 'st-water') { const w = S.wps[+b.dataset.i]; if (w) { w.water = true; update(); toast('Rellenarás en ese avituallamiento'); } }
  else if (act === 'st-add') {
    const inp = document.getElementById('stkm'), ds = R.parseKmList(inp?.value, S.track.distance).filter((d) => !S.wps.some((w) => w.type === 'oficial' && Math.abs(w.d - d) < 300));
    if (!ds.length) return toast('Escribe los km de los avituallamientos, por ejemplo «42, 85, 131»', true);
    const n0 = S.wps.filter((w) => w.type === 'oficial').length;
    S.wps.push(...ds.map((d, k) => ({ d, type: 'oficial', name: `Avit. ${n0 + k + 1}`, water: true, food: 'no' })));
    S.wps.sort((a, c) => a.d - c.d); update();
    toast(`${ds.length} avituallamiento${ds.length > 1 ? 's' : ''} añadido${ds.length > 1 ? 's' : ''}`);
  }
  else if (act === 'del-wp') { S.wps.splice(+b.dataset.i, 1); map?.closePopup(); update(); }
  else if (act === 'chart-del') { S.charts.splice(+b.dataset.i, 1); saveLast(); renderCharts(); }
  else if (act === 'chart-all') { S.charts = Object.keys(CHARTS); saveLast(); renderCharts(); }
  else if (act === 'retry') { S.wxKey = ''; fetchWeather(); }
  else if (act === 'feed-on') { S.feeding = true; S.exp.tomas = true; update(); }
  else if (act === 'fuel-auto') { if (confirm('¿Volver al plan automático? Se pierden los cambios que has hecho en las tomas.')) { fuel().tomas = null; update(); } }
  else if (act === 'toma-open') { map?.closePopup(); tomaSheet(+b.dataset.i); }
  else if (act === 'toma-del') { own().splice(+b.dataset.i, 1); dialog.close(); update(); }
  else if (act === 'toma-item') {
    const c = own(), tk = c[+b.dataset.i], it = tk.items[+b.dataset.j];
    it.n += +b.dataset.n; if (it.n <= 0) tk.items.splice(+b.dataset.j, 1);
    update(); tomaSheet(+b.dataset.i);
  }
  else if (act === 'toma-add') {
    const c = own(), last = c.length ? c[c.length - 1].ms : 0, ms = Math.min(S.tl.total - 5 * 60000, last + S.every * 60000);
    const g = pantry().find((f) => f.on && f.kind === 'gel') || pantry()[0];
    c.push({ ms, items: [{ id: g.id, n: 1, food: { ...g } }] }); c.sort((x, y) => x.ms - y.ms);
    update(); tomaSheet(c.findIndex((x) => x.ms === ms));
  }
  else if (act === 'pantry-edit') pantrySheet();
  else if (act === 'pantry-toggle') { if (!keepOwn()) return; const id = b.dataset.id; savePantry((sv) => { sv.on = sv.on || Object.fromEntries(pantry().filter((f) => f.on).map((f) => [f.id, true])); sv.on[id] = !sv.on[id]; }); fuel().tomas = null; update(); }
  else if (act === 'pantry-add') {
    const name = document.getElementById('pn-name').value.trim();
    if (!name) return toast('Pon un nombre al alimento', true);
    const kind = document.getElementById('pn-kind').value, hc = Math.max(0, Math.min(150, parseInt(document.getElementById('pn-hc').value, 10) || 0));
    const id = `mio-${Date.now().toString(36)}`;
    savePantry((sv) => { sv.own = [...(sv.own || []), { id, name, abbr: name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]/g, '').slice(0, 6) || 'Mio', icon: document.getElementById('pn-icon').value, kind, hc, na: kind === 'sales' ? 250 : 0, caf: 0, ml: kind === 'bebida' ? 500 : 0 }];
      sv.on = sv.on || Object.fromEntries(pantry().filter((f) => f.on).map((f) => [f.id, true])); sv.on[id] = true; });
    toast(`${name} añadido a tu despensa`); pantrySheet(); update();
  }
  else if (act === 'pantry-del') {
    const id = b.dataset.id, f = foodsById()[id];
    if (!f || !id.startsWith('mio-') || !confirm(`¿Borrar «${f.name}» de tu despensa?`)) return;
    savePantry((sv) => { sv.own = (sv.own || []).filter((x) => x.id !== id); if (sv.on) delete sv.on[id]; });
    dropFood(id); pantrySheet(); update();
  }
  else if (act === 'pantry-reset') { if (confirm('¿Volver a los gramos de fábrica? Se borran tus alimentos propios.')) { const own = pantry().filter((f) => f.id.startsWith('mio-')).map((f) => f.id); store.del(K_PANTRY); own.forEach(dropFood); pantrySheet(); update(); } }
  else if (act === 'stock') { if (!keepOwn()) return; const F = fuel(), id = b.dataset.id; F.stock[id] = Math.max(0, (F.stock[id] || 0) + +b.dataset.n); F.tomas = null; update(); }
  else if (act === 'bottles') { const F = fuel(); F.bottlesN = Math.max(0, Math.min(6, F.bottlesN + +b.dataset.n)); update(); }
  else if (act === 'refill-add') { const F = fuel(); F.refills.push({ ms: R.timeAt(S.track.points, S.tl.t, +b.dataset.d) }); F.refills.sort((x, y) => x.ms - y.ms); update(); toast('Relleno añadido: también irá como aviso al ciclocomputador'); }
  else if (act === 'refill-del') { fuel().refills.splice(+b.dataset.i, 1); update(); }
  else if (act === 'pack-copy') {
    const F = fuel(), byId = foodsById(), need = {};
    for (const tk of feeding()) for (const it of tk.items) { const f = it.food || byId[it.id]; if (f) { need[f.name] = (need[f.name] || 0) + it.n; } }
    const txt = [`Avituallamiento · ${S.name}`, ...Object.entries(need).map(([n, k]) => `- ${k} × ${n}`), `- ${F.bottlesN} × bidón de ${F.bottleMl} ml con ${(byId[F.drink]?.name || 'agua').toLowerCase()}`].join('\n');
    try { await navigator.clipboard.writeText(txt); toast('Lista copiada'); } catch { toast('No se ha podido copiar', true); }
  }
  else if (act === 'feed-off') { S.feeding = false; S.exp.tomas = false; update(); }
  else if (act === 'gph-manual') {
    const v = parseInt(prompt('Gramos de hidratos por hora', String(S.gph)) || '', 10);
    if (v > 0 && v <= 200) { S.gph = v; update(); }
  } else if (act === 'gpx') { const { text, file } = exportGPX(); download(file, text); }
  else if (act === 'whatsapp') window.open(`https://wa.me/?text=${encodeURIComponent(shareText())}`, '_blank', 'noopener');
  else if (act === 'card') openCard();
  else if (act === 'card-share') shareCard();
  else if (act === 'card-save') { if (CARD.blob) saveBlob(cardName(), CARD.blob); }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'file' && t.files[0]) readFile(t.files[0]);
  else if (t.id === 'ridefile' && t.files[0]) { readRide(t.files[0]); t.value = ''; }
  else if (t.id === 'cmpgroup') { if (S.cmp) { S.cmp.group = t.checked; document.getElementById('cmpres').innerHTML = cmpHtml(); } }
  else if (t.id === 'start' && t.value) { S.start = new Date(t.value).getTime(); retime(); update(); fetchWeather(); }
  else if (t.dataset.pace) {
    const v = parseFloat(String(t.value).replace(',', '.'));
    const lim = { kmh: [10, 50], pFlat: [60, 500], pClimb: [60, 600], rider: [30, 150], bike: [5, 30] }[t.dataset.pace];
    if (Number.isFinite(v)) { S.pace[t.dataset.pace] = Math.max(lim[0], Math.min(lim[1], v)); retime(); update(); }
  } else if (t.id === 'every') { if (!keepOwn()) { t.value = S.every; return; } S.every = +t.value; fuel().tomas = null; update(); }
  else if (t.dataset.tomatime !== undefined) { const c = own(), i = +t.dataset.tomatime, tk = c[i]; tk.ms = +t.value; c.sort((x, y) => x.ms - y.ms); update(); tomaSheet(c.indexOf(tk)); }
  else if (t.dataset.tomaadd !== undefined && t.value) {
    const c = own(), i = +t.dataset.tomaadd, f = foodsById()[t.value], ex = c[i].items.find((it) => it.id === f.id);
    if (ex) ex.n++; else c[i].items.push({ id: f.id, n: 1, food: { ...f } });
    update(); tomaSheet(i);
  }
  else if (t.dataset.fuel) {
    const F = fuel(), k = t.dataset.fuel;
    if (k === 'mlh') { const v = parseInt(t.value, 10); F.mlh = Number.isFinite(v) ? Math.max(200, Math.min(1500, v)) : null; }
    else if (k === 'bottleMl') F.bottleMl = +t.value; else F[k] = t.value;
    update();
  }
  else if (t.dataset.stwater !== undefined) { const w = S.wps[+t.dataset.stwater]; if (w) w.water = t.checked; update(); }
  else if (t.dataset.stfood !== undefined) {
    const w = S.wps[+t.dataset.stfood]; if (!w) return;
    if (!keepOwn()) { t.value = w.food || 'no'; return; }
    w.food = t.value; fuel().tomas = null; update();
  }
  else if (t.id === 'onlystock') { if (!keepOwn()) { t.checked = !t.checked; return; } fuel().onlyStock = t.checked; fuel().tomas = null; update(); }
  else if (t.dataset.pon) {
    if (!keepOwn()) { t.checked = !t.checked; return; }
    const id = t.dataset.pon;
    savePantry((sv) => { sv.on = sv.on || Object.fromEntries(pantry().filter((f) => f.on).map((f) => [f.id, true])); sv.on[id] = t.checked; });
    fuel().tomas = null; update();
  }
  else if (t.dataset.pf && t.dataset.k === 'name') {
    const id = t.dataset.pf, v = t.value.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 30), own = id.startsWith('mio-');
    if (!v) { if (!own) savePantry((sv) => { if (sv.edits?.[id]) delete sv.edits[id].name; }); t.value = foodsById()[id]?.name || ''; update(); return; } // vacío: vuelve al nombre de antes (o al de fábrica)
    savePantry((sv) => { if (own) { const f = (sv.own || []).find((x) => x.id === id); if (f) { f.name = v; f.abbr = v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]/g, '').slice(0, 6) || 'Mio'; } } else { sv.edits = sv.edits || {}; sv.edits[id] = { ...(sv.edits[id] || {}), name: v }; } });
    update();
  }
  else if (t.dataset.pf) {
    const id = t.dataset.pf, k = t.dataset.k, v = Math.max(0, parseInt(t.value, 10) || 0);
    savePantry((sv) => { if (id.startsWith('mio-')) { const f = (sv.own || []).find((x) => x.id === id); if (f) f[k] = v; } else { sv.edits = sv.edits || {}; sv.edits[id] = { ...(sv.edits[id] || {}), [k]: v }; } });
    update();
  }
  else if (t.id === 'feedmap') { S.feedOnMap = t.checked; saveLast(); renderProfile(); }
  else if (t.dataset.exp) S.exp[t.dataset.exp] = t.checked;
  else if (t.dataset.layer) { S[t.dataset.layer] = t.checked; layersApplied(); }
  else if (t.id === 'showfont') { S.showFont = t.checked; layersApplied(); }
  else if (t.id === 'windanim') { S.windAnim = t.checked; saveLast(); windAnimToggle(); }
  else if (t.id === 'bgprof') { S.bgProfile = t.checked; saveLast(); renderCharts(); }
  else if (t.dataset.chart !== undefined) { S.charts[+t.dataset.chart] = t.value; saveLast(); renderCharts(); }
  else if (t.id === 'chart-add' && t.value) { S.charts.push(t.value); saveLast(); renderCharts(); }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'arrows') { S.arrowsKm = +e.target.value; document.getElementById('arrowsv').textContent = `${S.arrowsKm} km`; drawArrows(); saveLast(); } // sin rehacer el panel: así el dedo no pierde el deslizador
});
document.addEventListener('pointerdown', (e) => {
  const hd = e.target.closest('[data-handle]');
  if (hd) { e.preventDefault(); DRAG.side = hd.dataset.handle; DRAG.d = null; hd.setPointerCapture?.(e.pointerId); return; }
  if (e.target.closest('#zsvg')) zoomPick(e); else if (e.target.closest('#psvg')) profilePick(e); else if (e.target.closest('.wchart')) chartPick(e); else if (e.target.closest('#daychart')) dayPick(e);
});
document.addEventListener('pointermove', (e) => {
  if (DRAG.side) { e.preventDefault(); return handleMove(e); }
  if (!e.buttons) return;
  if (e.target.closest('#zsvg')) zoomPick(e); else if (e.target.closest('#psvg')) profilePick(e); else if (e.target.closest('.wchart')) chartPick(e); else if (e.target.closest('#daychart')) dayPick(e);
});
document.addEventListener('pointerup', () => { if (DRAG.side) handleUp(); });
document.addEventListener('pointercancel', () => { DRAG.side = null; renderProfile(); });

// Arrastrar un .gpx o .fit sobre la página (ordenador)
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer?.files?.[0]; if (f) readFile(f); });

// Si se vuelve a abrir con la última ruta a medias, se sigue en el mismo paso
renderHome();
sharedFromHash();
window.addEventListener('hashchange', sharedFromHash); // enlace pegado en la misma pestaña
