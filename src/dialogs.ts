import { $, el, phone } from './dom.js';
import { pickBar } from './pick.js';
import { G, counting, picking, queue } from './state.js';
import { afterHelp, btn, closeModal, open } from './modal.js';
import { icon } from './icons.js';
import { menuNote } from './info.js';
import { invRow } from './hud.js';
import { PAD_HELP, padHere } from './gamepad.js';
import { push, reply } from './protocol.js';
import { corpseNote, packCorpse, prayerNote } from './help.js';
import { aimAhead, aimOnMap, padKey } from './aim.js';
import { over } from './camera.js';
import type { ExtCommand, MenuItem, MenuReq, YnReq } from './types.js';

interface Row {
  idx: number;
  ch: string;
  g: string;
  e: HTMLElement;
}
/** Otwarte menu: wybrane pozycje (numer i ile sztuk), wskazany wiersz i wpisywana liczba. */
let menu: { how: number; sel: Map<number, number>; rows: Row[]; cur: number; count: string; note: HTMLElement } | null = null;
/** Pytanie o przedmiot, przy którym gracz wpisuje liczbę, i to, co już wpisał. */
let asked: YnReq | null = null,
  typed = '';
export function counted(p: string) {
  const c = +p.replace(/^k/, ''),
    d = c >= 48 && c <= 57 ? String(c - 48) : '';
  if (G.req?.kind === 'yn') {
    asked = d ? G.req : null;
    typed = d;
  } else if (counting()) typed = c === 8 || c === 127 ? typed.slice(0, -1) : typed + d;
}
/** Trwa "Drop several": na pytanie o rodzaj rzeczy odpowiadamy za gracza, że o wszystkie. */
let many = false;
export function dropSeveral() {
  many = true;
  push(68); // D
}
/** Pokazuje pytanie, na które czeka silnik. */
export function openReq() {
  const req = G.req;
  if (!req) return;
  if (req.kind === 'key') {
    closeModal();
    if (counting() && asked) return openYn(asked);
    if (picking() && !queue.length) return pickBar();
    if (req.cmd && !queue.length) many = G.tapGo = false;
    return;
  }
  if (req.kind === 'more')
    return open(
      true,
      el(
        'div',
        { className: 'btns' },
        btn('Continue (Enter)', () => reply('t'), 1),
      ),
    );
  if (req.kind === 'text')
    return open(
      false,
      el('pre', { textContent: req.lines.join('\n') }),
      el(
        'div',
        { className: 'btns' },
        btn('Continue (Enter)', () => reply('t'), 1),
      ),
    );
  if (req.kind === 'line') {
    const i = el('input', { autocomplete: 'off', maxLength: 200 }),
      send = () => reply('t' + i.value.replace(/[^\x20-\x7e]/g, ''));
    i.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'Enter') send();
      else if (e.key === 'Escape') reply('x');
    };
    open(
      true,
      el('h3', { textContent: req.q }),
      i,
      el(
        'div',
        { className: 'btns' },
        btn('Confirm', send, 1),
        btn('Cancel', () => reply('x')),
      ),
    );
    i.focus();
    return;
  }
  if (req.kind === 'ext') return openExt();
  if (req.kind === 'menu') {
    const opts = req.items.filter(i => i.sel); // jedyna możliwość po kliknięciu pola: po prostu idź
    if (req.how === 1 && opts.length === 1 && opts[0].s === 'Travel here')
      return reply(`m${req.items.indexOf(opts[0])}:-1`);
    const go = G.tapGo && opts.find(i => i.s === 'Travel here');
    G.tapGo = false;
    if (go) return reply(`m${req.items.indexOf(go)}:-1`); // kliknięcie pola bez potwora = idź
    const all = many && /^Drop what type/.test(req.prompt) ? req.items.findIndex(i => i.sel && /^All types/i.test(i.s)) : -1;
    many = false;
    if (all >= 0) return reply(`m${all}:-1`);
    return openMenu(req);
  }
  openYn(req);
}
function openYn(req: YnReq) {
  const h = el('h3', { textContent: req.q }),
    names: Record<string, string> = { y: 'Yes', n: 'No', q: 'Quit', a: 'All', '#': 'Count…' };
  const more = counting(), // pytanie czeka, a silnik czyta już pojedyncze klawisze
    answer = (code: number) => reply((more ? 'k' : '') + code),
    send = (c: string) => (c === '#' ? askCount() : answer(c.charCodeAt(0)));
  if (asksDirection() && aimOnMap())
    return open(
      true,
      el(
        'div',
        { className: 'aimbar' },
        h,
        el('span', { textContent: 'arrow key, click the map, or Enter: straight ahead' }),
        btn('Here .', () => send('.')),
        btn('Up <', () => send('<')),
        btn('Down >', () => send('>')),
        btn('Cancel (Esc)', () => reply('27')),
      ),
    );
  if (asksDirection()) {
    const pad = el(
      'div',
      { className: 'pad' },
      ...[...'↖↑↗←•→↙↓↘'].map((c, i) => btn(c, () => reply(String(padKey(i).charCodeAt(0))))),
    );
    // z oczu bohatera jeden niski pasek, żeby było widać cel
    if (!phone())
      return open(
        true,
        el(
          'div',
          { className: 'aimbar' },
          pad,
          h,
          el('span', { textContent: '↑ or Enter is straight ahead' }),
          btn('Up <', () => send('<')),
          btn('Down >', () => send('>')),
          btn('Cancel (Esc)', () => reply('27')),
        ),
      );
    return open(
      true,
      h,
      ...(over() ? [] : [el('p', { className: 'note', textContent: '↑ or Enter is straight ahead' })]),
      pad,
      el(
        'div',
        { className: 'btns' },
        btn('Up <', () => send('<')),
        btn('Down >', () => send('>')),
        btn('Cancel', () => reply('27')),
      ),
    );
  }
  if (req.r) {
    const r = req.r.split('\x1b')[0];
    const why = req.help;
    return open(
      true,
      h,
      ...(why ? [el('p', { className: 'note why', textContent: why })] : [...corpseNote(req.q), ...prayerNote(req.q)]),
      el(
        'div',
        { className: 'btns' },
        ...[...r].map(c => btn(names[c] ? `${names[c]} (${c})` : c, () => send(c), c === req.d ? 1 : undefined)),
      ),
    );
  }
  const m = /\[([^\]]*)\]/.exec(req.q),
    lets = new Set<string>(); // "What do you want to eat? [ad-f or ?*]"
  if (m) {
    const s = m[1].split(' or ')[0];
    for (let i = 0; i < s.length; i++)
      if (s[i + 1] === '-' && s[i + 2]) {
        for (let c = s.charCodeAt(i); c <= s.charCodeAt(i + 2); c++) lets.add(String.fromCharCode(c));
        i += 2;
      } else lets.add(s[i]);
  }
  const its = G.inv
    .filter(i => lets.has(i.l))
    .map(i => {
      const r = invRow(i, () => send(i.l)),
        c = /eat/.test(req.q) && packCorpse(i);
      if (c) r.append(el('em', { className: 'eat r' + c[2], textContent: ['safe', 'risky', 'do not eat'][c[2]], title: c[3] }));
      return r;
    });
  const b = el('div', { className: 'btns' });
  if (lets.has('-')) b.append(btn('Nothing / hands (-)', () => send('-')));
  if (m && m[1].includes('*')) b.append(btn('Show all (*)', () => send('*')));
  if (/^What do you want to drop\?/.test(req.q) && its.length > 1)
    b.append(
      btn('Drop several…', () => {
        answer(27);
        dropSeveral();
      }),
    );
  b.append(btn('Cancel (Esc)', () => answer(27)));
  const count = more ? [el('p', { className: 'note', textContent: `Count: ${typed || '–'}. Now choose the item.` })] : [];
  open(true, h, ...count, ...(its.length ? [el('div', { className: 'items' }, ...its)] : []), b);
}
function askCount() {
  // zostaje to samo pytanie silnika, więc anulowanie do niego wraca
  const i = el('input', { type: 'number', min: '1', max: '99999', value: '1', inputMode: 'numeric' }),
    add = (d: number) => {
      i.value = String(Math.max(1, Math.min(99999, (Math.floor(+i.value) || 0) + d)));
      i.focus(); // Enter i Esc obsługuje to pole
    },
    ok = () => {
      const n = Math.floor(+i.value);
      if (n > 0 && n < 1e5) reply('35 ' + n);
      else i.select();
    };
  i.setAttribute('aria-label', 'How many');
  i.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      ok();
    } else if (e.key === 'Escape') openReq();
  };
  open(
    true,
    el('h3', { textContent: 'How many?' }),
    el(
      'div',
      { className: 'count' },
      btn('−10', () => add(-10)),
      btn('−1', () => add(-1)),
      i,
      btn('+1', () => add(1)),
      btn('+10', () => add(10)),
    ),
    el('div', { className: 'btns' }, btn('Confirm (Enter)', ok, 1), btn('Back (Esc)', openReq)),
  );
  i.select();
}
/** Kolory i wyróżnienia z MENUCOLORS; 8 to w NetHacku brak koloru, a czarny i granatowy są tu rozjaśnione. */
const INK = ['#8c97b8', '#ff7468', '#62c870', '#c99763', '#7f9dff', '#d683ea', '#4fd0d0', '', '', '#ffa04c', '#7df07d', '#f5d94a', '#8fbcff', '#ff9be8', '#8ff4f4', '#ffffff'];
const LOOK = ['', 'font-weight:700', 'opacity:.65', 'font-style:italic', 'text-decoration:underline', '', '', 'background:rgba(255,255,255,.16)'];
function paintItem(e: HTMLElement, it: MenuItem) {
  const css = [INK[it.c] ? 'color:' + INK[it.c] : '', it.sel ? LOOK[it.a] : ''].filter(Boolean);
  if (css.length) e.style.cssText = css.join(';');
  return e;
}
/** Na telefonie odstępy między kolumnami, puste we wszystkich wierszach, zwęża do jednego znaku. */
function columns(l: string[]) {
  if (!phone()) return l;
  const blank = (x: number) => l.every(s => (s[x] ?? ' ') === ' ');
  return l.map(s => [...s].filter((_, x) => !(blank(x) && blank(x + 1))).join(''));
}
function openMenu(req: MenuReq) {
  const auto = [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'],
    used = new Set(req.items.map(i => i.ch));
  const free = auto.filter(c => !used.has(c));
  const sel = new Map<number, number>(),
    rows: Row[] = [];
  // silnik wyrównuje kolumny spacjami, więc takie listy potrzebują pisma o stałej szerokości
  const table = req.items.filter(i => /\S {2,}\S/.test(i.s)).length > 1,
    text = table ? columns(req.items.map(i => (i.sel && req.how ? i.s : i.s.replace(/^ {4}/, '')))) : req.items.map(i => i.s),
    list = el('div', { className: 'items' + (table ? ' table' : '') }),
    note = req.prompt ? menuNote(req.prompt) : '';
  req.items.forEach((it, idx) => {
    if (!it.sel || req.how === 0) {
      // cztery spacje na początku zostawiają w terminalu miejsce na literę
      list.append(paintItem(el(it.a ? 'h4' : 'p', { textContent: text[idx] || ' ' }), it));
      return;
    }
    const ch = it.ch || free.shift() || '',
      e = el(
        'button',
        { className: 'it', type: 'button', onclick: () => choose(r) },
        el('kbd', { textContent: ch }),
        ...(it.o ? [icon(it.o[0], it.o[2], it.o[1])] : []),
        paintItem(el('span', { textContent: text[idx] }), it),
        el('b', { className: 'n' }),
      ),
      r: Row = { idx, ch, g: it.g, e };
    if (it.on) sel.set(idx, -1);
    rows.push(r);
    list.append(e);
  });
  const num = el('span', { className: 'num' });
  open(
    false,
    ...(req.prompt ? [el('h3', { textContent: req.prompt })] : []),
    ...(rows.length > LONG ? [finder(list, rows)] : []),
    ...(note ? [el('p', { className: 'note', textContent: note })] : []),
    list,
    el(
      'div',
      { className: 'btns' },
      ...(req.how === 1 ? [] : [btn(req.how ? 'Confirm (Enter)' : 'Continue (Enter)', confirm, 1)]),
      ...(req.how === 2 ? [btn('Select all (,)', () => modalKey(','))] : []),
      ...(req.how ? [btn('Cancel (Esc)', () => reply('x'))] : []),
      num,
    ),
  );
  menu = { how: req.how, sel, rows, cur: -1, count: '', note: num };
  paint();
}
/** Od tylu pozycji menu ma pole szukania. */
const LONG = 14;
function finder(list: HTMLElement, rows: Row[]) {
  const i = el('input', { type: 'search', placeholder: 'Search this list (:)', autocomplete: 'off', className: 'find' });
  i.setAttribute('aria-label', 'Search this list');
  i.oninput = () => {
    const q = i.value.trim().toLowerCase();
    let head: HTMLElement | null = null;
    for (const e of list.children as HTMLCollectionOf<HTMLElement>) {
      const row = e.tagName === 'BUTTON';
      e.hidden = !!q && !(row && (e.querySelector('span')?.textContent ?? '').toLowerCase().includes(q));
      if (e.tagName === 'H4') head = e;
      else if (row && !e.hidden && head) head.hidden = false; // nagłówek zostaje nad tym, co znaleziono
    }
    if (menu) menu.cur = q ? rows.findIndex(r => !r.e.hidden) : -1;
    paint();
  };
  i.onkeydown = e => {
    if (e.key === 'Tab') return;
    e.stopPropagation();
    if (e.key === 'Escape') {
      i.value = '';
      i.dispatchEvent(new Event('input'));
      i.blur();
    } else if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      i.blur();
      if (e.key !== 'Enter') modalKey(e.key);
      else if (menu && menu.how === 1 && menu.cur >= 0) choose(rows[menu.cur]);
    }
  };
  return i;
}
function paint() {
  if (!menu) return;
  menu.note.textContent = menu.count ? `Count: ${menu.count}` : '';
  for (const r of menu.rows) {
    const n = menu.sel.get(r.idx) ?? -1;
    r.e.classList.toggle('on', menu.sel.has(r.idx));
    r.e.querySelector('.n')!.textContent = n >= 0 ? '×' + n : '';
    r.e.classList.toggle('cur', menu.rows[menu.cur] === r);
  }
}
function choose(r: Row) {
  if (!menu) return;
  const n = menu.count ? +menu.count : -1;
  menu.count = '';
  if (menu.how === 1) {
    reply(`m${r.idx}:${n}`);
    return;
  }
  if (menu.sel.has(r.idx) && n < 0) menu.sel.delete(r.idx);
  else menu.sel.set(r.idx, n);
  paint();
}
const confirm = () => reply('m' + [...(menu?.sel ?? [])].map(([i, n]) => i + ':' + n).join(' '));
function openExt() {
  if (G.extNext) {
    const n = G.extNext;
    G.extNext = '';
    return reply('t' + n);
  }
  const i = el('input', { placeholder: 'e.g. pray, loot, chat', autocomplete: 'off' }),
    list = el('div', { className: 'items' });
  let hit: ExtCommand[] = [];
  const draw = () => {
    const q = i.value.toLowerCase();
    hit = G.ext
      .filter(([n, d]) => n.length > 1 && (n.startsWith(q) || (q.length > 2 && d.toLowerCase().includes(q))))
      .sort((a, b) => +b[0].startsWith(q) - +a[0].startsWith(q));
    list.replaceChildren(
      ...hit.map(([n, d], k) =>
        el(
          'button',
          { className: 'it' + (k ? '' : ' cur'), type: 'button', onclick: () => reply('t' + n) },
          el('kbd', { textContent: '#' + n }),
          d,
        ),
      ),
    );
  };
  i.oninput = draw;
  i.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Enter') reply(hit[0] ? 't' + (hit.find(h => h[0] === i.value.toLowerCase()) || hit[0])[0] : 'x');
    else if (e.key === 'Escape') reply('x');
  };
  open(
    false,
    el('h3', { textContent: 'Command' }),
    i,
    list,
    ...(phone()
      ? [
          el(
            'div',
            { className: 'btns' },
            btn('Cancel', () => reply('x')),
          ),
        ]
      : []),
  );
  draw();
  if (!phone()) i.focus();
}
type Rows = [string, string][];
const TOUCH: Rows = [
  ['Walk', 'the arrow pad; hold an arrow to run'],
  ['Attack', 'walk into an enemy or tap it'],
  ['Travel', 'tap a square, or tap the minimap twice'],
  ['Large map', 'the button next to the minimap; drag the map to move it, tap a square to travel there'],
  ['Look at a square', 'touch and hold it'],
  ['Turn the view', 'drag with one finger'],
  ['Zoom', 'pinch with two fingers'],
  ['Views', 'Iso, Top, TPP and FPP buttons; tap the current one again to reset it'],
  ['TPP and FPP', 'the left and right arrows turn you in place, which takes no time'],
  ['Items', 'tap an item to see what you can do with it'],
  ['Character', 'tap the health bar for details; More, Character shows statistics, equipment, spells, skills and more'],
  ['Quick slots', 'tap to throw or zap, then choose a direction; hold a slot to change it'],
  ['Explore', 'walks to unexplored places; also under More'],
  ['Everything else', 'More: Nearby, Level map, Notebook, all actions'],
];
const KEYS: Rows = [
  ['Move', 'arrow keys, number pad or h j k l y u b n'],
  ['Run', 'Shift + direction'],
  ['Walk diagonally', 'hold Alt and press an arrow: ↑ goes up and right, → down and right, ↓ down and left, ← up and left; the floor shows it'],
  ['Turn in place', 'Ctrl + arrow key, takes no time'],
  ['Aim', 'when asked for a direction: a direction key, a click, or Enter for straight ahead'],
  ['Attack', 'walk into an enemy'],
  ['Travel', 'left-click a square or the minimap'],
  ['Look at a square', 'right-click'],
  ['View', 'F2 cycles: isometric, top-down, third person (TPP), first person (FPP)'],
  ['Labels', 'F3 shows or hides monster names'],
  ['Nearby', 'F4 lists what you know about; click an item to go and pick it up'],
  ['Explore', 'F6 walks to unexplored places until something happens; any key stops it'],
  ['Level map', 'F7 shows the levels you know, with shops, altars and fountains'],
  ['Large map', 'F8 shows or hides it over the game; gold squares are not explored yet, click a square to travel there'],
  ['Character', 'F10, or a click on the status panel: statistics, equipment, spells, skills and more'],
  ['Notebook', 'F9 lists the creatures and items you know, also from earlier games, and the journal of this one'],
  ['Quick slots', 'Alt+1 to Alt+4 throw a weapon or zap a wand, the same keys again aim straight ahead; right-click a slot to change it'],
  ['Item info', 'hold the mouse over an item'],
  ['Rotate camera', "drag with the mouse; Home, or a click on the current view's name, resets it"],
  ['Zoom', 'mouse wheel'],
  ['In TPP and FPP', '← → turn, ↑ forward, ↓ back, Shift+← → sidestep'],
];
/** [klawisz, co robi], po kilka w wierszu */
const COMMANDS: Rows = [
  ['i', 'inventory'], [',', 'pick up'], ['d', 'drop'], ['e', 'eat'], ['q', 'quaff'],
  ['w', 'wield weapon'], ['W', 'wear armor'], ['T', 'take off'], ['P', 'put on'], ['a', 'apply'],
  ['f', 'fire'], ['t', 'throw'], ['z', 'zap wand'], ['Z', 'cast'], ['r', 'read'],
  ['o', 'open'], ['c', 'close'], ['s', 'search'], ['_', 'travel'], [';', 'what is it?'],
  ['< >', 'stairs'], ['#', 'commands'], ['Ctrl+P', 'log'], ['S', 'save'], ['Ctrl+D', 'kick'],
];
const rows = (l: Rows, c = 'keys') =>
  el('dl', { className: c }, ...l.map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))));
