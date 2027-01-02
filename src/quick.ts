import { $, el, phone, recall, remember } from './dom.js';
import { G, queue } from './state.js';
import { btn, open } from './modal.js';
import { asksDirection, closeHelp } from './dialogs.js';
import { aimAhead } from './aim.js';
import { hideTip, showTip } from './tip.js';
import { about } from './info.js';
import { icon } from './icons.js';
import { invRow, read } from './hud.js';
import { prefs } from './prefs.js';
import { push } from './protocol.js';
import type { InvItem } from './types.js';

/*
 * Cztery miejsca pod ręką na rzeczy do rzucania i różdżki. Interfejs tylko wysyła zwykłe polecenia
 * gry (t albo z) z literą rzeczy; o kierunek pyta gra.
 */
const SLOTS = 4,
  KEEP = 6,
  KEY = 'nh3d-quick';
type Slot = Pick<InvItem, 'l' | 'c' | 'm' | 'k'> | null;
interface Kit {
  /** ostatnio używany; starsze gry wypadają */
  at: number;
  slots: Slot[];
  /** rzeczy, które gracz sam zdjął z paska: nie wracają */
  no: string[];
}
let all: Record<string, Kit> = {},
  game = 0,
  drawn = '';
function kit(): Kit {
  if (game !== G.born) {
    game = G.born;
    all = {};
    try {
      for (const [k, a] of Object.entries<Partial<Kit>>(JSON.parse(recall(KEY) || '{}')))
        if (a && typeof a.at === 'number' && Array.isArray(a.slots) && a.slots.length === SLOTS && Array.isArray(a.no)) all[k] = a as Kit;
    } catch {}
  }
  return (all[G.born] ??= { at: 0, slots: Array<Slot>(SLOTS).fill(null), no: [] });
}
function store() {
  kit().at = Date.now();
  all = Object.fromEntries(
    Object.entries(all)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, KEEP),
  );
  remember(KEY, JSON.stringify(all));
}
const kind = (i: { c: number; m: string }) => i.c + '|' + i.m;
/** Rzecz z miejsca na pasku; różdżka po rozpoznaniu zmienia nazwę, ale nie literę. */
const find = (s: NonNullable<Slot>) =>
  G.inv.find(i => i.l === s.l && kind(i) === kind(s)) ?? G.inv.find(i => kind(i) === kind(s)) ?? (s.c === 11 ? G.inv.find(i => i.l === s.l && i.c === 11) : undefined);
