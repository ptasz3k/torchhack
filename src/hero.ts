import { $, el, phone } from './dom.js';
import { G, queue } from './state.js';
import { btn, open } from './modal.js';
import { closeHelp } from './dialogs.js';
import { attributes, read } from './hud.js';
import { push, reply } from './protocol.js';
import type { MenuItem, Request } from './types.js';

/*
 * Karta postaci. Wszystko pochodzi z poleceń samej gry (Ctrl+X, +, #enhance): interfejs wydaje je
 * po kolei, zbiera odpowiedzi i pokazuje razem. Żadne z nich nie zużywa tury.
 */
const ASK = [24, 43, 35],
  ENHANCE = 'enhance';
/** Trwa zbieranie: które polecenie i co gra dotąd odpowiedziała na każde z nich. */
let step = -1,
  got: { lines: string[]; items: MenuItem[]; how: number }[] = [],
  /** umiejętność do podniesienia przy najbliższym #enhance */
  raise = '',
  /** trwa podnoszenie; potem karta zbiera się od nowa */
  rising = false,
  tab = 0;
export const gathering = () => step >= 0;
export function resetHero() {
  step = -1;
  raise = '';
  rising = false;
}
/** Otwiera kartę: F10, kliknięcie panelu stanu albo More. */
export function heroSheet(at = tab) {
  if (G.helpOpen) return closeHelp();
  if (gathering() || G.over || queue.length || G.req?.kind !== 'key' || !G.req.cmd) return;
  tab = at;
  read();
  got = ASK.map(() => ({ lines: [], items: [], how: 0 }));
  step = 0;
  reply('k' + ASK[0]);
}
/** Komunikat zamiast okna, np. że bohater nie zna czarów; prawda = nie trafia do dziennika. */
export function overheardHero(s: string) {
  if (!gathering() || rising) return false;
  got[step].lines.push(s);
  return true;
}
/** Kolejne pytanie gry w czasie zbierania; prawda = już odpowiedziane. */
export function gather(r: Request) {
  if (!gathering()) return false;
  const g = got[step];
  switch (r.kind) {
    case 'ext':
      reply('t' + ENHANCE);
      return true;
    case 'text':
      g.lines.push(...r.lines);
      reply('t');
      return true;
    case 'more':
      reply('t');
      return true;
    case 'yn':
      reply('110'); // tylko tryb testowy pyta, czy podnosić bez ćwiczeń
      return true;
    case 'menu': {
      const i = raise ? r.items.findIndex(i => i.sel && skill(i.s)?.name === raise) : -1;
      raise = '';
      if (i >= 0) {
        reply(`m${i}:-1`);
        return true;
      }
      g.lines.push(...r.items.map(i => i.s));
      g.items = r.items;
      g.how = r.how;
      reply(r.how ? 'x' : 't');
      return true;
    }
    case 'key':
      if (!r.cmd) return false;
      if (rising) {
        resetHero();
        setTimeout(() => heroSheet(2));
        return false;
      }
      if (++step < ASK.length) {
        reply('k' + ASK[step]);
        return true;
      }
      step = -1;
      queue.length = 0;
      // okno dopiero, gdy pytanie gry zostanie obsłużone do końca
      setTimeout(show);
      return false;
    default:
      resetHero();
      return false;
  }
}

