import { $, el, recall, remember } from './dom.js';
import { G, H, W, tAt } from './state.js';
import { btn, open } from './modal.js';
import { closeHelp } from './dialogs.js';
import { PLACES } from './nearby.js';
import { terrainColor } from './minimap.js';
import { reply } from './protocol.js';
import type { LevelLine, Point } from './types.js';

/*
 * Przegląd poziomów. Spis podaje silnik (to samo co #overview), a mapki zapamiętuje interfejs:
 * tylko teren, który bohater widział.
 */
type Mark = [x: number, y: number, name: string];
interface Atlas {
  /** ostatnio używany; starsze gry wypadają */
  at: number;
  maps: Record<string, string>;
  marks: Record<string, Mark[]>;
}
const KEEP = 6;
let timer = 0,
  shop = '',
  lines: LevelLine[] | null = null;
let all: Record<string, Atlas> = {},
  game = 0;
function load() {
  all = {};
  try {
    const o = JSON.parse(recall('nh3d-maps') || '{}');
    for (const [k, a] of Object.entries<Partial<Atlas>>(o))
      if (a && typeof a.at === 'number' && a.maps && a.marks) all[k] = a as Atlas;
  } catch {}
}
function atlas() {
  if (game !== G.born) {
    // przed każdą grą od nowa, bo w międzyczasie mogła zapisywać inna karta
    if (timer) store();
    load();
    game = G.born;
  }
  return (all[G.born] ??= { at: 0, maps: {}, marks: {} });
}
/** Pary znaków: teren i długość ciągu. */
function encode() {
  let s = '',
    old = -2,
    n = 0;
  const flush = () => {
    if (n) s += String.fromCharCode(49 + old, 48 + n);
  };
  for (let i = 0; i < W * H; i++) {
    const t = tAt(i % W, Math.floor(i / W));
    if (t !== old || n === W) {
      flush();
      old = t;
      n = 0;
    }
    n++;
  }
  flush();
  return s;
}
export function decode(s: string) {
  const out: number[] = [];
  for (let i = 0; i + 1 < s.length; i += 2)
    for (let n = s.charCodeAt(i + 1) - 48; n > 0 && out.length < W * H; n--) out.push(s.charCodeAt(i) - 49);
  return out;
}
function store() {
  clearTimeout(timer);
  timer = 0;
  const keep = Object.entries(all)
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, KEEP);
  all = Object.fromEntries(keep);
  remember('nh3d-maps', JSON.stringify(all));
}
addEventListener('pagehide', () => {
  if (timer) store();
});
/** Sklep wita przy wejściu; to miejsce trafia na mapkę. */
export function greeted(s: string) {
  if (G.lvl < 0) return; // stare komunikaty po odświeżeniu strony
  const m = /(?:!\s+Welcome(?: again)? to|^You enter) .+?(?:'s|s') (.+?)(?: again)?!/.exec(s);
  if (m) shop = m[1];
}
export function resetLevels() {
  if (timer) store();
  shop = '';
  lines = null;
  game = 0;
}
/** Sklepy i inne miejsca zapamiętane na tym poziomie. */
export const marksHere = (): Mark[] => (G.born && G.lvl >= 0 ? (atlas().marks[G.lvl] ?? []) : []);
/** Wołane, gdy silnik czeka na polecenie. */
export function recordLevel() {
  if (!G.playing || !G.born || G.lvl < 0) return;
  const a = atlas(),
    s = encode();
  let news = false;
  if (shop) {
    const l = (a.marks[G.lvl] ??= []).filter(m => m[2] !== shop || Math.hypot(m[0] - G.hx, m[1] - G.hy) > 12);
    a.marks[G.lvl] = [...l, [G.hx, G.hy, shop]];
    shop = '';
    news = true;
  }
  if (a.maps[G.lvl] !== s) {
    a.maps[G.lvl] = s;
    news = true;
  }
  if (!news) return;
  a.at = Date.now();
  timer ||= setTimeout(store, 2000);
}

