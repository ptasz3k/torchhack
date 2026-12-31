// Zapisy postaci w IndexedDB oraz ich eksport i import jako jeden plik.
import * as store from './store.js';
import type { GameFile } from './store.js';
import type { PendingSave, SaveTransfer, Unsaved } from '../host.js';

const FORMAT = 'torchhack-save',
  VERSION = 1;
/** gzip z JSON-em; pliki gry w base64 */
interface SaveFile {
  format: string;
  version: number;
  name: string;
  date: string;
  files: Record<string, string>;
}
const MAX_FILES = 400,
  MAX_SIZE = 64 * 1024 * 1024;

/** Czyj to plik: save/<uid><imię> (zapisana gra) albo <uid><imię>.<nr> (poziom gry w toku). */
export function ownerOf(file: string) {
  const m = /^(?:save\/\d{1,5}([A-Za-z]{1,20})|\d{1,5}([A-Za-z]{1,20})\.\d{1,3})$/.exec(file);
  return m ? m[1] || m[2] : null;
}
/** Zapis albo poziom 0, bez którego przerwanej gry nie da się odtworzyć. */
const starts = (file: string) => ownerOf(file) !== null && (file.startsWith('save/') || file.endsWith('.0'));

/** Imiona postaci z zapisem albo przerwaną grą. */
export const heroes = async () => [...new Set((await store.names()).filter(starts).map(n => ownerOf(n)!))];

/** Blokada wspólna z silnikiem: w tym czasie w żadnej karcie nie może trwać gra. */
export const LOCK = 'nethack3d';
async function whileIdle<T>(f: () => Promise<T>): Promise<T> {
  if (!navigator.locks) return f();
  return navigator.locks.request(LOCK, { ifAvailable: true }, lock => {
    if (!lock) throw new Error('a game is open in another tab. Save it there first.');
    return f();
  });
}

function toBase64(d: Uint8Array) {
  let s = '';
  for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000));
  return btoa(s);
}
const fromBase64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

const pack = async (name: string) => packed(name, await store.all());
async function packed(name: string, list: GameFile[]) {
  const files: SaveFile['files'] = {};
  for (const [n, d] of list) if (ownerOf(n) === name) files[n] = toBase64(d);
  if (!Object.keys(files).some(starts)) throw new Error('there is no saved game for ' + name);
  const o: SaveFile = { format: FORMAT, version: VERSION, name, date: new Date().toISOString(), files };
  const gz = new Blob([JSON.stringify(o)]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Blob([await new Response(gz).arrayBuffer()], { type: 'application/octet-stream' });
}

/** Rozpakowany tekst; przerywa, gdy plik rozrasta się ponad miarę. */
async function gunzip(file: Blob) {
  const r = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader(),
    text = new TextDecoder();
  let s = '',
    size = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) return s + text.decode();
    size += value.length;
    if (size > MAX_SIZE) {
      await r.cancel();
      throw new Error('too big');
    }
    s += text.decode(value, { stream: true });
  }
}
/** Sprawdza plik od gracza, zanim cokolwiek z niego trafi do przeglądarki. */
async function parse(file: Blob): Promise<{ name: string; date: Date | null; files: GameFile[] }> {
  let o: Partial<SaveFile> | null;
  try {
    o = JSON.parse(await gunzip(file));
  } catch {
    throw new Error('it is damaged or not a TorchHack save.');
  }
  if (!o || o.format !== FORMAT) throw new Error('it is not a TorchHack save.');
  if (typeof o.version !== 'number' || o.version > VERSION)
    throw new Error('it was made by a newer version of TorchHack. Reload the page and try again.');
  const { name } = o,
    list = Object.entries(o.files ?? {}),
    date = new Date(o.date ?? '');
  const ok =
    typeof name === 'string' &&
    list.length <= MAX_FILES &&
    list.some(([n]) => starts(n)) &&
    list.every(([n, d]) => ownerOf(n) === name && typeof d === 'string');
  if (!ok) throw new Error('it is damaged.');
  try {
    return { name, date: isNaN(+date) ? null : date, files: list.map(([n, d]) => [n, fromBase64(d)]) };
  } catch {
    throw new Error('it is damaged.');
  }
}
async function unpack(file: Blob): Promise<PendingSave> {
  const { name, date, files } = await parse(file);
  return {
    name,
    date,
    exists: (await heroes()).includes(name),
    put: () =>
      whileIdle(async () => {
        const old = (await store.names()).filter(n => ownerOf(n) === name);
        await store.commit(files, old);
      }),
  };
}
/** Pliki, których silnik nie zdołał zapisać przed końcem. */
export const rescue = (name: string, files: GameFile[]): Unsaved => ({
  name,
  pack: files.some(([n]) => ownerOf(n) === name && starts(n)) ? () => packed(name, files) : null,
  retry: () =>
    whileIdle(async () => {
      store.reopen();
      // cudzych bohaterów nie rusza: mogła ich już zmienić gra w innej karcie
      const own = files.filter(([n]) => [name, null].includes(ownerOf(n))),
        now = new Set(own.map(([n]) => n));
      await store.commit(own, (await store.names()).filter(n => ownerOf(n) === name && !now.has(n)));
    }),
});
export const api: SaveTransfer = { pack, unpack };
