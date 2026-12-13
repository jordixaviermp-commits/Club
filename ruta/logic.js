// Planificador de ruta: reglas puras (sin DOM ni red) para poder probarlas con `node --test`.
// La lectura de tracks, las subidas y el modelo de marcha viven en shared/track.js (también las usa Pacing).
import { haversine, bearing, parseGPX, parseFIT, buildTrack, cleanElevation, indexAt, pointAt, gradeAt, headingAt, powerFor, speedFor, TERRAIN, timeline, timeAt, findClimbs, decimate, gradeColor, distAtTime } from '../shared/track.js';
export { haversine, bearing, parseGPX, parseFIT, buildTrack, cleanElevation, indexAt, pointAt, gradeAt, headingAt, powerFor, speedFor, TERRAIN, timeline, timeAt, findClimbs, decimate, gradeColor, distAtTime } from '../shared/track.js';
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

/**
 * Detalle de una subida para organizar: pendiente por tramos (de 1 km, o de 500 m si es corta) y el
 * kilómetro y los 500 m más duros. Devuelve { splits: [{ d0, d1, grade }], hardest1k, hardest500 }.
 */
export function climbDetail(points, c) {
  const len = c.end - c.start, step = len >= 3000 ? 1000 : len >= 1200 ? 500 : Math.max(100, Math.round(len / 4 / 50) * 50);
  const splits = [];
  for (let d = c.start; d < c.end - 1; d += step) {
    const d1 = Math.min(c.end, d + step);
    if (d1 - d < step * 0.3 && splits.length) { const last = splits[splits.length - 1]; last.d1 = d1; last.grade = (pointAt(points, d1).es - pointAt(points, last.d0).es) / (d1 - last.d0); continue; }
    splits.push({ d0: d, d1, grade: (pointAt(points, d1).es - pointAt(points, d).es) / (d1 - d) });
  }
  const hardest = (w) => {
    if (len < w) return null;
    let best = null;
    for (let d = c.start; d + w <= c.end + 1; d += 50) { const g = (pointAt(points, Math.min(c.end, d + w)).es - pointAt(points, d).es) / w; if (!best || g > best.grade) best = { d0: d, d1: d + w, grade: g }; }
    return best;
  };
  return { splits, hardest1k: hardest(1000), hardest500: hardest(500) };
}

/** Puntos donde se consulta el tiempo: uno cada `step` m (como mucho `max`) más la llegada. */
export function samplePoints(points, { max = 40, minStep = 2000 } = {}) {
  const total = points[points.length - 1].d;
  const step = Math.max(minStep, total / (max - 1));
  const ds = [];
  for (let d = 0; d < total - step * 0.3; d += step) ds.push(d);
  ds.push(total);
  return ds.map((d) => ({ ...pointAt(points, d), heading: headingAt(points, d) }));
}

/**
 * Viento respecto a la marcha. `fromDeg`: de dónde viene (convenio meteorológico).
 * head > 0 = de cara, < 0 = a favor; cross = componente lateral.
 */
export function windRelative(headingDeg, fromDeg, speed, calm = 6) {
  const diff = ((fromDeg - headingDeg + 540) % 360) - 180; // -180..180, 0 = viene de frente
  const head = speed * Math.cos(rad(diff));
  const cross = speed * Math.sin(rad(diff));
  // por debajo de `calm` km/h el viento casi no se nota: «poco viento», venga de donde venga
  const kind = speed < calm ? 'poco' : Math.abs(diff) <= 45 ? 'cara' : Math.abs(diff) >= 135 ? 'favor' : 'lateral';
  return { head, cross, diff, kind, side: diff > 0 ? 'derecha' : 'izquierda' };
}

