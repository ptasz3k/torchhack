import { $, el } from './dom.js';
import { G } from './state.js';
import { btn, closeModal, open } from './modal.js';
import { resetAll, setPlaying } from './protocol.js';
import { clearHint } from './hints.js';
import type { Request } from './types.js';
import { cardPanel, type Result } from './card.js';
import { reportLink } from './report.js';
import { historyPanel } from './history.js';
import { host } from './host.js';
import { download } from './transfer.js';

/* Koniec gry: silnik podaje przyczynę śmierci, potem podsumowanie i tabelę wyników zwykłym tekstem. */
let by = '',
  bye = '',
  sum: string[] | null = null,
  /** to, o co silnik pyta po śmierci: [nazwa, treść] */
  pages: [string, string[]][] = [],
  scores: string[] = [];
export function resetEnd() {
  by = bye = '';
  sum = null;
  scores = [];
  pages = [];
  G.over = false;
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
const LAST: [RegExp, string][] = [
  [/^Do you want (to see what you had when you (died|quit)|your possessions identified)\?/, 'Items'],
  [/^Do you want to see your attributes\?/, 'Attributes'],
  [/^Do you want an account of creatures vanquished\?/, 'Kills'],
  [/^Do you want a list of .*(genocided|extinct)/, 'Genocides'],
  [/^Do you want to see your conduct/, 'Conduct'],
  [/^Do you want to see the dungeon overview\?/, 'Dungeon'],
];
/** Jak skończyła się gra, słowami; także gdy bohater nie zginął. */
export const outcome = () => (by ? cap(by) : sum ? result(sum).title : '');
/** Pytania po śmierci: odpowiada "tak" i zbiera odpowiedzi, żeby pokazać je przyciskami na ekranie końcowym. */
export function disclosure(r: Request): string | null {
  if (r.kind === 'yn') {
    const name = LAST.find(([re]) => re.test(r.q))?.[1];
    if (!name || (!pages.length && (name === 'Kills' || name === 'Genocides'))) return null;
    pages.push([name, []]);
    return '121';
  }
  const page = pages.at(-1)?.[1];
  if (!page || sum || (r.kind !== 'text' && r.kind !== 'menu')) return null;
  if (page.length) page.push('');
  page.push(...(r.kind === 'text' ? r.lines : [r.prompt, ...r.items.map(i => (i.ch ? i.ch + ' - ' : '') + i.s)].filter(Boolean)));
  return r.kind === 'menu' && r.how ? 'x' : 't';
}
/** Wiersz tabeli wyników; fałsz, gdy gra jeszcze trwa. */
export function scoreLine(s: string) {
  if (!sum) return false;
  scores.push(s);
  return true;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function result(l: string[]): Result {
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
  return {
    title: won ? 'You ascended!' : out ? 'You escaped' : quit ? 'You quit' : 'You died',
    who,
    how: by ? cap(by) : '',
    stats: stats.filter((q): q is [string, string] => q[1] !== undefined),
  };
}
/** Wiersze tabeli wyników silnika: miejsce, punkty, imię, opis; null = nieznany układ, pokaż jak jest. */
function ranking(rows: string[]) {
  const out: { no: string; pts: string; text: string; hp: string }[] = [];
  for (const r of rows.slice(1)) {
    const m = /^\s*(\d*)\s+(\d+)\s\s(\S.*)$/.exec(r);
    if (m && !/^\s{15}/.test(r)) out.push({ no: m[1], pts: m[2], text: m[3], hp: '' });
    else if (out.length && /^\s/.test(r)) out.at(-1)!.text += ' ' + r.trim();
    else return null;
  }
  for (const o of out) {
    const hp = /\s+(-|\d+)\s+\[(-?\d+)\]/.exec(o.text);
    if (hp) {
      o.hp = `${hp[1] === '-' ? 0 : hp[1]} of ${hp[2]} health`;
      o.text = (o.text.slice(0, hp.index) + o.text.slice(hp.index + hp[0].length)).replace(/\s+/g, ' ');
    }
  }
  return out.length && /Points/.test(rows[0]) ? out : null;
}
function scoreTable(rows: string[]) {
  const l = ranking(rows);
  if (!l) return el('pre', { textContent: rows.join('\n') });
  return el(
    'div',
    { className: 'ranks' },
    ...l.map(o => {
      const m = /^([^\s-]+)(?:-\w{3}){2,4}\s+(.*)$/.exec(o.text);
      return el(
        'div',
        { className: 'hero' },
        el('b', { textContent: (o.no ? o.no + '. ' : '') + (m?.[1] ?? '') }),
        el('span', { textContent: o.hp }),
        el('b', { className: 'pts', textContent: o.pts + (o.pts === '1' ? ' point' : ' points') }),
        el('p', { textContent: cap(m?.[2] ?? o.text) }),
      );
    }),
  );
}
function resultView(r: Result) {
  const rows = scores.map(s => s.trimEnd());
  while (rows.length && !rows[0]) rows.shift();
  while (rows.length && !rows.at(-1)) rows.pop();
  return [
    el('h3', { className: 'big', textContent: r.title }),
    el('p', { className: 'who' }, el('b', { textContent: r.who }), r.how ? el('span', { textContent: r.how }) : ''),
    el(
      'dl',
      { className: 'stats' },
      ...r.stats.map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))),
    ),
    ...(rows.length ? [el('h4', { textContent: 'High scores' }), scoreTable(rows)] : []),
  ];
}
/** Cały zapis bohatera jako zwykły tekst: wynik, rzeczy, pokonane potwory, zasady, lochy i ostatnie komunikaty. */
function record(r: Result) {
  const part = (name: string, l: string[]) => (l.length ? ['', name, '-'.repeat(name.length), ...l.map(s => s.trimEnd())] : []),
    log = [...$('log').children].slice(-40).map(e => e.textContent ?? '');
  return [
    `TorchHack ${document.querySelector('.ver')?.textContent?.trim() ?? ''}, ${new Date().toLocaleString('en-GB')}`,
    '',
    r.title,
    r.who,
    r.how,
    ...part('Result', r.stats.map(([k, v]) => `${k}: ${v}`)),
    ...pages.flatMap(([n, l]) => part(n, l)),
    ...part('Last messages', log),
    ...part('High scores', scores.filter(s => s.trim())),
    '',
  ].join('\r\n');
}
const saveRecord = (r: Result) =>
  download((r.who.split(' ')[0] || 'hero').replace(/[^\w-]/g, '_') + '-record', new Blob([record(r)], { type: 'text/plain;charset=utf-8' }), 'txt');
