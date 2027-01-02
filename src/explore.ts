import { $, el, phone } from './dom.js';
import { G, H, W, cells, itemName, key, queue, tAt } from './state.js';
import { pass } from './pointer.js';
import { prefs } from './prefs.js';
import { reply } from './protocol.js';
import { msg, read } from './hud.js';
import { PORTAL, stairsLabel } from './nearby.js';
import { context } from './touch.js';
import type { Cell, Point } from './types.js';

/*
 * Zwiedzanie: idzie krok po kroku do najbliższego pola, z którego widać coś nowego.
 * Korzysta tylko z tego, co bohater już zna, i staje, gdy cokolwiek się wydarzy.
 */
let on = false,
  lvl = -1,
  hp = 0,
  hunger = '',
  cond = '',
  /** pole, z którego ostatnio wyszedł krok, i dokąd */
  from = '',
  to = '',
  stuck = 0,
  goal = '',
  /** zacięte drzwi albo dół: trzeba spróbować jeszcze raz */
  jammed = false,
  /** ktoś stoi na drodze, ale może się przesunąć */
  busy = false,
  /** przejście za ciasne: szukaj innego */
  tight = false,
  timer = 0,
  why = '',
  foes = new Map<string, number>();
/** Dla poziomu: pola już odwiedzone, drzwi już próbowane i przejścia, które się nie udały. */
interface Memory {
  been: Set<string>;
  doors: Set<string>;
  walls: Set<string>;
  /** drzwi, o których wiadomo, że są na klucz */
  locked: Set<string>;
  /** pola, na których bohater stał, także poza zwiedzaniem */
  stood: Set<string>;
  /** skoki: w długim marszu silnik pokazuje bohatera co kilka pól */
  leaps: [XY, XY][];
  /** ile tur bohater szukał ukrytych przejść, stojąc na danym polu */
  sought: Map<string, number>;
  last: XY | null;
}
let memory = new Map<string, Memory>();
const mem = () => {
  const k = G.born + ':' + G.lvl;
  let m = memory.get(k);
  if (!m) memory.set(k, (m = { been: new Set(), doors: new Set(), walls: new Set(), locked: new Set(), stood: new Set(), leaps: [], sought: new Map(), last: null }));
  return m;
};
export const exploring = () => on;
const near = (p: Point) => Math.max(Math.abs(p.x - G.hx), Math.abs(p.y - G.hy));
/** Wrogowie na mapie; spokojne potwory i zwierzaki nie przerywają. */
const hostile = () =>
  [...cells.values()].filter(
    c => ((c.k === 'm' && !(c.f & 1)) || c.k === 'i' || c.k === 'w') && !G.peace.has(key(c.x, c.y)),
  );
const label = (c: Cell) =>
  c.k === 'i'
    ? 'an unseen monster'
    : c.k === 'w'
      ? 'something dangerous'
      : /^[A-Z]/.test(c.n)
        ? c.n
        : (/^[aeiou]/.test(c.n) ? 'an ' : 'a ') + c.n;
const CLOSE = 5;
/** Komunikaty, które nie przerywają drogi. */
const DULL =
  /^(You (see|feel) (here|no objects)|There (is|are) |[a-zA-Z$] - |You hear |You swap places|You stop\.|The door (opens|resists)|You have a little trouble|Something is (written|engraved)|You are still in a pit|You (crawl|climb|ride) to the edge)|You see here|^(Your|The) .* (eats|devours|picks up|drops) /;
/** Zamknięte na klucz drzwi obok: klawisz kierunku; pusty = nie ma. */
export function lockedDoor() {
  const { locked } = mem();
  return STEPS.find(([dx, dy]) => (!dx || !dy) && [15, 16].includes(tAt(G.hx + dx, G.hy + dy)) && locked.has(key(G.hx + dx, G.hy + dy)))?.[2] ?? '';
}
export function overheard(s: string) {
  if (/^This door is locked/.test(s))
    for (const [dx, dy] of STEPS) if (!dx || !dy) mem().locked.add(key(G.hx + dx, G.hy + dy));
  if (/^You succeed in (unlocking|picking)|door unlocks|door.* (crashes|breaks|bursts) open|door shatters|shatters to pieces|break open the door/.test(s)) {
    // tędy da się już przejść
    mem().doors.clear();
    mem().locked.clear();
    mem().walls.clear();
  }
  if (!on) return;
  if (/^You stop\. /.test(s)) busy = true;
  if (/cannot pass that way|carrying too much to get through|too large to fit through/.test(s)) tight = true;
  else if (/^The door resists|^You are still in a pit/.test(s)) jammed = true;
  if (!why && !tight && !DULL.test(s)) why = 'said';
}
const BAD = /^(Blind|Conf|Stun|Hallu|Slime|Stone|Strngl|FoodPois|TermIll|Held|Grab|InLava|Submrg|Parlyz|Zzz|Trap)/;
const ailments = () => G.cond.filter(c => BAD.test(c)).join();

