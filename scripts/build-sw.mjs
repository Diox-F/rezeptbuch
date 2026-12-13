// Nach `vite build`: Service Worker mit Liste aller Dateien schreiben (Precache), Version = Hash des Inhalts.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';

const DIST = new URL('../dist/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

const files = walk(DIST)
  .map((p) => relative(DIST, p).split(sep).join('/'))
  // Startbilder holt iOS selbst beim Installieren, sie müssen nicht in den Offline-Speicher
  .filter((f) => f !== 'sw.js' && !f.startsWith('splash/'))
  .sort();

const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(DIST, f)));
const version = hash.digest('hex').slice(0, 12);

const sw = `// Automatisch erzeugt von scripts/build-sw.mjs – nicht von Hand ändern.
const VERSION = ${JSON.stringify(version)};
const CACHE = 'rezeptbuch-' + VERSION;
const FILES = ${JSON.stringify(['./', ...files.map((f) => './' + f)], null, 0)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // cache: 'no-cache' – sonst liefert der HTTP-Zwischenspeicher (GitHub Pages: 10 Min.) alte Dateien
      Promise.all(FILES.map((url) => fetch(new Request(url, { cache: 'no-cache' })).then((res) => {
        if (!res.ok) throw new Error(url + ' ' + res.status);
        return cache.put(url, res);
      }))),
    ),
  );
  // Beim allerersten Mal sofort übernehmen, später erst nach Bestätigung (Hinweis in der App)
  if (!self.registration.active) self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('rezeptbuch-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // App-Hülle aus dem Speicher: startet sofort, auch offline
    event.respondWith(caches.open(CACHE).then((c) => c.match('./')).then((hit) => hit || fetch(req)));
    return;
  }
  event.respondWith(
    caches.open(CACHE).then((c) => c.match(req, { ignoreSearch: true })).then((hit) => hit || fetch(req, { cache: 'no-cache' })),
  );
});
`;
writeFileSync(join(DIST, 'sw.js'), sw);
console.log(`sw.js geschrieben: Version ${version}, ${files.length + 1} Dateien im Offline-Speicher`);
