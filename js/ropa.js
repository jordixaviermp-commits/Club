// «Mi ropa»: reglas puras de los pedidos de ropa (de club y de equipo). Sin DOM, para poder probarlas (tests/ropa.test.mjs).
// Una prenda del catálogo: { id, line, name, ref, price, old_price, sizes[], incl_nuevo, incl_renovacion, incl_sin_licencia, max_extra, sort, active }
// (el corredor la recibe ya con «included» = unidades que le incluye su contrato).
// Una línea de pedido: { item, size, qty, included } — «included» = la incluye el contrato y no se cobra.

export const ROPA_LINES = [['verano', 'Ropa de verano'], ['invierno', 'Ropa de invierno'], ['calle', 'Ropa de calle'], ['equipo', 'Ropa de equipo']];
/** Cómo se agrupan para el corredor: la ropa de club tiene tres pedidos (verano, invierno y calle); la de equipo, uno. */
export const ROPA_GROUPS = [['club', 'Ropa de club', ['verano', 'invierno', 'calle']], ['equipo', 'Ropa de equipo', ['equipo']]];
export const ROPA_ICON = { club: '🧥', verano: '☀️', invierno: '❄️', calle: '👟', equipo: '🚴' };
export const groupOf = (line) => (ROPA_GROUPS.find(([, , ls]) => ls.includes(line)) || ROPA_GROUPS[0])[0];
/** Aportación al firmar el contrato (licencia y equipaciones): es el mínimo que se paga por lo que el contrato incluye. Ver contratos/resumen.html. */
export const CONTRACT_FEE = { nuevo: 175, renovacion: 65, renovacion_sin_licencia: 0 };
/** Aportación del contrato que va con un pedido: solo en el de equipo y solo si lleva prendas incluidas. Una sola regla para Mi ropa, Vestuario, la hoja de dirección y Hoy. */
export const feeFor = (contract, line, lines) => (line === 'equipo' && (lines || []).some((l) => l.included) ? CONTRACT_FEE[contract] || 0 : 0);
export const CONTRACT_LABEL = { nuevo: 'Nuevo', renovacion: 'Renovación', renovacion_sin_licencia: 'Renovación sin licencia' };
export const DEFAULT_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];
const SIZE_ORDER = ['2 años', '4 años', '6 años', '8 años', '10 años', '12 años', '14 años', '16 años', '4XS', '3XS', '2XS', 'XXS', 'XS', 'S', 'S-M', 'M', 'L', 'L-XL', 'XL', 'XXL', '2XL', '3XL', 'XXXL', '4XL', '5XL', '6XL', 'Única'];

/** Unidades de una prenda que incluye un tipo de contrato. */
export function allowance(item, contract) {
  if (item.included !== undefined) return Number(item.included) || 0;   // ya calculado por el servidor
  return Number({ nuevo: item.incl_nuevo, renovacion: item.incl_renovacion, renovacion_sin_licencia: item.incl_sin_licencia }[contract]) || 0;
}

/** Ordena tallas de pequeña a grande (las desconocidas, al final y por orden alfabético). */
export function sortSizes(list) {
  const pos = (s) => { const i = SIZE_ORDER.indexOf(s); return i < 0 ? 999 : i; };
  return [...new Set(list)].sort((a, b) => pos(a) - pos(b) || String(a).localeCompare(String(b), 'es'));
}

/** «XS, S, M» → ['XS','S','M'] (sin repetir ni vacíos, como mucho 20). */
export function parseSizes(text) {
  return [...new Set(String(text || '').split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean))].slice(0, 20);
}

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** Borrador editable a partir del pedido guardado: una talla por cada unidad incluida y las líneas de extras. */
export function draftFromOrder(items, order) {
  const inc = {}, ext = [];
  for (const it of items) {
    const n = allowance(it);
    if (!n) continue;
    const got = [];
    for (const l of (order?.lines || []).filter((x) => x.item === it.id && x.included)) for (let k = 0; k < l.qty; k++) got.push(l.size);
    inc[it.id] = Array.from({ length: n }, (_, k) => (order ? got[k] || '' : got[k] || null));   // null = aún sin decidir; '' = «no lo necesito»
  }
  for (const l of (order?.lines || []).filter((x) => !x.included)) ext.push({ item: l.item, size: l.size, qty: l.qty });
  return { inc, ext, note: order?.note || '' };
}

