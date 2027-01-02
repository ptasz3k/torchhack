import * as S from './sound.js';
import { G, cells, dirty, heard, key, queue, torches } from './state.js';
import { asksDirection, counted, modalKey, openReq } from './dialogs.js';
import { closeModal } from './modal.js';
import { clearMap, placeGlow, setCell, steps } from './terrain.js';
import { drawInv, fitLog, msg, drawPrayer, status, vitals } from './hud.js';
import { faceKey, forgetHero, heroLook, sync } from './entities.js';
import { $ } from './dom.js';
import { drawMini } from './minimap.js';
import { context } from './touch.js';
import { loadSaves, showcase } from './start.js';
import { died, disclosure, endScreen, goodbye, outcome, resetEnd, scoreLine, summary } from './end.js';
import { countSearch, exploreNext, overheard, resetExplore, stand, sentKey, stopExplore } from './explore.js';
import { gotLevels, greeted, recordLevel, resetLevels, showLevels } from './levels.js';
import { arrived, drawNearby } from './nearby.js';
import { resetLog, restoreLog, saveLog } from './logbook.js';
import { gotCorpses, prayed, trackPrayer } from './help.js';
import { gotKinds } from './beasts.js';
import { endJournal, journalKill, keepJournal, resetJournal } from './journal.js';
import { gather, overheardHero, resetHero } from './hero.js';
import { hideFloor, showFloor } from './banner.js';
import { noteDeath, noteKill, takeNotes } from './notebook.js';
import { prefs } from './prefs.js';
import { drawQuick } from './quick.js';
import { clearHint, hintMessage, hintStatus, updateHint } from './hints.js';
import { showIntro } from './intro.js';
import { sendSettings, startSettings } from './settings.js';
import { faceOpen, walked, yaws } from './camera.js';
import type { EngineMessage, Hero, Point } from './types.js';