/** Valor horario interpolado en el instante `ms` (epoch). `times` en segundos unix, ordenados. */
export function interpHourly(times, values, ms) {
  const s = ms / 1000;
  if (!times.length) return null;
  if (s <= times[0]) return values[0];
  if (s >= times[times.length - 1]) return values[values.length - 1];
  let i = 1;
  while (times[i] < s) i++;
  const f = (s - times[i - 1]) / (times[i] - times[i - 1]);
  const a = values[i - 1], b = values[i];
  if (a === null || b === null) return a ?? b;
  return a + (b - a) * f;
}

/** Dirección del viento interpolada como vector (evita que entre 350° y 10° salga 180°). */
export function interpDirection(times, dirs, speeds, ms) {
  const u = dirs.map((d, i) => (speeds[i] ?? 0) * Math.sin(rad(d ?? 0)));
  const v = dirs.map((d, i) => (speeds[i] ?? 0) * Math.cos(rad(d ?? 0)));
  const uu = interpHourly(times, u, ms), vv = interpHourly(times, v, ms);
  if (Math.hypot(uu, vv) < 1e-6) return interpHourly(times, dirs, ms);
  return (deg(Math.atan2(uu, vv)) + 360) % 360;
}


/** Código de tiempo WMO de Open-Meteo → icono y texto corto. */
export function weatherLabel(code) {
  if (code === null || code === undefined) return ['', ''];
  if (code === 0) return ['☀️', 'Despejado'];
  if (code <= 2) return ['🌤️', 'Poco nuboso'];
  if (code === 3) return ['☁️', 'Cubierto'];
  if (code <= 48) return ['🌫️', 'Niebla'];
  if (code <= 57) return ['🌦️', 'Llovizna'];
  if (code <= 67) return ['🌧️', 'Lluvia'];
  if (code <= 77) return ['🌨️', 'Nieve'];
  if (code <= 82) return ['🌦️', 'Chubascos'];
  if (code <= 86) return ['🌨️', 'Chubascos de nieve'];
  return ['⛈️', 'Tormenta'];
}

/** URL de Open-Meteo para varios puntos a la vez, en hora UTC y con tiempos unix. */
export function forecastUrl(samples, fromMs, toMs) {
  const day = (ms) => new Date(ms).toISOString().slice(0, 10);
  const q = new URLSearchParams({
    latitude: samples.map((s) => s.lat.toFixed(3)).join(','),
    longitude: samples.map((s) => s.lon.toFixed(3)).join(','),
    hourly: 'temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,cloud_cover,relative_humidity_2m,dew_point_2m,uv_index,is_day',
    wind_speed_unit: 'kmh', timezone: 'GMT', timeformat: 'unixtime',
    start_date: day(fromMs - 3600000), end_date: day(toMs + 3600000),
  });
  return `https://api.open-meteo.com/v1/forecast?${q}`;
}

/** Combina la respuesta de Open-Meteo con las horas de paso: el tiempo que hará en cada punto al pasar. */
export function weatherAlong(samples, etas, response) {
  const list = Array.isArray(response) ? response : [response];
  return samples.map((s, i) => {
    const h = list[i]?.hourly;
    if (!h) return { ...s, eta: etas[i] };
    const at = (k) => (h[k] ? interpHourly(h.time, h[k], etas[i]) : null);
    const wind = at('wind_speed_10m');
    const dir = interpDirection(h.time, h.wind_direction_10m, h.wind_speed_10m, etas[i]);
    const near = h.time.reduce((b, x, j) => (Math.abs(x * 1000 - etas[i]) < Math.abs(h.time[b] * 1000 - etas[i]) ? j : b), 0);
    return {
      ...s, eta: etas[i], temp: at('temperature_2m'), feels: at('apparent_temperature'), rainProb: at('precipitation_probability'),
      rain: at('precipitation'), code: h.weather_code[near], wind, gust: at('wind_gusts_10m'), windFrom: dir,
      clouds: at('cloud_cover'), hum: at('relative_humidity_2m'), dew: at('dew_point_2m'), uv: at('uv_index'), isDay: h.is_day ? h.is_day[near] : null,
      rel: windRelative(s.heading, dir, wind),
    };
  });
}