/** Líneas para guardar (agrupadas por prenda, talla e incluida). */
export function linesFromDraft(draft) {
  const m = new Map();
  const add = (item, size, qty, included) => { const k = `${item}|${size}|${included}`; const x = m.get(k); if (x) x.qty += qty; else m.set(k, { item, size, qty, included }); };
  for (const [item, sizes] of Object.entries(draft.inc || {})) for (const s of sizes) if (s) add(item, s, 1, true);
  for (const e of draft.ext || []) if (e.size && e.qty > 0) add(e.item, e.size, Number(e.qty), false);
  return [...m.values()];
}

/** Mensaje si el borrador no se puede enviar; '' si está bien. */
export function draftProblem(items, draft) {
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const [id, sizes] of Object.entries(draft.inc || {})) {
    if (sizes.some((s) => s === null || s === undefined)) return `Elige la talla de ${byId.get(id)?.name || 'cada prenda incluida'} (o «No la necesito»).`;
  }
  for (const e of draft.ext || []) if (!e.size) return `Elige la talla de ${byId.get(e.item)?.name || 'cada prenda'}.`;
  const ext = new Map();
  for (const e of draft.ext || []) ext.set(e.item, (ext.get(e.item) || 0) + Number(e.qty || 0));
  for (const [id, n] of ext) { const it = byId.get(id); if (it && n > (it.max_extra ?? 10)) return `De ${it.name} puedes pedir como mucho ${it.max_extra} de más.`; }
  if (!linesFromDraft(draft).length) return 'No has elegido ninguna prenda.';
  return '';
}

/** Unidades, unidades incluidas e importe a pagar de unas líneas (los precios salen del catálogo si la línea no lo trae). */
export function orderTotals(lines, items = []) {
  const byId = new Map(items.map((i) => [i.id, i]));
  let units = 0, included = 0, amount = 0;
  for (const l of lines) {
    units += l.qty;
    if (l.included) { included += l.qty; continue; }
    amount += l.qty * Number(l.unit_price ?? byId.get(l.item)?.price ?? 0);
  }
  return { units, included, amount: round2(amount) };
}

/**
 * Hoja de un pedido para la dirección.
 * data: { items, orders, orderLines, runners } (filas de las tablas). Devuelve el detalle por corredor, el resumen por prenda y talla y los totales.
 */
