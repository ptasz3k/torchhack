import { $, el, recall, remember } from './dom.js';
import { G } from './state.js';

/* Dziennik komunikatów przeżywa odświeżenie strony: silnik po wczytaniu gry zaczyna od pustego. */
const KEEP = 80,
  KEY = 'nh3d-log';
type Line = [text: string, count: number, tone: string];
let timer = 0,
  /** gra, której dziennik już dołożono */
  done = 0;
const lines = () =>
  [...$('log').children]
    .slice(-KEEP)
    .map(e => e as HTMLElement)
    .filter(p => p.dataset.s)
    .map((p): Line => [p.dataset.s!, Number(p.dataset.n) || 1, p.className.replace(/\bnew\b/, '').trim()]);
function store() {
  clearTimeout(timer);
  timer = 0;
  if (G.born && done === G.born) remember(KEY, JSON.stringify({ born: G.born, lines: lines() }));
}
addEventListener('pagehide', () => {
  if (timer) store();
});
export const saveLog = () => void (timer ||= setTimeout(store, 1500));
/** Wołane, gdy wiadomo, która to gra. */
export function restoreLog() {
  if (!G.born || done === G.born) return;
  done = G.born;
  try {
    const o = JSON.parse(recall(KEY) || '{}');
    if (o.born !== G.born || !Array.isArray(o.lines)) return;
    const old = (o.lines as Line[]).slice(-KEEP).map(([s, n, tone]) => {
      const p = el('p', { textContent: String(s), className: /^(urgent|bad|warn|good|loot)$/.test(tone) ? tone : '' });
      p.dataset.s = String(s);
      if (n > 1) {
        p.dataset.n = String(n);
        p.append(el('b', { textContent: ' \u00d7' + n }));
      }
      return p;
    });
    $('log').prepend(...old);
    $('log').scrollTop = 1e6;
  } catch {}
}
export function resetLog() {
  if (timer) store();
  done = 0;
}