/** Categoría al estilo de las vueltas: longitud (m) × pendiente media (%). */
export function climbCategory(c) {
  const score = c.length * c.avg * 100;
  if (score >= 80000) return 'HC';
  if (score >= 64000) return '1';
  if (score >= 32000) return '2';
  if (score >= 16000) return '3';
  if (score >= 8000) return '4';
  return '';
}

/** Color de cada categoría (la misma escala en el perfil, el mapa y las tarjetas). */
export const CAT_COLOR = { '': '#9ccc65', 4: '#2e9e4f', 3: '#e6c229', 2: '#f08c2a', 1: '#d9342b', HC: '#8b1a1a' };
/** Escala para daltonismo: un solo tono (morado) de claro a oscuro. */
export const CAT_COLOR_CB = { '': '#d9d3ef', 4: '#ab9ddb', 3: '#8571c4', 2: '#6449a8', 1: '#45288a', HC: '#2a1460' };
export const catLabel = (c) => (c === '' ? 'Sin categoría' : c === 'HC' ? 'Especial (HC)' : `${c}ª categoría`);
/** Filtros de la lista: todas; medianas y grandes (con categoría o ≥ 40 m de desnivel); solo grandes (con categoría). */
export function climbFilter(climbs, which) {
  if (which === 'todas') return climbs;
  return climbs.filter((c) => { const k = climbCategory(c); return which === 'grandes' ? k !== '' : k !== '' || c.gain >= 40; });
}


/**
 * Nota de una hora de salida (más baja = mejor): viento de cara, lluvia y salir o llegar de noche.
 * `wx`: resultado de weatherAlong; `dark`: minutos fuera de la luz del día.
 */
export function departureScore(wx, darkMin = 0) {
  if (!wx.length) return Infinity;
  let s = 0;
  for (const w of wx) {
    if (w.wind === undefined) continue;
    s += Math.max(0, w.rel.head) + 0.25 * Math.abs(w.rel.cross) + 0.15 * (w.rainProb ?? 0) + 8 * (w.rain ?? 0);
  }
  return s / wx.length + darkMin * 0.3;
}


/**
 * Tomas de comida. Devuelve [{ ms, d, grams, moved }].
 * Manual: una cada `everyMin` (la primera a los `firstMin`), con lo que toca a `gph` g/h en ese intervalo.
 * Inteligente (`smart`): las mismas horas hasta `endGapMin` antes de llegar, los hidratos de toda la
 * salida (redondeados a 10 g) a partes iguales, y cada toma se mueve hasta `shiftMin` minutos para no
 * caer en una bajada (< −3 %) ni en una rampa dura (> 7 %): se come mejor en llano o subiendo suave.
 */
export function feedingPlan(points, t, { gph = 90, everyMin = 30, firstMin = 25, smart = false, endGapMin = 20, shiftMin = 8 } = {}) {
  const total = t[t.length - 1];
  const at = (ms) => distAtTime(points, t, ms);
  if (!smart) {
    const out = [];
    const each = Math.round((gph * everyMin) / 60);
    for (let ms = firstMin * 60000; ms < total - 10 * 60000; ms += everyMin * 60000) out.push({ ms, d: at(ms), grams: each, moved: '' });
    return out;
  }
  const times = [];
  for (let ms = firstMin * 60000; ms <= total - endGapMin * 60000; ms += everyMin * 60000) times.push(ms);
  if (!times.length && total > 45 * 60000) times.push(Math.round(total / 2 / 60000) * 60000);
  if (!times.length) return [];
  const totalGrams = Math.round((gph * total) / 3600000 / 10) * 10;
  const grams = Math.max(5, Math.round(totalGrams / times.length / 5) * 5);
  const terrain = (ms) => gradeAt(points, at(ms), 150);
  const cost = (g) => (g < -0.03 ? 100 : 0) + (g > 0.07 ? 50 : 0) + Math.abs(g) * 100;
  const out = [];
  for (const base of times) {
    const prev = out[out.length - 1]?.ms ?? -Infinity;
    let best = base, bestC = Infinity;
    for (let dm = -shiftMin; dm <= shiftMin; dm++) {
      const ms = base + dm * 60000;
      if (ms < 10 * 60000 || ms > total - 5 * 60000 || ms - prev < 15 * 60000) continue;
      const c = cost(terrain(ms)) + Math.abs(dm) * 0.6;
      if (c < bestC) { bestC = c; best = ms; }
    }
    const g0 = terrain(base);
    const moved = best === base ? '' : g0 < -0.03 ? 'bajada' : g0 > 0.07 ? 'rampa' : '';
    out.push({ ms: best, d: at(best), grams, moved });
  }
  return out;
}

