// Mi ropa: pedidos de ropa de club y de equipo (corredor y dirección). Reglas puras en js/ropa.js.
// Una pantalla = un módulo: pinta con S, y ofrece sus vistas, cargas y acciones a app.js.
import { S, esc, icon, ico, runnerHref, parseRoute, go, toast, confirmAction, download, run, api, render, frame, previewBanner, ui } from '../core.js';
import { todayISO, formatDate } from '../logic.js';
import { ENLACES_CONTRATO } from '../enlaces.js';
import { clothingQuote, refreshClothingDraft, feeFor, ROPA_LINES, ROPA_GROUPS, ROPA_ICON, CONTRACT_LABEL, CONTRACT_FEE, DEFAULT_SIZES, draftFromOrder, linesFromDraft, draftProblem, orderTotals, clothingSheet, sheetWorkbook, parseSizes, round2 } from '../ropa.js';
import { makeXlsx } from '../xlsx.js';

// Lo que sigue en app.js (se enchufa al arrancar):
const loadKit = () => ui.loadKit();

/** «Mi ropa» dentro de Mi temporada: lo que he pedido (prendas, tallas, lo que queda por pagar), para tenerlo a mano al recoger la ropa. */
/** Aportación del contrato que va con un pedido de equipo (solo si tiene prendas incluidas). */
/** Importes de un pedido: sin aportación, una línea «Total»; con ella, aportación + extras = total (igual en Mi ropa y en Vestuario). */
function ropaAmountsHtml(fee, amount) {
  if (!fee) return `<p class="mr-big"><span>Total</span><b>${eur2(amount)}</b></p>`;
  return `<p class="mrt-fee"><span>Aportación del contrato <small>licencia y equipaciones: lo mínimo que se paga por lo incluido</small></span><b>${eur2(fee)}</b></p>
      <p class="mr-big"><span>Extras</span><b>${eur2(amount)}</b></p>
      <p class="mr-big mrt-total"><span>Total <small>aportación + extras</small></span><b>${eur2(fee + amount)}</b></p>`;
}
/** Cuenta donde se paga el pedido (la pone la dirección; vive en la base de datos, no en el código). */
const ibanText = (v) => String(v || '').replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim();
function payBox(line, campaign) {
  const p = S.clo?.pay; if (!p?.iban) return '';
  const L = S.clo.lines.find((l) => l.line === line), who = S.runnerData?.me?.name || '';
  const concept = [L?.title || 'Ropa', campaign || L?.campaign].filter(Boolean).join(' ') + (who ? ` - ${who}` : '');
  return `<div class="mr-pay"><p class="mr-pay-t">${esc(p.text || 'El pago de las prendas lo tienes que hacer una vez hayas hecho el pedido, en este número de cuenta:')}</p>
    <div class="mr-pay-row"><b class="mr-iban">${esc(ibanText(p.iban))}</b><button type="button" class="btn small" data-act="mr-copy-iban" aria-label="Copiar el número de cuenta">Copiar</button></div>
    <p class="mr-pay-t mr-pay-c">En el concepto de la transferencia pon:</p>
    <div class="mr-pay-row"><b class="mr-concept">${esc(concept)}</b><button type="button" class="btn small" data-act="mr-copy-concept" data-v="${esc(concept)}" aria-label="Copiar el concepto">Copiar</button></div></div>`;
}
export function miRopaSection() {
  const c = S.clo;
  if (!c || !c.orders?.length) return '';
  const orders = ROPA_LINES.map(([l]) => c.orders.find((o) => o.line === l)).filter(Boolean);
  const byId = new Map(c.items.map((i) => [i.id, i]));
  const feeOf = (o) => feeFor(c.contract, o.line, o.lines);
  const totals = orders.map((o) => ({ o, t: orderTotals(o.lines) }));
  const due = totals.filter(({ o }) => !o.paid).reduce((n, { o, t }) => n + t.amount + feeOf(o), 0);
  const peek = `${orders.length} pedido${orders.length === 1 ? '' : 's'} · ${due ? `por pagar ${eur2(due)}` : 'todo pagado'}`;
  const order = new Map(c.items.map((i, k) => [i.id, k]));
  const sorted = (ls) => [...ls].sort((a, b) => (order.get(a.item) ?? 99) - (order.get(b.item) ?? 99) || String(a.size).localeCompare(String(b.size)));
  const row = (l, inc) => `<li><span>${l.qty} × ${esc(byId.get(l.item)?.name || 'Prenda')}${byId.get(l.item)?.info ? ` <b class="mrt-mod">${esc(byId.get(l.item).info)}</b>` : ''} <small>talla ${esc(l.size || '—')}</small></span><b>${inc ? '' : eur2(l.qty * l.unit_price)}</b></li>`;
  /** Primero lo incluido en el contrato y después lo que se paga, en dos bloques. */
  const rowsOf = (o) => {
    const inc = sorted(o.lines.filter((l) => l.included)), ext = sorted(o.lines.filter((l) => !l.included));
    const list = (ls, inc2) => `<ul class="mr-rows">${ls.map((l) => row(l, inc2)).join('')}</ul>`;
    if (!inc.length) return list(ext, false);
    return `<h4 class="mrt-sub">Incluido en tu contrato <small>${inc.reduce((n, l) => n + l.qty, 0)} prendas${feeOf(o) ? '' : ' · no se paga'}</small></h4>${list(inc, true)}
      ${ext.length ? `<h4 class="mrt-sub pay">Lo que pagas tú <small>${ext.reduce((n, l) => n + l.qty, 0)} prendas de más</small></h4>${list(ext, false)}` : ''}`;
  };
  const card = ({ o, t }) => {
    const L = c.lines.find((l) => l.line === o.line), edit = !o.paid && L?.is_open && !S.preview;
    const fee = feeOf(o), owe = fee + t.amount;
    const pay = o.paid ? `<span class="mr-pill ok">${ico('check')}Pagado</span>` : owe > 0 ? `<span class="mr-pill todo">Debes ${eur2(owe)}${fee ? ` <small>${eur2(fee)} de aportación${t.amount > 0 ? ` + ${eur2(t.amount)} de extras` : ''}</small>` : ''}</span>` : `<span class="mr-pill ok">${ico('check')}Nada que pagar</span>`;
    return `<article class="mrt-order"><h3>${ROPA_ICON[o.line]} ${esc(L?.title || 'Pedido')}${o.campaign ? ` <small>${esc(o.campaign)}</small>` : ''}</h3>
      <p class="mrt-st">${pay}</p>
      ${rowsOf(o)}
      ${ropaAmountsHtml(feeOf(o), t.amount)}
      ${!o.paid && owe > 0 ? payBox(o.line, o.campaign) : ''}
      ${o.note ? `<p class="hint">Observaciones: ${esc(o.note)}</p>` : ''}
      ${edit ? `<a class="btn ghost small mrt-go" href="${runnerHref('ropa')}/${o.line}">Cambiar el pedido ›</a>` : ''}</article>`;
  };
  return `<section class="card cal-card mrt-card" id="sec-ropa"><details class="chro-det" data-open-key="ropa"${S.open?.ropa ? ' open' : ''}>
    <summary class="mt-h">${ico('shirt')}<h2>Mi ropa</h2><small class="mt-hs peek">${esc(peek)}</small>${ico('chevd', 'mt-chev')}</summary>
    <p class="hint" data-nofold>Lo que has pedido, con tus tallas y lo que te queda por pagar, para tenerlo a mano cuando llegue la ropa.</p>
    ${totals.map(card).join('')}
  </details></section>`;
}

