// Chuleta: una imagen estrecha (PNG) para llevar en el móvil, pegada al cuadro o impresa, con el perfil, los
// puertos (nombre, km, longitud, pendiente, hora de paso) y lo que hay que comer y beber, ordenado por kilómetro.
import * as R from './logic.js';
import { BRAND, drawMark } from './brand.js';

const W = 900, M = 40;
const C = { ink: '#17181b', muted: '#5c6068', line: '#e4e2dc', accent: '#5b3df5', sil: '#e7e5df', red: '#c1121f', blue: '#1e88e5', band: '#f3f2ee' };
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const hm = (ms) => new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const nf1 = (v) => v.toLocaleString('es-ES', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const kmf = (m) => nf1(m / 1000);

function wrap(ctx, text, maxW, maxLines = 3) {
  const words = String(text).split(/\s+/), lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; let l = lines[maxLines - 1]; while (ctx.measureText(`${l}…`).width > maxW && l.length > 1) l = l.slice(0, -1); lines[maxLines - 1] = `${l}…`; }
  return lines;
}

/**
 * d: { name, start, total (ms), track: { points, distance, gain, minEle, maxEle }, tl,
 *      puertos: [{ n, name, km0, km1, len, avg, gain, t0, t1, color, walls: [texto] }],
 *      items: [{ km, ms, icon, title, sub }]  (comer y beber, ya ordenado),
 *      marks: { tomas: [d], aguas: [d], muros: [[d0,d1]] }, footer }
 * Devuelve { blob, canvas }.
 */
