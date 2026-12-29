// Szybki test silnika bez przeglądarki: start, kilkanaście tur, przerwanie i odtworzenie z punktu kontrolnego.
//   node wasm/test.mjs dist
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { default: createNetHack } = await import(pathToFileURL(path.resolve(process.argv[2] || 'dist', 'nethack.js')));
const DIR = '/nh', LEVEL = /^\d+Tester\.\d+$/;

/** Gra `waits` tur czekania i zwraca turę oraz pliki poziomów, jakby karta została nagle zamknięta. */
function play(files, waits) {
  return new Promise((ok, fail) => {
    let m, req, sound = false, turn = 0, left = waits, recovered = false;
    createNetHack({
      arguments: ['-wweb3d'], printErr: s => console.error(s),
      preRun: [x => { m = x; m.ENV.NETHACKOPTIONS = 'name:Tester,role:Valkyrie,race:human,gender:female,align:neutral,time,checkpoint,!safe_wait'; }],
      onRuntimeInitialized: () => { m.FS.chdir(DIR); m.FS.mkdir(DIR + '/save'); for (const [n, d] of files) m.FS.writeFile(`${DIR}/${n}`, d); },
      print: line => { if (!line.startsWith('{')) return; const o = JSON.parse(line); if (o.t === 'req') req = o; else if (o.t === 'ach') sound = true; else if (o.t === 'st') turn = Number(o.v[16]); },
      web3dRead: async () => {
        if (req.kind === 'yn' && /^Old game in progress/.test(req.q)) { recovered = true; return req.id + ' 114'; }
        if (req.kind !== 'key') return req.id + (req.kind === 'yn' ? ' 27' : ' t');
        if (!req.cmd) return req.id + ' k27';
        if (left-- > 0) return req.id + ' k115';
        ok({ turn, recovered, sound, files: m.FS.readdir(DIR).filter(n => LEVEL.test(n)).map(n => [n, m.FS.readFile(`${DIR}/${n}`)]) });
        return new Promise(() => {});
      },
      onExit: c => fail(new Error('silnik zakończył pracę, kod ' + c)), onAbort: e => fail(new Error('awaria: ' + e)),
    }).catch(fail);
  });
}
const must = (c, what) => { if (!c) throw new Error('BŁĄD: ' + what); console.log('ok  ' + what); };
setTimeout(() => { console.error('BŁĄD: przekroczony czas'); process.exit(1); }, 60000).unref();

const a = await play([], 12); must(a.turn > 5 && a.files.length >= 2, `nowa gra, tura ${a.turn}`); must(a.sound, 'silnik zgłasza dźwięki');
const b = await play(a.files, 0); must(b.recovered && b.turn === a.turn, `odtworzona po przerwaniu, tura ${b.turn}`);
const c = await play(b.files, 5); must(c.recovered && c.turn > b.turn, `gra dalej, tura ${c.turn}`);
const d = await play(c.files, 0); must(d.recovered && d.turn === c.turn, `odtworzona drugi raz, tura ${d.turn}`);
process.exit(0);