const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Fecha fija y pasada para las horas de paso del .gpx: Garmin Connect rechaza las fechas futuras. */
export const GPX_TIME_BASE_DAY = [2020, 0, 1];
/** La misma hora del día de la salida, pero el 1 de enero de 2020 (hora local). */
export function pastStart(startMs) {
  const d = new Date(startMs), [y, m, day] = GPX_TIME_BASE_DAY;
  return new Date(y, m, day, d.getHours(), d.getMinutes(), d.getSeconds()).getTime();
}
/**
 * GPX con el track y los waypoints [{lat, lon, name, desc, sym}]. Si se dan `startMs` y `t`, cada punto lleva
 * su hora de paso en <time> (para el «compañero virtual»), pero con fecha pasada: se conserva la hora del
 * día y el tiempo entre puntos (el ritmo), y Garmin Connect no da error por fecha futura.
 */
export function toGPX(name, points, waypoints = [], { startMs = null, t = null } = {}) {
  const base = startMs !== null && t ? pastStart(startMs) : null;
  const time = (i) => (base !== null ? `<time>${new Date(base + t[i]).toISOString().replace(/\.\d{3}Z$/, 'Z')}</time>` : '');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="CC Monzón · Planificar ruta" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${xmlEsc(name)}</name></metadata>
${waypoints.map((w) => `<wpt lat="${w.lat.toFixed(6)}" lon="${w.lon.toFixed(6)}"><name>${xmlEsc(w.name)}</name>${w.desc ? `<desc>${xmlEsc(w.desc)}</desc>` : ''}<sym>${xmlEsc(w.sym || 'Flag, Blue')}</sym></wpt>`).join('\n')}
<trk><name>${xmlEsc(name)}</name><trkseg>
${points.map((p, i) => `<trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><ele>${(p.ele ?? p.es).toFixed(1)}</ele>${time(i)}</trkpt>`).join('\n')}
</trkseg></trk>
</gpx>
`;
}

/** Punto del track más cercano a (lat, lon). Devuelve la distancia acumulada en ese punto. */
export function nearestD(points, lat, lon) {
  let best = 0, bd = Infinity;
  const k = Math.cos(rad(lat));
  for (const p of points) {
    const dd = (p.lat - lat) ** 2 + ((p.lon - lon) * k) ** 2;
    if (dd < bd) { bd = dd; best = p.d; }
  }
  return best;
}

// ---------- Altitud del modelo del terreno (Open-Meteo, Copernicus DEM 90 m) ----------
/** Puntos donde pedir la altitud del terreno: uno cada `step` m (como mucho `max`). */
export function demSamples(points, { step = 100, max = 1500 } = {}) {
  const total = points[points.length - 1].d;
  const st = Math.max(step, total / (max - 1));
  const out = [];
  for (let d = 0; d < total; d += st) out.push(pointAt(points, d));
  out.push({ ...points[points.length - 1] });
  return out.map((p) => ({ lat: p.lat, lon: p.lon, d: p.d }));
}
/** URLs de Open-Meteo para esas muestras, de 100 en 100 (lo que admite cada petición). */
export function demUrls(samples) {
  const urls = [];
  for (let i = 0; i < samples.length; i += 100) {
    const part = samples.slice(i, i + 100);
    urls.push(`https://api.open-meteo.com/v1/elevation?latitude=${part.map((p) => p.lat.toFixed(5)).join(',')}&longitude=${part.map((p) => p.lon.toFixed(5)).join(',')}`);
  }
  return urls;
}
/** Altitud del terreno en cada punto del track, interpolando entre las muestras. */
export function applyDem(points, samples, elevs) {
  let j = 0;
  return points.map((p) => {
    while (j < samples.length - 2 && samples[j + 1].d < p.d) j++;
    const a = samples[j], b = samples[j + 1] || a;
    const f = b.d === a.d ? 0 : Math.max(0, Math.min(1, (p.d - a.d) / (b.d - a.d)));
    return elevs[j] + ((elevs[j + 1] ?? elevs[j]) - elevs[j]) * f;
  });
}

