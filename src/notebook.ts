import { $, el, phone, recall, remember } from './dom.js';
import { G, cells } from './state.js';
import { btn, closeModal, open } from './modal.js';
import { closeHelp } from './dialogs.js';
import { describe, kindOf } from './beasts.js';
import { about, certain } from './info.js';
import { icon } from './icons.js';
import { PAL } from './models.js';
import { thisTrip, tripView } from './journal.js';
import type { MonsterKind } from './types.js';

/*
 * Notatnik: potwory i rozpoznane rzeczy, które gracz widział w tej przeglądarce, także w poprzednich
 * grach. Nierozpoznane rzeczy tu nie trafiają, bo w każdej grze ich wygląd znaczy co innego.
 */
const KEY = 'nh3d-book';
interface Creature {
  /** kod litery klasy i kolor */
  ch: number;
  c: number;
  kind?: MonsterKind;
  /** ilu zabił gracz i ile razy gracz zginął od niego */
  won: number;
  lost: number;
}
interface Book {
  beasts: Record<string, Creature>;
  /** klasa|rodzaj: kolor */
  items: Record<string, number>;
}
let book: Book = { beasts: {}, items: {} },
  timer = 0;
function load() {
  book = { beasts: {}, items: {} };
  try {
    const o = JSON.parse(recall(KEY) || '{}');
    for (const [n, b] of Object.entries<Partial<Creature>>(o.beasts ?? {}))
      if (typeof b?.ch === 'number' && typeof b.c === 'number')
        book.beasts[n] = { ch: b.ch, c: b.c, kind: Array.isArray(b.kind) && Array.isArray(b.kind[4]) ? b.kind : undefined, won: Number(b.won) || 0, lost: Number(b.lost) || 0 };
    for (const [n, k] of Object.entries(o.items ?? {})) if (typeof k === 'number') book.items[n] = k;
  } catch {}
}
load();
function store() {
  clearTimeout(timer);
  timer = 0;
  remember(KEY, JSON.stringify(book));
}
const later = () => void (timer ||= setTimeout(store, 1500));
addEventListener('pagehide', () => {
  if (timer) store();
});
// gra w innej karcie mogła coś dopisać
addEventListener('storage', e => {
  if (e.key === KEY && !timer) load();
});
/** Widoczne potwory: nazwa gatunku i pole; bez bohatera, a przy omamach nic, bo nazwy są zmyślone. */
export const creatures = () => (G.cond.some(c => /^Hallu/.test(c)) ? [] : [...cells.values()].filter(c => (c.k === 'm' || c.k === 'p') && !(c.f & 1) && c.n));
/** Wołane, gdy silnik czeka na polecenie. */
export function takeNotes() {
  let news = false;
  for (const c of creatures()) {
    const b = book.beasts[c.n];
    if (b?.kind) continue;
    book.beasts[c.n] = { ch: c.ch, c: c.c, kind: kindOf(c.i), won: b?.won ?? 0, lost: b?.lost ?? 0 };
    news = true;
  }
  const item = (c: number, m: string, k: number) => {
    const id = c + '|' + m;
    if (!m || id in book.items || !certain(c, m)) return;
    book.items[id] = k;
    news = true;
  };
  if (!G.cond.some(c => /^Hallu/.test(c))) {
    for (const i of G.inv) item(i.c, i.m, i.k);
    for (const c of cells.values()) if (c.k === 'o') item(c.i, c.n, c.c);
  }
  if (news) later();
}
/** Nazwa gatunku z komunikatu o zabiciu; pusta, gdy to nie taki komunikat. */
export const slain = (s: string) => /^You (?:kill|destroy) (?:the |your )?(?:poor |saddled |invisible |peaceful )*(.+?)!/.exec(s)?.[1] ?? '';
export function noteKill(s: string) {
  const b = book.beasts[slain(s)];
  if (!b) return;
  b.won++;
  later();
}
/** Przyczyna śmierci z silnika, np. "killed by a newt, while praying". */
export function noteDeath(s: string) {
  const n = /^(?:killed by|petrified by) (?:an? |the )?(?:invisible |hallucinogen-distorted )?([^,]+)/i.exec(s)?.[1],
    b = n ? book.beasts[n] : undefined;
  if (!b) return;
  b.lost++;
  store();
}

