// Planificador de ruta (ruta/logic.js): lectura de tracks, tiempos de paso, subidas y viento.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as R from '../ruta/logic.js';

const ejemplo = async () => R.parseGPX(await readFile(new URL('../ruta/ejemplo.gpx', import.meta.url), 'utf8'));

test('lee un GPX con track, nombre y altitud', async () => {
  const g = await ejemplo();
  assert.equal(g.name, 'Ejemplo: Monzón – Alquézar');
  assert.ok(g.points.length > 1000);
  assert.equal(typeof g.points[0].ele, 'number');
});

test('GPX solo con ruta (rtept), sin altitud y con prefijos de espacio de nombres', () => {
  const g = R.parseGPX(`<gpx><rte><name>A &amp; B</name><rtept lon="0.2" lat="41.9"/><rtept lat='41.91' lon='0.21'></rtept></rte></gpx>`);
  assert.equal(g.name, 'A & B');
  assert.deepEqual(g.points, [{ lat: 41.9, lon: 0.2, ele: null }, { lat: 41.91, lon: 0.21, ele: null }]);
  const n = R.parseGPX('<gpx:gpx><gpx:trk><gpx:trkseg><gpx:trkpt lat="1" lon="2"><gpx:ele>5</gpx:ele></gpx:trkpt><gpx:trkpt lat="1.1" lon="2"/></gpx:trkseg></gpx:trk></gpx:gpx>');
  assert.equal(n.points[0].ele, 5);
});

/** FIT mínimo: cabecera de 14 bytes, definición del mensaje 20 (record) con lat, lon y altitud, y dos registros. */
function fakeFit(points) {
  const def = [0x40, 0, 0, 20, 0, 3, 0, 4, 0x85, 1, 4, 0x85, 2, 2, 0x84];
  const recs = points.flatMap(([la, lo, e]) => {
    const b = new DataView(new ArrayBuffer(11));
    b.setUint8(0, 0);
    b.setInt32(1, Math.round(la / (180 / 2 ** 31)), true);
    b.setInt32(5, Math.round(lo / (180 / 2 ** 31)), true);
    b.setUint16(9, (e + 500) * 5, true);
    return [...new Uint8Array(b.buffer)];
  });
  const data = [...def, ...recs];
  const h = new DataView(new ArrayBuffer(14));
  h.setUint8(0, 14); h.setUint8(1, 0x20); h.setUint16(2, 2132, true); h.setUint32(4, data.length, true);
  [...'.FIT'].forEach((c, i) => h.setUint8(8 + i, c.charCodeAt(0)));
  return new Uint8Array([...new Uint8Array(h.buffer), ...data, 0, 0]);
}

test('lee los registros con posición de un archivo FIT', () => {
  const f = R.parseFIT(fakeFit([[41.9, 0.19, 280], [41.91, 0.2, 300]]));
  assert.equal(f.points.length, 2);
  assert.ok(Math.abs(f.points[1].lat - 41.91) < 1e-6);
  assert.equal(f.points[1].ele, 300);
  assert.throws(() => R.parseFIT(new Uint8Array(20)), /No es un archivo FIT/);
});

test('distancia, desnivel y subida del ejemplo', async () => {
  const t = R.buildTrack((await ejemplo()).points);
  assert.ok(Math.abs(t.distance / 1000 - 69.6) < 0.2);
  assert.ok(t.gain > 450 && t.gain < 650, `desnivel ${t.gain}`);
  const climbs = R.findClimbs(t.points);
  // a la ida, el puerto hasta Radiquero (≈ 6 km al 5 %); a la vuelta, el repecho de Alquézar a Radiquero (≈ 60 m)
  assert.equal(climbs.length, 2);
  assert.equal(climbs[0].kind, 'puerto');
  assert.ok(climbs[0].avg >= 0.04 && climbs[0].gain > 250);
  assert.equal(R.climbCategory(climbs[0]), '3');
  assert.ok(climbs[1].gain > 40 && climbs[1].gain < 80);
});

test('modelo de velocidad: en llano da la media indicada, subiendo va más lento y bajando tiene tope', () => {
  const P = R.powerFor(30 / 3.6, 0);
  assert.ok(Math.abs(R.speedFor(P, 0) * 3.6 - 30) < 0.01);
  assert.ok(R.speedFor(P, 0.06) * 3.6 < 18);
  const flat = [0, 1000, 2000].map((d, i) => ({ lat: 0, lon: i * 0.008983, d, es: 0 }));
  const { total } = R.timeline(flat, { flatKmh: 30 });
  assert.ok(Math.abs(total / 60000 - 4) < 0.05, `${total / 60000} min`);
  const down = [0, 1000, 2000].map((d) => ({ d, es: -d * 0.1 }));
  assert.ok(R.timeline(down, { flatKmh: 30, vmaxKmh: 50 }).total >= (2000 / (50 / 3.6)) * 1000 - 1);
});

test('viento relativo a la marcha', () => {
  assert.equal(R.windRelative(0, 0, 20).kind, 'cara'); // voy al norte, viene del norte
  assert.equal(R.windRelative(0, 180, 20).kind, 'favor');
  assert.equal(R.windRelative(90, 0, 20).kind, 'lateral');
  assert.ok(R.windRelative(350, 10, 10).head > 9);
});

test('interpolación horaria y de la dirección del viento entre 350° y 10°', () => {
  assert.equal(R.interpHourly([0, 3600], [10, 20], 1800 * 1000), 15);
  const d = R.interpDirection([0, 3600], [350, 10], [10, 10], 1800 * 1000);
  assert.ok(d < 1 || d > 359, `${d}`);
});

test('previsión a lo largo de la ruta con la respuesta de varios puntos', () => {
  const samples = [{ lat: 0, lon: 0, d: 0, heading: 0 }, { lat: 0, lon: 0.1, d: 1000, heading: 90 }];
  const h = { time: [0, 3600], temperature_2m: [10, 12], apparent_temperature: [9, 11], precipitation_probability: [0, 50], precipitation: [0, 1],
    weather_code: [0, 61], wind_speed_10m: [10, 10], wind_direction_10m: [0, 0], wind_gusts_10m: [20, 20] };
  const w = R.weatherAlong(samples, [0, 3600000], [{ hourly: h }, { hourly: h }]);
  assert.equal(w[0].rel.kind, 'cara');
  assert.equal(w[1].rel.kind, 'lateral');
  assert.equal(w[1].rainProb, 50);
  assert.match(R.forecastUrl(samples, 0, 3600000), /latitude=0.000%2C0.000/);
});

test('tomas de avituallamiento y GPX exportado con waypoints y horas', async () => {
  const t = R.buildTrack((await ejemplo()).points);
  const tl = R.timeline(t.points, { flatKmh: 27 });
  const plan = R.feedingPlan(t.points, tl.t, { gph: 90, everyMin: 30 });
  assert.ok(plan.length >= 4);
  assert.equal(plan[0].grams, 45);
  assert.equal(plan[0].ms, 25 * 60000);
  const gpx = R.toGPX('Ruta <1>', t.points.slice(0, 3), [{ lat: 1, lon: 2, name: 'Agua & más' }], { startMs: 0, t: tl.t });
  assert.match(gpx, /<name>Ruta &lt;1&gt;<\/name>/);
  assert.match(gpx, /<wpt lat="1.000000" lon="2.000000"><name>Agua &amp; más<\/name>/);
  assert.match(gpx, /<time>2020-01-01T\d{2}:\d{2}:\d{2}Z<\/time>/);
  assert.equal(R.parseGPX(gpx).points.length, 3);
});

/** Perfil sintético: puntos cada 50 m con altitud dada por f(d en km). */
const perfil = (km, f) => R.buildTrack(Array.from({ length: Math.round(km * 20) + 1 }, (_, i) => ({ lat: 41.9, lon: 0.19 + (i * 50) / 82900, ele: f((i * 50) / 1000) })));