type XY = [number, number];
const STEPS: [number, number, string][] = [
  [0, -1, 'k'],
  [1, 0, 'l'],
  [0, 1, 'j'],
  [-1, 0, 'h'],
  [1, -1, 'u'],
  [1, 1, 'n'],
  [-1, 1, 'b'],
  [-1, -1, 'y'],
];
const door = (t: number) => t >= 13 && t <= 16;
/** Można tam wejść bez ryzyka: bez znanych pułapek, posągów i niewidocznych potworów. */
const safe = (x: number, y: number, crowd: boolean) => {
  const c = cells.get(key(x, y));
  return !!c && (pass(x, y) || (crowd && c.k === 'm' && G.peace.has(key(x, y)) && c.t >= 12)) && !'siw'.includes(c.k) && !(c.t >= 49 && c.t <= 70);
};
const unknown = (x: number, y: number) => x > 0 && x < W && y >= 0 && y < H && tAt(x, y) < 0;
const frontier = (x: number, y: number) => STEPS.some(([dx, dy]) => unknown(x + dx, y + dy));
/** Bohater stanął na polu i widzi, co jest obok. */
export function stand() {
  const m = mem(),
    at: XY = [G.hx, G.hy],
    d = m.last ? Math.max(Math.abs(m.last[0] - at[0]), Math.abs(m.last[1] - at[1])) : 0;
  const blind = G.cond.includes('Blind');
  if (!blind) m.stood.add(key(...at));
  if (!blind && d > 1 && d <= LEAP) m.leaps.push([m.last!, at]);
  m.last = at;
}
const LEAP = 8;
/** Pola między dwiema pozycjami z jednego marszu: najkrótsza znana droga. */
function between([ax, ay]: XY, [bx, by]: XY) {
  const prev = new Map<string, XY | null>([[key(ax, ay), null]]);
  let edge: XY[] = [[ax, ay]];
  for (let n = 0; n < LEAP && edge.length && !prev.has(key(bx, by)); n++) {
    const next: XY[] = [];
    for (const [x, y] of edge)
      for (const [dx, dy] of STEPS) {
        const k = key(x + dx, y + dy);
        if (prev.has(k) || tAt(x + dx, y + dy) < 12) continue;
        if (dx && dy && (door(tAt(x, y)) || door(tAt(x + dx, y + dy)))) continue;
        prev.set(k, [x, y]);
        next.push([x + dx, y + dy]);
      }
    edge = next;
  }
  const way: string[] = [];
  for (let p = prev.get(key(bx, by)); p; p = prev.get(key(...p))) way.push(key(...p));
  return way;
}
/** Pola, za którymi może być coś nowego: końce korytarzy, brzegi ciemnych pokoi i zamknięte drzwi. */
export function openEnds() {
  const { been, stood, doors, leaps } = mem(),
    l = new Set<string>();
  // dopiero teraz, bo teraz znane są już pola po drodze
  for (const [a, b] of leaps.splice(0)) for (const k of between(a, b)) stood.add(k);
  const was = (k: string) => been.has(k) || stood.has(k);
  for (const c of cells.values()) {
    const { x, y, t } = c,
      k = key(x, y);
    if (t === 15 || t === 16) {
      if (!doors.has(k)) l.add(k);
      continue;
    }
    if (was(k) || !safe(x, y, true) || !frontier(x, y)) continue;
    // środek znanego korytarza też ma obok nieznaną skałę, ale prowadzi dalej w obie strony
    const next = STEPS.filter(([dx, dy]) => tAt(x + dx, y + dy) >= 12);
    if (next.length < 2 || next.some(([dx, dy]) => was(key(x + dx, y + dy))) || STEPS.some(([dx, dy]) => (!dx || !dy) && (t < 22 || t > 24) && unknown(x + dx, y + dy))) l.add(k);
  }
  return l;
}
/** Ostatni klawisz wysłany grze, pole i tura przy poprzednim poleceniu. */
let sent = '',
  spot = '',
  since = 0;
