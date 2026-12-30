// Gra bez internetu. Z siecią wszystko idzie z serwera jak dotąd (więc zawsze jest najnowsza wersja),
// a bez sieci z kompletu plików jednej wersji, pobranego przy instalacji tego skryptu.
// Wersję i listy plików wpisuje Dockerfile.
const VERSION = '__VERSION__';
const CORE = [/*CORE*/];
const MODELS = [/*MODELS*/]; // potwory: w przeglądarce zapamiętywane przy pierwszym spotkaniu, w zainstalowanej grze wszystkie
const NAME = 'torchhack-' + VERSION;
const url = f => new URL(f, registration.scope).href;
/** Pobranie na zapas: serwer nie liczy go jako wizyty ani gry (docker/nginx.conf). */
const get = f => fetch(url(f), { cache: 'no-cache', headers: { 'X-Offline': '1' } });
async function store(cache, files) {
  const left = [...files];
  const one = async () => {
    for (let f; (f = left.shift()) !== undefined; ) {
      if (await cache.match(url(f))) continue;
      const r = await get(f);
      if (!r.ok) throw new Error(f + ': ' + r.status);
      await cache.put(url(f), r);
    }
  };
  await Promise.all(Array.from({ length: 6 }, one));
}
addEventListener('install', e => {
  skipWaiting();
  e.waitUntil(
    (async () => {
      const cache = await caches.open(NAME);
      await store(cache, CORE);
      // modele zapamiętane w poprzedniej wersji; brak któregoś nie przeszkadza
      const known = [];
      for (const f of MODELS) if (await caches.match(url(f))) known.push(f);
      await store(cache, known).catch(() => {});
    })(),
  );
});
addEventListener('activate', e => {
  e.waitUntil(
    (async () => {
      for (const n of await caches.keys()) if (n.startsWith('torchhack-') && n !== NAME) await caches.delete(n);
      await clients.claim();
    })(),
  );
});
addEventListener('message', e => {
  if (e.data === 'all') e.waitUntil(caches.open(NAME).then(c => store(c, MODELS)).catch(() => {}));
});

const offline = new Set(); // karty otwarte bez sieci: cała reszta też z pamięci, żeby nie mieszać wersji
const late = ms => new Promise((_, no) => setTimeout(no, ms, new Error('timeout')));
async function page(e) {
  const saved = await caches.match(e.request, { cacheName: NAME, ignoreSearch: true });
  try {
    // przy ledwo działającej sieci nie ma na co czekać
    return await (saved ? Promise.race([fetch(e.request), late(5000)]) : fetch(e.request));
  } catch (err) {
    if (!saved) throw err;
    offline.add(e.resultingClientId);
    return saved;
  }
}
async function model(e) {
  const cache = await caches.open(NAME),
    saved = await cache.match(e.request);
  if (saved) return saved;
  const r = await fetch(e.request);
  if (r.ok) e.waitUntil(cache.put(e.request, r.clone()).catch(() => {}));
  return r;
}
async function file(e) {
  const saved = () => caches.match(e.request, { cacheName: NAME, ignoreSearch: true });
  if (offline.has(e.clientId)) {
    const r = await saved();
    if (r) return r;
  }
  try {
    return await fetch(e.request);
  } catch (err) {
    const r = await saved();
    if (r) return r;
    throw err;
  }
}
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || !u.href.startsWith(registration.scope)) return;
  e.respondWith(e.request.mode === 'navigate' ? page(e) : u.pathname.endsWith('.glb') ? model(e) : file(e));
});