// ======================================================================
//  Mi ropa: pedidos de ropa de club y de equipo (corredor y dirección). Reglas en js/ropa.js
// ======================================================================
const eur2 = (n) => `${Number(n || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const ROPA_KIT = { kit_jersey: 'jersey', kit_bibs: 'bibs', kit_socks: 'socks' };
const ropaLineTitle = (line) => (ROPA_LINES.find(([k]) => k === line) || [, line])[1];

/** Datos de Mi ropa del corredor (o de la vista previa). null = falta el SQL; undefined = aún sin cargar. */
const cloCode = () => S.code || S.previewCode;
/** Lo cargado es de otra persona (cambio de corredor en el mismo móvil o en la vista previa): hay que volver a cargar. */
const cloStale = () => S.clo !== undefined && S.cloCode !== cloCode();
export async function loadClothing(force = false) {
  if (S.clo !== undefined && !force && !cloStale()) return;
  const code = cloCode();
  if (S.cloCode !== code) { S.clo = undefined; S.cloDraft = {}; }
  S.cloCode = code;
  let data; try { data = await api.runnerClothing(code); } catch { data = null; }
  if (cloCode() !== code) return;   // mientras tanto se cambió de persona
  S.clo = data;
  S.cloReview = null;
  S.cloDraft = {};
  if (S.clo) for (const [line] of ROPA_LINES) S.cloDraft[line] = ropaDraft(line);
  if (['contrato', 'ropa', 'mi'].includes(S.session?.isAdmin ? parseRoute().id : parseRoute().view)) render();
}
/** Borrador de un pedido: lo guardado o, si no hay pedido, las tallas de la ficha en lo que incluye el contrato. */
function ropaDraft(line) {
  const items = S.clo.items.filter((i) => i.line === line), order = S.clo.orders.find((o) => o.line === line);
  const d = draftFromOrder(items, order);
  if (!order && S.myKit) for (const it of items) if (d.inc[it.id] && it.kit_col) { const z = S.myKit[ROPA_KIT[it.kit_col]]; if (z && it.sizes.includes(z)) d.inc[it.id] = d.inc[it.id].map(() => z); }
  return d;
}
const ropaOrderLines = (line) => (S.clo?.orders.find((o) => o.line === line)?.lines || []);

/** Tarjeta «Vestuario» de la pestaña Contrato (enlace a la página de pedidos): cómo va cada pedido y botón para abrirlo. */
export function myClothesCard() {
  if (cloStale()) { S.clo = undefined; loadClothing(); }
  if (S.clo === undefined) return `<section class="card club-link"><h3>${ico('shirt')}Vestuario</h3><p class="hint">Cargando…</p></section>`;
  if (S.clo === null) return '';   // sin el SQL: sale el enlace al formulario de siempre (js/enlaces.js)
  const act = ROPA_LINES.map(([l]) => l).filter((l) => S.clo.lines.some((x) => x.line === l) && (S.clo.orders.some((o) => o.line === l) || S.clo.items.some((i) => i.line === l && i.active)));
  const done = act.filter((l) => S.clo.orders.some((o) => o.line === l)).length, openN = act.filter((l) => !S.clo.orders.some((o) => o.line === l) && S.clo.lines.find((x) => x.line === l)?.is_open).length;
  const peek = [done ? `${done} ${done === 1 ? 'pedido hecho' : 'pedidos hechos'}` : '', openN ? `${openN} por pedir` : ''].filter(Boolean).join(' · ') || 'pedidos cerrados';
  return `<div class="mt2"><a class="card cal-card mr-card" id="sec-vest" href="${runnerHref('ropa')}">
    <span class="mt-h">${ico('shirt')}<h2>Vestuario</h2><small class="mt-hs peek">${esc(peek)}</small><i class="mr-go" aria-hidden="true">›</i></span></a></div>`;
}

/** «Contrato › Mi ropa»: dos subpestañas, ropa de club y ropa de equipo. */
export function viewRunnerClothes() {
  const r = parseRoute(), want = S.session?.isAdmin && S.preview ? r.rest : r.id;
  const isLine = ROPA_LINES.some(([k]) => k === want), isGroup = ROPA_GROUPS.some(([g]) => g === want);
  const level = isLine && want !== 'equipo' ? 'line' : want === 'club' ? 'club' : want === 'equipo' ? 'equipo' : 'hub';
  const wrap = (inner, title = 'Vestuario') => frame(title, `${previewBanner()}${inner}`, { back: level === 'line' ? `${runnerHref('ropa')}/club` : level === 'hub' ? runnerHref('contrato') : runnerHref('ropa'), rtab: 'contrato' });
  if (S.clo === undefined || cloStale()) { S.clo = undefined; loadClothing(); return wrap('<p class="empty">Cargando…</p>'); }
  if (S.clo === null) {
    const f = ENLACES_CONTRATO.find((x) => x.ropa);
    return wrap(`<p class="card warn">El vestuario aún no está activado en la app.${f ? ` De momento, haz el pedido con el <a href="${esc(f.href)}" target="_blank" rel="noopener noreferrer">formulario de siempre ↗</a>.` : ' Avisa a la dirección del club.'}</p>`);
  }
  if (level === 'equipo') return wrap(ropaLineBody('equipo'), 'Ropa de equipo');
  if (level === 'line') { const L = S.clo.lines.find((l) => l.line === want); return wrap(`<p class="mr-you">${ropaCanEdit(want) ? 'Estás pidiendo' : 'Estás viendo'} <b>ROPA DE CLUB · ${esc((L?.title || want).replace(/^Ropa de /i, '').toUpperCase())}</b></p>${ropaLineBody(want)}`, L?.title || 'Ropa de club'); }
  if (level === 'club') return wrap(`<p class="mr-intro">¿Qué ropa de club quieres pedir?</p>${ROPA_GROUPS.find(([g]) => g === 'club')[2].filter((l) => S.clo.lines.some((x) => x.line === l)).map(ropaSubLink).join('')}`, 'Ropa de club');
  return wrap(`<p class="mr-intro">Cada pedido se hace y se envía <b>por separado</b>. Toca el que quieras hacer.</p>
    ${ROPA_GROUPS.map(([g]) => ropaAccordion(g)).join('')}`);
}

const ropaCanEdit = (line) => { const L = S.clo.lines.find((l) => l.line === line), o = S.clo.orders.find((x) => x.line === line); return !!L?.is_open && !o?.paid && !S.preview; };
/** Estado corto de un pedido: hecho (con importe), sin pedir o cerrado. */
function ropaPill(line) {
  const L = S.clo.lines.find((l) => l.line === line), o = S.clo.orders.find((x) => x.line === line);
  if (o) { const t = orderTotals(o.lines); return `<span class="mr-pill ok">${ico('check')}Pedido hecho${(t.amount || feeFor(S.clo.contract, line, o.lines)) ? ' · ' + eur2(t.amount + feeFor(S.clo.contract, line, o.lines)) : ''}${o.paid ? ' · pagado' : ''}</span>`; }
  if (!S.clo.items.some((i) => i.line === line && i.active)) return '<span class="mr-pill off">Aún sin prendas</span>';
  return L?.is_open ? '<span class="mr-pill todo">Sin pedir</span>' : '<span class="mr-pill off">Cerrado</span>';
}

/** Ropa de club o ropa de equipo, como bloque desplegable con su color. */
function ropaAccordion(group) {
  const [, title, lines] = ROPA_GROUPS.find(([g]) => g === group);
  const present = lines.filter((l) => S.clo.lines.some((x) => x.line === l));
  if (!present.length) return '';
  let sub, pill;
  if (group === 'club') {
    sub = present.map((l) => esc(ropaLineTitle(l).replace(/^Ropa de /, '').replace(/^\w/, (c) => c.toUpperCase()))).join(' · ');
    const done = present.filter((l) => S.clo.orders.some((o) => o.line === l)).length, openN = present.filter((l) => S.clo.lines.find((x) => x.line === l)?.is_open && S.clo.items.some((i) => i.line === l && i.active)).length;
    pill = done ? `<span class="mr-pill ok">${ico('check')}${done} ${done === 1 ? 'pedido hecho' : 'pedidos hechos'}</span>` : openN ? `<span class="mr-pill todo">${openN} ${openN === 1 ? 'pedido abierto' : 'pedidos abiertos'}</span>` : '<span class="mr-pill off">Cerrado</span>';
  } else {
    sub = esc(S.clo.items.filter((i) => i.line === 'equipo' && i.active).map((i) => i.name.split(' ')[0]).join(' · '));
    pill = ropaPill('equipo');
  }
  return `<a class="mr-acc mr-link ${group}" href="${runnerHref('ropa')}/${group}">
    <span class="mr-acc-h">
      <span class="mr-acc-ic" aria-hidden="true">${ROPA_ICON[group]}</span>
      <span class="mr-acc-t"><b>${esc(title)}</b><small>${sub}</small>${pill}</span>
      <span class="mr-acc-ch" aria-hidden="true">Abrir<i>›</i></span>
    </span>
  </a>`;
}
/** Dentro de ropa de club: verano, invierno o calle, cada uno desplegable. */
function ropaSubLink(line) {
  const L = S.clo.lines.find((l) => l.line === line);
  const names = S.clo.items.filter((i) => i.line === line && i.active).map((i) => i.name.split(' ')[0]);
  return `<a class="mr-sacc mr-link ${line}" href="${runnerHref('ropa')}/${line}">
    <span class="mr-sacc-h">
      <span class="mr-sacc-ic" aria-hidden="true">${ROPA_ICON[line]}</span>
      <span class="mr-acc-t"><b>${esc(L.title)}</b>${names.length ? `<small>${esc((u => u.slice(0, 6).join(' · ') + (u.length > 6 ? ' y más' : ''))([...new Set(names)]))}</small>` : ''}${ropaPill(line)}</span>
      <span class="mr-acc-ch" aria-hidden="true"><i>›</i></span>
    </span>
  </a>`;
}

/** Líneas de un pedido: primero lo incluido en el contrato y después lo que se paga (igual que en «Mi ropa» de Mi temporada). */
function ropaRowsHtml(lines, items, unit) {
  const idx = new Map(items.map((i, k) => [i.id, k])), byId = new Map(items.map((i) => [i.id, i]));
  const sorted = (ls) => [...ls].sort((a, b) => (idx.get(a.item) ?? 99) - (idx.get(b.item) ?? 99) || String(a.size).localeCompare(String(b.size)));
  const row = (l) => { const it = byId.get(l.item); return `<li><span>${l.qty} × ${esc(it?.name || 'Prenda')}${it?.line === 'equipo' && it.info ? ` <b class="mrt-mod">${esc(it.info)}</b>` : ''} <small>talla ${esc(l.size || '—')}</small></span><b>${l.included ? '' : eur2(l.qty * unit(l))}</b></li>`; };
  const inc = sorted(lines.filter((l) => l.included)), ext = sorted(lines.filter((l) => !l.included));
  const list = (ls) => `<ul class="mr-rows">${ls.map(row).join('')}</ul>`;
  if (!inc.length) return list(ext);
  return `<h4 class="mrt-sub">Incluido en tu contrato <small>${inc.reduce((n, l) => n + l.qty, 0)} prendas</small></h4>${list(inc)}${ext.length ? `<h4 class="mrt-sub pay">Lo que pagas tú <small>${ext.reduce((n, l) => n + l.qty, 0)} prendas de más</small></h4>${list(ext)}` : ''}`;
}

/** Contenido de un pedido (club o equipo). */
function ropaLineBody(line) {
  const L = S.clo.lines.find((l) => l.line === line);
  if (!L) return '<p class="empty">Este pedido no está disponible.</p>';
  const items = S.clo.items.filter((i) => i.line === line), order = S.clo.orders.find((o) => o.line === line);
  const d = S.cloDraft[line] || (S.cloDraft[line] = ropaDraft(line));
  const editable = L.is_open && !order?.paid && !S.preview;
  const head = `<section class="card mr-head"><h2>Pedido ${esc(L.campaign)}</h2>
    ${L.info ? `<p class="hint">${esc(L.info)}</p>` : ''}
    <p class="mr-state">${L.is_open ? `<span class="mr-open">Abierto${L.deadline ? ` hasta el ${esc(formatDate(L.deadline))}` : ''}</span>` : '<span class="mr-closed">Pedido cerrado</span>'}
      ${order ? `<span class="mr-ok">${ico('check')}Tu pedido está enviado${order.paid ? ' y pagado' : ''}</span>` : ''}</p>
    ${order?.paid ? '<p class="hint">Ya está pagado: si necesitas cambiar algo, díselo a la dirección.</p>' : ''}
    ${order && !order.paid && !editable && feeFor(S.clo.contract, line, order.lines) + orderTotals(order.lines).amount > 0 ? payBox(line, order.campaign) : ''}</section>`;
  let contract = '';
  if (line === 'equipo') {
    const inc = items.filter((i) => i.included > 0);
    contract = S.clo.contract
      ? `<section class="card mr-contract"><b>Tu contrato: ${esc(CONTRACT_LABEL[S.clo.contract] || S.clo.contract)}</b>
          <p>${inc.length ? `Incluye ${inc.map((i) => `${i.included} ${esc(i.name.charAt(0).toLowerCase() + i.name.slice(1))}`).join(', ')}. ${CONTRACT_FEE[S.clo.contract] ? `Va dentro de tu aportación de ${eur2(CONTRACT_FEE[S.clo.contract])} (licencia y equipaciones): solo eliges la talla. Lo que pidas de más se paga aparte.` : 'No lo pagas: solo eliges la talla.'}` : 'Tu contrato no incluye ropa: puedes pedir lo que necesites como extra.'}</p></section>`
      : '<p class="card warn">La dirección aún no ha puesto tu tipo de contrato, así que no sale la ropa incluida. De momento puedes pedir extras; si te falta algo, díselo a la dirección.</p>';
  }
  if (!editable) return `${head}${contract}${ropaReadOnly(items, order, line)}`;

  const extraBy = (id) => d.ext.map((e, i) => [e, i]).filter(([e]) => e.item === id);
  const sizeSel = (attrs, sizes, cur, opts = '') => `<select ${attrs}>${opts}${sizes.map((z) => `<option${z === cur ? ' selected' : ''}>${esc(z)}</option>`).join('')}</select>`;
  const split = line === 'equipo' && items.some((i) => i.included > 0);   // equipo: primero lo incluido y luego los extras, como en Mi ropa de Mi temporada
  const card = (it) => {
    const n = it.included || 0, ext = extraBy(it.id), nExt = ext.reduce((s, [e]) => s + e.qty, 0);
    const canExtra = it.max_extra > 0 && (line !== 'equipo' || it.price > 0);
    const price = line !== 'equipo'
      ? `<span class="mr-price">${it.old_price ? `<s>${eur2(it.old_price)}</s>` : ''}<b>${eur2(it.price)}</b>${it.old_price > it.price ? `<small class="mr-club-pays">el club pone ${eur2(it.old_price - it.price)}</small>` : ''}</span>`
      : canExtra ? `<span class="mr-price"><small>extra</small><b>${eur2(it.price)}</b></span>` : '';
    const incHtml = n ? `<div class="mr-inc">${split ? '' : `<span class="mr-lab">Incluida${n > 1 ? 's' : ''} en tu contrato</span>`}${d.inc[it.id].map((z, k) =>
      `<label class="mr-unit">${n > 1 ? `${k + 1}ª` : 'Talla'}${sizeSel(`data-mr-inc="${esc(it.id)}" data-k="${k}" aria-label="Talla de ${esc(it.name)} ${k + 1}"`, it.sizes, z,
        `<option value="__"${z === null ? ' selected' : ''}>Elige talla…</option><option value=""${z === '' ? ' selected' : ''}>No la necesito</option>`)}</label>`).join('')}</div>` : '';
    const extHtml = canExtra ? `<div class="mr-ext">${n && !split ? '<span class="mr-lab">De más (pagando)</span>' : ''}${ext.map(([e, i]) => `<div class="mr-line">
        ${sizeSel(`data-mr-ext="${i}" data-line="${line}" aria-label="Talla"`, it.sizes, e.size, `<option value=""${e.size ? '' : ' selected'}>Talla…</option>`)}
        <span class="mr-step"><button type="button" data-act="mr-qty" data-line="${line}" data-i="${i}" data-d="-1" aria-label="Una menos">−</button><b>${e.qty}</b><button type="button" data-act="mr-qty" data-line="${line}" data-i="${i}" data-d="1" aria-label="Una más"${nExt >= it.max_extra ? ' disabled' : ''}>+</button></span>
        <button type="button" class="icon-btn" data-act="mr-del" data-line="${line}" data-i="${i}" aria-label="Quitar">${ico('trash')}</button></div>`).join('')}
      ${nExt < it.max_extra ? `<button type="button" class="btn small ghost mr-add" data-act="mr-add" data-line="${line}" data-item="${esc(it.id)}">${ico('plus')}${ext.length ? 'Otra talla' : n ? 'Pedir de más' : 'Añadir'}</button>` : `<p class="muted small">Máximo ${it.max_extra} de más.</p>`}</div>` : '';
    const sub = nExt ? ext.reduce((s, [e]) => s + e.qty * it.price, 0) : 0;
    const title = `<span class="mr-ic">${ico('shirt')}</span><span class="mr-in"><b>${esc(it.name)}${line === 'equipo' && it.info ? ` ${esc(it.info)}` : ''}</b>${(line !== 'equipo' && it.info) || it.ref ? `<small>${[line !== 'equipo' ? it.info : '', it.ref ? 'Ref. ' + it.ref : ''].filter(Boolean).map(esc).join(' · ')}</small>` : ''}</span>`;
    if (split) return { inc: incHtml ? `<div class="mr-item mr-in-row"><div class="mr-ih">${title}</div>${incHtml}</div>` : '', ext: extHtml ? `<div class="mr-item mr-ex-row"><div class="mr-ih">${title}${price}</div>${extHtml}${sub ? `<p class="mr-sub">Subtotal ${eur2(sub)}</p>` : ''}</div>` : '' };
    return `<article class="card mr-item"><div class="mr-ih">${title}${price}</div>
      ${incHtml}${extHtml}${sub ? `<p class="mr-sub">Subtotal ${eur2(sub)}</p>` : ''}</article>`;
  };
  const lines = linesFromDraft(d), t = orderTotals(lines, items), byId = new Map(items.map((i) => [i.id, i]));
  const summary = `<section class="card mr-total">
    <h3>Resumen · campaña ${esc(L.campaign)}</h3>
    ${S.cloReview === line ? '<p class="card warn" role="alert">La dirección ha cambiado las condiciones. Hemos conservado las tallas disponibles. Revisa el pedido y vuelve a confirmar si estás de acuerdo.</p>' : ''}
    ${lines.length ? ropaRowsHtml(lines, items, (l) => byId.get(l.item)?.price || 0) : '<p class="muted">Aún no has elegido nada.</p>'}
    ${ropaAmountsHtml(feeFor(S.clo.contract, line, lines), t.amount)}
    ${feeFor(S.clo.contract, line, lines) + t.amount > 0 ? payBox(line, L.campaign) : ''}
    <label class="flabel-l">Observaciones <small class="muted">(opcional)</small><textarea data-mr-note="${line}" rows="2" maxlength="300" placeholder="Ej.: la M es para mi hijo…">${esc(d.note)}</textarea></label>
    <button class="btn primary block big-save" data-act="mr-save" data-line="${line}">${S.cloReview === line ? `Confirmar ${esc(L.campaign)} · ${eur2(t.amount + feeFor(S.clo.contract, line, lines))} · pedido` : order ? 'Guardar cambios' : 'Enviar pedido'} de ${esc(L.title.toLowerCase())}</button>
    ${order ? `<button class="btn danger ghost block" data-act="mr-cancel" data-line="${line}">Anular mi pedido</button>` : ''}
    <p class="hint">${L.deadline ? `Puedes cambiarlo hasta el ${esc(formatDate(L.deadline, false))}` : 'Puedes cambiarlo mientras el pedido esté abierto'} y no esté pagado.</p></section>`;
  const body = !items.length ? '<p class="empty">Todavía no hay prendas en este pedido. Cuando la dirección las ponga, saldrán aquí.</p>'
    : split ? (() => {
      const parts = items.map(card), inc = parts.map((x) => x.inc).join(''), ext = parts.map((x) => x.ext).join('');
      return `${inc ? `<section class="card mr-sec"><h3 class="mrt-sub">Incluido en tu contrato</h3>${inc}</section>` : ''}${ext ? `<section class="card mr-sec"><h3 class="mrt-sub pay">Lo que pagas tú</h3>${ext}</section>` : ''}`;
    })()
    : items.map(card).join('');
  return `${head}${contract}${body}${items.length ? summary : ''}`;
}
/** Pedido sin poder cambiarlo (cerrado, pagado o vista previa). */
function ropaReadOnly(items, order, line) {
  if (!order) {
    const L = S.clo.lines.find((l) => l.line === line);
    const msg = S.preview ? 'Este corredor no ha hecho este pedido.' : L?.is_open ? 'No has hecho este pedido.' : 'Ahora mismo está cerrado: la dirección avisará cuando se abra. Mientras, puedes ver las prendas y los precios.';
    return `<section class="card"><p class="muted" style="margin:0">${msg}</p>${items.length ? `<ul class="mr-plist">${items.filter((i) => i.active).map((i) => `<li><span>${esc(i.name)}${i.info ? `<small>${esc(i.info)}</small>` : ''}<small>Tallas: ${esc(i.sizes.join(' · '))}</small></span><b>${line === 'equipo' && i.included ? 'Incluida' : eur2(i.price)}</b></li>`).join('')}</ul>` : ''}</section>`;
  }
  const byId = new Map(items.map((i) => [i.id, i])), t = orderTotals(order.lines);
  return `<section class="card mr-total"><h3>${S.preview ? 'Su pedido' : 'Tu pedido'}</h3>${ropaRowsHtml(order.lines, items, (l) => l.unit_price)}
    ${ropaAmountsHtml(feeFor(S.clo.contract, line, order.lines), t.amount)}${order.note ? `<p class="hint">Observaciones: ${esc(order.note)}</p>` : ''}</section>`;
}

// ---------- Dirección: hoja de pedidos ----------
export async function loadClothingAdmin() {
  try { S.cloAdmin = await api.adminClothing(); } catch { S.cloAdmin = null; }
  if (['ropa', 'corredores', '', 'hoy'].includes(parseRoute().view)) render();   // Hoy también enseña lo que queda por cobrar
}
function adminRopaSheet(line, camp) {
  const c = S.cloAdmin;
  return clothingSheet({ items: c.items, orders: c.orders, orderLines: c.orderLines, runners: S.data.runners }, line, camp);
}
const ropaCamp = (line) => { const L = S.cloAdmin?.lines.find((l) => l.line === line); return (S.cloCamp && S.cloCamp[line]) || L?.campaign || ''; };

export function viewClothingAdmin() {
  const line = ROPA_LINES.some(([k]) => k === parseRoute().id) ? parseRoute().id : 'calle';
  const tabs = `<div class="years subtabs no-print">${ROPA_LINES.map(([k, l]) => `<a class="chip${k === line ? ' on' : ''}" href="#/ropa/${k}" aria-current="${k === line}">${ROPA_ICON[k]} ${k === 'equipo' ? l : l.replace(/^Ropa de /, 'Club · ').replace(/· (\w)/, (m, c) => '· ' + c.toUpperCase())}</a>`).join('')}</div>`;
  const wrap = (inner) => frame('Ropa', `${tabs}${inner}`, { back: '#/corredores' });
  if (S.cloAdmin === undefined) { loadClothingAdmin(); return wrap('<p class="empty">Cargando…</p>'); }
  if (S.cloAdmin === null) return wrap('<p class="card warn">Mi ropa aún no está activada: falta ejecutar en Supabase <code>supabase/cambios/2026-12-24-mi-ropa.sql</code> (3 trozos, uno a uno).</p>');
  const L = S.cloAdmin.lines.find((l) => l.line === line);
  if (!L) return wrap('<p class="empty">Falta esta sección en la base de datos.</p>');
  const camp = ropaCamp(line), sh = adminRopaSheet(line, camp), eq = line === 'equipo', T = sh.totals;
  const camps = [...new Set([L.campaign, ...S.cloAdmin.orders.filter((o) => o.line === line).map((o) => o.campaign)])];
  const closedByDate = L.deadline && L.deadline < todayISO();
  const status = `<section class="card mr-admin no-print"><div class="mr-ah"><div><h2>${esc(L.title)} <small>${esc(L.campaign)}</small></h2>
      <p class="mr-state">${L.is_open && !closedByDate ? `<span class="mr-open">Abierto${L.deadline ? ` hasta el ${esc(formatDate(L.deadline, false))}` : ''}</span>` : `<span class="mr-closed">Cerrado${closedByDate ? ' (pasó el plazo)' : ''}</span>`}</p></div>
      <div class="mr-acts"><button class="btn small${L.is_open ? '' : ' primary'}" data-act="ra-open" data-line="${line}">${L.is_open ? 'Cerrar pedido' : 'Abrir pedido'}</button>
      <button class="btn small" data-act="ra-line" data-line="${line}">${ico('pen')}Datos</button></div></div>
    ${camps.length > 1 ? `<label class="flabel-l mr-camp">Ver pedido de<select data-ra-camp="${line}">${camps.map((c) => `<option${c === camp ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>` : ''}</section>`;
  const pay = S.data?.settings?.clothing_pay, payCard = `<section class="card mr-admin no-print"><div class="mr-ah"><div><h3>Cuenta para pagar</h3><p class="muted small">${pay?.iban ? esc(ibanText(pay.iban)) : 'Aún no hay cuenta: los corredores no ven cómo pagar.'}</p></div><div class="mr-acts"><button class="btn small" data-act="ra-pay">${ico('pen')}${pay?.iban ? 'Cambiar' : 'Poner'}</button></div></div></section>`;
  const tiles = `<div class="mr-tiles"><div><b>${T.people}</b><span>de ${S.data.runners.length} han pedido</span></div><div><b>${T.units}</b><span>prendas${eq && T.included ? ` · ${T.included} incluidas` : ''}</span></div>
    <div><b>${eur2(T.amount)}</b><span>importe</span></div><div class="ok"><b>${eur2(T.paid)}</b><span>cobrado</span></div><div class="${T.pending ? 'bad' : ''}"><b>${eur2(T.pending)}</b><span>pendiente</span></div></div>`;
  const tools = `<div class="mr-tools no-print"><button class="btn primary" data-act="ra-pdf">${ico('printer')}PDF</button><button class="btn" data-act="ra-xlsx" data-line="${line}">${ico('download')}Excel</button></div>`;
  const rowsHtml = sh.people.map((p) => `${p.rows.map((x, i) => `<tr${i === 0 ? ' class="mr-first"' : ''}><td>${i === 0 ? `<b>${esc(p.name)}</b>` : ''}</td><td>${esc(x.name)}</td><td class="mr-ref">${esc(x.ref)}</td><td class="c">${esc(x.size)}</td><td class="n">${x.qty}</td><td class="n">${x.included ? '<small>Incluida</small>' : eur2(x.unit_price)}</td><td class="n">${eur2(x.amount)}</td></tr>`).join('')}
    ${p.fee ? `<tr class="mr-fee"><td></td><td colspan="5">Aportación del contrato <small class="muted">(licencia y equipaciones)</small></td><td class="n">${eur2(p.fee)}</td></tr>` : ''}
    <tr class="mr-subrow"><td colspan="4">Total ${esc(p.name)}${eq && p.contract ? ` <small>· ${esc(CONTRACT_LABEL[p.contract] || '')}</small>` : ''}${p.note ? `<br><small class="mr-note">Nota: ${esc(p.note)}</small>` : ''}</td><td class="n">${p.units}</td><td class="c">${p.amount ? `<button class="mr-pay${p.paid ? ' on' : ''}" data-act="ra-paid" data-id="${esc(p.order_id)}" aria-pressed="${p.paid}" title="${p.paid ? `Pagado${p.paid_on ? ' el ' + esc(formatDate(p.paid_on, false)) : ''}. Toca para desmarcar` : 'Marcar como pagado'}">${p.paid ? '✓ Pagado' : 'Pendiente'}</button>` : '<small>Nada que pagar</small>'}</td><td class="n"><b>${eur2(p.amount)}</b></td></tr>`).join('');
  const detail = sh.people.length ? `<div class="rp-scroll"><table class="rp-table mr-table"><thead><tr><th>Corredor</th><th>Prenda</th><th>Ref.</th><th class="c">Talla</th><th class="n">Uds</th><th class="n">Precio</th><th class="n">Importe</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
      <tfoot><tr class="mr-grand"><td colspan="4">TOTAL GENERAL · ${T.people} ${T.people === 1 ? 'corredor' : 'corredores'}</td><td class="n">${T.units}</td><td></td><td class="n">${eur2(T.amount)}</td></tr>
        <tr><td colspan="6">Cobrado</td><td class="n">${eur2(T.paid)}</td></tr><tr class="mr-pend"><td colspan="6">Pendiente de cobrar</td><td class="n">${eur2(T.pending)}</td></tr></tfoot></table></div>`
    : '<p class="empty">Todavía no ha pedido nadie.</p>';
  const perItem = sh.perItem.length ? `<h3 class="mr-h3">Por prenda y talla <small>(lo que hay que pedir a la tienda)</small></h3><div class="rp-scroll"><table class="rp-table mr-table mr-pi"><thead><tr><th>Prenda</th>${sh.sizes.map((z) => `<th class="c">${esc(z)}</th>`).join('')}<th class="n">Total</th>${eq ? '<th class="n">Incl.</th><th class="n">Extras</th>' : ''}<th class="n">Importe</th></tr></thead>
      <tbody>${sh.perItem.map((a) => `<tr><td><b>${esc(a.name)}</b>${a.ref ? ` <small class="mr-ref">${esc(a.ref)}</small>` : ''}</td>${sh.sizes.map((z) => `<td class="c">${a.bySize[z] || ''}</td>`).join('')}<td class="n"><b>${a.units}</b></td>${eq ? `<td class="n">${a.included}</td><td class="n">${a.extra}</td>` : ''}<td class="n">${eur2(a.amount)}</td></tr>`).join('')}</tbody>
      <tfoot><tr class="mr-grand"><td>TOTAL</td>${sh.sizes.map((z) => `<td class="c">${sh.perItem.reduce((s, a) => s + (a.bySize[z] || 0), 0) || ''}</td>`).join('')}<td class="n">${T.units}</td>${eq ? `<td class="n">${T.included}</td><td class="n">${T.units - T.included}</td>` : ''}<td class="n">${eur2(T.amount)}</td></tr></tfoot></table></div>` : '';
  const sheetHtml = `<section class="card report mr-sheet"><h2 class="mr-ptitle">${esc(L.title)} · ${esc(camp)} <small>Club Ciclista Monzón · ${esc(formatDate(todayISO(), false))}</small></h2>
    <h3 class="mr-h3">Por corredor</h3>${detail}${perItem}</section>`;
  const missing = camp === L.campaign && sh.missing.length ? `<details class="card no-print mr-missing"><summary><b>Sin pedido (${sh.missing.length})</b></summary><p>${sh.missing.map((r) => `<span class="kit-chip">${esc(r.name)}</span>`).join(' ')}</p></details>` : '';
  const items = S.cloAdmin.items.filter((i) => i.line === line).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'es'));
  const catalog = `<details class="card no-print mr-cat"${S.cloCatOpen ? ' open' : ''}><summary><b>Prendas y precios (${items.filter((i) => i.active).length})</b></summary>
    <ul class="mr-cat-l">${items.map((i) => `<li class="${i.active ? '' : 'off'}"><span><b>${esc(i.name)}</b><small>${[i.info ? esc(i.info) : '', i.ref ? 'Ref. ' + esc(i.ref) : '', eur2(i.price) + (i.old_price ? ` (antes ${eur2(i.old_price)})` : ''), esc(i.sizes.join(' · ')),
      eq ? `incluye: nuevo ${i.incl_nuevo} · renov. ${i.incl_renovacion} · sin lic. ${i.incl_sin_licencia}` : '', i.active ? '' : 'desactivada'].filter(Boolean).join(' · ')}</small></span>
      <button class="icon-btn" data-act="ra-item" data-line="${line}" data-id="${esc(i.id)}" aria-label="Cambiar ${esc(i.name)}">${ico('pen')}</button></li>`).join('')}</ul>
    <button class="btn small" data-act="ra-item" data-line="${line}">${ico('plus')}Añadir prenda</button>
    <p class="hint">Los precios nuevos valen para los pedidos que se hagan o cambien a partir de ahora. Una prenda ya pedida no se puede borrar: desactívala.</p></details>`;
  return wrap(`${status}${payCard}${tiles}${tools}${sheetHtml}${missing}${catalog}`);
}