/** Odpowiedź na bieżące pytanie silnika. */
export function reply(p: string) {
  if (!G.req) return;
  if (G.req.kind === 'yn') S.answer(G.req.q, p);
  counted(p);
  // od razu, bo ruch w ścianę nic w silniku nie zmienia i nie zużywa tury
  if ((G.req.kind === 'key' && G.req.cmd) || asksDirection()) {
    const c = /^k?(\d+)$/.exec(p);
    if (c) faceKey(+c[1]);
  }
  if (G.req.kind === 'key') sentKey(p);
  const id = G.req.id;
  G.req = null;
  closeModal();
  fetch('/reply', { method: 'POST', body: id + ' ' + p });
}
/** Klawisze (kody), kroki ("k<kod>") lub kliknięcia ("c<x> <y> 1") do wykonania po kolei. Krok nie odpowiada na pytania inne niż o kierunek. */
export function push(...a: (number | string)[]) {
  stopExplore();
  queue.push(...a);
  pump();
}
function pump() {
  const next = queue[0];
  if (!G.req || next === undefined) return;
  if (G.req.kind === 'key') {
    queue.shift();
    reply(typeof next === 'number' ? 'k' + next : next);
  } else if (asksDirection() && /^k\d+$/.test(String(next))) {
    queue.shift();
    modalKey(String.fromCharCode(+String(next).slice(1)));
  } else if ((G.req.kind === 'yn' || (G.req.kind === 'menu' && G.req.how)) && typeof next === 'number') {
    queue.shift();
    modalKey(String.fromCharCode(next));
  } else if (G.req.kind !== 'menu' || G.req.how) queue.length = 0; // przy menu do czytania akcje czekają, aż się je zamknie
}
const es = new EventSource('/events');
es.onmessage = ev => handle(JSON.parse(ev.data));
/** Komunikaty sprzed otwarcia okna gry; inaczej zniknęłyby razem ze starym dziennikiem. */
const early: string[] = [];
export function handle(o: EngineMessage) {
  switch (o.t) {
    case 'hello':
      resetAll();
      setPlaying(o.running);
      break;
    case 'init':
      G.ext = o.ext;
      gotKinds(o.mons ?? []);
      if (!G.playing) {
        const said = early.splice(0);
        resetAll();
        setPlaying(true);
        for (const s of said) msg(s, true); // np. błędy w opcjach gracza
      }
      startSettings();
      break;
    case 'g':
      if (o.k === 'w') o.n = `danger ${o.i} of 5`; // silnik podaje tylko poziom
      setCell(o);
      break;
    case 'clear':
      clearMap();
      break;
    case 'vis':
      G.vis = o.v;
      G.terrDirty = true;
      break;
    case 'hero':
      walk(o);
      if (o.lvl !== G.lvl) {
        walked(0, 0);
        arrivedOn = true;
      } else if (o.x !== G.hx || o.y !== G.hy) walked(o.x - G.hx, o.y - G.hy);
      if (G.hx !== o.x || G.hy !== o.y) G.terrDirty = true;
      if (o.lvl !== G.lvl) {
        G.lvl = o.lvl;
        G.snapCam = true;
      }
      G.depth = o.depth;
      G.born = o.born;
      G.tut = o.tut === 1;
      G.hx = o.x;
      G.hy = o.y;
      if (G.theme !== o.theme) {
        G.theme = o.theme;
        G.terrDirty = true;
      }
      stand();
      steps.push([o.x, o.y]);
      break;
    case 'peace':
      G.peace = new Set(o.a);
      break;
    case 'levels':
      gotLevels(o.items);
      break;
    case 'cur':
      G.cur = o;
      break;
    case 'corpses':
      gotCorpses(o.v);
      break;
    case 'vit':
      vitals(o);
      break;
    case 'st':
      status(o);
      hintStatus(o.v);
      break;
    case 'inv': {
      G.inv = o.i;
      drawInv();
      const hk = heroLook();
      if (hk !== G.heroKey) {
        G.heroKey = hk;
        dirty.add(key(G.hx, G.hy));
      }
      break;
    }
    case 'opt':
      G.opt = o;
      break;
    case 'dead':
      died(o.s);
      noteDeath(o.s);
      break;
    case 'exit':
      goodbye(o.s);
      break;
    case 'msg':
    case 'raw':
      if (o.t === 'raw' && scoreLine(o.s)) break;
      if (overheardHero(o.s)) break;
      if (!G.playing) early.push(o.s);
      msg(o.s, !!((o.a ?? 0) & 16));
      if (o.t === 'msg') {
        heard.push(o.s);
        prayed(o.s);
        hintMessage(o.s);
        overheard(o.s);
        noteKill(o.s);
        journalKill(o.s);
        greeted(o.s);
        S.message(o.s);
      }
      if (heard.length > 12) heard.shift();
      break;
    case 'snd':
      S.engine(o.s, o.v);
      break;
    case 'notes':
      S.notes(o.i, o.s, o.v);
      break;
    case 'ach':
      if (o.a) {
        if (!o.v) S.play('achieve', { v: 0.8, ui: 1 });
      } else if (o.w === 4) S.play('levelup', { ui: 1 });
      else if (o.w === 5) S.play('leveldown', { ui: 1 });
      break;
    case 'bell':
      S.play('bell', { v: 0.5, ui: 1 });
      break;
    case 'prevmsg':
      $('log').classList.toggle('open');
      $('log').scrollTop = 1e6;
      break;
    case 'delay':
      sync(true);
      break;
    case 'req': {
      G.active = performance.now();
      sync();
      if (o.kind === 'key' && o.cmd) countSearch();
      placeGlow();
      drawMini();
      context();
      ambience();
      G.req = o;
      const over = o.kind === 'text' && summary(o.lines);
      if (over) endJournal(outcome());
      const told = over ? 't' : disclosure(o);
      if (told) {
        reply(told); // pokaże to ekran końcowy, razem z wynikami
        break;
      }
      if (o.kind === 'yn' && o.help && !prefs.danger) {
        reply('121'); // ostrzeżenia wyłączone
        break;
      }
      if (gather(o)) break;
      if (sendSettings()) break;
      drawNearby();
      if (o.kind === 'key' && o.cmd) {
        if (arrivedOn) {
          faceOpen();
          showFloor();
        }
        arrivedOn = false;
        updateHint();
        recordLevel();
        trackPrayer();
        S.hungry(G.hunger, G.turn);
        drawPrayer();
        drawQuick();
        takeNotes();
        keepJournal();
        restoreLog();
        saveLog();
      }
      openReq();
      fitLog();
      if (o.kind === 'key' && o.cmd && !queue.length) arrived();
      pump();
      if (o.kind === 'key' && o.cmd) {
        showLevels();
        showIntro();
      }
      exploreNext();
      break;
    }
    case 'end':
      early.length = 0;
      G.req = null;
      queue.length = 0;
      stopExplore();
      sync();
      endScreen(o.why);
      break;
  }
}
es.onerror = () => {
  if (es.readyState !== 1 && G.playing) msg('Connection to the server lost, retrying…', true);
};
export function resetAll() {
  resetLog();
  vitals(null);
  gotCorpses([]);
  S.resetHunger();
  G.lvl = -1;
  forgetHero();
  clearMap();
  sync();
  $('log').textContent = '';
  G.inv = [];
  drawInv();
  G.req = null;
  G.hpOld = null;
  G.opt = null;
  G.low = false;
  G.born = 0;
  G.tut = false;
  G.hunger = '';
  G.cond = [];
  G.peace = new Set();
  resetExplore();
  resetLevels();
  resetJournal();
  resetHero();
  hideFloor();
  resetEnd();
  clearHint();
  drawNearby();
  queue.length = 0;
  closeModal();
  G.snapCam = true;
}
/** nowy poziom, jeszcze bez pytania o polecenie */
let arrivedOn = false;
let stepAt = 0;
function walk(o: Hero) {
  // kroki: silnik ich nie zgłasza
  if (G.hpOld === null || G.lvl < 0) return;
  const now = performance.now();
  if (o.lvl !== G.lvl) {
    for (let i = 0; i < 4; i++) S.play('step', { v: 0.4, wait: i * 0.16 });
    stepAt = now + 500;
    return;
  }
  const d = Math.hypot(o.x - G.hx, o.y - G.hy);
  if (!d || now - stepAt < 120) return;
  stepAt = now;
  S.play('step', { v: 0.22 });
  if (d > 2.9) S.play('step', { v: 0.18, wait: 0.17 });
}
function ambience() {
  // co słychać w pobliżu bohatera
  if (!G.playing) return S.setAmbience({});
  S.listen(G.hx, G.hy, G.yawT);
  let f = 99,
    w = 99,
    l = 99;
  const d = (c: Point) => Math.hypot(c.x - G.hx, c.y - G.hy);
  for (const c of torches) f = Math.min(f, d(c));
  for (const c of cells.values()) {
    if (c.t === 40) l = Math.min(l, d(c));
    else if (c.t === 37 || c.t === 38 || c.t === 48) w = Math.min(w, d(c));
  }
  const v = (d: number, m: number) => (d > 9 ? 0 : m / (1 + (d * d) / 9)),
    hell = G.theme === 'hell';
  S.setAmbience({
    cave: 0.55,
    rate: hell ? 0.7 : G.theme === 'astral' ? 1.25 : G.theme === 'mines' ? 0.88 : 1,
    fire: v(f, 0.8),
    water: v(w, 0.7),
    lava: v(l, 0.8),
    heart: G.low ? 0.7 : 0,
  });
}
export function setPlaying(p: boolean) {
  G.playing = p;
  if (!p) S.setAmbience({});
  $('hud').hidden = !p;
  $('start').hidden = p;
  if (p) {
    G.yaw = G.yawT = yaws.iso = yaws.walk = 0;
    $('gl').focus();
  } else {
    showcase();
    loadSaves();
  }
}