// ---------- Fuentes de agua (OpenStreetMap, Overpass) ----------
/**
 * Consulta de Overpass para las fuentes de agua potable cerca de la ruta: por rectángulos que cubren la
 * ruta en trozos de unos 40 km (más un margen de ~600 m), buscando por etiqueta, que es lo más rápido para
 * el servidor. Las que quedan a más de `radius` m las quita después parseFountains. Incluye fuentes,
 * grifos y manantiales marcados como potables.
 */
export function fountainsQuery(points, { chunk = 40000 } = {}) {
  const total = points[points.length - 1].d, boxes = [];
  for (let d0 = 0; d0 < total; d0 += chunk) {
    let s = 90, w = 180, n = -90, e = -180;
    for (let d = d0; d <= Math.min(total, d0 + chunk); d += 200) {
      const p = pointAt(points, d);
      s = Math.min(s, p.lat); n = Math.max(n, p.lat); w = Math.min(w, p.lon); e = Math.max(e, p.lon);
    }
    const mLat = 0.006, mLon = 0.006 / Math.max(0.2, Math.cos(rad((s + n) / 2)));
    boxes.push(`${(s - mLat).toFixed(4)},${(w - mLon).toFixed(4)},${(n + mLat).toFixed(4)},${(e + mLon).toFixed(4)}`);
  }
  const tags = ['["amenity"="drinking_water"]["access"!="private"]', '["amenity"="fountain"]["drinking_water"="yes"]',
    '["man_made"="water_tap"]["drinking_water"!="no"]', '["natural"="spring"]["drinking_water"="yes"]', '["amenity"="water_point"]'];
  return `[out:json][timeout:60];(\n${boxes.flatMap((b) => tags.map((t) => `node${t}(${b});`)).join('\n')}\n);out body;`;
}
/** Fuentes de la respuesta de Overpass que quedan a menos de `radius` m: con su km de ruta y lo que hay que desviarse. */
export function parseFountains(json, points, { radius = 500 } = {}) {
  const seen = new Set();
  const out = [];
  for (const el of json?.elements || []) {
    if (el.type !== 'node' || seen.has(el.id)) continue;
    seen.add(el.id);
    const d = nearestD(points, el.lat, el.lon);
    const p = pointAt(points, d);
    const off = haversine(p.lat, p.lon, el.lat, el.lon);
    if (off > radius) continue;
    const t = el.tags || {};
    const kind = t.natural === 'spring' ? 'Manantial' : t.man_made === 'water_tap' ? 'Grifo' : t.amenity === 'water_point' ? 'Punto de agua' : 'Fuente';
    out.push({ id: el.id, lat: el.lat, lon: el.lon, d, off, name: t.name || t['name:es'] || t['name:ca'] || '', kind,
      unsure: t.drinking_water === 'conditional' || t.seasonal === 'yes' || t.disused === 'yes' });
  }
  return out.sort((a, b) => a.d - b.d);
}

