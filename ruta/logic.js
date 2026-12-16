// Planificador de ruta: reglas puras (sin DOM ni red) para poder probarlas con `node --test`.
// La lectura de tracks, las subidas y el modelo de marcha viven en lib/track.js (copia de shared/track.js del repositorio de origen; una prueba exige que sean iguales).
import { haversine, bearing, parseGPX, parseFIT, buildTrack, cleanElevation, indexAt, pointAt, gradeAt, headingAt, powerFor, speedFor, TERRAIN, timeline, timeAt, findClimbs, decimate, gradeColor, distAtTime } from './lib/track.js';
export { haversine, bearing, parseGPX, parseFIT, buildTrack, cleanElevation, indexAt, pointAt, gradeAt, headingAt, powerFor, speedFor, TERRAIN, timeline, timeAt, findClimbs, decimate, gradeColor, distAtTime } from './lib/track.js';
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
<gpx version="1.1" creator="Roadbook" xmlns="http://www.topografix.com/GPX/1/1">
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
/**
 * Puntos donde pedir la altitud del terreno: uno cada `step` m (como mucho `max`).
 * Open-Meteo cuenta cada punto como una llamada y el plan gratuito admite 600 por minuto (que también
 * gasta la previsión), así que no se piden más de 500: hasta 50 km, uno cada 100 m; más allá, más espaciados.
 */
