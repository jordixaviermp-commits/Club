import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('ruta: el manifest permite instalarla como app propia', () => {
  const m = JSON.parse(read('ruta/manifest.webmanifest'));
  assert.equal(m.display, 'standalone');
  assert.equal(m.scope, './');
  assert.equal(m.id, './');
  assert.ok(m.start_url.startsWith('./'), m.start_url);
  assert.notEqual(m.short_name, 'CC Monzón'); // distinta de la app del club en la pantalla de inicio
  const sizes = m.icons.map((i) => i.sizes);
  assert.ok(sizes.includes('192x192') && sizes.includes('512x512'));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  for (const i of m.icons) assert.ok(existsSync(new URL(`ruta/${i.src}`, root)), `falta ${i.src}`);
});

test('ruta: la página enlaza el manifest y los iconos propios', () => {
  const h = read('ruta/index.html');
  assert.match(h, /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.match(h, /apple-touch-icon" href="\.\.\/icons\/ruta-apple-touch\.png"/);
  assert.match(h, /apple-mobile-web-app-title" content="Ruta"/);
  assert.ok(existsSync(new URL('icons/ruta-apple-touch.png', root)));
});

test('ruta: el manifest del club no cambia (la app del club sigue siendo otra)', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.short_name, 'CC Monzón');
  assert.equal(m.scope, './');
});