/**
 * Dureza de la ruta en puntos: 1 por cada 10 m de desnivel, 1 por cada 2 km y 5 más por cada km de
 * rampa por encima del 8 % (medida en tramos de 100 m). Devuelve { points, label, steepKm }.
 */
export function difficulty(track) {
  const P = track.points, total = track.distance;
  let steep = 0;
  for (let d = 0; d + 100 <= total; d += 100) if ((pointAt(P, d + 100).es - pointAt(P, d).es) / 100 > 0.08) steep += 100;
  const points = Math.round(track.gain / 10 + total / 2000 + (steep / 1000) * 5);
  const label = points < 40 ? 'Muy suave' : points < 80 ? 'Suave' : points < 130 ? 'Moderada' : points < 200 ? 'Exigente' : points < 300 ? 'Muy exigente' : 'Extrema';
  return { points, label, steepKm: steep / 1000 };
}

// ---------- Superficie del camino (OpenStreetMap) ----------
const PAVED = new Set(['asphalt', 'paved', 'concrete', 'concrete:plates', 'concrete:lanes', 'paving_stones', 'sett', 'chipseal', 'metal', 'wood', 'cobblestone']);
const UNPAVED = new Set(['unpaved', 'gravel', 'fine_gravel', 'compacted', 'dirt', 'earth', 'ground', 'grass', 'sand', 'mud', 'pebblestone', 'rock', 'woodchips', 'grass_paver']);
/** Clase de firme de un camino de OpenStreetMap: carretera, pista o sendero. */
export function surfaceClass(tags = {}) {
  const h = tags.highway || '', sf = (tags.surface || '').split(';')[0];
  if (PAVED.has(sf)) return ['path', 'footway', 'bridleway', 'steps'].includes(h) && sf === 'wood' ? 'sendero' : 'carretera';
  if (['path', 'footway', 'bridleway', 'steps'].includes(h)) return 'sendero';
  if (h === 'track') return tags.tracktype === 'grade1' ? 'carretera' : 'pista';
  if (UNPAVED.has(sf)) return 'pista';
  if (h === 'cycleway') return 'carretera';
  return 'carretera';
}
/** Trozos de la ruta (de unos `size` m) que se consultan por separado. */
export function surfaceChunks(points, size = 30000) {
  const total = points[points.length - 1].d, n = Math.max(1, Math.round(total / size)), out = [];
  for (let k = 0; k < n; k++) out.push([(k / n) * total, ((k + 1) / n) * total]);
  return out;
}
/** Consulta de Overpass: los caminos a menos de 20 m de la ruta entre d0 y d1, con su forma. */
export function surfaceQuery(points, d0, d1) {
  // un punto cada ~120 m (como mucho 300): la consulta es más ligera y el margen de 30 m cubre las curvas
  const n = Math.min(300, Math.max(2, Math.ceil((d1 - d0) / 120) + 1)), line = [];
  for (let k = 0; k < n; k++) { const p = pointAt(points, d0 + ((d1 - d0) * k) / (n - 1)); line.push(`${p.lat.toFixed(5)},${p.lon.toFixed(5)}`); }
  return `[out:json][timeout:90];way["highway"](around:30,${line.join(',')});out tags geom;`;
}

/**
 * Lee la respuesta de Overpass: devuelve { json } si son datos válidos, o { error, retry } con la causa en
 * palabras (servidor ocupado, consulta demasiado larga o respuesta que no son datos) y si vale la pena
 * volver a intentarlo en unos segundos.
 */