export async function buildCheatSheet(d) {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = 9000;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, cv.height);
  ctx.textBaseline = 'alphabetic';
  let y = M;
  const P = d.track.points, total = d.track.distance;

  // cabecera
  ctx.fillStyle = C.accent; ctx.font = `700 22px ${FONT}`; ctx.textAlign = 'left'; drawMark(ctx, M, y, 30); ctx.fillText(`${BRAND.name} · Chuleta`, M + 42, y + 21);
  y += 30;
  ctx.fillStyle = C.ink; ctx.font = `800 44px ${FONT}`;
  for (const l of wrap(ctx, d.name, W - 2 * M, 2)) { y += 46; ctx.fillText(l, M, y); }
  y += 14;
  ctx.fillStyle = C.muted; ctx.font = `600 24px ${FONT}`;
  const when = `${new Date(d.start).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })} · salida ${hm(d.start)} · llegada ${hm(d.start + d.total)}`;
  for (const l of wrap(ctx, when, W - 2 * M, 2)) { y += 30; ctx.fillText(l, M, y); }
  ctx.fillStyle = C.ink; ctx.font = `800 28px ${FONT}`;
  y += 38; ctx.fillText(`${kmf(total)} km · ${Math.round(d.track.gain).toLocaleString('es-ES')} m+ · ${Math.floor(d.total / 3600000)} h ${String(Math.round((d.total % 3600000) / 60000)).padStart(2, '0')} min`, M, y);
  y += 28;

  // mini perfil con los puertos, las tomas, el agua y los muros
  const X0 = M + 56, X1 = W - M, PH = 230;
  const x = (dd) => X0 + (dd / total) * (X1 - X0);
  const lo = Math.floor((d.track.minEle - 10) / 100) * 100, hi = Math.ceil((d.track.maxEle + (d.track.maxEle - lo) * 0.14) / 100) * 100;
  const yy = (e) => y + 30 + (1 - (e - lo) / (hi - lo || 1)) * PH, base = y + 30 + PH;
  const prof = []; const step = Math.max(60, total / 300);
  for (let dd = 0; dd <= total; dd += step) prof.push([dd, R.pointAt(P, dd).es]);
  prof.push([total, R.pointAt(P, total).es]);
  ctx.font = `20px ${FONT}`; ctx.textAlign = 'right';
  const ys = Math.max(100, Math.ceil((hi - lo) / 3 / 100) * 100);
  for (let e = lo; e <= hi; e += ys) { ctx.strokeStyle = C.line; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(X0, yy(e)); ctx.lineTo(X1, yy(e)); ctx.stroke(); ctx.fillStyle = C.muted; ctx.fillText(`${e}`, X0 - 8, yy(e) + 7); }
  const area = (a, b, fill) => {
    ctx.beginPath(); ctx.moveTo(x(a), base);
    for (const [dd, e] of prof) if (dd >= a && dd <= b) ctx.lineTo(x(dd), yy(e));
    ctx.lineTo(x(b), yy(R.pointAt(P, b).es)); ctx.lineTo(x(b), base); ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  };
  area(0, total, C.sil);
  for (const p of d.puertos) area(p.km0 * 1000, p.km1 * 1000, p.color);
  ctx.beginPath(); prof.forEach(([dd, e], i) => (i ? ctx.lineTo(x(dd), yy(e)) : ctx.moveTo(x(dd), yy(e)))); ctx.strokeStyle = C.ink; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.stroke();
  for (const [a, b] of d.marks.muros) { ctx.beginPath(); let f = true; for (let dd = a; dd <= b; dd += 10) { const px = x(dd), py = yy(R.pointAt(P, dd).es); if (f) { ctx.moveTo(px, py); f = false; } else ctx.lineTo(px, py); } ctx.strokeStyle = C.red; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.stroke(); }
  ctx.textAlign = 'center'; ctx.font = `800 22px ${FONT}`; ctx.fillStyle = C.ink;
  for (const p of d.puertos) ctx.fillText(String(p.n), (x(p.km0 * 1000) + x(p.km1 * 1000)) / 2, yy(R.pointAt(P, p.km1 * 1000).es) - 8);
  // km en el eje y tomas / agua abajo
  ctx.font = `20px ${FONT}`; ctx.fillStyle = C.muted;
  const xs = total > 100000 ? 20000 : total > 40000 ? 10000 : 5000;
  for (let dd = 0; dd <= total; dd += xs) ctx.fillText(`${dd / 1000}`, x(dd), base + 26);
  ctx.font = `18px ${FONT}`;
  for (const dd of d.marks.tomas) { ctx.beginPath(); ctx.arc(x(dd), base - 14, 8, 0, 7); ctx.fillStyle = '#e6b300'; ctx.fill(); }
  for (const dd of d.marks.aguas) { ctx.beginPath(); ctx.arc(x(dd), base - 14, 8, 0, 7); ctx.fillStyle = C.blue; ctx.fill(); }
  // horas de paso arriba
  ctx.fillStyle = C.ink; ctx.font = `600 20px ${FONT}`;
  const hours = [[0, hm(d.start), 'left']];
  for (let h = Math.ceil(d.start / 3600000) * 3600000; h < d.start + d.total; h += 3600000) { const dd = R.distAtTime(P, d.tl.t, h - d.start); if (x(dd) - X0 > 90 && X1 - x(dd) > 90) hours.push([dd, hm(h), 'center']); }
  hours.push([total, hm(d.start + d.total), 'right']);
  for (const [dd, l, a] of hours) { ctx.textAlign = a; ctx.fillText(l, x(dd), y + 22); }
  y = base + 66;
  ctx.textAlign = 'left'; ctx.font = `20px ${FONT}`;
  const key = (x0, color, label) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x0 + 8, y - 6, 8, 0, 7); ctx.fill(); ctx.fillStyle = C.muted; ctx.fillText(label, x0 + 24, y); return x0 + 24 + ctx.measureText(label).width + 28; };
  let kx = key(X0, '#e6b300', 'comida'); kx = key(kx, C.blue, 'agua');
  ctx.fillStyle = C.red; ctx.fillRect(kx, y - 9, 22, 6); ctx.fillStyle = C.muted; ctx.fillText('muro (más del 12 %)', kx + 30, y);
  y += 22;

  const title = (t, n) => { y += 26; ctx.fillStyle = C.accent; ctx.fillRect(M, y, W - 2 * M, 3); y += 40; ctx.fillStyle = C.ink; ctx.font = `800 32px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText(t, M, y); const tw = ctx.measureText(t).width; if (n !== undefined) { ctx.fillStyle = C.muted; ctx.font = `600 22px ${FONT}`; ctx.fillText(n, M + tw + 14, y); } y += 14; };

  // puertos
  title('Puertos', `${d.puertos.length}`);
  if (!d.puertos.length) { y += 34; ctx.fillStyle = C.muted; ctx.font = `22px ${FONT}`; ctx.fillText('No hay subidas importantes en esta ruta.', M, y); y += 10; }
  d.puertos.forEach((p, i) => {
    const h = p.walls.length ? 104 : 80;
    if (i % 2 === 0) { ctx.fillStyle = C.band; ctx.fillRect(M - 8, y + 6, W - 2 * M + 16, h - 4); }
    ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(M + 22, y + 44, 22, 0, 7); ctx.fill();
    ctx.fillStyle = '#111'; ctx.font = `800 24px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(String(p.n), M + 22, y + 53);
    ctx.textAlign = 'left'; ctx.fillStyle = C.ink; ctx.font = `800 26px ${FONT}`;
    ctx.fillText(wrap(ctx, p.name, W - 2 * M - 250, 1)[0], M + 62, y + 38);
    ctx.textAlign = 'right'; ctx.fillStyle = C.accent; ctx.font = `800 26px ${FONT}`; ctx.fillText(`${hm(p.t0)} → ${hm(p.t1)}`, W - M, y + 38);
    ctx.textAlign = 'left'; ctx.fillStyle = C.muted; ctx.font = `600 22px ${FONT}`;
    ctx.fillText(`km ${kmf(p.km0 * 1000)} → ${kmf(p.km1 * 1000)} · ${kmf(p.len)} km · ${nf1(p.avg * 100)} % · ${Math.round(p.gain)} m`, M + 62, y + 68);
    if (p.walls.length) { ctx.fillStyle = C.red; ctx.font = `700 22px ${FONT}`; ctx.fillText(wrap(ctx, `Muro: ${p.walls.join(' · ')}`, W - 2 * M - 70, 1)[0], M + 62, y + 96); }
    y += h;
  });
  y += 6;

  // comer y beber
  title('Comer y beber', `${d.items.length}`);
  const items = d.items.slice(0, 45);
  if (!items.length) { y += 34; ctx.fillStyle = C.muted; ctx.font = `22px ${FONT}`; ctx.fillText('Sin plan de comida: actívalo en el avituallamiento.', M, y); y += 10; }
  items.forEach((it, i) => {
    ctx.font = `700 24px ${FONT}`;
    const lines = wrap(ctx, it.title, W - 2 * M - 250, 2), h = 44 + lines.length * 30 + (it.sub ? 26 : 0);
    if (i % 2 === 0) { ctx.fillStyle = C.band; ctx.fillRect(M - 8, y + 6, W - 2 * M + 16, h - 6); }
    ctx.fillStyle = C.accent; ctx.font = `800 26px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText(it.ms !== null ? hm(it.ms) : '—', M, y + 40);
    ctx.fillStyle = C.muted; ctx.font = `600 20px ${FONT}`; ctx.fillText(`km ${kmf(it.km)}`, M, y + 66);
    ctx.fillStyle = C.ink; ctx.font = `700 24px ${FONT}`;
    lines.forEach((l, k) => ctx.fillText(`${k === 0 ? `${it.icon} ` : '    '}${l}`, M + 150, y + 40 + k * 30));
    if (it.sub) { ctx.fillStyle = C.muted; ctx.font = `20px ${FONT}`; ctx.fillText(it.sub, M + 150, y + 40 + lines.length * 30 + 2); }
    y += h;
  });
  if (d.items.length > items.length) { ctx.fillStyle = C.muted; ctx.font = `20px ${FONT}`; y += 34; ctx.fillText(`…y ${d.items.length - items.length} más en la app`, M, y); y += 6; }

  // pie
  y += 22; ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(M, y); ctx.lineTo(W - M, y); ctx.stroke();
  y += 34; ctx.fillStyle = C.muted; ctx.font = `20px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText(d.footer, M, y);
  y += M;

  const out = document.createElement('canvas');
  out.width = W; out.height = Math.round(y);
  out.getContext('2d').drawImage(cv, 0, 0);
  const blob = await new Promise((res) => out.toBlob(res, 'image/png'));
  return { blob, canvas: out };
}