export function clothingSheet(data, line, campaign) {
  const items = (data.items || []).filter((i) => i.line === line).sort((a, b) => (a.sort - b.sort) || a.name.localeCompare(b.name, 'es'));
  const byItem = new Map(items.map((i) => [i.id, i]));
  const runners = new Map((data.runners || []).map((r) => [r.id, r]));
  const orders = (data.orders || []).filter((o) => o.line === line && o.campaign === campaign);
  const linesBy = new Map();
  for (const l of data.orderLines || []) (linesBy.get(l.order_id) || linesBy.set(l.order_id, []).get(l.order_id)).push(l);
  const itemPos = (id) => { const i = items.findIndex((x) => x.id === id); return i < 0 ? 999 : i; };
  const sizeIdx = (s) => sortSizes([s, ...SIZE_ORDER]).indexOf(s);

  const people = orders.map((o) => {
    const r = runners.get(o.runner_id) || { name: '¿?' };
    const rows = (linesBy.get(o.id) || []).map((l) => {
      const it = byItem.get(l.item_id) || { name: 'Prenda borrada', ref: '' };
      const unit = l.included ? 0 : Number(l.unit_price);
      return { item_id: l.item_id, name: it.name, ref: it.ref || '', size: l.size, qty: l.qty, included: !!l.included, unit_price: unit, amount: round2(unit * l.qty) };
    }).sort((a, b) => itemPos(a.item_id) - itemPos(b.item_id) || Number(b.included) - Number(a.included) || sizeIdx(a.size) - sizeIdx(b.size));
    const extras = round2(rows.reduce((s, x) => s + x.amount, 0)), fee = feeFor(r.contract, line, rows);   // lo que paga: extras + la aportación del contrato (como ve el corredor)
    return { order_id: o.id, runner_id: o.runner_id, name: r.name, contract: r.contract || null, paid: !!o.paid, paid_on: o.paid_on || null, note: o.note || '', updated_at: o.updated_at,
      rows, units: rows.reduce((s, x) => s + x.qty, 0), extras, fee, amount: round2(extras + fee) };
  }).filter((p) => p.rows.length).sort((a, b) => a.name.localeCompare(b.name, 'es'));

  const agg = new Map();
  for (const p of people) for (const x of p.rows) {
    const a = agg.get(x.item_id) || agg.set(x.item_id, { item_id: x.item_id, name: x.name, ref: x.ref, bySize: {}, units: 0, included: 0, extra: 0, amount: 0 }).get(x.item_id);
    a.bySize[x.size] = (a.bySize[x.size] || 0) + x.qty; a.units += x.qty; a[x.included ? 'included' : 'extra'] += x.qty; a.amount = round2(a.amount + x.amount);
  }
  const perItem = [...agg.values()].sort((a, b) => itemPos(a.item_id) - itemPos(b.item_id));
  const sizes = sortSizes(perItem.flatMap((a) => Object.keys(a.bySize)));
  const amount = round2(people.reduce((s, p) => s + p.amount, 0)), paid = round2(people.filter((p) => p.paid).reduce((s, p) => s + p.amount, 0));
  const ordered = new Set(people.map((p) => p.runner_id));
  return {
    line, campaign, items, people, perItem, sizes,
    totals: { people: people.length, units: people.reduce((s, p) => s + p.units, 0), included: perItem.reduce((s, a) => s + a.included, 0), amount, paid, pending: round2(amount - paid),
      paidPeople: people.filter((p) => p.paid || p.amount === 0).length },
    missing: [...runners.values()].filter((r) => !ordered.has(r.id)).sort((a, b) => a.name.localeCompare(b.name, 'es')),
  };
}