const held = (i: InvItem) => /\((weapon in|wielded)/.test(i.n);
const FLIES = /dagger|\bdart|arrow|shuriken|throwing star|boomerang|javelin|\bya$|bolt/;
/** Co samo trafia na pasek. */
const handy = (i: InvItem) => i.c === 11 || (i.c === 2 && !held(i) && FLIES.test(i.m));
/** Co można na nim położyć: broń, mikstury, różdżki, klejnoty. */
const fits = (i: InvItem) => [2, 8, 11, 13].includes(i.c);
const verb = (c: number) => (c === 11 ? 'Zap' : 'Throw');

function fill() {
  const k = kit();
  let news = false;
  k.slots.forEach((s, n) => {
    const i = s && find(s);
    if (i && (i.l !== s.l || i.m !== s.m)) {
      k.slots[n] = { l: i.l, c: i.c, m: i.m, k: i.k };
      news = true;
    }
  });
  for (const i of G.inv) {
    if (!handy(i) || k.no.includes(kind(i)) || k.slots.some(s => s && find(s) === i)) continue;
    const n = k.slots.indexOf(null);
    if (n < 0) break;
    k.slots[n] = { l: i.l, c: i.c, m: i.m, k: i.k };
    news = true;
  }
  if (news) store();
}
function put(n: number, i: InvItem | null) {
  const k = kit(),
    old = k.slots[n];
  if (old) k.no = [...new Set([...k.no, kind(old)])];
  if (i) {
    k.no = k.no.filter(x => x !== kind(i));
    k.slots = k.slots.map(s => (s && find(s) === i ? null : s));
  }
  k.slots[n] = i && { l: i.l, c: i.c, m: i.m, k: i.k };
  store();
  drawn = '';
  closeHelp();
  drawQuick();
}
/** Okno wyboru rzeczy na dane miejsce. */
function choose(n: number) {
  if (G.req?.kind !== 'key' || G.helpOpen) return;
  const l = G.inv.filter(fits);
  hideTip();
  open(
    false,
    el('h3', { textContent: `Quick slot ${n + 1}` }),
    el('p', { className: 'note', textContent: l.length ? 'Choose what to keep ready here. Weapons, potions and gems are thrown, wands are zapped.' : 'You have nothing to throw or zap.' }),
    el('div', { className: 'items' }, ...l.map(i => invRow(i, () => put(n, i)))),
    el('div', { className: 'btns' }, btn('Close (Esc)', closeHelp, 1), ...(kit().slots[n] ? [btn('Empty this slot', () => put(n, null))] : [])),
  );
  G.helpOpen = true;
}
/** Pierwsze wolne miejsce; z okna More na telefonie. */
export const chooseFree = () => choose(Math.max(0, kit().slots.indexOf(null)));
/** Rzuca albo używa różdżki z danego miejsca; puste pyta, co tu położyć. */
export function useQuick(n: number) {
  // ten sam klawisz drugi raz: rzut prosto przed siebie
  if (prefs.quick && asksDirection()) return aimAhead();
  if (!prefs.quick || G.req?.kind !== 'key' || !G.req.cmd || G.helpOpen || queue.length) return;
  const s = kit().slots[n],
    i = s && find(s);
  if (!s) return choose(n);
  if (!i) return;
  read();
  hideTip();
  push(i.c === 11 ? 122 : 116, i.l.charCodeAt(0));
}

const bar = el('div', { id: 'quick-bar', hidden: true });
bar.setAttribute('role', 'group');
bar.setAttribute('aria-label', 'Quick slots');
$('acts').before(bar);
const slots = Array.from({ length: SLOTS }, (_, n) => {
  let hold = 0,
    held = false;
  const b = el('button', { type: 'button', className: 'glass' });
  b.onclick = () => {
    b.blur();
    if (!held) useQuick(n);
    held = false;
  };
  b.oncontextmenu = e => {
    e.preventDefault();
    clearTimeout(hold);
    if (!G.helpOpen) choose(n);
  };
  b.onpointerdown = e => {
    held = false;
    clearTimeout(hold);
    if (e.pointerType === 'mouse') return;
    hold = setTimeout(() => {
      held = true;
      choose(n);
    }, 500);
  };
  b.onpointerup = b.onpointercancel = b.onpointerleave = e => {
    clearTimeout(hold);
    if (e.type === 'pointerleave') hideTip();
  };
  b.onpointermove = e => {
    if (e.pointerType === 'touch' || phone()) return;
    const s = kit().slots[n],
      i = s && find(s);
    if (!s) return showTip(e.clientX, e.clientY, 'Empty quick slot', 'Click to choose something to throw or zap.');
    const keys = i ? [el('kbd', { textContent: `Alt+${n + 1}` }), ` ${verb(s.c)}  `, el('kbd', { textContent: 'right-click' }), ' change'] : [el('kbd', { textContent: 'right-click' }), ' change'];
    showTip(e.clientX, e.clientY, i ? i.n : s.m, i ? about(i.c, i.m) : 'You have none left. Pick one up and it comes back here.', keys);
  };
  bar.append(b);
  return b;
});
/** Ile sztuk albo ładunków. */
const amount = (i: InvItem) => /\(\d+:(-?\d+)\)/.exec(i.n)?.[1] ?? /^(\d+) /.exec(i.n)?.[1] ?? '';
/** Wołane, gdy silnik czeka na polecenie, i po zmianie ustawień. */
export function drawQuick() {
  if (!prefs.quick || !G.playing || !G.born) {
    bar.hidden = true;
    return;
  }
  fill();
  const l = kit().slots;
  // na telefonie pusty pasek tylko zabierałby miejsce
  bar.hidden = phone() && !l.some(Boolean);
  const now = G.born + JSON.stringify(l.map(s => s && [s.c, s.m, s.k, find(s)?.n]));
  if (now === drawn) return;
  drawn = now;
  slots.forEach((b, n) => {
    const s = l[n],
      i = s && find(s);
    b.classList.toggle('none', !i);
    b.setAttribute('aria-label', !s ? `Quick slot ${n + 1}: empty` : i ? `${verb(s.c)} ${i.n}` : `${s.m}: none left`);
    b.replaceChildren(el('kbd', { textContent: String(n + 1) }), ...(s ? [icon(s.c, s.m, s.k)] : [el('span', { textContent: '+' })]), ...(i && amount(i) ? [el('b', { textContent: amount(i) })] : []));
  });
}
