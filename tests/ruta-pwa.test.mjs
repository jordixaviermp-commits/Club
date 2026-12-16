import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('Roadbook: el manifest permite instalarla como app propia', () => {
  const m = JSON.parse(read('ruta/manifest.webmanifest'));
  assert.equal(m.display, 'standalone');
  assert.equal(m.scope, './');
  assert.equal(m.id, './');
  assert.equal(m.name, 'Roadbook');
  assert.equal(m.short_name, 'Roadbook');
  const sizes = m.icons.map((i) => i.sizes);
  assert.ok(sizes.includes('192x192') && sizes.includes('512x512'));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  for (const i of m.icons) assert.ok(existsSync(new URL(`ruta/${i.src}`, root)), `falta ${i.src}`);
});

test('Roadbook: la página enlaza su manifest, sus iconos y sus hojas de estilo', () => {
  const h = read('ruta/index.html');
  assert.match(h, /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.match(h, /apple-touch-icon" href="icons\/apple-touch\.png"/);
  assert.match(h, /apple-mobile-web-app-title" content="Roadbook"/);
  for (const f of ['css/tokens.css', 'css/base.css', 'css/estilo.css', 'ruta.css', 'icons/mark.svg', 'icons/apple-touch.png']) {
    assert.ok(existsSync(new URL(`ruta/${f}`, root)), `falta ruta/${f}`);
  }
});

/** Todos los archivos de texto de ruta/ salvo lo de terceros. */
function* archivos(dir = 'ruta') {
  for (const n of readdirSync(new URL(`${dir}/`, root))) {
    const p = join(dir, n);
    if (n === 'vendor' || n === 'ejemplo.gpx') continue;
    if (statSync(new URL(p, root)).isDirectory()) yield* archivos(p);
    else if (/\.(js|css|html|svg|webmanifest)$/.test(n)) yield p;
  }
}

test('Roadbook es independiente: ningún archivo sale de ruta/ ni nombra al club', () => {
  const malos = [];
  for (const f of archivos()) {
    const s = read(f);
    if (/(?:src|href|from|import)\s*[=(]?\s*['"]\.\.\//.test(s) || /url\(\s*['"]?\.\.\//.test(s)) malos.push(`${f}: sale de la carpeta (../)`);
    if (/monz[oó]n|club ciclista|cuadrilla|app del club/i.test(s)) malos.push(`${f}: nombra al club`);
  }
  assert.deepEqual(malos, []);
});

test('Roadbook: la copia de track.js es igual a la compartida con Pacing', () => {
  assert.equal(read('ruta/lib/track.js'), read('shared/track.js'));
});