export function demSamples(points, { step = 100, max = 500 } = {}) {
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
/** ¿Es el error de Open-Meteo por pasarse del límite de llamadas por minuto? */
export function isMinuteLimit(status, reason) {
  return status === 429 && /minutely/i.test(reason || '');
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
    '["man_made"="water_tap"]["drinking_water"!="no"]', '["natural"="spring"]["drinking_water"="yes"]', '["amenity"="water_point"]',
    // y, en la misma consulta, lo que da nombre a los puertos: collados, picos y pueblos
    '["mountain_pass"="yes"]["name"]', '["natural"="saddle"]["name"]', '["natural"="peak"]["name"]',
    '["place"="village"]["name"]', '["place"="hamlet"]["name"]', '["place"="town"]["name"]', '["place"="city"]["name"]'];
  return `[out:json][timeout:60];(\n${boxes.flatMap((b) => tags.map((t) => `node${t}(${b});`)).join('\n')}\n);out body;`;
}
/** ¿Es un punto de agua potable? (la consulta también trae collados, picos y pueblos para los nombres de los puertos) */
export function isWater(t = {}) {
  return (t.amenity === 'drinking_water' && t.access !== 'private') || (t.amenity === 'fountain' && t.drinking_water === 'yes')
    || (t.man_made === 'water_tap' && t.drinking_water !== 'no') || (t.natural === 'spring' && t.drinking_water === 'yes') || t.amenity === 'water_point';
}
/** Fuentes de la respuesta de Overpass que quedan a menos de `radius` m: con su km de ruta y lo que hay que desviarse. */
export function parseFountains(json, points, { radius = 500 } = {}) {
  const seen = new Set();
  const out = [];
  for (const el of json?.elements || []) {
    if (el.type !== 'node' || seen.has(el.id) || !isWater(el.tags)) continue;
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

// ---------- Avituallamiento: despensa de alimentos y plan por toma ----------
/**
 * Alimentos por defecto (valores orientativos, cada uno los cambia por los de su marca).
 * kind: gel, solido, bebida (bidón), sales, cafeina. hc g, na mg, caf mg, ml. abbr: nombre corto (≤ 6) para el Garmin.
 */
export const FOODS_DEFAULT = [
  { id: 'gel', name: 'Gel', abbr: 'Gel', icon: '⚡', kind: 'gel', hc: 25, na: 50, caf: 0, ml: 0 },
  { id: 'gelcaf', name: 'Gel con cafeína', abbr: 'GelCaf', icon: '☕', kind: 'gel', hc: 25, na: 50, caf: 75, ml: 0 },
  { id: 'gomi', name: 'Gominolas (bolsita)', abbr: 'Gomi', icon: '🍬', kind: 'gel', hc: 30, na: 20, caf: 0, ml: 0 },
  { id: 'barrita', name: 'Barrita energética', abbr: 'Barr', icon: '🍫', kind: 'solido', hc: 40, na: 60, caf: 0, ml: 0 },
  { id: 'barsal', name: 'Barrita salada', abbr: 'BarSal', icon: '🥨', kind: 'solido', hc: 25, na: 250, caf: 0, ml: 0 },
  { id: 'platano', name: 'Plátano', abbr: 'Platan', icon: '🍌', kind: 'solido', hc: 25, na: 0, caf: 0, ml: 0 },
  { id: 'datil', name: 'Dátiles (2)', abbr: 'Datil', icon: '🌴', kind: 'solido', hc: 32, na: 0, caf: 0, ml: 0 },
  { id: 'orejon', name: 'Orejones (5)', abbr: 'Orejon', icon: '🍑', kind: 'solido', hc: 20, na: 0, caf: 0, ml: 0 },
  { id: 'casero', name: 'Bocadillo o pastel de arroz', abbr: 'Bocata', icon: '🥪', kind: 'solido', hc: 40, na: 300, caf: 0, ml: 0 },
  { id: 'fsecos', name: 'Frutos secos (puñado)', abbr: 'FSecos', icon: '🥜', kind: 'solido', hc: 6, na: 0, caf: 0, ml: 0 },
  { id: 'sales', name: 'Pastilla de sales', abbr: 'Sales', icon: '🧂', kind: 'sales', hc: 0, na: 250, caf: 0, ml: 0 },
  { id: 'cafe', name: 'Pastilla de cafeína', abbr: 'Cafe', icon: '💊', kind: 'cafeina', hc: 0, na: 0, caf: 100, ml: 0 },
  { id: 'agua', name: 'Agua', abbr: 'Agua', icon: '💧', kind: 'bebida', hc: 0, na: 0, caf: 0, ml: 500 },
  { id: 'isot', name: 'Bebida isotónica', abbr: 'Isot', icon: '🥤', kind: 'bebida', hc: 30, na: 300, caf: 0, ml: 500 },
  { id: 'bebener', name: 'Bebida energética', abbr: 'BebEn', icon: '🧃', kind: 'bebida', hc: 60, na: 400, caf: 0, ml: 500 },
];

/** Lo que se bebe por hora (ml) según la temperatura media: orientativo, cada uno puede poner el suyo. */
export const drinkPerHour = (tempC) => (tempC === null || tempC === undefined ? 500 : tempC <= 15 ? 400 : tempC <= 25 ? 600 : 800);

/**
 * Bebida a lo largo de la salida: se bebe a `mlh` ml/h; los bidones (cada uno con su contenido, por ml)
 * se vacían uno tras otro y en cada relleno (ms) se llenan todos con `refill` (un alimento de tipo bebida).
 * Devuelve { hcAt(ms) (g de HC bebidos hasta ms), naAt(ms), runOut (ms en que se acaba el líquido o null),
 *   carried (ml que caben), need (ml para toda la salida) }.
 */
export function drinkPlan(total, { mlh = 500, bottles = [], refills = [], refill = null } = {}) {
  const rate = mlh / 3600000; // ml por ms
  const legs = [];
  let ms = 0, runOut = null;
  const fill = () => bottles.map((b) => ({ ...b }));
  let stock = fill();
  const stops = [...refills].filter((r) => r > 0 && r < total).sort((a, b) => a - b);
  let next = 0;
  while (ms < total) {
    const stop = next < stops.length ? stops[next] : total;
    let left = stop;
    for (const b of stock) {
      if (ms >= left) break;
      const dur = Math.min(left - ms, b.ml / rate);
      if (dur > 0) { legs.push({ ms0: ms, ms1: ms + dur, hc: b.ml ? (b.hc / b.ml) * rate : 0, na: b.ml ? (b.na / b.ml) * rate : 0 }); b.ml -= dur * rate; ms += dur; }
    }
    if (ms < left && runOut === null) runOut = ms;
    ms = left;
    if (next < stops.length) { stock = (refill ? bottles.map((b) => ({ ...b, hc: refill.hc * (b.ml0 / (refill.ml || 500)), na: refill.na * (b.ml0 / (refill.ml || 500)), ml: b.ml0 })) : fill()); next++; }
  }
  const sum = (key, t) => legs.reduce((a, l) => a + l[key] * Math.max(0, Math.min(t, l.ms1) - l.ms0), 0);
  return { hcAt: (t) => sum('hc', t), naAt: (t) => sum('na', t), runOut, carried: bottles.reduce((a, b) => a + b.ml0, 0), need: mlh * total / 3600000, legs };
}
/** Bidones a partir de cuántos, de cuántos ml y con qué alimento de tipo bebida. */
export const makeBottles = (n, ml, food) => Array.from({ length: n }, () => ({ ml, ml0: ml, hc: (food?.hc || 0) * (ml / (food?.ml || 500)), na: (food?.na || 0) * (ml / (food?.ml || 500)) }));

// ---------- Avituallamientos de la carrera ----------
/** «Alimento» de una toma que se come en el avituallamiento: no sale de lo que llevas; sus gramos van en cada toma (`hc`). */
export const AVIT_FOOD = { id: 'avit', name: 'Del avituallamiento', abbr: 'Avit', icon: '🏁', kind: 'solido', hc: 0, na: 0, caf: 0 };
/**
 * Tomas encajadas en los avituallamientos donde se para a comer (`food` 'mio': lo tuyo; 'suyo': lo que dan):
 * la toma más cercana (a menos de `winMin` min) se mueve allí; si no hay ninguna, se añade una. Las demás tomas
 * que quedan a menos de `gapMin` min de un avituallamiento se quitan (ya se come allí).
 * `stations`: [{ ms, d, food, name }]. Devuelve las tomas ordenadas, con `station` en las del avituallamiento.
 */
export function stationTomas(times, stations = [], { winMin = 15, gapMin = 10 } = {}) {
  const out = times.map((x) => ({ ...x }));
  for (const st of [...stations].filter((x) => x.food === 'mio' || x.food === 'suyo').sort((a, b) => a.ms - b.ms)) {
    let k = -1, best = winMin * 60000;
    out.forEach((x, i) => { const dt = Math.abs(x.ms - st.ms); if (!x.station && dt <= best) { best = dt; k = i; } });
    if (k >= 0) Object.assign(out[k], { ms: st.ms, d: st.d, moved: '', station: st });
    else out.push({ ms: st.ms, d: st.d, grams: 0, moved: '', station: st });
  }
  const at = out.filter((x) => x.station);
  return out.filter((x) => x.station || !at.some((s) => Math.abs(s.ms - x.ms) < gapMin * 60000)).sort((a, b) => a.ms - b.ms);
}
/** ¿Parece un avituallamiento? Por el nombre, el tipo o el símbolo del waypoint (castellano, catalán, francés, inglés). */
const AVIT_RE = /avit|vitual|ravit|refresc|abastec|\baid\b|feed|food|\bagua\b|aigua|\beau\b|water|drink|bebida|beguda/i;
export const isAvitWpt = (w) => AVIT_RE.test(`${w?.name || ''} ${w?.type || ''} ${w?.sym || ''} ${w?.desc || ''}`);
/**
 * Avituallamientos de los waypoints del archivo: los que lo parecen y están a menos de `maxOff` m del track,
 * con su km (el más cercano) y sin repetir los que caen a menos de 300 m de otro. Devuelve [{ d, name }].
 */
export function stationsFromWpts(wpts, points, { maxOff = 300 } = {}) {
  const out = [];
  for (const w of wpts || []) {
    if (!isAvitWpt(w)) continue;
    const d = nearestD(points, w.lat, w.lon), p = pointAt(points, d);
    if (haversine(p.lat, p.lon, w.lat, w.lon) > maxOff || out.some((o) => Math.abs(o.d - d) < 300)) continue;
    // como los demás waypoints, 15 letras como mucho (lo que enseña el Garmin)
    const nm = (w.name || 'Avituallamiento').replace(/\s+/g, ' ').trim();
    out.push({ d, name: (nm.length > 15 ? nm.replace(/avituallamiento|avituallament/i, 'Avit.') : nm).slice(0, 15).trim() });
  }
  return out.sort((a, b) => a.d - b.d);
}
/** Kilómetros escritos a mano («42, 85,5; 131 170»): en metros, dentro de la ruta, sin repetir y ordenados. */
export function parseKmList(text, total) {
  const out = [];
  for (const m of String(text || '').matchAll(/\d+(?:[.,]\d+)?/g)) {
    const d = parseFloat(m[0].replace(',', '.')) * 1000;
    if (d >= 0 && d <= total && !out.some((x) => Math.abs(x - d) < 100)) out.push(d);
  }
  return out.sort((a, b) => a - b).slice(0, 30);
}

/**
 * Plan de comida por toma. Las horas salen de feedingPlan (modo inteligente o cada `everyMin`); en cada toma
 * se eligen 1 o 2 alimentos de la despensa para llegar a lo que toca hasta la siguiente toma (g/h × tiempo,
 * menos lo que aportan los bidones), arrastrando lo que falte o sobre a la siguiente. Reglas:
 * sólidos solo en los primeros 2/3 y en llano (ni en rampa > 5 % ni bajando > 3 %); geles en subidas y al final;
 * cafeína desde la mitad y hasta `cafMax` mg; se evita repetir el mismo alimento en dos tomas seguidas;
 * sales (si están en la despensa) cada 60 min con calor (≥ 22 °C) o cada 90 si no, junto a la toma más cercana.
 * `foods`: alimentos activos (no bebidas); `stock`: { id: unidades } si solo vale lo que se lleva (si no, sin límite).
 * Devuelve [{ ms, d, moved, items: [{ id, n }] }].
 */
export function fuelPlan(points, t, { gph = 90, everyMin = 30, smart = true, foods = [], stock = null, drink = null, cafMax = 200, tempC = null, stations = [] } = {}) {
  const total = t[t.length - 1];
  const times = stationTomas(feedingPlan(points, t, { gph, everyMin, smart }), stations);
  const at = (ms) => distAtTime(points, t, ms);
  const left = stock ? { ...stock } : null;
  const eat = foods.filter((f) => f.kind === 'gel' || f.kind === 'solido');
  const caffeine = foods.filter((f) => f.kind === 'cafeina');
  let eaten = 0, caf = 0, prev = new Set();
  const used = {};
  const out = [];
  times.forEach((tm, i) => {
    const nextMs = i + 1 < times.length ? times[i + 1].ms : total;
    const want = (gph * nextMs) / 3600000 - (drink ? drink.hcAt(nextMs) : 0) - eaten; // lo que falta hasta la siguiente toma
    const g = gradeAt(points, tm.d, 300), phase = tm.ms / total;
    const solidOk = phase < 2 / 3 && g <= 0.05 && g >= -0.03;
    const preferGel = g > 0.04 || phase >= 2 / 3;
    const items = [];
    let need = want;
    // en un avituallamiento donde se come de lo que dan: lo que toca hasta la siguiente toma, sin tirar de lo que llevas
    if (tm.station?.food === 'suyo') {
      const hc = Math.max(20, Math.min(150, Math.round(want / 5) * 5));
      items.push({ id: AVIT_FOOD.id, n: 1, hc }); eaten += hc; prev = new Set();
      out.push({ ms: tm.ms, d: tm.d, moved: '', items, station: tm.station.name || '' });
      return;
    }
    const avail = (f) => (!left || (left[f.id] || 0) > 0) && f.hc > 0 && (f.kind !== 'solido' || solidOk) && (!f.caf || (phase >= 0.5 && caf + f.caf <= cafMax));
    for (let k = 0; k < 2 && need > 8; k++) {
      const cands = eat.filter((f) => avail(f) && !items.some((x) => x.id === f.id));
      if (!cands.length) break;
      const score = (f) => {
        let s = Math.abs(need - f.hc);
        if (f.hc > need + 15) s += 20;                       // pasarse mucho
        if (preferGel && f.kind === 'solido') s += 25;       // en subida o al final, mejor gel
        if (!preferGel && f.kind === 'gel' && phase < 1 / 3 && solidOk) s += 12; // al principio y en llano, mejor sólido
        if (prev.has(f.id)) s += 18;                         // variar: no repetir la toma anterior
        s += 4 * (used[f.id] || 0);                          // ni tirar siempre del mismo
        if (f.caf) s += phase < 0.75 ? 6 : -4;               // la cafeína, mejor hacia el final
        return s;
      };
      const f = cands.sort((a, b) => score(a) - score(b) || a.id.localeCompare(b.id))[0];
      items.push({ id: f.id, n: 1 });
      used[f.id] = (used[f.id] || 0) + 1;
      need -= f.hc; eaten += f.hc; caf += f.caf || 0;
      if (left) left[f.id] = (left[f.id] || 0) - 1;
    }
    prev = new Set(items.map((x) => x.id));
    out.push({ ms: tm.ms, d: tm.d, moved: tm.moved, items, ...(tm.station ? { station: tm.station.name || '' } : {}) });
  });
  // sales: cada 60 min con calor, cada 90 si no; a la toma más cercana
  const salt = foods.find((f) => f.kind === 'sales');
  if (salt && out.length && total > 90 * 60000) {
    const every = (tempC !== null && tempC >= 22 ? 60 : 90) * 60000;
    for (let ms = every; ms < total - 15 * 60000; ms += every) {
      if (left && (left[salt.id] || 0) <= 0) break;
      const tk = out.reduce((b, x) => (Math.abs(x.ms - ms) < Math.abs(b.ms - ms) ? x : b), out[0]);
      const it = tk.items.find((x) => x.id === salt.id);
      if (it) it.n++; else tk.items.push({ id: salt.id, n: 1 });
      if (left) left[salt.id]--;
    }
  }
  // pastilla de cafeína: si no se ha llegado a la cafeína prevista con geles, una a 2/3 de la salida
  const pill = caffeine[0];
  if (pill && caf + pill.caf <= cafMax && out.length && total > 120 * 60000 && (!left || (left[pill.id] || 0) > 0)) {
    const tk = out.reduce((b, x) => (Math.abs(x.ms - total * 2 / 3) < Math.abs(b.ms - total * 2 / 3) ? x : b), out[0]);
    tk.items.push({ id: pill.id, n: 1 });
  }
  return out;
}

/**
 * Totales del plan: HC (comida + bebida), sodio, cafeína y, por cada hora, HC frente al objetivo.
 * `byId`: alimentos por id (o la copia guardada en cada toma). Devuelve { hc, na, caf, hours: [{ h, hc, target }], low: [horas] }.
 */
export function fuelTotals(tomas, byId, total, { gph = 90, drink = null } = {}) {
  let hc = 0, na = 0, caf = 0;
  const H = Math.max(1, Math.ceil(total / 3600000)), hours = Array.from({ length: H }, (_, h) => ({ h, hc: 0, target: gph * Math.min(1, (total - h * 3600000) / 3600000) }));
  for (const tk of tomas) for (const it of tk.items) {
    const f = it.food || byId[it.id];
    if (!f) continue;
    hc += f.hc * it.n; na += (f.na || 0) * it.n; caf += (f.caf || 0) * it.n;
    hours[Math.min(H - 1, Math.floor(tk.ms / 3600000))].hc += f.hc * it.n;
  }
  if (drink) {
    hc += drink.hcAt(total); na += drink.naAt(total);
    hours.forEach((x) => { x.hc += drink.hcAt(Math.min(total, (x.h + 1) * 3600000)) - drink.hcAt(x.h * 3600000); });
  }
  const low = hours.filter((x) => x.target > 20 && x.hc < 0.8 * x.target && x.h > 0).map((x) => x.h);
  return { hc, na, caf, hours, low };
}

/** Aviso de una toma para el Garmin: abreviaturas sin emojis y los gramos («Gel+Barr 65g»), como mucho 15 caracteres. */
export function fuelLabel(items, byId) {
  const fs = items.map((it) => ({ f: it.food || byId[it.id], n: it.n })).filter((x) => x.f);
  if (!fs.length) return 'Comer';
  const g = Math.round(fs.reduce((a, x) => a + x.f.hc * x.n, 0));
  const main = fs.filter((x) => x.f.hc > 0);
  const names = (main.length ? main : fs).map((x) => (x.n > 1 ? `${x.n}${x.f.abbr}` : x.f.abbr));
  const tail = g ? ` ${g}g` : '';
  // si no cabe, se quitan alimentos del final y se dice cuántos más hay («Barr+Gel+1 97g»)
  let keep = names.length, s = names.join('+');
  while ((s + tail).length > 15 && keep > 1) { keep--; s = `${names.slice(0, keep).join('+')}+${names.length - keep}`; }
  if ((s + tail).length > 15) s = s.slice(0, 15 - tail.length);
  // el Garmin no enseña emojis: fuera; las tildes se quitan (á → a) en vez de perder la letra
  return (s + tail).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, '').replace(/\s+/g, ' ').trim().slice(0, 15);
}

// ---------- Nombres de los puertos (OpenStreetMap) ----------
const osmName = (t = {}) => (t['name:es'] || t.name || '').trim();
/**
 * Nombre de cada subida a partir de los nodos de OpenStreetMap (collados, picos y pueblos con nombre):
 * 1) un collado o puerto (mountain_pass, natural=saddle) a ≤ 250 m del track, entre 600 m antes de la cima y
 *    1 km después (la cima detectada puede quedar algo antes de la real); 2) un pico en ese mismo tramo a ≤ 400 m del track y con su altitud a menos de 40 m de la
 *    de la cima (si no, es la montaña de encima, no el puerto); 3) un pueblo a ≤ 800 m del track en la mitad
 *    alta de la subida o justo después: «Subida a <pueblo>». Prefiere el nombre en castellano.
 * Devuelve, por subida, { name, source } o null.
 */
export function climbNames(elements, points, climbs) {
  const named = (elements || []).filter((e) => e.type === 'node' && osmName(e.tags));
  const lat0 = points[0].lat, kx = 111320 * Math.cos(rad(lat0)), ky = 110540;
  return climbs.map((c) => {
    // distancia al track solo en el tramo de esta subida (y 1 km más): en una ida y vuelta no se confunde con la vuelta
    const i0 = indexAt(points, Math.max(0, c.start - 200)), i1 = indexAt(points, c.end + 1000);
    const nodes = named.map((e) => {
      let bd = Infinity, bi = i0;
      for (let i = i0; i <= i1; i++) { const dd = ((points[i].lon - e.lon) * kx) ** 2 + ((points[i].lat - e.lat) * ky) ** 2; if (dd < bd) { bd = dd; bi = i; } }
      return { ...e, d: points[bi].d, off: Math.sqrt(bd), name: osmName(e.tags) };
    });
    const near = (n, before, after) => n.d >= c.end - before && n.d <= c.end + after;
    const best = (list) => list.sort((a, b) => a.off - b.off || Math.abs(a.d - c.end) - Math.abs(b.d - c.end))[0];
    const pass = best(nodes.filter((n) => (n.tags.mountain_pass === 'yes' || n.tags.natural === 'saddle') && n.off <= 250 && near(n, 600, 1000)));
    if (pass) return { name: pass.name, source: 'collado' };
    const peak = best(nodes.filter((n) => n.tags.natural === 'peak' && n.off <= 400 && near(n, 600, 1000)
      && Number.isFinite(parseFloat(n.tags.ele)) && Math.abs(parseFloat(n.tags.ele) - c.top) <= 40));
    if (peak) return { name: peak.name, source: 'pico' };
    const town = best(nodes.filter((n) => /^(village|hamlet|town)$/.test(n.tags.place || '') && n.off <= 800
      && n.d >= c.start + 0.5 * (c.end - c.start) && n.d <= c.end + 1000));
    if (town) return { name: `Subida a ${town.name}`, source: 'pueblo' };
    return null;
  });
}
// ---------- Poblaciones por las que pasa la ruta (para orientarse en el perfil) ----------
const PLACE_RANK = { city: 4, town: 3, village: 2, hamlet: 1 };
/**
 * Poblaciones (de los nodos de OpenStreetMap ya descargados) por las que la ruta pasa a menos de `radius` m,
 * con el punto de la ruta más cercano. Si la ruta pasa dos veces (ida y vuelta), sale dos veces. Ordenadas de
 * más a menos importante: ciudad, villa, pueblo, aldea y, dentro de cada tipo, por habitantes si los hay.
 */
export function townsAlong(elements, points, { radius = 1000, types = ['city', 'town', 'village', 'hamlet'] } = {}) {
  const lat0 = points[0].lat, kx = 111320 * Math.cos(rad(lat0)), ky = 110540, r2 = radius * radius;
  const seen = new Set(), out = [];
  for (const e of elements || []) {
    const place = e?.tags?.place, name = osmName(e?.tags);
    if (e?.type !== 'node' || !name || !types.includes(place) || seen.has(e.id)) continue;
    seen.add(e.id);
    const pop = parseInt(String(e.tags.population || '').replace(/[.\s]/g, ''), 10);
    // tramos seguidos de la ruta a menos de `radius`: uno por cada pasada, con su punto más cercano
    let best = null;
    const flush = () => { if (best) out.push({ name, place, pop: Number.isFinite(pop) ? pop : 0, d: best.d, off: Math.sqrt(best.dd) }); best = null; };
    let lastIn = -Infinity;
    for (let i = 0; i < points.length; i++) {
      const p = points[i], dd = ((p.lon - e.lon) * kx) ** 2 + ((p.lat - e.lat) * ky) ** 2;
      if (dd > r2) { if (best && p.d - lastIn > 2000) flush(); continue; }
      lastIn = p.d;
      if (!best || dd < best.dd) best = { d: p.d, dd };
    }
    flush();
  }
  return out.sort((a, b) => PLACE_RANK[b.place] - PLACE_RANK[a.place] || b.pop - a.pop || a.off - b.off);
}
/**
 * Cuáles caben en el perfil sin pisarse: se colocan de más a menos importante y solo si su etiqueta (de ancho
 * `width(nombre)`) no se solapa con otra ya puesta. `x(d)` da la posición en pantalla. Devuelve [{ ...pueblo, x }].
 */
export function placeTowns(towns, x, width, { gap = 6, x0 = -Infinity, x1 = Infinity } = {}) {
  const put = [];
  for (const t of towns) {
    const w = width(t.name), cx = Math.min(x1 - w / 2, Math.max(x0 + w / 2, x(t.d)));
    if (put.some((o) => Math.abs(o.cx - cx) < (o.w + w) / 2 + gap)) continue;
    put.push({ ...t, x: x(t.d), cx, w });
  }
  return put.sort((a, b) => a.d - b.d);
}
/** Nombre corto para el Garmin: abrevia antes de cortar («Puerto de» → «Pto»), sin tildes, como mucho 15 caracteres. */
export function garminName(name) {
  const ab = [[/^Puerto de (los |las |la |el )?/i, 'Pto '], [/^Port de (la |l')?/i, 'Pt '], [/^Coll de (la |l')?/i, 'Coll '], [/^Collado de (la |el |los |las )?/i, 'Cdo '],
    [/^Alto de (la |el |los |las )?/i, 'Alto '], [/^Subida a /i, 'A '], [/^Coll del /i, 'Coll '], [/^Puerto del /i, 'Pto '], [/^Alto del /i, 'Alto ']];
  let s = String(name || '');
  for (const [re, to] of ab) if (re.test(s)) { s = s.replace(re, to); break; }
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, '').replace(/\s+/g, ' ').trim().slice(0, 15).trim();
}
/** Posición de la cima de una subida, para guardar su nombre puesto a mano (vale en los dos sentidos y en cualquier tramo). */
export function summitKey(points, c) {
  const p = pointAt(points, c.end);
  return `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
}
/** Nombre puesto a mano para esta cima: el guardado a menos de `tol` m de ella (la cima se mueve un poco según el sentido). */
export function manualName(saved, points, c, tol = 250) {
  const p = pointAt(points, c.end);
  let best = null, bd = Infinity;
  for (const [k, v] of Object.entries(saved || {})) {
    const [la, lo] = k.split(',').map(Number), d = haversine(p.lat, p.lon, la, lo);
    if (d <= tol && d < bd) { bd = d; best = v; }
  }
  return best;
}

/** Lo que vale la pena guardar de la respuesta: agua a ≤ 600 m y nodos con nombre a ≤ 1,2 km del track, con las etiquetas justas. */
export function trimOsm(elements, points) {
  const keep = ['name', 'name:es', 'ele', 'natural', 'mountain_pass', 'place', 'amenity', 'drinking_water', 'man_made', 'access', 'seasonal', 'disused', 'name:ca', 'population'];
  const out = [];
  for (const e of elements || []) {
    if (e.type !== 'node' || !e.tags) continue;
    const water = isWater(e.tags), named = !!osmName(e.tags);
    if (!water && !named) continue;
    const p = pointAt(points, nearestD(points, e.lat, e.lon));
    if (haversine(p.lat, p.lon, e.lat, e.lon) > (water ? 600 : 1200)) continue;
    const tags = {};
    for (const k of keep) if (e.tags[k] !== undefined) tags[k] = e.tags[k];
    out.push({ type: 'node', id: e.id, lat: e.lat, lon: e.lon, tags });
  }
  return out;
}

// ---------- Muros (tramos muy empinados) ----------
/**
 * ¿Se pueden detectar muros con esta altitud? Hace falta la del archivo (no la del modelo del terreno, que
 * es una cuadrícula de 90 m y aplana las rampas cortas) y que no tenga mucho ruido. Devuelve '' si se puede,
 * o el motivo en palabras.
 */
export function wallsUnavailable(track, eleSrc) {
  if (!track.hasEle) return 'el archivo no trae altitud';
  if (eleSrc === 'dem') return 'la altitud del terreno es demasiado suave para ver muros';
  if ((track.quality?.noise ?? 0) > 3) return 'la altitud de este archivo tiene demasiado ruido para ver muros';
  return '';
}
/**
 * Muros: tramos de ≥ 100 m con una pendiente de ≥ 12 % medida en 200 m (o ≥ 14 % en 100 m), sobre la altitud
 * limpia (sin picos ni saltos de túneles) y con solo ±30 m de suavizado. Los tramos seguidos (a menos de
 * 100 m) se funden en uno. Devuelve [{ start, end, length, avg, max }] (distancias en m).
 */
export function findWalls(points, { win = 200, minLen = 100 } = {}) {
  const n = points.length, total = points[n - 1].d;
  if (n < 5 || total < win) return [];
  const e = cleanElevation(points), sm = new Array(n);
  let lo = 0, hi = 0, sum = 0;
  for (let i = 0; i < n; i++) {
    while (hi < n && points[hi].d <= points[i].d + 30) sum += e[hi++];
    while (points[lo].d < points[i].d - 30) sum -= e[lo++];
    sm[i] = sum / (hi - lo);
  }
  const at = (d) => { const i = indexAt(points, d); if (i === 0) return sm[0]; const a = points[i - 1], b = points[i], f = b.d === a.d ? 0 : (d - a.d) / (b.d - a.d); return sm[i - 1] + (sm[i] - sm[i - 1]) * f; };
  const hot = [];
  for (let d = 0; d + 100 <= total; d += 25) {
    const g200 = d + win <= total ? (at(d + win) - at(d)) / win : 0, g100 = (at(d + 100) - at(d)) / 100;
    if (g200 >= 0.12) hot.push([d, d + win]); else if (g100 >= 0.14) hot.push([d, d + 100]);
  }
  const merged = [];
  for (const [a, b] of hot) { const l = merged[merged.length - 1]; if (l && a <= l[1] + 100) l[1] = Math.max(l[1], b); else merged.push([a, b]); }
  return merged.map(([a0, b0]) => {
    // la ventana de 200 m desborda el muro por los dos lados: se recorta a donde la pendiente a 50 m sigue siendo de muro
    let a = null, b = a0, mx = 0;
    for (let d = a0; d + 50 <= b0; d += 25) {
      const g = (at(d + 50) - at(d)) / 50; mx = Math.max(mx, g);
      if (g >= 0.12) { if (a === null) a = d; b = d + 50; }
    }
    if (a === null) { a = a0; b = b0; }
    return { start: a, end: b, length: b - a, avg: (at(b) - at(a)) / (b - a), max: mx };
  }).filter((w) => w.length >= minLen);
}
/** Aviso de un muro para el Garmin: «Muro14%300m» (≤ 15 caracteres, sin espacios por si el Edge lo corta). */
export function wallLabel(w) {
  const len = w.length >= 1000 ? `${(Math.round(w.length / 100) / 10).toFixed(1)}km` : `${Math.round(w.length / 50) * 50}m`;
  return `Muro${Math.round(w.avg * 100)}%${len}`.slice(0, 15);
}

// ---------- Mejor día de los próximos 7 ----------
/** URL de Open-Meteo para varios días seguidos: pocas variables y pocos puntos, para que la petición sea ligera. */
export function weekUrl(samples, fromMs, days = 8) {
  const day = (ms) => new Date(ms).toISOString().slice(0, 10);
  const q = new URLSearchParams({
    latitude: samples.map((s) => s.lat.toFixed(3)).join(','), longitude: samples.map((s) => s.lon.toFixed(3)).join(','),
    hourly: 'temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m',
    daily: 'sunrise,sunset', wind_speed_unit: 'kmh', timezone: 'GMT', timeformat: 'unixtime',
    start_date: day(fromMs - 86400000), end_date: day(fromMs + (days + 1) * 86400000),
  });
  return `https://api.open-meteo.com/v1/forecast?${q}`;
}
/** Nota de una salida (menor = mejor): viento y lluvia como departureScore, más el frío y el calor. */
export function dayScore(wx, darkMin, tmin, tmax) {
  return departureScore(wx, darkMin) + 3 * Math.max(0, 4 - tmin) + 3 * Math.max(0, tmax - 30);
}
/** Cuánto fiarse de la previsión según los días que faltan. */
export const reliability = (daysAhead) => (daysAhead <= 2 ? 'fiable' : daysAhead <= 4 ? 'orientativa' : 'muy orientativa');
/**
 * Para cada día (`dayStarts`: ms de la medianoche local de cada uno) busca la hora de salida con la mejor
 * nota entre las 0:00 y las 24:00 (cada `step` ms, no antes de `now` + 30 min; la oscuridad ya penaliza las salidas
 * de noche) con la previsión `json` de Open-Meteo para `samples` (puntos de la ruta con su rumbo) y `offsets`
 * (ms desde la salida hasta cada punto). Devuelve por día { day, st, score, tmin, tmax, headShare, meanHead,
 * maxWind, rain, code, reliability } o { day, none: true } si no hay previsión para ese día.
 */
