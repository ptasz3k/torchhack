import { $, phone, recall, remember } from './dom.js';
import { G, tAt } from './state.js';
import { prefs } from './prefs.js';

/* Podpowiedzi dla początkujących: jedna naraz, każda najwyżej kilka razy. */
interface Hint {
  id: string;
  /** ile razy można pokazać */
  max: number;
  when: () => boolean;
  /** tekst dla klawiatury i dla ekranu dotykowego lub pada */
  text: [string, string];
}
let said: string[] = [];
let v: string[] = [];
export const hintMessage = (s: string) => void said.push(s);
export const hintStatus = (s: string[]) => {
  v = s;
};
const heard = (r: RegExp) => said.some(s => r.test(s));
const hunger = (r: RegExp) => r.test(v[17] ?? '');
const under = (...t: number[]) => t.includes(tAt(G.hx, G.hy));
const HINTS: Hint[] = [
  {
    id: 'low',
    max: 5,
    when: () => G.low,
    text: [
      'Your health is very low. Quaff a healing potion (q) or get away. You can also pray (#pray), but not in the first 300 turns and not again too soon.',
      'Your health is very low. Quaff a healing potion or get away. You can also Pray, but not in the first 300 turns and not again too soon.',
    ],
  },
  {
    id: 'weak',
    max: 5,
    when: () => hunger(/Weak|Faint/),
    text: [
      'You are starving. Eat something now (e). If you have no food, pray (#pray).',
      'You are starving. Eat something now. If you have no food, Pray.',
    ],
  },
  {
    id: 'hungry',
    max: 3,
    when: () => hunger(/Hungry/),
    text: ['You are hungry. Press e to eat.', 'You are hungry. Tap More, then Eat.'],
  },
  {
    id: 'locked',
    max: 3,
    when: () => heard(/door is locked/),
    text: ['The door is locked. Kick it open with Ctrl+D.', 'The door is locked. Tap Kick door to break it open; it may take a few tries.'],
  },
  {
    id: 'heavy',
    max: 3,
    when: () => /Burdened|Stressed|Strained|Overtaxed|Overloaded/.test(v[9] ?? ''),
    text: [
      'You carry too much, which makes you slow. Drop something with d.',
      'You carry too much, which makes you slow. Tap More, then Drop.',
    ],
  },
  {
    id: 'tutorial',
    max: 3,
    when: () => G.tut && (+v[16] <= 2 || heard(/welcome back/)),
    text: [
      'This is the tutorial. Read the writing on the floor by walking onto it, and follow the way it shows. The arrow keys and the mouse work too. The tutorial is not saved.',
      'This is the tutorial. Walk onto the writing on the floor to read it. It names keyboard keys; on a phone the same actions are under More. The tutorial is not saved.',
    ],
  },
  {
    id: 'portal',
    max: 3,
    when: () => G.tut && heard(/leave (the|this) tutorial/),
    text: [
      'To leave the tutorial and start the real game, step into the glowing ring, or choose the portal under Nearby (F4).',
      'To leave the tutorial and start the real game, step into the glowing ring, or choose the portal under More, Nearby.',
    ],
  },
  {
    id: 'start',
    max: 1,
    when: () => +v[16] === 1,
    text: [
      'Walk with the arrow keys or click a square. Walk into a monster to attack it. F1 shows all controls.',
      'Tap a square to walk there. Walk into a monster to attack it. Help is under More.',
    ],
  },
  {
    id: 'exit',
    max: 3,
    when: () => G.depth === 1 && under(25, 29),
    text: [
      'These stairs lead out of the dungeon. Going up here ends the game.',
      'These stairs lead out of the dungeon. Going up here ends the game.',
    ],
  },
  {
    id: 'down',
    max: 3,
    when: () => under(26, 28, 30, 32),
    text: ['You are standing on the way down. Press > to go down.', 'You are standing on the way down. Choose Go down.'],
  },
  {
    id: 'altar',
    max: 2,
    when: () => under(33),
    text: [
      'Drop things on an altar (d) to see whether they are blessed or cursed.',
      'Drop things on an altar to see whether they are blessed or cursed.',
    ],
  },
  {
    id: 'item',
    max: 3,
    when: () => heard(/^You see here|^There are (several|many) objects here/),
    text: ['Press , (comma) to pick things up.', 'Choose Pick up to take things from the floor.'],
  },
  {
    id: 'explore',
    max: 1,
    when: () => prefs.explore && +v[16] > 25 && G.depth === 1,
    text: [
      'Explore (F6) walks to places you have not seen yet and stops when something happens.',
      'Explore walks to places you have not seen yet and stops when something happens.',
    ],
  },
];
const count: Record<string, number> = {};
try {
  for (const [k, n] of Object.entries(JSON.parse(recall('nh3d-hints') || '{}'))) if (typeof n === 'number') count[k] = n;
} catch {}
const keep = () => remember('nh3d-hints', JSON.stringify(count));
let now: Hint | null = null,
  closed = '';
export function clearHint() {
  now = null;
  $('hint').hidden = true;
}
export function resetHints() {
  for (const k of Object.keys(count)) delete count[k];
  closed = '';
  keep();
}
/** Wywoływane, gdy silnik czeka na polecenie. */
export function updateHint() {
  const h = prefs.hints ? HINTS.find(h => h.when() && (h === now || (count[h.id] ?? 0) < h.max)) : undefined;
  said = [];
  if (h?.id !== closed) closed = '';
  if (!h || closed) return clearHint();
  if (h !== now) {
    now = h;
    count[h.id] = (count[h.id] ?? 0) + 1;
    keep();
    $('hint-t').textContent = h.text[phone() || document.documentElement.classList.contains('gp') ? 1 : 0];
  }
  $('hint').hidden = false;
}
$('hint-x').onclick = () => {
  closed = now?.id ?? '';
  clearHint();
};