const CLASSES: [string, number[]][] = [
  ['Weapons', [2]],
  ['Armor', [3]],
  ['Rings', [4]],
  ['Amulets', [5]],
  ['Tools', [6]],
  ['Food', [7]],
  ['Potions', [8]],
  ['Scrolls', [9]],
  ['Wands', [11]],
  ['Gems and stones', [13]],
];
const byName = (a: string, b: string) => a.localeCompare(b, 'en');
const times = (n: number, one: string) => (n ? [n === 1 ? one : `${one} ${n} times`] : []);
function beastRows() {
  const l = Object.entries(book.beasts).sort(([a, x], [b, y]) => (x.kind?.[0] ?? 0) - (y.kind?.[0] ?? 0) || byName(a, b));
  return l.map(([n, b]) => {
    const sign = el('i', { className: 'glyph', textContent: String.fromCharCode(b.ch) });
    sign.style.color = '#' + PAL[b.c & 15].toString(16).padStart(6, '0');
    return el(
      'div',
      { className: 'note-row' },
      sign,
      el('b', { textContent: n }),
      el('small', { textContent: [...times(b.won, 'killed'), ...times(b.lost, 'killed you')].join(' · ') }),
      el('p', { textContent: b.kind ? describe(b.kind) : 'Seen, but nothing more is known.' }),
    );
  });
}
function itemRows() {
  const all = Object.entries(book.items).map(([id, k]) => ({ c: parseInt(id), m: id.slice(id.indexOf('|') + 1), k }));
  return CLASSES.flatMap(([t, cs]) => {
    const l = all.filter(i => cs.includes(i.c)).sort((a, b) => byName(a.m, b.m));
    return l.length
      ? [
          el('h4', { textContent: t }),
          ...l.map(i => el('div', { className: 'note-row' }, icon(i.c, i.m, i.k), el('b', { textContent: i.m }), el('p', { textContent: about(i.c, i.m) }))),
        ]
      : [];
  });
}
type Tab = [name: string, rows: () => HTMLElement[], empty: string];
const TABS: Tab[] = [
  ['Creatures', beastRows, 'No creatures yet. Everything you meet is written down here, and stays for your next games.'],
  ['Items', itemRows, 'No items yet. Things you recognize are written down here, and stay for your next games.'],
  ['Journal', () => (thisTrip() ? tripView(thisTrip()!) : []), 'The journal of a finished game is under "Past heroes" on the start screen.'],
];
let tab = 0;
/** F9 w grze, a z ekranu startowego pod "Past heroes". */
export function notebook(close = closeHelp) {
  const list = el('div', { className: 'items notes' }),
    find = el('input', { type: 'search', className: 'find', placeholder: 'Find…', autocomplete: 'off' });
  find.setAttribute('aria-label', 'Find in the notebook');
  // na ekranie startowym nie ma bieżącej gry, więc i jej dziennika
  const shown = TABS.slice(0, G.playing ? 3 : 2);
  tab = Math.min(tab, shown.length - 1);
  const tabs = shown.map(([n], i) => {
    const b = el('button', {
      type: 'button',
      className: 'ch',
      textContent: n,
      onclick: () => {
        tab = i;
        find.value = '';
        draw();
      },
    });
    b.setAttribute('role', 'tab');
    return b;
  });
  const draw = () => {
    const [, rows, empty] = TABS[tab],
      l = rows();
    tabs.forEach((b, i) => b.setAttribute('aria-selected', String(i === tab)));
    list.replaceChildren(...(l.length ? l : [el('p', { textContent: empty })]));
    list.scrollTop = 0;
    find.hidden = tab > 1 || l.length < 9;
  };
  find.oninput = () => {
    const q = find.value.trim().toLowerCase();
    for (const e of list.children) (e as HTMLElement).hidden = !!q && (e.tagName === 'H4' || !e.textContent!.toLowerCase().includes(q));
  };
  const bar = el('div', { className: 'tabs' }, ...tabs);
  bar.setAttribute('role', 'tablist');
  const c = btn('Close (Esc)', close, 1),
    box = el('div', { className: 'panel' }, el('h3', { textContent: 'Notebook' }), bar, find, list, el('div', { className: 'btns' }, c));
  box.onkeydown = e => {
    if (e.key === 'F9') return;
    if (e.key !== 'Escape') {
      if (e.target === find) e.stopPropagation();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    close();
  };
  open(false, box);
  draw();
  if (G.playing) G.helpOpen = true;
  if (!phone()) c.focus();
}
/** Z ekranu startowego. */
export const notebookButton = (back: () => void) =>
  btn('Notebook', () =>
    notebook(() => {
      closeModal();
      back();
    }),
  );
export const hasNotes = () => !!Object.keys(book.beasts).length;
export const toggleNotebook = () => {
  if (G.helpOpen) closeHelp();
  else if (G.req?.kind === 'key' && $('modal').hidden) notebook();
};