test('subidas: una larga y tendida con rellanos y bajaditas cuenta como una sola', () => {
  // 0-20 km llano a 100 m; 20-50 km sube a ~720 m (≈2,1 %) con rellanos y dos bajadas de ~20 m; luego baja
  const f = (k) => {
    if (k < 20) return 100 + 3 * Math.sin(k * 3);
    if (k < 50) { const x = (k - 20) / 30; return 100 + 620 * x + 8 * Math.sin(k * 4) - (Math.abs(k - 31) < 0.6 ? 20 : 0) - (Math.abs(k - 42) < 0.6 ? 20 : 0); }
    return Math.max(100, 720 - (k - 50) * 40);
  };
  const t = perfil(70, f);
  const c = R.findClimbs(t.points);
  assert.equal(c.length, 1, JSON.stringify(c.map((x) => [x.start, x.gain])));
  assert.ok(c[0].gain > 500, `sube ${c[0].gain}`);
  assert.ok(c[0].start / 1000 > 18 && c[0].start / 1000 < 24, `empieza en ${c[0].start}`);
});

test('subidas: los repechos cortos siguen saliendo y un falso llano no es subida', () => {
  const corto = perfil(10, (k) => (k < 4 ? 200 : k < 5.2 ? 200 + (k - 4) * 60 : 272 - Math.min(72, (k - 5.2) * 50)));
  assert.equal(R.findClimbs(corto.points).length, 1);
  const falso = perfil(20, (k) => 200 + k * 10); // 1 % durante 20 km
  assert.equal(R.findClimbs(falso.points).length, 0);
});

test('avituallamiento inteligente: reparte el total y no pone tomas en las bajadas', () => {
  // 0-20 km llano, 20-35 km bajada al 5 %, 35-70 km llano
  const tr = perfil(70, (k) => (k < 20 ? 800 : k < 35 ? 800 - (k - 20) * 50 : 50));
  const tl = R.timeline(tr.points, { flatKmh: 27 });
  const plan = R.feedingPlan(tr.points, tl.t, { gph: 90, everyMin: 30, smart: true });
  const total = Math.round((90 * tl.total) / 3600000 / 10) * 10;
  assert.ok(Math.abs(plan.reduce((a, f) => a + f.grams, 0) - total) <= plan.length * 5, 'suma ≈ total');
  for (const f of plan) assert.ok(!(f.d > 20200 && f.d < 34800), `toma en la bajada, km ${f.d / 1000}`);
  assert.ok(plan.every((f, i) => i === 0 || f.ms - plan[i - 1].ms >= 15 * 60000));
  assert.ok(plan[plan.length - 1].ms <= tl.total - 5 * 60000);
});

test('subidas: perfil real de 117 km (puerto tendido al ~1,9 % y cuatro repechos)', () => {
  // altitudes leídas del perfil de una ruta de un usuario (km, m)
  const K = [[0, 100], [5, 105], [10, 110], [15, 120], [16.7, 122], [17.7, 178], [19, 140], [20, 150], [25, 230], [28, 290], [30, 300], [35, 345],
    [40, 400], [43, 450], [45, 520], [47, 600], [49, 700], [50, 720], [55, 722], [58, 700], [62, 640], [66.9, 580], [68.1, 646], [72, 560],
    [80, 480], [81.7, 470], [83.4, 544], [85, 500], [87, 497], [88.8, 551], [93, 400], [100, 150], [110, 110], [117, 150]];
  const f = (k) => { let i = 1; while (i < K.length - 1 && K[i][0] < k) i++; const [a, b] = [K[i - 1], K[i]]; return a[1] + (b[1] - a[1]) * ((k - a[0]) / (b[0] - a[0])) + 4 * Math.sin(k * 2.3); };
  const c = R.findClimbs(perfil(117, f).points).map((x) => [Math.round(x.start / 1000), Math.round(x.gain)]);
  const near = (km) => c.some(([s]) => Math.abs(s - km) <= 3);
  assert.ok(c.some(([s, g]) => s >= 18 && s <= 30 && g > 400), `falta el puerto largo: ${JSON.stringify(c)}`);
  for (const km of [17, 67, 82, 87]) assert.ok(near(km), `falta la subida del km ${km}: ${JSON.stringify(c)}`);
});

test('ritmo por potencia y peso, terreno y paradas por hora', () => {
  const llano = perfil(30, () => 100);
  const a = R.timeline(llano.points, { mode: 'power', pFlat: 200, rider: 72, bike: 8 });
  const kmh = 30 / (a.moving / 3600000);
  assert.ok(kmh > 29 && kmh < 35, `200 W en llano: ${kmh} km/h`);
  const mtb = R.timeline(llano.points, { mode: 'power', pFlat: 200, rider: 72, bike: 8, terrain: 'mtb' });
  assert.ok(mtb.moving > a.moving * 1.1);
  const paradas = R.timeline(llano.points, { mode: 'power', pFlat: 200, stopsPerHour: 10 });
  assert.ok(Math.abs(paradas.total / paradas.moving - 1.2) < 1e-9); // 10 min de cada hora parado: 60/50
  const subida = perfil(10, (k) => 100 + k * 70); // 7 %
  const c1 = R.timeline(subida.points, { mode: 'power', pFlat: 200, pClimb: 200 }).moving, c2 = R.timeline(subida.points, { mode: 'power', pFlat: 200, pClimb: 260 }).moving;
  assert.ok(c2 < c1 * 0.85, 'más vatios en subida, menos tiempo');
});

test('filtros de subidas: todas, medianas y grandes, solo grandes', () => {
  const c = [{ length: 600, avg: 0.04, gain: 24 }, { length: 1200, avg: 0.04, gain: 48 }, { length: 2400, avg: 0.043, gain: 103 }, { length: 5100, avg: 0.078, gain: 398 }];
  assert.deepEqual(['todas', 'medianas', 'grandes'].map((k) => R.climbFilter(c, k).length), [4, 3, 2]);
  assert.equal(R.climbCategory(c[3]), '2');
  assert.equal(R.climbCategory({ length: 3100, avg: 0.074 }), '3');
});

test('altitud del terreno: muestras, peticiones de 100 en 100 e interpolación', () => {
  const t = perfil(30, () => 0);
  const s = R.demSamples(t.points, { step: 100 });
  assert.equal(s.length, 301);
  const urls = R.demUrls(s);
  assert.equal(urls.length, 4);
  assert.match(urls[0], /^https:\/\/api\.open-meteo\.com\/v1\/elevation\?latitude=/);
  const ele = R.applyDem(t.points, s, s.map((p) => p.d / 100)); // 1 m cada 100 m
  assert.ok(Math.abs(ele[ele.length - 1] - t.distance / 100) < 1e-6);
  assert.ok(Math.abs(ele[100] - t.points[100].d / 100) < 1e-6);
});

test('altitud del terreno: nunca más de 500 puntos (límite por minuto de Open-Meteo)', () => {
  const t = perfil(150, () => 0);
  const s = R.demSamples(t.points);
  assert.ok(s.length <= 501, `${s.length} puntos`);
  assert.equal(R.demUrls(s).length, Math.ceil(s.length / 100));
  assert.equal(R.demSamples(perfil(30, () => 0).points).length, 301); // rutas cortas: uno cada 100 m
  assert.ok(R.isMinuteLimit(429, 'Minutely API request limit exceeded. Please try again in one minute.'));
  assert.ok(!R.isMinuteLimit(429, 'Daily API request limit exceeded.'));
  assert.ok(!R.isMinuteLimit(400, 'Minutely'));
});