export function readOverpass(status, text) {
  if (status === 429) return { error: 'el servidor está ocupado (demasiadas consultas)', retry: true };
  if (status === 504 || status === 502 || status === 503) return { error: `el servidor no ha podido atender la consulta (${status})`, retry: true };
  if (status >= 400) return { error: `el servidor ha respondido con un error (${status})`, retry: false };
  let json;
  try { json = JSON.parse(text); } catch {
    const t = String(text || '').trim();
    if (/rate_limited|too many requests/i.test(t)) return { error: 'el servidor está ocupado (demasiadas consultas)', retry: true };
    if (/timeout|timed out/i.test(t)) return { error: 'la consulta ha tardado demasiado', retry: true };
    return { error: `la respuesta no son datos (empieza por «${t.slice(0, 40).replace(/\s+/g, ' ')}»)`, retry: false };
  }
  if (json && typeof json.remark === 'string' && /runtime error|timed out|out of memory/i.test(json.remark)) {
    return { error: /timed out/i.test(json.remark) ? 'la consulta ha tardado demasiado' : 'el servidor no ha podido terminar la consulta', retry: true };
  }
  return { json };
}
/**
 * Firme a lo largo de la ruta entre d0 y d1: cada `step` m se busca el camino más cercano (a menos de
 * 25 m) que vaya en la misma dirección que la ruta (así un cruce no se confunde con la carretera).
 * Devuelve tramos [{ d0, d1, cls }] con cls carretera, pista, sendero o '' (desconocido).
 */
export function matchSurface(points, ways, d0, d1, { step = 50, maxDist = 25 } = {}) {
  const lat0 = points[0].lat, kx = 111320 * Math.cos(rad(lat0)), ky = 110540;
  const segs = [];
  for (const w of ways || []) {
    const g = w.geometry || [], cls = surfaceClass(w.tags);
    for (let i = 1; i < g.length; i++) {
      const ax = g[i - 1].lon * kx, ay = g[i - 1].lat * ky, bx = g[i].lon * kx, by = g[i].lat * ky;
      segs.push({ ax, ay, bx, by, cls, ang: Math.atan2(bx - ax, by - ay), minx: Math.min(ax, bx) - maxDist, maxx: Math.max(ax, bx) + maxDist, miny: Math.min(ay, by) - maxDist, maxy: Math.max(ay, by) + maxDist });
    }
  }
  const out = [];
  const push = (a, b, cls) => { const last = out[out.length - 1]; if (last && last.cls === cls && Math.abs(last.d1 - a) < 1e-6) last.d1 = b; else out.push({ d0: a, d1: b, cls }); };
  for (let d = d0; d < d1; d += step) {
    const dm = Math.min(d1, d + step), mid = (d + dm) / 2;
    const p = pointAt(points, mid), px = p.lon * kx, py = p.lat * ky;
    const q1 = pointAt(points, Math.max(0, mid - 30)), q2 = pointAt(points, Math.min(points[points.length - 1].d, mid + 30));
    const head = Math.atan2((q2.lon - q1.lon) * kx, (q2.lat - q1.lat) * ky);
    let best = '', bd = Infinity;
    for (const s of segs) {
      if (px < s.minx || px > s.maxx || py < s.miny || py > s.maxy) continue;
      const vx = s.bx - s.ax, vy = s.by - s.ay, L2 = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((px - s.ax) * vx + (py - s.ay) * vy) / L2));
      let dist = Math.hypot(px - (s.ax + t * vx), py - (s.ay + t * vy));
      const dAng = Math.abs(((s.ang - head + 3 * Math.PI) % (2 * Math.PI)) - Math.PI); // 0 = misma dirección o contraria
      const off = Math.min(dAng, Math.PI - dAng);
      if (off > 0.6) dist += 40; // casi perpendicular: es un cruce
      if (dist < bd) { bd = dist; best = s.cls; }
    }
    push(d, dm, bd <= maxDist ? best : '');
  }
  return out;
}
/** Reparto en % de la distancia: { carretera, pista, sendero, '' }. */
export function surfaceShare(segs, total) {
  const r = { carretera: 0, pista: 0, sendero: 0, '': 0 };
  for (const s of segs) r[s.cls] += s.d1 - s.d0;
  for (const k of Object.keys(r)) r[k] = total ? r[k] / total : 0;
  return r;
}
