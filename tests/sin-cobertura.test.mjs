import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { FEDERACIONES } from '../js/seguros.js';
import { VERSION } from '../js/version.js';

const scope = 'https://club.example/Club/';
const local = (url) => new URL('.' + new URL(url).pathname.replace(/^\/Club/, ''), new URL('../', import.meta.url));
const file = (url) => readFileSync(local(url), 'utf8');

async function install(broken = '') {
  const handlers = {}, saved = new Set(), removed = [];
  const cache = {
    add: async (request) => {
      const url = new URL(request.url || request, scope).href;
      if (broken && url.endsWith(broken)) throw new Error('descarga interrumpida');
      readFileSync(local(url === scope ? scope + 'index.html' : url));
      saved.add(url);
    },
    addAll: async (list) => Promise.all(list.map(cache.add)),
    match: async (url) => saved.has(url) ? url : undefined,
  };
  const ctx = {
    URL, Request, Response, location: new URL(scope),
    self: { addEventListener: (key, fn) => { handlers[key] = fn; }, registration: { scope }, skipWaiting() {}, clients: { claim() {} } },
    caches: { open: async () => cache, keys: async () => ['otra-app', 'monzon-v1', 'monzon-' + VERSION], delete: async (k) => removed.push(k) },
    fetch: async () => { throw new Error('sin conexión'); },
  };
  vm.runInNewContext(file(scope + 'sw.js'), ctx);
  const event = (type) => new Promise((resolve) => handlers[type]({ waitUntil: resolve }));
  await event('install');
  await event('activate');
  const get = (url) => {
    let result;
    handlers.fetch({ request: new Request(url), respondWith: (p) => { result = p; } });
    return result;
  };
  return { get, removed };
}

test('la primera instalación guarda el árbol de módulos y los documentos publicados del seguro', async () => {
  const { get, removed } = await install();
  assert.deepEqual(removed, ['monzon-v1']);
  const deps = new Set([scope + 'js/app.js']);
  for (const url of deps) {
    assert.equal(await get(url), url);
    for (const match of file(url).matchAll(/(?:from\s*|import\s*)['"](\.[^'"]+\.js)['"]/g)) deps.add(new URL(match[1], url).href);
  }
  assert.ok(deps.has(scope + 'js/viajes.js'));
  for (const fed of Object.values(FEDERACIONES)) {
    const links = [fed.imagen, ...[...fed.accidente.pdfs, ...fed.rc.pdfs].map(x => x.href)];
    for (const path of links) assert.equal(await get(scope + path), scope + path);
  }
  assert.equal(get(scope + 'archivo-privado'), undefined);
  assert.equal(get('https://otro.example/Club/js/app.js'), undefined);
});

test('la falta de un documento opcional no impide abrir la app ni devuelve HTML por un PDF', async () => {
  const path = FEDERACIONES.fcc.accidente.pdfs[0].href;
  const { get } = await install(path);
  assert.equal(await get(scope), scope);
  assert.equal((await get(scope + path)).type, 'error');
});