const ATTR: [name: string, note: string][] = [
  ['Strength', 'hitting, damage and how much you carry'],
  ['Dexterity', 'hitting, above all with things you throw'],
  ['Constitution', 'health you gain with each level, and how much you carry'],
  ['Intelligence', 'spells of some roles, such as the Wizard'],
  ['Wisdom', 'spells of other roles, such as the Priest, and spell power'],
  ['Charisma', 'shop prices'],
];
const para = (s: string) => el('p', { textContent: s });
const head = (s: string) => el('h4', { textContent: s });
function stats() {
  const v = attributes(),
    out: HTMLElement[] = [
      el(
        'div',
        { className: 'attrs' },
        ...ATTR.map(([n, note], i) => el('div', {}, el('b', { textContent: v[i] || '–' }), el('span', { textContent: n }), el('small', { textContent: note }))),
      ),
    ];
  let skip = false;
  for (const s of got[0].lines.slice(1)) {
    if (!s.trim()) continue;
    if (/^\S.*:$/.test(s)) {
      // cechy są już wyżej; reszta tak, jak opisuje ją gra
      skip = s === 'Characteristics:';
      if (!skip) out.push(head(s.slice(0, -1)));
    } else if (!skip) out.push(para(s.trim()));
  }
  return out;
}
const spell = (s: string) => {
  const m = /^(.+?)\s+(\d+)\s+(\S+)\s+(\d+)%\s+(\S.*)$/.exec(s);
  return m && { name: m[1], level: +m[2], kind: m[3], fail: +m[4], keep: m[5].trim() };
};
function spells() {
  const l = got[1].items.filter(i => i.ch !== '+' && spell(i.s));
  if (!l.length) return [para(got[1].lines[0] ?? 'You do not know any spells.'), para('Spells are learned from spellbooks. Read one to try; difficult books are dangerous.')];
  return l.map(i => {
    const s = spell(i.s)!,
      letter = i.ch;
    return el(
      'div',
      { className: 'known' },
      el('b', { textContent: s.name }),
      el('small', { textContent: [`level ${s.level}`, s.kind, `${s.level * 5} power`, `fails ${s.fail}%`, /^\(gone\)/.test(s.keep) ? 'forgotten' : `memory ${s.keep}`].join(' · ') }),
      ...(letter
        ? [
            btn('Cast', () => {
              closeHelp();
              push(90, letter.charCodeAt(0)); // Z
            }),
          ]
        : []),
    );
  });
}
const RANKS = ['Unskilled', 'Basic', 'Skilled', 'Expert', 'Master', 'Grand Master'];
/** "  * long sword   [Basic]", a w trybie testowym "  long sword   Basic   0(  20)". */
function skill(s: string) {
  const m = /^\s*([*#]?)\s*(\S.*?)\s+\[(.+?)\]\s*$/.exec(s) ?? /^\s*([*#]?)\s*(\S.*?)\s{2,}(\S.*?)\s+\d+\(/.exec(s);
  return m && { mark: m[1], name: m[2], rank: m[3] };
}
function skills() {
  const out: HTMLElement[] = [],
    { items, how } = got[2];
  for (const i of items) {
    const s = skill(i.s);
    if (!s) {
      if (i.a) out.push(head(i.s));
      continue;
    }
    const n = RANKS.indexOf(s.rank),
      dots = el('i', { className: 'pips' }, ...RANKS.slice(1, 4).map((_, d) => el('i', { className: d < n ? 'on' : '' })));
    dots.setAttribute('aria-hidden', 'true');
    out.push(
      el(
        'div',
        { className: 'known skill' + (n > 0 ? '' : ' low') },
        el('b', { textContent: s.name }),
        ...(s.mark ? [el('small', { textContent: s.mark === '#' ? 'as good as it gets' : 'can improve later' })] : []),
        dots,
        el('span', { textContent: s.rank }),
        ...(how && i.sel
          ? [
              btn('Advance', () => {
                closeHelp();
                if (G.req?.kind !== 'key' || !G.req.cmd) return;
                raise = s.name;
                rising = true;
                step = 2;
                reply('k' + ASK[2]);
              }, 1),
            ]
          : []),
      ),
    );
  }
  return out.length ? [para('Skills grow when you use them. When one is ready, an Advance button appears here.'), ...out] : [para(got[2].lines[0] ?? 'Nothing to show.')];
}
const TABS: [string, () => HTMLElement[]][] = [
  ['Statistics', stats],
  ['Spells', spells],
  ['Skills', skills],
];
function show() {
  if (G.req?.kind !== 'key' || !G.req.cmd || G.helpOpen || G.over) return;
  const list = el('div', { className: 'items notes' }),
    tabs = TABS.map(([n], i) => {
      const b = el('button', {
        type: 'button',
        className: 'ch',
        textContent: n,
        onclick: () => {
          tab = i;
          draw();
        },
      });
      b.setAttribute('role', 'tab');
      return b;
    }),
    draw = () => {
      tabs.forEach((b, i) => b.setAttribute('aria-selected', String(i === tab)));
      list.replaceChildren(...TABS[tab][1]());
      list.scrollTop = 0;
    },
    bar = el('div', { className: 'tabs' }, ...tabs),
    c = btn('Close (Esc)', closeHelp, 1);
  bar.setAttribute('role', 'tablist');
  open(false, el('h3', { textContent: $('s-title').textContent ?? 'Character' }), bar, list, el('div', { className: 'btns' }, c));
  G.helpOpen = true;
  draw();
  if (!phone()) c.focus();
}