/** Celdas del Excel (dos hojas). Formato del escritor de js/xlsx.js: número, texto o { v, f, s }. */
export function sheetWorkbook(sheet, title) {
  const eq = sheet.line === 'equipo';
  const H = (v) => ({ v, s: 'head' }), M = (v, f) => ({ v, f, s: 'money' }), MB = (v, f) => ({ v, f, s: 'moneyBold' }), B = (v, f) => ({ v, f, s: 'bold' });
  const det = [[{ v: title, s: 'title' }], [], [H('Corredor'), H('Prenda'), H('Ref.'), H('Talla'), H('Uds'), H('Precio'), H('Importe'), H(eq ? 'Contrato / pago' : 'Pago')]];
  const subs = [];
  for (const p of sheet.people) {
    const first = det.length + 1;
    for (const x of p.rows) {
      const r = det.length + 1;
      det.push([p.name, x.name, x.ref, x.size, x.qty, x.included ? { v: 'Incluida', s: 'muted' } : M(x.unit_price), M(x.amount, x.included ? undefined : `E${r}*F${r}`), '']);
    }
    if (p.fee) det.push([p.name, { v: 'Aportación del contrato', s: 'muted' }, '', '', '', '', M(p.fee), '']);
    const last = det.length, r = det.length + 1;
    det.push([B(`Total ${p.name}`), '', '', '', B(p.units, `SUM(E${first}:E${last})`), '', MB(p.amount, `SUM(G${first}:G${last})`),
      B([eq && p.contract ? CONTRACT_LABEL[p.contract] : '', p.amount ? (p.paid ? 'Pagado' : 'Pendiente') : 'Nada que pagar'].filter(Boolean).join(' · '))]);
    if (p.note) det.push([{ v: `Nota: ${p.note}`, s: 'muted' }]);
    subs.push(r);
  }
  det.push([]);
  const gt = det.length + 1;
  det.push([{ v: 'TOTAL GENERAL', s: 'total' }, '', '', '', { v: sheet.totals.units, f: subs.length ? subs.map((r) => `E${r}`).join('+') : undefined, s: 'total' }, '',
    { v: sheet.totals.amount, f: subs.length ? subs.map((r) => `G${r}`).join('+') : undefined, s: 'totalMoney' }, '']);
  det.push([B('Cobrado'), '', '', '', '', '', MB(sheet.totals.paid), '']);
  det.push([B('Pendiente'), '', '', '', '', '', MB(sheet.totals.pending, `G${gt}-G${gt + 1}`), '']);

  const S = sheet.sizes, col = (i) => String.fromCharCode(66 + i);   // B, C…
  const pr = [[{ v: `${title} · por prenda y talla`, s: 'title' }], [], [H('Prenda'), ...S.map(H), H('Total uds'), ...(eq ? [H('Incluidas'), H('Extras')] : []), H('Importe')]];
  for (const a of sheet.perItem) {
    const r = pr.length + 1;
    pr.push([a.name + (a.ref ? ` (${a.ref})` : ''), ...S.map((s) => a.bySize[s] || ''), B(a.units, S.length ? `SUM(B${r}:${col(S.length - 1)}${r})` : undefined), ...(eq ? [a.included, a.extra] : []), M(a.amount)]);
  }
  const first = 4, last = pr.length, tr = [{ v: 'TOTAL', s: 'total' }];
  const nCols = S.length + 1 + (eq ? 2 : 0) + 1;
  for (let i = 0; i < nCols; i++) { const c = col(i); tr.push({ v: null, f: last >= first ? `SUM(${c}${first}:${c}${last})` : undefined, s: i === nCols - 1 ? 'totalMoney' : 'total' }); }
  // valores ya calculados (para quien abra el archivo sin recalcular)
  const vals = [...S.map((s) => sheet.perItem.reduce((t, a) => t + (a.bySize[s] || 0), 0)), sheet.totals.units, ...(eq ? [sheet.totals.included, sheet.totals.units - sheet.totals.included] : []), sheet.totals.amount];
  vals.forEach((v, i) => { tr[i + 1].v = v; });
  pr.push(tr);
  return [
    { name: 'Por corredor', cols: [24, 30, 13, 8, 7, 10, 11, 26], rows: det },
    { name: 'Por prenda', cols: [36, ...S.map(() => 7), 10, ...(eq ? [10, 8] : []), 12], rows: pr },
  ];
}

// ---------- Dirección: estado de la ropa de cada corredor (lo usan Hoy y Plantilla, para que nunca salgan cifras distintas) ----------
/** Lo que se paga por un pedido: sus extras (lo que no incluye el contrato) y, en el de equipo con prendas incluidas, la aportación del contrato. */
export function orderAmount(order, orderLines, contract) {
  const ls = (orderLines || []).filter((l) => l.order_id === order.id);
  return round2(ls.filter((l) => !l.included).reduce((n, l) => n + l.qty * l.unit_price, 0) + feeFor(contract, order.line, ls));   // extras + aportación del contrato (la misma regla que la hoja)
}
/** Pedidos de la campaña abierta de cada línea (los de campañas antiguas no cuentan). */
export const currentOrders = (c) => (c?.orders || []).filter((o) => (c.lines || []).some((l) => l.line === o.line && l.campaign === o.campaign));
/**
 * Estado de la ropa de un corredor. `equipo`: su pedido de la campaña de equipo (null = aún no lo ha hecho; es el que todos deben hacer).
 * `orders`: todos sus pedidos actuales con su importe. `due`/`dueN`: lo que queda por cobrar (pedidos sin pagar con algo que pagar).
 */
