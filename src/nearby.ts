import { $, el } from './dom.js';
import { G, cells, itemName, key, tAt } from './state.js';
import { icon } from './icons.js';
import { btn, open } from './modal.js';
import { closeHelp } from './dialogs.js';
import { push } from './protocol.js';
import { read } from './hud.js';
import { beast } from './beasts.js';
import type { Cell, Point } from './types.js';

/** Miejsca warte pokazania: [nazwa, znak]. */
export const PLACES: Record<number, [string, string]> = {
  25: ['stairs up', '▲'],
  26: ['stairs down', '▼'],
  27: ['ladder up', '▲'],
  28: ['ladder down', '▼'],
  29: ['branch stairs up', '△'],
  30: ['branch stairs down', '▽'],
  31: ['branch ladder up', '△'],
  32: ['branch ladder down', '▽'],
  33: ['altar', '✦'],
  34: ['grave', '✝'],
  35: ['throne', '♛'],
  36: ['sink', '∪'],
  37: ['fountain', '≋'],
  65: ['magic portal', '◎'],
};
export const PORTAL = 65;
/** Schody w górę na pierwszym poziomie kończą grę. */
const wayOut = (t: number) => G.depth === 1 && (t === 25 || t === 29);
export const placeName = (t: number) => (wayOut(t) ? 'way out of the dungeon' : t === PORTAL && G.tut ? 'portal: leave the tutorial' : PLACES[t][0]);
interface Spot extends Point {
  n: string;
  d: number;
  /** kierunek w radianach od północy, zgodnie z zegarem */
  a: number;
  c: Cell;
}
const dist = (p: Point) => Math.max(Math.abs(p.x - G.hx), Math.abs(p.y - G.hy));
function scan() {
  const beings: Spot[] = [],
    items: Spot[] = [],
    places: Spot[] = [];
  for (const c of cells.values()) {
    const s = (n: string): Spot => ({ x: c.x, y: c.y, n, d: dist(c), a: Math.atan2(c.x - G.hx, G.hy - c.y), c });
    if (c.k === 'm' && !(c.f & 1)) beings.push(s(c.n + (G.peace.has(key(c.x, c.y)) ? ' (peaceful)' : '')));
    else if (c.k === 'p' && !(c.f & 1)) beings.push(s(c.n + ' (tame)'));
    else if (c.k === 'i') beings.push(s('unseen monster'));
    else if (c.k === 'w') beings.push(s(`unseen, ${c.n}`));
    else if (c.k === 'o') items.push(s(itemName(c) + (c.f & 0x80 ? ' and more' : '')));
    else if (c.k === 'b') items.push(s(c.n + ' corpse'));
    if (PLACES[c.t]) places.push(s(placeName(c.t)));
  }
  for (const l of [beings, items, places]) l.sort((a, b) => a.d - b.d);
  return { beings, items, places };
}
/** Idź na pole, jak po stuknięciu w mapę. */
export function go({ x, y }: Point) {
  if (G.req?.kind !== 'key' || !G.req.cmd) return;
  G.autoTurn = true;
  read();
  G.tapGo = true;
  push(`c${x} ${y} 1`);
}
let goal: Point | null = null;
/** Koniec drogi po przedmiot: podnieś, jeśli nic po drodze nie przerwało. */
export function arrived() {
  const g = goal;
  goal = null;
  if (g && g.x === G.hx && g.y === G.hy) push(44);
}
function look({ x, y }: Point) {
  if (G.req?.kind !== 'key' || !G.req.cmd) return;
  read();
  push(59, `c${x} ${y} 1`);
}
function row(s: Spot, kind: 'being' | 'item' | 'place', after: () => void, full: boolean) {
  const c = s.c,
    text = kind === 'being' && 'mp'.includes(c.k) ? beast(c.i) : '',
    sign =
      kind === 'item' && c.k === 'o'
        ? icon(c.i, c.n, c.c)
        : el('i', {
            className: 'sign ' + (kind === 'being' ? (c.k === 'p' ? 'pet' : G.peace.has(key(c.x, c.y)) ? 'calm' : 'foe') : ''),
            textContent: kind === 'being' ? '●' : kind === 'place' ? PLACES[c.t][1] : '✕',
          }),
    arrow = el('i', { className: 'arrow', textContent: s.d ? '↑' : '•' });
  arrow.style.setProperty('--a', s.a + 'rad');
  return el(
    'button',
    {
      className: 'it',
      type: 'button',
      title: kind === 'being' ? text || 'What is it?' : kind === 'item' ? 'Go and pick up' : 'Go there',
      onclick: () => {
        after();
        if (kind === 'being') look(s);
        else if (s.d === 1 && c.t === PORTAL) {
          // obok pułapki klik otwiera menu, a portal wybrano po to, żeby w niego wejść
          if (G.req?.kind !== 'key' || !G.req.cmd) return;
          read();
          push('ykuh.lbjn'.charCodeAt((s.y - G.hy + 1) * 3 + s.x - G.hx + 1));
        } else if (s.d) {
          go(s);
          goal = kind === 'item' ? s : null;
        }
      },
    },
    sign,
    el('span', { textContent: s.n }, ...(full && text ? [el('small', { className: 'beast', textContent: text })] : [])),
    el('small', {}, s.d ? String(s.d) : 'here', arrow),
  );
}
function lists(max: number, after: () => void, full = false) {
  const { beings, items, places } = scan(),
    out: HTMLElement[] = [];
  const part = (t: string, l: Spot[], k: 'being' | 'item' | 'place') => {
    if (!l.length) return;
    out.push(el('h4', { textContent: t }), ...l.slice(0, max).map(s => row(s, k, after, full)));
    if (l.length > max) out.push(el('p', { textContent: `and ${l.length - max} more` }));
  };
  part('Creatures', beings, 'being');
  part('Items', items, 'item');
  part('Places', places, 'place');
  return out;
}
/* przyciski schodów */
const STAIRS = { down: [26, 28], up: [25, 27] };
type Way = keyof typeof STAIRS;
const nearestStairs = (w: Way) => {
  let r: Cell | null = null;
  for (const c of cells.values()) if (STAIRS[w].includes(c.t) && !wayOut(c.t) && (!r || dist(c) < dist(r))) r = c;
  return r;
};
/** Do najbliższych znanych schodów, a gdy już się na nich stoi: w dół lub w górę. */
export function stairs(w: Way) {
  const c = nearestStairs(w);
  if (!c || G.req?.kind !== 'key' || !G.req.cmd) return;
  if (dist(c)) go(c);
  else {
    read();
    push(w === 'down' ? 62 : 60);
  }
}
export const stairsLabel = (w: Way) => {
  const t = tAt(G.hx, G.hy),
    here = STAIRS[w].includes(t) && !wayOut(t),
    known = here || !!nearestStairs(w);
  return { known, text: here ? `Go ${w}` : `Stairs ${w}` };
};
const buttons = (['down', 'up'] as const).map(w => {
  const b = el('button', {
    type: 'button',
    onclick: () => {
      b.blur();
      stairs(w);
    },
  });
  return { w, b };
});
$('go').append(...buttons.map(x => x.b));
export function drawNearby() {
  for (const { w, b } of buttons) {
    const { known, text } = stairsLabel(w);
    b.textContent = (w === 'down' ? '▼ ' : '▲ ') + text;
    b.disabled = !known;
    b.title = known ? '' : 'You have not found them yet';
  }
  const l = lists(6, () => {});
  $('near-l').replaceChildren(...(l.length ? l : [el('p', { textContent: 'Nothing of note' })]));
}
/** To samo w oknie: telefon, pad i klawisz F4. */
export function nearbyPanel() {
  const l = lists(30, closeHelp, true);
  open(
    false,
    el('h3', { textContent: 'Nearby' }),
    el('div', { className: 'items near' }, ...(l.length ? l : [el('p', { textContent: 'Nothing of note' })])),
    el(
      'div',
      { className: 'btns' },
      ...(['down', 'up'] as const)
        .filter(w => stairsLabel(w).known)
        .map(w =>
          btn(stairsLabel(w).text, () => {
            closeHelp();
            stairs(w);
          }),
        ),
      btn('Close (Esc)', closeHelp, 1),
    ),
  );
  G.helpOpen = true;
}
$('near-t').onclick = () => {
  const m = $('near').classList.toggle('min');
  $('near-t').textContent = m ? '+' : '–';
};
