import { $, el, phone } from './dom.js';
import { G, queue } from './state.js';
import { btn, open } from './modal.js';
import { closeHelp } from './dialogs.js';
import { attributes, invRow, read } from './hud.js';
import { portrait } from './portrait.js';
import { itemTip } from './tip.js';
import { picked } from './info.js';
import { push, reply } from './protocol.js';
import type { InvItem, MenuItem, Request } from './types.js';

/*
 * Karta postaci. Wszystko pochodzi z poleceń samej gry (Ctrl+X, +, #enhance): interfejs wydaje je
 * po kolei, zbiera odpowiedzi i pokazuje razem. Żadne z nich nie zużywa tury.
 */
/** Kod klawisza albo nazwa polecenia rozszerzonego; kolejność jak w got. */
const ASK: (number | string)[] = [24, 43, 'enhance', 'conduct', 'chronicle', 'vanquished'],
  ENHANCE = 2,
  send = (n: number) => reply('k' + (typeof ASK[n] === 'number' ? ASK[n] : 35));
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
  send(0);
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
      reply('t' + ASK[step]);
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
        setTimeout(() => heroSheet(TABS.findIndex(t => t[1] === skills)));
        return false;
      }
      if (++step < ASK.length) {
        send(step);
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
/* ---- ekwipunek ---- */
const PARTS: [name: string, re: RegExp][] = [
  ['Shield', /shield/],
  ['Hands', /glove|gauntlet/],
  ['Feet', /boots|shoes/],
  ['Head', /helm|hat$|cap$|cornuthaum|pot$|fedora|coif/],
  ['Cloak', /cloak|robe$|cape$|cope$|smock|apron|wrapping|piece of cloth|pall$|mantelet/],
  ['Shirt', /shirt/],
  ['Body', /./],
];
/** Gdzie nosi się tę część zbroi. */
const partOf = (i: InvItem) => PARTS.find(([, re]) => re.test(i.m))![0];
function equipment() {
  const worn = (i: InvItem) => /\((being worn|embedded)/.test(i.n),
    armor = (p: string) => G.inv.find(i => i.c === 3 && worn(i) && partOf(i) === p),
    named = (re: RegExp) => G.inv.find(i => re.test(i.n)),
    weapon = named(/\((weapon in|wielded)/),
    both = !!weapon && /weapon in hands/.test(weapon.n);
  const slots: [name: string, item: InvItem | undefined, empty?: string][] = [
    ['Weapon', weapon, 'bare hands'],
    ['Shield', armor('Shield'), both ? 'both hands hold the weapon' : ''],
    ['Head', armor('Head')],
    ['Cloak', armor('Cloak')],
    ['Body', armor('Body')],
    ['Shirt', armor('Shirt')],
    ['Hands', armor('Hands')],
    ['Feet', armor('Feet')],
    ['Left ring', named(/\(on left /)],
    ['Right ring', named(/\(on right /)],
    ['Amulet', G.inv.find(i => i.c === 5 && worn(i))],
    ['Eyes', G.inv.find(i => i.c === 6 && worn(i))],
    ['Second weapon', named(/alternate weapon/)],
    ['Ready to fire', named(/\((in quiver|at the ready)/)],
  ];
  const rows = slots.map(([name, i, empty]) => {
    if (i) {
      const r = invRow(i, () => {
        closeHelp();
        picked.l = i.l;
        push(105, i.l.charCodeAt(0));
      });
      itemTip(r, i);
      return el('div', { className: 'slot' }, el('small', { textContent: name }), r);
    }
    // nic tu nie ma, a coś pasującego leży w plecaku
    const spare = PARTS.some(p => p[0] === name) ? G.inv.filter(q => q.c === 3 && !worn(q) && partOf(q) === name) : [];
    return el(
      'div',
      { className: 'slot none' },
      el('small', { textContent: name }),
      el('span', { textContent: empty || (spare.length ? 'empty; you carry ' + spare.map(q => q.n).join(', ') : 'empty') }),
      ...(spare.length && !(name === 'Shield' && both)
        ? [
            btn('Wear…', () => {
              closeHelp();
              push(87); // W
            }),
          ]
        : []),
    );
  });
  return [para('Choose a thing to see what you can do with it. Clothes you find can be cursed.'), el('div', { className: 'gear' }, portrait(), el('div', { className: 'slots' }, ...rows))];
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
    { items, how } = got[ENHANCE];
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
                step = ENHANCE;
                send(ENHANCE);
              }, 1),
            ]
          : []),
      ),
    );
  }
  return out.length ? [para('Skills grow when you use them. When one is ready, an Advance button appears here.'), ...out] : [para(got[ENHANCE].lines[0] ?? 'Nothing to show.')];
}
/** Tekst z gry: nagłówki kończą się dwukropkiem, reszta to zdania. */
const prose = (l: string[]) => l.filter(s => s.trim()).map(s => (/^\S.*:$/.test(s) ? head(s.slice(0, -1)) : para(s.trim())));
const challenges = () => [para('Some players give themselves extra rules. You do not have to: the game only keeps track.'), ...prose(got[3].lines)];
/** Ważne wydarzenia: "    1: entered the dungeon". */
function chronicle() {
  const l = got[4].lines.flatMap(s => {
    const m = /^\s*(\d+): (.+)$/.exec(s);
    return m ? [el('div', { className: 'event' }, el('small', { textContent: 'turn ' + Number(m[1]).toLocaleString('en-US') }), el('span', { textContent: m[2].charAt(0).toUpperCase() + m[2].slice(1) }))] : [];
  });
  return l.length ? l : [para(got[4].lines[0] ?? 'Nothing important has happened yet.')];
}
function killed() {
  const l = got[5].lines.filter(s => s.trim() && !/^Vanquished creatures:/.test(s)),
    sum = l.length > 1 && /vanquished\.?$/.test(l.at(-1)!) ? l.pop()! : '';
  return [...(sum ? [para(sum.trim())] : []), el('div', { className: 'kills' }, ...l.map(s => (/^\S.*:$/.test(s) ? head(s.slice(0, -1)) : para(s.trim()))))];
}
const TABS: [string, () => HTMLElement[]][] = [
  ['Statistics', stats],
  ['Equipment', equipment],
  ['Spells', spells],
  ['Skills', skills],
  ['Challenges', challenges],
  ['Chronicle', chronicle],
  ['Kills', killed],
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