export function help() {
  const tel = phone();
  open(
    false,
    el('h3', { textContent: 'Controls' }),
    el(
      'div',
      { className: 'items help' },
      rows(tel ? TOUCH : KEYS),
      ...(tel
        ? []
        : [
            el('h4', { textContent: 'Commands' }),
            rows(COMMANDS, 'cmds'),
            el('p', { textContent: 'Arrow keys follow the camera. The letters hjkl always count from north.' }),
          ]),
      ...(padHere() ? [el('h4', { textContent: 'Gamepad' }), rows(PAD_HELP)] : [el('p', { textContent: 'A gamepad works too: connect one to see its buttons here.' })]),
    ),
    el(
      'div',
      { className: 'btns' },
      btn('Close (Esc)', closeHelp, 1),
      el('a', { href: 'about.html', className: 'about', textContent: 'About & credits' }),
    ),
  );
  G.helpOpen = true;
}
export function closeHelp() {
  closeModal();
  if (afterHelp.f()) return;
  if (G.req) openReq();
}
/** Pytanie o kierunek; w innych pytaniach strzałki nie są literami. */
export const asksDirection = () => G.req?.kind === 'yn' && /direction/i.test(G.req.q);
/** Klawisze przewijania w oknie do czytania; fałsz, gdy nie ma czego przewinąć. */
export function scrollBox(k: string) {
  const p = [...$('box').querySelectorAll<HTMLElement>('.items,pre,.sheet')].find(e => e.scrollHeight > e.clientHeight + 4);
  if (!p) return false;
  const page = 0.85 * p.clientHeight,
    by: Record<string, number> = { ArrowUp: -60, ArrowDown: 60, PageUp: -page, PageDown: page, '<': -page, '>': page, ' ': page, Home: -1e6, End: 1e6, '^': -1e6, '|': 1e6 };
  if (!(k in by) || (k === ' ' && p.scrollTop + p.clientHeight > p.scrollHeight - 4)) return false; // spacja na końcu zamyka
  p.scrollBy(0, by[k]);
  return true;
}
/** Okno tylko do czytania. */
export const reading = () => G.helpOpen || G.req?.kind === 'text' || (G.req?.kind === 'menu' && !G.req.how);
/** Strzałka w oknie: przechodzi między przyciskami, zamiast odpowiadać za gracza. */
export function moveFocus(d: number) {
  const l = [...$('box').querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input')];
  if (!l.length) return;
  const i = l.indexOf(document.activeElement as HTMLElement),
    back = d === 0 || d === 6 || d === 7;
  l[i < 0 ? 0 : (i + (back ? l.length - 1 : 1)) % l.length].focus();
}
/** Klawisz, gdy silnik czeka na odpowiedź w oknie. */
export function modalKey(k: string) {
  const req = G.req;
  if (!req) return;
  if (req.kind === 'text' || req.kind === 'more') {
    if (['Enter', ' ', 'Escape'].includes(k)) reply('t');
    return;
  }
  if (req.kind === 'yn') {
    if (k === 'Escape') return reply('27');
    if (k === 'Enter' && asksDirection()) return aimAhead();
    if (k === 'Enter' || k === ' ') {
      if (req.r && req.d) reply(String(req.d.charCodeAt(0)));
      return;
    }
    if (k.length !== 1) return;
    if (req.r && !req.r.includes(k)) return;
    return k === '#' && req.r ? askCount() : reply(String(k.charCodeAt(0)));
  }
  if (req.kind === 'menu' && menu) {
    const { sel, rows } = menu;
    if (k === 'Escape') return reply('x');
    if (k === 'Enter' || k === ' ') {
      // spacja zaznacza wskazany wiersz, także taki bez litery
      if (menu.cur >= 0 && (menu.how === 1 || k === ' ')) return choose(rows[menu.cur]);
      return confirm();
    }
    const own = rows.find(r => r.ch === k || r.g === k);
    const jump = own ? undefined : { ArrowDown: 1, ArrowUp: -1, PageDown: 10, '>': 10, PageUp: -10, '<': -10, Home: -1e4, '^': -1e4, End: 1e4, '|': 1e4 }[k];
    if (jump) {
      const seen = rows.filter(r => !r.e.hidden),
        n = seen.length,
        at = seen.indexOf(rows[menu.cur]);
      if (!n) return;
      const to = Math.abs(jump) === 1 ? (at < 0 ? (jump > 0 ? 0 : n - 1) : (at + jump + n) % n) : Math.max(0, Math.min(n - 1, Math.max(at, 0) + jump));
      menu.cur = rows.indexOf(seen[to]);
      paint();
      seen[to].e.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (k === 'Backspace') {
      menu.count = menu.count.slice(0, -1);
      return paint();
    }
    if (k.length !== 1) return;
    if (k === ':' && !own) return $('box').querySelector<HTMLElement>('.find')?.focus();
    const r = rows.find(r => r.ch === k);
    if (r) return choose(r);
    if (/\d/.test(k)) {
      menu.count = (menu.count + k).slice(0, 5);
      return paint();
    }
    const g = rows.filter(r => r.g === k);
    if (g.length) {
      if (menu.how === 1) choose(g[0]);
      else g.forEach(choose);
      return;
    }
    if (menu.how === 2 && (k === ',' || k === '.')) {
      rows.forEach(r => sel.set(r.idx, -1));
      paint();
    } else if (menu.how === 2 && k === '-') {
      sel.clear();
      paint();
    } else if (menu.how === 2 && k === '@') {
      rows.forEach(r => (sel.has(r.idx) ? sel.delete(r.idx) : sel.set(r.idx, -1)));
      paint();
    }
  }
}
