// En caso de accidente: qué hacer, a quién llamar y los documentos de cada seguro (federación). Una pantalla = un módulo.
import { S, esc, runnerHref, download, store, FED_KEY, copyText, render, frame } from '../core.js';
import { VERSION } from '../version.js';
import { FEDERACIONES, ORDEN_FEDERACIONES } from '../seguros.js';

// ---------- En caso de accidente ----------
const telHref = (t) => 'tel:' + String(t).replace(/[^\d+]/g, '');
const copyBtn = (text, msg) => `<button class="btn small ghost" data-act="copy-text" data-text="${esc(text)}" data-msg="${esc(msg)}">Copiar</button>`;
const telBtn = (t) => `<a class="btn primary big" href="${telHref(t.numero)}">📞 Llamar · ${esc(t.numero)}${t.etiqueta ? ` (${esc(t.etiqueta)})` : ''}</a>`;
const mailBtn = (c, verbo = 'Escribir a') => `<a class="btn primary big" href="mailto:${esc(c.para)}?subject=${encodeURIComponent(c.asunto || '')}">✉️ ${verbo} ${esc(c.para)}</a>
  <p class="sos-row"><span>${esc(c.para)}</span>${copyBtn(c.para, 'Correo copiado')}</p>`;
const polizaRow = (etiqueta, valor, msg = 'Número de póliza copiado') => `<p class="sos-row"><span>${esc(etiqueta)}:<br><b class="sos-num">${esc(valor)}</b></span>${copyBtn(valor, msg)}</p>`;
/** Enlaces a PDF: con `download`, un toque los descarga (en algunos móviles se abren en el visor, que también deja guardarlos). */
const pdfLinks = (list = []) => list.map((l) => `<a class="btn" href="${esc(l.href)}" download="${esc(l.href.split('/').pop())}" target="_blank" rel="noopener noreferrer">${esc(l.etiqueta)} ⬇️</a>`).join('');
/** Todos los documentos de una federación en un solo sitio, para descargarlos. */
function accidentDocs(fed) {
  const docs = [...(fed.imagen ? [{ etiqueta: '🖼️ Imagen resumen', href: fed.imagen }] : []), ...(fed.accidente.pdfs || []), ...(fed.rc.pdfs || [])];
  if (!docs.length) return '';
  return `<section class="card sos-card"><h2>📥 Documentos para descargar</h2>
    <p class="hint">Puedes guardar una copia en tu móvil.</p>
    <p class="hint" role="status" data-saved-docs>Comprobando disponibilidad sin conexión…</p>
    <div data-document-list>${pdfLinks(docs)}</div></section>`;
}

/** Imagen resumen de la federación elegida (se genera con scripts/imagenes-seguros.mjs). */
const accidentImage = (fed) => (fed.imagen ? `<section class="card sos-card sos-img"><h2>🖼️ Resumen en una imagen</h2>
  <a href="${esc(fed.imagen)}" target="_blank" rel="noopener noreferrer"><img src="${esc(fed.imagen)}" alt="Qué hacer en caso de accidente con licencia ${esc(fed.corto.toLowerCase())}: llamar a Gerosalud al 981 941 111 antes de ir al médico, enviar el parte y pedir autorización para más asistencia"></a>
  <a class="btn primary" href="${esc(fed.imagen)}" download="${esc(fed.imagen.split('/').pop())}">⬇️ Descargar la imagen</a>
  <p class="hint">Tócala para verla a tamaño completo. Guárdala en tu galería y la tendrás también sin cobertura.</p></section>` : '');