export function bestDays(json, samples, offsets, total, dayStarts, { now = Date.now(), step = 1800000 } = {}) {
  const list = Array.isArray(json) ? json : [json];
  const h0 = list[0]?.hourly, daily = list[0]?.daily;
  if (!h0?.time?.length) return dayStarts.map((day) => ({ day, none: true }));
  const last = h0.time[h0.time.length - 1] * 1000, first = h0.time[0] * 1000;
  return dayStarts.map((day, k) => {
    const rise = daily?.sunrise?.map((t) => t * 1000).find((t) => t >= day && t < day + 86400000);
    const set = daily?.sunset?.map((t) => t * 1000).find((t) => t >= day && t < day + 86400000);
    let best = null;
    for (let st = Math.max(day, Math.ceil((now + 1800000) / step) * step); st < day + 86400000; st += step) {
      if (st < first || st + total > last) continue;
      const wx = weatherAlong(samples, offsets.map((o) => st + o), json).filter((w) => w.wind !== undefined);
      if (!wx.length) continue;
      const dark = rise && set ? Math.max(0, rise - st) / 60000 + Math.max(0, st + total - set) / 60000 : 0;
      const temps = wx.map((w) => w.temp), tmin = Math.min(...temps), tmax = Math.max(...temps);
      const score = dayScore(wx, dark, tmin, tmax);
      if (!best || score < best.score) best = { st, score, wx, tmin, tmax, dark };
    }
    if (!best) return { day, none: true };
    const { wx } = best;
    return { day, st: best.st, score: best.score, tmin: best.tmin, tmax: best.tmax,
      headShare: wx.filter((w) => w.rel.kind === 'cara').length / wx.length, meanHead: wx.reduce((a, w) => a + Math.max(0, w.rel.head), 0) / wx.length,
      darkMin: best.dark, maxWind: Math.max(...wx.map((w) => w.wind)), rain: Math.max(...wx.map((w) => w.rainProb ?? 0)), code: wx.reduce((c, w) => (w.code > c ? w.code : c), 0), reliability: reliability(k) };
  });
}

