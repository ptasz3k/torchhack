// Pliki gry (zapisy, punkty kontrolne, wyniki) w IndexedDB: klucz = ścieżka względem /nh.
export type GameFile = [name: string, data: Uint8Array];

let db: Promise<IDBDatabase> | undefined;
const get = () =>
  (db ??= new Promise((ok, no) => {
    const r = indexedDB.open('nethack3d', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => {
      r.result.onclose = () => {
        db = undefined;
      };
      ok(r.result);
    };
    r.onerror = () => {
      db = undefined;
      no(r.error);
    };
  }));
/** Następna operacja otworzy bazę od nowa. */
export function reopen() {
  db?.then(
    d => d.close(),
    () => {},
  );
  db = undefined;
}
const done = <T>(r: IDBRequest<T>) =>
  new Promise<T>((ok, no) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
const files = async () => (await get()).transaction('files').objectStore('files');
export const names = async () => (await done((await files()).getAllKeys())) as string[];
export const one = async (name: string) => done<Uint8Array | undefined>((await files()).get(name));
/** Wszystkie pliki z jednej chwili. */
export async function all(): Promise<GameFile[]> {
  const s = await files();
  const [k, v] = await Promise.all([done(s.getAllKeys()), done<Uint8Array[]>(s.getAll())]);
  return k.map((n, i) => [n as string, v[i]]);
}
/** Najpierw usuwa, potem zapisuje; w jednej transakcji, więc punkt kontrolny jest cały albo wcale. */
export async function commit(put: GameFile[], del: string[]) {
  const t = (await get()).transaction('files', 'readwrite', { durability: 'strict' }),
    s = t.objectStore('files');
  for (const n of del) s.delete(n);
  for (const [n, d] of put) s.put(d, n);
  return new Promise<void>((ok, no) => {
    t.oncomplete = () => ok();
    t.onerror = t.onabort = () => no(t.error);
  });
}
