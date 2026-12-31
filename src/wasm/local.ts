// Wersja bez serwera: podstawia lokalny silnik pod /events, /start, /reply i /saves.
// Dzięki temu reszta interfejsu jest identyczna w obu wersjach.
import { RC, host } from '../host.js';
import { api, heroes, rescue } from './saves.js';
import { keepOffline } from './offline.js';
import { one } from './store.js';
import type { StartOptions } from '../types.js';

type Listener = (e: { data: string }) => void;
let es: { onmessage: Listener | null } | null = null,
  worker: Worker | null = null;
host.saves = api;
const emit = (line: string) => es?.onmessage?.({ data: line });
/** Imię postaci grającej w tej karcie; pusty tekst = nikt. */
const session = (v?: string) => {
  try {
    return v === undefined
      ? sessionStorage.getItem('nh3d-play')
      : v
        ? sessionStorage.setItem('nh3d-play', v)
        : sessionStorage.removeItem('nh3d-play');
  } catch {
    return null;
  }
};

function start(o: StartOptions) {
  if (worker) return;
  navigator.storage?.persist?.(); // prośba, by przeglądarka nie usuwała zapisów przy braku miejsca
  session(o.name);
  host.unsaved = null;
  worker = new Worker(new URL('./engine-worker.js', import.meta.url), { type: 'module' });
  const stop = (line: string) => {
    worker?.terminate();
    worker = null;
    session('');
    emit(line);
  };
  worker.onmessage = ({ data }) => {
    if (typeof data !== 'string') host.unsaved = rescue(o.name, data.unsaved);
    else if (data.startsWith('{"t":"end"')) stop(data);
    else emit(data);
  };
  worker.onerror = e => stop(JSON.stringify({ t: 'end', why: e.message || 'could not start the engine' }));
  let rc = '';
  try {
    rc = localStorage.getItem(RC) ?? '';
  } catch {}
  worker.postMessage({ start: { ...o, rc } });
  setTimeout(keepOffline, 15000); // najpierw niech wczyta się to, co potrzebne do gry
}

class LocalEvents {
  readyState = 1;
  onmessage: Listener | null = null;
  constructor() {
    es = this;
    setTimeout(async () => {
      // odświeżona karta wraca do swojej gry
      emit('{"t":"hello","running":false}');
      const n = session();
      if (n && (await heroes()).includes(n)) start({ name: n });
      else session('');
    });
  }
  close() {}
}
const net = window.fetch.bind(window);
const localFetch: typeof fetch = async (url, opt) => {
  const body = typeof opt?.body === 'string' ? opt.body : '';
  if (url === '/start') {
    start(JSON.parse(body));
    return new Response(null, { status: 204 });
  }
  if (url === '/reply') {
    if (/^\d+ [^\r\n]*$/.test(body)) worker?.postMessage({ reply: body });
    return new Response(null, { status: 204 });
  }
  if (url === '/saves') return Response.json(await heroes());
  if (url === '/history') return new Response(((await one('xlogfile')) ?? '') as BodyInit);
  return net(url, opt);
};
Object.assign(window, { EventSource: LocalEvents, fetch: localFetch });