test('fuentes: consulta de Overpass y solo las que quedan a menos de 500 m', () => {
  const t = perfil(10, () => 300);
  const q = R.fountainsQuery(t.points);
  assert.match(q, /node\["amenity"="drinking_water"\]\["access"!="private"\]\(41\.89\d+,0\.18\d+,41\.90\d+,0\.31\d+\);/);
  assert.ok(!q.includes('around:'), 'sin «around»: es la parte cara para el servidor');
  assert.match(q, /"amenity"="drinking_water"/);
  const lon = (km) => 0.19 + (km * 1000) / 82900;
  const json = { elements: [
    { type: 'node', id: 1, lat: 41.9 + 0.002, lon: lon(5), tags: { amenity: 'drinking_water', name: 'Font del Poble' } }, // ~220 m
    { type: 'node', id: 2, lat: 41.9 + 0.01, lon: lon(2), tags: { amenity: 'drinking_water' } }, // ~1,1 km: fuera
    { type: 'node', id: 3, lat: 41.9, lon: lon(8), tags: { natural: 'spring', drinking_water: 'yes', seasonal: 'yes' } },
    { type: 'node', id: 1, lat: 41.9 + 0.002, lon: lon(5), tags: { amenity: 'drinking_water' } }, // repetida
  ] };
  const f = R.parseFountains(json, t.points);
  assert.deepEqual(f.map((x) => x.id), [1, 3]);
  assert.equal(f[0].name, 'Font del Poble');
  assert.ok(Math.abs(f[0].d / 1000 - 5) < 0.05 && f[0].off > 150 && f[0].off < 300);
  assert.equal(f[1].kind, 'Manantial');
  assert.equal(f[1].unsure, true);
});

test('viento flojo: «poco viento» venga de donde venga', () => {
  assert.equal(R.windRelative(0, 0, 4).kind, 'poco');
  assert.equal(R.windRelative(0, 0, 12).kind, 'cara');
});

test('dureza en puntos: desnivel, distancia y rampas', () => {
  const llano = R.difficulty(perfil(40, () => 100));
  assert.equal(llano.points, 20); assert.equal(llano.label, 'Muy suave');
  const muro = R.difficulty(perfil(12, (k) => (k < 2 ? 100 : k < 4 ? 100 + (k - 2) * 100 : 300))); // 2 km al 10 %
  assert.ok(muro.steepKm > 1.5, `${muro.steepKm}`);
  assert.ok(muro.points >= 20 + 6 + 8 && muro.points <= 45, `${muro.points}`);
});

test('superficie: clases de OpenStreetMap', () => {
  assert.equal(R.surfaceClass({ highway: 'secondary' }), 'carretera');
  assert.equal(R.surfaceClass({ highway: 'unclassified', surface: 'gravel' }), 'pista');
  assert.equal(R.surfaceClass({ highway: 'track', tracktype: 'grade3' }), 'pista');
  assert.equal(R.surfaceClass({ highway: 'track', surface: 'asphalt' }), 'carretera');
  assert.equal(R.surfaceClass({ highway: 'path' }), 'sendero');
  assert.equal(R.surfaceClass({ highway: 'path', surface: 'asphalt' }), 'carretera');
});