/** Ventana con un formulario; devuelve FormData o null si se cancela. */
function askForm(title, inner, okLabel = 'Guardar', extra = '') {
  return new Promise((resolve) => {
    const dlg = document.getElementById('dialog');
    dlg.innerHTML = `<form method="dialog" class="dlg stack"><h2>${esc(title)}</h2>${inner}<div class="dlg-actions"><button value="ok" class="btn primary">${esc(okLabel)}</button>${extra}<button value="" class="btn ghost" formnovalidate>Cancelar</button></div></form>`;
    const f = dlg.querySelector('form');
    dlg.onclose = () => { const v = dlg.returnValue; resolve(v ? Object.assign(new FormData(f), { action: v }) : null); };
    dlg.returnValue = '';
    dlg.showModal();
  });
}

// El servidor comprueba la campaña y los precios en la misma transacción del pedido.
async function saveClothing(line, lines, note, message) {
  const code = S.code, catalog = S.clo, draft = S.cloDraft[line];
  return run(async () => {
    try {
      await api.runnerClothingSave(code, line, lines, note, clothingQuote(catalog, line, lines));
    } catch (e) {
      if (!/catalogo_modificado/.test(e?.message) || code !== S.code) throw e;
      const fresh = await api.runnerClothing(code);
      if (code !== S.code || !fresh) throw e;
      S.clo = fresh;
      S.cloDraft = {};
      for (const [k] of ROPA_LINES) S.cloDraft[k] = ropaDraft(k);
      if (lines.length) {
        S.cloDraft[line] = refreshClothingDraft(fresh.items.filter((i) => i.line === line), draft);
        S.cloReview = line;
      }
      render();
      throw e;
    }
    if (code !== S.code) return false;
    toast(message);
    return true;
  });
}