const leave = () => {
  closeModal();
  resetAll();
  setPlaying(false);
};
/** Przeglądarka nie zapisała końca gry: jedyna kopia jest w pamięci tej karty. */
function unsavedPanel(why: string) {
  const u = host.unsaved!,
    note = el('p', { className: 'hint' });
  note.setAttribute('role', 'status');
  const done = (lost = false) => {
      host.unsaved = null;
      endScreen(why, lost);
    },
    say = (e: unknown) => (note.textContent = 'It did not work: ' + (e instanceof Error ? e.message : String(e)));
  open(
    false,
    el(
      'div',
      { className: 'items end' },
      el('h3', { textContent: 'The game is not saved yet' }),
      el('p', {
        textContent:
          'The browser refused to store the game, perhaps because there is no space left. Do not close this page.' +
          (u.pack ? ' Free some space and try again, or save the hero to a file. You can load the file later from the start screen.' : ' Free some space and try again to keep the result.'),
      }),
      note,
    ),
    el(
      'div',
      { className: 'btns' },
      btn('Try again', () => void u.retry().then(() => done(), say), 1),
      ...(u.pack ? [btn('Save to file', () => void u.pack!().then(b => (download(u.name, b), (note.textContent = 'Saved to a file.')), say))] : []),
      btn('Continue without saving', () => done(true)),
    ),
  );
}
function pageView(title: string, lines: string[], back: () => void) {
  const c = btn('Back (Esc)', back, 1),
    box = el('div', { className: 'panel' }, el('h3', { textContent: title }), el('pre', { textContent: lines.join('\n') }), el('div', { className: 'btns' }, c));
  open(false, box);
  box.onkeydown = e => {
    if (e.key === 'Escape') back();
  };
  c.focus();
}
export function endScreen(why: string, lost = false) {
  G.over = true;
  if (host.unsaved) return unsavedPanel(why);
  clearHint();
  const again = () => endScreen(why, lost);
  const saved = /^Be seeing you/.test(bye) && !lost,
    // bez podsumowania silnika zostaje chociaż przyczyna
    r = sum ? result(sum) : by && !why ? { title: 'The end', who: '', how: cap(by), stats: [] } : null,
    body = r
      ? resultView(r)
      : [
          el('h3', { textContent: why ? 'The game stopped' : saved ? 'Game saved' : 'Session ended' }),
          el('p', {
            textContent: why
              ? 'The game engine stopped: ' + why
              : saved
                ? 'You can continue it from the start screen.'
                : lost
                  ? 'The browser did not store it. An older state of the game may still be on the start screen.'
                  : 'The game has ended.',
          }),
        ];
  open(
    false,
    el(
      'div',
      { className: 'items end' },
      ...body,
      ...(r && pages.some(p => p[1].length)
        ? [
            el('h4', { textContent: 'Look back' }),
            el(
              'div',
              { className: 'look' },
              ...pages
                .filter(p => p[1].length)
                .map(([n, l]) => el('button', { type: 'button', className: 'ch', textContent: n, onclick: () => pageView(n, l, again) })),
            ),
          ]
        : []),
    ),
    el(
      'div',
      { className: 'btns' },
      btn(
        'Back to start screen',
        leave,
        1,
      ),
      ...(why ? [reportLink('Report this', why)] : []),
      ...(r ? [btn('Make a picture', () => cardPanel(r, again)), btn('Save the full record', () => saveRecord(r)), btn('Past heroes', () => historyPanel(leave))] : []),
    ),
  );
  // nie od razu: Enter wciśnięty jeszcze przy komunikatach o śmierci zamknąłby ten ekran
  const b = $('box').querySelector<HTMLElement>('.btns .pri');
  setTimeout(() => {
    if (b?.isConnected && !$('box').contains(document.activeElement)) b.focus({ preventScroll: true });
  }, 900);
}