test('superficie: cada tramo de ruta toma el camino por el que va, no el que lo cruza', () => {
  const t = perfil(3, () => 100); // ruta hacia el este, 3 km
  const lon = (km) => 0.19 + (km * 1000) / 82900;
  const ways = [
    { tags: { highway: 'tertiary' }, geometry: [{ lat: 41.9, lon: lon(0) }, { lat: 41.9, lon: lon(1.5) }] },
    { tags: { highway: 'track' }, geometry: [{ lat: 41.9, lon: lon(1.5) }, { lat: 41.9, lon: lon(3) }] },
    { tags: { highway: 'path' }, geometry: [{ lat: 41.89, lon: lon(0.7) }, { lat: 41.91, lon: lon(0.7) }] }, // cruza en el km 0,7
  ];
  const segs = R.matchSurface(t.points, ways, 0, t.distance);
  const at = (km) => segs.find((s) => s.d0 <= km * 1000 && s.d1 > km * 1000)?.cls;
  assert.equal(at(0.7), 'carretera');
  assert.equal(at(1), 'carretera');
  assert.equal(at(2.5), 'pista');
  const share = R.surfaceShare(segs, t.distance);
  assert.ok(Math.abs(share.carretera - 0.5) < 0.05 && Math.abs(share.pista - 0.5) < 0.05, JSON.stringify(share));
  assert.equal(R.matchSurface(t.points, [], 0, 1000)[0].cls, '');
  assert.match(R.surfaceQuery(t.points, 0, 1000), /way\["highway"\]\(around:30,41\.90000,0\.19000/);
  assert.equal(R.surfaceChunks(perfil(70, () => 0).points).length, 2);
});

test('puertos que suben «a escalones»: el ascenso largo cuenta entero aunque tenga bajaditas', () => {
  // de 150 m a 390 m entre los km 10 y 22, con tres bajaditas de 25-35 m por el camino
  const K = [[0, 150], [10, 150], [13, 230], [13.8, 200], [16, 290], [16.8, 255], [19, 340], [19.7, 310], [22, 390], [30, 150]];
  const t = perfil(30, (k) => { let i = 1; while (i < K.length - 1 && K[i][0] < k) i++; const [a, b] = [K[i - 1], K[i]]; return a[1] + (b[1] - a[1]) * ((k - a[0]) / (b[0] - a[0])); });
  const c = R.findClimbs(t.points);
  const big = c.find((x) => x.gain > 200);
  assert.ok(big, JSON.stringify(c.map((x) => [x.start, x.end, Math.round(x.gain)])));
  assert.ok(big.start < 11000 && big.end > 21500, `${big.start}-${big.end}`);
  assert.equal(big.kind, 'puerto');
});

test('detalle de un puerto: pendiente por kilómetro y el kilómetro más duro', () => {
  const t = perfil(10, (k) => (k < 2 ? 100 : k < 4 ? 100 + (k - 2) * 50 : k < 5 ? 200 + (k - 4) * 100 : k < 7 ? 300 + (k - 5) * 40 : 380));
  const c = R.findClimbs(t.points).find((x) => x.gain > 200);
  const det = R.climbDetail(t.points, c);
  assert.ok(det.splits.length >= 4);
  assert.ok(Math.abs(det.hardest1k.grade - 0.1) < 0.012, `${det.hardest1k.grade}`);
  assert.ok(det.hardest1k.d0 > 3700 && det.hardest1k.d0 < 4300, `${det.hardest1k.d0}`);
});

test('GPX con horas de paso: nunca fechas futuras (Garmin las rechaza), misma hora del día y mismo ritmo', () => {
  const t = R.buildTrack(perfil(30, (k) => 100 + k * 10).points);
  const tl = R.timeline(t.points, { flatKmh: 27 });
  const salida = new Date(); salida.setDate(salida.getDate() + 3); salida.setHours(9, 30, 0, 0); // dentro de 3 días a las 9:30
  const gpx = R.toGPX('Ruta', t.points, [], { startMs: salida.getTime(), t: tl.t });
  const times = [...gpx.matchAll(/<time>([^<]+)<\/time>/g)].map((m) => Date.parse(m[1]));
  assert.equal(times.length, t.points.length);
  assert.ok(times.every((x) => x < Date.now()), 'hay horas en el futuro');
  const first = new Date(times[0]);
  assert.equal(first.getHours(), 9); assert.equal(first.getMinutes(), 30);
  // el ritmo (tiempo entre puntos) es el mismo, al segundo
  for (let i = 1; i < times.length; i += 97) assert.ok(Math.abs((times[i] - times[0]) - tl.t[i]) < 1000);
  assert.ok(Math.abs((times[times.length - 1] - times[0]) - tl.total) < 1000);
  // sin horas de paso, el .gpx no lleva <time>
  assert.ok(!R.toGPX('Ruta', t.points).includes('<time>'));
});

test('Overpass: respuestas que no son datos se explican y se dice si reintentar', () => {
  assert.deepEqual(R.readOverpass(200, '{"elements":[]}'), { json: { elements: [] } });
  assert.equal(R.readOverpass(429, '').retry, true);
  assert.equal(R.readOverpass(504, '<html>Gateway Timeout</html>').retry, true);
  const html = R.readOverpass(200, '<?xml version="1.0"?><osm><remark>runtime error</remark></osm>');
  assert.equal(html.retry, false); assert.match(html.error, /no son datos/);
  const remark = R.readOverpass(200, '{"elements":[],"remark":"runtime error: Query timed out in \\"query\\" at line 1 after 61 seconds."}');
  assert.equal(remark.retry, true); assert.match(remark.error, /tardado/);
  assert.equal(R.readOverpass(200, 'rate_limited').retry, true);
});

test('fuentes: una ruta larga se consulta por varios rectángulos, no por uno enorme', () => {
  const t = R.buildTrack(perfil(100, () => 300).points);
  const q = R.fountainsQuery(t.points);
  assert.equal((q.match(/node\["amenity"="drinking_water"\]/g) || []).length, 3); // 100 km en trozos de 40 km
});

test('avituallamiento: plan por toma con alimentos variados, sin sólidos en subida y cuadrando el total', () => {
  // 5 h aprox.: 40 km llanos, 10 km de subida al 6 %, 90 km llanos
  const t = R.buildTrack(perfil(140, (k) => (k < 40 ? 100 : k < 50 ? 100 + (k - 40) * 60 : 700)).points);
  const tl = R.timeline(t.points, { flatKmh: 28 });
  const foods = R.FOODS_DEFAULT.filter((f) => ['gel', 'gelcaf', 'barrita', 'platano', 'gomi', 'sales'].includes(f.id));
  const byId = Object.fromEntries(R.FOODS_DEFAULT.map((f) => [f.id, f]));
  const bottles = R.makeBottles(2, 500, byId.isot);
  const drink = R.drinkPlan(tl.total, { mlh: 500, bottles, refills: [tl.total / 2], refill: byId.isot });
  const plan = R.fuelPlan(t.points, tl.t, { gph: 80, everyMin: 30, foods, drink, tempC: 25 });
  assert.ok(plan.length >= 8);
  const tot = R.fuelTotals(plan, byId, tl.total, { gph: 80, drink });
  const target = 80 * tl.total / 3600000;
  assert.ok(Math.abs(tot.hc - target) / target < 0.12, `HC ${Math.round(tot.hc)} de ${Math.round(target)}`);
  // variado: al menos 3 alimentos distintos
  assert.ok(new Set(plan.flatMap((x) => x.items.map((i) => i.id))).size >= 3);
  // nada sólido en la subida (km 40-50)
  for (const tk of plan) if (tk.d > 40500 && tk.d < 49500) assert.ok(tk.items.every((i) => byId[i.id].kind !== 'solido'), `sólido en subida km ${tk.d / 1000}`);
  // cafeína solo a partir de la mitad
  for (const tk of plan) if (tk.items.some((i) => byId[i.id].caf)) assert.ok(tk.ms >= tl.total / 2);
  // sales con calor: cada hora más o menos
  const salts = plan.reduce((a, x) => a + (x.items.find((i) => i.id === 'sales')?.n || 0), 0);
  assert.ok(salts >= Math.floor(tl.total / 3600000) - 1, `sales ${salts}`);
});

test('avituallamiento: con unidades contadas no se gasta más de lo que se lleva', () => {
  const t = R.buildTrack(perfil(120, () => 100).points);
  const tl = R.timeline(t.points, { flatKmh: 28 });
  const foods = R.FOODS_DEFAULT.filter((f) => ['gel', 'barrita'].includes(f.id));
  const plan = R.fuelPlan(t.points, tl.t, { gph: 90, foods, stock: { gel: 3, barrita: 2 } });
  const used = (id) => plan.reduce((a, x) => a + (x.items.find((i) => i.id === id)?.n || 0), 0);
  assert.ok(used('gel') <= 3 && used('barrita') <= 2);
});

test('bebida: cuándo se acaba el agua y cuánto aporta un bidón con hidratos', () => {
  const H = 3600000, isot = R.FOODS_DEFAULT.find((f) => f.id === 'isot');
  const d = R.drinkPlan(4 * H, { mlh: 600, bottles: R.makeBottles(2, 600, isot) }); // 1200 ml a 600 ml/h: 2 h
  assert.ok(Math.abs(d.runOut - 2 * H) < 1000, `${d.runOut / H} h`);
  assert.ok(Math.abs(d.hcAt(4 * H) - 2 * 36) < 0.5); // 600 ml de isotónica = 36 g, dos bidones
  const r = R.drinkPlan(4 * H, { mlh: 600, bottles: R.makeBottles(2, 600, isot), refills: [2 * H], refill: R.FOODS_DEFAULT.find((f) => f.id === 'agua') });
  assert.equal(r.runOut, null);
  assert.ok(Math.abs(r.hcAt(4 * H) - 72) < 0.5); // tras rellenar con agua ya no suma hidratos
});

test('aviso de la toma para Garmin: sin emojis, corto y con los gramos', () => {
  const byId = Object.fromEntries(R.FOODS_DEFAULT.map((f) => [f.id, f]));
  assert.equal(R.fuelLabel([{ id: 'gel', n: 1 }, { id: 'barrita', n: 1 }], byId), 'Gel+Barr 65g');
  assert.equal(R.fuelLabel([{ id: 'gel', n: 2 }], byId), '2Gel 50g');
  const long = R.fuelLabel([{ id: 'gelcaf', n: 1 }, { id: 'casero', n: 1 }, { id: 'sales', n: 1 }], byId);
  assert.ok(long.length <= 15 && /65g$/.test(long), long);
  assert.equal(R.fuelLabel([{ id: 'barrita', n: 1 }, { id: 'gel', n: 1 }, { id: 'datil', n: 1 }], byId), 'Barr+Gel+1 97g');
  assert.equal(R.fuelLabel([{ id: 'x', n: 1, food: { abbr: 'Mío🍕', hc: 10 } }], byId), 'Mio 10g');
});

test('nombres de puertos: collado en la cima, pico encima del puerto (no), pueblo arriba sí y abajo no, nombre en castellano', () => {
  // ruta hacia el este: llano 0-5 km, subida 5-10 km (100 → 500 m), bajada 10-15 km
  const t = perfil(15, (k) => (k < 5 ? 100 : k < 10 ? 100 + (k - 5) * 80 : 500 - (k - 10) * 80));
  const climbs = R.findClimbs(t.points);
  const c = climbs.find((x) => x.gain > 300);
  const lon = (km) => 0.19 + (km * 1000) / 82900, top = c.end / 1000;
  const node = (id, km, dLat, tags) => ({ type: 'node', id, lat: 41.9 + dLat, lon: lon(km), tags });
  // pico a 300 m del track pero 200 m más alto que la cima: es la montaña de encima
  let n = R.climbNames([node(1, top, 0.0027, { natural: 'peak', name: 'Tossal Gros', ele: '700' })], t.points, [c]);
  assert.equal(n[0], null);
  // pueblo abajo (al pie de la subida): no
  n = R.climbNames([node(2, 5.2, 0.001, { place: 'village', name: 'Baix' })], t.points, [c]);
  assert.equal(n[0], null);
  // pueblo arriba: «Subida a»
  n = R.climbNames([node(3, top - 0.4, 0.002, { place: 'hamlet', name: 'Dalt' })], t.points, [c]);
  assert.equal(n[0].name, 'Subida a Dalt');
  // collado en la cima, con nombre en castellano: gana a todo
  n = R.climbNames([node(3, top - 0.4, 0.002, { place: 'hamlet', name: 'Dalt' }), node(4, top + 0.1, 0.001, { mountain_pass: 'yes', name: 'Coll de la Creu', 'name:es': 'Collado de la Cruz' })], t.points, [c]);
  assert.deepEqual(n[0], { name: 'Collado de la Cruz', source: 'collado' });
  // pico a la altura de la cima: sí
  n = R.climbNames([node(5, top, 0.0015, { natural: 'peak', name: 'Alto de la Muela', ele: '510' })], t.points, [c]);
  assert.equal(n[0].name, 'Alto de la Muela');
  assert.deepEqual(R.climbNames([], t.points, [c]), [null]);
  // los nodos de nombres no cuentan como fuentes
  assert.equal(R.parseFountains({ elements: [node(6, top, 0, { natural: 'peak', name: 'X', ele: '500' })] }, t.points).length, 0);
});

test('nombre de puerto para el Garmin y clave de la cima igual en los dos sentidos', () => {
  assert.equal(R.garminName('Puerto de Monrepós'), 'Pto Monrepos');
  assert.equal(R.garminName('Coll de la Creu de Perves'), 'Coll Creu de Pe');
  assert.equal(R.garminName('Subida a Alquézar'), 'A Alquezar');
  const t = perfil(15, (k) => (k < 5 ? 100 : k < 10 ? 100 + (k - 5) * 80 : 500 - (k - 10) * 80));
  const c = R.findClimbs(t.points).find((x) => x.gain > 300);
  const back = R.buildTrack([...t.points].reverse().map((p) => ({ lat: p.lat, lon: p.lon, ele: p.ele })));
  const cb = R.findClimbs(back.points).find((x) => x.gain > 300);
  const saved = { [R.summitKey(t.points, c)]: 'Mi puerto' };
  assert.equal(R.manualName(saved, back.points, cb), 'Mi puerto');
  assert.equal(R.manualName(saved, t.points, R.findClimbs(t.points)[0].gain < 300 ? R.findClimbs(t.points)[0] : { end: 0 }), null);
});

test('caché de OpenStreetMap: solo agua cercana y nombres cercanos, con las etiquetas justas', () => {
  const t = perfil(10, () => 300), lon = (km) => 0.19 + (km * 1000) / 82900;
  const els = [
    { type: 'node', id: 1, lat: 41.9, lon: lon(2), tags: { amenity: 'drinking_water', note: 'larga nota', wheelchair: 'yes' } },
    { type: 'node', id: 2, lat: 41.95, lon: lon(5), tags: { natural: 'peak', name: 'Lejos', ele: '900' } }, // ~5,5 km
    { type: 'node', id: 3, lat: 41.905, lon: lon(5), tags: { place: 'village', name: 'Cerca', population: '100', wikidata: 'Q1' } },
    { type: 'node', id: 4, lat: 41.9, lon: lon(6), tags: { natural: 'tree' } },
  ];
  const r = R.trimOsm(els, t.points);
  assert.deepEqual(r.map((e) => e.id), [1, 3]);
  assert.deepEqual(r[0].tags, { amenity: 'drinking_water' });
  assert.deepEqual(r[1].tags, { name: 'Cerca', place: 'village', population: '100' });
});

test('muros: un tramo de 300 m al 15 % sale (con altitud del archivo y limpia), 8 % no, y el DEM los descarta', () => {
  const t = perfil(10, (k) => (k < 4 ? 300 : k < 4.3 ? 300 + (k - 4) * 1000 * 0.15 : k < 6 ? 345 + (k - 4.3) * 80 : 345 + 1.7 * 80 + (k - 6) * 20)); // km 4-4,3 al 15 %, luego 8 %
  const w = R.findWalls(t.points);
  assert.equal(w.length, 1, JSON.stringify(w));
  assert.ok(w[0].start > 3700 && w[0].start < 4100 && w[0].length >= 250 && w[0].avg > 0.12, JSON.stringify(w[0]));
  assert.equal(R.wallLabel({ length: 300, avg: 0.14 }), 'Muro14%300m');
  assert.equal(R.wallLabel({ length: 1240, avg: 0.13 }), 'Muro13%1.2km');
  assert.equal(R.wallsUnavailable(t, 'file'), '');
  assert.match(R.wallsUnavailable(t, 'dem'), /terreno/);
  assert.match(R.wallsUnavailable({ hasEle: true, quality: { noise: 6 } }, 'file'), /ruido/);
  // un puerto largo al 6 % no tiene muros
  assert.equal(R.findWalls(perfil(10, (k) => 100 + k * 60).points).length, 0);
  // con el ruido típico del GPS (4 m) y un muro real, sigue saliendo
  const ruido = R.buildTrack(perfil(10, () => 0).points.map((p, i) => ({ lat: p.lat, lon: p.lon, ele: (p.d < 4000 ? 300 : p.d < 4300 ? 300 + (p.d - 4000) * 0.15 : 345) + 2.5 * Math.sin(i * 1.7) })));
  assert.ok(R.findWalls(ruido.points).length >= 1);
});

test('mejor día: elige el día tranquilo, penaliza la lluvia y el frío, y etiqueta la fiabilidad', () => {
  const H = 3600000, day0 = Date.UTC(2030, 0, 1), days = [0, 1, 2, 3].map((i) => day0 + i * 86400000);
  const time = []; for (let t = day0 / 1000 - 86400; t <= day0 / 1000 + 6 * 86400; t += 3600) time.push(t);
  const di = (t) => Math.floor((t * 1000 - day0) / 86400000);
  // día 0: viento fuerte de cara; día 1: calma; día 2: lluvia; día 3: calma pero helada
  const hourly = { time, temperature_2m: time.map((t) => (di(t) === 3 ? -4 : 14)), precipitation_probability: time.map((t) => (di(t) === 2 ? 80 : 0)),
    precipitation: time.map((t) => (di(t) === 2 ? 2 : 0)), weather_code: time.map((t) => (di(t) === 2 ? 63 : 0)),
    wind_speed_10m: time.map((t) => (di(t) === 0 ? 32 : 6)), wind_direction_10m: time.map(() => 90), wind_gusts_10m: time.map(() => 30) };
  const daily = { time: days.map((d) => d / 1000), sunrise: days.map((d) => (d + 7 * H) / 1000), sunset: days.map((d) => (d + 18 * H) / 1000) };
  const json = [{ hourly, daily }, { hourly, daily }];
  const samples = [{ lat: 42, lon: 0, heading: 90 }, { lat: 42, lon: 0.1, heading: 90 }]; // vamos al este: el viento del este es de cara
  const r = R.bestDays(json, samples, [0, 2 * H], 3 * H, days, { now: day0 - 86400000 });
  assert.equal(r.length, 4);
  assert.ok(r.every((x) => !x.none));
  const best = r.reduce((b, x) => (x.score < b.score ? x : b));
  assert.equal(best.day, days[1]);
  assert.ok(r[0].meanHead > 25 && r[0].headShare === 1, JSON.stringify(r[0]));
  assert.ok(r[2].rain === 80 && r[2].code === 63);
  assert.ok(r[3].score > r[1].score + 20, 'el frío penaliza'); // -4 °C
  // sale con luz: entre las 7:00 y las 15:00 (3 h de ruta, ocaso a las 18:00)
  const hh = (best.st - best.day) / H; assert.ok(hh >= 6.5 && hh <= 15.5, `salida a las ${hh}`);
  assert.deepEqual(r.map((x) => x.reliability), ['fiable', 'fiable', 'fiable', 'orientativa']);
  assert.equal(r[1].darkMin, 0);
  // si solo quedan horas de noche (son las 20:00), se dice cuánta noche hay
  const noche = R.bestDays(json, samples, [0, 2 * H], 3 * H, [day0 + 86400000], { now: day0 + 86400000 + 20 * H });
  assert.ok(noche[0].darkMin >= 150, JSON.stringify(noche[0]));
  // sin previsión para ese día
  assert.equal(R.bestDays(json, samples, [0, 2 * H], 3 * H, [day0 + 30 * 86400000], { now: day0 })[0].none, true);
  assert.match(R.weekUrl(samples, day0, 8), /hourly=temperature_2m.*daily=sunrise%2Csunset/);
});

test('enlace del plan: ida y vuelta, tamaño pequeño y valores acotados', async () => {
  // ruta de 100 km con 3000 puntos y un puerto
  const t = R.buildTrack(perfil(100, (k) => 300 + 250 * Math.sin(k / 9)).points.map((p, i) => ({ lat: p.lat + 0.02 * Math.sin(i / 300), lon: p.lon, ele: p.ele })));
  const plan = { name: 'Vuelta al Cinca', start: Date.UTC(2031, 5, 1, 7), pace: { mode: 'power', pFlat: 210, pClimb: 240, rider: 70, bike: 8, terrain: 'gravel', stopsPH: 5 }, range: [10000, 80000],
    wps: [{ d: 12000, type: 'agua', name: 'Fuente' }], cnames: { '41.90000,0.31000': 'Mi puerto' } };
  const code = await R.encodePlan(plan, t.points, { max: 250 });
  assert.ok(code.length < 2800, `enlace de ${code.length} caracteres`);
  const back = await R.decodePlan(code);
  assert.equal(back.name, 'Vuelta al Cinca');
  assert.ok(back.points.length <= 250 && back.points.length >= 50);
  // el tramo y los avisos se reescalan a la ruta simplificada (que es un pelín más corta): casi iguales, pero no idénticos
  assert.ok(Math.abs(back.range[0] - 10000) < 100 && Math.abs(back.range[1] - 80000) < 800, `${back.range}`);
  // el final del tramo es el final de la ruta real, un poco más larga que la simplificada: no se pierde
  const full = await R.decodePlan(await R.encodePlan({ name: 'x', range: [5000, t.distance] }, t.points));
  assert.ok(full.range && Math.abs(full.range[0] - 5000) < 60 && full.range[1] > full.km * 1000 - 1, 'el tramo hasta el final no llega');
  assert.equal(back.pace.terrain, 'gravel'); assert.equal(back.pace.pFlat, 210);
  assert.equal(back.wps.length, 1); assert.ok(Math.abs(back.wps[0].d - 12000) < 120 && back.wps[0].name === 'Fuente');
  assert.equal(back.cnames['41.90000,0.31000'], 'Mi puerto');
  assert.ok(Math.abs(back.km - t.distance / 1000) / (t.distance / 1000) < 0.01, `${back.km} km`);
  // el perfil se conserva: la altitud máxima y mínima salen casi iguales
  const mx = Math.max(...back.points.map((p) => p[2])), mn = Math.min(...back.points.map((p) => p[2]));
  assert.ok(Math.abs(mx - t.maxEle) < 25 && Math.abs(mn - t.minEle) < 25, `${mx}/${mn} vs ${t.maxEle}/${t.minEle}`);
});

test('enlace del plan: lo que llega de fuera se rechaza o se acota', async () => {
  const t = R.buildTrack(perfil(20, (k) => 100 + k).points);
  const bad = { name: '<img src=x onerror=alert(1)>' + 'x'.repeat(200), start: 'ayer', pace: { mode: 'power', kmh: 9999, pFlat: -5, terrain: 'volando', stopsPH: 7 }, range: [5, 1], wps: [{ d: 99999999, type: 'x', name: 'a' }, { d: 100, type: '<b>', name: '<script>' }], cnames: { 'no-es-una-clave': 'x', '41.9,0.3': 'ok' } };
  const b = await R.decodePlan(await R.encodePlan(bad, t.points));
  assert.ok(!/[<>]/.test(b.name) && b.name.length <= 60);
  assert.equal(b.pace.kmh, 50); assert.equal(b.pace.pFlat, 60); assert.equal(b.pace.terrain, 'road'); assert.equal(b.pace.stopsPH, 0);
  assert.equal(b.range, null);
  assert.equal(b.wps.length, 1); assert.ok(!/[<>]/.test(b.wps[0].name + b.wps[0].type));
  assert.deepEqual(Object.keys(b.cnames), ['41.9,0.3']);
  await assert.rejects(R.decodePlan('basura'), /cortado/);
  await assert.rejects(R.decodePlan('z' + 'A'.repeat(30)), /dañado|cortado/);
  await assert.rejects(R.decodePlan('z' + 'A'.repeat(13000)), /cortado/);
  // bomba de compresión: un megabyte de ceros comprimido ocupa poco, pero no se infla
  const bomb = 'z' + btoa(String.fromCharCode(...new Uint8Array(await new Response(new Blob([new Uint8Array(1_000_000)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  await assert.rejects(R.decodePlan(bomb), /grande/);
  // ruta cortada a mitad
  const good = await R.encodePlan({ name: 'x' }, t.points);
  await assert.rejects(R.decodePlan(good.slice(0, Math.floor(good.length / 2))), /dañado|cortado/);
});

// ---- comparar lo previsto con lo real ----
/** Actividad sintética: se recorre `plan` con la línea de tiempos de `tl` (y una parada), con una muestra cada 5 s y algo de ruido. */
function rideOf(points, tl, { everyS = 5, stopAt = null, stopMin = 0, noise = 4, t0 = Date.UTC(2026, 5, 6, 7) } = {}) {
  seed2 = 11; const rnd = () => (seed2 = (seed2 * 16807) % 2147483647) / 2147483647 - 0.5;
  const out = []; let shift = 0, stopped = false;
  for (let s = 0; s <= tl.total / 1000; s += everyS) {
    const d = R.distAtTime(points, tl.t, s * 1000);
    if (stopAt !== null && !stopped && d >= stopAt) { stopped = true; for (let k = 0; k < stopMin * 60 / everyS; k++) { const p = R.pointAt(points, stopAt); out.push({ lat: p.lat + rnd() * 1e-5, lon: p.lon + rnd() * 1e-5, t: t0 + (s + k * everyS) * 1000, w: 0 }); } shift = stopMin * 60; }
    const p = R.pointAt(points, d);
    out.push({ lat: p.lat + rnd() * noise / 111000, lon: p.lon + rnd() * noise / 82000, t: t0 + (s + shift) * 1000, w: 180 });
  }
  return out;
}
let seed2 = 1;

test('comparar: ritmo real más lento y una parada de 10 min → diferencia, paradas y ritmo ajustado', () => {
  const t = R.buildTrack(perfil(40, (k) => (k < 10 ? 100 : k < 15 ? 100 + (k - 10) * 60 : k < 25 ? 400 - (k - 15) * 30 : 100)).points);
  const pace = { mode: 'speed', kmh: 27, terrain: 'road', stopsPH: 0 };
  const plan = R.timeline(t.points, { mode: 'speed', flatKmh: 27, terrain: 'road' });
  const real = R.timeline(t.points, { mode: 'speed', flatKmh: 24, terrain: 'road' });
  const ride = rideOf(t.points, real, { stopAt: 20000, stopMin: 10 });
  const c = R.compareRide(t.points, plan, ride, R.findClimbs(t.points));
  assert.ok(c.coverage > 0.97 && c.offFrac < 0.02, `${c.coverage} ${c.offFrac}`);
  assert.ok(Math.abs(c.stopsMs / 60000 - 10) < 1.2, `paradas ${c.stopsMs / 60000} min`);
  assert.ok(Math.abs(c.realMoving - real.total) / real.total < 0.02, `real ${c.realMoving} vs ${real.total}`);
  assert.ok(Math.abs(c.ratio - real.total / plan.total) < 0.03, `ratio ${c.ratio} vs ${real.total / plan.total}`);
  assert.equal(c.rows.length, 1); assert.ok(c.rows[0].pct > 3 && c.rows[0].watts > 150);
  const f = R.fitPace(t.points, c.dA, c.dB, c.realMoving, pace);
  assert.ok(Math.abs(f.pace.kmh - 24) < 0.5, `ritmo ajustado ${f.pace.kmh}`);
  // en modo potencia, los dos vatios se escalan juntos
  const pw = R.fitPace(t.points, c.dA, c.dB, c.realMoving, { mode: 'power', pFlat: 200, pClimb: 220, rider: 72, bike: 8, terrain: 'road' });
  assert.ok(pw.pace.pFlat < 200 && Math.abs(pw.pace.pClimb / pw.pace.pFlat - 1.1) < 0.02, JSON.stringify(pw.pace));
});

test('comparar: en una ida y vuelta por la misma carretera la vuelta no salta a la ida', () => {
  const A = perfil(20, () => 200).points, back = [...A].reverse().map((p) => ({ lat: p.lat, lon: p.lon, ele: p.ele }));
  const t = R.buildTrack([...A.map((p) => ({ lat: p.lat, lon: p.lon, ele: p.ele })), ...back]);
  const tl = R.timeline(t.points, { mode: 'speed', flatKmh: 26, terrain: 'road' });
  const ride = rideOf(t.points, tl, { noise: 6 });
  const m = R.matchRide(t.points, ride);
  assert.equal(m.off, 0);
  assert.ok(m.pts.every((q, i) => i === 0 || q.d >= m.pts[i - 1].d), 'la distancia nunca retrocede');
  assert.ok(m.pts[m.pts.length - 1].d > t.distance * 0.99);
  const mid = m.pts.find((q) => q.t >= ride[0].t + (tl.total / 1000 / 2) * 1000);
  assert.ok(Math.abs(mid.d - t.distance / 2) < 800, `a mitad de la salida va por el km ${mid.d / 1000}`);
  const c = R.compareRide(t.points, tl, ride, []);
  assert.ok(Math.abs(c.ratio - 1) < 0.03, `ratio ${c.ratio}`);
});

test('comparar: otra ruta se avisa y un archivo sin horas no sirve', () => {
  const t = R.buildTrack(perfil(20, () => 100).points);
  const lejos = Array.from({ length: 200 }, (_, i) => ({ lat: 42.5 + i * 1e-4, lon: 1 + i * 1e-4, t: i * 5000, w: null }));
  assert.throws(() => R.compareRide(t.points, R.timeline(t.points, {}), lejos, []), /misma ruta/);
  assert.deepEqual(R.parseRideGPX('<gpx><trk><trkseg><trkpt lat="1" lon="2"><ele>1</ele></trkpt></trkseg></trk></gpx>'), []);
  const g = R.parseRideGPX('<gpx><trkpt lat="41.5" lon="0.5"><time>2026-06-06T07:00:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:power>213</gpxtpx:power></gpxtpx:TrackPointExtension></extensions></trkpt><trkpt lat="41.6" lon="0.5"><time>2026-06-06T07:00:05Z</time></trkpt></gpx>');
  assert.equal(g.length, 2); assert.equal(g[0].w, 213); assert.equal(g[1].w, null); assert.equal(g[1].t - g[0].t, 5000);
  assert.equal(R.medianOf([20, 24, 25, 40, 26, 25], 5), 25);
});

test('FIT de actividad: horas completas y comprimidas (con el cambio de ciclo de 32 s) y potencia', () => {
  const b = [];
  const u16 = (v) => b.push(v & 255, (v >> 8) & 255), u32 = (v) => b.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255);
  const semi = (deg) => Math.round(deg / (180 / 2 ** 31));
  // definición 0: hora (253), lat, lon, potencia
  b.push(0x40, 0, 0); u16(20); b.push(4, 253, 4, 0x86, 0, 4, 0x85, 1, 4, 0x85, 7, 2, 0x84);
  b.push(0x00); u32(1000); u32(semi(41.5)); u32(semi(0.5)); u16(210);
  // definición 1 (sin hora): para los registros de hora comprimida
  b.push(0x41, 0, 0); u16(20); b.push(3, 0, 4, 0x85, 1, 4, 0x85, 7, 2, 0x84);
  const comp = (off, la, lo, w) => { b.push(0x80 | (1 << 5) | off); u32(semi(la)); u32(semi(lo)); u16(w); };
  comp(10, 41.501, 0.5, 220);  // 1000 = ..8 en el ciclo de 32 → 1002
  comp(20, 41.502, 0.5, 230);  // 1012
  comp(2, 41.503, 0.5, 240);   // el contador de 5 bits «da la vuelta»: 1026
  const body = Uint8Array.from(b), hdr = new Uint8Array(14); hdr[0] = 14; hdr[1] = 0x20; new DataView(hdr.buffer).setUint32(4, body.length, true); hdr.set([46, 70, 73, 84], 8);
  const file = new Uint8Array(14 + body.length); file.set(hdr); file.set(body, 14);
  const r = R.parseRideFIT(file), E = 631065600;
  assert.equal(r.length, 4);
  assert.deepEqual(r.map((q) => (q.t / 1000) - E), [1000, 1002, 1012, 1026]);
  assert.deepEqual(r.map((q) => q.w), [210, 220, 230, 240]);
  assert.ok(Math.abs(r[3].lat - 41.503) < 1e-5);
  assert.throws(() => R.parseRideFIT(new Uint8Array(20)), /No es un archivo FIT/);
});

test('compararRide: una pausa sin puntos (pausa automática) cuenta como parada', () => {
  const t = R.buildTrack(perfil(40, () => 100).points);
  const tl0 = R.timeline(t.points, { mode: 'speed', kmh: 30, stopsPerHour: 0, stopsMin: 0 });
  const ride = []; let tt = 0;
  for (let d = 0; d <= t.distance; d += 8) { // 30 km/h = 8,3 m/s, un punto por segundo
    const p = R.pointAt(t.points, d); ride.push({ lat: p.lat, lon: p.lon, t: tt * 1000, w: null }); tt++;
    if (Math.abs(d - 20000) < 4) tt += 30 * 60; // 30 min sin grabar
  }
  const c = R.compareRide(t.points, tl0, ride, []);
  assert.ok(Math.abs(c.realMoving / 60000 - 80) < 4, `en movimiento ${c.realMoving / 60000} min`);
  assert.ok(c.stopsMs / 60000 > 25, `paradas ${c.stopsMs / 60000} min`);
});

test('matchRide: ida y vuelta con una pausa larga no salta a la vuelta', () => {
  const half = perfil(10, () => 100).points, back = half.slice(0, -1).reverse();
  const raw = [...half, ...back.map((p) => ({ ...p, lat: p.lat + 0.00003 }))];
  const t = R.buildTrack(raw.map((p, i) => ({ lat: p.lat, lon: p.lon, ele: 100 })));
  const ride = []; let tt = 0, seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  for (let d = 0; d <= t.distance; d += 8) {
    const p = R.pointAt(t.points, d); ride.push({ lat: p.lat + rnd() * 0.0001, lon: p.lon + rnd() * 0.0001, t: tt * 1000, w: null }); tt++;
    if (Math.abs(d - 5000) < 4) tt += 1800;
  }
  const m = R.matchRide(t.points, ride);
  assert.ok(m.off / m.n < 0.05, `${m.off} de ${m.n} fuera`);
  assert.ok(m.pts[m.pts.length - 1].d > t.distance * 0.97, `llega a ${m.pts[m.pts.length - 1].d}`);
});

test('enlace del plan: una ruta muy sinuosa conserva el tramo y los avisos', async () => {
  const raw = []; for (let i = 0; i < 3000; i++) raw.push({ lat: 41.9 + i * 0.00002 + 0.01 * Math.sin(i / 8), lon: 0.3 + 0.01 * Math.cos(i / 8), ele: 200 });
  const t = R.buildTrack(raw);
  const code = await R.encodePlan({ name: 's', range: [t.distance * 0.2, t.distance * 0.7], wps: [{ d: t.distance * 0.9, type: 'agua', name: 'a' }] }, t.points);
  const back = await R.decodePlan(code);
  assert.ok(back.range, 'el tramo se ha perdido');
  assert.equal(back.wps.length, 1);
  const f = back.km * 1000;
  assert.ok(Math.abs(back.range[0] / f - 0.2) < 0.01 && Math.abs(back.wps[0].d / f - 0.9) < 0.01);
});

test('enlace del plan: una ruta de puntos iguales se rechaza', async () => {
  const pts = Array.from({ length: 5 }, () => ({ lat: 41.9, lon: 0.3, d: 0, es: 100 }));
  await assert.rejects(R.decodePlan(await R.encodePlan({ name: 'x' }, pts)));
});

test('muros: el aviso mide solo el tramo empinado', () => {
  const pts = []; for (let d = 0; d <= 1000; d += 10) pts.push({ d, lat: 41.9 + d * 9e-6, lon: 0.3, es: 100 + (d < 400 ? 0 : d < 520 ? (d - 400) * 0.2 : 24) });
  const t = R.buildTrack(pts.map((p) => ({ lat: p.lat, lon: p.lon, ele: p.es })));
  const w = R.findWalls(t.points);
  assert.equal(w.length, 1);
  assert.ok(w[0].avg > 0.17 && w[0].length < 170, `${w[0].avg} ${w[0].length}`);
});

test('poblaciones: por dónde pasa la ruta, por orden de importancia y sin pisarse en el perfil', () => {
  const t = perfil(20, () => 300); // de oeste a este por la latitud 41.9, 20 km
  const lonAt = (m) => 0.19 + m / 82900;
  const node = (id, name, place, m, extra = {}) => ({ type: 'node', id, lat: 41.9 + 0.002, lon: lonAt(m), tags: { name, place, ...extra } });
  const els = [node(1, 'Aldea', 'hamlet', 2000), node(2, 'Villa', 'town', 10000, { population: '17.000' }), node(3, 'Pueblo', 'village', 10500, { population: '800' }),
    node(4, 'Grande', 'village', 15000, { population: '1500' }), { type: 'node', id: 5, lat: 42.1, lon: lonAt(5000), tags: { name: 'Lejos', place: 'town' } },
    { type: 'node', id: 6, lat: 41.9, lon: lonAt(6000), tags: { name: 'Fuente', amenity: 'drinking_water' } }];
  const all = R.townsAlong(els, t.points);
  assert.deepEqual(all.map((x) => x.name), ['Villa', 'Grande', 'Pueblo', 'Aldea']); // «Lejos» queda a 22 km
  assert.ok(Math.abs(all[0].d - 10000) < 60);
  assert.equal(all[0].pop, 17000);
  assert.deepEqual(R.townsAlong(els, t.points, { types: ['city', 'town', 'village'] }).map((x) => x.name), ['Villa', 'Grande', 'Pueblo']);
  // ida y vuelta: el mismo pueblo sale en las dos pasadas
  const ida = Array.from({ length: 201 }, (_, i) => ({ lat: 41.9, lon: lonAt(i * 50), ele: 300 }));
  const iv = R.buildTrack([...ida, ...ida.slice(0, -1).reverse()]);
  assert.deepEqual(R.townsAlong([node(2, 'Villa', 'town', 5000)], iv.points).map((x) => Math.round(x.d / 1000)), [5, 15]);
  // en el perfil: «Pueblo» (a 500 m de «Villa») no cabe y se queda fuera; los demás, por orden de km
  const x = (d) => d / 20000 * 700, w = (n) => n.length * 6.5;
  assert.deepEqual(R.placeTowns(all, x, w, { x0: 0, x1: 700 }).map((p) => p.name), ['Aldea', 'Villa', 'Grande']);
  // en la lupa (más ancho por km) sí caben los dos
  assert.deepEqual(R.placeTowns(all, (d) => (d - 9000) / 3000 * 700, w, { x0: 0, x1: 700 }).filter((p) => p.x >= 0 && p.x <= 700).map((p) => p.name), ['Villa', 'Pueblo']);
});

test('avituallamientos: waypoints del .gpx, km a mano y nombre de la ruta', () => {
  const gpx = `<gpx><wpt lat="41.9" lon="0.2"><name>Avituallament 1</name><sym>Food</sym></wpt>
    <wpt lat="41.9" lon="0.25"><name>Mirador</name></wpt><wpt lat="41.9" lon="0.30"><name><![CDATA[Ravito & eau]]></name></wpt>
    <wpt lat="42.5" lon="0.2"><name>Avituallamiento lejos</name></wpt>
    <trk><name>Pedal de Foc</name><trkseg>${Array.from({ length: 201 }, (_, i) => `<trkpt lat="41.9" lon="${(0.19 + i * 50 / 82900).toFixed(6)}"></trkpt>`).join('')}</trkseg></trk></gpx>`;
  const g = R.parseGPX(gpx);
  assert.equal(g.name, 'Pedal de Foc');
  assert.equal(g.wpts.length, 4);
  const t = R.buildTrack(g.points);
  const st = R.stationsFromWpts(g.wpts, t.points);
  assert.deepEqual(st.map((x) => x.name), ['Avituallament 1', 'Ravito & eau']); // el mirador no; el lejano tampoco
  assert.ok(Math.abs(st[0].d - 829) < 60);
  assert.deepEqual(R.parseKmList('42, 85,5; 131 170 999', 200000), [42000, 85500, 131000, 170000]);
});

test('avituallamientos: tomas encajadas, comer de lo que dan y rellenar agua', () => {
  const t = perfil(120, () => 300), tl = R.timeline(t.points, { kmh: 25 }).t; // ~4 h 48 min
  const total = tl[tl.length - 1], P = t.points;
  const st = (km, food) => ({ d: km * 1000, ms: R.timeAt(P, tl, km * 1000), food, name: `Avit ${km}` });
  const foods = R.FOODS_DEFAULT.filter((f) => ['gel', 'barrita', 'platano'].includes(f.id));
  const base = R.fuelPlan(P, tl, { foods, everyMin: 30, smart: false });
  // un avituallamiento «paso de largo» no cambia nada
  assert.deepEqual(R.fuelPlan(P, tl, { foods, everyMin: 30, smart: false, stations: [st(50, 'no')] }).map((x) => x.ms), base.map((x) => x.ms));
  const plan = R.fuelPlan(P, tl, { foods, everyMin: 30, smart: false, stations: [st(50, 'suyo'), st(90, 'mio')] });
  const a = plan.find((x) => x.station === 'Avit 50'), b = plan.find((x) => x.station === 'Avit 90');
  assert.ok(a && b);
  assert.equal(a.ms, st(50).ms);
  assert.deepEqual(a.items.map((x) => x.id), ['avit']); // de lo que dan: no sale de los bolsillos
  assert.ok(a.items[0].hc >= 20);
  assert.ok(b.items.every((x) => x.id !== 'avit') && b.items.length > 0);
  // ninguna otra toma a menos de 10 min de un avituallamiento
  for (const x of plan) if (!x.station) assert.ok(Math.abs(x.ms - a.ms) >= 600000 && Math.abs(x.ms - b.ms) >= 600000);
  // con la toma cada hora, si no hay ninguna cerca se añade una
  const sparse = R.stationTomas([{ ms: 3600000, d: 0 }], [{ ms: 3 * 3600000, d: 1, food: 'suyo' }]);
  assert.equal(sparse.length, 2);
  // agua: un relleno en el avituallamiento evita quedarse seco
  const bottles = R.makeBottles(1, 600, null);
  assert.notEqual(R.drinkPlan(total, { mlh: 500, bottles }).runOut, null);
  const refills = [1, 2, 3, 4].map((h) => h * 3600000); // 600 ml a 500 ml/h duran 72 min: con un relleno cada hora, llega
  assert.equal(R.drinkPlan(total, { mlh: 500, bottles: R.makeBottles(1, 600, null), refills }).runOut, null);
});
