// Most między przeglądarką a silnikiem NetHack (port okien web3d). Bez zależności.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { readdirSync, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.join(ROOT, 'web');
const SRC = path.join(ROOT, 'src');
const VERSION = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8')).version;
const PLAY = path.join(ROOT, 'engine', 'playground');
const PORT = Number(process.env.PORT || 5010);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };

if (!existsSync(path.join(PLAY, 'nethack'))) {
  console.error('Brak skompilowanego silnika. Uruchom najpierw: ./build.sh');
  process.exit(1);
}

let game = null;          // { proc, snap }
const clients = new Set();
const send = (res, line) => res.write(`data: ${line}\n\n`);
const broadcast = line => { for (const c of clients) send(c, line); };

// Migawka stanu, by odświeżona karta wróciła dokładnie do tego samego miejsca.
function newSnap() { return { cells: new Map(), last: {}, msgs: [], req: null }; }
function record(s, o, line) {
  switch (o.t) {
    case 'clear': s.cells.clear(); delete s.last.vis; break;
    case 'g': s.cells.set(o.x + ',' + o.y, line); break;
    case 'msg': case 'raw': s.msgs.push(line); if (s.msgs.length > 80) s.msgs.shift(); break;
    case 'req': s.req = line; break;
    case 'init': case 'st': case 'hero': case 'vis': case 'inv': case 'peace': case 'opt': case 'cur': s.last[o.t] = line; break;
  }
}
function replay(res) {
  send(res, JSON.stringify({ t: 'hello', running: !!game }));
  if (!game) return;
  const { last, cells, msgs, req } = game.snap;
  if (last.init) send(res, last.init);
  for (const l of cells.values()) send(res, l);
  for (const m of msgs) send(res, m);
  for (const k of ['st', 'hero', 'vis', 'inv', 'peace', 'opt', 'cur']) if (last[k]) send(res, last[k]);
  if (req) send(res, req);
}

const clean = (v, re, d) => (typeof v === 'string' && re.test(v) ? v : d);
function start(o) {
  if (game) return;
  const name = clean(o.name, /^[A-Za-z]{1,20}$/, 'Adventurer');
  const opt = [`name:${name}`, 'time', 'showexp', 'color', 'mouse_support', 'number_pad:0', o.tutorial === true ? 'tutorial' : '!tutorial', '!tips', ...(o.brief === true ? ['!legacy'] : [])];
  for (const k of ['role', 'race', 'gender', 'align']) opt.push(`${k}:${clean(o[k], /^[A-Za-z]{2,12}$/, 'random')}`);
  const proc = spawn(path.join(PLAY, 'nethack'), ['-wweb3d'], {
    cwd: PLAY, env: { ...process.env, NETHACKOPTIONS: opt.join(',') }, stdio: ['pipe', 'pipe', 'pipe'],
    detached: true, // Ctrl+C w terminalu nie zabija silnika przed zapisem
  });
  const g = game = { proc, snap: newSnap() };
  proc.stdin.on('error', () => {});
  proc.stderr.on('data', d => process.stderr.write(d));
  createInterface({ input: proc.stdout }).on('line', line => {
    let msg;
    try { msg = JSON.parse(line); } catch {
      if (!line.trim()) return;
      msg = { t: 'raw', s: line }; line = JSON.stringify(msg);
    }
    record(g.snap, msg, line);
    broadcast(line);
  });
  const done = why => { if (game !== g) return; game = null; broadcast(JSON.stringify({ t: 'end', why })); };
  proc.on('error', e => done(String(e.message)));
  proc.on('close', code => done(code ? `code ${code}` : ''));
}

const saves = () => {
  try {
    return readdirSync(path.join(PLAY, 'save')).map(f => /^\d+([A-Za-z]+)(\.gz)?$/.exec(f)?.[1]).filter(Boolean);
  } catch { return []; }
};
const body = req => new Promise((ok, no) => {
  let b = ''; req.on('data', d => { b += d; if (b.length > 8192) { no(new Error('za duże')); req.destroy(); } });
  req.on('end', () => ok(b)); req.on('error', no);
});

const server = http.createServer(async (req, res) => {
  try {
    // Tylko lokalnie: chroni przed DNS rebinding i żądaniami z obcych stron.
    const okHosts = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
    const org = req.headers.origin;
    if (!okHosts.includes(req.headers.host) || (org && !okHosts.includes(org.replace('http://', '')))) {
      res.writeHead(403).end(); return;
    }
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      replay(res); clients.add(res); req.on('close', () => clients.delete(res)); return;
    }
    if (url.pathname === '/saves') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(saves())); return;
    }
    if (url.pathname === '/history') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }).end(await readFile(path.join(PLAY, 'xlogfile')).catch(() => '')); return;
    }
    if (req.method === 'POST') {
      const b = await body(req);
      if (url.pathname === '/start') start(JSON.parse(b));
      else if (url.pathname === '/reply' && game && /^\d+ [^\r\n]*$/.test(b)) {
        const r = game.snap.req && JSON.parse(game.snap.req);
        if (r && r.id === parseInt(b, 10)) { game.snap.req = null; game.proc.stdin.write(b + '\n', 'latin1'); }
      }
      res.writeHead(204).end(); return;
    }
    // /js/x.js powstaje w locie z src/x.ts: wystarczy usunąć typy
    const js = /^\/js\/([\w-]+)\.js$/.exec(url.pathname);
    const f = js ? path.join(SRC, js[1] + '.ts')
      : path.normalize(path.join(WEB, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
    if (!js && !f.startsWith(WEB + path.sep)) { res.writeHead(403).end(); return; }
    let data = await readFile(f);
    if (js) data = stripTypeScriptTypes(data.toString());
    else if (f.endsWith('.html')) data = data.toString().replace('<!--version-->', `v${VERSION} (native)`);
    res.writeHead(200, { 'Content-Type': MIME[js ? '.js' : path.extname(f)] || 'text/plain', 'Cache-Control': 'no-cache' }).end(data);
  } catch (e) {
    if (!res.headersSent) res.writeHead(e.code === 'ENOENT' ? 404 : 400);
    res.end();
  }
});
server.listen(PORT, '127.0.0.1', () => console.log(`TorchHack: http://localhost:${PORT}`));

// Zamknięcie serwera = zamknięcie stdin silnika, który wtedy zapisuje grę.
let closing = false;
function shutdown() {
  if (closing) return; closing = true;
  if (!game) process.exit(0);
  game.proc.on('close', () => process.exit(0));
  game.proc.stdin.end();
  setTimeout(() => process.exit(1), 5000);
}
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