export function ropaStatus(c, runner) {
  const orders = currentOrders(c).filter((o) => o.runner_id === runner.id)
    .map((o) => ({ order: o, line: o.line, eur: orderAmount(o, c.orderLines, runner.contract), paid: !!o.paid }));
  const owing = orders.filter((x) => !x.paid && x.eur > 0);
  return { equipo: orders.find((x) => x.line === 'equipo') || null, orders, due: round2(owing.reduce((n, x) => n + x.eur, 0)), dueN: owing.length };
}
/** Lo que queda por cobrar en total: `n` = corredores que deben algo (el mismo número que la ficha «Debe pago» de Equipo), `orders` = pedidos sin pagar y `eur` = el importe. */
export function ropaDueTotals(c, runners) {
  let n = 0, orders = 0, eur = 0;
  for (const r of runners || []) { const s = ropaStatus(c, r); if (s.dueN) n++; orders += s.dueN; eur += s.due; }
  return { n, orders, eur: round2(eur) };
}

// ---------- Cierre de cuentas de temporada (Mis cuentas) ----------
/**
 * Cierre de cuentas al que va un pedido. En el cierre de una temporada se juntan los bonos de esa temporada, el contrato de la
 * siguiente y la ropa: la de equipo de la campaña «2027» se paga en el cierre 2026 (va con el contrato 2027); la de club,
 * en el cierre del año en que se usa («2026-27» o «2027» → 2027). null si la campaña no tiene año.
 */
export function closingOfOrder(o, contract) {
  const c = String(o?.campaign ?? '');
  const four = c.match(/\b(\d{4})\b/), pair = c.match(/\b\d{2,4}\s*[-/]\s*(\d{2,4})\b/);
  // equipo: el de una renovación va al cierre del año anterior (se paga al renovar); el de un alta, a su primer año
  if (o?.line === 'equipo') return four ? Number(four[1]) - (contract === 'nuevo' ? 0 : 1) : null;
  if (pair) { const y = Number(pair[1]); return y < 100 ? 2000 + y : y; }
  return four ? Number(four[1]) : null;
}
/** Pedidos de ropa (del corredor) que van a un cierre, con su importe (extras + aportación del contrato en el de equipo) y si está pagado. */
export function closingClothes(year, orders, contract) {
  return (orders || []).filter((o) => closingOfOrder(o, contract) === year).map((o) => {
    const t = orderTotals(o.lines || []), fee = feeFor(contract, o.line, o.lines);
    return { line: o.line, campaign: o.campaign, group: groupOf(o.line), extras: t.amount, fee, amount: round2(t.amount + fee), paid: !!o.paid, alta: contract === 'nuevo' && o.line === 'equipo' };
  });
}
/**
 * Cierre de cuentas de un año, para congelarlo (ajuste «bonus_cierre»): por corredor, carreras y bono o penalización
 * del año, aportación del contrato del siguiente, ropa extra de equipo, ropa de club, lo ya pagado y el total
 * (+ paga el corredor, − devuelve el club). `rows` son las de `yearBonuses`; `clo` = { orders, orderLines } de la dirección.
 * Las altas (contrato «nuevo») no entran: pagan al firmar, no en el cierre.
 */
