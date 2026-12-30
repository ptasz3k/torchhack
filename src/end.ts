import { el } from './dom.js';
import { G } from './state.js';
import { btn, closeModal, open } from './modal.js';
import { resetAll, setPlaying } from './protocol.js';
import { clearHint } from './hints.js';
import { reportLink } from './report.js';
import { historyPanel } from './history.js';

/* Koniec gry: silnik podaje przyczynę śmierci, potem podsumowanie i tabelę wyników zwykłym tekstem. */
let by = '',
  bye = '',
  sum: string[] | null = null,
  scores: string[] = [];
export function resetEnd() {
  by = bye = '';
  sum = null;
  scores = [];
}
export const died = (s: string) => {
  by = s;
};
/** Pożegnanie silnika; po zapisaniu gry "Be seeing you...". */
export const goodbye = (s: string) => {
  bye = s;
};
/** Czy ten tekst to podsumowanie gry; jeśli tak, trafi na ekran końcowy. */
export function summary(lines: string[]) {
  if (!lines.some(l => /^You were level \d+ with a maximum of \d+ hit point/.test(l))) return false;
  sum = lines;
  return true;
}
/** Wiersz tabeli wyników; fałsz, gdy gra jeszcze trwa. */
export function scoreLine(s: string) {
  if (!sum) return false;
  scores.push(s);
  return true;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function result(l: string[]) {
  const t = l.join('\n'),
    num = (r: RegExp) => r.exec(t)?.[1],
    who = /^\S.*? (\S+ the .+?)\.\.\.$/m.exec(t)?.[1] ?? '',
    won = /went to your reward/.test(t),
    out = /escaped from the dungeon/.test(t),
    quit = /^You quit /m.test(t);
  const stats: [string, string | undefined][] = [
    ['Points', num(/ with (-?\d+) points?,/)],
    ['Dungeon level', num(/on dungeon level (-?\d+)/)],
    ['Turns', num(/after (\d+) moves?\./)],
    ['Gold', num(/^and (\d+) pieces? of gold/m)],
    ['Experience level', num(/^You were level (\d+)/m)],
    ['Maximum health', num(/maximum of (\d+) hit/)],
  ];
  const rows = scores.map(s => s.trimEnd());
  while (rows.length && !rows[0]) rows.shift();
  while (rows.length && !rows.at(-1)) rows.pop();
  return [
    el('h3', { className: 'big', textContent: won ? 'You ascended!' : out ? 'You escaped' : quit ? 'You quit' : 'You died' }),
    el('p', { className: 'who' }, el('b', { textContent: who }), by ? el('span', { textContent: cap(by) }) : ''),
    el(
      'dl',
      { className: 'stats' },
      ...stats
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))),
    ),
    ...(rows.length ? [el('h4', { textContent: 'High scores' }), el('pre', { textContent: rows.join('\n') })] : []),
  ];
}
const leave = () => {
  closeModal();
  resetAll();
  setPlaying(false);
};
export function endScreen(why: string) {
  clearHint();
  const saved = /^Be seeing you/.test(bye),
    body = sum
      ? result(sum)
      : [
          el('h3', { textContent: why ? 'The game stopped' : saved ? 'Game saved' : 'Session ended' }),
          el('p', {
            textContent: why
              ? 'The game engine stopped: ' + why
              : saved
                ? 'You can continue it from the start screen.'
                : 'The game has ended.',
          }),
        ];
  open(
    false,
    el('div', { className: 'items end' }, ...body),
    el(
      'div',
      { className: 'btns' },
      btn(
        'Back to start screen',
        leave,
        1,
      ),
      ...(why ? [reportLink('Report this', why)] : []),
      ...(sum ? [btn('Past heroes', () => historyPanel(leave))] : []),
    ),
  );
  G.helpOpen = false;
}
