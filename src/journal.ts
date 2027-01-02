import { $, el, recall, remember } from './dom.js';
import { G } from './state.js';
import { creatures, slain } from './notebook.js';

/* Dziennik wyprawy: poziom po poziomie, kiedy bohater tam dotarł, ile tur spędził i kogo spotkał. */
const KEY = 'nh3d-journal',
  KEEP = 30;
interface Stop {
  lvl: number;
  name: string;
  /** tura pierwszego wejścia i tury spędzone razem */
  turn: number;
  spent: number;
  met: string[];
  kills: number;
}
export interface Trip {
  /** ostatnio używany; najstarsze gry wypadają */
  at: number;
  who: string;
  turn: number;
  stops: Stop[];
  end: string;
}
let all: Record<string, Trip> = {},
  game = 0,
  timer = 0,
  /** poziom i tura przy poprzednim poleceniu */
  was = -1,
  since = 0,
  kills = 0;
function load() {
  all = {};
  try {
    for (const [k, t] of Object.entries<Partial<Trip>>(JSON.parse(recall(KEY) || '{}')))
      if (t && typeof t.at === 'number' && typeof t.turn === 'number' && Array.isArray(t.stops)) all[k] = { at: t.at, who: String(t.who ?? ''), turn: t.turn, stops: t.stops, end: String(t.end ?? '') };
  } catch {}
}
function store() {
  clearTimeout(timer);
  timer = 0;
  all = Object.fromEntries(
    Object.entries(all)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, KEEP),
  );
  remember(KEY, JSON.stringify(all));
}
addEventListener('pagehide', () => {
  if (timer) store();
});
const BRANCH: Record<string, string> = { mines: 'The Gnomish Mines', sokoban: 'Sokoban', knox: 'Fort Ludios', quest: 'The Quest', hell: 'Gehennom' };
/** Nazwa poziomu, na którym stoi bohater: [główna, dodatkowa]. */
export function levelName(): [string, string] {
  const s = $('s-level').textContent!.trim(),
    d = `Dungeon level ${G.depth}`,
    b = BRANCH[G.theme];
  if (G.tut) return ['Tutorial', ''];
  if (G.theme === 'quest') return [b, /^Home/.test(s) ? 'Home' : `Level ${/\d+/.exec(s)?.[0] ?? ''}`.trim()];
  if (b) return [b, G.theme === 'knox' ? '' : d];
  return /^Dlvl/.test(s) || !s ? [d, ''] : [s, ''];
}
export const journalKill = (s: string) => {
  if (slain(s)) kills++;
};
/** Wołane, gdy silnik czeka na polecenie. */
export function keepJournal() {
  if (!G.born || G.lvl < 0 || G.tut) return;
  if (game !== G.born) {
    if (timer) store();
    load();
    game = G.born;
    was = -1;
    kills = 0;
  }
  const t = (all[G.born] ??= { at: 0, who: '', turn: 0, stops: [], end: '' }),
    who = $('s-title').textContent!.replace(/ the .*$/, '');
  let s = t.stops.find(s => s.lvl === G.lvl);
  if (!s) t.stops.push((s = { lvl: G.lvl, name: levelName().filter(Boolean).join(', '), turn: G.turn, spent: 0, met: [], kills: 0 }));
  // tura przejścia należy do poziomu, z którego bohater wyszedł
  const old = was < 0 ? undefined : t.stops.find(s => s.lvl === was);
  if (old) {
    old.spent += Math.max(0, G.turn - since);
    old.kills += kills;
  }
  kills = 0;
  was = G.lvl;
  since = G.turn;
  t.who = who;
  t.turn = G.turn;
  t.at = Date.now();
  for (const c of creatures()) if (c.k === 'm' && !s.met.includes(c.n)) s.met.push(c.n);
  timer ||= setTimeout(store, 1500);
}
/** Koniec gry: przyczyna i ostatnie tury. */
export function endJournal(how: string) {
  const t = game && game === G.born ? all[game] : undefined;
  if (!t) return;
  const s = t.stops.find(s => s.lvl === was);
  if (s) {
    s.spent += Math.max(0, G.turn - since);
    s.kills += kills;
  }
  since = G.turn;
  kills = 0;
  t.turn = G.turn;
  t.end = how.charAt(0).toUpperCase() + how.slice(1);
  store();
}
export function resetJournal() {
  if (timer) store();
  game = 0;
  was = -1;
}
const num = (n: number) => n.toLocaleString('en-US'),
  many = (n: number, s: string) => `${num(n)} ${s}${n === 1 ? '' : 's'}`;
export function tripView(t: Trip) {
  return [
    el('p', { textContent: `${many(t.stops.length, 'level')} seen, ${many(t.turn, 'turn')}, ${many(t.stops.reduce((n, s) => n + s.kills, 0), 'kill')}.` }),
    ...t.stops.map(s =>
      el(
        'div',
        { className: 'hero stop' },
        el('b', { textContent: s.name }),
        el('span', { textContent: s.lvl === was && game === G.born && G.playing ? 'you are here' : '' }),
        el('small', { className: 'pts', textContent: `from turn ${num(s.turn)}` }),
        el('p', { textContent: [many(s.spent, 'turn') + ' here', s.kills ? many(s.kills, 'kill') : ''].filter(Boolean).join(' · ') }),
        el('small', { textContent: s.met.length ? 'Met: ' + s.met.join(', ') : 'Met nobody' }),
      ),
    ),
    ...(t.end ? [el('p', { className: 'end', textContent: t.end })] : []),
  ];
}
/** Dziennik bieżącej gry. */
export const thisTrip = () => (G.playing && game === G.born ? all[game] : undefined);
/** Dziennik zakończonej gry: dziennik silnika zna tylko imię i liczbę tur, a ostatnia tura bywa w nim późniejsza. */
export function tripOf(who: string, turns: number) {
  if (!game) load();
  const near = (t: Trip) => Math.abs(t.turn - turns);
  return Object.values(all)
    .filter(t => t.end && t.who.toLowerCase() === who.toLowerCase() && near(t) <= 30)
    .sort((a, b) => near(a) - near(b))[0];
}