export function buildClosing(year, rows, clo, prev = null) {
  const out = {};
  for (const r of rows || []) {
    const rn = r.runner, contract = rn?.contract || null;
    if (!rn || contract === 'nuevo') continue;
    const orders = (clo?.orders || []).filter((o) => o.runner_id === rn.id).map((o) => ({ ...o, lines: (clo.orderLines || []).filter((l) => l.order_id === o.id) }));
    const clothes = closingClothes(year, orders, contract);
    const saldo = round2((r.amount || 0) - (r.penalty || 0)), contrato = CONTRACT_FEE[contract] || 0;
    const eq = clothes.filter((x) => x.line === 'equipo'), club = clothes.filter((x) => x.line !== 'equipo');
    const ropa = round2(eq.reduce((t, x) => t + x.extras, 0)), ropaClub = round2(club.reduce((t, x) => t + x.amount, 0));
    const pagado = round2(eq.filter((x) => x.paid).reduce((t, x) => t + x.extras, 0) + (eq.some((x) => x.paid && x.fee) ? contrato : 0) + club.filter((x) => x.paid).reduce((t, x) => t + x.amount, 0));
    // alta de ese año (ya renovado, sin cierre del año anterior): su pedido de equipo de la campaña del año, con la aportación de alta.
    // Si ya lo pagó al firmar no entra en el total; si no, se suma.
    let alta = null;
    if (prev && !prev[rn.id]) {
      const o = orders.find((x) => x.line === 'equipo' && closingOfOrder(x, 'nuevo') === year && x.lines.some((l) => l.included));
      if (o) alta = { contrato: CONTRACT_FEE.nuevo, ropa: orderTotals(o.lines).amount, pagado: !!o.paid };
    }
    const altaDue = alta && !alta.pagado ? alta.contrato + alta.ropa : 0;
    if (!contract && !r.count && !saldo && !ropa && !ropaClub && !altaDue) continue;   // ya no está en el equipo y no tiene nada pendiente
    out[rn.id] = { carreras: r.count || 0, saldo, contrato, ropa, club: ropaClub, pagado, ...(alta ? { alta } : {}), total: round2(contrato + ropa + ropaClub + altaDue - saldo) };
  }
  return out;
}

/** Total del cierre menos pagos registrados. Un saldo negativo se devuelve al corredor.
 * Las hojas antiguas sin total solo informan del bono, no de la deuda. */
export function closingBalance(entry) {
  if (entry?.total == null || entry.total === '' || !Number.isFinite(Number(entry.total))) return null;
  return round2(Number(entry.total) - Number(entry.pagado || 0));
}

export function closingTotals(entries) {
  let cobrar = 0, devolver = 0, incompletos = 0;
  for (const entry of Object.values(entries)) {
    const net = closingBalance(entry);
    if (net === null) incompletos++;
    else if (net > 0) cobrar += net;
    else devolver -= net;
  }
  return { cobrar: round2(cobrar), devolver: round2(devolver), incompletos };
}

/** Condiciones vistas por el corredor, para cotejarlas bajo bloqueo al guardar o anular. */
export function clothingQuote(catalog, line, lines) {
  const campaign = catalog.lines.find((l) => l.line === line)?.campaign;
  const prices = Object.fromEntries(lines.map(({ item }) => {
    const it = catalog.items.find((i) => i.id === item && i.line === line);
    return [item, it ? Number(it.price) : null];
  }));
  return { campaign, contract: catalog.contract || null, prices };
}

/** Tras un cambio de catálogo, conservar las tallas que aún se puedan pedir. */
export function refreshClothingDraft(items, draft) {
  const d = draftFromOrder(items, null);
  for (const it of items) {
    if (!it.active) { delete d.inc[it.id]; continue; }
    if (d.inc[it.id]) d.inc[it.id] = d.inc[it.id].map((_, k) => {
      const size = draft.inc[it.id]?.[k];
      return size === '' || it.sizes.includes(size) ? size : null;
    });
    if (it.max_extra) for (const e of draft.ext.filter((x) => x.item === it.id)) {
      d.ext.push({ ...e, size: it.sizes.includes(e.size) ? e.size : '' });
    }
  }
  d.note = draft.note;
  return d;
}