// Acciones (data-act) de esta pantalla: app.js las suma a su tabla.
export const actions = {
  // ---- Mi ropa (corredor) ----
  'mr-add'(el) { const d = S.cloDraft[el.dataset.line]; d.ext.push({ item: el.dataset.item, size: '', qty: 1 }); render(); },
  'mr-qty'(el) {
    const line = el.dataset.line, d = S.cloDraft[line], e = d.ext[Number(el.dataset.i)]; if (!e) return;
    const it = S.clo.items.find((i) => i.id === e.item), used = d.ext.filter((x) => x.item === e.item).reduce((t, x) => t + x.qty, 0);
    const step = Number(el.dataset.d);
    if (step > 0 && used >= (it?.max_extra ?? 10)) return;
    e.qty = Math.max(1, Math.min(20, e.qty + step)); render();
  },
  'mr-del'(el) { S.cloDraft[el.dataset.line].ext.splice(Number(el.dataset.i), 1); render(); },
  async 'mr-save'(el) {
    if (cloStale()) { await loadClothing(true); return; }
    const line = el.dataset.line, d = S.cloDraft[line], items = S.clo.items.filter((i) => i.line === line);
    const p = draftProblem(items, d); if (p) { toast(p, true); return; }
    const had = S.clo.orders.some((o) => o.line === line);
    const okd = await saveClothing(line, linesFromDraft(d), d.note.trim(), had ? 'Cambios guardados' : 'Pedido enviado. ¡Gracias!');
    if (okd) { await loadKit(); await loadClothing(true); window.scrollTo(0, 0); }
  },
  async 'mr-cancel'(el) {
    const line = el.dataset.line;
    if (!await confirmAction('Anular mi pedido', `Se borrará tu pedido de <b>${esc(ropaLineTitle(line).toLowerCase())}</b>. Podrás hacer otro mientras esté abierto.`, 'Anular pedido')) return;
    if (cloStale()) { await loadClothing(true); return; }
    const okd = await saveClothing(line, [], null, 'Pedido anulado');
    if (okd) await loadClothing(true);
  },
  // ---- Mi ropa (dirección) ----
  'ra-pdf'() { window.print(); },
  'ra-xlsx'(el) {
    const line = el.dataset.line, L = S.cloAdmin.lines.find((l) => l.line === line), camp = ropaCamp(line);
    const name = `ropa-${line}-${camp}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    download(`${name}.xlsx`, makeXlsx(sheetWorkbook(adminRopaSheet(line, camp), `${L.title} ${camp} · Club Ciclista Monzón`)), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  },
  async 'ra-paid'(el) {
    const o = S.cloAdmin.orders.find((x) => x.id === el.dataset.id); if (!o) return;
    const paid = !o.paid;
    const okd = await run(async () => { await api.setClothingPaid(o.id, paid); return true; }, paid ? 'Marcado como pagado' : 'Marcado como pendiente');
    if (okd) { o.paid = paid; o.paid_on = paid ? todayISO() : null; render(); }
  },
  async 'ra-open'(el) {
    const line = el.dataset.line, L = S.cloAdmin.lines.find((l) => l.line === line);
    if (L.is_open && !await confirmAction('Cerrar el pedido', 'Los corredores ya no podrán hacer ni cambiar pedidos. Lo puedes volver a abrir cuando quieras.', 'Cerrar pedido', 'primary')) return;
    const okd = await run(async () => { await api.saveClothingLine(line, { is_open: !L.is_open }); return true; }, L.is_open ? 'Pedido cerrado' : 'Pedido abierto');
    if (okd) await loadClothingAdmin();
  },
  async 'mr-copy-iban'() {
    const v = String(S.clo?.pay?.iban || '').replace(/\s+/g, '');
    try { await navigator.clipboard.writeText(v); toast('Número de cuenta copiado'); } catch { prompt('Copia el número de cuenta:', ibanText(v)); }
  },
  async 'mr-copy-concept'(el) {
    const v = el.dataset.v || '';
    try { await navigator.clipboard.writeText(v); toast('Concepto copiado'); } catch { prompt('Copia el concepto:', v); }
  },
  async 'ra-pay'() {
    const cur = S.data?.settings?.clothing_pay || {};
    const fd = await askForm('Cuenta para pagar la ropa', `<label class="flabel-l">Número de cuenta (IBAN)<input name="iban" maxlength="40" autocomplete="off" inputmode="text" value="${esc(ibanText(cur.iban))}" placeholder="ES00 0000 0000 0000 0000 0000"></label>
      <label class="flabel-l">Texto que verán los corredores <small class="muted">(opcional)</small><textarea name="text" rows="3" maxlength="300">${esc(cur.text || '')}</textarea></label>
      <p class="hint">Solo lo ven los corredores que han hecho un pedido con algo que pagar. No se guarda en el código de la web. Vacío = no se enseña.</p>`);
    if (!fd) return;
    const iban = String(fd.get('iban') || '').replace(/\s+/g, '').toUpperCase(), text = String(fd.get('text') || '').trim();
    if (iban && !/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return toast('El número de cuenta no parece válido.', true);
    const okd = await run(async () => { await api.saveSetting('clothing_pay', iban ? { iban, ...(text ? { text } : {}) } : {}); (S.data.settings ||= {}).clothing_pay = iban ? { iban, ...(text ? { text } : {}) } : {}; return true; }, iban ? 'Cuenta guardada' : 'Cuenta quitada');
    if (okd) render();
  },
  async 'ra-line'(el) {
    const line = el.dataset.line, L = S.cloAdmin.lines.find((l) => l.line === line);
    const fd = await askForm(`Datos: ${L.title}`, `<label class="flabel-l">Nombre<input name="title" required maxlength="80" value="${esc(L.title)}"></label>
      <label class="flabel-l">Pedido (temporada)<input name="campaign" required maxlength="40" value="${esc(L.campaign)}"></label>
      <p class="hint">Si lo cambias (por ejemplo de «2027» a «2028») empieza un pedido nuevo y vacío. Los anteriores no se borran: los podrás seguir viendo aquí.</p>
      <label class="flabel-l">Plazo para pedir <small class="muted">(opcional)</small><input type="date" name="deadline" value="${esc(L.deadline || '')}"></label>
      <label class="flabel-l">Texto para los corredores <small class="muted">(opcional)</small><textarea name="info" rows="3" maxlength="500">${esc(L.info || '')}</textarea></label>`);
    if (!fd) return;
    const patch = { title: String(fd.get('title')).trim(), campaign: String(fd.get('campaign')).trim(), deadline: fd.get('deadline') || null, info: String(fd.get('info') || '').trim() || null };
    if (!patch.title || !patch.campaign) return toast('Pon el nombre y el pedido.', true);
    if (patch.campaign !== L.campaign && !await confirmAction('Empezar un pedido nuevo', `Pasas de «${esc(L.campaign)}» a «${esc(patch.campaign)}»: los corredores verán un pedido vacío. El de «${esc(L.campaign)}» queda guardado.`, 'Sí, empezar', 'primary')) return;
    const okd = await run(async () => { await api.saveClothingLine(line, patch); return true; }, 'Guardado');
    if (okd) { if (S.cloCamp) delete S.cloCamp[line]; await loadClothingAdmin(); }
  },
  async 'ra-item'(el) {
    const line = el.dataset.line, it = el.dataset.id ? S.cloAdmin.items.find((i) => i.id === el.dataset.id) : null, eq = line === 'equipo';
    S.cloCatOpen = true;
    const v = (k, def = '') => esc(it ? (it[k] ?? def) : def);
    const num = (name, label, val, attrs = '') => `<label class="flabel-l">${label}<input type="number" name="${name}" value="${esc(val)}" ${attrs}></label>`;
    const fd = await askForm(it ? `Cambiar ${it.name}` : 'Añadir prenda', `<label class="flabel-l">Nombre<input name="name" required maxlength="80" value="${v('name')}"></label>
      <div class="grid2"><label class="flabel-l">Referencia<input name="ref" maxlength="40" value="${v('ref')}"></label>
        ${num('sort', 'Orden', it ? it.sort : S.cloAdmin.items.filter((i) => i.line === line).length + 1, 'min="0" max="999" step="1"')}</div>
      <div class="grid2">${num('price', eq ? 'Precio del extra (€)' : 'Precio (€)', it ? it.price : '', 'min="0" max="10000" step="0.01" required inputmode="decimal"')}
        ${num('old_price', 'Precio sin ayuda del club, tachado (€)', it?.old_price ?? '', 'min="0" max="10000" step="0.01" inputmode="decimal"')}</div>
      <label class="flabel-l">Detalle <small class="muted">(opcional: ajuste, temperatura…)</small><input name="info" maxlength="120" value="${v('info')}" placeholder="Regular fit · -2 a 12 ºC"></label>
      <label class="flabel-l">Tallas <small class="muted">(separadas por comas)</small><input name="sizes" required value="${esc((it?.sizes || DEFAULT_SIZES).join(', '))}"></label>
      ${eq ? `<p class="flabel">Unidades que incluye cada contrato</p><div class="grid3">${num('incl_nuevo', 'Nuevo', it?.incl_nuevo ?? 0, 'min="0" max="5" step="1"')}${num('incl_renovacion', 'Renovación', it?.incl_renovacion ?? 0, 'min="0" max="5" step="1"')}${num('incl_sin_licencia', 'Sin licencia', it?.incl_sin_licencia ?? 0, 'min="0" max="5" step="1"')}</div>
        <label class="flabel-l">La talla pasa a la ficha como<select name="kit_col"><option value="">—</option>${[['kit_jersey', 'Maillot'], ['kit_bibs', 'Culot'], ['kit_socks', 'Calcetines']].map(([k, l]) => `<option value="${k}"${it?.kit_col === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
      ${num('max_extra', eq ? 'Máximo de extras por corredor (0 = no se vende)' : 'Máximo por corredor', it?.max_extra ?? (eq ? 3 : 10), 'min="0" max="20" step="1"')}
      <label class="check"><input type="checkbox" name="active"${!it || it.active ? ' checked' : ''}> Se puede pedir</label>`, 'Guardar', it ? '<button value="del" class="btn danger ghost" formnovalidate>Borrar</button>' : '');
    if (!fd) return;
    if (fd.action === 'del') {
      if (!await confirmAction('Borrar prenda', `Se borrará <b>${esc(it.name)}</b>. Si ya está en algún pedido no se podrá: entonces desactívala.`, 'Borrar')) return;
      if (await run(async () => { await api.deleteClothingItem(it.id); return true; }, 'Prenda borrada')) await loadClothingAdmin();
      return;
    }
    const n = (k, d = 0) => { const x = fd.get(k); return x === null || x === '' ? d : Number(x); };
    const sizes = parseSizes(fd.get('sizes'));
    if (!sizes.length) return toast('Pon al menos una talla.', true);
    const row = { line, name: String(fd.get('name')).trim(), ref: String(fd.get('ref') || '').trim() || null, info: String(fd.get('info') || '').trim() || null, price: round2(n('price')), old_price: fd.get('old_price') ? round2(n('old_price')) : null,
      sizes, max_extra: Math.round(n('max_extra', 10)), sort: Math.round(n('sort')), active: fd.get('active') === 'on',
      ...(eq ? { incl_nuevo: Math.round(n('incl_nuevo')), incl_renovacion: Math.round(n('incl_renovacion')), incl_sin_licencia: Math.round(n('incl_sin_licencia')), kit_col: fd.get('kit_col') || null } : {}) };
    if (it) row.id = it.id;
    if (await run(async () => { await api.saveClothingItem(row); return true; }, 'Prenda guardada')) await loadClothingAdmin();
  },
};
