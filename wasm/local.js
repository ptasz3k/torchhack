// Wersja bez serwera: podstawia lokalny silnik pod /events, /start, /reply i /saves.
// Dzięki temu app.js jest identyczny w obu wersjach.
import * as store from './store.js';

let es = null, worker = null;
const emit = line => es?.onmessage?.({ data: line });
const session = v => { try { return v === undefined ? sessionStorage.getItem('nh3d-play') : v ? sessionStorage.setItem('nh3d-play', v) : sessionStorage.removeItem('nh3d-play'); } catch { return null; } };

function start(o) {
  if (worker) return;
  navigator.storage?.persist?.(); // prośba, by przeglądarka nie usuwała zapisów przy braku miejsca
  session(o.name);
  worker = new Worker(new URL('./engine-worker.js', import.meta.url), { type: 'module' });
  const stop = line => { worker?.terminate(); worker = null; session(''); emit(line); };
  worker.onmessage = ({ data }) => (data.startsWith('{"t":"end"') ? stop(data) : emit(data));
  worker.onerror = e => stop(JSON.stringify({ t: 'end', why: e.message || 'could not start the engine' }));
  worker.postMessage({ start: o });
}

window.EventSource = class {
  readyState = 1;
  constructor() {
    es = this;
    setTimeout(async () => { // odświeżona karta wraca do swojej gry
      emit('{"t":"hello","running":false}');
      const n = session(); if (n && (await store.heroes()).includes(n)) start({ name: n }); else session('');
    });
  }
  close() {}
};
const net = window.fetch.bind(window);
window.fetch = async (url, opt) => {
  if (url === '/start') { start(JSON.parse(opt.body)); return new Response(null, { status: 204 }); }
  if (url === '/reply') { if (/^\d+ [^\r\n]*$/.test(opt.body)) worker?.postMessage({ reply: opt.body }); return new Response(null, { status: 204 }); }
  if (url === '/saves') return Response.json(await store.heroes());
  return net(url, opt);
};
