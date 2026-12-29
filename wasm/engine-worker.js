// Silnik NetHack (WebAssembly) w osobnym wątku. Mówi tym samym językiem co server.mjs.
import createNetHack from './nethack.js';
import * as store from './store.js';

const DIR = '/nh';
let mod, wake = null, req = null, recovering = false, ended = false;
const inbox = [], known = new Map(), fixed = new Set();
const post = line => postMessage(line);

function print(line) {
  if (line.startsWith('{"t":"req"')) {
    req = JSON.parse(line);
    // przerwana gra (zamknięta karta): odtwórz z punktu kontrolnego bez pytania
    if (req.kind === 'yn' && /^Old game in progress/.test(req.q)) { recovering = true; inbox.push(req.id + ' 114'); return; }
    if (req.kind === 'key') recovering = false;
  } else if (!line.startsWith('{')) { if (!line.trim()) return; line = JSON.stringify({ t: 'raw', s: line }); }
  post(line);
}
function* files(dir = '') {
  for (const f of mod.FS.readdir(DIR + '/' + dir)) {
    if (f === '.' || f === '..') continue;
    const st = mod.FS.stat(`${DIR}/${dir}${f}`);
    if (mod.FS.isDir(st.mode)) yield* files(dir + f + '/'); else yield [dir + f, st];
  }
}
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
let queue = Promise.resolve();
function persist() { // zapisuje tylko to, co się zmieniło; kolejność zachowana
  const put = [], seen = new Set();
  for (const [n] of files()) {
    if (fixed.has(n)) continue;
    seen.add(n); const d = mod.FS.readFile(`${DIR}/${n}`), old = known.get(n);
    if (!old || !same(d, old)) { put.push([n, d]); known.set(n, d); }
  }
  const del = [...known.keys()].filter(n => !seen.has(n)); for (const n of del) known.delete(n);
  if (put.length || del.length) queue = queue.then(() => store.commit(put, del)).catch(e => post(JSON.stringify({ t: 'raw', s: 'Could not save the game in this browser: ' + e.message })));
  return queue;
}
async function web3dRead() {
  if (req?.kind === 'key') persist();
  if (!inbox.length) await new Promise(r => { wake = r; });
  wake = null; return inbox.shift();
}
async function finish(why) {
  if (ended) return; ended = true;
  try {
    if (recovering && why) { // nieodtwarzalna gra: odłóż na bok, żeby nie blokowała imienia
      for (const [n] of [...files()]) if (/^\d+[A-Za-z]+\.\d+$/.test(n)) { try { mod.FS.mkdir(DIR + '/broken'); } catch {} mod.FS.rename(`${DIR}/${n}`, `${DIR}/broken/${n}`); }
    }
    if (mod) await persist();
  } finally { post(JSON.stringify({ t: 'end', why })); }
}

async function run(o) {
  // Dwie karty nadpisywałyby sobie zapisy, więc gra tylko jedna (po odświeżeniu stara blokada zaraz znika).
  if (navigator.locks) {
    const ok = await new Promise(r => navigator.locks.request('nethack3d', { signal: AbortSignal.timeout(3000) }, () => { r(true); return new Promise(() => {}); }).catch(() => r(false)));
    if (!ok) return finish('the game is already open in another tab');
  }
  const clean = (v, re, d) => (typeof v === 'string' && re.test(v) ? v : d);
  const opt = [`name:${clean(o.name, /^[A-Za-z]{1,20}$/, 'Adventurer')}`, 'time', 'showexp', 'color', 'mouse_support', 'number_pad:0', 'checkpoint'];
  for (const k of ['role', 'race', 'gender', 'align']) opt.push(`${k}:${clean(o[k], /^[A-Za-z]{2,12}$/, 'random')}`);
  const saved = await Promise.all((await store.names()).map(async n => [n, await store.load(n)]));
  let code = 0;
  try {
    await createNetHack({
      arguments: ['-wweb3d'], print, printErr: s => console.warn(s), web3dRead,
      preRun: [m => { mod = m; m.ENV.NETHACKOPTIONS = opt.join(','); m.ENV.USER = 'player'; }],
      onRuntimeInitialized: () => { // pliki silnika już są, main() jeszcze nie ruszył
        const m = mod; m.FS.chdir(DIR); // libnhmain.c sam nie zmienia katalogu
        const keep = /^(record|x?logfile|livelog|paniclog)$/;
        for (const [n] of files()) if (!keep.test(n)) fixed.add(n);
        try { m.FS.mkdir(DIR + '/save'); } catch {}
        for (const [n, d] of saved) { if (n.startsWith('broken/')) try { m.FS.mkdir(DIR + '/broken'); } catch {} m.FS.writeFile(`${DIR}/${n}`, d); known.set(n, d); }
      },
      onExit: c => { code = c; finish(c ? `code ${c}` : ''); },
      onAbort: e => finish('engine crash: ' + e),
    });
  } catch (e) { if (e?.name !== 'ExitStatus') { console.error(e); finish(String(e?.message || e)); } }
}
onmessage = ({ data }) => {
  if (data.start) return run(data.start);
  if (typeof data.reply === 'string' && req && parseInt(data.reply, 10) === req.id) { req = null; inbox.push(data.reply); wake?.(); }
};