export const sentKey = (p: string) => {
  sent = p;
};
/** Gra czeka na polecenie: dolicza tury szukania (s), jeśli bohater nie ruszył się z miejsca. */
export function countSearch() {
  const k = G.lvl + ':' + key(G.hx, G.hy),
    { sought } = mem(),
    at = key(G.hx, G.hy);
  if (sent === 'k115' && k === spot && G.turn > since) sought.set(at, (sought.get(at) ?? 0) + G.turn - since);
  spot = k;
  since = G.turn;
}
/** Tyle tur szukania obok wystarcza, żeby prawie na pewno znaleźć ukryte przejście. */
const ENOUGH = 15;
/** Ślepe końce korytarzy, na których bohater już stał; prawda = już tam szukał. */
export function deadEnds(ends = openEnds()) {
  const { stood, been, sought } = mem(),
    l = new Map<string, boolean>();
  for (const { x, y, t } of cells.values()) {
    const k = key(x, y);
    if (t < 22 || t > 24 || ends.has(k) || !(stood.has(k) || been.has(k))) continue;
    const next = STEPS.filter(([dx, dy]) => tAt(x + dx, y + dy) >= 12 && !(dx && dy && door(tAt(x + dx, y + dy))));
    // jedno wyjście, albo dwa stykające się pola, czyli nadal jedna strona
    const one = next.length === 1 || (next.length === 2 && Math.abs(next[0][0] - next[1][0]) + Math.abs(next[0][1] - next[1][1]) === 1);
    if (!one) continue;
    let n = 0;
    for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) n += sought.get(key(x + dx, y + dy)) ?? 0;
    l.set(k, n >= ENOUGH);
  }
  return l;
}
/** Droga do celu: pierwszy krok i cel. Zamknięte drzwi też są celem, ale tylko na wprost. */
function route(crowd = false) {
  const { been, doors, walls } = mem(),
    prev = new Map<string, XY | null>([[key(G.hx, G.hy), null]]),
    q: XY[] = [[G.hx, G.hy]];
  let hit = '';
  for (let i = 0; i < q.length; i++) {
    const [x, y] = q[i],
      here = key(x, y);
    // trzymaj się poprzedniego celu, żeby nie zawracać między dwoma równie bliskimi
    if (i && !been.has(here) && frontier(x, y)) {
      if (here === goal) {
        hit = here;
        break;
      }
      hit ||= here;
    }
    for (const [dx, dy] of STEPS) {
      const nx = x + dx,
        ny = y + dy,
        k = key(nx, ny),
        t = tAt(nx, ny),
        shut = t === 15 || t === 16;
      if (prev.has(k) || walls.has(here + '>' + k)) continue;
      if (dx && dy && (door(tAt(x, y)) || door(t))) continue;
      if (shut) {
        if (doors.has(k) || cells.get(k)?.k !== 'c') continue;
        prev.set(k, [x, y]);
        if (k === goal || !hit) hit = k;
        continue;
      }
      if (!safe(nx, ny, crowd)) continue;
      prev.set(k, [x, y]);
      q.push([nx, ny]);
    }
    if (hit && hit === goal) break;
  }
  if (!hit) return null;
  let k = hit;
  for (let p = prev.get(k); p && (p[0] !== G.hx || p[1] !== G.hy); p = prev.get(k)) k = key(...p);
  const [x, y] = k.split(',').map(Number);
  return { goal: hit, k, dir: STEPS.find(([dx, dy]) => G.hx + dx === x && G.hy + dy === y)![2] };
}
/** Znane rzeczy, które zostały na poziomie; skał, kul i łańcuchów nikt nie zbiera. */
function leftovers() {
  const l = [...cells.values()].filter(c => c.k === 'o' && c.i < 14 && near(c)).map(itemName);
  if (!l.length) return '';
  const names = [...new Set(l)],
    some = names.slice(0, 4).join(', ') + (names.length > 4 ? ' and more' : '');
  return (
    ` You left ${l.length === 1 ? 'an item' : l.length + ' items'} here: ${some}. ` +
    (phone() ? 'To fetch one, tap it under More, Nearby.' : 'To fetch one, click it in the Nearby panel (F4).')
  );
}
function finished() {
  const { doors } = mem(),
    left = [...doors].some(k => [15, 16].includes(cells.get(k)?.t ?? -1)),
    down = stairsLabel('down').known;
  // z samouczka wychodzi się portalem, a nie schodami
  if (G.tut)
    return [...cells.values()].some(c => c.t === PORTAL)
      ? 'You have seen this part of the tutorial. When you are ready for the real game, choose the portal ◎ ' +
          (phone() ? 'under More, Nearby.' : 'in the Nearby panel (F4).')
      : left
        ? 'A closed door is left. If it is locked, kick it open: ' + (phone() ? 'stand next to it and tap Kick door.' : 'stand next to it, press Ctrl+D and then the direction.')
        : 'Nothing more to explore here. Read the writing on the floor. If there is no way on, ' + (phone() ? 'tap Wait' : 'press s') + ' several times at a dead end to search for hidden doors.';
  return (
    'Nothing more to explore here that you can reach safely.' +
    (left ? ' A closed door is left: if it is locked, you can kick it open.' : '') +
    (down
      ? ' You know the stairs down.'
      : left
        ? ''
        : ' No stairs down yet: search (s) for hidden doors at dead ends and walls.') +
    leftovers()
  );
}
function count() {
  const m = new Map<string, number>();
  for (const c of hostile()) m.set(label(c), (m.get(label(c)) ?? 0) + 1);
  return m;
}
/** Powód, żeby stanąć: tekst dla gracza, pusty = stań bez słowa, null = idź dalej. */
function trouble(): string | null {
  if (G.lvl !== lvl || G.helpOpen || queue.length) return '';
  const l = hostile().sort((a, b) => near(a) - near(b)),
    close = l.find(c => near(c) <= CLOSE);
  if (close) return `You stop exploring: ${label(close)} is near.`;
  for (const [n, c] of count()) if (c > (foes.get(n) ?? 0)) return `You stop exploring: ${n} comes into view.`;
  if ((G.hpOld ?? hp) < hp || ailments() !== cond || G.hunger !== hunger) return 'You stop exploring.';
  if (why) return ''; // powód jest w dzienniku
  return null;
}
export function stopExplore(s = '') {
  if (!on) return;
  on = false;
  clearTimeout(timer);
  if (s) msg(s);
  drawExplore();
}
const ready = () => G.req?.kind === 'key' && !!G.req.cmd && !G.helpOpen && !queue.length;
export function explore() {
  if (on) return stopExplore();
  if (!prefs.explore || !ready()) return;
  read();
  if (G.low) return msg('Your health is very low. Heal or rest before you explore.');
  const sick = ailments();
  if (sick) return msg(`You cannot explore now: ${sick}.`);
  const foe = hostile()
    .sort((a, b) => near(a) - near(b))
    .find(c => near(c) <= CLOSE);
  if (foe) return msg(`You cannot explore while ${label(foe)} is near.`);
  on = true;
  G.autoTurn = true;
  lvl = G.lvl;
  hp = G.hpOld ?? 0;
  hunger = G.hunger;
  cond = sick;
  why = from = to = goal = '';
  jammed = busy = tight = false;
  stuck = 0;
  foes = count();
  drawExplore();
  step();
}
function step() {
  if (!on) return;
  if (!ready()) return stopExplore();
  const m = mem();
  m.been.add(key(G.hx, G.hy));
  // spokojny potwór zamieni się miejscami, ale tylko gdy nie ma innej drogi
  const r = route() ?? route(true);
  if (!r) return stopExplore(finished());
  goal = r.goal;
  from = key(G.hx, G.hy);
  to = r.k;
  if ([15, 16].includes(tAt(...(r.k.split(',').map(Number) as XY)))) m.doors.add(r.k);
  reply('k' + r.dir.charCodeAt(0));
}
/** Silnik czeka na polecenie albo o coś pyta. */
export function exploreNext() {
  if (!on) return;
  if (G.req?.kind !== 'key' || !G.req.cmd) return stopExplore();
  const t = trouble();
  if (t !== null) return stopExplore(t);
  const trapped = tAt(G.hx, G.hy) >= 49 && tAt(G.hx, G.hy) <= 70;
  if (from === key(G.hx, G.hy) && jammed) mem().doors.delete(to);
  else if (from === key(G.hx, G.hy)) {
    // krok się nie udał (albo tylko otworzył drzwi): następnym razem inaczej
    const [x, y] = to.split(',').map(Number);
    // wychodzenie z pułapki trwa kilka tur, a zwierzak zaraz się odsunie: to nie są zamknięte przejścia
    if (![13, 14].includes(tAt(x, y)) && !busy && !trapped) mem().walls.add(from + '>' + to);
    if (++stuck > (trapped ? 12 : 3)) return stopExplore('You stop exploring: something is in the way.');
  } else stuck = 0;
  jammed = busy = tight = false;
  hp = G.hpOld ?? hp;
  foes = count();
  timer = setTimeout(step, 60);
}
export function resetExplore() {
  stopExplore();
  memory = new Map();
}

const b = el('button', {
  type: 'button',
  onclick: () => {
    b.blur();
    explore();
  },
});
$('go').prepend(b);
export function drawExplore() {
  b.hidden = !prefs.explore;
  b.classList.toggle('on', on);
  b.textContent = on ? '■ Stop' : '➤ Explore';
  context();
  b.title = on ? 'Stop exploring (any key)' : 'Walk to the nearest unexplored place (F6). Stops when something happens.';
}
b.textContent = '➤ Explore'; // reszta po wczytaniu wszystkich modułów
