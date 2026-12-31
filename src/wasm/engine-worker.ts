// Silnik NetHack (WebAssembly) w osobnym wątku. Mówi tym samym językiem co server.mjs.
import createNetHack, { type NetHackModule } from '../../nethack.js';
import { LOCK, ownerOf } from './saves.js';
import * as store from './store.js';
import type { GameFile } from './store.js';
import type { Request, StartOptions } from '../types.js';

const DIR = '/nh';
let mod: NetHackModule,
  wake: (() => void) | null = null,
  req: Request | null = null,
  recovering = false,
  /** samouczka nie da się zapisać: po odświeżeniu strony zaczyna się go od nowa */
  tutorial = false,
  ended = false;
/** pliki w bazie w ostatnio zapisanej postaci */
let known = new Map<string, Uint8Array>();
/** odpowiedzi gracza; pliki należące do silnika */
const inbox: string[] = [],
  fixed = new Set<string>();
const post = (line: string) => postMessage(line);

function print(line: string) {
  if (line.startsWith('{"t":"hero"')) tutorial = line.includes('"tut":1');
  if (line.startsWith('{"t":"req"')) {
    const r: Request = JSON.parse(line);
    req = r;
    // przerwana gra (zamknięta karta): odtwórz z punktu kontrolnego bez pytania
    if (r.kind === 'yn' && /^Old game in progress/.test(r.q)) {
      recovering = true;
      inbox.push(r.id + ' 114');
      return;
    }
    if (r.kind === 'key') recovering = false;
  } else if (!line.startsWith('{')) {
    if (!line.trim()) return;
    line = JSON.stringify({ t: 'raw', s: line });
  }
  post(line);
}
/** Ścieżki wszystkich plików względem /nh. */
function* files(dir = ''): Generator<string> {
  for (const f of mod.FS.readdir(DIR + '/' + dir)) {
    if (f === '.' || f === '..') continue;
    const st = mod.FS.stat(`${DIR}/${dir}${f}`);
    if (mod.FS.isDir(st.mode)) yield* files(dir + f + '/');
    else yield dir + f;
  }
}
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
let last = Promise.resolve(true),
  failing = false;
/** Zapisuje bieżący stan plików; kolejność zachowana. Fałsz = w przeglądarce zostało to, co było. */
function persist() {
  const now = new Map<string, Uint8Array>();
  for (const n of files()) if (!fixed.has(n)) now.set(n, mod.FS.readFile(`${DIR}/${n}`));
  last = last.then(() => write(now));
  return last;
}
async function write(now: Map<string, Uint8Array>) {
  // tylko to, co się zmieniło od ostatniego udanego zapisu
  const put = [...now].filter(([n, d]) => {
      const old = known.get(n);
      return !old || !same(d, old);
    }),
    del = [...known.keys()].filter(n => !now.has(n));
  if (!put.length && !del.length) return true;
  try {
    try {
      await store.commit(put, del);
    } catch {
      // zerwane połączenie z bazą albo wyczyszczone dane: od nowa i w całości
      store.reopen();
      const have = await store.names();
      await store.commit([...now], have.filter(n => !now.has(n)));
    }
  } catch (e) {
    if (!failing) warn('Could not save the game in this browser: ' + (e as Error)?.message + '. It will try again every turn.');
    failing = true;
    return false;
  }
  known = now;
  if (failing) warn('The game is saved again.');
  failing = false;
  return true;
}
const warn = (s: string) => post(JSON.stringify({ t: 'msg', s, a: 16 }));
async function web3dRead() {
  if (req?.kind === 'key' && !tutorial) persist();
  if (!inbox.length)
    await new Promise<void>(r => {
      wake = r;
    });
  wake = null;
  return inbox.shift();
}
async function finish(why: string) {
  if (ended) return;
  ended = true;
  try {
    if (recovering && why) {
      // nieodtwarzalna gra: odłóż na bok, żeby nie blokowała imienia
      for (const n of [...files()])
        if (ownerOf(n) && !n.startsWith('save/')) {
          try {
            mod.FS.mkdir(DIR + '/broken');
          } catch {}
          mod.FS.rename(`${DIR}/${n}`, `${DIR}/broken/${n}`);
        }
    }
    // awaria w samouczku: jego plików nie da się wczytać
    if (mod && !(tutorial && why)) {
      let ok = await persist();
      for (let i = 0; i < 3 && !ok; i++) {
        await new Promise(r => setTimeout(r, 700));
        ok = await persist();
      }
      // ten wątek zaraz zniknie, a z nim jedyna aktualna kopia: oddaj ją stronie
      if (!ok) postMessage({ unsaved: [...files()].filter(n => !fixed.has(n)).map((n): GameFile => [n, mod.FS.readFile(`${DIR}/${n}`)]) });
    }
  } finally {
    post(JSON.stringify({ t: 'end', why }));
  }
}

