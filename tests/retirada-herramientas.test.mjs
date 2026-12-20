import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile, readdir } from 'node:fs/promises';

const file = (path) => new URL('../' + path, import.meta.url);

test('las herramientas retiradas y sus dependencias ya no se publican', async () => {
  for (const path of ['pacing', 'ruta', 'shared/track.js', 'css/ruta-estilo.css', 'scripts/ruta-ejemplo.mjs']) {
    await assert.rejects(access(file(path)), { code: 'ENOENT' });
  }
});

test('la aplicación del club no enlaza ni ofrece las herramientas retiradas', async () => {
  const sources = ['index.html', 'sw.js', 'manifest.webmanifest'];
  for (const folder of ['js', 'css']) {
    for (const entry of await readdir(file(folder), { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !/\.(?:js|css)$/.test(entry.name)) continue;
      const path = entry.parentPath + '/' + entry.name;
      const relative = path.slice(file('').pathname.length);
      if (!relative.includes('/vendor/')) sources.push(relative);
    }
  }
  for (const path of sources) {
    const source = await readFile(file(path), 'utf8');
    assert.doesNotMatch(source, /\bpacing\b|\brutaCard\b|\brouteT\b|planificar ruta|ruta-estilo|shared\/track|(?:href\s*=\s*["']|["'`])(?:\.\.?\/)?ruta\//i, path);
  }
  const app = await readFile(file('js/app.js'), 'utf8');
  assert.match(app, /Añadir al calendario del móvil/);
  assert.match(app, /\bInscrito\b/);
});