export function askLevels() {
  if (G.req?.kind === 'key' && G.req.cmd) reply('v');
}
export const gotLevels = (l: LevelLine[]) => {
  lines = l;
};
interface Level {
  id: number;
  name: string;
  here: boolean;
  text: string[];
}
function group(l: LevelLine[]) {
  const out: { name: string; levels: Level[] }[] = [];
  for (const i of l) {
    const s = i.s.trim();
    if (i.lvl >= 0) {
      if (!out.length) out.push({ name: '', levels: [] });
      out.at(-1)!.levels.push({
        id: i.lvl,
        name: s.replace(/ <- You .*$/, '').replace(/:(?= "|$)/, ''),
        here: / <- You are here/.test(s),
        text: [],
      });
    } else if (out.at(-1)?.levels.length && !/^\S/.test(i.s)) out.at(-1)!.levels.at(-1)!.text.push(s);
    else if (s) out.push({ name: s.replace(/:.*$/, ''), levels: [] });
  }
  // samouczek i zwykła gra to osobne światy; pokaż to, w którym jest bohater
  const tut = out.find(d => d.name === 'The Tutorial'),
    inside = !!tut?.levels.some(l => l.here);
  return out.filter(d => d.levels.length && (d === tut) === inside);
}
const SCALE = 8;
function draw(cv: HTMLCanvasElement, id: number, map: number[], marks: Mark[], hero: Point | null) {
  const c = cv.getContext('2d')!,
    found = new Map<string, string>();
  c.clearRect(0, 0, cv.width, cv.height);
  const signs: [number, number, string][] = [];
  map.forEach((t, i) => {
    if (t <= 0) return;
    const x = i % W,
      y = Math.floor(i / W);
    c.fillStyle = terrainColor(t, true);
    c.fillRect(x * SCALE, y * SCALE, SCALE, SCALE);
    const p = PLACES[t];
    if (p) {
      signs.push([x, y, p[1]]);
      found.set(p[1], id === 1 && (t === 25 || t === 29) ? 'way out of the dungeon' : p[0]);
    }
  });
  for (const [x, y, n] of marks) {
    signs.push([x, y, '$']);
    found.set('$ ' + n, n);
  }
  c.font = 'bold 17px system-ui,sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineWidth = 4;
  c.strokeStyle = '#0b0d13';
  for (const [x, y, s] of signs) {
    c.fillStyle = s === '$' ? '#ffd75e' : '#7fe0ff';
    c.strokeText(s, (x + 0.5) * SCALE, (y + 0.5) * SCALE);
    c.fillText(s, (x + 0.5) * SCALE, (y + 0.5) * SCALE);
  }
  if (hero) {
    c.fillStyle = '#fff';
    c.beginPath();
    c.arc((hero.x + 0.5) * SCALE, (hero.y + 0.5) * SCALE, SCALE * 0.7, 0, 7);
    c.fill();
    c.stroke();
    found.set('●', 'you');
  }
  return [...found].map(([s, n]) => el('span', {}, el('b', { textContent: s[0] }), ' ' + n));
}
/** Okno przeglądu, gdy silnik przysłał spis. */
export function showLevels() {
  if (!lines) return;
  const groups = group(lines),
    a = atlas();
  lines = null;
  const cv = el('canvas', { width: W * SCALE, height: H * SCALE }),
    title = el('h4'),
    key = el('p', { className: 'key' }),
    list = el('div', { className: 'items' });
  const show = (l: Level, b: HTMLElement) => {
    for (const x of list.querySelectorAll('.on')) x.classList.remove('on');
    b.classList.add('on');
    title.textContent = l.name;
    const m = a.maps[l.id];
    cv.hidden = !m;
    if (m) key.replaceChildren(...draw(cv, l.id, decode(m), a.marks[l.id] ?? [], l.here ? { x: G.hx, y: G.hy } : null));
    else key.textContent = 'No map of this level in this browser yet. It is drawn while you are there.';
  };
  let first: (() => void) | null = null;
  for (const d of groups) {
    if (d.name) list.append(el('h4', { textContent: d.name }));
    for (const l of d.levels) {
      const b = el(
        'button',
        { type: 'button' as const, className: 'it', onclick: () => show(l, b) },
        el(
          'span',
          {},
          el('b', { textContent: l.name }),
          l.here ? el('em', { textContent: 'you are here' }) : '',
          ...l.text.map(t => el('small', { textContent: t })),
        ),
      );
      list.append(b);
      if (l.here || !first) first = () => show(l, b);
    }
  }
  if (!groups.length) list.append(el('p', { textContent: 'You do not know any levels yet.' }));
  open(
    false,
    el('h3', { textContent: 'Level map' }),
    el('div', { className: 'levels' }, list, el('div', { className: 'lmap' }, title, cv, key)),
    el('div', { className: 'btns' }, btn('Close (Esc)', closeHelp, 1)),
  );
  first?.();
  list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  G.helpOpen = true;
}
const b = el('button', {
  type: 'button',
  textContent: '▤ Level map',
  title: 'Levels you know, with shops, altars and fountains (F7)',
  onclick: () => {
    b.blur();
    askLevels();
  },
});
$('go').append(b);