async function run(o: StartOptions) {
  // Dwie karty nadpisywałyby sobie zapisy, więc gra tylko jedna (po odświeżeniu stara blokada zaraz znika).
  if (navigator.locks) {
    const ok = await new Promise<boolean>(r =>
      navigator.locks
        .request(LOCK, { signal: AbortSignal.timeout(3000) }, () => {
          r(true);
          return new Promise(() => {});
        })
        .catch(() => r(false)),
    );
    if (!ok) return finish('the game is already open in another tab');
  }
  const clean = (v: unknown, re: RegExp, d: string) => (typeof v === 'string' && re.test(v) ? v : d);
  const rc = typeof o.rc === 'string' ? o.rc.slice(0, 65536) : '',
    opt = [
    `name:${clean(o.name, /^[A-Za-z]{1,20}$/, 'Adventurer')}`,
    'time',
    'showexp',
    'color',
    'mouse_support',
    'number_pad:0',
    'checkpoint',
    o.tutorial === true ? 'tutorial' : '!tutorial',
    // to gracz może ustawić po swojemu
    ...(/\btips\b/.test(rc) ? [] : ['!tips']),
    ...(o.brief === true && !/\blegacy\b/.test(rc) ? ['!legacy'] : []),
  ];
  for (const k of ['role', 'race', 'gender', 'align'] as const)
    opt.push(`${k}:${clean(o[k], /^[A-Za-z]{2,12}$/, 'random')}`);
  let saved: GameFile[];
  try {
    saved = await store.all();
  } catch (e) {
    return finish('this browser does not allow saving games here (' + (e as Error)?.message + ')');
  }
  try {
    await createNetHack({
      arguments: ['-wweb3d'],
      print,
      printErr: s => console.warn(s),
      web3dRead,
      preRun: [
        m => {
          mod = m;
          m.ENV.NETHACKOPTIONS = opt.join(',');
          m.ENV.USER = 'player';
          m.ENV.HOME = DIR; // tu silnik szuka .nethackrc; później zmienne już się nie liczą
        },
      ],
      onRuntimeInitialized: () => {
        // pliki silnika już są, main() jeszcze nie ruszył
        const m = mod;
        // silnik czyta ten plik przed NETHACKOPTIONS, więc to, czego potrzebuje interfejs, wygrywa
        if (rc.trim()) {
          m.FS.writeFile(DIR + '/.nethackrc', new TextEncoder().encode(rc.replace(/\r\n?/g, '\n') + '\n'));
          fixed.add('.nethackrc');
        }
        m.FS.chdir(DIR); // libnhmain.c sam nie zmienia katalogu
        const keep = /^(record|x?logfile|livelog|paniclog)$/;
        for (const n of files()) if (!keep.test(n)) fixed.add(n);
        try {
          m.FS.mkdir(DIR + '/save');
        } catch {}
        for (const [n, d] of saved) {
          if (n.startsWith('broken/'))
            try {
              m.FS.mkdir(DIR + '/broken');
            } catch {}
          m.FS.writeFile(`${DIR}/${n}`, d);
          known.set(n, d);
        }
      },
      onExit: c => void finish(c ? `code ${c}` : ''),
      onAbort: e => void finish('engine crash: ' + e),
    });
  } catch (e) {
    const { name, message } = e as Error;
    if (name !== 'ExitStatus') {
      console.error(e);
      finish(message || String(e));
    }
  }
}
onmessage = ({ data }: MessageEvent<{ start?: StartOptions; reply?: string }>) => {
  if (data.start) {
    run(data.start);
    return;
  }
  if (typeof data.reply === 'string' && req && parseInt(data.reply, 10) === req.id) {
    req = null;
    inbox.push(data.reply);
    wake?.();
  }
};