// ---------- Enlace del plan (sin servidor) ----------
/** Simplifica la ruta a como mucho `max` puntos (Douglas-Peucker en 3D: la altitud pesa ×3 para no perder el perfil). */
export function simplifyRoute(points, max = 250) {
  const n = points.length;
  if (n <= max) return points.map((_, i) => i);
  const lat0 = points[0].lat, kx = 111320 * Math.cos(rad(lat0)), ky = 110540;
  const X = points.map((p) => p.lon * kx), Y = points.map((p) => p.lat * ky), Z = points.map((p) => (p.es ?? p.ele ?? 0) * 3);
  const run = (eps) => {
    const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
    const stack = [[0, n - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      const vx = X[b] - X[a], vy = Y[b] - Y[a], vz = Z[b] - Z[a], L2 = vx * vx + vy * vy + vz * vz || 1;
      let md = -1, mi = -1;
      for (let i = a + 1; i < b; i++) {
        const t = Math.max(0, Math.min(1, ((X[i] - X[a]) * vx + (Y[i] - Y[a]) * vy + (Z[i] - Z[a]) * vz) / L2));
        const dx = X[i] - (X[a] + t * vx), dy = Y[i] - (Y[a] + t * vy), dz = Z[i] - (Z[a] + t * vz), d = dx * dx + dy * dy + dz * dz;
        if (d > md) { md = d; mi = i; }
      }
      if (md > eps * eps) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
    }
    const idx = []; for (let i = 0; i < n; i++) if (keep[i]) idx.push(i);
    return idx;
  };
  let lo = 0.5, hi = 20000, best = run(hi);
  for (let k = 0; k < 18; k++) { const mid = Math.sqrt(lo * hi), r = run(mid); if (r.length > max) lo = mid; else { hi = mid; best = r; } }
  return best;
}
const zz = (v) => (v << 1) ^ (v >> 31), unzz = (u) => (u >>> 1) ^ -(u & 1);
function putVar(out, v) { v >>>= 0; while (v > 0x7f) { out.push((v & 0x7f) | 0x80); v >>>= 7; } out.push(v); }
function getVar(buf, st) { let v = 0, sh = 0, b; do { if (st.p >= buf.length || sh > 28) throw new Error('enlace dañado'); b = buf[st.p++]; v |= (b & 0x7f) << sh; sh += 7; } while (b & 0x80); return v >>> 0; }
const b64u = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = (str) => { const s = atob(str.replace(/-/g, '+').replace(/_/g, '/')); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
async function pipe(bytes, stream, cap = Infinity) {
  const rd = new Blob([bytes]).stream().pipeThrough(stream).getReader(), parts = [];
  let size = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; size += value.length; if (size > cap) { rd.cancel(); throw new Error('enlace demasiado grande'); } parts.push(value); }
  const out = new Uint8Array(size); let o = 0; for (const c of parts) { out.set(c, o); o += c.length; }
  return out;
}
export const LINK_MAX_CHARS = 12000, LINK_INFLATED_MAX = 200000;
/**
 * Código del plan para ir en el enlace (#p=…): `plan` = { name, start, pace, range, wps, cnames } y `points` (la
 * ruta entera, en el sentido de la marcha). Devuelve el texto (empieza por «z» si va comprimido, «r» si no).
 */
export async function encodePlan(plan, points, { max = 250 } = {}) {
  const idx = simplifyRoute(points, max), head = new TextEncoder().encode(JSON.stringify({ v: 1, ...plan, dist: Math.round(points[points.length - 1].d) })); // dist: la ruta simplificada es más corta; sirve para reescalar el tramo y los avisos
  const out = []; putVar(out, head.length); for (const b of head) out.push(b);
  putVar(out, idx.length);
  let pl = 0, po = 0, pe = 0;
  for (const i of idx) {
    const la = Math.round(points[i].lat * 1e5), lo = Math.round(points[i].lon * 1e5), el = Math.round(points[i].es ?? points[i].ele ?? 0);
    putVar(out, zz(la - pl)); putVar(out, zz(lo - po)); putVar(out, zz(el - pe)); pl = la; po = lo; pe = el;
  }
  const raw = Uint8Array.from(out);
  if (typeof CompressionStream === 'function') return `z${b64u(await pipe(raw, new CompressionStream('deflate-raw')))}`;
  return `r${b64u(raw)}`;
}
/**
 * Lee el código de un enlace. Todo lo que llega se comprueba y se acota (es de otra persona): como mucho 12.000
 * caracteres, 200 KB ya descomprimido, 5.000 puntos y números en su rango. Lanza un Error con el motivo en palabras.
 */
export async function decodePlan(code) {
  if (typeof code !== 'string' || code.length < 20 || code.length > LINK_MAX_CHARS || !/^[zr][A-Za-z0-9_-]+$/.test(code)) throw new Error('el enlace está cortado o no es de la app');
  let raw;
  try { raw = unb64u(code.slice(1)); } catch { throw new Error('el enlace está cortado o no es de la app'); }
  if (code[0] === 'z') {
    if (typeof DecompressionStream !== 'function') throw new Error('este navegador es demasiado antiguo para abrir el enlace (actualízalo)');
    try { raw = await pipe(raw, new DecompressionStream('deflate-raw'), LINK_INFLATED_MAX); } catch (e) { throw new Error(/grande/.test(e.message) ? e.message : 'el enlace está dañado'); }
  }
  const st = { p: 0 };
  const hl = getVar(raw, st);
  if (hl < 2 || hl > 6000 || st.p + hl > raw.length) throw new Error('enlace dañado');
  let head;
  try { head = JSON.parse(new TextDecoder().decode(raw.subarray(st.p, st.p + hl))); } catch { throw new Error('enlace dañado'); }
  st.p += hl;
  const n = getVar(raw, st);
  if (!head || head.v !== 1 || n < 2 || n > 5000) throw new Error('enlace dañado');
  const pts = []; let la = 0, lo = 0, el = 0;
  for (let i = 0; i < n; i++) {
    la += unzz(getVar(raw, st)); lo += unzz(getVar(raw, st)); el += unzz(getVar(raw, st));
    if (Math.abs(la) > 9000000 || Math.abs(lo) > 18000000 || el < -500 || el > 9000) throw new Error('enlace dañado');
    pts.push([la / 1e5, lo / 1e5, el]);
  }
  const num = (v, a, b, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
  const str = (v, m) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').slice(0, m) : '');
  const pc = head.pace && typeof head.pace === 'object' ? head.pace : {};
  const pace = { mode: pc.mode === 'power' ? 'power' : 'speed', kmh: num(pc.kmh, 10, 50, 27), pFlat: num(pc.pFlat, 60, 500, 200), pClimb: num(pc.pClimb, 60, 600, 220),
    rider: num(pc.rider, 30, 150, 72), bike: num(pc.bike, 5, 30, 8), terrain: TERRAIN[pc.terrain] ? pc.terrain : 'road', stopsPH: [0, 5, 10, 15].includes(pc.stopsPH) ? pc.stopsPH : 0 };
  let total = 0; for (let i = 1; i < pts.length; i++) total += haversine(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
  if (total < 200) throw new Error('enlace dañado');
  const sc = typeof head.dist === 'number' && head.dist >= 200 && head.dist < 3e6 ? total / head.dist : 1; // de la distancia de la ruta real a la de la simplificada
  const range = Array.isArray(head.range) && head.range.length === 2 && head.range.every((x) => typeof x === 'number' && Number.isFinite(x)) && head.range[0] >= 0 && head.range[1] > head.range[0] && head.range[1] * sc <= total * 1.05 + 100 ? [head.range[0] * sc, Math.min(head.range[1] * sc, total)] : null;
  const wps = (Array.isArray(head.wps) ? head.wps : []).slice(0, 40).filter((w) => w && typeof w.d === 'number' && Number.isFinite(w.d) && w.d >= 0 && w.d * sc <= total * 1.05 + 100)
    .map((w) => ({ d: Math.min(w.d * sc, total), type: str(w.type, 12) || 'otro', name: str(w.name, 15) || 'Aviso',
      ...(['no', 'mio', 'suyo'].includes(w.food) ? { food: w.food } : {}), ...(w.water === false ? { water: false } : {}) }));
  const cnames = {};
  for (const [k, v] of Object.entries(head.cnames && typeof head.cnames === 'object' ? head.cnames : {}).slice(0, 12)) if (/^-?\d{1,3}\.\d{1,6},-?\d{1,3}\.\d{1,6}$/.test(k) && typeof v === 'string') cnames[k] = str(v, 40);
  return { name: str(head.name, 60) || 'Ruta compartida', start: num(head.start, 0, 4e12, Date.now() + 86400000), pace, range, wps, cnames, points: pts, km: total / 1000 };
}

// ---------- Comparar lo previsto con lo real ----------
/** Actividad grabada en GPX: puntos con hora (y potencia si el archivo la trae). Los que no tienen hora se descartan. */
export function parseRideGPX(text) {
  const out = [], re = /<(?:\w+:)?trkpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?trkpt>)/g;
  let m;
  while ((m = re.exec(text))) {
    const lat = parseFloat(/\blat\s*=\s*["']([^"']+)/.exec(m[1])?.[1]), lon = parseFloat(/\blon\s*=\s*["']([^"']+)/.exec(m[1])?.[1]);
    const t = Date.parse(/<(?:\w+:)?time>\s*([^<\s]+)/.exec(m[2] || '')?.[1] ?? '');
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(t)) continue;
    const w = parseFloat(/<(?:\w+:)?power>\s*([^<\s]+)/i.exec(m[2] || '')?.[1]);
    out.push({ lat, lon, t, w: Number.isFinite(w) ? w : null });
  }
  return out;
}
/**
 * Actividad grabada en FIT: puntos «record» con posición, hora y potencia. Entiende las cabeceras de hora
 * comprimida (Wahoo y algunos Garmin) reconstruyéndola con la última hora completa. Es aparte de parseFIT,
 * que es del módulo compartido con Pacing y solo lee el recorrido.
 */
export function parseRideFIT(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u8.length < 14) throw new Error('Archivo FIT demasiado corto');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (String.fromCharCode(u8[8], u8[9], u8[10], u8[11]) !== '.FIT') throw new Error('No es un archivo FIT');
  const end = Math.min(u8.length, u8[0] + dv.getUint32(4, true)), defs = {}, out = [], SEMI = 180 / 2 ** 31, EPOCH = 631065600;
  let p = u8[0], ref = 0;
  while (p < end) {
    const h = u8[p++];
    let local, isDef = false, cts = null;
    if (h & 0x80) {
      local = (h >> 5) & 3;
      const off = h & 0x1f; let ts = (ref & ~0x1f) + off; if (off < (ref & 0x1f)) ts += 32;
      cts = ts; ref = ts;
    } else { local = h & 0x0f; isDef = !!(h & 0x40); }
    if (isDef) {
      const little = u8[p + 1] === 0, global = dv.getUint16(p + 2, little), n = u8[p + 4];
      p += 5;
      const fields = []; for (let i = 0; i < n; i++, p += 3) fields.push({ num: u8[p], size: u8[p + 1] });
      let dev = 0; if (h & 0x20) { const nd = u8[p++]; for (let i = 0; i < nd; i++, p += 3) dev += u8[p + 1]; }
      defs[local] = { global, little, fields, dev };
      continue;
    }
    const d = defs[local];
    if (!d) throw new Error('Archivo FIT dañado');
    let q = p, lat = null, lon = null, w = null, ts = cts;
    for (const f of d.fields) {
      if (f.num === 253 && f.size === 4) { const v = dv.getUint32(q, d.little); if (v !== 0xffffffff) { ts = v; ref = v; } }
      else if (d.global === 20 && f.num === 0 && f.size === 4) { const v = dv.getInt32(q, d.little); if (v !== 0x7fffffff) lat = v * SEMI; }
      else if (d.global === 20 && f.num === 1 && f.size === 4) { const v = dv.getInt32(q, d.little); if (v !== 0x7fffffff) lon = v * SEMI; }
      else if (d.global === 20 && f.num === 7 && f.size === 2) { const v = dv.getUint16(q, d.little); if (v !== 0xffff) w = v; }
      q += f.size;
    }
    if (d.global === 20 && lat !== null && lon !== null && ts !== null) out.push({ lat, lon, t: (ts + EPOCH) * 1000, w });
    p += d.fields.reduce((a, f) => a + f.size, 0) + d.dev;
  }
  return out;
}

/**
 * Sitúa cada punto de la actividad sobre el recorrido planificado, SIEMPRE hacia delante: cada punto se busca
 * solo desde un poco por detrás hasta lo que se puede haber avanzado en ese tiempo (así, en una ida y vuelta por
 * la misma carretera, la vuelta no salta a la ida). Se descartan los puntos a más de 150 m; tras 8 seguidos
 * fuera se busca en todo lo que queda por delante (atajos). Devuelve { pts: [{ d, t, w, lat, lon }], off, n }.
 */
export function matchRide(points, ride, { maxOff = 150 } = {}) {
  const kx = 111320 * Math.cos(rad(points[0].lat)), ky = 110540, total = points[points.length - 1].d;
  const px = points.map((q) => q.lon * kx), py = points.map((q) => q.lat * ky);
  const pts = []; let lastD = null, lastT = 0, miss = 0, off = 0;
  const nearest = (x, y, i0, i1) => { let bi = -1, bd = Infinity; for (let i = i0; i <= i1; i++) { const dd = (px[i] - x) ** 2 + (py[i] - y) ** 2; if (dd < bd) { bd = dd; bi = i; } } return [bi, Math.sqrt(bd)]; };
  for (const r of ride) {
    const x = r.lon * kx, y = r.lat * ky;
    let bi, bd;
    if (lastD === null) {
      bi = -1; bd = Infinity;
      for (let i = 0; i < points.length; i++) { const dd = Math.hypot(px[i] - x, py[i] - y); if (dd <= maxOff) { bi = i; bd = dd; break; } } // la primera vez que pasa a menos de 150 m: la salida
    } else {
      const dt = Math.min(120, Math.max(1, (r.t - lastT) / 1000)), a = indexAt(points, Math.max(0, lastD - 100));
      const wide = miss >= 8;
      const b = Math.max(a, indexAt(points, wide ? total : Math.min(total, lastD + 30 * dt + 300)));
      [bi, bd] = nearest(x, y, a, b);
      // en una ida y vuelta la vuelta pasa por la misma carretera: se queda con el primer punto que casa, no con el más cercano de toda la ventana
      if (bi >= 0 && bd <= maxOff) {
        const lim = (Math.min(maxOff, bd + 20)) ** 2;
        for (let i = a; i <= b; i++) if ((px[i] - x) ** 2 + (py[i] - y) ** 2 <= lim) { bi = i; break; }
      }
    }
    if (bi < 0 || bd > maxOff) {
      off++; miss++;
      if (pts.length < 3) { pts.length = 0; lastD = null; } // el «inicio» era un cruce casual con otro tramo: se vuelve a buscar la salida
      continue;
    }
    miss = 0;
    const d = lastD === null ? points[bi].d : Math.max(lastD, points[bi].d);
    lastD = d; lastT = r.t;
    pts.push({ d, t: r.t, w: r.w, lat: r.lat, lon: r.lon });
  }
  return { pts, off, n: ride.length };
}
const lerpAt = (ds, vs, d) => {
  let lo = 0, hi = ds.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (ds[m] < d) lo = m + 1; else hi = m; }
  if (lo === 0) return vs[0];
  if (lo === ds.length) return vs[ds.length - 1];
  const f = (d - ds[lo - 1]) / ((ds[lo] - ds[lo - 1]) || 1);
  return vs[lo - 1] + (vs[lo] - vs[lo - 1]) * f;
};
/**
 * Compara la actividad con lo previsto. `tl0`: línea de tiempos SIN paradas. Tiempo en movimiento = el que se
 * va a más de 1 m/s (las paradas salen aparte, sea cual sea el intervalo de grabación).
 */
export function compareRide(points, tl0, ride, climbs = []) {
  const m = matchRide(points, ride);
  if (m.pts.length < 10) throw new Error('no se ha reconocido el recorrido: ¿es la misma ruta?');
  const ds = m.pts.map((q) => q.d), ts = m.pts.map((q) => q.t), mov = [0];
  // velocidad en una ventana de ±5 s (el «temblor» de unos metros del GPS a 1 punto por segundo, medido de punto a punto,
  // haría pasar por parado a quien sube despacio); con huecos largos entre puntos, la del propio hueco
  const vw = m.pts.map((q, i) => {
    let a = i, b = i;
    while (a > 0 && q.t - m.pts[a - 1].t <= 5000) a--;
    while (b < m.pts.length - 1 && m.pts[b + 1].t - q.t <= 5000) b++;
    if (a === b) { if (i > 0) a = i - 1; else if (i < m.pts.length - 1) b = i + 1; }
    const dt = (m.pts[b].t - m.pts[a].t) / 1000;
    return dt > 0 ? haversine(m.pts[a].lat, m.pts[a].lon, m.pts[b].lat, m.pts[b].lon) / dt : 0;
  });
  for (let i = 1; i < m.pts.length; i++) {
    const dt = (m.pts[i].t - m.pts[i - 1].t) / 1000;
    // con un hueco largo (pausa automática, café fuera de ruta) los vecinos de la ventana quedan al otro lado: manda la velocidad del hueco
    const v = dt > 10 ? haversine(m.pts[i - 1].lat, m.pts[i - 1].lon, m.pts[i].lat, m.pts[i].lon) / dt : (vw[i] + vw[i - 1]) / 2;
    mov.push(mov[i - 1] + (dt > 0 && v >= 1 ? dt * 1000 : 0));
  }
  const dA = ds[0], dB = ds[ds.length - 1], total = points[points.length - 1].d;
  const realElapsed = ts[ts.length - 1] - ts[0], realMoving = mov[mov.length - 1];
  const planAt = (d) => timeAt(points, tl0.t, d), planMoving = planAt(dB) - planAt(dA);
  const stopsMs = Math.max(0, realElapsed - realMoving);
  const watts = (a, b) => { const v = m.pts.filter((q) => q.d >= a && q.d <= b && q.w !== null).map((q) => q.w); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
  const rows = climbs.map((c, i) => ({ i, c })).filter(({ c }) => c.start >= dA - 100 && c.end <= dB + 100).map(({ i, c }) => {
    const planMs = planAt(c.end) - planAt(c.start), realMs = lerpAt(ds, mov, c.end) - lerpAt(ds, mov, c.start);
    return { i, planMs, realMs, pct: planMs ? (realMs / planMs - 1) * 100 : 0, watts: watts(c.start, c.end) };
  });
  const warn = [];
  const offFrac = m.off / m.n, coverage = (dB - dA) / total;
  if (offFrac > 0.3) warn.push('Más de un tercio de la actividad queda lejos del recorrido planificado: puede no ser la misma ruta.');
  if (coverage < 0.8) warn.push(`Solo se ha reconocido el ${Math.round(coverage * 100)} % del recorrido: la comparación vale para ese tramo.`);
  return { dA, dB, coverage, offFrac, t0: ts[0], realElapsed, realMoving, planMoving, ratio: planMoving ? realMoving / planMoving : 1, stopsMs,
    stopsPH: realElapsed ? (stopsMs / 60000) / (realElapsed / 3600000) : 0, watts: watts(dA, dB), rows, warn };
}
/**
 * Ajusta el ritmo para que el tiempo en movimiento previsto entre dA y dB iguale al real. Modo velocidad: la
 * velocidad media en llano; modo potencia: los dos vatios (llano y subida) con un factor común (no hay una
 * única solución con los dos, así que se escalan juntos). Devuelve { pace, factor }.
 */
export function fitPace(points, dA, dB, targetMs, pace) {
  const opts = (f) => (pace.mode === 'power'
    ? { mode: 'power', pFlat: pace.pFlat * f, pClimb: pace.pClimb * f, rider: pace.rider, bike: pace.bike, terrain: pace.terrain, stopsPerHour: 0 }
    : { mode: 'speed', flatKmh: pace.kmh * f, terrain: pace.terrain, stopsPerHour: 0 });
  const moving = (f) => { const t = timeline(points, opts(f)).t; return timeAt(points, t, dB) - timeAt(points, t, dA); };
  let lo = 0.4, hi = 2.5;
  for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (moving(mid) > targetMs) lo = mid; else hi = mid; }
  const f = (lo + hi) / 2, cl = (v, a, b) => Math.max(a, Math.min(b, v)), r1 = (v) => Math.round(v * 10) / 10;
  return { factor: f, pace: pace.mode === 'power' ? { ...pace, pFlat: Math.round(cl(pace.pFlat * f, 60, 500)), pClimb: Math.round(cl(pace.pClimb * f, 60, 600)) } : { ...pace, kmh: r1(cl(pace.kmh * f, 10, 50)) } };
}
/** Mediana de los últimos `n` valores válidos (para no fiarse de una sola salida). */
export function medianOf(vals, n = 5) {
  const v = vals.filter(Number.isFinite).slice(-n).sort((a, b) => a - b);
  return v.length ? (v.length % 2 ? v[v.length >> 1] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : null;
}
