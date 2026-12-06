// Pacing: lo que es solo de esta herramienta (viento, tiempo, comida…). La lectura de tracks y las subidas viven en shared/track.js.
import { haversine, bearing, parseGPX, parseFIT, buildTrack, cleanElevation, indexAt, pointAt, gradeAt, headingAt, powerFor, speedFor, TERRAIN, timeline, timeAt, findClimbs, decimate, gradeColor, distAtTime } from '../../shared/track.js';
export { haversine, bearing, parseGPX, parseFIT, buildTrack, cleanElevation, indexAt, pointAt, gradeAt, headingAt, powerFor, speedFor, TERRAIN, timeline, timeAt, findClimbs, decimate, gradeColor, distAtTime } from '../../shared/track.js';
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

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
export function windRelative(headingDeg, fromDeg, speed) {
  const diff = ((fromDeg - headingDeg + 540) % 360) - 180; // -180..180, 0 = viene de frente
  const head = speed * Math.cos(rad(diff));
  const cross = speed * Math.sin(rad(diff));
  const kind = Math.abs(diff) <= 45 ? 'cara' : Math.abs(diff) >= 135 ? 'favor' : 'lateral';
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

/** GPX con el track y los waypoints [{lat, lon, name, desc, sym}]. Las horas de paso van en <time> si se dan. */
export function toGPX(name, points, waypoints = [], { startMs = null, t = null } = {}) {
  const time = (i) => (startMs !== null && t ? `<time>${new Date(startMs + t[i]).toISOString()}</time>` : '');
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
 * Consulta de Overpass: fuentes de agua potable a menos de `radius` m de la ruta (la ruta va como
 * una línea de hasta `max` puntos). Incluye fuentes, grifos y manantiales marcados como potables.
 */
export function fountainsQuery(points, { radius = 500, max = 300 } = {}) {
  const total = points[points.length - 1].d;
  const n = Math.min(max, Math.max(2, Math.ceil(total / 200)));
  const line = [];
  for (let k = 0; k < n; k++) { const p = pointAt(points, (k / (n - 1)) * total); line.push(`${p.lat.toFixed(5)},${p.lon.toFixed(5)}`); }
  const a = `around:${radius},${line.join(',')}`;
  return `[out:json][timeout:90];(
node(${a})["amenity"="drinking_water"]["access"!="private"];
node(${a})["amenity"="fountain"]["drinking_water"="yes"];
node(${a})["man_made"="water_tap"]["drinking_water"!="no"];
node(${a})["natural"="spring"]["drinking_water"="yes"];
node(${a})["amenity"="water_point"];
);out body;`;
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