function accidentSteps(a) {
  return `${a.aviso ? `<p class="card sos-urgent">⚠️ <b>${esc(a.aviso)}</b></p>` : ''}
    ${a.pasos.map((p, i) => `<section class="card sos-card">
      <h2><span class="sos-n">${i + 1}</span> ${esc(p.titulo)}</h2>
      <p>${esc(p.texto)}</p>
      ${p.tel ? telBtn(p.tel) : ''}
      ${[].concat(p.correo || []).map((c) => mailBtn(c)).join('')}
      ${p.copia ? polizaRow(p.copia.etiqueta, p.copia.valor, p.copia.msg) : ''}
      ${pdfLinks(p.enlaces)}</section>`).join('')}
    ${a.avisoFinal ? `<p class="card warn">${esc(a.avisoFinal)}</p>` : ''}
    ${a.resumen ? `<section class="card sos-card"><h2>📋 Qué cubre el seguro (resumen)</h2>
      <ul class="bullets">${a.resumen.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <p class="hint">Es un resumen: manda siempre el texto de la póliza.</p>${pdfLinks(a.pdfs)}</section>` : ''}`;
}

function accidentRc(rc) {
  return `<section class="card sos-card">
    <h2>🛡️ Responsabilidad civil</h2>
    <p>Si el daño lo has causado tú a otra persona o a sus cosas.</p>
    ${polizaRow(`Póliza ${rc.aseguradora}`, rc.poliza)}
    ${rc.datos?.length ? `<ul class="bullets">${rc.datos.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    ${rc.antes ? `<p><b>${esc(rc.antes)}</b></p>` : ''}
    ${(rc.casos || []).map((c) => `<details class="sos-case"><summary><b>${esc(c.titulo)}</b></summary>
      <p>${esc(c.antes)}</p>
      <p class="hint"><b>Entrega junta, a la federación:</b></p>
      <ol class="bullets">${c.adjuntar.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></details>`).join('')}
    ${rc.tel ? telBtn(rc.tel) : ''}
    ${pdfLinks(rc.pdfs)}
    ${rc.correo ? mailBtn(rc.correo, 'Enviar a') : ''}
  </section>`;
}

// Leer la caché de esta versión sin crearla (su existencia indica una actualización).
export async function checkSavedDocuments(root) {
  const status = root.querySelector('[data-saved-docs]');
  if (!status) return;
  const links = [...root.querySelectorAll('[data-document-list] a[download]')];
  try {
    const found = await Promise.all(links.map((link) => caches.match(link.href, { cacheName: 'monzon-' + VERSION })));
    const n = found.filter(Boolean).length;
    status.textContent = n === links.length ? 'Todos los documentos están disponibles sin conexión en la app.'
      : `${n} de ${links.length} disponibles sin conexión. Descarga los que falten con cobertura.`;
    links.forEach((link, i) => { if (!found[i]) link.append(' · Necesita conexión'); });
  } catch {
    status.textContent = 'Para usarlos sin conexión, descárgalos antes de salir.';
  }
}

export function viewAccident() {
  const back = S.session?.isAdmin ? '#/inscripciones' : S.code ? runnerHref('mi') : '#/';
  const fed = FEDERACIONES[S.fedSeguro];
  const chips = `<p class="hint sos-pick">Mi licencia es de la federación:</p>
    <div class="modbar fedbar" role="group" aria-label="Federación de tu licencia">${ORDEN_FEDERACIONES.map((id) =>
      `<button class="chip modchip${S.fedSeguro === id ? ' on' : ''}" data-act="fed-seguro" data-f="${id}" aria-pressed="${S.fedSeguro === id}">${esc(FEDERACIONES[id].corto)}</button>`).join('')}</div>`;
  return frame('Accidente', `
    <p class="card sos-urgent">🚨 <b>Urgencia grave: llama primero al 112.</b> Lo de abajo es para comunicar el accidente al seguro de la federación.</p>
    ${chips}
    ${fed ? `${accidentImage(fed)}
      ${accidentSteps(fed.accidente)}
      ${accidentRc(fed.rc)}
      ${accidentDocs(fed)}
      <p class="hint center">Datos de la ${esc(fed.nombre)}. Si tu licencia es de otra federación, cambia arriba. Toda la información, en <a href="${esc(fed.info)}" target="_blank" rel="noopener noreferrer">${esc(fed.info.replace('https://', ''))}</a>.</p>`
      : '<p class="card">👆 <b>Elige la federación de tu licencia</b> (sale en tu carné de federado): el seguro y los pasos cambian. Se recordará en este móvil.</p>'}`, { back });
}


export const actions = {
  'fed-seguro'(el) { S.fedSeguro = el.dataset.f; store.set(FED_KEY, S.fedSeguro); render(); },
  'copy-text'(el) { copyText(el.dataset.text, el.dataset.msg || 'Copiado'); },
};
