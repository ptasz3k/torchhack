// Pliki gry (zapisy, punkty kontrolne, wyniki) w IndexedDB: klucz = ścieżka względem /nh.
const open = () => new Promise((ok, no) => {
  const r = indexedDB.open('nethack3d', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
let db; const get = () => (db ??= open());
const read = async f => { const s = (await get()).transaction('files').objectStore('files'); return new Promise((ok, no) => { const r = f(s); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
export const names = () => read(s => s.getAllKeys());
export const load = n => read(s => s.get(n));
/** Wszystkie zmiany w jednej transakcji, więc punkt kontrolny jest cały albo wcale. */
export async function commit(put, del) {
  const t = (await get()).transaction('files', 'readwrite', { durability: 'strict' }), s = t.objectStore('files');
  for (const [n, d] of put) s.put(d, n);
  for (const n of del) s.delete(n);
  return new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); });
}
/** Imiona postaci z zapisem albo przerwaną grą. */
export const heroes = async () => [...new Set((await names()).map(n => /^(?:save\/\d+([A-Za-z]+)|\d+([A-Za-z]+)\.0)$/.exec(n)).filter(Boolean).map(m => m[1] || m[2]))];
